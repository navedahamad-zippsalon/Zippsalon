import apiClient from '@/lib/api-client'
import { compactFilters, type ServiceAdminFilters } from '@/types/admin-filters'
import { exportAdminData } from '@/services/export.service'

export interface Category {
  id: string
  name: string
  isActive: boolean
  description?: string | null
  imageUrl?: string | null
  vendorId?: string | null
  createdAt?: string
  updatedAt?: string
  _count?: { services?: number }
}

export interface CategoryListFilters {
  page?: number
  limit?: number
  search?: string
  status?: 'active' | 'inactive'
  type?: 'global' | 'vendor'
  sortBy?: 'name' | 'createdAt' | 'updatedAt' | 'isActive'
  sortOrder?: 'asc' | 'desc'
}

export interface CategoryListResult {
  categories: Category[]
  pagination: {
    currentPage: number
    limit: number
    totalRecords: number
    totalPages: number
    hasNextPage: boolean
    hasPreviousPage: boolean
  }
}

export interface CategoryPayload {
  name: string
  description?: string | null
  imageUrl?: string | null
  isActive?: boolean
  salonId?: string
}

export type ServiceLookupType = 'vendors' | 'salons' | 'branches'

export interface ServiceLookup {
  id: string
  name: string
  email?: string
  label?: string
}

export interface ServiceLookupResult {
  data: ServiceLookup[]
  pagination: {
    page: number
    limit: number
    total: number
    totalPages: number
  }
}

export interface ServiceImage {
  id: string
  url: string
}

export interface Service {
  id: string
  salonId: string
  name: string
  description?: string
  categoryId?: string
  category?: Category
  basePrice: number
  baseDuration: number
  isActive: boolean
  images: ServiceImage[]
  createdAt: string
  salon?: {
    id: string
    name: string
    parentId?: string | null
    parent?: {
      id: string
      name: string
      ownerId?: string
      owner?: { id: string; firstName?: string; lastName?: string }
    } | null
    ownerId?: string
    owner?: { id: string; firstName?: string; lastName?: string }
    address?: any
  }
}

export interface Combo {
  id: string
  salonId: string
  name: string
  description?: string
  price: number
  duration: number
  isActive: boolean
  imageUrl?: string
  items: { service: Service }[]
  salon?: {
    id: string
    name: string
    parentId?: string | null
    parent?: {
      id: string
      name: string
      owner?: { id: string; firstName?: string; lastName?: string }
    } | null
    owner?: { id: string; firstName?: string; lastName?: string }
  }
}

const comboFormData = (data: Record<string, unknown>, image: File) => {
  const formData = new FormData()
  Object.entries(data).forEach(([key, value]) => {
    if (value === undefined || value === null || key === 'imageUrl') return
    if (Array.isArray(value)) {
      value.forEach((item) => formData.append(key, String(item)))
    } else {
      formData.append(key, String(value))
    }
  })
  formData.append('image', image)
  return formData
}

const paginatedData = <T>(body: unknown): { data: T[]; meta: unknown } => {
  const response = body as { data?: unknown; meta?: unknown } | undefined
  const payload = response?.data
  if (Array.isArray(payload)) return { data: payload as T[], meta: response?.meta }

  // Support the list envelopes used by vendor-scoped APIs without changing
  // the public service contract consumed by the management screens.
  const record = payload && typeof payload === 'object' ? payload as Record<string, unknown> : {}
  const rows = [record.services, record.combos, record.items, record.results, record.data]
    .find(Array.isArray) as T[] | undefined
  return { data: rows || [], meta: record.meta ?? response?.meta }
}

export const salonService = {
  getServiceLookups: async (
    type: ServiceLookupType,
    params: { search?: string; vendorId?: string; salonId?: string; page?: number; limit?: number },
    signal?: AbortSignal,
  ): Promise<ServiceLookupResult> => {
    const response = await apiClient.get(`/services/lookups/${type}`, { params, signal })
    return response.data
  },

  // Categories
  getCategories: async (): Promise<Category[]> => {
    const res = await apiClient.get('/services/categories', { params: { page: 1, limit: 100 } })
    const payload = res.data?.data
    if (Array.isArray(payload)) return payload as Category[]
    const categories = payload && typeof payload === 'object'
      ? (payload as { categories?: unknown }).categories
      : undefined
    if (!Array.isArray(categories)) throw new Error('The categories API returned an invalid response.')
    return categories as Category[]
  },
  getCategoriesPage: async (filters: CategoryListFilters, signal?: AbortSignal): Promise<CategoryListResult> => {
    const res = await apiClient.get('/services/categories', { params: filters, signal })
    const result = res.data?.data as CategoryListResult | undefined
    if (!result || !Array.isArray(result.categories) || !result.pagination) {
      throw new Error('The categories API returned an invalid response.')
    }
    return result
  },
  getCategory: async (id: string, signal?: AbortSignal): Promise<Category> => {
    const res = await apiClient.get(`/services/categories/${encodeURIComponent(id)}`, { signal })
    return res.data.data
  },
  createCategory: async (data: CategoryPayload): Promise<Category> => {
    const res = await apiClient.post('/services/categories', data)
    return res.data.data
  },
  updateCategory: async (id: string, data: Partial<CategoryPayload>): Promise<Category> => {
    const res = await apiClient.patch(`/services/categories/${id}`, data)
    return res.data.data
  },
  deleteCategory: async (id: string): Promise<Category> => {
    const res = await apiClient.delete(`/services/categories/${encodeURIComponent(id)}`)
    return res.data.data
  },
  uploadCategoryImage: async (file: File): Promise<string> => {
    const formData = new FormData()
    formData.append('file', file, file.name || 'category-image')
    const res = await apiClient.post('/upload?folder=service-categories', formData, {
      headers: { 'Content-Type': undefined },
      transformRequest: [(data) => data],
    })
    const url = res.data?.data?.url
    if (typeof url !== 'string' || !url) {
      throw new Error('The image upload API returned an invalid response.')
    }
    return url
  },

  // Services
  getSalonServices: async (salonId?: string, params: any = {}): Promise<{ data: Service[], meta: any }> => {
    const res = await apiClient.get(`/services/salon/${salonId || 'all'}`, { params })
    return paginatedData<Service>(res.data)
  },
  getAdminServices: async (filters: ServiceAdminFilters = {}) => {
    const res = await apiClient.get('/admin/services', { params: compactFilters(filters) })
    return res.data.data
  },
  getServiceById: async (id: string, signal?: AbortSignal): Promise<Service> => {
    const res = await apiClient.get(`/services/${encodeURIComponent(id)}`, { signal })
    return res.data.data
  },
  exportServices: (filters: ServiceAdminFilters) =>
    exportAdminData({ module: 'services', filters }),
  createService: async (salonId: string, data: any): Promise<Service> => {
    const res = await apiClient.post(`/services/salon/${salonId}`, data)
    return res.data.data
  },
  updateService: async (id: string, data: any): Promise<Service> => {
    const res = await apiClient.patch(`/services/${id}`, data)
    return res.data.data
  },
  deleteService: async (id: string): Promise<void> => {
    await apiClient.delete(`/services/${id}`)
  },

  // Combos
  getCombos: async (salonId?: string, params: any = {}): Promise<{ data: Combo[], meta: any }> => {
    const res = await apiClient.get(`/services/salon/${salonId || 'all'}/combos`, { params })
    return paginatedData<Combo>(res.data)
  },
  createCombo: async (salonId: string, data: Record<string, unknown>, image?: File): Promise<Combo> => {
    const res = await apiClient.post(
      `/services/salon/${salonId}/combos`,
      image ? comboFormData(data, image) : data,
      image ? { headers: { 'Content-Type': 'multipart/form-data' } } : undefined,
    )
    return res.data.data
  },
  updateCombo: async (id: string, data: Record<string, unknown>, image?: File): Promise<Combo> => {
    const res = await apiClient.patch(
      `/services/combos/${id}`,
      image ? comboFormData(data, image) : data,
      image ? { headers: { 'Content-Type': 'multipart/form-data' } } : undefined,
    )
    return res.data.data
  }
}
