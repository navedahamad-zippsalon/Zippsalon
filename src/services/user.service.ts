import apiClient from '@/lib/api-client';

export interface ManagedUser {
  id: string;
  firstName: string;
  lastName?: string;
  email: string;
  phone?: string;
  countryCode?: string;
  roles?: Array<string | { name?: string }>;
  role?: string | { id?: string; name?: string };
  salon?: { id?: string; name?: string };
  salonId?: string;
  branches?: Array<{ id: string; name: string }>;
  branchIds?: string[];
  directPermissions?: string[];
  inheritedPermissions?: string[];
  effectivePermissions?: string[];
  permissions?: string[];
  status?: string;
  isActive?: boolean;
  createdAt?: string;
  [key: string]: unknown;
}

export interface VendorAiImageAccess {
  vendorId: string
  feature: 'AI_IMAGE_GENERATION'
  enabled: boolean
}

export interface ManagedUserPermissions {
  effective: string[]
  direct: Array<{ action: string; isAllowed: boolean }>
}

const unwrapUsers = (value: unknown): ManagedUser[] => {
  if (Array.isArray(value)) return value as ManagedUser[];
  if (!value || typeof value !== 'object') return [];
  const record = value as Record<string, unknown>;
  for (const key of ['users', 'items', 'data', 'results']) {
    const nested = record[key];
    if (Array.isArray(nested)) return nested as ManagedUser[];
    if (nested && typeof nested === 'object') {
      const result = unwrapUsers(nested);
      if (result.length) return result;
    }
  }
  return [];
};

export const userService = {
  getProfileCompletion: async () => {
    const res = await apiClient.get('/users/profile/completion');
    return res.data.data;
  },
  updateProfile: async (data: unknown) => {
    const res = await apiClient.patch('/users/profile', data);
    return res.data;
  },
  getAllMySalons: async () => {
    const res = await apiClient.get('/users/my-salons');
    const payload = res.data?.data;
    // Some vendor responses wrap the collection one level further. Always
    // return an array so location, service, and combo selectors stay usable.
    if (Array.isArray(payload)) return payload;
    if (Array.isArray(payload?.salons)) return payload.salons;
    if (Array.isArray(payload?.items)) return payload.items;
    return [];
  },
  getMySalon: async () => {
    const res = await apiClient.get('/users/my-salon');
    return res.data.data;
  },
  updateMySalon: async (data: unknown) => {
    const res = await apiClient.patch('/users/my-salon', data);
    return res.data;
  },
};

export const userApi = {
  getUsers: async (params: { search?: string; page?: number; limit?: number } = {}) => {
    const response = await apiClient.get('/admin/users', { params });
    return unwrapUsers(response.data);
  },
  getUser: async (id: string): Promise<ManagedUser> => {
    const response = await apiClient.get(`/admin/users/${id}`);
    return (response.data?.data ?? response.data) as ManagedUser;
  },
  createUser: async (payload: Record<string, unknown>) => {
    const response = await apiClient.post('/admin/users', payload);
    return response.data?.data ?? response.data;
  },
  updateUser: async (id: string, payload: Record<string, unknown>) => {
    const response = await apiClient.patch(`/admin/users/${id}`, payload);
    return response.data?.data ?? response.data;
  },
  updateUserStatus: async (id: string, status: string) => {
    const response = await apiClient.patch(`/admin/users/${id}/status`, { status });
    return response.data?.data ?? response.data;
  },
  getVendorAiImageAccess: async (id: string): Promise<VendorAiImageAccess> => {
    const response = await apiClient.get(`/admin/users/${id}/ai-image-access`);
    return (response.data?.data ?? response.data) as VendorAiImageAccess;
  },
  setVendorAiImageAccess: async (id: string, enabled: boolean): Promise<VendorAiImageAccess> => {
    const response = await apiClient.put(`/admin/users/${id}/ai-image-access`, { enabled });
    return (response.data?.data ?? response.data) as VendorAiImageAccess;
  },
  assignUserRole: async (id: string, roleId: string) => {
    const response = await apiClient.put(`/admin/users/${id}/role`, { roleId });
    return response.data?.data ?? response.data;
  },
  assignUserPermissions: async (id: string, permissionIds: string[]) => {
    const response = await apiClient.put(`/admin/users/${id}/permissions`, { permissionIds });
    return response.data?.data ?? response.data;
  },
  getManagedUserPermissions: async (id: string, scope: 'admin' | 'vendor'): Promise<ManagedUserPermissions> => {
    const response = await apiClient.get(`/${scope}/users/${id}/permissions`)
    const payload = response.data?.data ?? response.data
    return {
      effective: Array.isArray(payload?.effective) ? payload.effective.filter((item: unknown): item is string => typeof item === 'string') : [],
      direct: Array.isArray(payload?.direct)
        ? payload.direct.filter((item: unknown): item is { action: string; isAllowed?: boolean } =>
          Boolean(item && typeof item === 'object' && typeof (item as { action?: unknown }).action === 'string'))
          .map((item: { action: string; isAllowed?: boolean }) => ({ action: item.action, isAllowed: item.isAllowed !== false }))
        : [],
    }
  },
  replaceManagedUserPermissions: async (id: string, permissions: string[], scope: 'admin' | 'vendor'): Promise<ManagedUserPermissions> => {
    const response = await apiClient.put(`/${scope}/users/${id}/permissions`, { permissions })
    return response.data?.data ?? response.data
  },
  assignUserSalon: async (id: string, salonId: string | null) => {
    const response = await apiClient.put(`/admin/users/${id}/salon`, { salonId });
    return response.data?.data ?? response.data;
  },
  assignUserBranches: async (id: string, branchIds: string[]) => {
    const response = await apiClient.put(`/admin/users/${id}/branches`, { branchIds });
    return response.data?.data ?? response.data;
  },
  resetPassword: async (id: string) => {
    const response = await apiClient.post(`/admin/users/${id}/reset-password`);
    return response.data?.data ?? response.data;
  },
};
