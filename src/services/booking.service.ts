import apiClient from '@/lib/api-client';
import { exportAdminData } from '@/services/export.service';
import { compactFilters, type BookingAdminFilters, type AdminListFilters } from '@/types/admin-filters';

export type BookingLookupType = 'vendors' | 'salons' | 'branches';

export interface BookingLookup {
  id: string;
  name: string;
  email?: string;
  label?: string;
}

export interface BookingLookupResult {
  data: BookingLookup[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export const bookingService = {
  getBookingLookups: async (
    type: BookingLookupType,
    params: { search?: string; vendorId?: string; salonId?: string; page?: number; limit?: number },
    signal?: AbortSignal,
  ): Promise<BookingLookupResult> => {
    const res = await apiClient.get(`/bookings/lookups/${type}`, {
      params: compactFilters(params),
      signal,
    });
    return res.data;
  },

  getBookings: async (params: Record<string, any> = {}) => {
    const query = compactFilters({
      page: params.page ?? 1,
      limit: params.limit ?? 10,
      search: params.search,
      status: params.status,
      salonId: params.salonId,
      branchId: params.branchId,
      startDate: params.startDate ?? params.dateFrom,
      endDate: params.endDate ?? params.dateTo,
      cityId: params.cityId,
      countryId: params.countryId,
      ...params,
    });

    const res = await apiClient.get('/bookings', {
      params: query,
      signal: params.signal,
    });

    return res.data?.data ?? res.data;
  },

  getAllBookings: async (salonId?: string, params: Record<string, any> = {}) => {
    const queryParams = compactFilters({
      ...params,
      ...(salonId && salonId !== 'all' && salonId !== '__all__' ? { salonId } : {}),
      page: params.page ?? 1,
      limit: params.limit ?? 10,
      startDate: params.startDate ?? params.dateFrom,
      endDate: params.endDate ?? params.dateTo,
    });

    const res = await apiClient.get('/bookings', {
      params: queryParams,
      signal: params.signal,
    });

    return res.data?.data ?? res.data;
  },

  getBookingById: async (id: string) => {
    const res = await apiClient.get(`/bookings/${id}`);
    return res.data.data;
  },

  createBooking: async (salonId: string, data: any) => {
    const res = await apiClient.post(`/bookings/salon/${salonId}`, data);
    return res.data.data;
  },

  updateBooking: async (id: string, data: any) => {
    const res = await apiClient.patch(`/bookings/${id}`, data);
    return res.data.data;
  },

  updateBookingStatus: async (id: string, status: string) => {
    const res = await apiClient.patch(`/bookings/${encodeURIComponent(id)}/status`, { status });
    return res.data.data;
  },

  completeBooking: async (id: string) => {
    const res = await apiClient.patch(`/bookings/${encodeURIComponent(id)}/status`, { status: 'DONE' });
    return res.data.data;
  },

  addPayment: async (bookingId: string, data: any) => {
    const res = await apiClient.post(`/bookings/${bookingId}/payments`, data);
    return res.data.data;
  },

  cancelBooking: async (id: string) => {
    const res = await apiClient.patch(`/bookings/${id}/cancel`);
    return res.data.data;
  },

  exportBookings: (salonId: string | undefined, filters: BookingAdminFilters | AdminListFilters) =>
    exportAdminData({
      module: 'bookings',
      filters: {
        ...filters,
        ...(salonId && salonId !== 'all' ? { salonId } : {}),
      },
      fallbackFilename: 'bookings_filtered.csv',
    }),
};
