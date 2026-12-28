import apiClient from '@/lib/api-client';
import { exportAdminData } from '@/services/export.service';
import { compactFilters, type AdminListFilters, type BranchAdminFilters, type SalonAdminFilters } from '@/types/admin-filters';

export type BranchWorkingDay = 'MONDAY' | 'TUESDAY' | 'WEDNESDAY' | 'THURSDAY' | 'FRIDAY' | 'SATURDAY' | 'SUNDAY';

export type BranchWorkingHour = {
  dayOfWeek: BranchWorkingDay;
  isOpen: boolean;
  openTime: string | null;
  closeTime: string | null;
};

export const adminService = {
  getAllUsers: async () => {
    const res = await apiClient.get('/admin/users');
    return res.data.data;
  },

  searchUsers: async (params: { search?: string; page?: number; limit?: number; role?: string }, signal?: AbortSignal) => {
    const res = await apiClient.get('/admin/users', {
      params: compactFilters(params),
      signal,
    });
    return res.data;
  },

  searchVendors: async (params: { search?: string; page?: number; limit?: number }, signal?: AbortSignal) => {
    const res = await apiClient.get('/vendors', {
      params: compactFilters(params),
      signal,
    });
    return res.data;
  },

  getAllSalons: async (params: AdminListFilters & { parentId?: string; filter?: string } = {}, signal?: AbortSignal) => {
    const res = await apiClient.get('/admin/salons', {
      params: compactFilters({ 
        page: params.page || 1, 
        limit: params.limit || 10, 
        search: params.search || '', 
        sortBy: params.sortBy || 'createdAt', 
        sortOrder: params.sortOrder || 'desc',
        parentId: params.parentId,
        filter: params.filter,
        country: params.country,
        state: params.state,
        city: params.city,
        status: params.status,
        salonId: params.salonId,
        branchId: params.branchId,
        vendorId: params.vendorId,
        plan: params.plan
      }),
      signal,
    });
    return res.data.data;
  },

  createBranch: async (headOfficeId: string, data: any) => {
    const res = await apiClient.post(`/salons/${headOfficeId}/branches`, data);
    return res.data.data;
  },

  getBranches: async (params: { salonId?: string; vendorId?: string; page?: number; limit?: number } = {}, signal?: AbortSignal) => {
    const res = await apiClient.get('/branches', { params: compactFilters(params), signal });
    return res.data;
  },

  getSalonById: async (id: string) => {
    const res = await apiClient.get(`/admin/salons/${id}`);
    return res.data.data;
  },

  getBranchWorkingHours: async (id: string, signal?: AbortSignal): Promise<BranchWorkingHour[]> => {
    const res = await apiClient.get(`/branches/${id}/working-hours`, { signal });
    return res.data.data;
  },

  updateBranchWorkingHours: async (id: string, workingHours: BranchWorkingHour[]): Promise<BranchWorkingHour[]> => {
    const res = await apiClient.put(`/branches/${id}/working-hours`, { workingHours });
    return res.data.data;
  },

  createSalon: async (data: any) => {
    const res = await apiClient.post('/admin/salons', data);
    return res.data.data;
  },

  updateSalon: async (id: string, data: any) => {
    const res = await apiClient.put(`/admin/salons/${id}`, data);
    return res.data.data;
  },

  deleteSalon: async (id: string) => {
    const res = await apiClient.delete(`/admin/salons/${id}`);
    return res.data;
  },

  exportSalons: (filters: SalonAdminFilters | AdminListFilters) =>
    exportAdminData({ module: 'salons', filters, fallbackFilename: 'salons_filtered.csv' }),

  exportBranches: (filters: BranchAdminFilters | AdminListFilters) =>
    exportAdminData({ module: 'branches', filters, fallbackFilename: 'branches_filtered.csv' }),
};
