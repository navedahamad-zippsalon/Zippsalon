import apiClient from '@/lib/api-client';
import { API_ENDPOINTS } from '@/lib/api-endpoints';
import { normalizeRole } from '@/store/useAuthStore';

export interface LoginCredentials {
  email: string;
  password: string;
}

export interface AuthResponse {
  success: boolean;
  message: string;
  data: {
    token: string;
    user: {
      id: string;
      email: string;
      firstName: string;
      lastName: string;
      phone: string;
      countryCode: string;
      roles: string[];
      permissions?: string[];
      salonId?: string;
      isProfileCompleted?: boolean;
    };
  };
}

type RawUser = Partial<Omit<AuthResponse['data']['user'], 'roles'>> & {
  roles?: Array<string | { name?: string; id?: string }> | string | { name?: string; id?: string };
  role?: string | { name?: string; id?: string };
  salonId?: string;
  isProfileCompleted?: boolean;
};

type RawAuthResponse = {
  success?: boolean;
  message?: string;
  data?: {
    token?: string;
    accessToken?: string;
    user?: RawUser;
  } & RawUser;
  token?: string;
  accessToken?: string;
  user?: RawUser;
};

const normalizeAuthResponse = (raw: RawAuthResponse): AuthResponse => {
  const body = raw.data || raw;
  const data = (body && 'user' in body && body.user ? body : raw) as {
    token?: string;
    accessToken?: string;
    user?: RawUser;
  };
  const rawUser: RawUser = data.user || (body as RawUser);
  const token = data.token || data.accessToken || raw.token || raw.accessToken;
  const rawRoles = rawUser.roles
    ? (Array.isArray(rawUser.roles) ? rawUser.roles : [rawUser.roles])
    : rawUser.role
      ? [rawUser.role]
      : [];

  if (!token || !rawUser?.id || !rawUser.email) {
    throw new Error(raw.message || 'Login response did not contain valid authentication details.');
  }

  return {
    success: raw.success !== false,
    message: raw.message || 'Login successful.',
    data: {
      token,
      user: {
        id: rawUser.id,
        email: rawUser.email,
        firstName: rawUser.firstName || '',
        lastName: rawUser.lastName || '',
        phone: rawUser.phone || '',
        countryCode: rawUser.countryCode || '',
        roles: rawRoles.map((role) =>
          normalizeRole(typeof role === 'string' ? role : role.name || role.id || '')
        ).filter(Boolean),
        permissions: Array.isArray(rawUser.permissions)
          ? rawUser.permissions.filter((permission): permission is string => typeof permission === 'string').map((permission) => permission.trim().toLowerCase()).filter(Boolean)
          : [],
        salonId: rawUser.salonId,
        isProfileCompleted: rawUser.isProfileCompleted,
      },
    },
  };
};

export const authService = {
  login: async (credentials: LoginCredentials): Promise<AuthResponse> => {
    const response = await apiClient.post<RawAuthResponse>(API_ENDPOINTS.AUTH.LOGIN, {
      email: credentials.email.trim().toLowerCase(),
      password: credentials.password,
    });
    return normalizeAuthResponse(response.data);
  },

  getCurrentUser: async (token?: string): Promise<AuthResponse['data']['user']> => {
    const response = await apiClient.get<RawUser | { data?: RawUser }>('/auth/me', {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });
    const body = response.data as { data?: RawUser & { user?: RawUser }; user?: RawUser };
    const wrapped = body.data ?? body;
    const payload = wrapped.user ?? wrapped as RawUser;
    const roles = payload.roles
      ? (Array.isArray(payload.roles) ? payload.roles : [payload.roles])
      : payload.role
        ? [payload.role]
        : [];
    if (!payload.id || !payload.email) {
      throw new Error('The current-user response did not contain valid user details.');
    }

    return {
      id: payload.id,
      email: payload.email,
      firstName: payload.firstName || '',
      lastName: payload.lastName || '',
      phone: payload.phone || '',
      countryCode: payload.countryCode || '',
      roles: roles.map((role) =>
        normalizeRole(typeof role === 'string' ? role : role.name || role.id || '')
      ).filter(Boolean),
      permissions: Array.isArray(payload.permissions)
        ? payload.permissions.filter((permission): permission is string => typeof permission === 'string').map((permission) => permission.trim().toLowerCase()).filter(Boolean)
        : [],
      salonId: payload.salonId,
      isProfileCompleted: payload.isProfileCompleted,
    };
  },

  forgotPassword: async (email: string) => {
    const response = await apiClient.post('/auth/forgot-password', { email });
    return response.data;
  },

  resetPassword: async (data: unknown) => {
    const response = await apiClient.post('/auth/reset-password', data);
    return response.data;
  },

  changePassword: async (data: unknown) => {
    const response = await apiClient.post('/auth/change-password', data);
    return response.data;
  }
};
