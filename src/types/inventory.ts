export interface Pagination {
  page: number
  limit: number
  pages: number
  total: number
}

export interface ProductCategory {
  id: string
  name: string
  description?: string
  parentId?: string | null
  salonId?: string | null
  branchId?: string | null
  isActive: boolean
  productCount?: number
  createdAt?: string
  updatedAt?: string
}

export interface ProductBrand {
  id: string
  name: string
  description?: string
  isActive: boolean
  productCount?: number
}

export interface ProductImage {
  id?: string
  url: string
  altText?: string
  sortOrder?: number
  isPrimary?: boolean
}

export interface ProductVariant {
  id?: string
  stockId?: string
  name: string
  sku: string
  barcode?: string
  costPrice: number
  mrp: number
  sellingPrice: number
  weight?: number
  weightUnit?: string
  volume?: number
  volumeUnit?: string
  unitCategory?: InventoryUnitCategory
  baseUnit?: InventoryUnit
  purchaseUnit?: InventoryUnit
  stockUnit?: InventoryUnit
  packageSize?: number
  customUnitName?: string
  defaultConsumptionQuantity?: number
  defaultConsumptionUnit?: InventoryUnit
  automaticConsumptionEnabled?: boolean
  lowStockNotificationsEnabled?: boolean
  lowStockAlertActive?: boolean
  reservedQuantity?: number
  stock?: number
  reorderLevel?: number
  product?: Product
}

export type InventoryUnitCategory = 'WEIGHT' | 'VOLUME' | 'QUANTITY' | 'LENGTH'
export type InventoryUnit =
  | 'MG' | 'G' | 'GRAM' | 'KG'
  | 'ML' | 'L' | 'LITRE'
  | 'PIECE' | 'PCS' | 'NOS' | 'UNIT' | 'PACK' | 'PACKET' | 'BOX' | 'BOTTLE' | 'TUBE' | 'SET' | 'CUSTOM'
  | 'INCH' | 'FOOT' | 'METRE'

export interface Product {
  id: string
  name: string
  description?: string
  shortDescription?: string
  productType: string
  category?: ProductCategory
  brand?: ProductBrand
  gstRate: number
  hsnCode?: string
  images?: ProductImage[]
  variants: ProductVariant[]
  salon?: { id: string; name: string }
  branch?: { id: string; name: string }
  supplier?: string
  expiryDate?: string | null
  vendor?: { id: string; name: string }
  vendorProductId?: string
  catalogProductId?: string
  status: string
  listingStatus?: string
  rejectionReason?: string
  createdAt?: string
  updatedAt?: string
}

export type VendorProduct = Product

export interface InventoryStock {
  id: string
  salonId?: string
  branchId?: string | null
  quantity: number
  reserved?: number
  reservedQuantity?: number
  available?: number
  reorderLevel?: number
  status?: string
  automaticConsumptionEnabled?: boolean
  defaultConsumptionQuantity?: number | string | null
  defaultConsumptionUnit?: InventoryUnit | null
  lowStockNotificationsEnabled?: boolean
  lowStockAlertActive?: boolean
  listingStatus?: string
  product?: Product
  variant?: ProductVariant
  vendor?: { id: string; name: string }
  salon?: { id: string; name: string }
  branch?: { id: string; name: string }
}

export interface InventoryTransaction {
  id: string
  type: string
  quantity: number
  createdAt: string
  unit?: InventoryUnit | null
  previousQuantity?: number | string | null
  updatedQuantity?: number | string | null
  bookingId?: string | null
  invoiceId?: string | null
  staffId?: string | null
  note?: string | null
  adjustmentReason?: string | null
  stockId?: string
  stock?: InventoryStock & {
    variant?: ProductVariant & { product?: Product }
    salon?: { name?: string }
    branch?: { name?: string } | null
  }
  booking?: { id?: string; bookingNumber?: string } | null
  invoice?: { id?: string; invoiceNumber?: string } | null
  staff?: { user?: { firstName?: string; lastName?: string } } | null
  service?: { name?: string } | null
}

export interface InventoryStats {
  totalProducts: number
  activeProducts: number
  pendingListings: number
  totalVendors: number
  totalSalons: number
  totalStock: number
  lowStock: number
  outOfStock: number
  uniqueProducts?: number
  inactiveProducts?: number
  archivedProducts?: number
  totalCategories?: number
  availableStock?: number
  stockValue?: number
  stockMovement?: number
  transactionCount?: number
}

export interface InventoryFilters {
  search?: string
  sku?: string
  barcode?: string
  vendorId?: string
  salonId?: string
  branchId?: string
  categoryId?: string
  brandId?: string
  status?: string
  isActive?: boolean
  listingStatus?: string
  stockStatus?: string
  startDate?: string
  endDate?: string
  sortBy?: string
  sortOrder?: 'asc' | 'desc'
  productType?: string
  productId?: string
  page?: number
  limit?: number
}

export interface ProductPayload {
  name: string
  description?: string
  shortDescription?: string
  categoryId: string
  brandId?: string
  brandName?: string
  productType: string
  gstRate: number
  hsnCode?: string
  images?: ProductImage[]
  variants: ProductVariant[]
  salonId: string
  branchId?: string
  supplier?: string
  expiryDate?: string | null
  openingStock?: number
  reorderLevel?: number
  status?: string
  listingStatus?: string
}

export interface ProductCategoryPayload {
  name: string
  description?: string
  salonId?: string
  branchId?: string
  isActive?: boolean
}
