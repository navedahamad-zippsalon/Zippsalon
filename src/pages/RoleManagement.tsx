import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Shield, Users } from 'lucide-react'
import { toast } from 'sonner'
import { usePermissionContext, Can } from '@/components/PermissionGuard'
import { PermissionTree } from '@/components/permissions/PermissionTree'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { rbacErrorMessage, rbacService, type RolePermissionTreeNode, type StaffRole } from '@/services/rbac.service'

const roleSchema = z.object({
  name: z.string().trim().min(2, 'Role name must contain at least 2 characters'),
  description: z.string().optional(),
  salonId: z.string().optional(),
})
type RoleFormValues = z.infer<typeof roleSchema>
type RoleDetail = {
  id: string
  name: string
  description?: string | null
  salonId?: string | null
  permissions?: StaffRole['permissions']
  status?: string
  users?: Array<{ id: string; firstName?: string; lastName?: string; email?: string }>
}

const getRoleActions = (role: RoleDetail | undefined) => {
  if (!role || !Array.isArray(role.permissions)) return []
  return role.permissions.map((item) => item.permission?.action).filter((action): action is string => Boolean(action))
}

export function RoleListPage() {
  const { hasPermission } = usePermissionContext()
  const queryClient = useQueryClient()
  const { data: roles = [], isLoading, isError, error, refetch } = useQuery({
    queryKey: ['managed-roles'],
    queryFn: () => rbacService.getRoles(),
  })
  const deleteRole = useMutation({
    mutationFn: (id: string) => rbacService.deleteRole(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['managed-roles'] })
      toast.success('Role deleted.')
    },
    onError: (deleteError) => toast.error(rbacErrorMessage(deleteError)),
  })

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 p-4 sm:p-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div><h1 className="text-2xl font-semibold">Roles &amp; Permissions</h1><p className="text-sm text-muted-foreground">Manage role definitions and their permission sets.</p></div>
        <Can permission="roles.create"><Button asChild><Link to="/roles/create"><Shield className="mr-2 h-4 w-4" />Create role</Link></Button></Can>
      </div>
      <Card><CardHeader><CardTitle className="text-base">Roles</CardTitle></CardHeader><CardContent>
        {isLoading && <p className="py-8 text-center text-sm text-muted-foreground">Loading roles...</p>}
        {isError && <div className="py-8 text-center"><p className="text-sm text-destructive">{rbacErrorMessage(error)}</p><Button className="mt-3" variant="outline" onClick={() => void refetch()}>Try again</Button></div>}
        {!isLoading && !isError && roles.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">No roles are available.</p>}
        {!isLoading && !isError && roles.length > 0 && <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-left text-sm">
            <thead><tr className="border-b text-muted-foreground">{['Role', 'Description', 'Users', 'Permissions', 'Status', 'Actions'].map((title) => <th key={title} className="px-3 py-3 font-medium">{title}</th>)}</tr></thead>
            <tbody>{roles.map((role) => {
              const typedRole = role as typeof role & RoleDetail
              return <tr key={role.id} className="border-b last:border-0">
                <td className="px-3 py-3 font-medium">{role.name}</td>
                <td className="px-3 py-3">{typedRole.description || '—'}</td>
                <td className="px-3 py-3">{typedRole.users?.length ?? '—'}</td>
                <td className="px-3 py-3">{typedRole.permissions?.length ?? 0}</td>
                <td className="px-3 py-3"><Badge variant="secondary">{typedRole.status || 'Active'}</Badge></td>
                <td className="px-3 py-3"><div className="flex gap-2">
                  {hasPermission('roles.view') && <Button variant="outline" size="sm" asChild><Link to={`/roles/${role.id}`}>View</Link></Button>}
                  {hasPermission('roles.update') && <Button variant="ghost" size="sm" asChild><Link to={`/roles/${role.id}/edit`}>Edit</Link></Button>}
                  {hasPermission('roles.delete') && <Button variant="ghost" size="sm" className="text-destructive" disabled={deleteRole.isPending} onClick={() => {
                    if (window.confirm(`Delete role “${role.name}”?`)) deleteRole.mutate(role.id)
                  }}>Delete</Button>}
                </div></td>
              </tr>
            })}</tbody>
          </table>
        </div>}
      </CardContent></Card>
    </div>
  )
}

export function RoleFormPage() {
  const { id } = useParams()
  const location = useLocation()
  const editing = Boolean(id)
  const detailOnly = editing && !location.pathname.endsWith('/edit')
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { hasPermission, refreshPermissions } = usePermissionContext()
  const [actionOverrides, setActionOverrides] = useState<Record<string, string[]>>({})
  const form = useForm<RoleFormValues>({
    resolver: zodResolver(roleSchema),
    defaultValues: { name: '', description: '', salonId: '' },
  })
  const { data: role, isLoading: roleLoading, isError: roleError, refetch } = useQuery({
    queryKey: ['managed-role', id],
    queryFn: async () => await rbacService.getRole(id as string) as RoleDetail,
    enabled: editing,
  })
  const { data: permissions = [], isLoading: permissionsLoading, isError: permissionsError } = useQuery({
    queryKey: ['role-permission-tree'],
    queryFn: () => rbacService.getPermissionTree(),
  })
  const { data: permissionCatalog = [] } = useQuery({
    queryKey: ['rbac-permissions'],
    queryFn: rbacService.getPermissions,
  })

  useEffect(() => {
    if (!role) return
    form.reset({ name: role.name, description: role.description || '', salonId: role.salonId || '' })
  }, [form, role])

  const actionKey = id || 'new'
  const selectedActions = actionOverrides[actionKey] ?? getRoleActions(role)
  const selectedPermissionIds = useMemo(() => permissionCatalog
    .filter((permission) => selectedActions.includes(permission.action.toLowerCase()))
    .map((permission) => permission.id), [permissionCatalog, selectedActions])

  const mutation = useMutation({
    mutationFn: async (values: RoleFormValues) => {
      const payload = {
        name: values.name.trim(),
        description: values.description?.trim() || '',
        salonId: values.salonId || undefined,
        permissionIds: selectedPermissionIds,
      }
      return editing && id
        ? rbacService.updateRole(id, payload)
        : rbacService.createRole(payload)
    },
    onSuccess: async (savedRole) => {
      await queryClient.invalidateQueries({ queryKey: ['managed-roles'] })
      await queryClient.invalidateQueries({ queryKey: ['managed-role', id] })
      await queryClient.invalidateQueries({ queryKey: ['access-control'] })
      await refreshPermissions()
      toast.success(editing ? 'Role updated.' : 'Role created.')
      const savedId = (savedRole as { id?: string })?.id || id
      navigate(savedId ? `/roles/${savedId}` : '/roles')
    },
    onError: (error) => toast.error(rbacErrorMessage(error)),
  })

  if (editing && roleLoading) return <div className="p-8 text-center text-muted-foreground">Loading role...</div>
  if (editing && roleError) return <div className="space-y-3 p-8 text-center"><p className="text-sm text-destructive">Unable to load this role.</p><Button variant="outline" onClick={() => void refetch()}>Try again</Button></div>
  if (editing && !role) return <div className="p-8 text-center text-muted-foreground">Role not found.</div>
  if (permissionsError) return <div className="p-8 text-center text-destructive">Unable to load permission options. Refresh and try again.</div>

  if (detailOnly && role) {
    const assignedUsers = role.users || []
    const editable = hasPermission('roles.update')
    return <div className="mx-auto w-full max-w-5xl space-y-6 p-4 sm:p-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div><h1 className="text-2xl font-semibold">{role.name}</h1><p className="text-sm text-muted-foreground">{role.description || 'No description provided.'}</p></div>
        {editable && <Button asChild><Link to={`/roles/${id}/edit`}>Edit role</Link></Button>}
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Card><CardHeader><CardTitle className="text-base">Permissions ({getRoleActions(role).length})</CardTitle></CardHeader><CardContent>
          {getRoleActions(role).length ? <ul className="space-y-2">{getRoleActions(role).map((action) => <li key={action} className="break-all rounded bg-muted px-2 py-1 font-mono text-xs">{action}</li>)}</ul> : <p className="text-sm text-muted-foreground">No permissions assigned.</p>}
        </CardContent></Card>
        <Card><CardHeader><CardTitle className="flex items-center gap-2 text-base"><Users className="h-4 w-4" />Assigned users</CardTitle></CardHeader><CardContent>
          {assignedUsers.length ? <ul className="space-y-3">{assignedUsers.map((assignedUser) => <li key={assignedUser.id} className="text-sm">{`${assignedUser.firstName || ''} ${assignedUser.lastName || ''}`.trim() || assignedUser.email}</li>)}</ul> : <p className="text-sm text-muted-foreground">No assigned users reported.</p>}
        </CardContent></Card>
      </div>
    </div>
  }

  const readOnly = editing && !hasPermission('roles.update')
  return <div className="mx-auto w-full max-w-5xl space-y-6 p-4 sm:p-6">
    <div><h1 className="text-2xl font-semibold">{editing ? 'Edit role' : 'Create role'}</h1><p className="text-sm text-muted-foreground">Configure role details and its permission matrix.</p></div>
    <form onSubmit={form.handleSubmit((values) => mutation.mutate(values))} className="space-y-6">
      <Card><CardHeader><CardTitle className="text-base">Role details</CardTitle></CardHeader><CardContent className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2"><Label htmlFor="role-name">Role name *</Label><Input id="role-name" {...form.register('name')} disabled={readOnly} />{form.formState.errors.name && <p className="text-xs text-destructive">{form.formState.errors.name.message}</p>}</div>
        <div className="space-y-2"><Label htmlFor="role-salon">Salon ID (optional)</Label><Input id="role-salon" {...form.register('salonId')} disabled={readOnly} /></div>
        <div className="space-y-2 sm:col-span-2"><Label htmlFor="role-description">Description</Label><Textarea id="role-description" {...form.register('description')} disabled={readOnly} /></div>
      </CardContent></Card>
      <Card><CardHeader><CardTitle className="text-base">Permissions</CardTitle></CardHeader><CardContent>
        {permissionsLoading ? <p className="text-sm text-muted-foreground">Loading permission matrix...</p> : <PermissionTree nodes={permissions as RolePermissionTreeNode[]} selected={selectedActions} onChange={(actions) => setActionOverrides((current) => ({ ...current, [actionKey]: actions }))} disabled={Boolean(readOnly || mutation.isPending)} />}
      </CardContent></Card>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" onClick={() => navigate('/roles')}>Back to roles</Button>
        {!readOnly && <Button type="submit" disabled={mutation.isPending || permissionsLoading}>{mutation.isPending ? 'Saving...' : editing ? 'Save changes' : 'Create role'}</Button>}
      </div>
    </form>
  </div>
}
