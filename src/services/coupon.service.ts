import apiClient from '@/lib/api-client'
import type { DashboardRecord } from '@/services/dashboard.service'

export type CouponFilters = {
  search?: string
  status?: string
  discountType?: string
  visibility?: 'PUBLIC' | 'BILLING_ONLY'
  customerEligibility?: 'ALL' | 'NEW_CUSTOMERS' | 'EXISTING_CUSTOMERS' | 'SELECTED_CUSTOMERS'
  vendorId?: string
  salonId?: string
  branchId?: string
  startDate?: string
  expiryDate?: string
  expired?: boolean
}

export type Coupon = DashboardRecord & {
  id: string
  code: string
  title: string
  description?: string
  discountType: 'PERCENTAGE' | 'FIXED'
  discountValue: number
  minimumOrderAmount: number
  maximumDiscount?: number | null
  usageLimit?: number | null
  usagePerCustomer?: number | null
  usageCount?: number
  totalDiscountGiven?: number
  status?: 'ACTIVE' | 'SCHEDULED' | 'EXPIRED' | 'INACTIVE' | 'DELETED' | 'ARCHIVED'
  canEditCode?: boolean
  canDelete?: 'HARD' | 'SOFT'
  startAt: string
  endAt: string
  isActive: boolean
  visibility?: 'PUBLIC' | 'BILLING_ONLY'
  customerEligibility?: 'ALL' | 'NEW_CUSTOMERS' | 'EXISTING_CUSTOMERS' | 'SELECTED_CUSTOMERS'
  assignments?: {
    vendors?: DashboardRecord[]
    salons?: DashboardRecord[]
    branches?: DashboardRecord[]
    services?: DashboardRecord[]
    customers?: DashboardRecord[]
  }
}

const unwrap = <T>(response: { data: unknown }): T => {
  const body = response.data as { data?: unknown }
  return (body && typeof body === 'object' && 'data' in body ? body.data : response.data) as T
}

const compact = (params: Record<string, unknown>) => Object.fromEntries(Object.entries(params).filter(([, value]) => value !== undefined && value !== null && value !== ''))

const request = async <T>(method: 'get' | 'post' | 'put' | 'patch' | 'delete', path: string, payload?: Record<string, unknown>) => {
  const response = method === 'get' || method === 'delete'
    ? await apiClient[method](path, method === 'get' ? { params: compact(payload || {}) } : undefined)
    : await apiClient[method](path, payload)
  return unwrap<T>(response)
}

export const couponService = {
  getOwnerCoupons: (filters: CouponFilters = {}) => request<Coupon[] | { items?: Coupon[]; coupons?: Coupon[] }>('get', '/coupons', filters),
  createOwnerCoupon: (data: Record<string, unknown>) => request<Coupon>('post', '/coupons', data),
  getOwnerCoupon: (id: string) => request<Coupon>('get', `/coupons/${id}`),
  updateOwnerCoupon: (id: string, data: Record<string, unknown>) => request<Coupon>('put', `/coupons/${id}`, data),
  updateOwnerCouponStatus: (id: string, isActive: boolean) => request<Coupon>('patch', `/coupons/${id}/status`, { isActive }),
  deleteOwnerCoupon: (id: string) => request<{ canDelete?: 'HARD' | 'SOFT'; archived?: boolean }>('delete', `/coupons/${id}`),
  getOwnerCouponUsage: (id: string, filters: Record<string, unknown> = {}) => request<Record<string, unknown>>('get', `/coupons/${id}/usage`, filters),
  getAdminCoupons: (filters: CouponFilters = {}) => request<Coupon[]>('get', '/admin/coupons', filters),
  createAdminCoupon: (data: Record<string, unknown>) => request<Coupon>('post', '/admin/coupons', data),
  updateAdminCoupon: (id: string, data: Record<string, unknown>) => request<Coupon>('put', `/admin/coupons/${id}`, data),
  deleteAdminCoupon: (id: string) => request<{ archived: boolean }>('delete', `/admin/coupons/${id}`),
  updateAdminCouponStatus: (id: string, isActive: boolean) => request<Coupon>('patch', `/admin/coupons/${id}/status`, { isActive }),
  getVendorCoupons: (filters: CouponFilters = {}) => request<Coupon[]>('get', '/vendor/me/coupons', filters),
  createVendorCoupon: (data: Record<string, unknown>) => request<Coupon>('post', '/vendor/me/coupons', data),
  updateVendorCoupon: (id: string, data: Record<string, unknown>) => request<Coupon>('put', `/vendor/me/coupons/${id}`, data),
  deleteVendorCoupon: (id: string) => request<{ archived: boolean }>('delete', `/vendor/me/coupons/${id}`),
  updateVendorCouponStatus: (id: string, isActive: boolean) => request<Coupon>('patch', `/vendor/me/coupons/${id}/status`, { isActive }),
}
