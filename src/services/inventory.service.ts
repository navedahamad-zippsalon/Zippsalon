import apiClient from '@/lib/api-client'
import type { InventoryFilters, InventoryStats, Product, ProductBrand, ProductCategory, ProductCategoryPayload, ProductPayload, InventoryStock, Pagination } from '@/types/inventory'

type ApiResponse<T> = { data: { data?: T; items?: T; results?: T; products?: T; categories?: T; brands?: T; pagination?: Partial<Pagination>; meta?: Pagination } }

const dataOf = <T>(response: ApiResponse<T>) => response.data.data as T
const listOf = <T>(response: ApiResponse<T[]>) => {
  const value = response.data
  const data = value.data
  if (Array.isArray(data)) return data
  if (data && typeof data === 'object') {
    const nested = data as { items?: T[]; results?: T[]; categories?: T[]; brands?: T[] }
    return nested.items || nested.results || nested.categories || nested.brands || []
  }
  return value.items || value.results || value.products || value.categories || value.brands || []
}

const normalizePage = <T>(response: ApiResponse<unknown>, fallbackPage: number, fallbackLimit: number): { data: T[]; meta: Pagination } => {
  const root = response.data as Record<string, unknown>
  const nested = root.data && typeof root.data === 'object' && !Array.isArray(root.data)
    ? root.data as Record<string, unknown>
    : undefined
  const sources = [nested, root].filter((source): source is Record<string, unknown> => Boolean(source))
  const data = sources
    .flatMap((source) => [source.data, source.items, source.results, source.products, source.categories])
    .find(Array.isArray) as T[] | undefined
  const items = data || []
  const pagination = (
    nested?.pagination || nested?.meta || root.pagination || root.meta || {}
  ) as Record<string, unknown>
  const total = Number(pagination.total ?? pagination.totalCount ?? pagination.total_count ?? pagination.count ?? items.length)
  const limit = Number(pagination.limit ?? pagination.pageSize ?? pagination.page_size ?? fallbackLimit)
  const page = Number(pagination.page ?? pagination.currentPage ?? pagination.current_page ?? fallbackPage)
  const totalPagesValue = pagination.pages ?? pagination.totalPages ?? pagination.total_pages
  const pages = Number(totalPagesValue ?? (total > 0 ? Math.ceil(total / Math.max(limit, 1)) : 1))
  return {
    data: items,
    meta: {
      page: Math.max(Number.isFinite(page) ? page : fallbackPage, 1),
      limit: Math.max(Number.isFinite(limit) ? limit : fallbackLimit, 1),
      pages: Math.max(Number.isFinite(pages) ? pages : 1, 1),
      total: Math.max(Number.isFinite(total) ? total : items.length, 0),
    },
  }
}

const pageOf = async (
  request: Promise<ApiResponse<unknown>>,
  page: number,
  limit: number,
) => normalizePage<Product>(await request, page, limit)

const pagedListOf = async <T>(
  request: Promise<ApiResponse<unknown>>,
  page: number,
  limit: number,
): Promise<{ data: T[]; meta: Pagination }> => {
  const response = await request
  return normalizePage<T>(response, page, limit)
}

const productFromListing = (listing: any): Product => {
  const product = listing.product || listing
  return {
    ...product,
    id: listing.id || product.id,
    catalogProductId: product.id || listing.productId || listing.catalogProductId,
    vendorProductId: listing.id,
    salon: listing.salon || product.salon,
    branch: listing.branch || product.branch,
    listingStatus: listing.listingStatus || product.listingStatus,
    status: product.status || 'DRAFT',
    supplier: listing.supplier ?? product.supplier,
    expiryDate: listing.expiryDate ?? product.expiryDate,
    images: listing.images || product.images || [],
    variants: (product.variants || []).map((variant: any) => {
      const stock = (listing.stocks || []).find((item: any) => item.variantId === variant.id)
      return {
        ...variant,
        stock: stock?.quantity ?? variant.stock ?? 0,
        reorderLevel: stock?.reorderLevel ?? variant.reorderLevel ?? 0,
        stockId: stock?.id,
        reservedQuantity: stock?.reservedQuantity == null ? undefined : Number(stock.reservedQuantity),
        automaticConsumptionEnabled: stock?.automaticConsumptionEnabled ?? Boolean(variant.defaultConsumptionQuantity && variant.defaultConsumptionUnit),
        defaultConsumptionQuantity: stock?.defaultConsumptionQuantity == null
          ? variant.defaultConsumptionQuantity == null ? undefined : Number(variant.defaultConsumptionQuantity)
          : Number(stock.defaultConsumptionQuantity),
        defaultConsumptionUnit: stock?.defaultConsumptionUnit || variant.defaultConsumptionUnit,
        lowStockNotificationsEnabled: stock?.lowStockNotificationsEnabled ?? true,
        lowStockAlertActive: stock?.lowStockAlertActive ?? false,
      }
    }),
  }
}

const vendorProductsPage = async (request: Promise<ApiResponse<unknown>>, page: number, limit: number) => {
  const result = await pageOf(request, page, limit)
  return { ...result, data: result.data.map(productFromListing) }
}

const stockList = async (request: Promise<ApiResponse<InventoryStock[]>>) => {
  const items = listOf<InventoryStock & { reservedQuantity?: number; variant?: Product['variants'][number] & { product?: Product } }>(await request)
  return items.map((item) => {
    const available = item.quantity - (item.reservedQuantity || 0)
    return { ...item, product: item.product || item.variant?.product, available, status: available <= 0 ? 'OUT OF STOCK' : available <= (item.reorderLevel || 0) ? 'LOW STOCK' : 'IN STOCK' }
  })
}

const stockPage = async (request: Promise<ApiResponse<unknown>>, pageNumber: number, limit: number) => {
  const page = await pagedListOf<InventoryStock & {
    reservedQuantity?: number
    variant?: Product['variants'][number] & { product?: Product }
  }>(request, pageNumber, limit)
  return {
    ...page,
    data: page.data.map((item) => {
      const available = item.quantity - (item.reservedQuantity || item.reserved || 0)
      return {
        ...item,
        product: item.product || item.variant?.product,
        available,
        status: available <= 0 ? 'OUT OF STOCK' : available <= (item.reorderLevel || 0) ? 'LOW STOCK' : 'IN STOCK',
      }
    }),
  }
}

export interface StockConsumptionSettings {
  defaultConsumptionQuantity: number
  defaultConsumptionUnit: string
  automaticConsumptionEnabled: boolean
  minimumStockThreshold?: number
  lowStockNotificationsEnabled?: boolean
}

export interface LowStockNotificationSettings {
  salonId: string
  branchId: string | null
  enabled: boolean
  connectionId: string | null
  templateId: string | null
  recipient: string
  updatedAt?: string
}

export const inventoryService = {
  // Vendor Products
  getVendorProducts: async (filters: InventoryFilters = {}, signal?: AbortSignal) => vendorProductsPage(apiClient.get('/inventory/vendor/products', { params: filters, signal }), filters.page || 1, filters.limit || 20),
  getVendorProduct: async (id: string) => productFromListing(dataOf<any>(await apiClient.get(`/inventory/vendor/products/${id}`))),
  createVendorProduct: async (payload: ProductPayload) => dataOf<Product>(await apiClient.post('/inventory/vendor/products', payload)),
  updateVendorProduct: async (id: string, payload: Partial<ProductPayload>) => dataOf<Product>(await apiClient.put(`/inventory/vendor/products/${id}`, payload)),
  deleteVendorProduct: async (id: string) => dataOf<Product>(await apiClient.delete(`/inventory/vendor/products/${id}`)),
  
  // Vendor Stock
  getVendorStock: async (filters: InventoryFilters = {}) => stockList(apiClient.get('/inventory/vendor/stock', { params: filters })),
  getSalonStock: async (filters: InventoryFilters = {}) => stockList(apiClient.get('/inventory/salon/stock', { params: filters })),
  getVendorStockPage: async (filters: InventoryFilters = {}, signal?: AbortSignal) => stockPage(apiClient.get('/inventory/vendor/stock', { params: filters, signal }), filters.page || 1, filters.limit || 20),
  getSalonStockPage: async (filters: InventoryFilters = {}, signal?: AbortSignal) => stockPage(apiClient.get('/inventory/salon/stock', { params: filters, signal }), filters.page || 1, filters.limit || 20),
  updateVendorStock: async (id: string, payload: { quantity?: number; reorderLevel?: number }) => dataOf<InventoryStock>(await apiClient.put(`/inventory/vendor/stock/${id}`, payload)),
  updateSalonStock: async (id: string, payload: { quantity?: number; reorderLevel?: number }) => dataOf<InventoryStock>(await apiClient.put(`/inventory/salon/stock/${id}`, payload)),
  
  // Categories
  getCategories: async (filters?: InventoryFilters) => listOf<ProductCategory>(await apiClient.get('/inventory/categories', { params: filters })),
  getCategoriesPage: async (filters: InventoryFilters = {}, signal?: AbortSignal) => pagedListOf<ProductCategory>(apiClient.get('/inventory/categories', { params: filters, signal }), filters.page || 1, filters.limit || 20),
  createCategory: async (payload: ProductCategoryPayload) => dataOf<ProductCategory>(await apiClient.post('/inventory/categories', payload)),
  updateCategory: async (id: string, payload: Partial<ProductCategoryPayload>) => dataOf<ProductCategory>(await apiClient.put(`/inventory/categories/${id}`, payload)),
  deleteCategory: async (id: string) => dataOf<ProductCategory>(await apiClient.delete(`/inventory/categories/${id}`)),
  
  // Brands
  getBrands: async (filters?: InventoryFilters) => listOf<ProductBrand>(await apiClient.get('/inventory/brands', { params: filters })),
  createBrand: async (payload: Partial<ProductBrand>) => dataOf<ProductBrand>(await apiClient.post('/inventory/brands', payload)),
  updateBrand: async (id: string, payload: Partial<ProductBrand>) => dataOf<ProductBrand>(await apiClient.put(`/inventory/brands/${id}`, payload)),
  deleteBrand: async (id: string) => dataOf<ProductBrand>(await apiClient.delete(`/inventory/brands/${id}`)),
  
  // Admin Products
  getAdminProducts: async (filters: InventoryFilters = {}, signal?: AbortSignal) => pageOf(apiClient.get('/inventory/admin/products', { params: filters, signal }), filters.page || 1, filters.limit || 20),
  getAdminProduct: async (id: string) => dataOf<Product>(await apiClient.get(`/inventory/admin/products/${id}`)),
  getAdminVendorProducts: async (vendorId: string, filters: InventoryFilters = {}) => pageOf(apiClient.get(`/inventory/admin/vendors/${vendorId}/products`, { params: filters }), filters.page || 1, filters.limit || 20),
  getAdminSalonProducts: async (salonId: string, filters: InventoryFilters = {}) => pageOf(apiClient.get(`/inventory/admin/salons/${salonId}/products`, { params: filters }), filters.page || 1, filters.limit || 20),
  getAdminBranchProducts: async (branchId: string, filters: InventoryFilters = {}) => pageOf(apiClient.get(`/inventory/admin/branches/${branchId}/products`, { params: filters }), filters.page || 1, filters.limit || 20),
  
  // Stats
  getSalonProductStats: async (filters: InventoryFilters = {}, signal?: AbortSignal) =>
    dataOf<InventoryStats>(await apiClient.get('/inventory/admin/dashboard-stats', { params: filters, signal })),
  getVendorProductStats: async (filters: InventoryFilters = {}, signal?: AbortSignal) => dataOf<InventoryStats>(await apiClient.get('/inventory/vendor/product-stats', { params: filters, signal })),
  getSalonVendorProductStats: async (filters: InventoryFilters = {}, signal?: AbortSignal) => dataOf<InventoryStats>(await apiClient.get('/inventory/admin/product-stats/salon-vendor', { params: filters, signal })),
  getLowStockProducts: async (filters: InventoryFilters = {}) => dataOf<InventoryStock[]>(await apiClient.get('/inventory/stock/low-stock', { params: filters })),
  getScopedLowStock: async (filters: { salonId?: string; branchId?: string; page?: number; limit?: number } = {}) => {
    const response = await apiClient.get('/inventory/low-stock', { params: filters })
    return normalizePage<InventoryStock>(response as ApiResponse<unknown>, filters.page || 1, filters.limit || 20)
  },
  getStockSummary: async (filters: { salonId?: string; branchId?: string; startDate?: string; endDate?: string } = {}) =>
    dataOf<Record<string, unknown>>(await apiClient.get('/inventory/stock-summary', { params: filters })),
  getStockConsumptionSettings: async (stockId: string) =>
    dataOf<StockConsumptionSettings>(await apiClient.get(`/inventory/${encodeURIComponent(stockId)}/consumption-settings`)),
  saveStockConsumptionSettings: async (stockId: string, settings: StockConsumptionSettings) =>
    dataOf<StockConsumptionSettings>(await apiClient.put(`/inventory/${encodeURIComponent(stockId)}/consumption-settings`, settings)),
  getLowStockNotificationSettings: async (salonId: string, branchId?: string) =>
    dataOf<LowStockNotificationSettings | null>(await apiClient.get('/inventory/notifications/settings', { params: { salonId, branchId } })),
  saveLowStockNotificationSettings: async (settings: LowStockNotificationSettings) =>
    dataOf<LowStockNotificationSettings>(await apiClient.put('/inventory/notifications/settings', settings)),
  getLowStockNotificationHistory: async (filters: { salonId?: string; branchId?: string; page?: number; limit?: number } = {}) => {
    const response = await apiClient.get('/inventory/notifications', { params: filters })
    return normalizePage<Record<string, unknown>>(response as ApiResponse<unknown>, filters.page || 1, filters.limit || 20)
  },
  
  // Vendor Product Images
  uploadProductImages: async (files: File[]) => {
    const formData = new FormData()
    files.forEach((file) => formData.append('images', file))
    return dataOf<{ images: Array<{ url: string; filename: string; mimeType: string; compressionStats: { originalSize: number; compressedSize: number; compressionRatio: string } }> }>(
      await apiClient.post('/inventory/vendor/products/images', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
    )
  },

  updateProductImages: async (productId: string, payload: { addImages?: Array<{ url: string; altText?: string; sortOrder?: number; isPrimary?: boolean }>; removeImageIds?: string[] }) =>
    dataOf<Product>(await apiClient.patch(`/inventory/vendor/products/${productId}/images`, payload)),

  deleteProductImage: async (productId: string, imageId: string) =>
    dataOf<{ success: boolean; message: string }>(await apiClient.delete(`/inventory/vendor/products/${productId}/images/${imageId}`)),

  // Vendor Product Status
  updateProductStatus: async (productId: string, status: 'PENDING' | 'ACTIVE' | 'INACTIVE' | 'ARCHIVED') =>
    dataOf<Product>(await apiClient.patch(`/inventory/vendor/products/${productId}/status`, { status })),
}
