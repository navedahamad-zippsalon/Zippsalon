import apiClient from '@/lib/api-client'

export type AdvertisementMediaType = 'IMAGE' | 'VIDEO' | 'TEXT'
export type AdvertisementAudience = 'CUSTOMER' | 'VENDOR' | 'BOTH'
export type AdvertisementStatus = 'DRAFT' | 'ACTIVE' | 'INACTIVE' | 'SCHEDULED' | 'EXPIRED'
export type AdvertisementActionType = 'URL' | 'DEEP_LINK' | 'SERVICE' | 'SALON' | 'BOOKING'
export type AdvertisementTargetType = 'ALL' | 'PINCODE'
export type AdvertisementDurationUnit = 'DAYS' | 'MONTHS' | 'YEARS'

export interface Advertisement {
  id: string
  title: string
  description?: string | null
  textContent?: string | null
  mediaType: AdvertisementMediaType
  mediaUrl?: string | null
  targetAudience: AdvertisementAudience
  targetType?: AdvertisementTargetType | string | null
  pincodes?: string[] | null
  targetPincodes?: string[] | null
  duration?: number | null
  durationUnit?: AdvertisementDurationUnit | string | null
  actionButtonEnabled?: boolean
  actionButtonName?: string | null
  actionType?: AdvertisementActionType | null
  actionUrl?: string | null
  startAt?: string | null
  endAt?: string | null
  status: AdvertisementStatus
  displayOrder: number
  createdAt: string
  updatedAt?: string
  createdBy?: { name?: string; email?: string } | string | null
}

export interface AdvertisementPayload {
  title: string
  description?: string
  textContent?: string
  mediaType: AdvertisementMediaType
  mediaUrl?: string
  targetAudience: AdvertisementAudience
  targetType?: AdvertisementTargetType
  pincodes?: string[]
  duration?: number
  durationUnit?: AdvertisementDurationUnit
  actionButtonEnabled: boolean
  actionButtonName?: string
  actionType?: AdvertisementActionType
  actionUrl?: string
  startAt?: string
  endAt?: string
  status: AdvertisementStatus
  displayOrder: number
}

export interface AdvertisementListParams {
  page?: number
  limit?: number
  search?: string
  mediaType?: AdvertisementMediaType
  targetAudience?: AdvertisementAudience
  status?: AdvertisementStatus
  date?: string
  targetType?: AdvertisementTargetType
  pincode?: string
  sortBy?: string
  sortOrder?: 'asc' | 'desc'
}

export interface AdvertisementListResponse {
  items: Advertisement[]
  pagination: { page: number; limit: number; total: number; totalPages: number }
}

type UnknownRecord = Record<string, unknown>

const isRecord = (value: unknown): value is UnknownRecord =>
  Boolean(value && typeof value === 'object' && !Array.isArray(value))

const responseLayers = (value: unknown): UnknownRecord[] => {
  const layers: UnknownRecord[] = []
  let current: unknown = value
  for (let depth = 0; depth < 5 && isRecord(current); depth += 1) {
    layers.push(current)
    const nested = current.data ?? current.result ?? current.payload
    if (!isRecord(nested)) break
    current = nested
  }
  return layers
}

const unwrap = <T>(value: unknown): T => {
  let current: unknown = value
  for (let depth = 0; depth < 5 && isRecord(current); depth += 1) {
    const nested = current.data ?? current.advertisement ?? current.item ?? current.result ?? current.payload
    if (isRecord(nested)) {
      current = nested
      continue
    }
    break
  }
  return current as T
}

const collectionFrom = (value: unknown): unknown[] => {
  if (Array.isArray(value)) return value
  for (const layer of responseLayers(value)) {
    for (const key of ['items', 'results', 'advertisements', 'ads', 'records', 'data', 'result', 'payload']) {
      if (Array.isArray(layer[key])) return layer[key] as unknown[]
    }
  }
  return []
}

const normalizeTargetType = (value: unknown): AdvertisementTargetType => {
  const normalized = String(value ?? 'ALL').trim().toUpperCase().replace(/[\s-]+/g, '_')
  if (['PINCODE', 'PINCODES', 'SELECTED_PINCODE', 'SELECTED_PINCODES', 'PINCODE_WISE'].includes(normalized)) return 'PINCODE'
  if (['ALL', 'ALL_LOCATION', 'ALL_LOCATIONS', 'EVERYWHERE'].includes(normalized)) return 'ALL'
  return normalized as AdvertisementTargetType
}

const normalizePincodes = (value: unknown): string[] => {
  let candidates: unknown[] = []
  if (Array.isArray(value)) {
    candidates = value
  } else if (typeof value === 'string') {
    const trimmed = value.trim()
    if (trimmed.startsWith('[')) {
      try {
        const parsed: unknown = JSON.parse(trimmed)
        candidates = Array.isArray(parsed) ? parsed : trimmed.split(',')
      } catch {
        candidates = trimmed.split(',')
      }
    } else {
      candidates = trimmed.split(',')
    }
  } else if (isRecord(value)) {
    candidates = [value]
  }
  const pincodes = candidates
    .map(candidate => {
      if (typeof candidate === 'string' || typeof candidate === 'number') return String(candidate).trim()
      if (!isRecord(candidate)) return ''
      const pincode = candidate.pincode ?? candidate.pinCode ?? candidate.postalCode ?? candidate.code ?? candidate.value
      return pincode == null ? '' : String(pincode).trim()
    })
    .filter(Boolean)
  return [...new Set(pincodes)]
}

const firstPincodeSet = (...values: unknown[]): string[] => {
  const normalized = values.map(normalizePincodes)
  return normalized.find(pincodes => pincodes.length > 0) ?? []
}

const normalizeAdvertisement = (value: unknown): Advertisement => {
  if (!isRecord(value)) return value as Advertisement
  const targeting = isRecord(value.targeting) ? value.targeting : undefined
  const target = isRecord(value.target) ? value.target : undefined
  const media = isRecord(value.media) ? value.media : undefined
  const rawMediaUrl = value.mediaUrl ?? media?.url ?? (typeof value.media === 'string' ? value.media : undefined)
  const id = value.id ?? value._id ?? value.advertisementId
  const targetTypeValues = [
    value.targetType,
    value.targetingType,
    value.locationTargetType,
    targeting?.type,
    targeting?.targetType,
    targeting?.locationType,
    target?.type,
    target?.targetType,
    typeof value.target === 'string' ? value.target : undefined,
  ].filter(candidate => candidate !== undefined && candidate !== null)
  const targetType = targetTypeValues
    .map(normalizeTargetType)
    .find(candidate => candidate === 'PINCODE')
    ?? normalizeTargetType(targetTypeValues[0])
  const pincodes = firstPincodeSet(
    value.pincodes,
    value.targetPincodes,
    value.targetedPincodes,
    value.selectedPincodes,
    value.targetPostalCodes,
    value.postalCodes,
    value.locationPincodes,
    targeting?.pincodes,
    targeting?.targetPincodes,
    targeting?.targetedPincodes,
    targeting?.postalCodes,
    targeting?.locations,
    targeting?.location,
    target?.pincodes,
    target?.postalCodes,
    target?.locations,
    target?.location,
  )
  return {
    ...value,
    id: id == null ? '' : String(id),
    title: String(value.title ?? value.name ?? ''),
    mediaType: String(value.mediaType ?? value.type ?? 'IMAGE').toUpperCase() as AdvertisementMediaType,
    mediaUrl: rawMediaUrl as string | null | undefined,
    targetType,
    pincodes,
    targetPincodes: pincodes,
    duration: (value.duration ?? value.durationValue) as number | null | undefined,
    durationUnit: (value.durationUnit ?? value.durationType) as Advertisement['durationUnit'],
    startAt: (value.startAt ?? value.startDate) as string | null | undefined,
    endAt: (value.endAt ?? value.endDate) as string | null | undefined,
    status: String(value.status ?? 'DRAFT').toUpperCase() as AdvertisementStatus,
    createdAt: String(value.createdAt ?? value.created_at ?? ''),
    updatedAt: (value.updatedAt ?? value.updated_at) as string | undefined,
  } as Advertisement
}

const list = (value: unknown, requestedPage = 1, requestedLimit = 10): AdvertisementListResponse => {
  const layers = responseLayers(value)
  const rawItems = collectionFrom(value)
  const items = rawItems.map(normalizeAdvertisement)
  const paginationLayer = layers.find(layer =>
    isRecord(layer.pagination)
    || isRecord(layer.meta)
    || isRecord(layer.paging)
    || 'total' in layer
    || 'count' in layer
    || 'totalPages' in layer
    || 'total_pages' in layer
    || 'pages' in layer,
  )
  const pagination = (paginationLayer?.pagination || paginationLayer?.meta || paginationLayer?.paging || paginationLayer || {}) as UnknownRecord
  const totalValue = pagination.total ?? pagination.count ?? pagination.totalCount
  const limitValue = pagination.limit ?? pagination.pageSize ?? requestedLimit
  const pageValue = pagination.page ?? pagination.currentPage ?? pagination.current_page ?? requestedPage
  const total = Number(totalValue ?? items.length)
  const limit = Number(limitValue) || requestedLimit
  const totalPagesValue = pagination.totalPages ?? pagination.total_pages ?? pagination.pages
  return {
    items,
    pagination: {
      page: Number(pageValue) || requestedPage,
      limit,
      total,
      totalPages: Number(totalPagesValue ?? (total > 0 ? Math.ceil(total / limit) : 1)),
    },
  }
}

export const advertisementService = {
  getAdvertisements: async (params: AdvertisementListParams = {}): Promise<AdvertisementListResponse> => {
    const response = await apiClient.get('/admin/advertisements', { params })
    return list(response.data, params.page, params.limit)
  },
  getAdvertisement: async (id: string): Promise<Advertisement> => {
    const response = await apiClient.get(`/admin/advertisements/${id}`)
    return normalizeAdvertisement(unwrap<unknown>(response.data))
  },
  createAdvertisement: async (payload: AdvertisementPayload): Promise<Advertisement> => {
    const response = await apiClient.post('/admin/advertisements', payload)
    return normalizeAdvertisement(unwrap<unknown>(response.data))
  },
  updateAdvertisement: async (id: string, payload: AdvertisementPayload): Promise<Advertisement> => {
    const response = await apiClient.put(`/admin/advertisements/${id}`, payload)
    return normalizeAdvertisement(unwrap<unknown>(response.data))
  },
  deleteAdvertisement: async (id: string) => {
    const response = await apiClient.delete(`/admin/advertisements/${id}`)
    return unwrap<unknown>(response.data)
  },
  updateAdvertisementStatus: async (id: string, status: AdvertisementStatus): Promise<Advertisement> => {
    const response = await apiClient.patch(`/admin/advertisements/${id}/status`, { status })
    return unwrap<Advertisement>(response.data)
  },
  reorderAdvertisements: async (items: Array<{ id: string; displayOrder: number }>) => {
    const response = await apiClient.put('/admin/advertisements/reorder', { items })
    return unwrap<unknown>(response.data)
  },
  getPublicAdvertisements: async (): Promise<Advertisement[]> => {
    const response = await apiClient.get('/advertisements')
    return collectionFrom(response.data).map(normalizeAdvertisement)
  },
}
