/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { permissionAction, rbacService } from '@/services/rbac.service';
import { normalizeRole, useAuthStore } from '@/store/useAuthStore';
import React from 'react';
import { Navigate } from 'react-router-dom';

interface PermissionGuardProps {
  permission: string;
  children: React.ReactNode;
  fallback?: React.ReactNode;
}

export function Can({ permission, children, fallback = null }: PermissionGuardProps) {
  const { hasPermission, isLoading } = usePermissionContext();
  if (isLoading || !hasPermission(permission)) return <>{fallback}</>;
  return <>{children}</>;
}

interface PermissionContextValue {
  user: ReturnType<typeof useAuthStore.getState>['user'];
  roles: string[];
  permissions: string[];
  menus: import('@/services/rbac.service').Menu[];
  salons: unknown[];
  branches: unknown[];
  error: unknown;
  isLoading: boolean;
  isError: boolean;
  isAdmin: boolean;
  hasRole: (role: string) => boolean;
  hasPermission: (permission: string) => boolean;
  can: (menuKeyOrPermission: string, action?: string) => boolean;
  hasAnyPermission: (permissions: string[]) => boolean;
  hasAny: (permissions: string[]) => boolean;
  hasAllPermissions: (permissions: string[]) => boolean;
  hasAll: (permissions: string[]) => boolean;
  hasMenuAccess: (menuKey: string) => boolean;
  hasModuleAccess: (moduleKey: string) => boolean;
  canAccessSalon: (salonId: string) => boolean;
  canAccessBranch: (branchId: string) => boolean;
  refreshPermissions: () => Promise<unknown>;
}

const PermissionContext = createContext<PermissionContextValue | null>(null);

const moduleMenuDefinitions: Record<string, { paths: string[]; labels: string[]; permissions: string[] }> = {
  bookings: { paths: ['/bookings'], labels: ['booking', 'bookings', 'appointments'], permissions: ['bookings.view', 'booking.view'] },
  billing: { paths: ['/billing'], labels: ['billing', 'invoices'], permissions: ['billing.view'] },
  inventory: { paths: ['/inventory'], labels: ['inventory', 'stock'], permissions: ['inventory.view'] },
  branches: { paths: ['/branch', '/branches'], labels: ['branch', 'branches'], permissions: ['branch.view', 'branches.view'] },
  customers: { paths: ['/customers'], labels: ['customer', 'customers'], permissions: ['customers.view', 'customer.view'] },
  services: { paths: ['/services'], labels: ['service', 'services'], permissions: ['services.view', 'service.view'] },
  staff: { paths: ['/staff'], labels: ['staff', 'employees'], permissions: ['staff.view', 'employees.view'] },
  attendance: { paths: ['/attendance'], labels: ['attendance'], permissions: ['attendance.view'] },
  expenses: { paths: ['/expenses'], labels: ['expense', 'expenses'], permissions: ['expenses.view', 'expenses.list'] },
  reports: { paths: ['/reports-analytics', '/reports'], labels: ['reports', 'reports & analytics', 'reports analytics', 'reportsanalytics'], permissions: ['reports.view', 'reports.overview', 'reports.analytics.view'] },
  whatsapp: { paths: ['/whatsapp'], labels: ['whatsapp', 'marketing', 'campaigns'], permissions: ['whatsapp.view'] },
  coupons: { paths: ['/admin/coupons', '/vendor/coupons', '/coupons'], labels: ['coupon', 'coupons'], permissions: ['coupons.view'] },
};

export function usePermissions() {
  const user = useAuthStore((state) => state.user);
  const queryClient = useQueryClient();
  const permissionQueryKey = ['my-permissions', user?.id, user?.salonId] as const;
  const menuQueryKey = ['authorized-menus', user?.id, user?.salonId] as const;
  const {
    data: accessControl,
    isLoading,
    isError,
    error: permissionError,
  } = useQuery({
    queryKey: permissionQueryKey,
    queryFn: () => rbacService.getMyAccessControl(),
    enabled: !!user,
    staleTime: 30 * 1000,
    refetchOnWindowFocus: true,
    refetchInterval: 15 * 1000,
    retry: 1,
  });

  const { data: menus, isLoading: menusLoading, isError: menusError, error: menuError } = useQuery({
    queryKey: menuQueryKey,
    // The canonical sidebar endpoint applies effective RBAC and subscription entitlements.
    queryFn: () => rbacService.getMenus(true),
    enabled: !!user,
    staleTime: 30 * 1000,
    refetchOnWindowFocus: true,
    refetchInterval: 15 * 1000,
    retry: 1,
  });

  const normalized = [...new Set((accessControl?.permissions || []).map(permissionAction).filter((item): item is string => Boolean(item)))];
  const roles = [...new Set((user?.roles || []).map(normalizeRole).filter(Boolean))];
  const salons = accessControl?.salons || [];
  const branches = accessControl?.branches || [];

  const hasRole = (role: string) => roles.includes(normalizeRole(role));
  const hasPermission = (permission: string) => normalized.includes(permission.trim().toLowerCase());
  const can = (menuKeyOrPermission: string, action?: string) => {
    if (!menuKeyOrPermission) return false;
    if (!action) {
      return normalized.includes(menuKeyOrPermission.trim().toLowerCase());
    }
    const target = `${menuKeyOrPermission.trim().toLowerCase()}.${action.trim().toLowerCase()}`;
    return normalized.includes(target);
  };
  const hasAnyPermission = (required: string[]) => required.some(hasPermission);
  const hasAllPermissions = (required: string[]) => required.every(hasPermission);
  const hasMenuAccess = (menuKey: string) => {
    const target = menuKey.trim().toLowerCase();
    const visit = (items: import('@/services/rbac.service').Menu[]): boolean => items.some((menu) => {
      const identity = [menu.id, menu.path, menu.label, menu.originalLabel].filter(Boolean).map((value) => String(value).trim().toLowerCase());
      return identity.includes(target) || visit(menu.children || []);
    });
    return Boolean(target) && visit(menus || []);
  };
  const isAdmin = roles.some((role) => role === 'ADMIN' || role === 'SUPER_ADMIN');
  const hasModuleAccess = (moduleKey: string) => {
    const target = moduleKey.trim().toLowerCase().replace(/[-_\s]+/g, '');
    if (!target || isLoading || isError || menusLoading || menusError) return false;
    const definition = moduleMenuDefinitions[target] || Object.values(moduleMenuDefinitions).find((candidate) =>
      candidate.labels.some((label) => label.trim().toLowerCase().replace(/[-_\s]+/g, '') === target),
    );
    if (!definition) return hasMenuAccess(moduleKey);

    const visit = (items: import('@/services/rbac.service').Menu[]): boolean => items.some((menu) => {
      const path = String(menu.path || '').trim().toLowerCase();
      const identity = [menu.id, menu.key, menu.label]
        .filter(Boolean)
        .map((value) => String(value).trim().toLowerCase().replace(/[-_]+/g, ' '));
      const pathMatches = definition.paths.some((candidate) => path === candidate || path.startsWith(`${candidate}/`));
      const identityMatches = identity.some((value) => definition.labels.includes(value));
      return pathMatches || identityMatches || visit(menu.children || []);
    });

    return visit(menus || [])
      && (isAdmin || definition.permissions.some(hasPermission));
  };
  const hasLocation = (items: unknown[], id: string) => items.some((item) => {
    if (typeof item === 'string') return item === id;
    if (!item || typeof item !== 'object') return false;
    const record = item as Record<string, unknown>;
    return String(record.id ?? record.salonId ?? record.branchId ?? '') === id;
  });
  const canAccessSalon = (salonId: string) => hasLocation(salons, salonId);
  const canAccessBranch = (branchId: string) => hasLocation(branches, branchId);
  const refreshPermissions = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: permissionQueryKey }),
      queryClient.invalidateQueries({ queryKey: menuQueryKey }),
      queryClient.invalidateQueries({ queryKey: ['sidebar-menus'] }),
      queryClient.invalidateQueries({ queryKey: ['subscription-current'] }),
      queryClient.invalidateQueries({ queryKey: ['subscription-plans'] }),
      queryClient.invalidateQueries({ queryKey: ['subscription-features'] }),
      queryClient.invalidateQueries({ queryKey: ['access-control'] }),
      queryClient.invalidateQueries({ queryKey: ['reports-analytics'] }),
      queryClient.invalidateQueries({ queryKey: ['reports-filters'] }),
      queryClient.invalidateQueries({ queryKey: ['expenses-list'] }),
      queryClient.invalidateQueries({ queryKey: ['expenses-overview'] }),
      queryClient.invalidateQueries({ queryKey: ['expense-filters'] }),
      queryClient.invalidateQueries({ queryKey: ['expense-categories'] }),
      queryClient.invalidateQueries({ queryKey: ['expense'] }),
    ]);
    await Promise.all([
      queryClient.refetchQueries({ queryKey: permissionQueryKey }),
      queryClient.refetchQueries({ queryKey: menuQueryKey }),
      queryClient.refetchQueries({ queryKey: ['sidebar-menus'] }),
      queryClient.refetchQueries({ queryKey: ['subscription-current'] }),
    ]);
  };

  return {
    user,
    roles,
    permissions: normalized,
    menus: menus || [],
    salons,
    branches,
    error: permissionError ?? menuError,
    isLoading: isLoading || menusLoading,
    isError: isError || menusError,
    hasRole,
    hasPermission,
    can,
    hasAnyPermission,
    hasAny: hasAnyPermission,
    hasAllPermissions,
    hasAll: hasAllPermissions,
    hasMenuAccess,
    hasModuleAccess,
    canAccessSalon,
    canAccessBranch,
    refreshPermissions,
    isAdmin,
  };
}

export function PermissionProvider({ children }: { children: React.ReactNode }) {
  const value = usePermissions();
  return <PermissionContext.Provider value={value}>{children}</PermissionContext.Provider>;
}

export function usePermissionContext() {
  const context = useContext(PermissionContext);
  const fallback = usePermissions();
  return context ?? fallback;
}

export function useModuleAccess(moduleKey: string) {
  const { hasModuleAccess, isLoading, isError } = usePermissionContext();
  return {
    hasAccess: hasModuleAccess(moduleKey),
    isLoading,
    isError,
  };
}

export function useBranchAccess() {
  return useModuleAccess('branches');
}

export function PermissionGuard({ permission, children, fallback = null }: PermissionGuardProps) {
  const { hasPermission, isLoading } = usePermissionContext();

  if (isLoading) {
    return <div className="p-4 flex justify-center"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div></div>;
  }

  if (!hasPermission(permission)) {
    return <>{fallback}</>;
  }

  return <>{children}</>;
}

export function RoutePermissionGuard({ children, permission, menuKey, moduleKey }: { children: React.ReactNode; permission?: string | string[]; menuKey?: string; moduleKey?: string | string[] }) {
  const { isAuthenticated, hasHydrated } = useAuthStore();
  const { hasPermission, hasAnyPermission, hasMenuAccess, hasModuleAccess, isLoading, isError, error, refreshPermissions } = usePermissionContext();

  if (!hasHydrated) return <div className="p-8 text-center">Restoring your session...</div>;

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if ((permission || menuKey || moduleKey) && isLoading) return <div className="p-8 text-center">Loading permissions...</div>;
  if ((permission || menuKey || moduleKey) && isError) {
    const response = (error as { response?: { status?: number; data?: { message?: string } }; message?: string } | null)?.response;
    const status = response?.status;
    const message = status === 401
      ? 'Your session has expired. Please sign in again.'
      : status === 403
        ? 'You do not have permission to access this page.'
        : status === 404
          ? 'The access-control API endpoint was not found.'
          : 'Unable to verify access permissions. Please retry.';
    return <div role="alert" className="m-8 rounded-lg border border-destructive/40 p-6 text-center">
      <p className="text-sm text-destructive">{message}</p>
      <button type="button" className="mt-3 rounded-md border px-3 py-2 text-sm" onClick={() => void refreshPermissions()}>Retry</button>
    </div>;
  }
  if (moduleKey && !(Array.isArray(moduleKey) ? moduleKey.every(hasModuleAccess) : hasModuleAccess(moduleKey))) return <Navigate to="/dashboard" replace />;
  if (menuKey && !hasMenuAccess(menuKey)) return <Navigate to="/403" replace />;
  if (permission && !(Array.isArray(permission) ? hasAnyPermission(permission) : hasPermission(permission))) return <Navigate to="/403" replace />;
  return <>{children}</>;
}
