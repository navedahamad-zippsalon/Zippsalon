import apiClient from '@/lib/api-client';
import { customerApi, type CustomerParams, unwrapCustomerResponse } from './customerApi';

export interface CustomerCoupon {
  id: string;
  code: string;
  title: string;
  description?: string | null;
  imageUrl?: string | null;
  discountType: 'PERCENTAGE' | 'FIXED';
  discountValue: number;
  maximumDiscount?: number | null;
  minimumOrderAmount: number;
  endAt: string;
  eligible: boolean;
  ineligibilityReason?: string | null;
  applicableServices?: Array<{ id: string; name: string }>;
  applicableCategories?: Array<{ id: string; name: string }>;
  used?: boolean;
}

export interface CustomerCouponPage {
  items: CustomerCoupon[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}

export interface CustomerCouponValidation {
  coupon: {
    id: string;
    code: string;
    title: string;
    discountType: 'PERCENTAGE' | 'FIXED';
    discountValue: number;
  };
  originalAmount: number;
  discountAmount: number;
  total: number;
  finalAmount: number;
}

export interface CustomerCouponContext extends CustomerParams {
  salonId: string;
  branchId?: string;
  serviceIds?: string[];
  amount: number;
  bookingType?: string;
  paymentMethod?: string;
}

const normalizeCouponPage = (payload: unknown): CustomerCouponPage => {
  const root = payload && typeof payload === 'object' ? payload as Record<string, unknown> : {};
  const data = root.data && typeof root.data === 'object' ? root.data as Record<string, unknown> : {};
  const rows = Array.isArray(root.data)
    ? root.data
    : Array.isArray(data.items)
      ? data.items
      : Array.isArray(data.coupons)
        ? data.coupons
        : [];
  const rawPagination = root.pagination && typeof root.pagination === 'object'
    ? root.pagination as Record<string, unknown>
    : data.pagination && typeof data.pagination === 'object'
      ? data.pagination as Record<string, unknown>
      : {};
  return {
    items: rows as CustomerCoupon[],
    pagination: {
      page: Number(rawPagination.page) || 1,
      limit: Number(rawPagination.limit) || 20,
      total: Number(rawPagination.total) || rows.length,
      totalPages: Number(rawPagination.totalPages) || (rows.length ? 1 : 0),
    },
  };
};

export const customerCouponApi = {
  list: async (params: CustomerParams = {}, signal?: AbortSignal): Promise<CustomerCouponPage> => {
    const response = await apiClient.get('/customer/coupons', {
      params,
      ...(signal ? { signal } : {}),
    });
    return normalizeCouponPage(response.data);
  },
  validate: (code: string, params: CustomerCouponContext) =>
    customerApi.post<CustomerCouponValidation>('/customer/coupons/validate', { code, ...params }),
  apply: (bookingId: string, code: string) =>
    customerApi.post('/customer/coupons/apply', { bookingId, code }),
  remove: async (bookingId: string) => {
    const response = await apiClient.delete('/customer/coupons/remove', { data: { bookingId } });
    return unwrapCustomerResponse(response);
  },
};
