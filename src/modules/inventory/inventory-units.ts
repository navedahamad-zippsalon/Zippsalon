import { InventoryConsumptionUnit, InventoryUnitCategory, Prisma } from "@prisma/client";

type UnitDefinition = {
  label: string;
  category: InventoryUnitCategory;
  toBase: string;
  packageUnit?: boolean;
};

const maximumStockQuantity = new Prisma.Decimal("99999999.999999");

const definitions: Record<InventoryConsumptionUnit, UnitDefinition> = {
  MG: { label: "Milligram", category: "WEIGHT", toBase: "1" },
  G: { label: "Gram", category: "WEIGHT", toBase: "1000" },
  GRAM: { label: "Gram", category: "WEIGHT", toBase: "1000" },
  KG: { label: "Kilogram", category: "WEIGHT", toBase: "1000000" },
  ML: { label: "Millilitre", category: "VOLUME", toBase: "1" },
  L: { label: "Litre", category: "VOLUME", toBase: "1000" },
  LITRE: { label: "Litre", category: "VOLUME", toBase: "1000" },
  PIECE: { label: "Piece", category: "QUANTITY", toBase: "1" },
  PCS: { label: "Pieces", category: "QUANTITY", toBase: "1" },
  NOS: { label: "Nos", category: "QUANTITY", toBase: "1" },
  UNIT: { label: "Unit", category: "QUANTITY", toBase: "1" },
  PACK: { label: "Pack", category: "QUANTITY", toBase: "1", packageUnit: true },
  PACKET: { label: "Packet", category: "QUANTITY", toBase: "1", packageUnit: true },
  BOX: { label: "Box", category: "QUANTITY", toBase: "1", packageUnit: true },
  BOTTLE: { label: "Bottle", category: "QUANTITY", toBase: "1", packageUnit: true },
  TUBE: { label: "Tube", category: "QUANTITY", toBase: "1", packageUnit: true },
  SET: { label: "Set", category: "QUANTITY", toBase: "1", packageUnit: true },
  CUSTOM: { label: "Custom unit", category: "QUANTITY", toBase: "1", packageUnit: true },
  INCH: { label: "Inch", category: "LENGTH", toBase: "25.4" },
  FOOT: { label: "Foot", category: "LENGTH", toBase: "304.8" },
  METRE: { label: "Metre", category: "LENGTH", toBase: "1000" },
};

export const inventoryUnitOptions = Object.entries(definitions).map(([unit, definition]) => ({
  unit: unit as InventoryConsumptionUnit,
  ...definition,
}));

const incompatibleUnits = () => ({
  status: 400,
  code: "INCOMPATIBLE_INVENTORY_UNIT",
  message: "The selected units are incompatible.",
});

export function getInventoryUnitCategory(unit: InventoryConsumptionUnit) {
  return definitions[unit]?.category;
}

export function convertInventoryQuantity(
  quantity: Prisma.Decimal.Value,
  fromUnit: InventoryConsumptionUnit,
  toUnit: InventoryConsumptionUnit,
) {
  const from = definitions[fromUnit];
  const to = definitions[toUnit];
  if (!from || !to || from.category !== to.category || from.packageUnit || to.packageUnit) {
    if (fromUnit !== toUnit) throw incompatibleUnits();
    return new Prisma.Decimal(quantity);
  }
  return new Prisma.Decimal(quantity).mul(from.toBase).div(to.toBase);
}

export function validateProductUnitConfiguration(input: {
  unitCategory?: InventoryUnitCategory | null;
  baseUnit?: InventoryConsumptionUnit | null;
  purchaseUnit?: InventoryConsumptionUnit | null;
  stockUnit?: InventoryConsumptionUnit | null;
  packageSize?: Prisma.Decimal.Value | null;
  customUnitName?: string | null;
  defaultConsumptionQuantity?: Prisma.Decimal.Value | null;
  defaultConsumptionUnit?: InventoryConsumptionUnit | null;
}) {
  const hasConfiguration = Boolean(input.unitCategory || input.baseUnit || input.purchaseUnit || input.stockUnit || input.packageSize != null);
  const customUnitConfigured = [input.baseUnit, input.purchaseUnit, input.stockUnit, input.defaultConsumptionUnit].includes("CUSTOM");
  if (customUnitConfigured && !input.customUnitName?.trim()) {
    throw { status: 400, code: "CUSTOM_UNIT_NAME_REQUIRED", message: "Provide a name when using a custom inventory unit." };
  }
  if ((input.defaultConsumptionQuantity == null) !== (input.defaultConsumptionUnit == null)) {
    throw { status: 400, code: "INCOMPLETE_DEFAULT_CONSUMPTION", message: "Default consumption quantity and unit must be configured together." };
  }
  if (input.defaultConsumptionQuantity != null) {
    if (new Prisma.Decimal(input.defaultConsumptionQuantity).lte(0)) {
      throw { status: 400, code: "INVALID_DEFAULT_CONSUMPTION", message: "Default consumption must be greater than zero." };
    }
    if (!input.stockUnit || !input.defaultConsumptionUnit) {
      throw { status: 400, code: "INCOMPLETE_DEFAULT_CONSUMPTION", message: "Configure the stock unit before setting default consumption." };
    }
    const consumptionCategory = definitions[input.defaultConsumptionUnit]?.category;
    if (consumptionCategory !== input.unitCategory && input.defaultConsumptionUnit !== input.purchaseUnit) {
      throw incompatibleUnits();
    }
    if (input.defaultConsumptionUnit === input.purchaseUnit && input.defaultConsumptionUnit !== input.stockUnit && input.packageSize == null) {
      throw { status: 400, code: "PACKAGE_SIZE_REQUIRED", message: "Package size is required for default consumption in the purchase unit." };
    }
  }
  if (!hasConfiguration) return;
  if (!input.unitCategory || !input.baseUnit || !input.stockUnit) {
    throw { status: 400, code: "INCOMPLETE_UNIT_CONFIGURATION", message: "Unit category, base unit, and stock unit must be configured together." };
  }
  if (definitions[input.baseUnit]?.category !== input.unitCategory
    || definitions[input.stockUnit]?.category !== input.unitCategory) {
    throw incompatibleUnits();
  }
  if (input.packageSize != null
    && (new Prisma.Decimal(input.packageSize).lte(0) || new Prisma.Decimal(input.packageSize).gt(maximumStockQuantity))) {
    throw { status: 400, code: "INVALID_PACKAGE_SIZE", message: "Package size must be positive and within the supported range." };
  }
  if (input.purchaseUnit) {
    const purchaseCategory = definitions[input.purchaseUnit]?.category;
    const isPackageConversion = purchaseCategory !== input.unitCategory
      || (definitions[input.purchaseUnit]?.packageUnit && !definitions[input.stockUnit]?.packageUnit);
    if (isPackageConversion && input.packageSize == null) {
      throw { status: 400, code: "PACKAGE_SIZE_REQUIRED", message: "Package size is required when the purchase and stock units differ." };
    }
  }
}

export function convertPurchaseQuantityToStockUnits(
  quantity: Prisma.Decimal.Value,
  purchaseUnit: InventoryConsumptionUnit,
  stockUnit: InventoryConsumptionUnit,
  packageSize?: Prisma.Decimal.Value | null,
) {
  const purchase = definitions[purchaseUnit];
  const stock = definitions[stockUnit];
  if (!purchase || !stock) throw incompatibleUnits();
  let converted: Prisma.Decimal;
  if (purchase.category === stock.category && !purchase.packageUnit && !stock.packageUnit) {
    converted = convertInventoryQuantity(quantity, purchaseUnit, stockUnit);
  } else if (purchaseUnit === stockUnit) {
    converted = new Prisma.Decimal(quantity);
  } else {
    if (packageSize === undefined || packageSize === null || new Prisma.Decimal(packageSize).lte(0)) {
      throw { status: 400, code: "PACKAGE_SIZE_REQUIRED", message: "A positive package size is required to convert this purchase unit." };
    }
    converted = new Prisma.Decimal(quantity).mul(packageSize);
  }
  if (converted.isNegative() || converted.gt(maximumStockQuantity)) {
    throw { status: 400, code: "INVENTORY_QUANTITY_OUT_OF_RANGE", message: "Converted stock quantity exceeds the supported range." };
  }
  return converted;
}

export function convertConsumptionToStockUnits(
  quantity: Prisma.Decimal.Value,
  unit: InventoryConsumptionUnit,
  variant: {
    stockUnit: InventoryConsumptionUnit | null;
    purchaseUnit: InventoryConsumptionUnit | null;
    packageSize: Prisma.Decimal | null;
  },
) {
  if (!variant.stockUnit) throw incompatibleUnits();
  let converted: Prisma.Decimal;
  if (unit === variant.stockUnit) {
    converted = new Prisma.Decimal(quantity);
  } else if (variant.purchaseUnit === unit && variant.packageSize) {
    converted = new Prisma.Decimal(quantity).mul(variant.packageSize);
  } else {
    converted = convertInventoryQuantity(quantity, unit, variant.stockUnit);
  }
  if (converted.isNegative() || converted.gt(maximumStockQuantity)) {
    throw { status: 400, code: "INVENTORY_QUANTITY_OUT_OF_RANGE", message: "Converted stock quantity exceeds the supported range." };
  }
  return converted;
}
