import type { InventoryUnit, InventoryUnitCategory } from '@/types/inventory'

export const unitCategories: Array<{ value: InventoryUnitCategory; label: string }> = [
  { value: 'WEIGHT', label: 'Weight' },
  { value: 'VOLUME', label: 'Volume' },
  { value: 'QUANTITY', label: 'Quantity' },
  { value: 'LENGTH', label: 'Length' },
]

const categoryUnits: Record<InventoryUnitCategory, InventoryUnit[]> = {
  WEIGHT: ['MG', 'G', 'KG'],
  VOLUME: ['ML', 'L'],
  QUANTITY: ['PIECE', 'UNIT', 'NOS', 'CUSTOM'],
  LENGTH: ['INCH', 'FOOT', 'METRE'],
}

const packageUnits: InventoryUnit[] = ['PACK', 'PACKET', 'BOX', 'BOTTLE', 'TUBE', 'SET']

const unitLabels: Record<InventoryUnit, string> = {
  MG: 'mg',
  G: 'g',
  GRAM: 'g',
  KG: 'kg',
  ML: 'ml',
  L: 'L',
  LITRE: 'L',
  PIECE: 'pcs',
  PCS: 'pcs',
  UNIT: 'unit',
  PACK: 'pack',
  PACKET: 'packet',
  BOX: 'box',
  BOTTLE: 'bottle',
  TUBE: 'tube',
  SET: 'set',
  NOS: 'nos',
  CUSTOM: 'custom',
  INCH: 'in',
  FOOT: 'ft',
  METRE: 'm',
}

const unitCategory = (unit?: string | null): InventoryUnitCategory | undefined => {
  if (!unit) return undefined
  for (const [category, units] of Object.entries(categoryUnits) as Array<[InventoryUnitCategory, InventoryUnit[]]>) {
    if (units.includes(unit as InventoryUnit) || (category === 'WEIGHT' && unit === 'GRAM') || (category === 'VOLUME' && unit === 'LITRE') || (category === 'QUANTITY' && unit === 'PCS')) {
      return category
    }
  }
  return undefined
}

export const unitsForCategory = (category: InventoryUnitCategory, includePackages = false): InventoryUnit[] => [
  ...categoryUnits[category],
  ...(includePackages && (category === 'WEIGHT' || category === 'VOLUME' || category === 'QUANTITY') ? packageUnits : []),
]

const baseUnits: Record<InventoryUnitCategory, InventoryUnit> = {
  WEIGHT: 'MG',
  VOLUME: 'ML',
  QUANTITY: 'PIECE',
  LENGTH: 'INCH',
}

export const baseUnitForCategory = (category: InventoryUnitCategory): InventoryUnit => baseUnits[category]

export const labelForUnit = (unit?: string | null) =>
  unit ? unitLabels[unit as InventoryUnit] || unit.toLowerCase() : ''

export const compatibleConsumptionUnits = (variant: {
  unitCategory?: string | null
  stockUnit?: string | null
  purchaseUnit?: string | null
  volume?: number | null
  volumeUnit?: string | null
  weight?: number | null
  weightUnit?: string | null
}): InventoryUnit[] => {
  const category = (variant.unitCategory as InventoryUnitCategory | undefined)
    || unitCategory(variant.stockUnit)
    || (variant.volume && variant.volumeUnit ? 'VOLUME' : undefined)
    || (variant.weight && variant.weightUnit ? 'WEIGHT' : undefined)
    || 'QUANTITY'
  const compatible = unitsForCategory(category)
  const additions = [variant.stockUnit, variant.purchaseUnit]
    .filter((unit): unit is InventoryUnit => typeof unit === 'string' && unit in unitLabels)
  return [...new Set([...compatible, ...additions])]
}

const baseFactors: Partial<Record<InventoryUnit, number>> = {
  MG: 1,
  G: 1000,
  GRAM: 1000,
  KG: 1_000_000,
  ML: 1,
  L: 1000,
  LITRE: 1000,
  INCH: 25.4,
  FOOT: 304.8,
  METRE: 1000,
}

export const purchaseToStockQuantity = (variant: {
  purchaseUnit?: string | null
  stockUnit?: string | null
  packageSize?: number | null
}, quantity: number) => {
  const purchaseUnit = variant.purchaseUnit as InventoryUnit | undefined
  const stockUnit = variant.stockUnit as InventoryUnit | undefined
  if (!purchaseUnit || !stockUnit) return undefined
  if (purchaseUnit === stockUnit) return quantity
  const purchaseFactor = baseFactors[purchaseUnit]
  const stockFactor = baseFactors[stockUnit]
  if (purchaseFactor && stockFactor && unitCategory(purchaseUnit) === unitCategory(stockUnit)) {
    return quantity * purchaseFactor / stockFactor
  }
  return variant.packageSize ? quantity * variant.packageSize : undefined
}
