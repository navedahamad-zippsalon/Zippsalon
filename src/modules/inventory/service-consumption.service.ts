import { InventoryConsumptionUnit, Prisma } from "@prisma/client";
import { prisma } from "../../infrastructure/database/prisma";
import { hasSalonPermission } from "../../common/utils/permission.util";
import { isBranchModuleEnabledForSalon } from "../salon/branch-access.service";
import { hasFeature } from "../subscription/subscription.service";
import {
  convertConsumptionToStockUnits,
  convertInventoryQuantity,
  getInventoryUnitCategory,
  inventoryUnitOptions,
} from "./inventory-units";
import { evaluateInventoryLowStock, hashExtraConsumptionPayload } from "./inventory-notification.service";

type Actor = { userId: string; roles: string[] };
export type ServiceInventoryMappingInput = {
  stockId?: string;
  productId?: string;
  variantId?: string;
  branchId?: string | null;
  quantityPerService?: number | string;
  unit?: InventoryConsumptionUnit;
  isActive?: boolean;
  consumptionNotes?: string;
};
type MappingInput = ServiceInventoryMappingInput;
type ResolvedMappingInput = MappingInput & {
  stockId: string;
  quantityPerService: number | string;
  unit: InventoryConsumptionUnit;
};
type InventoryTx = Prisma.TransactionClient;
export type ServiceInventoryContext = Awaited<ReturnType<typeof assertServiceAccess>>;
type ActualConsumptionAdjustment = { id: string; quantity: number | string; adjustmentReason?: string };
type ActualConsumptionInput = {
  stockId: string;
  serviceId: string;
  quantity: number | string;
  unit: InventoryConsumptionUnit;
  adjustmentReason?: string;
};

const isAdmin = (roles: string[]) => roles.includes("ADMIN") || roles.includes("SUPER_ADMIN");
const decimal = (value: Prisma.Decimal.Value) =>
  new Prisma.Decimal(value).toDecimalPlaces(6, Prisma.Decimal.ROUND_HALF_UP);
const stockUnit = (unit: InventoryConsumptionUnit): InventoryConsumptionUnit =>
  ["PIECE", "PCS", "NOS", "UNIT", "CUSTOM"].includes(unit) ? unit : "PACK";

export function packageSizeInConsumptionUnits(
  unit: InventoryConsumptionUnit,
  variant: {
    volume: number | null;
    volumeUnit: string | null;
    weight: number | null;
    weightUnit: string | null;
    stockUnit?: InventoryConsumptionUnit | null;
    purchaseUnit?: InventoryConsumptionUnit | null;
    packageSize?: Prisma.Decimal | null;
  },
) {
  if (variant.stockUnit) {
    if (variant.stockUnit === unit) return 1;
    if (variant.purchaseUnit === unit && variant.packageSize) {
      return new Prisma.Decimal(1).div(variant.packageSize).toNumber();
    }
    return convertInventoryQuantity(1, variant.stockUnit, unit).toNumber();
  }
  return legacyPackageSizeInConsumptionUnits(unit, variant).toNumber();
}

function legacyPackageSizeInConsumptionUnits(
  unit: InventoryConsumptionUnit,
  variant: { volume: number | null; volumeUnit: string | null; weight: number | null; weightUnit: string | null },
) {
  const normalize = (raw: string | null | undefined): InventoryConsumptionUnit | undefined => {
    if (!raw) return undefined;
    const token = raw.trim().toUpperCase();
    const aliases: Record<string, InventoryConsumptionUnit> = {
      MILLIGRAM: "MG", MILLIGRAMS: "MG", MG: "MG",
      GRAM: "GRAM", GRAMS: "GRAM", G: "G",
      KILOGRAM: "KG", KILOGRAMS: "KG", KG: "KG",
      MILLILITRE: "ML", MILLILITER: "ML", MILLILITRES: "ML", MILLILITERS: "ML", ML: "ML",
      LITRE: "LITRE", LITER: "LITRE", LITRES: "LITRE", LITERS: "LITRE", L: "L",
    };
    return aliases[token];
  };
  const unitCategory = getInventoryUnitCategory(unit);
  if (unitCategory === "QUANTITY") return new Prisma.Decimal(1);

  const variantValue = unitCategory === "VOLUME" ? variant.volume : unitCategory === "WEIGHT" ? variant.weight : null;
  const variantUnit = normalize(unitCategory === "VOLUME" ? variant.volumeUnit : variant.weightUnit);
  if (variantValue === null || variantUnit === undefined || !Number.isFinite(variantValue) || variantValue <= 0) {
    throw { status: 400, code: "INCOMPATIBLE_INVENTORY_UNIT", message: "The inventory variant has no valid package size for the selected unit." };
  }
  const variantCategory = getInventoryUnitCategory(variantUnit);
  if (variantCategory !== unitCategory) {
    throw { status: 400, code: "INCOMPATIBLE_INVENTORY_UNIT", message: "The inventory variant uses an incompatible package unit." };
  }
  return convertInventoryQuantity(new Prisma.Decimal(variantValue), variantUnit, unit);
}

async function assertServiceAccess(serviceId: string, actor: Actor) {
  const service = await prisma.service.findUnique({
    where: { id: serviceId },
    select: { id: true, salonId: true, salon: { select: { id: true, parentId: true, ownerId: true, parent: { select: { ownerId: true } } } } },
  });
  if (!service) throw { status: 404, code: "SERVICE_NOT_FOUND", message: "Service not found." };
  if (!isAdmin(actor.roles) && !await hasSalonPermission(service.salonId, actor.userId, actor.roles)) {
    throw { status: 403, code: "SALON_ACCESS_DENIED", message: "You do not have access to this service." };
  }
  return service;
}

async function assertServiceMappingStock(
  service: Awaited<ReturnType<typeof assertServiceAccess>>,
  stockId: string,
  unit: InventoryConsumptionUnit | undefined,
  actor: Actor,
  requestedBranchId?: string | null,
) {
  const rootSalonId = service.salon.parentId ?? service.salon.id;
  const expectedBranchId = requestedBranchId ?? (service.salon.parentId ? service.salon.id : null);
  const branchesEnabled = await isBranchModuleEnabledForSalon(rootSalonId);
  if (expectedBranchId) {
    const branch = await prisma.salon.findFirst({
      where: { id: expectedBranchId, parentId: rootSalonId },
      select: { id: true },
    });
    if (!branch || !branchesEnabled) {
      throw { status: 400, code: "INVALID_INVENTORY_BRANCH", message: "The selected inventory branch does not belong to this salon." };
    }
    if (!isAdmin(actor.roles) && !await hasSalonPermission(expectedBranchId, actor.userId, actor.roles)) {
      throw { status: 403, code: "BRANCH_ACCESS_DENIED", message: "You do not have access to this inventory branch." };
    }
  }
  const stock = await prisma.inventoryStock.findFirst({
    where: { id: stockId },
    include: {
      variant: { include: { product: { select: { status: true } } } },
      vendorProduct: { select: { vendorId: true, listingStatus: true, salonId: true } },
    },
  });
  if (!stock
    || stock.salonId !== rootSalonId
    || (stock.branchId !== null && (!branchesEnabled || stock.branchId !== expectedBranchId))
    || stock.vendorProduct.vendorId !== (service.salon.parent?.ownerId ?? service.salon.ownerId)
    || stock.vendorProduct.listingStatus !== "ACTIVE"
    || stock.variant.status !== "ACTIVE"
    || stock.variant.product.status !== "ACTIVE") {
    throw { status: 400, code: "INVENTORY_STOCK_OUT_OF_SCOPE", message: "Inventory stock must be active and belong to this salon or its selected branch." };
  }
  if (unit && stock.variant.stockUnit) {
    if (getInventoryUnitCategory(unit) !== stock.variant.unitCategory
      && unit !== stock.variant.purchaseUnit) {
      throw { status: 400, code: "INCOMPATIBLE_INVENTORY_UNIT", message: "The selected consumption unit is incompatible with this product." };
    }
    convertConsumptionToStockUnits(1, unit, stock.variant);
  } else if (unit) {
    packageSizeInConsumptionUnits(unit, stock.variant);
  }
  return stock;
}

async function resolveMappingStock(
  service: Awaited<ReturnType<typeof assertServiceAccess>>,
  actor: Actor,
  mapping: MappingInput,
) {
  if (mapping.stockId) {
    return assertServiceMappingStock(service, mapping.stockId, mapping.unit, actor, mapping.branchId);
  }
  if (!mapping.productId) {
    throw { status: 400, code: "INVENTORY_PRODUCT_REQUIRED", message: "Select an inventory product or stock item." };
  }

  const rootSalonId = service.salon.parentId ?? service.salon.id;
  const branchId = mapping.branchId ?? (service.salon.parentId ? service.salon.id : null);
  const candidates = await prisma.inventoryStock.findMany({
    where: {
      salonId: rootSalonId,
      branchId,
      variant: {
        productId: mapping.productId,
        ...(mapping.variantId ? { id: mapping.variantId } : {}),
        status: "ACTIVE",
        product: { status: "ACTIVE" },
      },
      vendorProduct: { vendorId: service.salon.parent?.ownerId ?? service.salon.ownerId, listingStatus: "ACTIVE" },
    },
    include: { variant: { select: { id: true, productId: true } } },
  });
  if (!candidates.length) {
    throw { status: 404, code: "INVENTORY_PRODUCT_NOT_FOUND", message: "The selected product has no active stock at this salon or branch." };
  }
  if (!mapping.variantId && candidates.length > 1) {
    throw { status: 400, code: "INVENTORY_VARIANT_REQUIRED", message: "Select a product variant to map its inventory." };
  }
  return assertServiceMappingStock(service, candidates[0].id, mapping.unit, actor, branchId);
}

async function resolveMappingInput(
  service: Awaited<ReturnType<typeof assertServiceAccess>>,
  actor: Actor,
  mapping: MappingInput,
) {
  const stock = await resolveMappingStock(service, actor, mapping);
  const quantity = mapping.quantityPerService ?? stock.variant.defaultConsumptionQuantity;
  const unit = mapping.unit ?? stock.variant.defaultConsumptionUnit ?? stock.variant.stockUnit;
  if (quantity == null || unit == null) {
    throw {
      status: 400,
      code: "DEFAULT_CONSUMPTION_NOT_CONFIGURED",
      message: "Enter the service consumption quantity and unit or configure a product default.",
    };
  }
  const parsedQuantity = decimal(quantity);
  if (parsedQuantity.lte(0)) {
    throw { status: 400, code: "INVALID_CONSUMPTION_QUANTITY", message: "Consumption quantity must be greater than zero." };
  }
  return {
    ...mapping,
    stockId: stock.id,
    quantityPerService: parsedQuantity.toString(),
    unit,
    stock,
    baseUnitQuantity: mappingBaseQuantity(parsedQuantity, unit, stock),
  };
}

function mappingBaseQuantity(quantity: Prisma.Decimal.Value, unit: InventoryConsumptionUnit, stock: {
  variant: {
    stockUnit: InventoryConsumptionUnit | null;
    baseUnit: InventoryConsumptionUnit | null;
    purchaseUnit: InventoryConsumptionUnit | null;
    packageSize: Prisma.Decimal | null;
    volume: number | null;
    volumeUnit: string | null;
    weight: number | null;
    weightUnit: string | null;
  };
}) {
  const stockQuantity = mappingStockQuantity(quantity, unit, stock);
  if (stock.variant.stockUnit && stock.variant.baseUnit) {
    return convertInventoryQuantity(stockQuantity, stock.variant.stockUnit, stock.variant.baseUnit);
  }
  return stockQuantity;
}

function mappingStockQuantity(quantity: Prisma.Decimal.Value, unit: InventoryConsumptionUnit, stock: {
  variant: {
    stockUnit: InventoryConsumptionUnit | null;
    purchaseUnit: InventoryConsumptionUnit | null;
    packageSize: Prisma.Decimal | null;
    volume: number | null;
    volumeUnit: string | null;
    weight: number | null;
    weightUnit: string | null;
  };
}) {
  if (stock.variant.stockUnit) return convertConsumptionToStockUnits(quantity, unit, stock.variant);
  return new Prisma.Decimal(quantity).div(legacyPackageSizeInConsumptionUnits(unit, stock.variant));
}

function stockQuantityAsUnit(quantity: Prisma.Decimal.Value, unit: InventoryConsumptionUnit, variant: {
  stockUnit: InventoryConsumptionUnit | null;
  purchaseUnit: InventoryConsumptionUnit | null;
  packageSize: Prisma.Decimal | null;
  volume: number | null;
  volumeUnit: string | null;
  weight: number | null;
  weightUnit: string | null;
}) {
  if (!variant.stockUnit) {
    return new Prisma.Decimal(quantity).mul(legacyPackageSizeInConsumptionUnits(unit, variant));
  }
  if (unit === variant.stockUnit) return new Prisma.Decimal(quantity);
  if (unit === variant.purchaseUnit && variant.packageSize) {
    return new Prisma.Decimal(quantity).div(variant.packageSize);
  }
  return convertInventoryQuantity(quantity, variant.stockUnit, unit);
}

export async function listServiceInventory(serviceId: string, actor: Actor) {
  await assertServiceAccess(serviceId, actor);
  return prisma.serviceInventory.findMany({
    where: { serviceId },
    include: {
      stock: {
        include: {
          variant: { include: { product: { include: { category: true } } } },
          branch: { select: { id: true, name: true } },
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });
}

export async function replaceServiceInventory(serviceId: string, actor: Actor, mappings: MappingInput[]) {
  const service = await assertServiceAccess(serviceId, actor);
  return prisma.$transaction((tx) =>
    replaceServiceInventoryInTransaction(tx, service, actor, mappings));
}

export async function copyServiceInventoryMappings(targetServiceId: string, sourceServiceId: string, actor: Actor) {
  if (targetServiceId === sourceServiceId) {
    throw { status: 400, code: "INVALID_MAPPING_COPY", message: "Choose a different source service." };
  }
  const [target, source] = await Promise.all([
    assertServiceAccess(targetServiceId, actor),
    assertServiceAccess(sourceServiceId, actor),
  ]);
  if (target.salonId !== source.salonId) {
    throw { status: 400, code: "SERVICE_SALON_MISMATCH", message: "Mappings can only be copied between services in the same salon." };
  }
  const mappings = await prisma.serviceInventory.findMany({
    where: { serviceId: sourceServiceId },
    include: { stock: { select: { branchId: true } } },
    orderBy: { createdAt: "asc" },
  });
  return replaceServiceInventory(targetServiceId, actor, mappings.map((mapping) => ({
    stockId: mapping.stockId,
    branchId: mapping.stock.branchId,
    quantityPerService: mapping.quantityPerService.toString(),
    unit: mapping.unit,
    isActive: mapping.isActive,
    consumptionNotes: mapping.consumptionNotes ?? undefined,
  })));
}

export async function replaceServiceInventoryInTransaction(
  tx: InventoryTx,
  service: ServiceInventoryContext,
  actor: Actor,
  mappings: MappingInput[],
) {
  const resolved: Array<ResolvedMappingInput & { baseUnitQuantity: Prisma.Decimal }> = [];
  for (const mapping of mappings) {
    const resolvedMapping = await resolveMappingInput(service, actor, mapping);
    resolved.push({
      ...mapping,
      stockId: resolvedMapping.stockId,
      quantityPerService: resolvedMapping.quantityPerService,
      unit: resolvedMapping.unit,
      baseUnitQuantity: resolvedMapping.baseUnitQuantity,
    });
  }
  if (new Set(resolved.map(({ stockId }) => stockId)).size !== resolved.length) {
    throw { status: 400, code: "DUPLICATE_INVENTORY_MAPPING", message: "Each inventory stock item can be mapped only once per service." };
  }

  await tx.serviceInventory.deleteMany({ where: { serviceId: service.id } });
  if (resolved.length) {
    await tx.serviceInventory.createMany({
      data: resolved.map((item) => ({
        serviceId: service.id,
        stockId: item.stockId,
        quantityPerService: decimal(item.quantityPerService),
        baseUnitQuantity: item.baseUnitQuantity,
        unit: item.unit,
        isActive: item.isActive ?? true,
        consumptionNotes: item.consumptionNotes ?? null,
        createdById: actor.userId,
        updatedById: actor.userId,
      })),
    });
  }
  return tx.serviceInventory.findMany({
    where: { serviceId: service.id },
    include: {
      stock: {
        include: {
          variant: { include: { product: { include: { category: true } } } },
          branch: { select: { id: true, name: true } },
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });
}

export async function addServiceInventoryMapping(
  serviceId: string,
  actor: Actor,
  mapping: MappingInput,
) {
  const service = await assertServiceAccess(serviceId, actor);
  const resolvedMapping = await resolveMappingInput(service, actor, mapping);
  const existing = await prisma.serviceInventory.findUnique({
    where: { serviceId_stockId: { serviceId, stockId: resolvedMapping.stockId } },
    select: { id: true },
  });
  if (existing) {
    throw { status: 409, code: "DUPLICATE_INVENTORY_MAPPING", message: "This product is already mapped to the service." };
  }
  return prisma.serviceInventory.create({
    data: {
      serviceId,
      stockId: resolvedMapping.stockId,
      quantityPerService: decimal(resolvedMapping.quantityPerService),
      baseUnitQuantity: resolvedMapping.baseUnitQuantity,
      unit: resolvedMapping.unit,
      isActive: mapping.isActive ?? true,
      consumptionNotes: mapping.consumptionNotes ?? null,
      createdById: actor.userId,
      updatedById: actor.userId,
    },
    include: {
      stock: { include: { variant: { include: { product: { include: { category: true } } } } } },
    },
  });
}

export async function updateServiceInventoryMapping(
  serviceId: string,
  mappingId: string,
  actor: Actor,
  input: Partial<Pick<MappingInput, "quantityPerService" | "unit" | "isActive" | "consumptionNotes">>,
) {
  const service = await assertServiceAccess(serviceId, actor);
  const current = await prisma.serviceInventory.findFirst({
    where: { id: mappingId, serviceId },
    include: { stock: { select: { branchId: true } } },
  });
  if (!current) throw { status: 404, code: "INVENTORY_MAPPING_NOT_FOUND", message: "Service inventory mapping not found." };
  const unit = input.unit ?? current.unit;
  const quantity = new Prisma.Decimal(input.quantityPerService ?? current.quantityPerService);
  if (quantity.lte(0)) {
    throw { status: 400, code: "INVALID_CONSUMPTION_QUANTITY", message: "Consumption quantity must be greater than zero." };
  }
  const stock = await assertServiceMappingStock(service, current.stockId, unit, actor, current.stock.branchId);
  return prisma.serviceInventory.update({
    where: { id: mappingId },
    data: {
      quantityPerService: decimal(quantity),
      baseUnitQuantity: mappingBaseQuantity(quantity, unit, stock),
      unit,
      ...(input.isActive !== undefined && { isActive: input.isActive }),
      ...(input.consumptionNotes !== undefined && { consumptionNotes: input.consumptionNotes }),
      updatedById: actor.userId,
    },
    include: {
      stock: {
        include: {
          variant: {
            include: {
              product: { include: { category: true } },
            },
          },
        },
      },
    },
  });
}

export async function removeServiceInventoryMapping(serviceId: string, mappingId: string, actor: Actor) {
  const service = await assertServiceAccess(serviceId, actor);
  const mapping = await prisma.serviceInventory.findFirst({
    where: { id: mappingId, serviceId },
    include: { stock: { select: { branchId: true } } },
  });
  if (!mapping) {
    throw { status: 404, code: "INVENTORY_MAPPING_NOT_FOUND", message: "Service inventory mapping not found." };
  }
  await assertServiceMappingStock(
    service,
    mapping.stockId,
    mapping.unit,
    actor,
    mapping.stock.branchId,
  );
  await prisma.serviceInventory.delete({ where: { id: mappingId } });
  return { id: mappingId, deleted: true };
}

const productServiceMappingInclude = {
  service: { select: { id: true, name: true, salonId: true, isActive: true } },
  stock: {
    include: {
      variant: { include: { product: { include: { category: true } } } },
      branch: { select: { id: true, name: true } },
    },
  },
} satisfies Prisma.ServiceInventoryInclude;

async function productStocks(productId: string, actor: Actor) {
  const stocks = await prisma.inventoryStock.findMany({
    where: { variant: { productId } },
    include: {
      variant: { select: { id: true, productId: true } },
      vendorProduct: { select: { vendorId: true } },
    },
  });
  const accessible: typeof stocks = [];
  for (const stock of stocks) {
    if (isAdmin(actor.roles)
      || (stock.vendorProduct.vendorId === actor.userId
        && await hasSalonPermission(stock.salonId, actor.userId, actor.roles))) {
      accessible.push(stock);
    }
  }
  if (!accessible.length) {
    throw { status: 404, code: "INVENTORY_PRODUCT_NOT_FOUND", message: "Inventory product not found in this salon." };
  }
  return accessible;
}

export async function listProductServiceInventory(productId: string, actor: Actor) {
  const stocks = await productStocks(productId, actor);
  const stockIds = stocks.map(({ id }) => id);
  const rows = await prisma.serviceInventory.findMany({
    where: { stockId: { in: stockIds } },
    include: productServiceMappingInclude,
    orderBy: [{ service: { name: "asc" } }, { createdAt: "asc" }],
  });
  const visible: typeof rows = [];
  for (const row of rows) {
    if (isAdmin(actor.roles)
      || await hasSalonPermission(row.service.salonId, actor.userId, actor.roles)) {
      visible.push(row);
    }
  }
  return visible;
}

export async function replaceProductServiceInventory(
  productId: string,
  actor: Actor,
  mappings: Array<MappingInput & { serviceId: string }>,
) {
  const stocks = await productStocks(productId, actor);
  const stockById = new Map(stocks.map((stock) => [stock.id, stock]));
  const validatedMappings: Array<ResolvedMappingInput & {
    serviceId: string;
    quantity: Prisma.Decimal;
    baseUnitQuantity: Prisma.Decimal;
  }> = [];
  for (const item of mappings) {
    const service = await assertServiceAccess(item.serviceId, actor);
    const resolved = await resolveMappingInput(service, actor, item);
    if (!stockById.has(resolved.stockId) || resolved.stock.variant.productId !== productId) {
      throw { status: 400, code: "INVENTORY_PRODUCT_MISMATCH", message: "The selected stock does not belong to this product." };
    }
    validatedMappings.push({
      ...item,
      stockId: resolved.stockId,
      unit: resolved.unit,
      quantityPerService: resolved.quantityPerService,
      quantity: new Prisma.Decimal(resolved.quantityPerService),
      baseUnitQuantity: resolved.baseUnitQuantity,
    });
  }
  if (new Set(validatedMappings.map(({ serviceId, stockId }) => `${serviceId}:${stockId}`)).size !== validatedMappings.length) {
    throw { status: 400, code: "DUPLICATE_INVENTORY_MAPPING", message: "Each product may only be mapped once to a service in a branch." };
  }

  const existing = await prisma.serviceInventory.findMany({
    where: { stockId: { in: [...stockById.keys()] } },
    include: { service: { select: { salonId: true } } },
  });
  const removableIds: string[] = [];
  for (const row of existing) {
    if (isAdmin(actor.roles)
      || await hasSalonPermission(row.service.salonId, actor.userId, actor.roles)) {
      removableIds.push(row.id);
    }
  }

  await prisma.$transaction(async (tx) => {
    if (removableIds.length) {
      await tx.serviceInventory.deleteMany({ where: { id: { in: removableIds } } });
    }
    if (validatedMappings.length) {
      await tx.serviceInventory.createMany({
        data: validatedMappings.map((item) => ({
          serviceId: item.serviceId,
          stockId: item.stockId,
          quantityPerService: decimal(item.quantity),
          baseUnitQuantity: item.baseUnitQuantity,
          unit: item.unit,
          isActive: item.isActive ?? true,
          consumptionNotes: item.consumptionNotes ?? null,
          createdById: actor.userId,
          updatedById: actor.userId,
        })),
      });
    }
  });

  return listProductServiceInventory(productId, actor);
}

type RequiredConsumption = {
  bookingServiceId: string;
  serviceId: string;
  stockId: string;
  staffId?: string | null;
  quantity: Prisma.Decimal;
  stockQuantity: Prisma.Decimal;
  unit: InventoryConsumptionUnit;
  configuredQuantity?: Prisma.Decimal;
  configuredStockQuantity?: Prisma.Decimal;
  configuredUnit?: InventoryConsumptionUnit | null;
  extraQuantity?: Prisma.Decimal;
  extraStockQuantity?: Prisma.Decimal;
  extraItems?: Array<{
    id: string;
    quantity: Prisma.Decimal;
    stockQuantity: Prisma.Decimal;
    unit: InventoryConsumptionUnit;
    reason: string | null;
    staffId: string | null;
  }>;
  adjustmentReason?: string | null;
};
const consumptionKey = (item: Pick<RequiredConsumption, "bookingServiceId" | "serviceId" | "stockId">) =>
  `${item.bookingServiceId}:${item.serviceId}:${item.stockId}`;

async function requiredConsumption(tx: InventoryTx, bookingId: string): Promise<RequiredConsumption[]> {
  const booking = await tx.booking.findUnique({
    where: { id: bookingId },
    select: {
      salonId: true,
      branchId: true,
      salon: { select: { id: true, parentId: true, ownerId: true, parent: { select: { ownerId: true } } } },
      services: { select: { id: true, serviceId: true, comboId: true, quantity: true, status: true, staffId: true } },
    },
  });
  if (!booking) throw { status: 404, code: "BOOKING_NOT_FOUND", message: "Booking not found." };
  const completedService = booking.services.find(({ status }) => status === "COMPLETED");
  if (!completedService) return [];
  const serviceId = completedService.serviceId
    ?? (completedService.comboId
      ? (await tx.comboItem.findFirst({
        where: { comboId: completedService.comboId },
        orderBy: { id: "asc" },
        select: { serviceId: true },
      }))?.serviceId
      : undefined);
  if (!serviceId) return [];

  const salonId = booking.salon.parentId ?? booking.salonId;
  const branchId = booking.branchId ?? (booking.salon.parentId ? booking.salonId : null);
  const ownerId = booking.salon.parent?.ownerId ?? booking.salon.ownerId;
  const stocks = await tx.inventoryStock.findMany({
    where: {
      salonId,
      ...(branchId ? { OR: [{ branchId }, { branchId: null }] } : { branchId: null }),
      vendorProduct: { vendorId: ownerId, listingStatus: "ACTIVE" },
      variant: { status: "ACTIVE", product: { status: "ACTIVE" } },
      OR: [
        { automaticConsumptionEnabled: true, defaultConsumptionQuantity: { not: null }, defaultConsumptionUnit: { not: null } },
        { extraConsumptions: { some: { bookingId } } },
      ],
    },
    include: {
      variant: true,
      extraConsumptions: {
        where: { bookingId },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      },
    },
    orderBy: [{ branchId: "desc" }, { id: "asc" }],
  });
  const preferred = new Map<string, typeof stocks[number]>();
  for (const stock of stocks) {
    const key = stock.variant.id;
    const current = preferred.get(key);
    if (!current || (branchId && stock.branchId === branchId)) preferred.set(key, stock);
  }

  const result: RequiredConsumption[] = [];
  for (const stock of preferred.values()) {
    const automatic = stock.automaticConsumptionEnabled
      && stock.defaultConsumptionQuantity !== null
      && stock.defaultConsumptionUnit !== null;
    const unit = automatic ? stock.defaultConsumptionUnit! : stock.extraConsumptions[0]?.unit;
    if (!unit) continue;
    const defaultQuantity = automatic
      ? decimal(stock.defaultConsumptionQuantity!.mul(completedService.quantity))
      : new Prisma.Decimal(0);
    const defaultStockQuantity = defaultQuantity.isZero()
      ? new Prisma.Decimal(0)
      : stock.variant.stockUnit
        ? convertConsumptionToStockUnits(defaultQuantity, unit, stock.variant)
        : decimal(defaultQuantity.div(legacyPackageSizeInConsumptionUnits(unit, stock.variant)));
    const extraItems = stock.extraConsumptions.map((item) => ({
      id: item.id,
      quantity: decimal(item.quantity),
      stockQuantity: stock.variant.stockUnit
        ? decimal(convertConsumptionToStockUnits(item.quantity, item.unit, stock.variant))
        : decimal(new Prisma.Decimal(item.quantity).div(legacyPackageSizeInConsumptionUnits(item.unit, stock.variant))),
      unit: item.unit,
      reason: item.reason,
      staffId: item.staffId,
    }));
    const extraStockQuantity = extraItems.reduce((sum, item) => sum.plus(item.stockQuantity), new Prisma.Decimal(0));
    const extraQuantity = extraStockQuantity.isZero()
      ? new Prisma.Decimal(0)
      : stock.variant.stockUnit
        ? decimal(stockQuantityAsUnit(extraStockQuantity, unit, stock.variant))
        : decimal(extraStockQuantity.mul(legacyPackageSizeInConsumptionUnits(unit, stock.variant)));
    const totalStockQuantity = defaultStockQuantity.plus(extraStockQuantity);
    if (totalStockQuantity.lte(0)) continue;
    result.push({
      bookingServiceId: completedService.id,
      serviceId,
      stockId: stock.id,
      staffId: completedService.staffId,
      quantity: decimal(defaultQuantity.plus(extraQuantity)),
      stockQuantity: decimal(totalStockQuantity),
      unit,
      configuredQuantity: defaultQuantity,
      configuredStockQuantity: decimal(defaultStockQuantity),
      configuredUnit: automatic ? unit : null,
      extraQuantity: decimal(extraQuantity),
      extraStockQuantity: decimal(extraStockQuantity),
      extraItems,
    });
  }
  return result;
}

export async function syncBookingInventoryConsumption(
  tx: InventoryTx,
  bookingId: string,
  shouldConsume: boolean,
  actorId?: string,
  options: { discardDraft?: boolean } = {},
) {
  await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "Booking" WHERE "id" = ${bookingId} FOR UPDATE`);
  const existingConsumption = await tx.bookingInventoryConsumption.findUnique({
    where: { bookingId },
    select: { id: true, consumedAt: true },
  });
  if (!shouldConsume && existingConsumption && !existingConsumption.consumedAt) {
    if (options.discardDraft) {
      await tx.bookingInventoryConsumption.delete({ where: { bookingId } });
    }
    return;
  }
  const trackingEnabled = await inventoryFeatureEnabled(tx, bookingId);
  if (!trackingEnabled && (!existingConsumption || shouldConsume)) return;
  const previous = existingConsumption
    ? await tx.bookingInventoryConsumptionItem.findMany({ where: { bookingId } })
    : [];
  let required: RequiredConsumption[] = [];
  if (shouldConsume) {
    const configured = await requiredConsumption(tx, bookingId);
    if (existingConsumption && !existingConsumption.consumedAt) {
      const configuredByKey = new Map(configured.map((item) => [consumptionKey(item), item]));
      const previousKeys = new Set(previous.map(consumptionKey));
      required = previous.map((item) => {
        const current = configuredByKey.get(consumptionKey(item));
        if (!current?.extraItems?.length) {
          return {
            bookingServiceId: item.bookingServiceId,
            serviceId: item.serviceId,
            stockId: item.stockId,
            staffId: item.staffId,
            quantity: item.quantity,
            stockQuantity: item.stockQuantity,
            unit: item.unit,
            configuredQuantity: item.configuredQuantity,
            configuredStockQuantity: item.configuredStockQuantity,
            configuredUnit: item.configuredUnit,
            extraQuantity: item.extraQuantity,
            extraStockQuantity: item.extraStockQuantity,
            extraItems: [],
            adjustmentReason: item.adjustmentReason,
          };
        }
        return {
          bookingServiceId: item.bookingServiceId,
          serviceId: item.serviceId,
          stockId: item.stockId,
          staffId: item.staffId,
          quantity: decimal(item.quantity.plus(current.extraQuantity ?? 0)),
          stockQuantity: decimal(item.stockQuantity.plus(current.extraStockQuantity ?? 0)),
          unit: item.unit,
          configuredQuantity: item.configuredQuantity,
          configuredStockQuantity: item.configuredStockQuantity,
          configuredUnit: item.configuredUnit,
          extraQuantity: current.extraQuantity,
          extraStockQuantity: current.extraStockQuantity,
          extraItems: current.extraItems,
          adjustmentReason: item.adjustmentReason,
        };
      });
      required.push(...configured.filter((item) => !previousKeys.has(consumptionKey(item))));
    } else {
      required = configured;
    }
  }
  const oldByKey = new Map<string, RequiredConsumption>();
  if (existingConsumption?.consumedAt) {
    for (const item of previous) {
      oldByKey.set(consumptionKey(item), {
        bookingServiceId: item.bookingServiceId,
        serviceId: item.serviceId,
        stockId: item.stockId,
        staffId: item.staffId,
        quantity: item.quantity,
        stockQuantity: item.stockQuantity,
        unit: item.unit,
        configuredQuantity: item.configuredQuantity,
        configuredStockQuantity: item.configuredStockQuantity,
        configuredUnit: item.configuredUnit,
        extraQuantity: item.extraQuantity,
        extraStockQuantity: item.extraStockQuantity,
        extraItems: required.find((requiredItem) => requiredItem.stockId === item.stockId)?.extraItems ?? [],
        adjustmentReason: item.adjustmentReason,
      });
    }
  }
  const newByKey = new Map<string, RequiredConsumption>(required.map((item) => {
    const old = oldByKey.get(consumptionKey(item));
    const hasManualAdjustment = Boolean(old?.adjustmentReason);
    const quantity = hasManualAdjustment
      ? decimal(new Prisma.Decimal(old!.quantity).minus(old!.extraQuantity ?? 0).plus(item.extraQuantity ?? 0))
      : item.quantity;
    const stockQuantity = hasManualAdjustment
      ? decimal(new Prisma.Decimal(old!.stockQuantity).minus(old!.extraStockQuantity ?? 0).plus(item.extraStockQuantity ?? 0))
      : item.stockQuantity;
    return [consumptionKey(item), { ...item, quantity, stockQuantity }] as const;
  }));
  const deltasByStock = new Map<string, Prisma.Decimal>();
  const updatedStockQuantities = new Map<string, Prisma.Decimal>();

  for (const key of new Set([...oldByKey.keys(), ...newByKey.keys()])) {
    const oldItem = oldByKey.get(key);
    const newItem = newByKey.get(key);
    const stockId = newItem?.stockId ?? oldItem!.stockId;
    const delta = (newItem?.stockQuantity ?? new Prisma.Decimal(0)).minus(oldItem?.stockQuantity ?? 0);
    deltasByStock.set(stockId, (deltasByStock.get(stockId) ?? new Prisma.Decimal(0)).plus(delta));
  }

  for (const [stockId, delta] of deltasByStock) {
    if (delta.isZero()) continue;
    if (delta.isPositive()) {
      const changed = await tx.$queryRaw<Array<{ id: string; quantity: Prisma.Decimal }>>(Prisma.sql`
        UPDATE "InventoryStock"
        SET "quantity" = "quantity" - ${delta}
        WHERE "id" = ${stockId}
          AND "quantity" - "reservedQuantity" >= ${delta}
        RETURNING "id", "quantity"
      `);
      if (!changed.length) {
        const stock = await tx.inventoryStock.findUnique({ where: { id: stockId }, select: { id: true } });
        throw {
          status: 409,
          code: "INSUFFICIENT_INVENTORY",
          message: "There is not enough available inventory to complete this booking.",
          details: { stockId: stock?.id ?? stockId },
        };
      }
      updatedStockQuantities.set(stockId, changed[0].quantity);
    } else {
      const updated = await tx.inventoryStock.update({
        where: { id: stockId },
        data: { quantity: { increment: delta.abs() } },
      });
      updatedStockQuantities.set(stockId, updated.quantity);
    }
  }

  await completeConsumptionSync(
    tx,
    bookingId,
    shouldConsume,
    existingConsumption,
    required,
    oldByKey,
    newByKey,
    deltasByStock,
    updatedStockQuantities,
    actorId,
  );
}

async function inventoryFeatureEnabled(tx: InventoryTx, bookingId: string) {
  const booking = await tx.booking.findUnique({
    where: { id: bookingId },
    select: { salon: { select: { ownerId: true, parent: { select: { ownerId: true } } } } },
  });
  if (!booking) throw { status: 404, code: "BOOKING_NOT_FOUND", message: "Booking not found." };
  const ownerId = booking.salon.parent?.ownerId ?? booking.salon.ownerId;
  const feature = await tx.subscriptionFeature.findUnique({
    where: { key: "inventory_management" },
    select: { id: true, isActive: true },
  });
  if (!feature?.isActive) return false;
  const now = new Date();
  const subscription = await tx.subscription.findFirst({
    where: {
      vendorId: ownerId,
      plan: { isActive: true },
      status: { in: ["ACTIVE", "TRIALING", "PAST_DUE"] },
      startsAt: { lte: now },
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
    },
    orderBy: { createdAt: "desc" },
    select: { planId: true },
  });
  if (!subscription) return false;
  const planFeature = await tx.subscriptionPlanFeature.findUnique({
    where: { planId_featureId: { planId: subscription.planId, featureId: feature.id } },
    select: { enabled: true },
  });
  return planFeature?.enabled ?? false;
}

async function assertBookingInventoryAccess(bookingId: string, actor: Actor) {
    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      select: {
        salonId: true,
        branchId: true,
        salon: { select: { id: true, parentId: true, ownerId: true, parent: { select: { ownerId: true } } } },
      },
    });
    if (!booking) throw { status: 404, code: "BOOKING_NOT_FOUND", message: "Booking not found." };
    if (isAdmin(actor.roles)) return booking;
    if (actor.roles.includes("VENDOR")) {
      const ownerId = booking.salon.parent?.ownerId ?? booking.salon.ownerId;
      if (ownerId !== actor.userId) throw { status: 404, code: "BOOKING_NOT_FOUND", message: "Booking not found." };
      return booking;
    }
    if (!await hasSalonPermission(booking.salonId, actor.userId, actor.roles)
      || (booking.branchId && !await hasSalonPermission(booking.branchId, actor.userId, actor.roles))) {
      throw { status: 403, code: "BOOKING_ACCESS_DENIED", message: "You do not have access to this booking." };
    }
    return booking;
  }

  export async function addExtraBookingInventoryConsumption(
    input: {
      bookingId: string;
      salonId?: string;
      branchId?: string | null;
      extraConsumptions: Array<{
        inventoryProductId: string;
        stockId?: string;
        variantId?: string;
        quantity: number | string;
        unit: InventoryConsumptionUnit;
        reason?: string;
      }>;
    },
    actor: Actor,
    idempotencyKey: string,
  ) {
    await assertBookingInventoryAccess(input.bookingId, actor);
    if (!idempotencyKey || idempotencyKey.length > 200) {
      throw { status: 400, code: "IDEMPOTENCY_KEY_REQUIRED", message: "Provide an Idempotency-Key header of at most 200 characters." };
    }
    const requestItems = input.extraConsumptions.map((item) => ({
      inventoryProductId: item.inventoryProductId,
      stockId: item.stockId ?? null,
      variantId: item.variantId ?? null,
      quantity: decimal(item.quantity).toString(),
      unit: item.unit,
      reason: item.reason?.trim() || null,
    }));
    const requestHash = hashExtraConsumptionPayload({
      salonId: input.salonId ?? null,
      branchId: input.branchId ?? null,
      items: requestItems,
    });

    return prisma.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "Booking" WHERE "id" = ${input.bookingId} FOR UPDATE`);
      await assertInventoryEnabled(tx, input.bookingId);
      const booking = await tx.booking.findUnique({
        where: { id: input.bookingId },
        include: {
          salon: { select: { id: true, parentId: true, ownerId: true, parent: { select: { ownerId: true } } } },
          services: { select: { id: true, serviceId: true, comboId: true, status: true } },
          billingInvoice: { select: { status: true } },
        },
      });
      if (!booking) throw { status: 404, code: "BOOKING_NOT_FOUND", message: "Booking not found." };
      if (booking.status === "CANCELLED" || booking.status === "NO_SHOW") {
        throw { status: 409, code: "BOOKING_NOT_ACTIVE", message: "Extra consumption cannot be added to a cancelled or missed booking." };
      }
      const rootSalonId = booking.salon.parentId ?? booking.salonId;
      const branchId = booking.branchId ?? (booking.salon.parentId ? booking.salonId : null);
      if (input.salonId && input.salonId !== rootSalonId && input.salonId !== booking.salonId) {
        throw { status: 400, code: "BOOKING_SALON_MISMATCH", message: "The supplied salon does not match the booking." };
      }
      if (input.branchId !== undefined && input.branchId !== branchId) {
        throw { status: 400, code: "BOOKING_BRANCH_MISMATCH", message: "The supplied branch does not match the booking." };
      }
      const existing = await tx.inventoryExtraConsumption.findMany({
        where: { bookingId: booking.id, idempotencyKey },
        orderBy: { entryIndex: "asc" },
      });
      if (existing.length) {
        if (existing[0].requestHash !== requestHash) {
          throw { status: 409, code: "IDEMPOTENCY_KEY_REUSED", message: "This Idempotency-Key was already used with a different request." };
        }
        return { items: existing, duplicate: true };
      }

      const ownerId = booking.salon.parent?.ownerId ?? booking.salon.ownerId;
      const anchorService = booking.services.find(({ status }) => status === "COMPLETED") ?? booking.services[0];
      let anchorServiceId = anchorService?.serviceId ?? null;
      if (!anchorServiceId && anchorService?.comboId) {
        anchorServiceId = (await tx.comboItem.findFirst({
          where: { comboId: anchorService.comboId },
          orderBy: { id: "asc" },
          select: { serviceId: true },
        }))?.serviceId ?? null;
      }
      const staff = await tx.salonStaff.findFirst({
        where: { userId: actor.userId, salonId: { in: [rootSalonId, ...(branchId ? [branchId] : [])] } },
        select: { id: true },
      });
      const createData: Prisma.InventoryExtraConsumptionCreateManyInput[] = [];
      for (const [entryIndex, item] of input.extraConsumptions.entries()) {
        const candidates = await tx.inventoryStock.findMany({
          where: {
            ...(item.stockId ? { id: item.stockId } : {}),
            salonId: rootSalonId,
            ...(branchId ? { OR: [{ branchId }, { branchId: null }] } : { branchId: null }),
            variant: {
              productId: item.inventoryProductId,
              ...(item.variantId ? { id: item.variantId } : {}),
              status: "ACTIVE",
              product: { status: "ACTIVE" },
            },
            vendorProduct: { vendorId: ownerId, listingStatus: "ACTIVE" },
          },
          include: { variant: true, vendorProduct: { select: { vendorId: true } } },
          orderBy: [{ branchId: "desc" }, { id: "asc" }],
        });
        if (!candidates.length) {
          throw { status: 404, code: "INVENTORY_PRODUCT_NOT_FOUND", message: "The selected product has no active stock at this salon or branch." };
        }
        const variants = new Set(candidates.map(({ variantId }) => variantId));
        if (!item.stockId && !item.variantId && variants.size > 1) {
          throw { status: 400, code: "INVENTORY_VARIANT_REQUIRED", message: "Select a variant or stock item for this product." };
        }
        const stock = branchId
          ? candidates.find(({ branchId: stockBranchId }) => stockBranchId === branchId) ?? candidates[0]
          : candidates.find(({ branchId: stockBranchId }) => stockBranchId === null);
        if (!stock) {
          throw { status: 404, code: "INVENTORY_STOCK_NOT_FOUND", message: "The selected product has no stock in this salon scope." };
        }
        if (item.stockId && branchId && stock.branchId === null) {
          const branchStock = await tx.inventoryStock.findFirst({
            where: {
              salonId: rootSalonId,
              branchId,
              variantId: stock.variantId,
              vendorProduct: { vendorId: ownerId, listingStatus: "ACTIVE" },
            },
            select: { id: true },
          });
          if (branchStock) {
            throw { status: 400, code: "INVENTORY_BRANCH_STOCK_REQUIRED", message: "Use the branch-specific stock item for this product." };
          }
        }
        const quantity = decimal(item.quantity);
        const stockQuantity = decimal(mappingStockQuantity(quantity, item.unit, stock));
        if (stockQuantity.lte(0)) {
          throw { status: 400, code: "INVALID_CONSUMPTION_QUANTITY", message: "Extra consumption must be greater than zero." };
        }
        createData.push({
          bookingId: booking.id,
          bookingServiceId: anchorService?.id ?? null,
          serviceId: anchorServiceId,
          stockId: stock.id,
          staffId: staff?.id ?? null,
          addedById: actor.userId,
          idempotencyKey,
          requestHash,
          entryIndex,
          quantity,
          stockQuantity,
          unit: item.unit,
          reason: item.reason?.trim() || null,
        });
      }
      await tx.inventoryExtraConsumption.createMany({ data: createData });
      const items = await tx.inventoryExtraConsumption.findMany({
        where: { bookingId: booking.id, idempotencyKey },
        orderBy: { entryIndex: "asc" },
      });
      if (booking.services.some(({ status }) => status === "COMPLETED")) {
        await syncBookingInventoryConsumption(tx, booking.id, true, actor.userId);
      }
      return { items, duplicate: false };
    });
  }

  export async function listExtraBookingInventoryConsumption(
    query: {
      bookingId?: string;
      salonId?: string;
      branchId?: string;
      productId?: string;
      staffId?: string;
      startDate?: string;
      endDate?: string;
      page: number;
      limit: number;
    },
    actor: Actor,
  ) {
    const where: Prisma.InventoryExtraConsumptionWhereInput = {};
    if (query.bookingId) {
      await assertBookingInventoryAccess(query.bookingId, actor);
      where.bookingId = query.bookingId;
    } else {
      if (!query.salonId && !query.branchId) {
        throw { status: 400, code: "INVENTORY_SCOPE_REQUIRED", message: "Provide bookingId, salonId, or branchId." };
      }
      const selectedSalon = query.salonId ?? query.branchId!;
      const salon = await prisma.salon.findUnique({
        where: { id: selectedSalon },
        select: { id: true, parentId: true, ownerId: true, parent: { select: { ownerId: true } } },
      });
      if (!salon) throw { status: 404, code: "SALON_NOT_FOUND", message: "Salon not found." };
      const rootId = salon.parentId ?? salon.id;
      const branchId = query.branchId ?? (salon.parentId ? salon.id : undefined);
      const ownerId = salon.parent?.ownerId ?? salon.ownerId;
      if (!isAdmin(actor.roles)
        && !(actor.roles.includes("VENDOR") && actor.userId === ownerId)
        && (!await hasSalonPermission(rootId, actor.userId, actor.roles)
          || (branchId && !await hasSalonPermission(branchId, actor.userId, actor.roles)))) {
        throw { status: 403, code: "INVENTORY_ACCESS_DENIED", message: "You do not have access to this salon or branch." };
      }
      where.booking = {
        salonId: rootId,
        ...(branchId ? { branchId } : {}),
      };
    }
    if (query.productId) where.stock = { variant: { productId: query.productId } };
    if (query.staffId) where.staffId = query.staffId;
    if (query.startDate || query.endDate) {
      where.createdAt = {
        ...(query.startDate && { gte: new Date(query.startDate) }),
        ...(query.endDate && { lte: new Date(query.endDate) }),
      };
    }
    const skip = (query.page - 1) * query.limit;
    const [items, total] = await Promise.all([
      prisma.inventoryExtraConsumption.findMany({
        where,
        include: {
          stock: { include: { variant: { include: { product: true } }, branch: { select: { id: true, name: true } } } },
          booking: { select: { id: true, bookingNumber: true } },
          staff: { select: { id: true, user: { select: { firstName: true, lastName: true } } } },
          addedBy: { select: { id: true, firstName: true, lastName: true } },
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip,
        take: query.limit,
      }),
      prisma.inventoryExtraConsumption.count({ where }),
    ]);
    return { items, pagination: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) } };
  }

  export async function getInventoryConsumptionRecord(id: string, actor: Actor) {
    const parent = await prisma.bookingInventoryConsumption.findUnique({ where: { id }, select: { bookingId: true } });
    const item = parent
      ? null
      : await prisma.bookingInventoryConsumptionItem.findUnique({ where: { id }, select: { bookingId: true } });
    const extra = parent || item
      ? null
      : await prisma.inventoryExtraConsumption.findUnique({ where: { id }, select: { bookingId: true } });
    const bookingId = parent?.bookingId ?? item?.bookingId ?? extra?.bookingId;
    if (!bookingId) throw { status: 404, code: "CONSUMPTION_NOT_FOUND", message: "Inventory consumption record not found." };
    await assertBookingInventoryAccess(bookingId, actor);
    if (extra) return prisma.inventoryExtraConsumption.findUnique({
      where: { id },
      include: { stock: { include: { variant: { include: { product: true } } } }, addedBy: { select: { id: true, firstName: true, lastName: true } } },
    });
    return getBookingInventoryConsumption(bookingId, actor);
  }

  export async function previewBookingInventoryConsumption(bookingId: string, actor: Actor) {
    await assertBookingInventoryAccess(bookingId, actor);
    const required = await prisma.$transaction((tx) => requiredConsumption(tx, bookingId));
    const stockIds = [...new Set(required.map(({ stockId }) => stockId))];
    const serviceIds = [...new Set(required.map(({ serviceId }) => serviceId))];
    const [stocks, services] = await Promise.all([
      stockIds.length ? prisma.inventoryStock.findMany({
        where: { id: { in: stockIds } },
        include: { variant: { include: { product: { include: { category: true } } } } },
      }) : [],
      serviceIds.length ? prisma.service.findMany({
        where: { id: { in: serviceIds } },
        include: { category: true },
      }) : [],
    ]);
    const stockById = new Map(stocks.map((stock) => [stock.id, stock]));
    const serviceById = new Map(services.map((service) => [service.id, service]));
    const items = required.map((item) => {
      const stock = stockById.get(item.stockId)!;
      const service = serviceById.get(item.serviceId)!;
      return {
        bookingServiceId: item.bookingServiceId,
        serviceId: item.serviceId,
        serviceName: service.name,
        stockId: item.stockId,
        productId: stock.variant.productId,
        productName: stock.variant.product.name,
        category: stock.variant.product.category?.name ?? null,
        quantity: item.quantity,
        unit: item.unit,
      };
    });
    const totals = new Map<string, { productId: string; productName: string; category: string | null; quantity: Prisma.Decimal; unit: InventoryConsumptionUnit }>();
    for (const item of items) {
      const key = `${item.productId}:${item.unit}`;
      const total = totals.get(key);
      if (total) total.quantity = total.quantity.plus(item.quantity);
      else totals.set(key, {
        productId: item.productId,
        productName: item.productName,
        category: item.category,
        quantity: new Prisma.Decimal(item.quantity),
        unit: item.unit,
      });
    }
    return { items, totals: [...totals.values()] };
  }

  export async function estimateBookingInventory(bookingId: string, actor: Actor) {
    const booking = await assertBookingInventoryAccess(bookingId, actor);
    try {
      const required = await prisma.$transaction((tx) => requiredConsumption(tx, bookingId));
      if (!required.length) {
        return {
          available: false,
          configured: false,
          items: [],
          message: "No inventory consumption settings are configured for the selected services.",
        };
      }

      const ownerId = booking.salon.parent?.ownerId ?? booking.salon.ownerId;
      if (!await hasFeature(ownerId, "inventory_management")) {
        return {
          available: false,
          configured: false,
          items: [],
          message: "Inventory tracking is not enabled for this salon.",
        };
      }

      const stockIds = [...new Set(required.map(({ stockId }) => stockId))];
      const stocks = await prisma.inventoryStock.findMany({
        where: { id: { in: stockIds } },
        include: { variant: { include: { product: { include: { category: true } } } } },
      });
      const stockById = new Map(stocks.map((stock) => [stock.id, stock]));
      const totals = new Map<string, {
        productId: string;
        productName: string;
        categoryName: string | null;
        unit: InventoryConsumptionUnit;
        requiredQuantity: Prisma.Decimal;
        availableQuantity: Prisma.Decimal;
      }>();
      const countedStocks = new Set<string>();
      for (const item of required) {
        const stock = stockById.get(item.stockId);
        if (!stock) throw { status: 409, code: "INVENTORY_STOCK_UNAVAILABLE", message: "An inventory stock record is unavailable." };
        const key = `${stock.variant.productId}:${item.unit}`;
        const total = totals.get(key) ?? {
          productId: stock.variant.productId,
          productName: stock.variant.product.name,
          categoryName: stock.variant.product.category?.name ?? null,
          unit: item.unit,
          requiredQuantity: new Prisma.Decimal(0),
          availableQuantity: new Prisma.Decimal(0),
        };
        total.requiredQuantity = total.requiredQuantity.plus(item.quantity);
        if (!countedStocks.has(`${key}:${stock.id}`)) {
          const stockAvailable = stock.quantity.minus(stock.reservedQuantity);
          const available = stockAvailable.isNegative() ? new Prisma.Decimal(0) : stockAvailable;
          total.availableQuantity = total.availableQuantity.plus(stockQuantityAsUnit(
            available,
            item.unit,
            stock.variant,
          ));
          countedStocks.add(`${key}:${stock.id}`);
        }
        totals.set(key, total);
      }
      const items = [...totals.values()].map((item) => {
        const remainingQuantity = item.availableQuantity.minus(item.requiredQuantity);
        return {
          productId: item.productId,
          productName: item.productName,
          categoryName: item.categoryName,
          requiredQuantity: Number(item.requiredQuantity),
          availableQuantity: Number(item.availableQuantity),
          unit: item.unit,
          remainingQuantity: Number(remainingQuantity),
          stockStatus: remainingQuantity.isNegative() ? "INSUFFICIENT" : remainingQuantity.isZero() ? "OUT_OF_STOCK" : "AVAILABLE",
        };
      });
      return { available: true, configured: true, items };
    } catch (error) {
      console.error("booking_inventory_estimate_failed", {
        bookingId,
        error: error instanceof Error ? error.message : error,
      });
      return {
        available: false,
        configured: true,
        items: [],
        message: "Inventory estimate is unavailable. Try again later; stock availability is determined by the backend.",
      };
    }
  }

  export async function getBookingInventoryConsumption(bookingId: string, actor: Actor) {
    const booking = await assertBookingInventoryAccess(bookingId, actor);
    const [consumption, items, transactions, extraConsumptions] = await Promise.all([
      prisma.bookingInventoryConsumption.findUnique({ where: { bookingId }, select: { consumedAt: true } }),
      prisma.bookingInventoryConsumptionItem.findMany({
        where: { bookingId },
        include: {
          service: { select: { name: true } },
          stock: { include: { variant: { include: { product: { include: { category: true } } } } } },
        },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      }),
      prisma.inventoryTransaction.findMany({
        where: { bookingId },
        include: {
          stock: { include: { variant: { include: { product: { include: { category: true } } } } } },
          service: { select: { name: true } },
          bookingService: { select: { name: true } },
        },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      }),
      prisma.inventoryExtraConsumption.findMany({
        where: { bookingId },
        include: {
          stock: { include: { variant: { include: { product: true } } } },
          addedBy: { select: { id: true, firstName: true, lastName: true } },
          staff: { select: { id: true, user: { select: { firstName: true, lastName: true } } } },
        },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      }),
    ]);
    const defaults = consumption?.consumedAt
      ? { items: [] as never[], totals: [] as never[] }
      : await previewBookingInventoryConsumption(bookingId, actor);
    return {
      finalized: Boolean(consumption?.consumedAt),
      items,
      transactions,
      extraConsumptions,
      defaults: defaults.items,
      totals: defaults.totals,
      salonId: booking.salonId,
      branchId: booking.branchId,
    };
  }

  async function assertInventoryEnabled(tx: InventoryTx, bookingId: string) {
    if (!await inventoryFeatureEnabled(tx, bookingId)) {
      throw { status: 403, code: "INVENTORY_MODULE_DISABLED", message: "Inventory is not enabled for this salon." };
    }
  }

  export async function listBookingInventoryProducts(
    bookingId: string,
    actor: Actor,
    categoryId?: string,
  ) {
    const booking = await assertBookingInventoryAccess(bookingId, actor);
    const ownerId = booking.salon.parent?.ownerId ?? booking.salon.ownerId;
    if (!await hasFeature(ownerId, "inventory_management")) {
      throw { status: 403, code: "INVENTORY_MODULE_DISABLED", message: "Inventory is not enabled for this salon." };
    }
    const rootSalonId = booking.salon.parentId ?? booking.salonId;
    const branchId = booking.branchId ?? (booking.salon.parentId ? booking.salonId : null);
    const stocks = await prisma.inventoryStock.findMany({
      where: {
        salonId: rootSalonId,
        ...(branchId
          ? { OR: [{ branchId }, { branchId: null }] }
          : { branchId: null }),
        vendorProduct: { listingStatus: "ACTIVE" },
        variant: {
          status: "ACTIVE",
          product: {
            status: "ACTIVE",
            ...(categoryId ? { categoryId } : {}),
            category: { is: { status: "ACTIVE" } },
          },
        },
      },
      include: {
        variant: { include: { product: { include: { category: true } } } },
        vendorProduct: { select: { vendorId: true, listingStatus: true } },
      },
      orderBy: [{ updatedAt: "desc" }],
    });
    const preferred = new Map<string, typeof stocks[number]>();
    for (const stock of stocks) {
      if (stock.vendorProduct.vendorId !== ownerId || stock.vendorProduct.listingStatus !== "ACTIVE") continue;
      const key = `${stock.variant.productId}:${stock.variant.id}`;
      const current = preferred.get(key);
      if (!current || (branchId && stock.branchId === branchId)) preferred.set(key, stock);
    }
    return [...preferred.values()].map((stock) => {
      const units: InventoryConsumptionUnit[] = stock.variant.stockUnit
        ? inventoryUnitOptions
          .filter(({ category, packageUnit }) => category === stock.variant.unitCategory && !packageUnit)
          .map(({ unit }) => unit)
        : ["PIECE", "UNIT", "PACK"];
      if (stock.variant.stockUnit && !units.includes(stock.variant.stockUnit)) {
        units.push(stock.variant.stockUnit);
      }
      if (stock.variant.purchaseUnit && !units.includes(stock.variant.purchaseUnit)) {
        units.push(stock.variant.purchaseUnit);
      }
      if (!stock.variant.stockUnit && stock.variant.volume !== null && stock.variant.volumeUnit) units.push("ML", "LITRE", "L");
      if (!stock.variant.stockUnit && stock.variant.weight !== null && stock.variant.weightUnit) units.push("MG", "G", "GRAM", "KG");
      const available = stock.quantity.minus(stock.reservedQuantity);
      const availableStock = available.isNegative() ? new Prisma.Decimal(0) : available;
      return {
        stockId: stock.id,
        productId: stock.variant.productId,
        variantId: stock.variant.id,
        categoryId: stock.variant.product.categoryId,
        categoryName: stock.variant.product.category?.name ?? null,
        productName: stock.variant.product.name,
        variantName: stock.variant.name,
        availableStock: Number(availableStock),
        stockUnit: stock.variant.stockUnit ?? "PACK",
        availableByUnit: Object.fromEntries(units.map((unit) => [
          unit,
          Number(stockQuantityAsUnit(availableStock, unit, stock.variant)),
        ])),
        units,
      };
    });
  }

  export async function replaceDraftBookingInventoryConsumption(
    bookingId: string,
    actor: Actor,
    items: ActualConsumptionInput[],
  ) {
    await assertBookingInventoryAccess(bookingId, actor);
    const keys = items.map(({ serviceId, stockId }) => `${serviceId}:${stockId}`);
    if (new Set(keys).size !== keys.length) {
      throw { status: 400, code: "DUPLICATE_CONSUMPTION_ITEM", message: "Each product may only be entered once per service." };
    }
    for (const item of items) {
      if (new Prisma.Decimal(item.quantity).lte(0)) {
        throw { status: 400, code: "INVALID_CONSUMPTION_QUANTITY", message: "Actual consumption must be a positive decimal quantity." };
      }
    }
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "Booking" WHERE "id" = ${bookingId} FOR UPDATE`);
      await assertInventoryEnabled(tx, bookingId);
      const booking = await tx.booking.findUnique({
        where: { id: bookingId },
        select: {
          salonId: true,
          branchId: true,
          status: true,
          salon: { select: { id: true, parentId: true, ownerId: true, parent: { select: { ownerId: true } } } },
          services: { select: { id: true, serviceId: true, comboId: true, quantity: true } },
        },
      });
      if (!booking) throw { status: 404, code: "BOOKING_NOT_FOUND", message: "Booking not found." };
      const rootSalonId = booking.salon.parentId ?? booking.salonId;
      const branchId = booking.branchId ?? (booking.salon.parentId ? booking.salonId : null);
      if (booking.status === "DONE") {
        throw { status: 409, code: "CONSUMPTION_FINALIZED", message: "Use an authorized adjustment after service completion." };
      }
      const stockIds = [...new Set(items.map(({ stockId }) => stockId))];
      const serviceIds = [...new Set(items.map(({ serviceId }) => serviceId))];
      const comboIds = booking.services.map(({ comboId }) => comboId).filter((id): id is string => Boolean(id));
      const comboItems = comboIds.length ? await tx.comboItem.findMany({
        where: { comboId: { in: comboIds }, serviceId: { in: serviceIds } },
        select: { comboId: true, serviceId: true },
      }) : [];
      const bookingServiceByService = new Map<string, typeof booking.services[number]>();
      for (const serviceId of serviceIds) {
        const direct = booking.services.find((service) => service.serviceId === serviceId);
        const combo = direct ? undefined : booking.services.find((service) =>
          service.comboId && comboItems.some((item) => item.comboId === service.comboId && item.serviceId === serviceId));
        if (direct ?? combo) bookingServiceByService.set(serviceId, direct ?? combo!);
      }
      if (serviceIds.some((serviceId) => !bookingServiceByService.has(serviceId))) {
        throw { status: 400, code: "SERVICE_NOT_IN_BOOKING", message: "Each consumption service must belong to this booking." };
      }
      const stocks = stockIds.length ? await tx.inventoryStock.findMany({
        where: {
          id: { in: stockIds },
          salonId: rootSalonId,
          ...(branchId
            ? { OR: [{ branchId }, { branchId: null }] }
            : { branchId: null }),
          vendorProduct: { listingStatus: "ACTIVE" },
          variant: { status: "ACTIVE", product: { status: "ACTIVE" } },
        },
        include: {
          variant: { include: { product: { include: { category: true } } } },
          vendorProduct: { select: { vendorId: true, listingStatus: true } },
        },
      }) : [];
      if (stocks.length !== stockIds.length) {
        throw { status: 400, code: "INVENTORY_STOCK_OUT_OF_SCOPE", message: "Select active inventory stock belonging to this salon or branch." };
      }
      const salon = await tx.salon.findUnique({
        where: { id: rootSalonId },
        select: { ownerId: true },
      });
      const ownerId = salon?.ownerId ?? booking.salon.parent?.ownerId ?? booking.salon.ownerId;
      if (!ownerId || stocks.some(({ vendorProduct }) => vendorProduct.vendorId !== ownerId)) {
        throw { status: 400, code: "INVENTORY_STOCK_OUT_OF_SCOPE", message: "Selected inventory does not belong to this salon owner." };
      }
      const stockById = new Map(stocks.map((stock) => [stock.id, stock]));
      const rows = items.map((item) => {
        const stock = stockById.get(item.stockId)!;
        const quantity = decimal(item.quantity);
        const stockQuantity = decimal(mappingStockQuantity(quantity, item.unit, stock));
        const bookingService = bookingServiceByService.get(item.serviceId)!;
        const configuredUnit = stock.automaticConsumptionEnabled && stock.defaultConsumptionUnit
          ? stock.defaultConsumptionUnit
          : null;
        const configuredQuantity = stock.automaticConsumptionEnabled && stock.defaultConsumptionQuantity && configuredUnit
          ? stock.defaultConsumptionQuantity.mul(bookingService.quantity)
          : new Prisma.Decimal(0);
        const configuredStockQuantity = configuredUnit && configuredQuantity.gt(0)
          ? decimal(mappingStockQuantity(configuredQuantity, configuredUnit, stock))
          : new Prisma.Decimal(0);
        return {
          bookingId,
          bookingServiceId: bookingService.id,
          serviceId: item.serviceId,
          stockId: item.stockId,
          quantity,
          stockQuantity,
          configuredQuantity,
          configuredStockQuantity,
          configuredUnit,
          extraQuantity: new Prisma.Decimal(0),
          extraStockQuantity: new Prisma.Decimal(0),
          unit: item.unit,
          adjustmentReason: stockQuantity.eq(configuredStockQuantity)
            ? null
            : item.adjustmentReason?.trim() || "Manual actual consumption override",
        };
      });
      const consumption = await tx.bookingInventoryConsumption.upsert({
        where: { bookingId },
        create: { bookingId, consumedAt: null },
        update: { consumedAt: null },
        select: { id: true },
      });
      await tx.bookingInventoryConsumptionItem.deleteMany({ where: { bookingId } });
      if (rows.length) {
        await tx.bookingInventoryConsumptionItem.createMany({
          data: rows.map((row) => ({ ...row, bookingInventoryConsumptionId: consumption.id })),
        });
      }
    });
    return getBookingInventoryConsumption(bookingId, actor);
  }

  export async function adjustBookingInventoryConsumption(
    bookingId: string,
    actor: Actor,
    items: ActualConsumptionAdjustment[],
  ) {
    await assertBookingInventoryAccess(bookingId, actor);
    if (new Set(items.map(({ id }) => id)).size !== items.length) {
      throw { status: 400, code: "DUPLICATE_CONSUMPTION_ITEM", message: "Consumption item IDs must be unique." };
    }
    for (const item of items) {
      const quantity = new Prisma.Decimal(item.quantity);
      if (quantity.isNegative() || quantity.gt("99999999.999999")) {
        throw { status: 400, code: "INVALID_CONSUMPTION_QUANTITY", message: "Actual consumption must be a non-negative decimal quantity." };
      }
    }
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "Booking" WHERE "id" = ${bookingId} FOR UPDATE`);
      const booking = await tx.booking.findUnique({
        where: { id: bookingId },
        select: { status: true, customerId: true, staffId: true, billingInvoice: { select: { id: true } } },
      });
      if (!booking) throw { status: 404, code: "BOOKING_NOT_FOUND", message: "Booking not found." };
      if (booking.status === "CANCELLED" || booking.status === "NO_SHOW") {
        throw { status: 409, code: "BOOKING_NOT_COMPLETED", message: "Actual inventory consumption can only be adjusted after service completion." };
      }
      const consumption = await tx.bookingInventoryConsumption.findUnique({ where: { bookingId }, select: { id: true } });
      if (!consumption) throw { status: 404, code: "CONSUMPTION_NOT_FOUND", message: "This booking has no recorded inventory consumption." };
      const currentItems = await tx.bookingInventoryConsumptionItem.findMany({
        where: { bookingId, id: { in: items.map(({ id }) => id) } },
        include: { stock: { include: { variant: true } }, bookingService: { select: { status: true } } },
      });
      if (currentItems.length !== items.length) {
        throw { status: 400, code: "INVALID_CONSUMPTION_ITEM", message: "One or more consumption items do not belong to this booking." };
      }
      for (const input of items) {
        const current = currentItems.find(({ id }) => id === input.id)!;
        if (current.bookingService.status !== "COMPLETED") {
          throw { status: 409, code: "SERVICE_NOT_COMPLETED", message: "Actual consumption can only be adjusted for completed services." };
        }
        const quantity = decimal(input.quantity);
        const stockQuantity = decimal(mappingStockQuantity(quantity, current.unit, current.stock));
        const delta = stockQuantity.minus(current.stockQuantity);
        let previousQuantity = current.stock.quantity;
        let updatedQuantity = current.stock.quantity;
        if (delta.isPositive()) {
          const changed = await tx.$queryRaw<Array<{ id: string; quantity: Prisma.Decimal }>>(Prisma.sql`
            UPDATE "InventoryStock"
            SET "quantity" = "quantity" - ${delta}
            WHERE "id" = ${current.stockId}
              AND "quantity" - "reservedQuantity" >= ${delta}
            RETURNING "id", "quantity"
          `);
          if (!changed.length) {
            throw { status: 409, code: "INSUFFICIENT_INVENTORY", message: "There is not enough available inventory for this consumption adjustment." };
          }
          updatedQuantity = changed[0].quantity;
          previousQuantity = updatedQuantity.plus(delta);
        } else if (delta.isNegative()) {
          const updated = await tx.inventoryStock.update({
            where: { id: current.stockId },
            data: { quantity: { increment: delta.abs() } },
          });
          updatedQuantity = updated.quantity;
          previousQuantity = updatedQuantity.minus(delta.abs());
        }
        if (!delta.isZero()) {
          const consumptionDelta = quantity.minus(current.quantity);
          const adjustmentReason = stockQuantity.eq(current.configuredStockQuantity)
            ? null
            : input.adjustmentReason?.trim() || "Manual actual consumption override";
          await tx.inventoryTransaction.create({
            data: {
              stockId: current.stockId,
              productId: current.stock.variant.productId,
              type: delta.isPositive() ? "SERVICE_CONSUMPTION" : "REVERSAL",
              quantity: delta.abs(),
              unit: current.stock.variant.stockUnit ?? stockUnit(current.unit),
              consumptionQuantity: consumptionDelta.abs(),
              consumptionUnit: current.unit,
              defaultConsumptionQuantity: current.configuredStockQuantity,
              actualConsumptionQuantity: stockQuantity,
              consumptionDifference: stockQuantity.minus(current.configuredStockQuantity),
              adjustmentReason,
              previousQuantity,
              updatedQuantity,
              createdById: actor.userId,
              referenceType: "BOOKING",
              referenceId: bookingId,
              bookingId,
              invoiceId: booking.billingInvoice?.id,
              customerId: booking.customerId,
              staffId: current.staffId ?? booking.staffId,
              bookingServiceId: current.bookingServiceId,
              serviceId: current.serviceId,
              note: "Actual service consumption adjustment",
            },
          });
        }
        await tx.bookingInventoryConsumptionItem.update({
          where: { id: current.id },
          data: {
            quantity,
            stockQuantity,
            adjustmentReason: stockQuantity.eq(current.configuredStockQuantity)
              ? null
              : input.adjustmentReason?.trim() || "Manual actual consumption override",
          },
        });
        await evaluateInventoryLowStock(tx, current.stockId);
      }
    });
    return getBookingInventoryConsumption(bookingId, actor);
  }

  export async function updateBookingInventoryConsumptionItem(
    bookingId: string,
    consumptionId: string,
    actor: Actor,
    quantityValue: number | string,
    adjustmentReason?: string,
  ) {
    const quantity = new Prisma.Decimal(quantityValue);
    if (quantity.lte(0) || quantity.gt("99999999.999999")) {
      throw { status: 400, code: "INVALID_CONSUMPTION_QUANTITY", message: "Actual consumption must be a positive decimal quantity." };
    }
    await assertBookingInventoryAccess(bookingId, actor);
    const finalized = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "Booking" WHERE "id" = ${bookingId} FOR UPDATE`);
      const consumption = await tx.bookingInventoryConsumption.findUnique({
        where: { bookingId },
        select: { consumedAt: true },
      });
      const item = await tx.bookingInventoryConsumptionItem.findFirst({
        where: { id: consumptionId, bookingId },
        include: { stock: { include: { variant: true } } },
      });
      if (!item) throw { status: 404, code: "CONSUMPTION_ITEM_NOT_FOUND", message: "Inventory consumption item not found." };
      if (consumption?.consumedAt) return true;
      const booking = await tx.booking.findUnique({ where: { id: bookingId }, select: { status: true } });
      if (!booking || booking.status === "DONE") {
        throw { status: 409, code: "CONSUMPTION_FINALIZED", message: "This booking's inventory consumption has already been finalized." };
      }
      const stockQuantity = decimal(mappingStockQuantity(quantity, item.unit, item.stock));
      await tx.bookingInventoryConsumptionItem.update({
        where: { id: consumptionId },
        data: {
          quantity: decimal(quantity),
          stockQuantity,
          adjustmentReason: stockQuantity.eq(item.configuredStockQuantity)
            ? null
            : adjustmentReason?.trim() || "Manual actual consumption override",
        },
      });
      return false;
    });
    if (finalized) {
      return adjustBookingInventoryConsumption(bookingId, actor, [{
        id: consumptionId,
        quantity: quantity.toString(),
        adjustmentReason,
      }]);
    }
    return getBookingInventoryConsumption(bookingId, actor);
  }

  export async function deleteBookingInventoryConsumptionItem(
    bookingId: string,
    consumptionId: string,
    actor: Actor,
  ) {
    await assertBookingInventoryAccess(bookingId, actor);
    const finalized = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "Booking" WHERE "id" = ${bookingId} FOR UPDATE`);
      const consumption = await tx.bookingInventoryConsumption.findUnique({
        where: { bookingId },
        select: { consumedAt: true },
      });
      const item = await tx.bookingInventoryConsumptionItem.findFirst({
        where: { id: consumptionId, bookingId },
        select: { id: true },
      });
      if (!item) throw { status: 404, code: "CONSUMPTION_ITEM_NOT_FOUND", message: "Inventory consumption item not found." };
      if (consumption?.consumedAt) return true;
      const booking = await tx.booking.findUnique({ where: { id: bookingId }, select: { status: true } });
      if (!booking || booking.status === "DONE") {
        throw { status: 409, code: "CONSUMPTION_FINALIZED", message: "This booking's inventory consumption has already been finalized." };
      }
      await tx.bookingInventoryConsumptionItem.delete({ where: { id: consumptionId } });
      return false;
    });
    if (finalized) {
      return adjustBookingInventoryConsumption(bookingId, actor, [{ id: consumptionId, quantity: 0 }]);
    }
    return getBookingInventoryConsumption(bookingId, actor);
  }

async function completeConsumptionSync(
  tx: InventoryTx,
  bookingId: string,
  shouldConsume: boolean,
  existingConsumption: { id: string } | null,
  required: RequiredConsumption[],
  oldByKey: Map<string, RequiredConsumption>,
  newByKey: Map<string, RequiredConsumption>,
  deltasByStock: Map<string, Prisma.Decimal>,
  updatedStockQuantities: Map<string, Prisma.Decimal>,
  actorId?: string,
) {
  const booking = await tx.booking.findUnique({
    where: { id: bookingId },
    select: { customerId: true, staffId: true, billingInvoice: { select: { id: true } } },
  });
  if (!booking) throw { status: 404, code: "BOOKING_NOT_FOUND", message: "Booking not found." };
  const runningStockQuantities = new Map<string, Prisma.Decimal>();
  for (const key of new Set([...oldByKey.keys(), ...newByKey.keys()])) {
    const oldItem = oldByKey.get(key);
    const newItem = newByKey.get(key);
    const delta = (newItem?.stockQuantity ?? new Prisma.Decimal(0)).minus(oldItem?.stockQuantity ?? 0);
    if (delta.isZero()) continue;
    const stockId = newItem?.stockId ?? oldItem!.stockId;
    const stock = await tx.inventoryStock.findUnique({
      where: { id: stockId },
      select: { quantity: true, variant: { select: { productId: true, stockUnit: true } } },
    });
    if (!stock) throw new Error(`Inventory stock ${stockId} disappeared during consumption.`);
    const updatedQuantity = updatedStockQuantities.get(stockId) ?? stock.quantity;
    const previousQuantity = runningStockQuantities.get(stockId)
      ?? updatedQuantity.plus(deltasByStock.get(stockId) ?? 0);
    const nextQuantity = previousQuantity.minus(delta);
    runningStockQuantities.set(stockId, nextQuantity);
    const transactionBase = {
      stockId,
      productId: stock.variant.productId,
      unit: stock.variant.stockUnit ?? stockUnit(newItem?.unit ?? oldItem!.unit),
      previousQuantity,
      referenceType: "BOOKING",
      referenceId: bookingId,
      bookingId,
      bookingServiceId: newItem?.bookingServiceId ?? oldItem!.bookingServiceId,
      serviceId: newItem?.serviceId ?? oldItem!.serviceId,
      invoiceId: booking.billingInvoice?.id,
      customerId: booking.customerId,
      staffId: newItem?.staffId ?? oldItem?.staffId ?? booking.staffId,
      createdById: actorId,
    };
    if (delta.isNegative()) {
      await tx.inventoryTransaction.create({
        data: {
          ...transactionBase,
          type: "REVERSAL",
          quantity: delta.abs(),
          updatedQuantity: nextQuantity,
          consumptionQuantity: oldItem?.quantity ?? delta.abs(),
          consumptionUnit: oldItem?.unit,
          defaultConsumptionQuantity: oldItem?.configuredStockQuantity,
          actualConsumptionQuantity: oldItem?.stockQuantity,
          adjustmentReason: oldItem?.adjustmentReason,
          note: "Booking inventory reversal",
        },
      });
    } else {
      const priorDefault = oldItem?.configuredStockQuantity ?? new Prisma.Decimal(0);
      const currentDefault = newItem?.configuredStockQuantity ?? new Prisma.Decimal(0);
      const defaultIncrease = currentDefault.minus(priorDefault);
      const defaultDelta = defaultIncrease.isPositive()
        ? (defaultIncrease.gt(delta) ? delta : defaultIncrease)
        : new Prisma.Decimal(0);
      const extraStart = oldItem?.extraStockQuantity ?? new Prisma.Decimal(0);
      const extraParts: NonNullable<RequiredConsumption["extraItems"]> = [];
      let offset = extraStart;
      for (const item of newItem?.extraItems ?? []) {
        if (offset.gte(item.stockQuantity)) {
          offset = offset.minus(item.stockQuantity);
          continue;
        }
        const remainingQuantity = item.stockQuantity.minus(offset);
        const ratio = remainingQuantity.div(item.stockQuantity);
        extraParts.push({
          ...item,
          stockQuantity: remainingQuantity,
          quantity: decimal(item.quantity.mul(ratio)),
        });
        offset = new Prisma.Decimal(0);
      }
      let transactionQuantity = previousQuantity;
      const createConsumptionTransaction = async (
        type: "DEFAULT_CONSUMPTION" | "EXTRA_CONSUMPTION" | "SERVICE_CONSUMPTION",
        stockQuantity: Prisma.Decimal,
        quantity: Prisma.Decimal,
        unit: InventoryConsumptionUnit,
        extraConsumptionId?: string,
        reason?: string | null,
      ) => {
        if (stockQuantity.lte(0)) return;
        const updated = transactionQuantity.minus(stockQuantity);
        await tx.inventoryTransaction.create({
          data: {
            ...transactionBase,
            type,
            quantity: stockQuantity,
            previousQuantity: transactionQuantity,
            updatedQuantity: updated,
            consumptionQuantity: quantity,
            consumptionUnit: unit,
            defaultConsumptionQuantity: type === "DEFAULT_CONSUMPTION" ? stockQuantity : new Prisma.Decimal(0),
            actualConsumptionQuantity: stockQuantity,
            consumptionDifference: type === "EXTRA_CONSUMPTION" ? stockQuantity : new Prisma.Decimal(0),
            ...(extraConsumptionId && { extraConsumptionId }),
            adjustmentReason: reason ?? undefined,
            note: type === "EXTRA_CONSUMPTION" ? "Extra inventory consumption" : "Automatic booking inventory consumption",
          },
        });
        transactionQuantity = updated;
      };
      await createConsumptionTransaction(
        "DEFAULT_CONSUMPTION",
        defaultDelta,
        defaultDelta.isZero() || !newItem ? new Prisma.Decimal(0) : decimal(defaultDelta.mul(newItem.quantity).div(newItem.stockQuantity)),
        newItem?.unit ?? oldItem!.unit,
      );
      let extraStockTotal = new Prisma.Decimal(0);
      for (const item of extraParts) {
        const lastTransaction = await tx.inventoryTransaction.findFirst({
          where: { extraConsumptionId: item.id },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          select: { type: true },
        });
        if (lastTransaction && lastTransaction.type !== "REVERSAL") continue;
        await createConsumptionTransaction(
          "EXTRA_CONSUMPTION",
          item.stockQuantity,
          item.quantity,
          item.unit,
          item.id,
          item.reason,
        );
        extraStockTotal = extraStockTotal.plus(item.stockQuantity);
      }
      const unaccounted = delta.minus(defaultDelta).minus(extraStockTotal);
      if (unaccounted.isPositive()) {
        await createConsumptionTransaction(
          "SERVICE_CONSUMPTION",
          unaccounted,
          unaccounted,
          newItem?.unit ?? oldItem!.unit,
        );
      }
    }
    await evaluateInventoryLowStock(tx, stockId);
  }

  if (shouldConsume || existingConsumption) {
    const consumption = await tx.bookingInventoryConsumption.upsert({
      where: { bookingId },
      create: { bookingId, consumedAt: shouldConsume ? new Date() : null },
      update: { consumedAt: shouldConsume ? new Date() : null },
    });
    await tx.bookingInventoryConsumptionItem.deleteMany({ where: { bookingId } });
    if (!shouldConsume) {
      await tx.bookingInventoryConsumption.delete({ where: { bookingId } });
      return;
    }
    if (required.length) {
      await tx.bookingInventoryConsumptionItem.createMany({
        data: required.map((item) => ({
          bookingId,
          bookingServiceId: item.bookingServiceId,
          serviceId: item.serviceId,
          stockId: item.stockId,
          staffId: item.staffId ?? booking.staffId,
          quantity: item.quantity,
          stockQuantity: item.stockQuantity,
          configuredQuantity: item.configuredQuantity ?? item.quantity,
          configuredStockQuantity: item.configuredStockQuantity ?? item.stockQuantity,
          extraQuantity: item.extraQuantity ?? new Prisma.Decimal(0),
          extraStockQuantity: item.extraStockQuantity ?? new Prisma.Decimal(0),
          configuredUnit: item.configuredUnit ?? item.unit,
          unit: item.unit,
          bookingInventoryConsumptionId: consumption.id,
        })),
      });
    }
  }
}
