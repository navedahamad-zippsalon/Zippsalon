import apiClient from '@/lib/api-client'

export type ReviewStatus = 'PENDING' | 'APPROVED' | 'PUBLISHED' | 'HIDDEN' | 'REJECTED' | 'DELETED'
export type ReviewVisibility = 'PUBLIC' | 'PRIVATE'
export type ModerationRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED'

export interface ReviewListParams {
  page?: number
  limit?: number
  search?: string
  customerName?: string
  customerMobile?: string
  salonName?: string
  serviceName?: string
  salonId?: string
  serviceId?: string
  reviewType?: 'SALON' | 'SERVICE'
  rating?: number
  status?: ReviewStatus
  visibility?: ReviewVisibility
  startDate?: string
  endDate?: string
  sortBy?: 'createdAt' | 'rating' | 'status'
  sortOrder?: 'asc' | 'desc'
}

export interface ReviewRecord {
  id: string
  bookingId: string
  salonId: string
  rating: number
  reviewType?: 'SALON' | 'SERVICE'
  bookingServiceId?: string | null
  serviceId?: string | null
  reviewText?: string | null
  comment?: string | null
  status: ReviewStatus
  visibility: ReviewVisibility
  createdAt: string
  salon?: Record<string, unknown> | null
  service?: Record<string, unknown> | null
  bookingService?: Record<string, unknown> | null
  customer?: Record<string, unknown> | null
  booking?: Record<string, unknown> | null
  branch?: Record<string, unknown> | null
  staff?: Record<string, unknown> | null
  moderationRequests?: Record<string, unknown>[]
  moderationLogs?: Record<string, unknown>[]
  moderationReason?: string | null
  moderatedAt?: string | null
  updatedAt?: string
  moderator?: Record<string, unknown> | null
}

export interface ReviewPage<T> {
  data: T[]
  pagination: {
    page: number
    limit: number
    total: number
    totalPages: number
  }
}

export interface PublicReviewRecord {
  id: string
  rating: number
  reviewType: 'SALON' | 'SERVICE'
  reviewText?: string | null
  comment?: string | null
  createdAt: string
  service?: Record<string, unknown> | null
  staff?: Record<string, unknown> | null
}

export interface PublicReviewPage {
  data: PublicReviewRecord[]
  pagination: ReviewPage<PublicReviewRecord>['pagination']
  summary: {
    averageSalonRating?: number | null
    totalSalonReviews?: number
    ratingDistribution?: Record<number, number>
    serviceRatings?: Array<{
      serviceId: string
      serviceName: string
      serviceImage: string | null
      averageRating: number | null
      totalReviews: number
    }>
  }
}

export interface ReviewSummary {
  totalReviews: number
  salonReviews: number
  serviceReviews: number
  publishedReviews: number
  averageRating: number | null
  publicReviews: number
  pendingReviews: number
  approvedReviews: number
  hiddenReviews: number
  rejectedReviews: number
  moderationRequestsPending: number
  '1StarReviews': number
  '2StarReviews': number
  '3StarReviews': number
  '4StarReviews': number
  '5StarReviews': number
}

export interface ReviewSalonOption {
  id: string
  name: string
  parentId?: string | null
}

export interface ReviewServiceOption {
  id: string
  name: string
  salonId: string
}

export interface BookingReviewStatus {
  id: string
  reviewType: 'SALON' | 'SERVICE'
  bookingServiceId: string | null
  serviceId: string | null
  rating: number
  reviewText?: string | null
  status: ReviewStatus
  createdAt: string
}

export interface BookingReviewState {
  bookingId: string
  bookingNumber?: string
  bookingDate?: string
  bookingStatus: string
  eligibleToReview: boolean
  salon: { id: string; name: string; image: string | null }
  salonReview: BookingReviewStatus | null
  services: Array<{
    bookingServiceId: string
    serviceId: string | null
    serviceName: string
    serviceImage: string | null
    reviewed: boolean
    review: BookingReviewStatus | null
  }>
}

export interface BookingReviewEligibilityState {
  bookingId: string
  eligible: boolean
  reason: string
  salonReview: {
    eligible: boolean
    submitted: boolean
  }
  serviceReviews: Array<{
    bookingServiceId: string
    serviceId: string | null
    serviceName: string
    eligible: boolean
    submitted: boolean
    review: BookingReviewStatus | null
  }>
}

export interface ModerationRequestRecord {
  id: string
  reviewId: string
  salonId: string
  reason: string
  description?: string | null
  status: ModerationRequestStatus
  decisionReason?: string | null
  createdAt: string
  salon?: Record<string, unknown> | null
  requestedBy?: Record<string, unknown> | null
  reviewedBy?: Record<string, unknown> | null
  review?: Record<string, unknown> | null
}

const responseBody = (response: { data?: unknown }) =>
  response.data && typeof response.data === 'object'
    ? response.data as Record<string, unknown>
    : {}

const unwrapData = <T>(response: { data?: unknown }): T => {
  const body = responseBody(response)
  return (body.data ?? response.data) as T
}

const unwrapPage = <T>(response: { data?: unknown }): ReviewPage<T> => {
  const body = responseBody(response)
  const rows = Array.isArray(body.data) ? body.data : []
  const pagination = body.pagination && typeof body.pagination === 'object'
    ? body.pagination as Record<string, unknown>
    : {}
  const page = Number(pagination.page ?? 1)
  const limit = Number(pagination.limit ?? 20)
  const total = Number(pagination.total ?? rows.length)
  const totalPages = Number(pagination.totalPages ?? Math.ceil(total / Math.max(1, limit)))
  return {
    data: rows as T[],
    pagination: {
      page: Number.isFinite(page) && page > 0 ? page : 1,
      limit: Number.isFinite(limit) && limit > 0 ? limit : 20,
      total: Number.isFinite(total) && total >= 0 ? total : 0,
      totalPages: Number.isFinite(totalPages) && totalPages > 0 ? totalPages : 1,
    },
  }
}

export const reviewManagementService = {
  getBookingReviewEligibility: async (bookingId: string, signal?: AbortSignal) =>
    unwrapData<BookingReviewEligibilityState>(await apiClient.get(
      `/customer/bookings/${encodeURIComponent(bookingId)}/review-eligibility`,
      { signal },
    )),
  getBookingReviews: async (bookingId: string, signal?: AbortSignal) =>
    unwrapData<BookingReviewState>(await apiClient.get(
      `/customer/bookings/${encodeURIComponent(bookingId)}/reviews`,
      { signal },
    )),
  listCustomerReviews: async (params: { page?: number; limit?: number; salonId?: string } = {}, signal?: AbortSignal) =>
    unwrapPage<ReviewRecord>(await apiClient.get('/customer/reviews', { params, signal })),
  getCustomerReview: async (id: string, signal?: AbortSignal) =>
    unwrapData<ReviewRecord>(await apiClient.get(`/customer/reviews/${encodeURIComponent(id)}`, { signal })),
  createCustomerReview: async (data: {
    bookingId: string
    salonId?: string
    reviewType?: 'SALON' | 'SERVICE'
    bookingServiceId?: string
    serviceId?: string
    rating: number
    reviewText?: string
  }) =>
    unwrapData<ReviewRecord>(await apiClient.post('/customer/reviews', data)),
  updateCustomerReview: async (id: string, data: { rating?: number; reviewText?: string }) =>
    unwrapData<ReviewRecord>(await apiClient.put(`/customer/reviews/${encodeURIComponent(id)}`, data)),
  deleteCustomerReview: async (id: string) =>
    unwrapData<{ deleted: boolean }>(await apiClient.delete(`/customer/reviews/${encodeURIComponent(id)}`)),

  listAdminReviews: async (params: ReviewListParams, signal?: AbortSignal) =>
    unwrapPage<ReviewRecord>(await apiClient.get('/admin/reviews', { params, signal })),
  getAdminReview: async (id: string, signal?: AbortSignal) =>
    unwrapData<ReviewRecord>(await apiClient.get(`/admin/reviews/${encodeURIComponent(id)}`, { signal })),
  getAdminSummary: async (salonId?: string, signal?: AbortSignal) =>
    unwrapData<ReviewSummary>(await apiClient.get('/admin/reviews/summary', {
      params: salonId ? { salonId } : undefined,
      signal,
    })),
  listAdminSalons: async (params: { page: number; limit: number; search?: string }, signal?: AbortSignal) =>
    unwrapPage<ReviewSalonOption>(await apiClient.get('/admin/reviews/salons', { params, signal })),
  listAdminServices: async (params: { page: number; limit: number; search?: string; salonId?: string }, signal?: AbortSignal) =>
    unwrapPage<ReviewServiceOption>(await apiClient.get('/admin/reviews/services', { params, signal })),
  listAdminModerationRequests: async (
    params: { page: number; limit: number; status?: ModerationRequestStatus; salonId?: string },
    signal?: AbortSignal,
  ) => unwrapPage<ModerationRequestRecord>(await apiClient.get('/admin/reviews/moderation-requests', { params, signal })),
  moderateReview: async (
    id: string,
    action: 'approve' | 'hide' | 'reject' | 'restore',
    data: { reason?: string; notes?: string } = {},
  ) => unwrapData<ReviewRecord>(await apiClient.patch(`/admin/reviews/${encodeURIComponent(id)}/${action}`, data)),
  deleteAdminReview: async (id: string, reason?: string) =>
    unwrapData<ReviewRecord>(await apiClient.delete(`/admin/reviews/${encodeURIComponent(id)}`, {
      data: reason ? { reason } : {},
    })),
  exportAdminReviews: async (params: Omit<ReviewListParams, 'page' | 'limit'> & { format: 'csv' | 'pdf' }) =>
    apiClient.get('/admin/reviews/export', { params, responseType: 'blob' }),
  getPublicSalonReviews: async (
    salonId: string,
    params: { page: number; limit: number; rating?: number; serviceId?: string },
    signal?: AbortSignal,
  ) => {
    const response = await apiClient.get(`/public/salons/${encodeURIComponent(salonId)}/reviews`, { params, signal })
    const body = responseBody(response)
    return {
      ...unwrapPage<PublicReviewRecord>(response),
      summary: body.summary && typeof body.summary === 'object'
        ? body.summary as PublicReviewPage['summary']
        : {},
    }
  },
  decideModerationRequest: async (
    requestId: string,
    decision: 'approve' | 'reject',
    reason?: string,
  ) => unwrapData<ModerationRequestRecord>(await apiClient.patch(
    `/admin/reviews/moderation-requests/${encodeURIComponent(requestId)}/${decision}`,
    reason ? { reason } : {},
  )),

  createVendorModerationRequest: async (reviewId: string, data: { reason: string; description?: string }) =>
    unwrapData<ModerationRequestRecord>(await apiClient.post(
      `/vendor/reviews/${encodeURIComponent(reviewId)}/moderation-request`,
      data,
    )),
  listVendorModerationRequests: async (reviewId: string, signal?: AbortSignal) =>
    unwrapData<ModerationRequestRecord[]>(await apiClient.get(
      `/vendor/reviews/${encodeURIComponent(reviewId)}/moderation-requests`,
      { signal },
    )),
}
