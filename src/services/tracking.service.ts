import apiClient from '@/lib/api-client'

export type TrackingFilters = Record<string, string | number | undefined>

export interface TrackingPage<T = Record<string, unknown>> {
  items: T[]
  total: number
  page: number
  limit: number
  totalPages: number
}

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' ? value as Record<string, unknown> : {}

const unwrapPayload = (value: unknown): unknown => {
  let payload = value
  for (let index = 0; index < 4; index += 1) {
    const object = record(payload)
    if ('data' in object) {
      payload = object.data
      continue
    }
    break
  }
  return payload
}

class TrackingResponseError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'TrackingResponseError'
  }
}

const requestParams = (filters: TrackingFilters) => {
  const params: Record<string, string | number> = {}
  for (const [key, value] of Object.entries(filters)) {
    if (value === undefined || value === null || value === '') continue
    const apiKey = key === 'startDate' ? 'dateFrom'
      : key === 'endDate' ? 'dateTo'
        : key === 'limit' ? 'pageSize'
          : key === 'eventType' ? 'event'
            : key
    if (key === 'datePreset') continue
    params[apiKey] = value
  }
  return params
}

const responseError = (error: unknown) => {
  const failure = error as {
    response?: { status?: number; data?: unknown }
    code?: string
    message?: string
  }
  const body = record(failure.response?.data)
  const serverMessage = body.message ?? body.error ?? body.detail
  return {
    status: failure.response?.status,
    code: failure.code,
    message: typeof serverMessage === 'string'
      ? serverMessage
      : failure.message,
  }
}

const requestTracking = async <T,>(action: string, request: () => Promise<T>): Promise<T> => {
  try {
    return await request()
  } catch (error) {
    console.error(`[tracking] ${action} failed`, responseError(error))
    throw error
  }
}

const asPage = <T,>(value: unknown, requestedPage: number, requestedLimit: number, resource: string): TrackingPage<T> => {
  const payload = unwrapPayload(value)
  const object = record(payload)
  const envelope = record(value)
  const nestedEnvelope = record(envelope.data)
  const collectionKeys: Record<string, string[]> = {
    activity: ['items', 'data', 'activities', 'events', 'rows', 'results'],
    sessions: ['items', 'data', 'sessions', 'rows', 'results'],
    'menu-usage': ['items', 'data', 'menuUsage', 'menus', 'rows', 'results'],
    'customer-app': ['items', 'data', 'customerAppUsage', 'screenUsage', 'screens', 'rows', 'results'],
    vendors: ['items', 'data', 'vendors', 'rows', 'results'],
    staff: ['items', 'data', 'staff', 'rows', 'results'],
    customers: ['items', 'data', 'customers', 'rows', 'results'],
    'location-device': ['items', 'data', 'locations', 'devices', 'rows', 'results'],
    analytics: ['items', 'data', 'analytics', 'rows', 'results'],
  }
  const collections = collectionKeys[resource] || ['items', 'rows', 'results']
  const collection = Array.isArray(payload)
    ? payload
    : collections.map((key) => object[key]).find(Array.isArray)
  if (!collection) {
    throw new TrackingResponseError(`Unexpected response structure from /tracking/${resource}.`)
  }
  const rows = collection
  const pagination = record(object.pagination ?? object.meta ?? object.paging ?? envelope.pagination ?? envelope.meta ?? nestedEnvelope.pagination ?? nestedEnvelope.meta)
  const finiteNumber = (candidate: unknown, fallback: number) => {
    const value = Number(candidate)
    return Number.isFinite(value) && value >= 0 ? value : fallback
  }
  const total = finiteNumber(pagination.total ?? pagination.totalRecords ?? pagination.totalCount ?? pagination.count ?? object.total ?? object.totalRecords ?? envelope.total, rows.length)
  const page = finiteNumber(pagination.page ?? pagination.currentPage ?? pagination.current_page, requestedPage)
  const limit = finiteNumber(pagination.limit ?? pagination.pageSize ?? pagination.page_size, requestedLimit) || requestedLimit
  const totalPages = finiteNumber(pagination.totalPages ?? pagination.total_pages ?? pagination.pages, Math.max(1, Math.ceil(total / Math.max(1, limit))))
  return { ...object, items: rows as T[], total, page, limit, totalPages }
}

const emptyOverview = () => ({
  totalUsers: 0,
  activeUsers: 0,
  activeUsersCount: 0,
  onlineUsersCount: 0,
  totalSessions: 0,
  sessions: 0,
  activeSessions: 0,
  completedSessions: 0,
  totalActivities: 0,
  activities: 0,
  averageSession: 0,
  averageSessionDuration: 0,
  menuViews: 0,
  appScreenViews: 0,
  dailyActiveUsers: [],
  dauWauMau: [],
  loginTrend: [],
  loginsByDay: [],
  roleActivity: [],
  deviceBreakdown: [],
  crmMenuUsage: [],
  customerAppUsage: [],
  activityTrend: [],
})

const normalizeOverview = (value: unknown) => {
  const payload = unwrapPayload(value)
  if (Array.isArray(payload)) {
    if (payload.length === 0) return emptyOverview()
    throw new TrackingResponseError('Unexpected list response from /tracking/overview; expected a summary object.')
  }
  if (!payload || typeof payload !== 'object') {
    throw new TrackingResponseError('Unexpected response structure from /tracking/overview.')
  }
  const summary = payload as Record<string, unknown>
  return Object.keys(summary).length === 0 ? emptyOverview() : summary
}

export const trackingService = {
  list: async <T = Record<string, unknown>>(resource: string, filters: TrackingFilters = {}) => {
    const params = requestParams(filters)
    const page = Number(params.page ?? 1)
    const limit = Number(params.pageSize ?? 25)
    return requestTracking(`GET /tracking/${resource}`, async () => {
      const response = await apiClient.get<unknown>(`/tracking/${resource}`, { params })
      return asPage<T>(response.data, page, limit, resource)
    })
  },

  overview: (filters: TrackingFilters = {}) =>
    requestTracking('GET /tracking/overview', async () => {
      const response = await apiClient.get<unknown>('/tracking/overview', { params: requestParams(filters) })
      return normalizeOverview(response.data)
    }),

  analytics: (filters: TrackingFilters = {}) =>
    requestTracking('GET /tracking/analytics', async () => {
      const response = await apiClient.get<unknown>('/tracking/analytics', { params: requestParams(filters) })
      return normalizeOverview(response.data)
    }),

  detail: (actorType: string, userId: string, filters: TrackingFilters = {}) =>
    requestTracking(`GET /tracking/users/${actorType}/${userId}`, async () => {
      const response = await apiClient.get<unknown>(`/tracking/users/${encodeURIComponent(actorType)}/${encodeURIComponent(userId)}`, { params: requestParams(filters) })
      return unwrapPayload(response.data)
    }),

  export: (filters: TrackingFilters = {}) =>
    requestTracking('GET /tracking/export', () =>
      apiClient.get<Blob>('/tracking/export', { params: requestParams(filters), responseType: 'blob' })),

  recordActivity: async (event: { eventType: string; route?: string; menu?: string; menuId?: string; module?: string }) => {
    try {
      await apiClient.post('/tracking/activity', event)
    } catch (error) {
      console.warn(`[tracking] record ${event.eventType} failed`, responseError(error))
    }
  },

  heartbeat: async () => {
    try {
      await apiClient.post('/tracking/heartbeat')
    } catch (error) {
      console.warn('[tracking] heartbeat failed', responseError(error))
    }
  },
}
