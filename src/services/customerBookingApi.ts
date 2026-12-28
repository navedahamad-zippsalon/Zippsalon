import apiClient from '@/lib/api-client'
import { customerApi, type CustomerParams } from './customerApi';
import { customerCouponApi } from './customerCouponApi';

export interface CustomerAvailabilitySlot {
  start: string
  end?: string
  available: boolean
}

export interface CustomerAvailabilityResponse {
  slots: CustomerAvailabilitySlot[]
  durationMinutes?: number
  timezone?: string
  message?: string
  reason?: string
  code?: string
}

const availabilityResponse = (value: unknown): CustomerAvailabilityResponse => {
  const root = value && typeof value === 'object' ? value as Record<string, unknown> : null
  const nested = root?.data && typeof root.data === 'object' ? root.data as Record<string, unknown> : null
  const response = root && Array.isArray(root.slots) ? root : nested
  const failure = [root, nested].find((item) => item?.success === false)
  if (failure) {
    const message = [failure.message, failure.error, nested?.message, root?.message]
      .find((item): item is string => typeof item === 'string' && Boolean(item.trim()))
    throw new Error(message || 'Unable to load appointment availability.')
  }
  if (!response || !Array.isArray(response.slots)) {
    const message = [nested?.message, root?.message]
      .find((item): item is string => typeof item === 'string' && Boolean(item.trim()))
    throw new Error(message || 'The availability service returned an invalid slot list.')
  }
  const slots = response.slots.map((slot): CustomerAvailabilitySlot => {
    const row = slot && typeof slot === 'object' ? slot as Record<string, unknown> : null
    const start = typeof row?.start === 'string' ? row.start : undefined
    const available = typeof row?.available === 'boolean' ? row.available : undefined
    if (!start || available === undefined) {
      throw new Error('The availability service returned an invalid slot list.')
    }
    return {
      start,
      end: typeof row?.end === 'string' ? row.end : undefined,
      available,
    }
  })
  return {
    slots,
    durationMinutes: typeof response.durationMinutes === 'number' ? response.durationMinutes : undefined,
    timezone: typeof response.timezone === 'string'
      ? response.timezone
      : typeof root?.timezone === 'string' ? root.timezone : undefined,
    message: typeof response.message === 'string' ? response.message : typeof root?.message === 'string' ? root.message : undefined,
    reason: typeof response.reason === 'string' ? response.reason : typeof root?.reason === 'string' ? root.reason : undefined,
    code: typeof response.code === 'string' ? response.code : typeof root?.code === 'string' ? root.code : undefined,
  }
}

export const customerBookingApi = {
  list: (params: CustomerParams = {}) => customerApi.get('/customer/bookings', params),
  get: (bookingId: string) => customerApi.get(`/customer/bookings/${bookingId}`),
  create: (data: CustomerParams) => customerApi.post('/customer/bookings', data),
  cancel: (bookingId: string) => customerApi.patch(`/customer/bookings/${bookingId}/cancel`),
  availability: async (salonId: string, params: CustomerParams, signal?: AbortSignal) => {
    const response = await apiClient.get('/customer/availability', {
      params: { ...params, salonId },
      signal,
    })
    return availabilityResponse(response.data)
  },
  applyCoupon: (bookingId: string, couponCode: string) => customerCouponApi.apply(bookingId, couponCode),
  removeCoupon: (bookingId: string) => customerCouponApi.remove(bookingId),
};
