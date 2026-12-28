import React, { useState, useMemo, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  rbacErrorMessage,
  rbacService,
  type Menu,
  type MenuPayload,
  type AccessControlMenuNode,
  type Permission,
} from '@/services/rbac.service'
import { usePermissionContext } from '@/components/PermissionGuard'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { PermissionMatrix } from '@/components/permissions/PermissionMatrix'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  Check,
  ChevronsUpDown,
  Shield,
  RotateCcw,
  Sparkles,
  ChevronDown,
  ChevronRight,
  Search,
  CheckSquare,
  Square,
  Minus,
  AlertCircle,
  Loader2,
  UserRound,
  Mail,
  ChevronLeft,
  X,
} from 'lucide-react'
import * as LucideIcons from 'lucide-react'
import { toast } from 'sonner'
import { Checkbox } from '@/components/ui/checkbox'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { adminService } from '@/services/admin.service'
import { subscriptionService } from '@/services/subscription.service'
import { staffService, type Staff } from '@/services/staff.service'
import { userApi } from '@/services/user.service'

const ICONS = [
  "LayoutDashboard", "Users", "Calendar", "Scissors", "ShoppingBag", "Settings", 
  "CreditCard", "DollarSign", "PieChart", "BarChart", "MessageSquare", "Mail",
  "Bell", "FileText", "Folder", "Image", "Video", "Music", "Star", "Heart",
  "UserCheck", "UserPlus", "Store", "Clock", "MapPin", "Phone", "Shield",
  "Key", "Lock", "Unlock", "TicketPercent", "BarChart3"
];

const DynamicIcon = ({ name, className }: { name: string, className?: string }) => {
  const IconComponent = (LucideIcons as unknown as Record<string, React.ComponentType<{ className?: string }>>)[name] || LucideIcons.Circle
  return <IconComponent className={className || "h-5 w-5"} />
}

const GRANULAR_ACTIONS = ['view', 'create', 'edit', 'delete', 'manage', 'export'] as const
type GranularAction = typeof GRANULAR_ACTIONS[number]

const ACTION_LABELS: Record<GranularAction, string> = {
  view: 'View',
  create: 'Create',
  edit: 'Edit',
  delete: 'Delete',
  manage: 'Manage',
  export: 'Export',
}

const humanizeAction = (action: string) => action
  .split('.')
  .pop()
  ?.replace(/[-_]/g, ' ')
  .replace(/\b\w/g, (letter) => letter.toUpperCase()) || action

function getAllNodeActions(node: AccessControlMenuNode): string[] {
  const current = (node.permissions || []).map((p) => p.action.trim().toLowerCase()).filter(Boolean)
  const childActions = (node.children || []).flatMap(getAllNodeActions)
  return [...current, ...childActions]
}

export default function AccessControlPage() {
  const queryClient = useQueryClient()
  const { hasPermission: can, refreshPermissions, roles: userRoles } = usePermissionContext()

  // 1. Four Selectors
  const [selectedPlan, setSelectedPlan] = useState<string>('')
  const [selectedUserType, setSelectedUserType] = useState<'VENDOR' | 'STAFF'>('VENDOR')
  const [selectedRole, setSelectedRole] = useState<string>('')
  const [roleSelectionCleared, setRoleSelectionCleared] = useState(false)
  const [rolePickerOpen, setRolePickerOpen] = useState(false)
  const [selectedMenuFilter, setSelectedMenuFilter] = useState<string>('all')
  const [staffSearch, setStaffSearch] = useState('')
  const [debouncedStaffSearch, setDebouncedStaffSearch] = useState('')
  const [staffRoleFilter, setStaffRoleFilter] = useState('')
  const [staffStatusFilter, setStaffStatusFilter] = useState<'all' | 'ACTIVE' | 'INACTIVE'>('all')
  const [staffPage, setStaffPage] = useState(1)
  const [selectedStaff, setSelectedStaff] = useState<Staff | null>(null)
  const [selectedDirectPermissionIds, setSelectedDirectPermissionIds] = useState<string[] | null>(null)

  // Search & Expansion
  const [searchQuery, setSearchQuery] = useState<string>('')
  const [expandedNodes, setExpandedNodes] = useState<Set<string>>(new Set())

  // Granular Checkbox State (Independent tracking per action)
  const [currentPermissions, setCurrentPermissions] = useState<Set<string>>(new Set())
  const [originalPermissions, setOriginalPermissions] = useState<Set<string>>(new Set())

  // Menu Creation/Editing Modal
  const [menuModalState, setMenuModalState] = useState<{ isOpen: boolean; menuToEdit: Menu | null }>({
    isOpen: false,
    menuToEdit: null,
  })

  // Vendor Role Assignment Card State
  const [selectedVendor, setSelectedVendor] = useState<string>('')
  const [selectedVendorRole, setSelectedVendorRole] = useState<string>('')

  // 1. Fetch Subscription Plans
  const { data: subscriptionPlans = [], isLoading: subscriptionPlansLoading } = useQuery({
    queryKey: ['admin-subscription-plans'],
    queryFn: subscriptionService.getAdminPlans,
  })

  // 2. Fetch Roles strictly scoped by selectedUserType
  const { data: roles = [], isLoading: rolesLoading } = useQuery({
    queryKey: ['access-control-roles', selectedUserType],
    queryFn: () => rbacService.getRoles(selectedUserType),
  })

  const isPlatformAdmin = userRoles.some((role) => ['ADMIN', 'SUPER_ADMIN'].includes(String(role).toUpperCase()))
  const isVendor = userRoles.some((role) => String(role).toUpperCase() === 'VENDOR')
  const canViewStaff = isPlatformAdmin || can('staff.view')

  const { data: staffRoles = [], isLoading: staffRolesLoading, isError: staffRolesError, refetch: refetchStaffRoles } = useQuery({
    queryKey: ['access-control-staff-roles'],
    queryFn: () => rbacService.getStaffRoles(),
    enabled: selectedUserType === 'STAFF' && canViewStaff,
  })

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedStaffSearch(staffSearch.trim()), 400)
    return () => window.clearTimeout(timer)
  }, [staffSearch])

  const selectedStaffRoleName = staffRoles.find((role) => role.id === staffRoleFilter)?.name
  const staffPageQuery = useQuery({
    queryKey: ['access-control-staff', debouncedStaffSearch, selectedStaffRoleName, staffStatusFilter, staffPage],
    queryFn: () => staffService.getStaffPage(undefined, {
      search: debouncedStaffSearch || undefined,
      designation: selectedStaffRoleName || undefined,
      status: staffStatusFilter === 'all' ? undefined : staffStatusFilter,
      page: staffPage,
      limit: 10,
      sortBy: 'name',
      sortOrder: 'asc',
    }),
    enabled: selectedUserType === 'STAFF' && canViewStaff,
    retry: 1,
  })

  const canManageStaffPermissions = (isPlatformAdmin || isVendor)
    && (isPlatformAdmin || can('users.view'))
    && (isPlatformAdmin || can('users.update'))
  const managedPermissionsQuery = useQuery({
    queryKey: ['managed-user-permissions', selectedStaff?.user.id, isVendor ? 'vendor' : 'admin'],
    queryFn: () => userApi.getManagedUserPermissions(selectedStaff!.user.id, isVendor ? 'vendor' : 'admin'),
    enabled: Boolean(selectedStaff && canManageStaffPermissions),
    retry: 1,
  })
  const permissionCatalogQuery = useQuery({
    queryKey: ['rbac-permissions'],
    queryFn: rbacService.getPermissions,
    enabled: Boolean(selectedStaff && canManageStaffPermissions),
  })

  const initialDirectPermissionIds = useMemo(() => {
    if (!managedPermissionsQuery.data || !permissionCatalogQuery.data) return []
    const directActions = new Set(
      managedPermissionsQuery.data.direct.filter((permission) => permission.isAllowed).map((permission) => permission.action),
    )
    return permissionCatalogQuery.data
      .filter((permission) => directActions.has(permission.action))
      .map((permission) => permission.id)
  }, [managedPermissionsQuery.data, permissionCatalogQuery.data])
  const activeDirectPermissionIds = selectedDirectPermissionIds ?? initialDirectPermissionIds

  const saveStaffPermissionsMutation = useMutation({
    mutationFn: async () => {
      if (!selectedStaff) throw new Error('Select a staff member before saving permissions.')
      const permissionActions = (permissionCatalogQuery.data || [])
        .filter((permission) => activeDirectPermissionIds.includes(permission.id))
        .map((permission) => permission.action)
      return userApi.replaceManagedUserPermissions(
        selectedStaff.user.id,
        permissionActions,
        isVendor ? 'vendor' : 'admin',
      )
    },
    onSuccess: async () => {
      if (!selectedStaff) return
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['managed-user-permissions', selectedStaff.user.id] }),
        queryClient.invalidateQueries({ queryKey: ['access-control-staff'] }),
      ])
      toast.success('Staff permissions updated successfully.')
    },
    onError: (error) => toast.error(rbacErrorMessage(error)),
  })

  // Set initial plan
  useEffect(() => {
    if (!selectedPlan && subscriptionPlans.length > 0) {
      setSelectedPlan(subscriptionPlans[0].id)
    }
  }, [selectedPlan, subscriptionPlans])

  // Active Role determination with clean fallback
  const activeRole = useMemo(() => {
    if (roleSelectionCleared) return ''
    if (selectedRole && roles.some((r) => r.id === selectedRole)) {
      return selectedRole
    }
    return roles[0]?.id || ''
  }, [selectedRole, roles, roleSelectionCleared])

  // Clear stale role if not in current userType's role list
  useEffect(() => {
    if (selectedRole && !roles.some((r) => r.id === selectedRole)) {
      setSelectedRole('')
      setRoleSelectionCleared(false)
    }
  }, [selectedRole, roles])

  // 3. Fetch Access Control Configuration for PLAN + USER TYPE + ROLE
  const {
    data: planRoleAccess,
    isLoading: accessControlLoading,
    isError: accessControlError,
    error: rawAccessError,
    refetch: refetchAccessControl,
  } = useQuery({
    queryKey: ['access-control', selectedPlan, selectedUserType, activeRole],
    queryFn: () => rbacService.getAccessControl(selectedPlan, activeRole, selectedUserType),
    enabled: Boolean(selectedPlan && activeRole),
    retry: 1,
  })

  // Sync loaded configuration into independent checkbox state
  useEffect(() => {
    if (planRoleAccess) {
      const enabled = new Set<string>(planRoleAccess.permissions || [])
      setCurrentPermissions(enabled)
      setOriginalPermissions(enabled)
    }
  }, [planRoleAccess])

  // Dirty state tracking (Requirement 10)
  const isDirty = useMemo(() => {
    if (currentPermissions.size !== originalPermissions.size) return true
    for (const perm of currentPermissions) {
      if (!originalPermissions.has(perm)) return true
    }
    return false
  }, [currentPermissions, originalPermissions])

  // Scope Switching with Unsaved Changes Guard (Requirement 10, 11, 12, 13)
  const handleScopeChange = (newPlan: string, newUserType: 'VENDOR' | 'STAFF', newRoleId: string) => {
    if (isDirty) {
      const confirmDiscard = window.confirm(
        'You have unsaved access changes. Discard them and switch to the new selection?'
      )
      if (!confirmDiscard) return false
    }
    // Clear stale state immediately (Requirement 11, 12)
    setCurrentPermissions(new Set())
    setOriginalPermissions(new Set())
    setSelectedMenuFilter('all')

    if (newPlan !== selectedPlan) setSelectedPlan(newPlan)
    if (newUserType !== selectedUserType) setSelectedUserType(newUserType)
    if (newRoleId !== selectedRole) setSelectedRole(newRoleId)
    setRoleSelectionCleared(false)
    return true
  }

  // Save Mutation (Requirement 9)
  const saveAccessMutation = useMutation({
    mutationFn: async () => {
      const menus = planRoleAccess?.menus || []
      // Construct granular permissions array according to backend schema
      const permissionsPayload = menus.flatMap((rootMenu) => {
        const buildEntry = (
          node: AccessControlMenuNode,
          parentId?: string | null
        ): Array<{
          menuId: string;
          submenuId: string | null;
          moduleId: string | null;
          actions: Record<string, boolean>;
        }> => {
          const actionsMap: Record<string, boolean> = {}
          for (const p of node.permissions || []) {
            const actionSuffix = p.action.split('.').pop()?.toUpperCase() || ''
            if (actionSuffix) {
              actionsMap[actionSuffix] = currentPermissions.has(p.action.trim().toLowerCase())
            }
          }

          const currentEntry =
            Object.keys(actionsMap).length > 0
              ? [
                  {
                    menuId: parentId || node.id,
                    submenuId: parentId ? node.id : null,
                    moduleId: null,
                    actions: actionsMap,
                  },
                ]
              : []

          const childEntries = (node.children || []).flatMap((child) =>
            buildEntry(child, node.id)
          )
          return [...currentEntry, ...childEntries]
        }
        return buildEntry(rootMenu)
      })

      return rbacService.saveAccessControl(
        selectedPlan,
        activeRole,
        selectedUserType,
        permissionsPayload
      )
    },
    onSuccess: async () => {
      setOriginalPermissions(new Set(currentPermissions))
      await queryClient.invalidateQueries({
        queryKey: ['access-control', selectedPlan, selectedUserType, activeRole],
      })
      await queryClient.invalidateQueries({ queryKey: ['authorized-menus'] })
      await queryClient.invalidateQueries({ queryKey: ['my-permissions'] })
      await queryClient.invalidateQueries({ queryKey: ['sidebar-menus'] })
      await refreshPermissions()
      toast.success('Access permissions updated successfully')
    },
    onError: (error) => {
      toast.error(rbacErrorMessage(error))
    },
  })

  // Cancel Handler
  const handleCancel = () => {
    setCurrentPermissions(new Set(originalPermissions))
  }

  // Independent Checkbox Toggle (Requirement 5)
  const handleTogglePermission = (action: string) => {
    setCurrentPermissions((prev) => {
      const next = new Set(prev)
      const normalizedAction = action.trim().toLowerCase()
      if (next.has(normalizedAction)) {
        next.delete(normalizedAction)
      } else {
        next.add(normalizedAction)
      }
      return next
    })
  }

  // Parent Tri-State Toggle
  const handleToggleMenuAll = (node: AccessControlMenuNode) => {
    const nodeActions = getAllNodeActions(node)
    const allActive = nodeActions.every((act) => currentPermissions.has(act))

    setCurrentPermissions((prev) => {
      const next = new Set(prev)
      if (allActive) {
        // Turn off all actions under this node
        nodeActions.forEach((act) => next.delete(act))
      } else {
        // Turn on all actions under this node
        nodeActions.forEach((act) => next.add(act))
      }
      return next
    })
  }

  // Explicit Select All / Clear All (Requirement 7)
  const allAvailableActions = useMemo(() => {
    const menus = planRoleAccess?.menus || []
    return menus.flatMap(getAllNodeActions)
  }, [planRoleAccess])

  const handleSelectAll = () => {
    setCurrentPermissions(new Set(allAvailableActions))
  }

  const handleClearAll = () => {
    setCurrentPermissions(new Set())
  }

  // Search & Filter (Requirement 8)
  const normalizedSearch = searchQuery.trim().toLowerCase()

  const nodeMatchesSearch = (node: AccessControlMenuNode): boolean => {
    if (!normalizedSearch) return true
    if (node.name.toLowerCase().includes(normalizedSearch)) return true
    if (node.path && node.path.toLowerCase().includes(normalizedSearch)) return true
    return (node.children || []).some(nodeMatchesSearch)
  }

  const filteredMenus = useMemo(() => {
    const allMenus = planRoleAccess?.menus || []
    let list = allMenus
    if (selectedMenuFilter !== 'all') {
      list = list.filter((m) => m.id === selectedMenuFilter)
    }
    if (normalizedSearch) {
      list = list.filter(nodeMatchesSearch)
    }
    return list
  }, [planRoleAccess, selectedMenuFilter, normalizedSearch])

  // Auto-expand nodes on search
  useEffect(() => {
    if (normalizedSearch && planRoleAccess?.menus) {
      const matchingIds = new Set<string>()
      const collect = (node: AccessControlMenuNode) => {
        if (node.children?.length) {
          matchingIds.add(node.id)
          node.children.forEach(collect)
        }
      }
      planRoleAccess.menus.forEach(collect)
      setExpandedNodes(matchingIds)
    }
  }, [normalizedSearch, planRoleAccess])

  const toggleExpand = (nodeId: string) => {
    setExpandedNodes((prev) => {
      const next = new Set(prev)
      if (next.has(nodeId)) next.delete(nodeId)
      else next.add(nodeId)
      return next
    })
  }

  // Existing Menus list for modal / reorder
  const { data: allMenus = [] } = useQuery({
    queryKey: ['all-menus'],
    queryFn: () => rbacService.getMenus(false, true),
  })

  // Vendor Assignment Card Data
  const { data: users = [], isLoading: usersLoading } = useQuery({
    queryKey: ['access-control-vendors'],
    queryFn: adminService.getAllUsers,
    enabled: can('access-control.assign'),
  })

  const vendors = useMemo(() => {
    return (users as Array<Record<string, unknown>>).filter((item) => {
      const userRoles = Array.isArray(item.roles) ? item.roles : [item.role]
      return userRoles.some((r) =>
        String(typeof r === 'object' && r ? (r as Record<string, unknown>).name : r)
          .toUpperCase()
          .includes('VENDOR')
      )
    })
  }, [users])

  const { data: vendorRoles = [], isLoading: vendorRolesLoading } = useQuery({
    queryKey: ['vendor-compatible-roles', selectedVendor],
    queryFn: () => rbacService.getVendorRoles(selectedVendor),
    enabled: Boolean(selectedVendor) && can('access-control.assign'),
  })

  const assignRoleMutation = useMutation({
    mutationFn: () => rbacService.assignVendorRole(selectedVendor, selectedVendorRole),
    onSuccess: async () => {
      await refreshPermissions()
      await queryClient.invalidateQueries({ queryKey: ['vendor-compatible-roles', selectedVendor] })
      toast.success('Vendor role assigned and permissions refreshed.')
    },
    onError: (error) => toast.error(rbacErrorMessage(error)),
  })

  // Format Error Message (Requirement 15)
  const getErrorMessage = (error: unknown): string => {
    const status = (error as { response?: { status?: number } })?.response?.status
    if (status === 401) return 'Your session has expired. Please sign in again.'
    if (status === 403) return 'You do not have permission to configure access control.'
    if (status === 404) return 'The requested subscription plan or role was not found.'
    if (status === 422) return 'The selected role is not valid for this user type. Please select a valid role.'
    if (status && status >= 500) return 'The server encountered an error while loading access permissions.'
    return rbacErrorMessage(error)
  }

  // Render a Node Row in the Matrix
  const renderNodeRow = (node: AccessControlMenuNode, depth = 0): React.ReactNode => {
    const hasChildren = Boolean(node.children && node.children.length > 0)
    const isExpanded = expandedNodes.has(node.id) || Boolean(normalizedSearch)

    // Tri-State Parent Checkbox Calculation (Requirement 6)
    const descendantActions = getAllNodeActions(node)
    const activeCount = descendantActions.filter((act) => currentPermissions.has(act)).length
    const isAllChecked = descendantActions.length > 0 && activeCount === descendantActions.length
    const isPartiallyChecked = activeCount > 0 && !isAllChecked

    return (
      <React.Fragment key={node.id}>
        <tr
          className={`border-b border-border/60 hover:bg-muted/30 transition-colors ${
            depth > 0 ? 'bg-muted/10' : ''
          }`}
        >
          {/* Menu Name / Expand / Tri-State Column */}
          <td className="py-3 px-4">
            <div
              className="flex items-center gap-2"
              style={{ paddingLeft: `${depth * 24}px` }}
            >
              {hasChildren ? (
                <button
                  type="button"
                  onClick={() => toggleExpand(node.id)}
                  className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                  aria-label={isExpanded ? 'Collapse' : 'Expand'}
                >
                  {isExpanded ? (
                    <ChevronDown className="h-4 w-4" />
                  ) : (
                    <ChevronRight className="h-4 w-4" />
                  )}
                </button>
              ) : (
                <span className="w-6" />
              )}

              {/* Tri-state parent checkbox */}
              <button
                type="button"
                onClick={() => handleToggleMenuAll(node)}
                disabled={saveAccessMutation.isPending}
                className="focus:outline-none focus:ring-1 focus:ring-primary rounded"
                title={
                  isAllChecked
                    ? 'Uncheck all actions in this section'
                    : 'Check all actions in this section'
                }
              >
                {isAllChecked ? (
                  <CheckSquare className="h-4 w-4 text-primary" />
                ) : isPartiallyChecked ? (
                  <Minus className="h-4 w-4 text-primary bg-primary/20 rounded-sm" />
                ) : (
                  <Square className="h-4 w-4 text-muted-foreground" />
                )}
              </button>

              <DynamicIcon name={node.name} className="h-4 w-4 text-muted-foreground" />
              <span className={`text-sm ${depth === 0 ? 'font-semibold' : 'font-medium'}`}>
                {node.name}
              </span>
              {node.path && (
                <span className="text-xs text-muted-foreground/70 hidden sm:inline">
                  ({node.path})
                </span>
              )}
            </div>
          </td>

          {/* Granular Action Columns: View, Create, Edit, Delete, Manage, Export */}
          {GRANULAR_ACTIONS.map((actionKey) => {
            const matchingPerm = (node.permissions || []).find(
              (p) => p.action.split('.').pop()?.toLowerCase() === actionKey
            )

            if (!matchingPerm) {
              return (
                <td key={actionKey} className="py-3 px-4 text-center text-muted-foreground/30">
                  —
                </td>
              )
            }

            const isChecked = currentPermissions.has(matchingPerm.action.trim().toLowerCase())

            return (
              <td key={actionKey} className="py-3 px-4 text-center">
                <Checkbox
                  checked={isChecked}
                  disabled={saveAccessMutation.isPending}
                  onCheckedChange={() => handleTogglePermission(matchingPerm.action)}
                  aria-label={`${node.name} ${ACTION_LABELS[actionKey]}`}
                />
              </td>
            )
          })}
          <td className="py-3 px-4 min-w-44">
            <div className="flex flex-wrap justify-center gap-x-3 gap-y-2">
              {(node.permissions || [])
                .filter((permission) => !GRANULAR_ACTIONS.includes(permission.action.split('.').pop()?.toLowerCase() as GranularAction))
                .map((permission) => (
                  <label key={permission.id || permission.action} className="flex items-center gap-1.5 text-xs whitespace-nowrap">
                    <Checkbox
                      checked={currentPermissions.has(permission.action.trim().toLowerCase())}
                      disabled={saveAccessMutation.isPending}
                      onCheckedChange={() => handleTogglePermission(permission.action)}
                      aria-label={`${node.name} ${humanizeAction(permission.action)}`}
                    />
                    {humanizeAction(permission.action)}
                  </label>
                ))}
            </div>
          </td>
        </tr>

        {/* Child Rows */}
        {hasChildren &&
          isExpanded &&
          node.children.map((child) => renderNodeRow(child, depth + 1))}
      </React.Fragment>
    )
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 animate-in fade-in duration-300 sm:p-6 lg:space-y-8 lg:p-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="flex min-w-0 flex-wrap items-center gap-2 text-2xl font-bold text-foreground sm:gap-3 sm:text-3xl">
            <Shield className="h-7 w-7 shrink-0 text-primary sm:h-8 sm:w-8" />
            Access Control
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Manage granular permission configuration for every plan, user type, and role.
          </p>
        </div>
        {can('access-control.create') && (
          <Button
            onClick={() => setMenuModalState({ isOpen: true, menuToEdit: null })}
            className="shadow-sm"
          >
            + Create New Page / Menu
          </Button>
        )}
      </div>

      {/* Main Card: Granular Access Control */}
      <Card className="border-border shadow-sm">
        <CardHeader className="pb-4 border-b border-border/50">
          <CardTitle className="flex min-w-0 flex-wrap items-center gap-2 text-lg font-semibold">
            <Sparkles className="h-5 w-5 text-primary" />
            Plan & Role Access Configuration
          </CardTitle>
          <p className="text-xs text-muted-foreground">
            Configure independent checkboxes per page and action. Every permission setting is
            isolated to the selected Plan, User Type, and Role.
          </p>
        </CardHeader>

        <CardContent className="space-y-6 pt-6">
          {/* 1. Four Independent Selectors */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Selector 1: Subscription Plan */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                Subscription Plan
              </label>
              <Select
                value={selectedPlan}
                onValueChange={(newPlan) =>
                  handleScopeChange(newPlan, selectedUserType, activeRole)
                }
                disabled={subscriptionPlansLoading || saveAccessMutation.isPending}
              >
                <SelectTrigger className="w-full">
                  <SelectValue
                    placeholder={
                      subscriptionPlansLoading ? 'Loading plans...' : 'Select Plan'
                    }
                  />
                </SelectTrigger>
                <SelectContent>
                  {subscriptionPlans.map((plan) => (
                    <SelectItem key={plan.id} value={plan.id}>
                      {plan.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Selector 2: User Type */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                User Type
              </label>
              <Select
                value={selectedUserType}
                onValueChange={(newType) =>
                  handleScopeChange(selectedPlan, newType as 'VENDOR' | 'STAFF', '')
                }
                disabled={saveAccessMutation.isPending}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Select User Type" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="VENDOR">Vendor</SelectItem>
                  <SelectItem value="STAFF">Staff</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Selector 3: Role (Filtered strictly by userType) */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                Role
              </label>
              <Popover open={rolePickerOpen} onOpenChange={setRolePickerOpen}>
                <PopoverTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    role="combobox"
                    aria-expanded={rolePickerOpen}
                    className="w-full justify-between font-normal"
                    disabled={rolesLoading || roles.length === 0 || saveAccessMutation.isPending}
                  >
                    <span className="truncate">
                      {rolesLoading ? 'Loading roles...' : roles.find((role) => role.id === activeRole)?.name || 'Select Role'}
                    </span>
                    <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
                  <Command>
                    <CommandInput placeholder="Search roles..." />
                    <CommandList>
                      <CommandEmpty>{rolesLoading ? 'Loading roles...' : 'No roles found.'}</CommandEmpty>
                      <CommandGroup>
                        {roles.map((role) => (
                          <CommandItem
                            key={role.id}
                            value={`${role.name} ${String(role.description || '')}`}
                            onSelect={() => {
                              if (handleScopeChange(selectedPlan, selectedUserType, role.id)) {
                                setRoleSelectionCleared(false)
                                setRolePickerOpen(false)
                              }
                            }}
                          >
                            <Check className={`mr-2 h-4 w-4 ${activeRole === role.id ? 'opacity-100' : 'opacity-0'}`} />
                            <span className="min-w-0">
                              <span className="block truncate">{role.name}</span>
                              {typeof role.description === 'string' && role.description.trim() && (
                                <span className="block truncate text-xs text-muted-foreground">{role.description}</span>
                              )}
                            </span>
                          </CommandItem>
                        ))}
                      </CommandGroup>
                      {activeRole && (
                        <CommandGroup>
                          <CommandItem
                            value="clear role selection"
                            onSelect={() => {
                              if (handleScopeChange(selectedPlan, selectedUserType, '')) {
                                setRoleSelectionCleared(true)
                                setRolePickerOpen(false)
                              }
                            }}
                          >
                            <X className="mr-2 h-4 w-4" />
                            Clear role selection
                          </CommandItem>
                        </CommandGroup>
                      )}
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
            </div>

            {/* Selector 4: Page / Menu Filter */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                Page / Menu
              </label>
              <Select
                value={selectedMenuFilter}
                onValueChange={setSelectedMenuFilter}
                disabled={saveAccessMutation.isPending}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="All Pages / Menu Tree" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Pages / Menu Tree</SelectItem>
                  {(planRoleAccess?.menus || []).map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {m.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Active Scope Breadcrumb Banner */}
          <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg bg-muted/40 border border-border/60 text-xs">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="font-semibold text-foreground">Active Configuration:</span>
              <span className="max-w-full break-words rounded bg-primary/10 px-2 py-0.5 font-medium text-primary">
                {subscriptionPlans.find((p) => p.id === selectedPlan)?.name || 'Plan'}
              </span>
              <span className="text-muted-foreground">→</span>
              <span className="max-w-full break-words rounded bg-muted px-2 py-0.5 font-medium text-foreground">
                {selectedUserType}
              </span>
              <span className="text-muted-foreground">→</span>
              <span className="max-w-full break-all rounded bg-primary/10 px-2 py-0.5 font-medium text-primary">
                {roles.find((r) => r.id === activeRole)?.name || activeRole || 'Role'}
              </span>
            </div>

            <div className="flex items-center gap-3">
              <span className="text-muted-foreground">
                {currentPermissions.size} of {allAvailableActions.length} actions enabled
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 text-xs"
                onClick={() => void refetchAccessControl()}
                disabled={accessControlLoading}
              >
                <RotateCcw className="mr-1 h-3 w-3" />
                Reload
              </Button>
            </div>
          </div>

          {/* Search and Scoped Bulk Actions (Requirements 7 & 8) */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search pages / menus..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 h-9 text-sm"
              />
            </div>

            <div className="flex items-center gap-2 self-end sm:self-auto">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 text-xs"
                onClick={handleSelectAll}
                disabled={saveAccessMutation.isPending || accessControlLoading}
              >
                Select All
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 text-xs"
                onClick={handleClearAll}
                disabled={saveAccessMutation.isPending || accessControlLoading}
              >
                Clear All
              </Button>
            </div>
          </div>

          {/* Granular Permission Matrix / Hierarchy Table */}
          <div className="border border-border rounded-lg overflow-hidden">
            {accessControlLoading ? (
              <div className="p-12 flex flex-col items-center justify-center gap-3 text-muted-foreground">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
                <p className="text-sm font-medium">Loading access permissions...</p>
              </div>
            ) : accessControlError ? (
              <div className="p-8 text-center space-y-3">
                <AlertCircle className="h-8 w-8 text-destructive mx-auto" />
                <p className="text-sm font-semibold text-destructive">
                  {getErrorMessage(rawAccessError)}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void refetchAccessControl()}
                >
                  <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                  Retry
                </Button>
              </div>
            ) : filteredMenus.length === 0 ? (
              <div className="p-12 text-center text-muted-foreground space-y-1">
                <p className="text-sm font-medium">
                  {normalizedSearch
                    ? 'No pages or menus match your search.'
                    : 'No permissions configured for this plan, user type and role.'}
                </p>
                {normalizedSearch && (
                  <Button
                    variant="link"
                    size="sm"
                    className="text-xs"
                    onClick={() => setSearchQuery('')}
                  >
                    Clear search filter
                  </Button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-muted/60 text-muted-foreground uppercase text-xs border-b border-border">
                    <tr>
                      <th className="py-3.5 px-4 font-semibold w-2/5">Page / Menu</th>
                      <th className="py-3.5 px-4 font-semibold text-center w-24">View</th>
                      <th className="py-3.5 px-4 font-semibold text-center w-24">Create</th>
                      <th className="py-3.5 px-4 font-semibold text-center w-24">Edit</th>
                      <th className="py-3.5 px-4 font-semibold text-center w-24">Delete</th>
                      <th className="py-3.5 px-4 font-semibold text-center w-24">Manage</th>
                      <th className="py-3.5 px-4 font-semibold text-center w-24">Export</th>
                      <th className="py-3.5 px-4 font-semibold text-center min-w-44">Other actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {filteredMenus.map((node) => renderNodeRow(node, 0))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Footer Action Buttons (Requirement 9 & 10) */}
          <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-border">
            <div className="text-xs text-muted-foreground">
              {isDirty ? (
                <span className="text-amber-500 font-medium flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-amber-500 animate-pulse" />
                  You have unsaved changes in this configuration
                </span>
              ) : (
                <span>All changes saved to backend</span>
              )}
            </div>

            <div className="flex items-center gap-3">
              <Button
                type="button"
                variant="outline"
                onClick={handleCancel}
                disabled={!isDirty || saveAccessMutation.isPending}
              >
                Cancel
              </Button>
              <Button
                type="button"
                onClick={() => saveAccessMutation.mutate()}
                disabled={
                  !isDirty ||
                  saveAccessMutation.isPending ||
                  !selectedPlan ||
                  !activeRole ||
                  accessControlLoading
                }
              >
                {saveAccessMutation.isPending ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Saving...
                  </>
                ) : (
                  'Save Access'
                )}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {selectedUserType === 'STAFF' && (
        <Card className="border-border shadow-sm">
          <CardHeader className="border-b border-border/50 pb-4">
            <CardTitle className="flex items-center gap-2 text-base font-semibold">
              <UserRound className="h-5 w-5 text-primary" />
              Staff access
            </CardTitle>
            <p className="text-sm text-muted-foreground">
              Search staff across your authorized salon scope and manage individual permissions.
            </p>
          </CardHeader>
          <CardContent className="space-y-4 pt-5">
            {!canViewStaff ? (
              <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
                You do not have permission to view staff in this salon.
              </p>
            ) : (
              <>
                <div className="grid gap-3 md:grid-cols-[minmax(16rem,1fr)_minmax(12rem,0.65fr)_minmax(10rem,0.5fr)_auto]">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      value={staffSearch}
                        onChange={(event) => {
                          setStaffSearch(event.target.value)
                          setStaffPage(1)
                        }}
                      placeholder="Search staff by name or email..."
                      aria-label="Search staff by name or email"
                      className="pl-9"
                    />
                  </div>
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button type="button" variant="outline" className="justify-between font-normal" disabled={staffRolesLoading}>
                        <span className="truncate">
                          {staffRoleFilter
                            ? staffRoles.find((role) => role.id === staffRoleFilter)?.name || 'Selected role'
                            : staffRolesLoading ? 'Loading roles...' : 'All roles'}
                        </span>
                        <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
                      <Command>
                        <CommandInput placeholder="Search roles..." />
                        <CommandList>
                          <CommandEmpty>{staffRolesLoading ? 'Loading roles...' : 'No roles found.'}</CommandEmpty>
                          <CommandGroup>
                            <CommandItem value="all roles" onSelect={() => { setStaffRoleFilter(''); setStaffPage(1) }}>
                              <Check className={`mr-2 h-4 w-4 ${staffRoleFilter ? 'opacity-0' : 'opacity-100'}`} />
                              All roles
                            </CommandItem>
                            {staffRoles.map((role) => (
                              <CommandItem key={role.id} value={`${role.name} ${role.description || ''}`} onSelect={() => { setStaffRoleFilter(role.id); setStaffPage(1) }}>
                                <Check className={`mr-2 h-4 w-4 ${staffRoleFilter === role.id ? 'opacity-100' : 'opacity-0'}`} />
                                <span className="min-w-0">
                                  <span className="block truncate">{role.name}</span>
                                  {role.description && <span className="block truncate text-xs text-muted-foreground">{role.description}</span>}
                                </span>
                              </CommandItem>
                            ))}
                          </CommandGroup>
                        </CommandList>
                      </Command>
                    </PopoverContent>
                  </Popover>
                  <Select value={staffStatusFilter} onValueChange={(value) => { setStaffStatusFilter(value as typeof staffStatusFilter); setStaffPage(1) }}>
                    <SelectTrigger aria-label="Filter staff by status">
                      <SelectValue placeholder="All statuses" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All statuses</SelectItem>
                      <SelectItem value="ACTIVE">Active</SelectItem>
                      <SelectItem value="INACTIVE">Inactive</SelectItem>
                    </SelectContent>
                  </Select>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setStaffSearch('')
                      setStaffRoleFilter('')
                      setStaffStatusFilter('all')
                      setStaffPage(1)
                    }}
                    disabled={!staffSearch && !staffRoleFilter && staffStatusFilter === 'all'}
                  >
                    <X className="mr-2 h-4 w-4" />
                    Clear filters
                  </Button>
                </div>

                {staffRolesError && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
                    <span>Unable to load staff roles.</span>
                    <Button type="button" variant="outline" size="sm" onClick={() => void refetchStaffRoles()}>Retry</Button>
                  </div>
                )}

                <div className="overflow-x-auto rounded-lg border">
                  <table className="w-full min-w-[700px] text-left text-sm">
                    <thead className="border-b bg-muted/50 text-xs uppercase text-muted-foreground">
                      <tr>
                        <th className="px-4 py-3 font-semibold">Staff member</th>
                        <th className="px-4 py-3 font-semibold">Email</th>
                        <th className="px-4 py-3 font-semibold">Assigned role</th>
                        <th className="px-4 py-3 font-semibold">Status</th>
                        <th className="px-4 py-3 text-right font-semibold">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {staffPageQuery.isLoading ? (
                        Array.from({ length: 5 }, (_, index) => (
                          <tr key={index} aria-hidden="true">
                            {Array.from({ length: 5 }, (_, cell) => (
                              <td key={cell} className="px-4 py-4">
                                <div className="h-4 animate-pulse rounded bg-muted" />
                              </td>
                            ))}
                          </tr>
                        ))
                      ) : staffPageQuery.isError ? (
                        <tr>
                          <td colSpan={5} className="px-4 py-10 text-center">
                            <p role="alert" className="mb-3 text-sm text-destructive">
                              {getErrorMessage(staffPageQuery.error)}
                            </p>
                            <Button type="button" variant="outline" size="sm" onClick={() => void staffPageQuery.refetch()}>
                              <RotateCcw className="mr-2 h-4 w-4" />
                              Retry
                            </Button>
                          </td>
                        </tr>
                      ) : (staffPageQuery.data?.items || []).length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-4 py-12 text-center">
                            <UserRound className="mx-auto mb-2 h-8 w-8 text-muted-foreground" />
                            <p className="font-medium">No staff members found</p>
                            <p className="mt-1 text-sm text-muted-foreground">Try changing or clearing the search filters.</p>
                          </td>
                        </tr>
                      ) : (
                        (staffPageQuery.data?.items || []).map((staff) => {
                          const staffName = [staff.user?.firstName, staff.user?.lastName].filter(Boolean).join(' ').trim() || 'Unnamed staff'
                          const email = staff.user?.email?.trim() || '—'
                          const roleName = staff.staffRole?.name || staff.designation || staff.role || 'Unassigned'
                          return (
                            <tr key={staff.id} className="hover:bg-muted/30">
                              <td className="px-4 py-3 font-medium">{staffName}</td>
                              <td className="px-4 py-3">
                                {email === '—' ? email : (
                                  <a className="inline-flex items-center gap-1.5 text-primary hover:underline" href={`mailto:${email}`}>
                                    <Mail className="h-3.5 w-3.5" />
                                    {email}
                                  </a>
                                )}
                              </td>
                              <td className="px-4 py-3">{roleName}</td>
                              <td className="px-4 py-3">
                                <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${staff.isActive ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400' : 'bg-muted text-muted-foreground'}`}>
                                  {staff.isActive ? 'Active' : 'Inactive'}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-right">
                                {canManageStaffPermissions && (
                                  <Button type="button" variant="outline" size="sm" onClick={() => { setSelectedDirectPermissionIds(null); setSelectedStaff(staff) }}>
                                    Manage permissions
                                  </Button>
                                )}
                              </td>
                            </tr>
                          )
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                {staffPageQuery.data && (
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-sm text-muted-foreground">
                      Showing {staffPageQuery.data.items.length} of {staffPageQuery.data.pagination.total} staff members
                    </p>
                    <div className="flex items-center gap-2 self-end sm:self-auto">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setStaffPage((page) => Math.max(page - 1, 1))}
                        disabled={!staffPageQuery.data.pagination.hasPreviousPage || staffPageQuery.isFetching}
                      >
                        <ChevronLeft className="mr-1 h-4 w-4" />
                        Previous
                      </Button>
                      <span className="min-w-20 text-center text-sm text-muted-foreground">
                        Page {staffPageQuery.data.pagination.page} of {staffPageQuery.data.pagination.totalPages}
                      </span>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setStaffPage((page) => page + 1)}
                        disabled={!staffPageQuery.data.pagination.hasNextPage || staffPageQuery.isFetching}
                      >
                        Next
                        <ChevronRight className="ml-1 h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>
      )}

      {/* Vendor Role Assignment Card (Preserved from existing UI) */}
      {can('access-control.assign') && vendors.length > 0 && (
        <Card className="border-border">
          <CardHeader>
            <CardTitle className="text-base font-semibold">Assign a vendor role</CardTitle>
            <p className="text-xs text-muted-foreground">
              Only roles compatible with the vendor's active subscription are returned by the backend.
            </p>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-3">
            <Select
              value={selectedVendor}
              onValueChange={(value) => {
                setSelectedVendor(value)
                setSelectedVendorRole('')
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder={usersLoading ? 'Loading vendors...' : 'Select vendor'} />
              </SelectTrigger>
              <SelectContent>
                {vendors.map((vendor) => (
                  <SelectItem key={String(vendor.id)} value={String(vendor.id)}>
                    {String(vendor.firstName ?? vendor.name ?? vendor.email ?? vendor.id)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {selectedVendor && (vendorRolesLoading || vendorRoles.length > 0) && (
              <Select
                value={selectedVendorRole}
                onValueChange={setSelectedVendorRole}
                disabled={vendorRolesLoading}
              >
                <SelectTrigger>
                  <SelectValue
                    placeholder={vendorRolesLoading ? 'Loading compatible roles...' : 'Select role'}
                  />
                </SelectTrigger>
                <SelectContent>
                  {vendorRoles.map((role) => (
                    <SelectItem key={role.id} value={role.id}>
                      {role.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}

            <Button
              type="button"
              disabled={!selectedVendor || !selectedVendorRole || assignRoleMutation.isPending}
              onClick={() => assignRoleMutation.mutate()}
            >
              {assignRoleMutation.isPending ? 'Assigning...' : 'Assign role'}
            </Button>
          </CardContent>
        </Card>
      )}

      <Dialog
        open={Boolean(selectedStaff)}
        onOpenChange={(open) => {
          if (!open && !saveStaffPermissionsMutation.isPending) {
            setSelectedStaff(null)
            setSelectedDirectPermissionIds(null)
          }
        }}
      >
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle>Manage staff permissions</DialogTitle>
            <DialogDescription>
              {selectedStaff
                ? `${[selectedStaff.user?.firstName, selectedStaff.user?.lastName].filter(Boolean).join(' ') || 'Staff member'} · ${selectedStaff.user?.email || 'No email'}`
                : 'Review and update permissions for this staff member.'}
            </DialogDescription>
          </DialogHeader>

          {selectedStaff && (
            <div className="space-y-4">
              <div className="rounded-lg border bg-muted/30 p-3 text-sm">
                <span className="text-muted-foreground">Assigned role: </span>
                <span className="font-medium">{selectedStaff.staffRole?.name || selectedStaff.designation || selectedStaff.role || 'Unassigned'}</span>
                <p className="mt-1 text-xs text-muted-foreground">
                  The role provides inherited access. Changes below replace only this staff member&apos;s direct permissions.
                </p>
              </div>

              {managedPermissionsQuery.isLoading || permissionCatalogQuery.isLoading ? (
                <div className="flex items-center justify-center gap-2 rounded-lg border p-10 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Loading current permissions...
                </div>
              ) : managedPermissionsQuery.isError || permissionCatalogQuery.isError ? (
                <div className="space-y-3 rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm">
                  <p role="alert" className="text-destructive">
                    Unable to load this staff member&apos;s permissions. No changes have been applied.
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      void managedPermissionsQuery.refetch()
                      void permissionCatalogQuery.refetch()
                    }}
                  >
                    <RotateCcw className="mr-2 h-4 w-4" />
                    Retry
                  </Button>
                </div>
              ) : (
                <>
                  <div className="max-h-[50vh] overflow-y-auto rounded-lg border p-4">
                    <h3 className="mb-1 text-sm font-semibold">Direct permissions</h3>
                    <p className="mb-4 text-xs text-muted-foreground">
                      Select the individual permissions to grant. Role permissions remain inherited and are not changed here.
                    </p>
                    <PermissionMatrix
                      permissions={(permissionCatalogQuery.data || []) as Permission[]}
                      selectedIds={activeDirectPermissionIds}
                      onChange={setSelectedDirectPermissionIds}
                      disabled={saveStaffPermissionsMutation.isPending}
                    />
                  </div>
                  <details className="rounded-lg border px-3 py-2">
                    <summary className="cursor-pointer text-sm font-medium">
                      Effective permissions ({managedPermissionsQuery.data?.effective.length || 0})
                    </summary>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {(managedPermissionsQuery.data?.effective || []).length === 0 ? (
                        <span className="text-sm text-muted-foreground">No effective permissions reported.</span>
                      ) : managedPermissionsQuery.data?.effective.map((action) => (
                        <span key={action} className="rounded bg-muted px-2 py-1 font-mono text-xs">{action}</span>
                      ))}
                    </div>
                  </details>
                </>
              )}
            </div>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setSelectedStaff(null)}
              disabled={saveStaffPermissionsMutation.isPending}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={() => saveStaffPermissionsMutation.mutate()}
              disabled={
                !selectedStaff ||
                managedPermissionsQuery.isLoading ||
                managedPermissionsQuery.isError ||
                permissionCatalogQuery.isLoading ||
                permissionCatalogQuery.isError ||
                saveStaffPermissionsMutation.isPending
              }
            >
              {saveStaffPermissionsMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {saveStaffPermissionsMutation.isPending ? 'Saving...' : 'Save permissions'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Menu Modal (Create/Edit Page or Menu) */}
      {menuModalState.isOpen && (
        <MenuModal
          onClose={() => setMenuModalState({ isOpen: false, menuToEdit: null })}
          menuToEdit={menuModalState.menuToEdit}
          menus={allMenus}
        />
      )}
    </div>
  )
}

function MenuModal({
  onClose,
  menuToEdit,
  menus,
}: {
  onClose: () => void
  menuToEdit: Menu | null
  menus: Menu[]
}) {
  const [label, setLabel] = useState(menuToEdit?.label || '')
  const [path, setPath] = useState(menuToEdit?.path || '')
  const [icon, setIcon] = useState(menuToEdit?.icon || 'LayoutDashboard')
  const [parentId, setParentId] = useState<string>(menuToEdit?.parentId || 'none')
  const [showInSidebar, setShowInSidebar] = useState<boolean>(
    menuToEdit?.showInSidebar !== false
  )
  const [openIconSelect, setOpenIconSelect] = useState(false)
  const queryClient = useQueryClient()

  const saveMutation = useMutation({
    mutationFn: (data: MenuPayload) =>
      menuToEdit
        ? rbacService.updateMenu(menuToEdit.id, data)
        : rbacService.createMenu(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sidebar-menus'] })
      queryClient.invalidateQueries({ queryKey: ['authorized-menus'] })
      queryClient.invalidateQueries({ queryKey: ['all-menus'] })
      queryClient.invalidateQueries({ queryKey: ['access-control'] })
      onClose()
    },
    onError: (error) => toast.error(rbacErrorMessage(error)),
  })

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-card p-6 rounded-xl shadow-2xl w-full max-w-md animate-in zoom-in-95 duration-200 border border-border">
        <h2 className="text-xl font-bold mb-6 text-foreground">
          {menuToEdit ? 'Edit Menu' : 'Create New Menu'}
        </h2>
        <div className="space-y-4">
          <div>
            <label className="text-sm font-medium mb-1 block">Menu Label</label>
            <Input
              value={label}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setLabel(e.target.value)}
              placeholder="e.g. Finance"
            />
          </div>
          <div>
            <label className="text-sm font-medium mb-1 block">Path (URL)</label>
            <Input
              value={path}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setPath(e.target.value)}
              placeholder="e.g. /finance"
            />
          </div>

          <div>
            <label className="text-sm font-medium mb-1 block">Parent Menu (Optional)</label>
            <select
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              value={parentId}
              onChange={(e) => setParentId(e.target.value)}
              disabled={Boolean(menuToEdit?.children?.length)}
            >
              <option value="none">No Parent (Top Level)</option>
              {menus.map((m) => {
                if (m.id === menuToEdit?.id) return null
                return (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                )
              })}
            </select>
          </div>

          <div>
            <label className="text-sm font-medium mb-1 block">Icon</label>
            <Popover open={openIconSelect} onOpenChange={setOpenIconSelect}>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  role="combobox"
                  aria-expanded={openIconSelect}
                  className="w-full justify-between"
                >
                  <div className="flex items-center gap-2">
                    <DynamicIcon name={icon} className="h-4 w-4 text-primary" />
                    {icon}
                  </div>
                  <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-full max-w-sm p-0 h-[300px] flex flex-col">
                <Command>
                  <CommandInput placeholder="Search icons..." />
                  <CommandList className="flex-1 overflow-y-auto">
                    <CommandEmpty>No icons found.</CommandEmpty>
                    <CommandGroup>
                      {ICONS.map((iconName) => (
                        <CommandItem
                          key={iconName}
                          value={iconName}
                          onSelect={() => {
                            setIcon(iconName)
                            setOpenIconSelect(false)
                          }}
                        >
                          <div className="flex items-center gap-2">
                            <DynamicIcon name={iconName} className="h-4 w-4" />
                            {iconName}
                          </div>
                          <Check
                            className={`ml-auto h-4 w-4 ${
                              icon === iconName ? 'opacity-100' : 'opacity-0'
                            }`}
                          />
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  </CommandList>
                </Command>
              </PopoverContent>
            </Popover>
          </div>

          <label className="flex items-center gap-2 text-sm font-medium">
            <Checkbox
              checked={showInSidebar}
              onCheckedChange={(checked) => setShowInSidebar(checked === true)}
            />
            Show in Navbar / Sidebar
          </label>

          <div className="flex justify-end gap-3 pt-6">
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button
              onClick={() =>
                saveMutation.mutate({
                  label,
                  path,
                  icon,
                  parentId: parentId === 'none' ? null : parentId,
                  showInSidebar,
                })
              }
              disabled={saveMutation.isPending || !label}
              className="min-w-[120px]"
            >
              {saveMutation.isPending ? 'Saving...' : 'Save Menu'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
