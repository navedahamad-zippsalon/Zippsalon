import apiClient from '@/lib/api-client'

export interface DirectBookingLink {
  id: string
  salonId: string
  branchId: string | null
  slug: string
  isActive: boolean
  whatsappMessage: string | null
  branch?: { id: string; name: string } | null
  createdAt?: string
  updatedAt?: string
}

export interface PublicDirectBookingDetails {
  salon: {
    id: string
    name: string
    description?: string
    logo?: string | null
    images?: string[]
    address?: { line1?: string; line2?: string; city?: string; state?: string; country?: string; postalCode?: string } | null
    contact?: { phone?: string; email?: string } | null
    timings?: Record<string, { isOpen?: boolean; open?: string; close?: string }>
  }
  branches: Array<{ id: string; name: string; address?: unknown; timings?: unknown }>
  availablePaymentOptions: Array<'pay_later' | 'pay_online'>
  bookingLink: { slug: string; isActive: boolean; branchId: string | null }
}

export interface PublicDirectService {
  id: string
  name: string
  description?: string
  price: number
  duration: number
  image?: string | null
}

export interface PublicDirectStaff {
  id: string
  name: string
  designation?: string | null
  appointmentAvailable: boolean
  profileImage?: string | null
}

export interface DirectAvailabilitySlot {
  start: string
  end?: string
  available: boolean
}

export interface DirectBookingCreateResponse {
  booking: {
    id: string
    bookingNumber?: string
    bookingDate: string
    finalAmount: number
    status: string
    paymentStatus?: string
    customerId?: string
    customer?: {
      id?: string
      firstName?: string
      lastName?: string
      name?: string
      mobile?: string
    }
  }
  payment: { method: 'pay_later' | 'pay_online'; status: string }
  checkout: null | {
    keyId: string
    orderId: string
    amount: number
    currency: string
  }
}

export interface CustomerBillingPreview {
  gst: {
    enabled: boolean
    gstPercentage: number
    gstType: string | null
    taxableAmount: number
    cgstPercentage?: number
    cgstAmount?: number
    sgstPercentage?: number
    sgstAmount?: number
    igstPercentage?: number
    igstAmount?: number
    totalGstAmount: number
  }
  billing: {
    subtotal: number
    discount?: number
    couponDiscount?: number
    taxableAmount?: number
    gstAmount: number
    grandTotal: number
    finalPayableAmount: number
    currency?: string
  }
  items?: unknown[]
}

const unwrap = <T,>(payload: unknown): T => {
  const root = payload as { data?: T } | T
  if (root && typeof root === 'object' && 'data' in root) return (root as { data: T }).data
  return root as T
}

const payloadErrorMessage = (value: unknown): string | undefined => {
  if (typeof value === 'string' && value.trim()) return value.trim()
  if (Array.isArray(value)) {
    const messages = value.map(payloadErrorMessage).filter((message): message is string => Boolean(message))
    return messages.length ? messages.join(' ') : undefined
  }
  if (!value || typeof value !== 'object') return undefined
  const record = value as { message?: unknown; error?: unknown; errors?: unknown; detail?: unknown }
  return payloadErrorMessage(record.message)
    || payloadErrorMessage(record.error)
    || payloadErrorMessage(record.errors)
    || payloadErrorMessage(record.detail)
}

const normalizeAvailability = (payload: unknown) => {
  const records: Record<string, unknown>[] = []
  let value = payload
  for (let depth = 0; depth < 4 && value && typeof value === 'object' && !Array.isArray(value); depth += 1) {
    const record = value as Record<string, unknown>
    records.push(record)
    if (record.success === false) {
      throw new Error(payloadErrorMessage(record) || 'The availability service rejected the request.')
    }
    if (Array.isArray(record.slots) || Array.isArray(record.availableSlots)) break
    value = record.data
  }

  const result = records.find((record) => Array.isArray(record.slots) || Array.isArray(record.availableSlots))
  const rows = result?.slots ?? result?.availableSlots
  if (!Array.isArray(rows)) {
    throw new Error('The availability service returned an unexpected response. Please try again.')
  }

  const slots = rows.map((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new Error('The availability service returned an invalid slot.')
    }
    const row = item as Record<string, unknown>
    const start = row.start ?? row.startTime
    const end = row.end ?? row.endTime
    const status = typeof row.status === 'string' ? row.status.toUpperCase() : ''
    const available = row.available ?? row.isAvailable ?? (status ? status === 'AVAILABLE' : undefined)
    if (typeof start !== 'string' || (end !== undefined && typeof end !== 'string') || typeof available !== 'boolean') {
      throw new Error('The availability service returned an incomplete slot.')
    }
    return { start, ...(typeof end === 'string' ? { end } : {}), available }
  })

  const message = result?.message ?? result?.reason
  return {
    branchId: typeof result?.branchId === 'string' ? result.branchId : null,
    date: typeof result?.date === 'string' ? result.date : '',
    durationMinutes: Number(result?.durationMinutes) || 0,
    slots,
    message: typeof message === 'string' ? message : undefined,
    reason: typeof result?.reason === 'string' ? result.reason : undefined,
    code: typeof result?.code === 'string' ? result.code : undefined,
  }
}

export const directBookingService = {
  getCustomerBillingPreview: async (payload: { salonId: string; branchId?: string; couponCode?: string; items: Array<{ serviceId: string; quantity?: number }> }) => {
    const response = await apiClient.post('/customer/bookings/billing-preview', payload)
    return unwrap<CustomerBillingPreview>(response.data)
  },
  getAdminStats: async () => {
    const response = await apiClient.get('/direct-booking-links/admin/stats')
    return unwrap<Record<string, number>>(response.data)
  },
  getOwnerLink: async (salonId: string) => {
    const response = await apiClient.get(`/direct-booking-links/${salonId}`)
    return unwrap<{ links: DirectBookingLink[]; link: DirectBookingLink | null; publicUrls: Array<{ id: string; branchId: string | null; publicUrl: string }> }>(response.data)
  },
  upsertOwnerLink: async (salonId: string, payload: { branchId?: string | null; isActive?: boolean; whatsappMessage?: string | null }) => {
    const response = await apiClient.put(`/direct-booking-links/${salonId}`, payload)
    return unwrap<{ link: DirectBookingLink; publicUrl: string }>(response.data)
  },
  regenerateOwnerLink: async (linkId: string) => {
    const response = await apiClient.post(`/direct-booking-links/${linkId}/regenerate`)
    return unwrap<{ link: DirectBookingLink; publicUrl: string }>(response.data)
  },
  setOwnerLinkStatus: async (linkId: string, isActive: boolean) => {
    const response = await apiClient.patch(`/direct-booking-links/${linkId}/status`, { isActive })
    return unwrap<DirectBookingLink>(response.data)
  },
  getWhatsAppShare: async (linkId: string) => {
    const response = await apiClient.get(`/direct-booking-links/${linkId}/whatsapp`)
    return unwrap<{ url: string; message: string; desktopUrl: string; mobileUrl: string }>(response.data)
  },
  getPublicDetails: async (slug: string) => {
    const response = await apiClient.get(`/public/booking/${encodeURIComponent(slug)}`)
    return unwrap<PublicDirectBookingDetails>(response.data)
  },
  getPublicServices: async (slug: string, branchId?: string) => {
    const response = await apiClient.get(`/public/booking/${encodeURIComponent(slug)}/services`, {
      params: branchId ? { branchId } : undefined,
    })
    return unwrap<{ branchId: string | null; services: PublicDirectService[] }>(response.data)
  },
  getPublicStaff: async (slug: string, branchId: string | undefined, serviceIds: string[]) => {
    const response = await apiClient.get(`/public/booking/${encodeURIComponent(slug)}/staff`, {
      params: { branchId, serviceIds: serviceIds.join(',') },
    })
    return unwrap<{ branchId: string | null; staff: PublicDirectStaff[] }>(response.data)
  },
  getAvailability: async (slug: string, payload: { branchId?: string; serviceIds: string[]; staffId?: string; date: string }, signal?: AbortSignal) => {
    const response = await apiClient.get(`/public/booking/${encodeURIComponent(slug)}/availability`, {
      params: {
        branchId: payload.branchId,
        serviceIds: payload.serviceIds.join(','),
        staffId: payload.staffId,
        date: payload.date,
      },
      signal,
    })
    return normalizeAvailability(response.data)
  },
  checkCustomer: async (salonId: string, mobile: string) => {
    const response = await apiClient.post('/public/booking/check-customer', { salonId, mobile })
    return unwrap<{
      salonId: string
      exists: boolean
      canContinueWithoutDetails: boolean
      customer?: { firstName?: string; lastName?: string; name?: string }
    }>(response.data)
  },
  createBooking: async (payload: {
    slug: string
    branchId?: string | null
    customer: { mobile: string; firstName?: string; lastName?: string; email?: string; gender?: string; age?: number; address?: string }
    services: Array<{ serviceId: string }>
    staffId?: string
    bookingDate: string
    startTime: string
    paymentMethod: 'pay_later' | 'pay_online'
    couponCode?: string
    idempotencyKey?: string
    source?: 'DIRECT_LINK' | 'WHATSAPP'
  }) => {
    const response = await apiClient.post('/public/booking/create', payload)
    const raw = response.data
    const outer = raw && typeof raw === 'object' ? raw as Record<string, unknown> : null
    const inner = outer?.data && typeof outer.data === 'object' ? outer.data as Record<string, unknown> : null
    const failure = [outer, inner].find((item) => item?.success === false)
    if (failure) {
      throw new Error(payloadErrorMessage(failure) || 'The booking service rejected the request.')
    }
    const result = unwrap<DirectBookingCreateResponse>(response.data)
    if (!result?.booking?.id || !result.payment?.method || !result.payment.status) {
      throw new Error('The booking service returned an incomplete confirmation.')
    }
    return result
  },
  verifyPayment: async (payload: { bookingId: string; razorpayOrderId: string; razorpayPaymentId: string; razorpaySignature: string }) => {
    const response = await apiClient.post('/public/booking/verify-payment', payload)
    return unwrap<unknown>(response.data)
  },
}
