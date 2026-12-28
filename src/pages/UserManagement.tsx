import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Search, UserPlus, Users } from 'lucide-react'
import { toast } from 'sonner'
import { usePermissionContext } from '@/components/PermissionGuard'
import { PermissionMatrix } from '@/components/permissions/PermissionMatrix'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { adminService } from '@/services/admin.service'
import { rbacErrorMessage, rbacService, type Permission } from '@/services/rbac.service'
import { userApi, userService, type ManagedUser } from '@/services/user.service'

const createFormSchema = (editing: boolean) => z.object({
  firstName: z.string().trim().min(1, 'First name is required'),
  lastName: z.string().trim().optional(),
  email: z.string().trim().email('Enter a valid email address'),
  phone: z.string().trim().min(5, 'Enter a valid phone number'),
  countryCode: z.string().trim().min(1, 'Country code is required'),
  password: z.string(),
  confirmPassword: z.string(),
  userType: z.enum(['ADMIN', 'VENDOR', 'STAFF']),
  roleId: z.string().min(1, 'Select a role'),
  salonId: z.string().optional(),
}).superRefine((values, context) => {
  if (!values.salonId && values.userType !== 'ADMIN') {
    context.addIssue({ code: 'custom', path: ['salonId'], message: 'Select a salon' })
  }
  if (!values.password && !values.confirmPassword) {
    if (!editing) {
      context.addIssue({ code: 'custom', path: ['password'], message: 'Password is required' })
      context.addIssue({ code: 'custom', path: ['confirmPassword'], message: 'Please confirm the password' })
    }
    return
  }
  if (values.password.length < 8) {
    context.addIssue({ code: 'custom', path: ['password'], message: 'Password must contain at least 8 characters' })
  }
  if (values.password !== values.confirmPassword) {
    context.addIssue({ code: 'custom', path: ['confirmPassword'], message: 'Passwords do not match' })
  }
})

type UserFormValues = z.infer<ReturnType<typeof createFormSchema>>
type LocationOption = { id: string; name: string; parentId?: string }

const userError = (error: unknown) => rbacErrorMessage(error)
const statusLabel = (user: ManagedUser) => user.status || (user.isActive === false ? 'Inactive' : 'Active')
const userRole = (user: ManagedUser) => {
  const roles = Array.isArray(user.roles) ? user.roles : user.role ? [user.role] : []
  return roles.map((role) => typeof role === 'string' ? role : role.name || '').filter(Boolean).join(', ') || '—'
}
const hasUserRole = (user: ManagedUser, expectedRole: string) => {
  const roles = Array.isArray(user.roles) ? user.roles : user.role ? [user.role] : []
  return roles.some((role) => (typeof role === 'string' ? role : role.name || '').toUpperCase() === expectedRole)
}
const permissionList = (...sources: unknown[]) => [...new Set(sources.flatMap((source) => Array.isArray(source)
  ? source.filter((item): item is string => typeof item === 'string')
  : []))]

function locationOptions(value: unknown): LocationOption[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    if (!item || typeof item !== 'object') return []
    const record = item as Record<string, unknown>
    const id = String(record.id ?? record.salonId ?? record.branchId ?? '')
    const name = String(record.name ?? record.label ?? '')
    return id && name ? [{ id, name, parentId: record.parentId || record.parent_id ? String(record.parentId ?? record.parent_id) : undefined }] : []
  })
}

function FieldError({ children }: { children?: string }) {
  return children ? <p className="text-xs text-destructive">{children}</p> : null
}

export function UserListPage() {
  const [search, setSearch] = useState('')
  const { hasPermission, hasRole } = usePermissionContext()
  const canViewUsers = hasPermission('users.view') || hasRole('ADMIN') || hasRole('SUPER_ADMIN')
  const canCreateUsers = hasPermission('users.create') || hasRole('ADMIN') || hasRole('SUPER_ADMIN')
  const canUpdateUsers = hasPermission('users.update') || hasRole('ADMIN') || hasRole('SUPER_ADMIN')
  const { data: users = [], isLoading, isError, error, refetch } = useQuery({
    queryKey: ['managed-users', search],
    queryFn: () => userApi.getUsers({ search, limit: 100, page: 1 }),
  })

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 p-4 sm:p-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold">Users &amp; Access</h1>
          <p className="text-sm text-muted-foreground">Manage user roles, permissions, and salon assignments.</p>
        </div>
        {canCreateUsers && <Button asChild><Link to="/users/create"><UserPlus className="mr-2 h-4 w-4" />Create user</Link></Button>}
      </div>

      <Card>
        <CardHeader className="gap-4 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle className="flex items-center gap-2 text-base"><Users className="h-4 w-4" />Users</CardTitle>
          <div className="flex gap-2">
            <div className="relative w-full sm:w-72">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input className="pl-9" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name, email, phone" />
            </div>
            <Button variant="outline" onClick={() => void refetch()} disabled={isLoading}>Refresh</Button>
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? <p className="py-8 text-center text-sm text-muted-foreground">Loading users...</p> : null}
          {isError ? <div className="py-8 text-center"><p className="text-sm text-destructive">{userError(error)}</p><Button className="mt-3" variant="outline" onClick={() => void refetch()}>Try again</Button></div> : null}
          {!isLoading && !isError && users.length === 0 ? <p className="py-10 text-center text-sm text-muted-foreground">No users found.</p> : null}
          {!isLoading && !isError && users.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-left text-sm">
                <thead><tr className="border-b text-muted-foreground">
                  {['Name', 'Email', 'Phone', 'Role', 'Salon', 'Branch', 'Status', 'Created at', 'Actions'].map((heading) => <th key={heading} className="px-3 py-3 font-medium">{heading}</th>)}
                </tr></thead>
                <tbody>
                  {users.map((user) => {
                    const branches = user.branches?.map((branch) => branch.name).join(', ')
                    const salon = user.salon?.name || String(user.salonName || '—')
                    return <tr className="border-b last:border-0" key={user.id}>
                      <td className="px-3 py-3 font-medium">{`${user.firstName} ${user.lastName || ''}`.trim()}</td>
                      <td className="px-3 py-3">{user.email}</td>
                      <td className="px-3 py-3">{user.phone || '—'}</td>
                      <td className="px-3 py-3">{userRole(user)}</td>
                      <td className="px-3 py-3">{salon}</td>
                      <td className="px-3 py-3">{branches || '—'}</td>
                      <td className="px-3 py-3"><Badge variant={statusLabel(user).toLowerCase() === 'active' ? 'default' : 'secondary'}>{statusLabel(user)}</Badge></td>
                      <td className="px-3 py-3">{user.createdAt ? new Date(user.createdAt).toLocaleDateString() : '—'}</td>
                      <td className="px-3 py-3">
                        <div className="flex gap-2">
                          {canViewUsers && <Button variant="outline" size="sm" asChild><Link to={`/users/${user.id}`}>View</Link></Button>}
                          {canUpdateUsers && <Button variant="ghost" size="sm" asChild><Link to={`/users/${user.id}/edit`}>Edit</Link></Button>}
                        </div>
                      </td>
                    </tr>
                  })}
                </tbody>
              </table>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  )
}

export function UserFormPage() {
  const { id } = useParams()
  const editing = Boolean(id)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { user: currentUser, hasRole, refreshPermissions } = usePermissionContext()
  const isVendor = hasRole('VENDOR') && !hasRole('ADMIN') && !hasRole('SUPER_ADMIN')
  const [selectedBranchIds, setSelectedBranchIds] = useState<string[]>([])
  const [selectedPermissionIds, setSelectedPermissionIds] = useState<string[]>([])
  const form = useForm<UserFormValues>({
    resolver: zodResolver(createFormSchema(editing)),
    defaultValues: {
      firstName: '', lastName: '', email: '', phone: '', countryCode: '+91',
      password: '', confirmPassword: '', userType: isVendor ? 'STAFF' : 'VENDOR', roleId: '', salonId: '',
    },
  })
  const userType = form.watch('userType')
  const salonId = form.watch('salonId')

  const { data: existingUser, isLoading: userLoading, isError: userErrorState } = useQuery({
    queryKey: ['managed-user', id],
    queryFn: () => userApi.getUser(id as string),
    enabled: editing,
  })
  const { data: roles = [], isLoading: rolesLoading, isError: rolesError } = useQuery({
    queryKey: ['user-form-roles', userType, isVendor],
    queryFn: () => rbacService.getRoles(userType),
  })
  const { data: permissions = [], isLoading: permissionsLoading, isError: permissionsError } = useQuery({
    queryKey: ['rbac-permissions'],
    queryFn: rbacService.getPermissions,
  })
  const { data: salons = [], isLoading: salonsLoading, isError: salonsError } = useQuery({
    queryKey: ['user-form-salons', hasRole('ADMIN'), currentUser?.id],
    queryFn: async () => {
      if (hasRole('ADMIN') || hasRole('SUPER_ADMIN')) {
        const response = await adminService.getAllSalons({ limit: 100, filter: 'only_head_offices' })
        return locationOptions(response?.salons)
      }
      return locationOptions(await userService.getAllMySalons())
    },
  })
  const { data: branches = [], isLoading: branchesLoading, isError: branchesError } = useQuery({
    queryKey: ['user-form-branches', salonId, hasRole('ADMIN'), currentUser?.id],
    queryFn: async () => {
      if (!salonId) return []
      if (hasRole('ADMIN') || hasRole('SUPER_ADMIN')) {
        const response = await adminService.getAllSalons({ limit: 100, filter: 'only_branches', parentId: salonId })
        return locationOptions(response?.salons)
      }
      return locationOptions(await userService.getAllMySalons()).filter((branch) => branch.parentId === salonId)
    },
    enabled: Boolean(salonId),
  })

  useEffect(() => {
    if (!existingUser) return
    const role = Array.isArray(existingUser.roles) ? existingUser.roles[0] : existingUser.role
    const roleName = typeof role === 'string' ? role : role?.name
    const inferredType = roleName?.toUpperCase().includes('STAFF') ? 'STAFF' : roleName?.toUpperCase().includes('ADMIN') ? 'ADMIN' : 'VENDOR'
    form.reset({
      firstName: existingUser.firstName || '',
      lastName: existingUser.lastName || '',
      email: existingUser.email || '',
      phone: existingUser.phone || '',
      countryCode: existingUser.countryCode || '+91',
      password: '',
      confirmPassword: '',
      userType: inferredType,
      roleId: String(existingUser.roleId || (typeof existingUser.role === 'object' ? existingUser.role?.id : '') || ''),
      salonId: existingUser.salonId || existingUser.salon?.id || '',
    })
    setSelectedBranchIds(existingUser.branchIds || existingUser.branches?.map((branch) => branch.id) || [])
    const directPermissionIds = existingUser.directPermissionIds
    setSelectedPermissionIds(Array.isArray(directPermissionIds) ? directPermissionIds.filter((permissionId): permissionId is string => typeof permissionId === 'string') : [])
  }, [existingUser, form])

  useEffect(() => {
    if (userType !== 'ADMIN' && roles.length && !roles.some((role) => role.id === form.getValues('roleId'))) {
      form.setValue('roleId', '')
    }
  }, [form, roles, userType])

  const mutation = useMutation({
    mutationFn: async (values: UserFormValues) => {
      const permissionIds = selectedPermissionIds.filter((permissionId) => permissions.some((permission) => permission.id === permissionId))
      const payload = {
        firstName: values.firstName.trim(),
        lastName: values.lastName?.trim() || '',
        email: values.email.trim().toLowerCase(),
        phone: values.phone.trim(),
        countryCode: values.countryCode.trim(),
        userType: values.userType,
        roleId: values.roleId,
        salonId: values.salonId || null,
        branchIds: values.salonId
          ? selectedBranchIds.filter((branchId) => branches.some((branch) => branch.id === branchId))
          : [],
        permissionIds,
        ...(values.password ? { password: values.password } : {}),
      }
      if (editing && id) return userApi.updateUser(id, payload)
      return userApi.createUser(payload)
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['managed-users'] })
      await queryClient.invalidateQueries({ queryKey: ['managed-user', id] })
      await queryClient.invalidateQueries({ queryKey: ['access-control'] })
      await refreshPermissions()
      toast.success(editing ? 'User updated successfully.' : 'User created successfully.')
      navigate(editing && id ? `/users/${id}` : '/users')
    },
    onError: (error) => toast.error(userError(error)),
  })

  const roleOptions = useMemo(() => roles.filter((role) => {
    const name = role.name.toUpperCase()
    return !isVendor || (!name.includes('ADMIN') && !name.includes('SUPER_ADMIN'))
  }), [isVendor, roles])
  const submit = form.handleSubmit((values) => mutation.mutate(values))

  if (editing && userLoading) return <div className="p-8 text-center text-muted-foreground">Loading user...</div>
  if (editing && userErrorState) return <div className="p-8 text-center text-destructive">Unable to load this user. Please retry.</div>

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 p-4 sm:p-6">
      <div><h1 className="text-2xl font-semibold">{editing ? 'Edit user' : 'Create user'}</h1><p className="text-sm text-muted-foreground">Set account details, role, permissions, and location access.</p></div>
      {(rolesError || permissionsError || salonsError || branchesError) && <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">Unable to load role, permission, or salon options. Refresh the page and try again.</p>}
      <form onSubmit={(event) => { void submit(event) }} className="space-y-6">
        <Card><CardHeader><CardTitle className="text-base">Account details</CardTitle></CardHeader><CardContent className="grid gap-4 sm:grid-cols-2">
          {([
            ['firstName', 'First name', 'text'],
            ['lastName', 'Last name', 'text'],
            ['email', 'Email', 'email'],
            ['phone', 'Phone', 'tel'],
            ['countryCode', 'Country code', 'text'],
            ['password', editing ? 'New password (optional)' : 'Password', 'password'],
            ['confirmPassword', editing ? 'Confirm new password' : 'Confirm password', 'password'],
          ] as const).map(([name, label, type]) => (
            <div className="space-y-2" key={name}>
              <Label htmlFor={name}>{label}{(!editing || !['password', 'confirmPassword'].includes(name)) && name !== 'lastName' ? ' *' : ''}</Label>
              <Input id={name} type={type} autoComplete={name === 'password' ? 'new-password' : undefined} {...form.register(name)} aria-invalid={Boolean(form.formState.errors[name])} />
              <FieldError>{form.formState.errors[name]?.message}</FieldError>
            </div>
          ))}
        </CardContent></Card>
        <Card><CardHeader><CardTitle className="text-base">Role and salon assignment</CardTitle></CardHeader><CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2"><Label htmlFor="userType">User type *</Label>
            <select id="userType" className="h-10 w-full rounded-md border bg-background px-3 text-sm" disabled={isVendor} {...form.register('userType')}>
              {(isVendor ? ['STAFF', 'VENDOR'] : ['ADMIN', 'VENDOR', 'STAFF']).map((type) => <option key={type} value={type}>{type}</option>)}
            </select>
          </div>
          <div className="space-y-2"><Label htmlFor="roleId">Role *</Label>
            <select id="roleId" className="h-10 w-full rounded-md border bg-background px-3 text-sm" disabled={rolesLoading || roleOptions.length === 0} {...form.register('roleId')}>
              <option value="">{rolesLoading ? 'Loading roles...' : 'Select a role'}</option>
              {roleOptions.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}
            </select>
            <FieldError>{form.formState.errors.roleId?.message}</FieldError>
            {!rolesLoading && roleOptions.length === 0 && <FieldError>No roles are available for this user type.</FieldError>}
          </div>
          <div className="space-y-2 sm:col-span-2"><Label htmlFor="salonId">Salon{userType === 'ADMIN' ? '' : ' *'}</Label>
            <select id="salonId" className="h-10 w-full rounded-md border bg-background px-3 text-sm" disabled={salonsLoading || salons.length === 0} {...form.register('salonId', { onChange: () => setSelectedBranchIds([]) })}>
              <option value="">{salonsLoading ? 'Loading salons...' : 'Select a salon'}</option>
              {salons.map((salon) => <option key={salon.id} value={salon.id}>{salon.name}</option>)}
            </select>
            <FieldError>{form.formState.errors.salonId?.message}</FieldError>
          </div>
          {salonId && <fieldset className="space-y-2 sm:col-span-2"><legend className="text-sm font-medium">Branches</legend>
            {branchesLoading ? <p className="text-sm text-muted-foreground">Loading branches...</p> : branches.length ? <div className="grid gap-2 sm:grid-cols-2">
              {branches.map((branch) => <label key={branch.id} className="flex items-center gap-2 rounded-md border p-3 text-sm">
                <input type="checkbox" className="h-4 w-4 accent-primary" checked={selectedBranchIds.includes(branch.id)} onChange={(event) => setSelectedBranchIds((selected) => event.target.checked ? [...new Set([...selected, branch.id])] : selected.filter((branchId) => branchId !== branch.id))} />
                {branch.name}
              </label>)}
            </div> : <p className="text-sm text-muted-foreground">No branches are available for this salon.</p>}
          </fieldset>}
        </CardContent></Card>
        <Card><CardHeader><CardTitle className="text-base">Direct permissions</CardTitle></CardHeader><CardContent>
          {permissionsLoading ? <p className="text-sm text-muted-foreground">Loading permissions...</p> : <PermissionMatrix permissions={permissions as Permission[]} selectedIds={selectedPermissionIds} onChange={setSelectedPermissionIds} disabled={mutation.isPending} />}
        </CardContent></Card>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={() => navigate('/users')}>Cancel</Button>
          <Button type="submit" disabled={mutation.isPending || rolesLoading || permissionsLoading || branchesLoading || (userType !== 'ADMIN' && salonsLoading)}>{mutation.isPending ? 'Saving...' : editing ? 'Save changes' : 'Create user'}</Button>
        </div>
      </form>
    </div>
  )
}

export function UserDetailPage() {
  const { id = '' } = useParams()
  const queryClient = useQueryClient()
  const { hasPermission, hasRole, refreshPermissions } = usePermissionContext()
  const [confirmAiRevoke, setConfirmAiRevoke] = useState(false)
  const { data: user, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['managed-user', id],
    queryFn: () => userApi.getUser(id),
    enabled: Boolean(id),
  })
  const isAdminActor = hasRole('ADMIN') || hasRole('SUPER_ADMIN')
  const isVendorAccount = Boolean(user && hasUserRole(user, 'VENDOR'))
  const {
    data: vendorAiImageAccess,
    isLoading: vendorAiAccessLoading,
    isError: vendorAiAccessError,
    error: vendorAiAccessErrorDetails,
    refetch: refetchVendorAiAccess,
  } = useQuery({
    queryKey: ['vendor-ai-image-access', id],
    queryFn: () => userApi.getVendorAiImageAccess(id),
    enabled: Boolean(id && isAdminActor && isVendorAccount),
  })
  const updateVendorAiAccess = useMutation({
    mutationFn: (enabled: boolean) => userApi.setVendorAiImageAccess(id, enabled),
    onSuccess: async (result) => {
      await queryClient.setQueryData(['vendor-ai-image-access', id], result)
      await queryClient.invalidateQueries({ queryKey: ['managed-user', id] })
      toast.success(`AI image generation ${result.enabled ? 'enabled' : 'disabled'} for this Vendor.`)
    },
    onError: (mutationError) => toast.error(userError(mutationError)),
  })
  const updateStatus = useMutation({
    mutationFn: (status: string) => userApi.updateUserStatus(id, status),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['managed-user', id] })
      await queryClient.invalidateQueries({ queryKey: ['managed-users'] })
      await refreshPermissions()
      toast.success('User status updated.')
    },
    onError: (mutationError) => toast.error(userError(mutationError)),
  })
  const resetPassword = useMutation({
    mutationFn: () => userApi.resetPassword(id),
    onSuccess: () => toast.success('Password reset request completed.'),
    onError: (mutationError) => toast.error(userError(mutationError)),
  })

  if (isLoading) return <div className="p-8 text-center text-muted-foreground">Loading user...</div>
  if (isError || !user) return <div className="space-y-3 p-8 text-center"><p className="text-sm text-destructive">{userError(error)}</p><Button variant="outline" onClick={() => void refetch()}>Try again</Button></div>

  const direct = permissionList(user.directPermissions, user.permissions)
  const inherited = permissionList(user.inheritedPermissions)
  const effective = permissionList(user.effectivePermissions, direct, inherited)
  const active = statusLabel(user).toLowerCase() === 'active'

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 p-4 sm:p-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div><h1 className="text-2xl font-semibold">{`${user.firstName} ${user.lastName || ''}`.trim()}</h1><p className="text-sm text-muted-foreground">{user.email}</p></div>
        <div className="flex flex-wrap gap-2">
          {(hasPermission('users.update') || isAdminActor) && <Button variant="outline" asChild><Link to={`/users/${id}/edit`}>Edit user</Link></Button>}
          {hasPermission('users.reset-password') && <Button variant="outline" disabled={resetPassword.isPending} onClick={() => resetPassword.mutate()}>Reset password</Button>}
          {(hasPermission('users.update') || isAdminActor) && <Button variant={active ? 'destructive' : 'default'} disabled={updateStatus.isPending} onClick={() => updateStatus.mutate(active ? 'INACTIVE' : 'ACTIVE')}>{active ? 'Deactivate' : 'Activate'}</Button>}
        </div>
      </div>
      {isAdminActor && isVendorAccount && <Card>
        <CardHeader><CardTitle className="text-base">Vendor feature access</CardTitle></CardHeader>
        <CardContent className="space-y-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-medium">Manual Image Upload</p>
              <p className="text-sm text-muted-foreground">Available independently of AI access.</p>
            </div>
            <Badge>Enabled</Badge>
          </div>
          <div className="flex flex-col gap-4 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-medium">AI Image Generation</p>
              <p className="text-sm text-muted-foreground">Allow this Vendor to generate new images for services and combos.</p>
            </div>
            <div className="flex items-center gap-3">
              {vendorAiAccessLoading ? <span className="text-sm text-muted-foreground">Loading access...</span> : (
                <>
                  <span className="text-sm text-muted-foreground">{vendorAiImageAccess?.enabled ? 'Enabled' : 'Disabled'}</span>
                  <Switch
                    checked={vendorAiImageAccess?.enabled ?? false}
                    disabled={!vendorAiImageAccess || updateVendorAiAccess.isPending}
                    aria-label="AI Image Generation access"
                    onCheckedChange={(enabled) => {
                      if (enabled) updateVendorAiAccess.mutate(true)
                      else setConfirmAiRevoke(true)
                    }}
                  />
                  {updateVendorAiAccess.isPending && <span className="text-sm text-muted-foreground">Saving...</span>}
                </>
              )}
            </div>
          </div>
          {vendorAiAccessError && <div role="alert" className="flex flex-col gap-2 text-sm text-destructive sm:flex-row sm:items-center sm:justify-between">
            <span>{userError(vendorAiAccessErrorDetails)}</span>
            <Button type="button" size="sm" variant="outline" onClick={() => void refetchVendorAiAccess()}>Retry</Button>
          </div>}
        </CardContent>
      </Card>}
      <Tabs defaultValue="profile">
        <TabsList className="h-auto w-full flex-wrap justify-start">
          {['profile', 'role', 'permissions', 'salon', 'activity', 'status'].map((tab) => <TabsTrigger key={tab} value={tab} className="capitalize">{tab === 'salon' ? 'Salon & Branch' : tab}</TabsTrigger>)}
        </TabsList>
        <TabsContent value="profile"><Card><CardHeader><CardTitle className="text-base">Profile</CardTitle></CardHeader><CardContent className="grid gap-4 sm:grid-cols-2">
          <Detail label="Name" value={`${user.firstName} ${user.lastName || ''}`.trim()} /><Detail label="Email" value={user.email} /><Detail label="Phone" value={`${user.countryCode || ''} ${user.phone || ''}`.trim()} /><Detail label="Role" value={userRole(user)} />
        </CardContent></Card></TabsContent>
        <TabsContent value="role"><Card><CardHeader><CardTitle className="text-base">Role</CardTitle></CardHeader><CardContent><p className="text-sm">{userRole(user)}</p></CardContent></Card></TabsContent>
        <TabsContent value="permissions"><div className="grid gap-4 md:grid-cols-3">
          <PermissionList title="Role permissions" items={inherited} />
          <PermissionList title="Direct permissions" items={direct} />
          <PermissionList title="Effective permissions" items={effective} />
        </div></TabsContent>
        <TabsContent value="salon"><Card><CardHeader><CardTitle className="text-base">Salon &amp; Branch</CardTitle></CardHeader><CardContent className="space-y-3 text-sm">
          <Detail label="Salon" value={user.salon?.name || String(user.salonName || '—')} />
          <div><p className="font-medium">Branches</p><p className="text-muted-foreground">{user.branches?.map((branch) => branch.name).join(', ') || 'No branches assigned'}</p></div>
        </CardContent></Card></TabsContent>
        <TabsContent value="activity"><Card><CardHeader><CardTitle className="text-base">Activity</CardTitle></CardHeader><CardContent><p className="text-sm text-muted-foreground">No activity data is available.</p></CardContent></Card></TabsContent>
        <TabsContent value="status"><Card><CardHeader><CardTitle className="text-base">Status</CardTitle></CardHeader><CardContent className="flex items-center gap-3"><Badge variant={active ? 'default' : 'secondary'}>{statusLabel(user)}</Badge><span className="text-sm text-muted-foreground">Created {user.createdAt ? new Date(user.createdAt).toLocaleString() : 'date unavailable'}</span></CardContent></Card></TabsContent>
      </Tabs>
      <AlertDialog open={confirmAiRevoke} onOpenChange={setConfirmAiRevoke}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Disable AI image generation for this Vendor?</AlertDialogTitle>
            <AlertDialogDescription>
              Existing generated images will remain. The Vendor will no longer be able to generate new AI images.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={updateVendorAiAccess.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={updateVendorAiAccess.isPending}
              onClick={(event) => {
                event.preventDefault()
                updateVendorAiAccess.mutate(false, { onSuccess: () => setConfirmAiRevoke(false) })
              }}
            >
              {updateVendorAiAccess.isPending ? 'Saving...' : 'Disable AI'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function Detail({ label, value }: { label: string; value: string }) {
  return <div><p className="text-xs uppercase text-muted-foreground">{label}</p><p className="mt-1 break-words text-sm font-medium">{value || '—'}</p></div>
}

function PermissionList({ title, items }: { title: string; items: string[] }) {
  return <Card><CardHeader><CardTitle className="text-base">{title}</CardTitle></CardHeader><CardContent>
    {items.length ? <ul className="space-y-2">{items.map((permission) => <li key={permission} className="break-all rounded bg-muted px-2 py-1 font-mono text-xs">{permission}</li>)}</ul> : <p className="text-sm text-muted-foreground">No permissions reported.</p>}
  </CardContent></Card>
}
