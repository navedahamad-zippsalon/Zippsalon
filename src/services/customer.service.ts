import apiClient from '@/lib/api-client';
import { exportAdminData } from '@/services/export.service';
import { compactFilters, type CustomerAdminFilters, type AdminListFilters } from '@/types/admin-filters';
import { useAuthStore } from '@/store/useAuthStore';

export interface CustomerMobileLookup {
  success: boolean;
  exists: boolean;
  data: {
    id: string;
    firstName?: string | null;
    lastName?: string | null;
    email?: string | null;
    mobile?: string | null;
    phone?: string | null;
    countryCode?: string | null;
    gender?: string | null;
    address?: string | null;
  } | null;
  message?: string;
}

export const customerService = {
  getAllCustomers: async (salonId?: string, params: Record<string, unknown> = {}, signal?: AbortSignal) => {
    const roleList = useAuthStore.getState().user?.roles || [];
    const isVendor = roleList.includes('VENDOR');
    const normalizedSalonId = salonId && salonId !== 'all' && salonId !== '__all__' ? salonId : undefined;

    const url = normalizedSalonId ? `/customers/salon/${normalizedSalonId}` : isVendor ? '/customers/salon/all' : '/admin/customers';

    try {
      const res = await apiClient.get(url, { params: compactFilters(params), signal });
      return res.data.data;
    } catch (error) {
      if (normalizedSalonId) {
        throw error;
      }

      const fallbackRes = await apiClient.get(isVendor ? '/customers/salon/all' : '/customers/salon/all', { params: compactFilters(params), signal });
      return fallbackRes.data.data;
    }
  },

  searchCustomers: async (query: string, signal?: AbortSignal) => {
    const res = await apiClient.get('/customers/search', { params: { query }, signal });
    return res.data.data;
  },

  lookupCustomerByMobile: async (salonId: string, mobile: string, countryCode = '+91', signal?: AbortSignal): Promise<CustomerMobileLookup> => {
    const res = await apiClient.post('/customers/lookup', { salonId, mobile, countryCode }, { signal });
    return res.data;
  },

  createCustomer: async (salonId: string, data: Record<string, unknown>) => {
    const res = await apiClient.post(`/customers/salon/${salonId}`, data);
    return res.data.data;
  },

  getCustomerById: async (id: string, salonId: string) => {
    const res = await apiClient.get(`/customers/${id}/salon/${salonId}`);
    return res.data.data;
  },

  getCustomerFullDetails: async (id: string, salonId: string) => {
    const res = await apiClient.get(`/customers/${id}/salon/${salonId}/details`);
    return res.data.data;
  },

  exportCustomers: (salonId: string | undefined, filters: CustomerAdminFilters | AdminListFilters) =>
    exportAdminData({
      module: 'customers',
      filters: {
        ...filters,
        ...(salonId && salonId !== 'all' ? { salonId } : {}),
      },
      fallbackFilename: 'customers_filtered.csv',
    }),
};
