import apiClient from '@/lib/api-client';

export interface Menu {
  id: string;
  label: string;
  originalLabel?: string;
  translationKey?: string;
  key?: string;
  localizedLabel?: string;
  localizedLabels?: Record<string, string>;
  labelLanguage?: string;
  language?: string;
  icon: string | null;
  path: string | null;
  parentId: string | null;
  order: number;
  showInSidebar: boolean;
  children: Menu[];
  menuPermissions?: unknown[];
  permissions?: unknown[];
  _backendAuthorized?: boolean;
}

const menuIdentity = (menu: Record<string, unknown>) => String(
  menu.slug ?? menu.path ?? menu.route ?? menu.url ?? menu.key ?? menu.name ?? menu.label ?? menu.title ?? '',
).trim().toLowerCase()

const menuLabel = (menu: Record<string, unknown>) => String(menu.label ?? menu.name ?? menu.title ?? menu.displayName ?? '').trim()

const reportChildRoutes: Record<string, string> = {
  overview: '/reports-analytics',
  'reports-analytics-overview': '/reports-analytics',
  revenue: '/reports-analytics/revenue',
  'reports-analytics-revenue': '/reports-analytics/revenue',
  customers: '/reports-analytics/customers',
  'reports-analytics-customers': '/reports-analytics/customers',
  services: '/reports-analytics/services',
  'reports-analytics-services': '/reports-analytics/services',
  'staff performance': '/reports-analytics/staff',
  staff: '/reports-analytics/staff',
  'reports-analytics-staff': '/reports-analytics/staff',
  'reports-analytics-staff-performance': '/reports-analytics/staff',
  bookings: '/reports-analytics/bookings',
  'reports-analytics-bookings': '/reports-analytics/bookings',
  reviews: '/reports-analytics/reviews',
  'reports-analytics-reviews': '/reports-analytics/reviews',
}

const normalizeMenuPath = (menu: Record<string, unknown>, parent?: Record<string, unknown>) => {
  const identity = menuIdentity(menu)
  const label = menuLabel(menu).toLowerCase()
  const parentIdentity = parent ? `${menuLabel(parent)} ${menuIdentity(parent)}`.toLowerCase() : ''
  if (identity.replace(/[_\s]+/g, '-').includes('review-manage') || label.includes('review manage')) {
    return '/admin/reviews'
  }
  const isReportsMenu = label.includes('reports') && label.includes('analytics') || identity.includes('reports-analytics') || identity.includes('reports/analytics')
  const isReportsChild = parentIdentity.includes('reports') && parentIdentity.includes('analytics')

  if (isReportsMenu && !parent) return '/reports-analytics'
  if (isReportsChild) {
    const rawId = String(menu.id ?? menu.menuId ?? menu.key ?? '').toLowerCase()
    const reportId = rawId.replace(/^reports-analytics-/, '').replace(/^reports-/, '')
    if (rawId.startsWith('reports-') && reportId) {
      return reportId === 'overview' || reportId === 'dashboard'
        ? '/reports-analytics'
        : `/reports-analytics/${reportId}`
    }

    const childLabel = label.replace(/&/g, 'and').trim()
    const knownRoute = reportChildRoutes[childLabel] || reportChildRoutes[identity]
    if (knownRoute) return knownRoute

    const reportPath = String(menu.path ?? menu.route ?? menu.url ?? menu.slug ?? '').trim()
    if (reportPath.startsWith('/reports/')) {
      const reportType = reportPath.slice('/reports/'.length).replace(/\//g, '-')
      return `/reports-analytics/${reportType}`
    }
    return identity.startsWith('/') ? identity : `/${identity}`
  }

  const path = menu.path ?? menu.route ?? menu.url ?? menu.slug ?? menu.key
  return typeof path === 'string' && path.trim() ? path.trim() : null
}

export interface StaffRole {
  id: string;
  name: string;
  description: string | null;
  salonId: string | null;
  permissions: { permission: { id: string; action: string } }[];
}

export interface Permission {
  id: string;
  action: string;
  description: string | null;
}

export interface StaffRolePayload { name: string; description?: string; salonId?: string; permissionIds?: string[] }
export interface MenuPayload { label: string; path?: string | null; icon?: string | null; parentId?: string | null; showInSidebar?: boolean }
export interface RolePermissionTreeNode {
  id: string;
  action: string;
  label: string;
  description?: string | null;
  children?: RolePermissionTreeNode[];
  planIds?: string[];
}

export interface AccessControlSnapshot {
  permissions: string[];
  menus: Menu[];
  salons: unknown[];
  branches: unknown[];
  role?: unknown;
  subscription?: unknown;
}

export interface AccessControlPermissionItem {
  id: string;
  action: string;
  enabled: boolean;
}

export interface AccessControlMenuNode {
  id: string;
  name: string;
  path: string | null;
  enabled: boolean;
  permissions: AccessControlPermissionItem[];
  children: AccessControlMenuNode[];
}

export interface PlanRoleAccessControl {
  plan?: { id: string; name: string };
  userType?: 'VENDOR' | 'STAFF' | string;
  role?: { id: string; name: string };
  menus: AccessControlMenuNode[];
  permissions: string[];
}

const unwrapList = <T>(value: unknown, keys: string[] = [], visited = new Set<unknown>()): T[] => {
  if (Array.isArray(value)) return value as T[]
  if (!value || typeof value !== 'object' || visited.has(value)) return []
  visited.add(value)
  const record = value as Record<string, unknown>
  for (const key of keys) {
    if (Array.isArray(record[key])) return record[key] as T[]
  }
  // API envelopes vary between { data }, { data: { menus } }, and
  // { data: { data: { menus } } }. Traverse object envelopes rather than
  // treating a successful response as an empty authorization result.
  for (const key of ['data', 'result', 'payload']) {
    const result = unwrapList<T>(record[key], keys, visited)
    if (result.length) return result
  }
  return []
}

export const permissionAction = (value: unknown): string | null => {
  if (typeof value === 'string') {
    const action = value.trim().toLowerCase()
    return action.replace(/^subscriptions\./, 'subscription.') || null
  }
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  if (typeof record.action === 'string') return permissionAction(record.action)
  if (record.permission) return permissionAction(record.permission)
  return null
}

const normalizeMenu = (value: unknown): Menu | null => {
  if (!value || typeof value !== 'object') return null
  const menu = value as Record<string, unknown>
  const id = String(menu.id ?? menu.menuId ?? menu.key ?? menu.slug ?? menu.route ?? menu.path ?? '')
  const label = menuLabel(menu)
  if (!id || !label) return null
  const rawChildren = unwrapList<unknown>(
    menu.children ?? menu.items ?? menu.subMenus ?? menu.submenus ?? menu.subMenu ?? menu.submenu ?? menu.subItems ?? menu.modules,
    ['data', 'menus', 'items', 'children', 'subMenus', 'submenus', 'subMenu', 'submenu', 'subItems', 'modules'],
  )
  return {
    ...menu,
    id,
    label,
    icon: typeof menu.icon === 'string' ? menu.icon : null,
    path: normalizeMenuPath(menu),
    parentId: typeof menu.parentId === 'string' ? menu.parentId
      : typeof menu.parent_id === 'string' ? menu.parent_id
        : typeof menu.parentMenuId === 'string' ? menu.parentMenuId : null,
    order: Number(menu.order ?? menu.sortOrder ?? menu.displayOrder ?? menu.position ?? 0),
    showInSidebar: menu.showInSidebar !== false && menu.show_in_sidebar !== false && menu.sidebar !== false,
    menuPermissions: Array.isArray(menu.menuPermissions) ? menu.menuPermissions : Array.isArray(menu.permissions) ? menu.permissions : undefined,
    permissions: Array.isArray(menu.permissions) ? menu.permissions : undefined,
    children: rawChildren.map((child) => {
      if (!child || typeof child !== 'object') return null
      const childRecord = child as Record<string, unknown>
      const normalizedChild = normalizeMenu(childRecord)
      return normalizedChild ? { ...normalizedChild, path: normalizeMenuPath(childRecord, menu) } : null
    }).filter((item): item is Menu => Boolean(item)),
  }
}

const normalizeMenus = (value: unknown): Menu[] => {
  const entries = unwrapList<unknown>(value, ['data', 'menus', 'items']).map(normalizeMenu).filter((item): item is Menu => Boolean(item))
  const sortMenuTree = (items: Menu[]): Menu[] => items
    .map((menu) => ({ ...menu, children: sortMenuTree(menu.children || []) }))
    .sort((left, right) => left.order - right.order)

  // Some API deployments return an already nested tree, while others return a
  // flat authorized list. Build the latter into the same shape without adding
  // or authorizing any menu ourselves.
  if (!entries.some((menu) => menu.children.length) && entries.some((menu) => menu.parentId)) {
    const byId = new Map(entries.map((menu) => [menu.id, { ...menu, children: [] as Menu[] }]))
    const roots: Menu[] = []
    byId.forEach((menu) => {
      const parent = menu.parentId ? byId.get(menu.parentId) : undefined
      if (parent) parent.children.push({ ...menu, path: normalizeMenuPath(menu as unknown as Record<string, unknown>, parent as unknown as Record<string, unknown>) })
      else roots.push(menu)
    })
    return sortMenuTree(roots.map((menu) => ({ ...menu, path: normalizeMenuPath(menu as unknown as Record<string, unknown>) })))
  }
  return sortMenuTree(entries)
}

export const rbacErrorMessage = (error: unknown) => {
  const response = (error as {
    response?: {
      status?: number
      data?: {
        message?: string | { message?: string }
        errors?: Array<{ field?: unknown; message?: unknown }>
      }
    }
    message?: string
  })?.response;
  if (!response) return 'Unable to reach the server. Check your network connection and try again.';
  if (response?.status === 401) return 'Your session expired. Please sign in again.';
  if (response?.status === 403) return 'You do not have permission to access this feature.';
  if (response?.status === 404) return 'The requested role, permission, or menu was not found.';
  if (response?.status === 422) return 'The selected plan, user type, role, or permissions are invalid.';
  if (response?.status === 409) return 'This menu already exists or is in use.';
  if (response?.status && response.status >= 500) return 'The RBAC service is temporarily unavailable.';
  const validationDetails = response.data?.errors
    ?.filter((item) => typeof item.message === 'string')
    .map((item) => `${typeof item.field === 'string' ? `${item.field}: ` : ''}${item.message}`)
    .join(' ');
  if (response.status === 400 && validationDetails) return validationDetails;
  const message = response?.data?.message;
  return (typeof message === 'string' ? message : message?.message) || 'Unable to update access control.';
};

export const rbacService = {
  /** Access is always scoped by the selected subscription plan and role. */
  getAccessControl: async (planId: string, roleId: string, userType: string): Promise<PlanRoleAccessControl> => {
    const res = await apiClient.get('/admin/access-control', { params: { planId, roleId, userType } });
    const payload = (res.data?.data ?? res.data) as Record<string, unknown>;
    const rawMenus = unwrapList<Record<string, unknown>>(payload.menus ?? payload, ['menus', 'items']);

    // Some API versions provide the effective selection separately from the
    // tree.  Treat that as the source of truth as well: the tree is the
    // catalogue of available checkboxes, while this list is their saved state.
    const responsePermissions = new Set(
      unwrapList<unknown>(payload.permissions ?? payload, ['permissions', 'items'])
        .filter((permission) => {
          if (!permission || typeof permission !== 'object') return true;
          const record = permission as Record<string, unknown>;
          return record.enabled !== false && record.active !== false;
        })
        .map(permissionAction)
        .filter((action): action is string => Boolean(action)),
    );

    const extractEnabledActions = (nodes: AccessControlMenuNode[]): string[] => {
      const actions: string[] = [];
      for (const node of nodes) {
        for (const p of node.permissions || []) {
          if (p.enabled && p.action) actions.push(permissionAction(p.action) || p.action);
        }
        if (node.children?.length) {
          actions.push(...extractEnabledActions(node.children));
        }
      }
      return actions;
    };

    const mapNode = (node: Record<string, unknown>): AccessControlMenuNode => {
      const rawPerms = (node.permissions || []) as Array<Record<string, unknown>>;
      const perms: AccessControlPermissionItem[] = rawPerms.map((p) => ({
        id: String(p.id || ''),
        action: permissionAction(p) || '',
        enabled: Boolean(p.enabled),
      }));
      const children = ((node.children || []) as Array<Record<string, unknown>>).map(mapNode);
      return {
        id: String(node.id || ''),
        name: String(node.name || node.label || ''),
        path: typeof node.path === 'string' ? node.path : null,
        enabled: Boolean(node.enabled),
        permissions: perms,
        children,
      };
    };

    const menus = rawMenus.map(mapNode);
    const enabledActions = extractEnabledActions(menus);

    return {
      plan: (payload.plan as { id: string; name: string }) || { id: planId, name: 'Plan' },
      userType: (payload.userType as 'VENDOR' | 'STAFF') || (userType as 'VENDOR' | 'STAFF'),
      role: (payload.role as { id: string; name: string }) || { id: roleId, name: 'Role' },
      menus,
      permissions: [...new Set([...enabledActions, ...responsePermissions])],
    };
  },

  saveAccessControl: async (
    planId: string,
    roleId: string,
    userType: string,
    permissions: Array<{
      menuId: string;
      submenuId?: string | null;
      moduleId?: string | null;
      actions: Record<string, boolean>;
    }>
  ) => {
    const res = await apiClient.put('/admin/access-control', { planId, userType, roleId, permissions });
    return res.data?.data ?? res.data;
  },

  getMyAccessControl: async (): Promise<AccessControlSnapshot> => {
    const res = await apiClient.get('/access-control/me');
    const payload = (res.data?.data ?? res.data) as Record<string, unknown>;
    return {
      permissions: [...new Set(unwrapList<unknown>(payload.permissions, ['permissions', 'items']).map(permissionAction).filter((action): action is string => Boolean(action)))],
      menus: normalizeMenus(payload.menus),
      salons: unwrapList<unknown>(payload.salons, ['salons', 'items']),
      branches: unwrapList<unknown>(payload.branches, ['branches', 'items']),
    };
  },

  getMyMenu: async (): Promise<Menu[]> => {
    const res = await apiClient.get('/access-control/my-menu');
    return normalizeMenus(res.data);
  },

  getMyPermissions: async (salonId?: string): Promise<string[]> => {
    const res = await apiClient.get('/rbac/permissions/me', { params: { salonId } });
    return [...new Set(unwrapList<unknown>(res.data, ['data', 'permissions', 'items']).map(permissionAction).filter((action): action is string => Boolean(action)))];
  },

  getMenus: async (sidebarOnly: boolean = false, fetchAll: boolean = false): Promise<Menu[]> => {
    const res = await apiClient.get('/rbac/menus', { params: { sidebarOnly, fetchAll } });
    return normalizeMenus(res.data);
  },
  
  getAllPermissions: async (): Promise<Permission[]> => {
    const res = await apiClient.get('/rbac/permissions');
    return unwrapList<Permission>(res.data, ['data', 'permissions', 'items']);
  },

  getPermissions: async (): Promise<Permission[]> => {
    return rbacService.getAllPermissions();
  },

  getPermissionTree: async (planId?: string): Promise<RolePermissionTreeNode[]> => {
    const res = await apiClient.get('/access-control/permissions/tree', { params: planId ? { planId } : undefined })
      .catch(() => apiClient.get('/access-control/permission-tree', { params: planId ? { planId } : undefined }))
    return unwrapList<RolePermissionTreeNode>(res.data, ['data', 'permissions', 'items', 'children'])
  },

  getPlanPermissions: async (planId: string): Promise<string[]> => {
    const res = await apiClient.get(`/access-control/plans/${planId}/permissions`);
    return [...new Set(unwrapList<unknown>(res.data, ['data', 'permissions', 'items']).map(permissionAction).filter((action): action is string => Boolean(action)))];
  },

  updatePlanPermissions: async (planId: string, permissions: string[]) => {
    const res = await apiClient.put(`/access-control/plans/${planId}/permissions`, { permissions });
    return res.data?.data ?? res.data;
  },

  getStaffRoles: async (salonId?: string): Promise<StaffRole[]> => {
    const res = await apiClient.get('/rbac/staff-roles', { params: { salonId } });
    return res.data.data;
  },

  getRole: async (id: string) => {
    const res = await apiClient.get(`/access-control/roles/${id}`);
    return res.data?.data ?? res.data;
  },

  createRole: async (data: StaffRolePayload & { planId?: string }) => {
    const res = await apiClient.post('/access-control/roles', data);
    return res.data?.data ?? res.data;
  },

  updateRole: async (id: string, data: Partial<StaffRolePayload> & { planId?: string }) => {
    const res = await apiClient.put(`/access-control/roles/${id}`, data);
    return res.data?.data ?? res.data;
  },

  cloneRole: async (id: string) => {
    const res = await apiClient.post(`/access-control/roles/${id}/clone`);
    return res.data?.data ?? res.data;
  },

  getVendorRoles: async (vendorId: string) => {
    const res = await apiClient.get(`/access-control/vendors/${vendorId}/roles`);
    return unwrapList<StaffRole>(res.data, ['data', 'roles', 'items']);
  },

  getVendorRole: async (vendorId: string) => {
    const res = await apiClient.get(`/access-control/vendors/${vendorId}/role`);
    return res.data?.data ?? res.data;
  },

  assignVendorRole: async (vendorId: string, roleId: string) => {
    const res = await apiClient.put(`/access-control/vendors/${vendorId}/role`, { roleId });
    return res.data?.data ?? res.data;
  },

  createStaffRole: async (data: StaffRolePayload) => {
    const res = await apiClient.post('/rbac/staff-roles', data);
    return res.data.data;
  },

  updateStaffRole: async (id: string, data: Partial<StaffRolePayload>) => {
    const res = await apiClient.put(`/rbac/staff-roles/${id}`, data);
    return res.data.data;
  },

  deleteStaffRole: async (id: string) => {
    const res = await apiClient.delete(`/rbac/staff-roles/${id}`);
    return res.data.data;
  },

  deleteRole: async (id: string) => {
    const res = await apiClient.delete(`/access-control/roles/${id}`);
    return res.data?.data ?? res.data;
  },

  getRoles: async (userType?: string) => {
    const isVendor = userType === 'VENDOR';
    const isStaff = userType === 'STAFF';
    let roles: Record<string, unknown>[];

    if (isStaff) {
      const [rolesRes, staffRolesRes] = await Promise.all([
        apiClient.get('/access-control/roles'),
        apiClient.get('/rbac/staff-roles'),
      ]);
      const systemRoles = unwrapList<Record<string, unknown>>(rolesRes.data, ['data', 'roles', 'items'])
        .filter((role) => String(role.name || '').toUpperCase().includes('STAFF'));
      roles = [...systemRoles, ...unwrapList<Record<string, unknown>>(staffRolesRes.data, ['data', 'roles', 'items'])];
    } else {
      const res = await apiClient.get('/access-control/roles');
      roles = unwrapList<Record<string, unknown>>(res.data, ['data', 'roles', 'items']);
    }

    const compatibleRoles = roles.filter((role) => {
      const name = String(role.name || '').toUpperCase();
      return !isVendor || (
        !name.includes('ADMIN')
        && !name.includes('SUPER_ADMIN')
        && !name.includes('CUSTOMER')
        && (!name.includes('STAFF') || name.includes('VENDOR'))
      );
    }).map((role) => ({
      ...role,
      id: String(role.id ?? role.roleId ?? ''),
      name: String(role.name ?? role.label ?? role.id ?? ''),
      description: typeof role.description === 'string' ? role.description : null,
      userType: userType || 'VENDOR',
    })).filter((role) => role.id && role.name);

    const seen = new Set<string>();
    return compatibleRoles.filter((role) => {
      if (seen.has(role.id)) return false;
      seen.add(role.id);
      return true;
    });
  },

  getRolePermissions: async (roleId: string): Promise<string[]> => {
    const res = await apiClient.get(`/rbac/roles/${roleId}/permissions`);
    return [...new Set(
      unwrapList<unknown>(res.data, ['data', 'permissions', 'items'])
        .map(permissionAction)
        .filter((action): action is string => Boolean(action)),
    )];
  },

  toggleRolePermission: async (roleId: string, action: string, active: boolean) => {
    const res = await apiClient.post(`/rbac/roles/${roleId}/permissions/toggle`, { action, active });
    return res.data.data;
  },

  createMenu: async (data: MenuPayload) => {
    const res = await apiClient.post('/rbac/menus', data);
    return res.data.data;
  },

  updateMenu: async (id: string, data: Partial<MenuPayload>) => {
    const res = await apiClient.put(`/rbac/menus/${id}`, data);
    return res.data.data;
  },

  deleteMenu: async (id: string) => {
    const res = await apiClient.delete(`/rbac/menus/${id}`);
    return res.data.success;
  },

  reorderMenus: async (items: { id: string, order: number }[]) => {
    const res = await apiClient.put(`/rbac/menus/reorder`, { items });
    return res.data.success;
  }
};

export const roleApi = {
  getRoles: rbacService.getRoles,
  getRole: rbacService.getRole,
  createRole: rbacService.createRole,
  updateRole: rbacService.updateRole,
  deleteRole: rbacService.deleteRole,
  getRolePermissions: rbacService.getRolePermissions,
  getPermissionTree: rbacService.getPermissionTree,
};

export const permissionApi = {
  getPermissions: rbacService.getPermissions,
};

export const accessControlApi = {
  getMyAccessControl: rbacService.getMyAccessControl,
  getMyMenu: rbacService.getMyMenu,
};
