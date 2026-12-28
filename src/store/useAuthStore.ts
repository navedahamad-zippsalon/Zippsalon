import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string;
  countryCode: string;
  roles: string[];
  permissions?: string[];
  salonId?: string;
  gender?: string;
  dob?: string;
  isProfileCompleted?: boolean;
  accountType?: string;
}

export const normalizeRole = (role: unknown): string => {
  if (role && typeof role === 'object') {
    const record = role as { name?: unknown; id?: unknown; role?: unknown };
    return normalizeRole(record.name ?? record.id ?? record.role);
  }
  const normalized = String(role || '').trim().toUpperCase();
  return normalized.startsWith('ROLE_') ? normalized.slice(5) : normalized;
};

const normalizeRoles = (value: unknown): string[] => {
  const roles = Array.isArray(value) ? value : value ? [value] : [];
  return [...new Set(roles.map(normalizeRole).filter(Boolean))];
};

const normalizePermissions = (value: unknown): string[] => {
  const permissions = Array.isArray(value) ? value : value ? [value] : [];
  return [...new Set(permissions
    .filter((permission): permission is string => typeof permission === 'string')
    .map((permission) => permission.trim().toLowerCase())
    .filter(Boolean))];
};

const normalizeUser = (user: User): User => {
  const rawUser = user as User & { role?: unknown };
  const storedRoles: unknown = rawUser.roles;
  return {
    ...user,
    // Persisted sessions and login responses have used both `role` and `roles`.
    // Keep one normalized representation for every guard and menu filter.
    roles: normalizeRoles(Array.isArray(storedRoles) ? (storedRoles.length ? storedRoles : rawUser.role) : storedRoles ?? rawUser.role),
    permissions: normalizePermissions(rawUser.permissions),
  };
};

interface AuthState {
  user: User | null;
  token: string | null;
  refreshToken: string | null;
  accountType: string | null;
  permissions: string[];
  menu: unknown[];
  isAuthenticated: boolean;
  hasHydrated: boolean;
  login: (user: User, token: string, options?: { refreshToken?: string; accountType?: string; permissions?: string[]; menu?: unknown[] }) => void;
  logout: () => void;
  updateUser: (user: Partial<User>) => void;
  setAuthorization: (authorization: { permissions?: string[]; menu?: unknown[]; accountType?: string }) => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      token: null,
      refreshToken: null,
      accountType: null,
      permissions: [],
      menu: [],
      isAuthenticated: false,
      // Zustand's default localStorage adapter hydrates synchronously.
      hasHydrated: true,
      login: (user, token, options = {}) => set({
        user: normalizeUser({ ...user, accountType: options.accountType || user.accountType }),
        token,
        refreshToken: options.refreshToken || null,
        accountType: options.accountType || user.accountType || normalizeRoles(user.roles)[0] || null,
        permissions: options.permissions || user.permissions || [],
        menu: options.menu || [],
        isAuthenticated: true,
      }),
      logout: () => set({ user: null, token: null, refreshToken: null, accountType: null, permissions: [], menu: [], isAuthenticated: false }),
      updateUser: (updatedUser) => set((state) => ({ 
        user: state.user ? normalizeUser({ ...state.user, ...updatedUser }) : null 
      })),
      setAuthorization: (authorization) => set((state) => ({
        accountType: authorization.accountType || state.accountType,
        permissions: normalizePermissions(authorization.permissions || []),
        menu: authorization.menu || [],
      })),
    }),
    {
      name: 'auth-storage',
      onRehydrateStorage: () => (state) => {
        if (state?.user) state.user = normalizeUser(state.user);
      },
    }
  )
);
