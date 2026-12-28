import apiClient from '@/lib/api-client'

export type InventoryConsumptionUnit = 'MG' | 'G' | 'GRAM' | 'KG' | 'ML' | 'L' | 'LITRE' | 'PIECE' | 'PCS' | 'NOS' | 'UNIT' | 'PACK' | 'PACKET' | 'BOX' | 'BOTTLE' | 'TUBE' | 'SET' | 'CUSTOM' | 'INCH' | 'FOOT' | 'METRE'

export interface BookingInventoryItem {
  id?: string
  stockId?: string
  serviceId?: string
  bookingServiceId?: string
  productId?: string
  variantId?: string
  serviceName: string
  productName: string
  category?: string
  availableStock: number
  requiredQuantity: number
  remainingStock: number
  unit?: InventoryConsumptionUnit
  available: boolean
  actualQuantity?: number
  adjustmentReason?: string
  stockVerified?: boolean
}

export interface BookingInventoryEstimate {
  bookingId?: string
  available: boolean
  configured: boolean
  message?: string
  items: BookingInventoryItem[]
}

export interface BookingInventoryConsumption {
  finalized: boolean
  items: BookingInventoryItem[]
  defaults: BookingInventoryItem[]
  transactions: unknown[]
  salonId?: string
  branchId?: string
}

export interface BookingInventoryProduct {
  stockId: string
  productId: string
  variantId: string
  categoryId: string
  categoryName: string
  productName: string
  variantName: string
  availableStock: number
  stockUnit: string
  availableByUnit: Partial<Record<InventoryConsumptionUnit, number>>
  units: InventoryConsumptionUnit[]
}

const value = <T>(response: { data?: unknown }): T => {
  const body = response.data
  const result = body && typeof body === 'object' && 'data' in body
    ? (body as { data?: unknown }).data
    : body
  if (result === undefined || result === null) {
    throw new Error('The inventory service returned an empty response.')
  }
  return result as T
}

const record = (input: unknown): Record<string, unknown> =>
  input && typeof input === 'object' && !Array.isArray(input) ? input as Record<string, unknown> : {}

const mapEstimateItem = (input: unknown): BookingInventoryItem => {
  const item = record(input)
  const unit = String(item.unit || 'PIECE').toUpperCase() as InventoryConsumptionUnit
  const requiredQuantity = Number(item.requiredQuantity ?? item.quantity ?? 0)
  const availableStock = Number(item.availableQuantity ?? item.availableStock ?? 0)
  const remainingStock = Number(item.remainingQuantity ?? item.remainingStock ?? availableStock - requiredQuantity)
  const stockStatus = String(item.stockStatus || '')
  return {
    ...(typeof item.stockId === 'string' ? { stockId: item.stockId } : {}),
    ...(typeof item.serviceId === 'string' ? { serviceId: item.serviceId } : {}),
    ...(typeof item.productId === 'string' ? { productId: item.productId } : {}),
    serviceName: String(item.serviceName || ''),
    productName: String(item.productName || 'Inventory product'),
    category: typeof item.categoryName === 'string' ? item.categoryName : typeof item.category === 'string' ? item.category : undefined,
    requiredQuantity,
    availableStock,
    remainingStock,
    unit,
    available: stockStatus ? stockStatus === 'AVAILABLE' : remainingStock >= 0,
    stockVerified: true,
  }
}

const mapConsumptionItem = (input: unknown, actual: boolean): BookingInventoryItem => {
  const item = record(input)
  const stock = record(item.stock)
  const variant = record(stock.variant)
  const product = record(variant.product)
  const service = record(item.service)
  const quantity = Number(item.quantity ?? item.requiredQuantity ?? 0)
  return {
    ...(typeof item.id === 'string' ? { id: item.id } : {}),
    ...(typeof item.stockId === 'string' ? { stockId: item.stockId } : typeof stock.id === 'string' ? { stockId: stock.id } : {}),
    ...(typeof item.serviceId === 'string' ? { serviceId: item.serviceId } : {}),
    ...(typeof item.bookingServiceId === 'string' ? { bookingServiceId: item.bookingServiceId } : {}),
    ...(typeof item.productId === 'string' ? { productId: item.productId } : typeof product.id === 'string' ? { productId: product.id } : {}),
    ...(typeof item.variantId === 'string' ? { variantId: item.variantId } : typeof variant.id === 'string' ? { variantId: variant.id } : {}),
    serviceName: String(item.serviceName || service.name || 'Service'),
    productName: String(item.productName || product.name || 'Inventory product'),
    category: typeof item.category === 'string'
      ? item.category
      : typeof record(product.category).name === 'string' ? String(record(product.category).name) : undefined,
    availableStock: Number(item.availableStock ?? 0),
    requiredQuantity: Number(item.configuredQuantity ?? item.requiredQuantity ?? quantity),
    remainingStock: Number(item.remainingStock ?? 0),
    unit: String(item.unit || 'PIECE').toUpperCase() as InventoryConsumptionUnit,
    available: item.available !== false,
    ...(actual ? { actualQuantity: quantity } : {}),
    ...(typeof item.adjustmentReason === 'string' ? { adjustmentReason: item.adjustmentReason } : {}),
  }
}

const listFrom = (input: unknown): unknown[] => {
  if (Array.isArray(input)) return input
  const root = record(input)
  for (const key of ['items', 'products', 'data', 'results']) {
    if (Array.isArray(root[key])) return root[key] as unknown[]
  }
  return []
}

const mapProduct = (input: unknown): BookingInventoryProduct => {
  const item = record(input)
  const units = Array.isArray(item.units)
    ? item.units.map((unit) => String(unit).toUpperCase() as InventoryConsumptionUnit)
    : []
  const availableByUnit = Object.fromEntries(
    Object.entries(record(item.availableByUnit)).map(([unit, amount]) => [
      unit.toUpperCase(),
      Number(amount),
    ]),
  ) as Partial<Record<InventoryConsumptionUnit, number>>
  return {
    stockId: String(item.stockId || ''),
    productId: String(item.productId || ''),
    variantId: String(item.variantId || ''),
    categoryId: String(item.categoryId || ''),
    categoryName: String(item.categoryName || ''),
    productName: String(item.productName || 'Inventory product'),
    variantName: String(item.variantName || ''),
    availableStock: Number(item.availableStock ?? 0),
    stockUnit: String(item.stockUnit || 'PACK'),
    availableByUnit,
    units,
  }
}

export const bookingInventoryService = {
  getEstimate: async (bookingId: string, signal?: AbortSignal): Promise<BookingInventoryEstimate> => {
    const result = record(value<unknown>(await apiClient.get(
      `/bookings/${encodeURIComponent(bookingId)}/inventory-estimate`,
      { signal },
    )))
    return {
      bookingId,
      available: Boolean(result.available),
      configured: Boolean(result.configured),
      message: typeof result.message === 'string' ? result.message : undefined,
      items: listFrom(result.items).map(mapEstimateItem),
    }
  },

  getConsumption: async (bookingId: string, signal?: AbortSignal): Promise<BookingInventoryConsumption> => {
    const result = record(value<unknown>(await apiClient.get(
      `/bookings/${encodeURIComponent(bookingId)}/inventory-consumption`,
      { signal },
    )))
    return {
      finalized: Boolean(result.finalized),
      items: listFrom(result.items).map((item) => mapConsumptionItem(item, true)),
      defaults: listFrom(result.defaults).map((item) => mapConsumptionItem(item, false)),
      transactions: listFrom(result.transactions),
      salonId: typeof result.salonId === 'string' ? result.salonId : undefined,
      branchId: typeof result.branchId === 'string' ? result.branchId : undefined,
    }
  },

  getProducts: async (bookingId: string, categoryId?: string, signal?: AbortSignal) =>
    listFrom(value<unknown>(await apiClient.get(
      `/bookings/${encodeURIComponent(bookingId)}/inventory-consumption/products`,
      { params: categoryId ? { categoryId } : undefined, signal },
    ))).map(mapProduct),

  saveExtraConsumption: async (input: {
    bookingId: string
    salonId?: string
    branchId?: string
    extraConsumptions: Array<{
      inventoryProductId: string
      stockId: string
      variantId: string
      quantity: number
      unit: InventoryConsumptionUnit
      reason?: string
    }>
  }, idempotencyKey: string) => value<unknown>(await apiClient.post(
    '/inventory/consumption/extra',
    input,
    { headers: { 'Idempotency-Key': idempotencyKey } },
  )),

  saveActualConsumption: async (bookingId: string, items: Array<{
    stockId: string
    serviceId: string
    quantity: number
    unit: InventoryConsumptionUnit
    adjustmentReason?: string
  }>) => value<BookingInventoryConsumption>(await apiClient.post(
    `/bookings/${encodeURIComponent(bookingId)}/inventory-consumption`,
    { items },
  )),
}
