import { InventoryConsumptionUnit, Prisma, WhatsAppMessageStatus } from "@prisma/client";
import { createHash } from "crypto";
import { hasSalonPermission } from "../../common/utils/permission.util";
import { prisma } from "../../infrastructure/database/prisma";
import { isBranchModuleEnabledForSalon } from "../salon/branch-access.service";
import { convertConsumptionToStockUnits, convertInventoryQuantity, getInventoryUnitCategory } from "./inventory-units";

type Actor = { userId: string; roles: string[] };
type InventoryTx = Prisma.TransactionClient;

const isAdmin = (roles: string[]) => roles.includes("ADMIN") || roles.includes("SUPER_ADMIN");
const decimal = (value: Prisma.Decimal.Value) => new Prisma.Decimal(value).toDecimalPlaces(6, Prisma.Decimal.ROUND_HALF_UP);
const branchScopeKey = (branchId?: string | null) => branchId ? `BRANCH:${branchId}` : "ROOT";

async function assertStockAccess(stockId: string, actor: Actor, admin: boolean) {
  const stock = await prisma.inventoryStock.findUnique({
    where: { id: stockId },
    include: {
      salon: { select: { id: true, ownerId: true, parentId: true, parent: { select: { ownerId: true } } } },
      branch: { select: { id: true, parentId: true } },
      vendorProduct: { select: { vendorId: true } },
      variant: true,
    },
  });
  if (!stock) throw { status: 404, code: "INVENTORY_STOCK_NOT_FOUND", message: "Inventory stock not found." };
  if (admin) return stock;
  const ownerId = stock.salon.parent?.ownerId ?? stock.salon.ownerId;
  if (actor.roles.includes("VENDOR") && stock.vendorProduct.vendorId === actor.userId && ownerId === actor.userId) return stock;
  if (!await hasSalonPermission(stock.salonId, actor.userId, actor.roles)
    || (stock.branchId && !await hasSalonPermission(stock.branchId, actor.userId, actor.roles))) {
    throw { status: 403, code: "INVENTORY_ACCESS_DENIED", message: "You do not have access to this inventory stock." };
  }
  return stock;
}

function assertConsumptionUnit(
  quantity: Prisma.Decimal.Value,
  unit: InventoryConsumptionUnit,
  variant: {
    stockUnit: InventoryConsumptionUnit | null;
    purchaseUnit: InventoryConsumptionUnit | null;
    packageSize: Prisma.Decimal | null;
    volume: number | null;
    volumeUnit: string | null;
    weight: number | null;
    weightUnit: string | null;
    customUnitName?: string | null;
  },
) {
  if (variant.stockUnit) return convertConsumptionToStockUnits(quantity, unit, variant);
  if (unit === variant.purchaseUnit || unit === "PIECE" || unit === "PCS" || unit === "NOS" || unit === "UNIT" || unit === "PACK") {
    return new Prisma.Decimal(quantity);
  }
  if (unit === "CUSTOM" && variant.customUnitName) return new Prisma.Decimal(quantity);
  const category = getInventoryUnitCategory(unit);
  if (category === "QUANTITY") return new Prisma.Decimal(quantity);
  const variantUnit = category === "VOLUME" ? variant.volumeUnit : category === "WEIGHT" ? variant.weightUnit : null;
  const value = category === "VOLUME" ? variant.volume : category === "WEIGHT" ? variant.weight : null;
  if (!variantUnit || value == null) {
    throw { status: 400, code: "INCOMPATIBLE_INVENTORY_UNIT", message: "The selected consumption unit is incompatible with this product." };
  }
  const normalizedUnit = String(variantUnit).trim().toUpperCase();
  const candidates: InventoryConsumptionUnit[] = category === "VOLUME" ? ["ML", "L", "LITRE"] : ["MG", "G", "GRAM", "KG"];
  const stockUnit = candidates.find((candidate) => candidate === normalizedUnit);
  if (!stockUnit) {
    throw { status: 400, code: "INCOMPATIBLE_INVENTORY_UNIT", message: "The inventory product has an invalid configured unit." };
  }
  return convertInventoryQuantity(quantity, unit, stockUnit);
}

async function resolveNotificationScope(salonId: string, branchId: string | null | undefined, actor: Actor, admin: boolean) {
  const salon = await prisma.salon.findUnique({
    where: { id: salonId },
    select: { id: true, parentId: true, ownerId: true, parent: { select: { ownerId: true } } },
  });
  if (!salon) throw { status: 404, code: "SALON_NOT_FOUND", message: "Salon not found." };
  const rootSalonId = salon.parentId ?? salon.id;
  const resolvedBranchId = branchId ?? (salon.parentId ? salon.id : null);
  if (resolvedBranchId) {
    const branch = await prisma.salon.findFirst({
      where: { id: resolvedBranchId, parentId: rootSalonId },
      select: { id: true },
    });
    if (!branch || !await isBranchModuleEnabledForSalon(rootSalonId)) {
      throw { status: 400, code: "INVALID_INVENTORY_BRANCH", message: "The selected branch does not belong to this salon." };
    }
  }
  if (!admin) {
    const ownerId = salon.parent?.ownerId ?? salon.ownerId;
    if (actor.roles.includes("VENDOR") && actor.userId === ownerId) return { rootSalonId, branchId: resolvedBranchId, ownerId };
    if (!await hasSalonPermission(rootSalonId, actor.userId, actor.roles)
      || (resolvedBranchId && !await hasSalonPermission(resolvedBranchId, actor.userId, actor.roles))) {
      throw { status: 403, code: "INVENTORY_ACCESS_DENIED", message: "You do not have access to this salon or branch." };
    }
  }
  return { rootSalonId, branchId: resolvedBranchId, ownerId: salon.parent?.ownerId ?? salon.ownerId };
}

export async function getStockConsumptionSettings(stockId: string, actor: Actor, admin: boolean) {
  const stock = await assertStockAccess(stockId, actor, admin);
  return {
    stockId: stock.id,
    productId: stock.variant.productId,
    variantId: stock.variantId,
    salonId: stock.salonId,
    branchId: stock.branchId,
    defaultConsumptionQuantity: stock.defaultConsumptionQuantity?.toString() ?? null,
    defaultConsumptionUnit: stock.defaultConsumptionUnit,
    automaticConsumptionEnabled: stock.automaticConsumptionEnabled,
    minimumStockThreshold: stock.reorderLevel.toString(),
    currentAvailableStock: stock.quantity.minus(stock.reservedQuantity).toString(),
    lowStockNotificationsEnabled: stock.lowStockNotificationsEnabled,
    lowStockAlertActive: stock.lowStockAlertActive,
  };
}

export async function saveStockConsumptionSettings(
  stockId: string,
  actor: Actor,
  admin: boolean,
  input: {
    defaultConsumptionQuantity: number | string;
    defaultConsumptionUnit: InventoryConsumptionUnit;
    automaticConsumptionEnabled: boolean;
    minimumStockThreshold?: number;
    lowStockNotificationsEnabled?: boolean;
  },
) {
  const current = await assertStockAccess(stockId, actor, admin);
  const stockQuantity = assertConsumptionUnit(input.defaultConsumptionQuantity, input.defaultConsumptionUnit, current.variant);
  if (stockQuantity.lte(0)) {
    throw { status: 400, code: "INVALID_DEFAULT_CONSUMPTION", message: "Default consumption must be greater than zero." };
  }
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "InventoryStock" WHERE "id" = ${stockId} FOR UPDATE`);
    const updated = await tx.inventoryStock.update({
      where: { id: stockId },
      data: {
        defaultConsumptionQuantity: decimal(input.defaultConsumptionQuantity),
        defaultConsumptionUnit: input.defaultConsumptionUnit,
        automaticConsumptionEnabled: input.automaticConsumptionEnabled,
        ...(input.minimumStockThreshold !== undefined && { reorderLevel: decimal(input.minimumStockThreshold) }),
        ...(input.lowStockNotificationsEnabled !== undefined && { lowStockNotificationsEnabled: input.lowStockNotificationsEnabled }),
      },
    });
    await evaluateInventoryLowStock(tx, stockId);
    return {
      stockId: updated.id,
      productId: current.variant.productId,
      variantId: updated.variantId,
      salonId: updated.salonId,
      branchId: updated.branchId,
      defaultConsumptionQuantity: updated.defaultConsumptionQuantity?.toString() ?? null,
      defaultConsumptionUnit: updated.defaultConsumptionUnit,
      automaticConsumptionEnabled: updated.automaticConsumptionEnabled,
      minimumStockThreshold: updated.reorderLevel.toString(),
      currentAvailableStock: updated.quantity.minus(updated.reservedQuantity).toString(),
      lowStockNotificationsEnabled: updated.lowStockNotificationsEnabled,
      lowStockAlertActive: updated.lowStockAlertActive,
    };
  });
}

export async function saveInventoryNotificationSettings(actor: Actor, admin: boolean, input: {
  salonId: string;
  branchId?: string | null;
  enabled: boolean;
  connectionId?: string | null;
  templateId?: string | null;
  recipient: string;
}) {
  const scope = await resolveNotificationScope(input.salonId, input.branchId, actor, admin);
  const scopeKey = branchScopeKey(scope.branchId);
  if (input.enabled) {
    if (!input.connectionId || !input.templateId) {
      throw { status: 400, code: "WHATSAPP_CONFIGURATION_REQUIRED", message: "A connected WhatsApp number and approved utility template are required." };
    }
    const connection = await prisma.whatsAppConnection.findFirst({
      where: {
        id: input.connectionId,
        salonId: scope.rootSalonId,
        vendorId: scope.ownerId,
        status: "CONNECTED",
        ...(scope.branchId ? { OR: [{ branchId: scope.branchId }, { branchId: null }] } : { branchId: null }),
      },
      select: { id: true },
    });
    const template = await prisma.whatsAppTemplate.findFirst({
      where: {
        id: input.templateId,
        category: "UTILITY",
        status: "APPROVED",
        providerStatus: "APPROVED",
        OR: [
          { salonId: scope.rootSalonId, ...(scope.branchId ? { OR: [{ branchId: scope.branchId }, { branchId: null }] } : { branchId: null }) },
          { salonId: null, branchId: null },
        ],
      },
      select: { id: true, body: true },
    });
    if (!connection || !template || !template.body.includes("{{1}}")) {
      throw { status: 400, code: "WHATSAPP_CONFIGURATION_INVALID", message: "Choose a connected WhatsApp number and an approved utility template with a {{1}} placeholder." };
    }
  }
  const saved = await prisma.inventoryNotificationSettings.upsert({
    where: { salonId_scopeKey: { salonId: scope.rootSalonId, scopeKey } },
    create: {
      salonId: scope.rootSalonId,
      scopeKey,
      branchId: scope.branchId,
      enabled: input.enabled,
      connectionId: input.enabled ? input.connectionId : null,
      templateId: input.enabled ? input.templateId : null,
      recipient: input.recipient,
      updatedById: actor.userId,
    },
    update: {
      branchId: scope.branchId,
      enabled: input.enabled,
      connectionId: input.enabled ? input.connectionId : null,
      templateId: input.enabled ? input.templateId : null,
      recipient: input.recipient,
      updatedById: actor.userId,
    },
  });
  if (saved.enabled) {
    const lowStocks = await prisma.inventoryStock.findMany({
      where: {
        salonId: scope.rootSalonId,
        ...(scope.branchId ? { branchId: scope.branchId } : { branchId: null }),
        lowStockNotificationsEnabled: true,
        lowStockAlertActive: false,
      },
      select: { id: true },
    });
    await prisma.$transaction(async (tx) => {
      for (const stock of lowStocks) await evaluateInventoryLowStock(tx, stock.id);
    });
  }
  return saved;
}

export async function getInventoryNotificationSettings(actor: Actor, admin: boolean, salonId: string, branchId?: string) {
  const scope = await resolveNotificationScope(salonId, branchId, actor, admin);
  const settings = await prisma.inventoryNotificationSettings.findUnique({
    where: { salonId_scopeKey: { salonId: scope.rootSalonId, scopeKey: branchScopeKey(scope.branchId) } },
  });
  return settings;
}

export async function listInventoryNotificationLogs(actor: Actor, admin: boolean, query: {
  salonId?: string;
  branchId?: string;
  stockId?: string;
  status?: WhatsAppMessageStatus;
  page: number;
  limit: number;
}) {
  const where: Prisma.InventoryNotificationLogWhereInput = {
    ...(query.stockId && { stockId: query.stockId }),
    ...(query.status && { status: query.status }),
  };
  if (query.salonId || query.branchId) {
    const scope = query.salonId
      ? await resolveNotificationScope(query.salonId, query.branchId, actor, admin)
      : await resolveNotificationScope(query.branchId!, undefined, actor, admin);
    where.salonId = scope.rootSalonId;
    if (query.branchId) where.branchId = scope.branchId;
  } else if (!admin && !actor.roles.includes("VENDOR")) {
    throw { status: 400, code: "INVENTORY_SCOPE_REQUIRED", message: "Provide salonId or branchId to list notification history." };
  } else if (!admin && actor.roles.includes("VENDOR")) {
    where.salon = { ownerId: actor.userId };
  }
  const skip = (query.page - 1) * query.limit;
  const [items, total] = await Promise.all([
    prisma.inventoryNotificationLog.findMany({
      where,
      include: {
        stock: { include: { variant: { include: { product: true } } } },
        whatsAppMessage: { select: { status: true, failureReason: true, providerMessageId: true } },
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip,
      take: query.limit,
    }),
    prisma.inventoryNotificationLog.count({ where }),
  ]);
  return { items, pagination: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) } };
}

export async function listInventoryLowStock(actor: Actor, admin: boolean, query: {
  salonId?: string;
  branchId?: string;
  vendorId?: string;
  page: number;
  limit: number;
}) {
  const conditions: Prisma.Sql[] = [Prisma.sql`s."quantity" - s."reservedQuantity" <= s."reorderLevel"`];
  if (query.vendorId) {
    if (!admin && query.vendorId !== actor.userId) {
      throw { status: 403, code: "INVENTORY_ACCESS_DENIED", message: "You cannot access another vendor's inventory." };
    }
    conditions.push(Prisma.sql`vp."vendorId" = ${query.vendorId}`);
  } else if (!admin && actor.roles.includes("VENDOR")) {
    conditions.push(Prisma.sql`vp."vendorId" = ${actor.userId}`);
  }
  if (query.salonId || query.branchId) {
    const scope = query.salonId
      ? await resolveNotificationScope(query.salonId, query.branchId, actor, admin)
      : await resolveNotificationScope(query.branchId!, undefined, actor, admin);
    conditions.push(Prisma.sql`s."salonId" = ${scope.rootSalonId}`);
    if (scope.branchId) conditions.push(Prisma.sql`s."branchId" = ${scope.branchId}`);
  } else if (!admin && !actor.roles.includes("VENDOR")) {
    throw { status: 400, code: "INVENTORY_SCOPE_REQUIRED", message: "Provide salonId or branchId to list low stock." };
  }
  const rows = await prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
    SELECT s."id"
    FROM "InventoryStock" s
    JOIN "VendorProduct" vp ON vp."id" = s."vendorProductId"
    WHERE ${Prisma.join(conditions, " AND ")}
    ORDER BY s."updatedAt" DESC, s."id" ASC
  `);
  let items = await prisma.inventoryStock.findMany({
    where: { id: { in: rows.map(({ id }) => id) } },
    include: {
      variant: { include: { product: true } },
      vendorProduct: { include: { vendor: { select: { id: true, firstName: true, lastName: true } }, salon: true, branch: true } },
      salon: { select: { id: true, name: true } },
      branch: { select: { id: true, name: true } },
    },
    orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
  });
  if (!admin && !actor.roles.includes("VENDOR")) {
    const visible: typeof items = [];
    for (const stock of items) {
      if (!stock.branchId || await hasSalonPermission(stock.branchId, actor.userId, actor.roles)) visible.push(stock);
    }
    items = visible;
  }
  const skip = (query.page - 1) * query.limit;
  return {
    items: items.slice(skip, skip + query.limit),
    pagination: { page: query.page, limit: query.limit, total: items.length, totalPages: Math.ceil(items.length / query.limit) },
  };
}

export async function evaluateInventoryLowStock(tx: InventoryTx, stockId: string) {
  const stock = await tx.inventoryStock.findUnique({
    where: { id: stockId },
    include: {
      variant: { include: { product: { select: { name: true } } } },
      salon: { select: { name: true, ownerId: true, parentId: true, parent: { select: { ownerId: true } } } },
      branch: { select: { name: true } },
      vendorProduct: { select: { vendorId: true } },
    },
  });
  if (!stock) return;
  const available = stock.quantity.minus(stock.reservedQuantity);
  if (available.gt(stock.reorderLevel)) {
    if (stock.lowStockAlertActive) {
      await tx.inventoryStock.update({ where: { id: stock.id }, data: { lowStockAlertActive: false, lowStockAlertAt: null } });
    }
    return;
  }
  if (!stock.lowStockNotificationsEnabled) return;

  const scopeKey = branchScopeKey(stock.branchId);
  const settings = await tx.inventoryNotificationSettings.findFirst({
    where: {
      salonId: stock.salonId,
      enabled: true,
      scopeKey: { in: stock.branchId ? [scopeKey, "ROOT"] : ["ROOT"] },
    },
    orderBy: { scopeKey: "desc" },
  });
  if (!settings?.connectionId || !settings.templateId) return;
  const claimed = await tx.inventoryStock.updateMany({
    where: { id: stock.id, lowStockAlertActive: false },
    data: { lowStockAlertActive: true, lowStockAlertAt: new Date() },
  });
  if (!claimed.count) return;

  const ownerId = stock.salon.parent?.ownerId ?? stock.salon.ownerId;
  const connection = await tx.whatsAppConnection.findFirst({
    where: {
      id: settings.connectionId,
      salonId: stock.salonId,
      vendorId: ownerId,
      status: "CONNECTED",
      ...(stock.branchId ? { OR: [{ branchId: stock.branchId }, { branchId: null }] } : { branchId: null }),
    },
  });
  const template = await tx.whatsAppTemplate.findFirst({
    where: {
      id: settings.templateId,
      category: "UTILITY",
      status: "APPROVED",
      providerStatus: "APPROVED",
      OR: [
        { salonId: stock.salonId, ...(stock.branchId ? { OR: [{ branchId: stock.branchId }, { branchId: null }] } : { branchId: null }) },
        { salonId: null, branchId: null },
      ],
    },
  });
  if (!connection || !template || !template.body.includes("{{1}}")) {
    await tx.inventoryNotificationLog.create({
      data: {
        salonId: stock.salonId,
        branchId: stock.branchId,
        stockId: stock.id,
        recipient: settings.recipient,
        status: "FAILED",
        availableQuantity: available,
        minimumStockLevel: stock.reorderLevel,
        unit: stock.variant.stockUnit,
        failureReason: "The configured WhatsApp connection or approved utility template is unavailable.",
      },
    });
    return;
  }
  const messageBody = [
    "Hello Salon Owner,",
    "",
    "Low Stock Alert!",
    "",
    `Product: ${stock.variant.product.name}`,
    `Available Stock: ${available.toString()} ${stock.variant.stockUnit ?? "units"}`,
    `Minimum Stock Level: ${stock.reorderLevel.toString()} ${stock.variant.stockUnit ?? "units"}`,
    `Salon: ${stock.salon.name}`,
    ...(stock.branch ? [`Branch: ${stock.branch.name}`] : []),
    "",
    "Your inventory is running low. Please arrange stock replenishment.",
    "",
    "- Zippsalon Inventory Management",
  ].join("\n");
  const message = await tx.whatsAppMessage.create({
    data: {
      vendorId: connection.vendorId,
      salonId: stock.salonId,
      branchId: stock.branchId,
      connectionId: connection.id,
      templateId: template.id,
      direction: "OUTBOUND",
      messageType: "TEMPLATE",
      phoneNumber: settings.recipient,
      templatePayload: [{ type: "text", text: messageBody }],
      messageCategory: "UTILITY",
    },
    select: { id: true },
  });
  await tx.inventoryNotificationLog.create({
    data: {
      salonId: stock.salonId,
      branchId: stock.branchId,
      stockId: stock.id,
      whatsAppMessageId: message.id,
      recipient: settings.recipient,
      status: "QUEUED",
      availableQuantity: available,
      minimumStockLevel: stock.reorderLevel,
      unit: stock.variant.stockUnit,
    },
  });
}

export async function syncInventoryNotificationDelivery(
  tx: InventoryTx,
  messageId: string,
  status: WhatsAppMessageStatus,
  failureReason?: string | null,
) {
  await tx.inventoryNotificationLog.updateMany({
    where: { whatsAppMessageId: messageId },
    data: { status, ...(failureReason !== undefined && { failureReason: failureReason?.slice(0, 500) ?? null }) },
  });
}

export function hashExtraConsumptionPayload(items: unknown) {
  return createHash("sha256").update(JSON.stringify(items)).digest("hex");
}
