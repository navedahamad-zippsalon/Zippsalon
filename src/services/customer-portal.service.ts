/* eslint-disable @typescript-eslint/no-explicit-any */
import apiClient from '@/lib/api-client';
import { permissionAction, type Menu } from '@/services/rbac.service';

export type OtpChannel = 'email' | 'whatsapp';

export interface CustomerAuthResult {
  token: string;
  refreshToken?: string;
  user: Record<string, unknown>;
  accountType?: string;
}

const unwrap = (response: unknown): any => {
  const value = response as { data?: { data?: unknown } | unknown };
  const data = value?.data;
  return (data && typeof data === 'object' && 'data' in data) ? (data as { data?: unknown }).data : data ?? response;
};

const authResult = (response: unknown): CustomerAuthResult => {
  const payload = unwrap(response);
  // Customer OTP endpoints authenticate the customer directly.  Backends in
  // use return either `user` or `customer`, so accept both response shapes.
  // Do not follow a successful verification with a registration or lookup
  // request before the session has been established.
  const user = payload?.customer ?? payload?.user ?? payload;
  const token = payload?.accessToken ?? payload?.token;
  if (payload?.success === false || !token || !user?.id) {
    throw new Error(payload?.message || 'The customer authentication response was incomplete.');
  }
  return {
    token,
    refreshToken: payload.refreshToken ?? payload.refresh_token,
    user,
    accountType: payload.accountType || user.accountType || 'CUSTOMER',
  };
};

const otpPath = (channel: OtpChannel, action: 'request' | 'verify') =>
  `/auth/${channel}/${action}-otp`;

export const customerPortalService = {
  requestEmailOtp: async (identifier: string) => unwrap(await apiClient.post(otpPath('email', 'request'), { email: identifier })),
  verifyEmailOtp: async (identifier: string, otp: string) => authResult(await apiClient.post(otpPath('email', 'verify'), { email: identifier, otp })),
  requestWhatsAppOtp: async (phone: string) => unwrap(await apiClient.post(otpPath('whatsapp', 'request'), { phone })),
  verifyWhatsAppOtp: async (phone: string, otp: string) => authResult(await apiClient.post(otpPath('whatsapp', 'verify'), { phone, otp })),
  getCustomerMe: async () => unwrap(await apiClient.get('/customer/me')),
  updateCustomerProfile: async (data: Record<string, unknown>) => unwrap(await apiClient.patch('/customer/me', data)),
  // The home payload is intentionally kept backend-shaped: it is the source
  // of truth for adverts, offers, recommendations, nearby salons and feed
  // previews, and may evolve without requiring client-side mock data.
  getCustomerHome: async (params: Record<string, unknown> = {}) => unwrap(await apiClient.get('/customer/home', { params })),
  getCustomerAIStyleStatus: async () => unwrap(await apiClient.get('/customer/ai-style/status')),
  getCustomerPermissions: async (): Promise<string[]> => {
    const payload = unwrap(await apiClient.get('/customer/me/permissions'));
    const permissions: unknown[] = Array.isArray(payload) ? payload : payload?.permissions || [];
    return [...new Set(permissions.map(permissionAction).filter((value): value is string => Boolean(value)))];
  },
  getCustomerMenu: async (): Promise<Menu[]> => {
    const payload = unwrap(await apiClient.get('/customer/me/menu'));
    return (Array.isArray(payload) ? payload : payload?.menu || payload?.menus || []) as Menu[];
  },
  getCustomerSalons: async () => unwrap(await apiClient.get('/customer/salons')),
  getCustomerBranches: async (salonId?: string) => unwrap(await apiClient.get('/customer/branches', { params: salonId ? { salonId } : undefined })),
  getCustomerServices: async (params: Record<string, unknown> = {}) => unwrap(await apiClient.get('/customer/services', { params })),
  getCustomerService: async (id: string) => unwrap(await apiClient.get(`/customer/services/${id}`)),
  getCustomerProducts: async (params: Record<string, unknown> = {}) => unwrap(await apiClient.get('/customer/products', { params })),
  getCustomerProduct: async (id: string) => unwrap(await apiClient.get(`/customer/products/${id}`)),
  getCustomerBookings: async (params: Record<string, unknown> = {}) => unwrap(await apiClient.get('/customer/bookings', { params })),
  getCustomerBooking: async (id: string) => unwrap(await apiClient.get(`/customer/bookings/${id}`)),
  createCustomerBooking: async (data: Record<string, unknown>) => unwrap(await apiClient.post('/customer/bookings', data)),
  cancelCustomerBooking: async (id: string) => unwrap(await apiClient.patch(`/customer/bookings/${id}/cancel`)),
};
