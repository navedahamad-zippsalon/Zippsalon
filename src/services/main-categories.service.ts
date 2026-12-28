import apiClient from '@/lib/api-client'

export type MainCategory = {
  id: string
  name: string
  slug: string
  description?: string | null
  imageUrl?: string | null
  status?: boolean
  isActive?: boolean
  isFeatured?: boolean
  showOnCustomerHome?: boolean
  displayOrder: number
  createdAt?: string
  updatedAt?: string
}

export type MainCategoryHomeSettings = {
  id?: number | string
  enabled: boolean
  maxCategories: number
}

export type MainCategoryList = {
  categories: MainCategory[]
  pagination: { page: number; limit: number; total: number; totalPages: number }
}

const unwrap = (value: unknown): any => {
  let current: any = value
  for (let depth = 0; depth < 5 && current && typeof current === 'object'; depth += 1) {
    if (Array.isArray(current)) return current
    if (current.data && typeof current.data === 'object') {
      current = current.data
      continue
    }
    break
  }
  return current
}

const normalizeCategory = (value: any): MainCategory => ({
  ...value,
  id: String(value.id),
  name: String(value.name || ''),
  slug: String(value.slug || ''),
  isActive: value.isActive ?? value.status ?? true,
  isFeatured: Boolean(value.isFeatured),
  showOnCustomerHome: Boolean(value.showOnCustomerHome),
  displayOrder: Number(value.displayOrder ?? 0),
})

const normalizeList = (value: unknown, page: number, limit: number): MainCategoryList => {
  const payload = unwrap(value)
  const raw = Array.isArray(payload) ? payload : Array.isArray(payload?.categories) ? payload.categories : []
  const pagination = payload?.pagination || {}
  return {
    categories: raw.map(normalizeCategory),
    pagination: {
      page: Number(pagination.page ?? page),
      limit: Number(pagination.limit ?? limit),
      total: Number(pagination.total ?? raw.length),
      totalPages: Number(pagination.totalPages ?? 1),
    },
  }
}

export const mainCategoriesService = {
  async list(params: Record<string, unknown> = {}) {
    const response = await apiClient.get('/admin/main-categories', { params })
    return normalizeList(response.data, Number(params.page ?? 1), Number(params.limit ?? 20))
  },
  async get(id: string) {
    const response = await apiClient.get(`/admin/main-categories/${id}`)
    return normalizeCategory(unwrap(response.data))
  },
  async create(payload: FormData) {
    const response = await apiClient.post('/admin/main-categories', payload, { headers: { 'Content-Type': 'multipart/form-data' } })
    return normalizeCategory(unwrap(response.data))
  },
  async update(id: string, payload: FormData) {
    const response = await apiClient.put(`/admin/main-categories/${id}`, payload, { headers: { 'Content-Type': 'multipart/form-data' } })
    return normalizeCategory(unwrap(response.data))
  },
  async remove(id: string) {
    await apiClient.delete(`/admin/main-categories/${id}`)
  },
  async setStatus(id: string, status: boolean) {
    const response = await apiClient.patch(`/admin/main-categories/${id}/status`, { status })
    return normalizeCategory(unwrap(response.data))
  },
  async setDisplayOrder(items: Array<{ id: string; displayOrder: number }>) {
    await apiClient.put('/admin/main-categories/display-order', { items })
  },
  async getHomeSettings(): Promise<MainCategoryHomeSettings> {
    const response = await apiClient.get('/admin/main-categories/home-settings')
    const settings = unwrap(response.data)
    return { id: settings?.id, enabled: settings?.enabled !== false, maxCategories: Number(settings?.maxCategories ?? 8) }
  },
  async updateHomeSettings(settings: MainCategoryHomeSettings) {
    const response = await apiClient.put('/admin/main-categories/home-settings', {
      enabled: settings.enabled,
      maxCategories: settings.maxCategories,
    })
    return unwrap(response.data)
  },
  async getCustomerHomeCategories() {
    const response = await apiClient.get('/customer/main-categories')
    const payload = unwrap(response.data)
    return Array.isArray(payload) ? payload.map(normalizeCategory) : (payload?.categories || []).map(normalizeCategory)
  },
  async getCustomerCategories(all = false) {
    const response = await apiClient.get('/customer/main-categories', { params: all ? { all: true } : undefined })
    const payload = unwrap(response.data)
    return Array.isArray(payload) ? payload.map(normalizeCategory) : (payload?.categories || []).map(normalizeCategory)
  },
}
