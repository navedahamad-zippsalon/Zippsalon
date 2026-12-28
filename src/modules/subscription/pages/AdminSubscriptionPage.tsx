import { useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Edit, Plus, RefreshCw, Trash2, X, Loader2, ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { rbacErrorMessage } from '@/services/rbac.service'
import type { PlanAccessConfiguration, PlanAccessMenu, PlanAccessModule, PlanAccessScope } from '@/services/subscription.service'
import { subscriptionErrorMessage, subscriptionService } from '@/services/subscription.service'
import { formatSubscriptionCurrency, formatSubscriptionDate, formatUnknownDetails } from '@/lib/subscription-utils'
import type { AdminFeature, AdminPlanPayload, SubscriptionPlan } from '@/types/subscription'
import { refreshSubscriptionState } from '@/modules/subscription/hooks/useSubscription'

const tabs = [{ key: 'overview', label: 'Overview', path: '/admin/subscriptions' }, { key: 'plans', label: 'Plans', path: '/admin/subscriptions/plans' }, { key: 'features', label: 'Features', path: '/admin/subscriptions/features' }, { key: 'subscribers', label: 'Subscribers', path: '/admin/subscriptions/subscribers' }, { key: 'payments', label: 'Payments', path: '/admin/subscriptions/payments' }, { key: 'invoices', label: 'Invoices', path: '/admin/subscriptions/invoices' }, { key: 'audit-logs', label: 'Audit logs', path: '/admin/subscriptions/audit-logs' }]

type AccessCheckState = boolean | 'indeterminate'

const setModuleAccess = (module: PlanAccessModule, enabled: boolean): PlanAccessModule => ({
  ...module,
  enabled,
  permissions: module.permissions?.map((permission) => ({ ...permission, enabled })),
  children: module.children?.map((child) => setModuleAccess(child, enabled)),
})

const moduleAccessState = (module: PlanAccessModule): AccessCheckState => {
  const states: AccessCheckState[] = [
    ...(module.permissions || []).map((permission) => permission.enabled),
    ...(module.children || []).map(moduleAccessState),
  ]
  if (!states.length) return module.enabled
  const enabledCount = states.filter(Boolean).length
  if (!enabledCount) return false
  if (states.includes('indeterminate')) return 'indeterminate'
  if (enabledCount === states.length) return true
  return 'indeterminate'
}

const menuAccessState = (menu: PlanAccessMenu): AccessCheckState => {
  const modules = menu.modules || menu.children || []
  if (!modules.length) return menu.enabled
  const states = modules.map(moduleAccessState)
  const enabledCount = states.filter((state) => state === true).length
  if (states.every((state) => state === false)) return false
  if (enabledCount === states.length) return true
  return 'indeterminate'
}

const updateModuleTree = (
  modules: PlanAccessModule[],
  moduleId: string,
  update: (module: PlanAccessModule) => PlanAccessModule,
): PlanAccessModule[] => modules.map((module) => module.id === moduleId
  ? update(module)
  : { ...module, children: module.children ? updateModuleTree(module.children, moduleId, update) : undefined })

const toggleModulePermission = (
  modules: PlanAccessModule[],
  moduleId: string,
  permissionId: string,
): PlanAccessModule[] => modules.map((module) => {
  if (module.id === moduleId) {
    const permissions = (module.permissions || []).map((permission) => permission.id === permissionId
      ? { ...permission, enabled: !permission.enabled }
      : permission)
    const children = module.children || []
    return {
      ...module,
      permissions,
      enabled: permissions.some((permission) => permission.enabled) || children.some((child) => moduleAccessState(child) !== false),
    }
  }
  if (!module.children) return module
  const children = toggleModulePermission(module.children, moduleId, permissionId)
  return {
    ...module,
    children,
    enabled: (module.permissions || []).some((permission) => permission.enabled) || children.some((child) => moduleAccessState(child) !== false),
  }
})

export default function AdminSubscriptionPage() {
  const location = useLocation()
  const key = location.pathname.split('/').filter(Boolean).pop() === 'subscriptions' ? 'overview' : location.pathname.split('/').filter(Boolean).pop() || 'overview'
  const active = tabs.some((tab) => tab.key === key) ? key : 'overview'
  return <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-8"><header><p className="text-sm font-medium text-primary">Administration</p><h1 className="mt-1 text-3xl font-bold">Subscription management</h1><p className="mt-2 text-muted-foreground">Manage plans, access, subscribers, and billing records.</p></header><nav className="flex gap-2 overflow-x-auto border-b pb-2">{tabs.map((tab) => <a key={tab.key} href={tab.path} className={`whitespace-nowrap rounded-md px-3 py-2 text-sm ${active === tab.key ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'}`}>{tab.label}</a>)}</nav>{active === 'overview' && <AdminOverview />}{active === 'plans' && <AdminPlans />}{active === 'features' && <AdminFeatures />}{active === 'subscribers' && <AdminSubscribers />}{active === 'payments' && <AdminPayments />}{active === 'invoices' && <AdminInvoices />}{active === 'audit-logs' && <AdminAuditLogs />}</div>
}

function AdminOverview() {
  const query = useQuery({ queryKey: ['admin-subscription-dashboard'], queryFn: subscriptionService.getAdminDashboard })
  const metrics = query.data || {}
  const items = [['Total vendors', metrics.totalVendors], ['Active subscriptions', metrics.activeSubscriptions], ['Expired subscriptions', metrics.expiredSubscriptions], ['Cancelled subscriptions', metrics.cancelledSubscriptions], ['Monthly subscribers', metrics.monthlySubscribers], ['Annual subscribers', metrics.annualSubscribers], ['Successful payments', metrics.successfulPayments], ['Failed payments', metrics.failedPayments], ['MRR', formatSubscriptionCurrency(metrics.mrr)], ['ARR', formatSubscriptionCurrency(metrics.arr)]]
  return <section className="space-y-5"><AdminRefresh onRefresh={() => void query.refetch()} /><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">{items.map(([label, value]) => <Card key={String(label)}><CardContent className="p-5"><p className="text-sm text-muted-foreground">{label}</p><p className="mt-2 text-2xl font-bold">{query.isLoading ? '...' : value ?? '—'}</p></CardContent></Card>)}</div>{query.isError && <p className="text-destructive">Unable to load dashboard metrics. <Button variant="link" onClick={() => void query.refetch()}>Try again</Button></p>}</section>
}

function AdminPlans() {
  const client = useQueryClient(); const [editing, setEditing] = useState<SubscriptionPlan | null>(null); const [showForm, setShowForm] = useState(false)
  const query = useQuery({ queryKey: ['admin-subscription-plans'], queryFn: subscriptionService.getAdminPlans })
  const save = useMutation({ mutationFn: (payload: AdminPlanPayload) => editing ? subscriptionService.updateAdminPlan(editing.id, payload) : subscriptionService.createAdminPlan(payload), onSuccess: () => { void client.invalidateQueries({ queryKey: ['admin-subscription-plans'] }); setShowForm(false); setEditing(null); toast.success(editing ? 'Plan updated.' : 'Plan created.') }, onError: (error) => toast.error(subscriptionErrorMessage(error)) })
  const status = useMutation({ mutationFn: ({ id, active }: { id: string; active: boolean }) => subscriptionService.updateAdminPlanStatus(id, active), onSuccess: () => { void client.invalidateQueries({ queryKey: ['admin-subscription-plans'] }); toast.success('Plan status updated.') }, onError: (error) => toast.error(subscriptionErrorMessage(error)) })
  const remove = useMutation({ mutationFn: subscriptionService.deleteAdminPlan, onSuccess: () => { void client.invalidateQueries({ queryKey: ['admin-subscription-plans'] }); toast.success('Plan deleted.') }, onError: (error) => toast.error(subscriptionErrorMessage(error, 'This plan may already be used by subscriptions. Deactivate it instead of deleting it.')) })
  return <section className="space-y-5"><div className="flex justify-end"><Button onClick={() => { setEditing(null); setShowForm(true) }}><Plus className="h-4 w-4" /> Add plan</Button></div>{showForm && <PlanForm initial={editing} pending={save.isPending} onCancel={() => setShowForm(false)} onSubmit={(payload) => save.mutate(payload)} />}{query.isLoading ? <Loading /> : query.isError ? <p className="p-8 text-center text-destructive">Unable to load subscription plans.</p> : <div className="overflow-x-auto rounded-lg border"><table className="w-full min-w-[850px] text-left text-sm"><thead className="bg-muted/40"><tr className="border-b"><th className="px-4 py-3">Plan Name</th><th className="px-4 py-3">Price</th><th className="px-4 py-3">Billing Cycle</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Menu / Module Access</th><th className="px-4 py-3">Actions</th></tr></thead><tbody>{(query.data || []).map((plan) => <tr key={plan.id} className="border-b last:border-0"><td className="px-4 py-4"><p className="font-semibold">{plan.name}</p><p className="text-xs text-muted-foreground">{plan.slug || plan.id}</p></td><td className="px-4 py-4"><p>{formatSubscriptionCurrency(plan.monthlyPrice, plan.currency || undefined)} / month</p><p className="text-xs text-muted-foreground">{formatSubscriptionCurrency(plan.annualPrice, plan.currency || undefined)} / year</p></td><td className="px-4 py-4">{plan.monthlyEnabled !== false && plan.annualEnabled ? 'Monthly / Annual' : plan.annualEnabled ? 'Annual' : 'Monthly'}</td><td className="px-4 py-4"><Badge variant={plan.isActive === false ? 'secondary' : 'default'}>{plan.isActive === false ? 'Inactive' : 'Active'}</Badge></td><td className="px-4 py-4"><Button size="sm" variant="outline" onClick={() => client.setQueryData(['admin-plan-access-selection'], plan)}><ShieldCheck className="h-4 w-4" />Manage Access</Button></td><td className="px-4 py-4"><div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => { setEditing(plan); setShowForm(true) }}><Edit className="h-4 w-4" /> Edit</Button><Button size="sm" variant="outline" disabled={status.isPending} onClick={() => status.mutate({ id: plan.id, active: plan.isActive === false })}>{plan.isActive === false ? <Check className="h-4 w-4" /> : <X className="h-4 w-4" />}{plan.isActive === false ? 'Activate' : 'Deactivate'}</Button><Button size="sm" variant="destructive" disabled={remove.isPending} onClick={() => { if (window.confirm('Delete this plan?')) remove.mutate(plan.id) }}><Trash2 className="h-4 w-4" /> Delete</Button></div></td></tr>)}</tbody></table></div>}<PlanAccessDialog /></section>
}

function PlanAccessDialog() {
  const client = useQueryClient()
  const selection = useQuery<SubscriptionPlan | undefined>({ queryKey: ['admin-plan-access-selection'], queryFn: async () => undefined, enabled: false })
  const plan = selection.data || null
  const [activeTab, setActiveTab] = useState<'vendor' | 'staff'>('vendor')
  const [search, setSearch] = useState('')
  const [draftState, setDraftState] = useState<{ planId: string; configuration: PlanAccessConfiguration } | null>(null)
  const isOpen = Boolean(plan)
  const access = useQuery({ queryKey: ['admin-plan-access', plan?.id], queryFn: () => subscriptionService.getAdminPlanAccess(plan!.id), enabled: isOpen })
  const draft = plan && draftState?.planId === plan.id ? draftState.configuration : access.data || null
  const save = useMutation({ mutationFn: () => subscriptionService.updateAdminPlanAccess(plan!.id, draft!), onSuccess: async () => { await Promise.all([client.invalidateQueries({ queryKey: ['admin-plan-access', plan?.id] }), client.invalidateQueries({ queryKey: ['admin-subscription-plans'] }), refreshSubscriptionState(client)]); close(); toast.success('Subscription access updated successfully.') }, onError: error => toast.error(subscriptionErrorMessage(error, rbacErrorMessage(error))) })

  const close = () => { if (save.isPending) return; setDraftState(null); setSearch(''); setActiveTab('vendor'); client.setQueryData(['admin-plan-access-selection'], undefined) }
  const scope = draft?.[activeTab]
  const visibleMenus = useMemo(() => {
    const term = search.trim().toLowerCase()
    const matchesModule = (module: PlanAccessModule): boolean => !term || module.label.toLowerCase().includes(term) || module.id.toLowerCase().includes(term) || Boolean(module.children?.some(matchesModule)) || Boolean(module.permissions?.some(permission => (permission.label || permission.action || '').toLowerCase().includes(term)))
    return (scope?.menus || []).filter(menu => !term || menu.label.toLowerCase().includes(term) || menu.id.toLowerCase().includes(term) || Boolean(menu.modules?.some(matchesModule)) || Boolean(menu.children?.some(matchesModule)))
  }, [scope, search])
  const updateScope = (next: PlanAccessScope) => {
    if (!plan) return
    setDraftState((current) => {
      const configuration = current?.planId === plan.id ? current.configuration : access.data
      return configuration
        ? { planId: plan.id, configuration: { ...configuration, [activeTab]: next } }
        : current
    })
  }
  const toggleMenu = (menuId: string) => updateScope({ ...scope!, menus: scope!.menus.map(menu => {
    if (menu.id !== menuId) return menu
    const enabled = menuAccessState(menu) !== true
    const modules = (menu.modules || menu.children || []).map(module => setModuleAccess(module, enabled))
    return { ...menu, enabled, modules, children: menu.children ? modules : menu.children }
  }) })
  const toggleModule = (menuId: string, moduleId: string) => updateScope({ ...scope!, menus: scope!.menus.map(menu => {
    if (menu.id !== menuId) return menu
    const modules = menu.modules || menu.children || []
    const findModule = (items: PlanAccessModule[]): PlanAccessModule | undefined => {
      for (const item of items) {
        if (item.id === moduleId) return item
        const child = findModule(item.children || [])
        if (child) return child
      }
      return undefined
    }
    const enabled = moduleAccessState(findModule(modules) || { id: moduleId, label: '', enabled: false }) !== true
    const updatedModules = updateModuleTree(modules, moduleId, (module) => setModuleAccess(module, enabled))
    return { ...menu, enabled: updatedModules.some((module) => moduleAccessState(module) !== false), modules: updatedModules, children: menu.children ? updatedModules : menu.children }
  }) })
  const togglePermission = (menuId: string, moduleId: string, permissionId: string) => updateScope({ ...scope!, menus: scope!.menus.map(menu => {
    if (menu.id !== menuId) return menu
    const modules = toggleModulePermission(menu.modules || menu.children || [], moduleId, permissionId)
    return { ...menu, enabled: modules.some((module) => moduleAccessState(module) !== false), modules, children: menu.children ? modules : menu.children }
  }) })
  const setAll = (enabled: boolean) => updateScope({
    ...scope!,
    menus: scope!.menus.map(menu => ({
      ...menu,
      enabled,
      modules: (menu.modules || menu.children || []).map(module => setModuleAccess(module, enabled)),
      children: menu.children ? (menu.modules || menu.children || []).map(module => setModuleAccess(module, enabled)) : menu.children,
    })),
  })
  const renderModule = (menuId: string, module: PlanAccessModule, depth = 0): React.ReactNode => { const children = module.children || []; return <div key={module.id} className="space-y-1" style={{ marginLeft: depth * 16 }}><div className="flex items-center gap-2 py-1"><Checkbox checked={moduleAccessState(module)} onCheckedChange={() => toggleModule(menuId, module.id)} /><span className="text-sm">{module.label}</span><span className="text-xs text-muted-foreground">{module.id}</span></div>{module.permissions?.map(permission => <label key={permission.id} className="ml-7 flex items-center gap-2 py-0.5 text-xs"><Checkbox checked={permission.enabled} onCheckedChange={() => togglePermission(menuId, module.id, permission.id)} /><span>{permission.label || permission.action || permission.id}</span></label>)}{children.map(child => renderModule(menuId, child, depth + 1))}</div> }
  const renderMenu = (menu: PlanAccessMenu) => { const modules = menu.modules || menu.children || []; return <div key={menu.id} className="border-b py-3 last:border-0"><div className="flex items-center gap-2"><Checkbox checked={menuAccessState(menu)} onCheckedChange={() => toggleMenu(menu.id)} /><span className="font-medium">{menu.label}</span><span className="text-xs text-muted-foreground">{menu.id}</span></div><div className="mt-2 space-y-1">{modules.map(module => renderModule(menu.id, module))}</div></div> }
  return <Dialog open={isOpen} onOpenChange={value => { if (!value) close() }}><DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto"><DialogHeader><DialogTitle>Manage Access</DialogTitle><DialogDescription>Plan: {plan?.name}. Vendor and Staff access are independent configurations.</DialogDescription></DialogHeader><div className="flex gap-2 border-b"><Button type="button" variant={activeTab === 'vendor' ? 'default' : 'ghost'} onClick={() => setActiveTab('vendor')}>Vendor Access</Button><Button type="button" variant={activeTab === 'staff' ? 'default' : 'ghost'} onClick={() => setActiveTab('staff')}>Staff Access</Button></div>{access.isLoading ? <div className="flex items-center justify-center p-10 text-muted-foreground"><Loader2 className="mr-2 h-5 w-5 animate-spin" />Loading plan access...</div> : access.isError || !draft ? <p className="p-6 text-center text-destructive">Unable to load plan access.</p> : <div className="space-y-4"><div className="flex flex-wrap gap-2"><Input className="flex-1" placeholder="Search menus and modules..." value={search} onChange={event => setSearch(event.target.value)} /><Button type="button" variant="outline" onClick={() => setAll(true)}>Select All</Button><Button type="button" variant="outline" onClick={() => setAll(false)}>Clear All</Button></div><div className="rounded-md border p-4">{visibleMenus.length ? visibleMenus.map(renderMenu) : <p className="py-6 text-center text-sm text-muted-foreground">No menus or modules match this search.</p>}</div><p className="text-xs text-muted-foreground">{scope?.menus.filter(menu => menu.enabled).length || 0} menus enabled · {scope?.menus.flatMap(menu => menu.modules || menu.children || []).filter(module => module.enabled).length || 0} modules enabled</p></div>}<DialogFooter><Button variant="outline" disabled={save.isPending} onClick={close}>Cancel</Button><Button disabled={save.isPending || access.isLoading || !draft} onClick={() => save.mutate()}>{save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save Access</Button></DialogFooter></DialogContent></Dialog>
}

function PlanForm({ initial, pending, onCancel, onSubmit }: { initial: SubscriptionPlan | null; pending: boolean; onCancel: () => void; onSubmit: (payload: AdminPlanPayload) => void }) {
  const [form, setForm] = useState({ name: initial?.name || '', slug: initial?.slug || '', description: initial?.description || '', monthlyPrice: initial?.monthlyPrice?.toString() || '', annualPrice: initial?.annualPrice?.toString() || '', currency: initial?.currency || 'INR', monthlyEnabled: initial?.monthlyEnabled !== false, annualEnabled: initial?.annualEnabled === true, isActive: initial?.isActive !== false, trialDays: initial?.trialDays?.toString() || '', displayOrder: initial?.displayOrder?.toString() || '', badgeText: initial?.badgeText || initial?.badge || '', ctaText: initial?.ctaText || '', promotionalText: initial?.promotionalText || '', termsText: initial?.termsText || '' })
  const update = (key: string, value: string | boolean) => setForm((current) => ({ ...current, [key]: value }))
  const submit = () => { if (!form.name.trim() || !form.slug.trim()) return toast.error('Name and slug are required.'); const numeric = (value: string) => value === '' ? undefined : Number(value); if ([form.monthlyPrice, form.annualPrice, form.trialDays, form.displayOrder].some((value) => value !== '' && (!Number.isFinite(Number(value)) || Number(value) < 0))) return toast.error('Prices and numeric fields must be zero or greater.'); onSubmit({ ...form, monthlyPrice: numeric(form.monthlyPrice), annualPrice: numeric(form.annualPrice), trialDays: numeric(form.trialDays), displayOrder: numeric(form.displayOrder) }) }
  return <Card><CardHeader><CardTitle>{initial ? 'Edit plan' : 'Create plan'}</CardTitle></CardHeader><CardContent className="grid gap-4 sm:grid-cols-2">{[['name', 'Name'], ['slug', 'Slug'], ['description', 'Description'], ['monthlyPrice', 'Monthly price'], ['annualPrice', 'Annual price'], ['currency', 'Currency'], ['trialDays', 'Trial days'], ['displayOrder', 'Display order'], ['badgeText', 'Badge'], ['ctaText', 'CTA text'], ['promotionalText', 'Promotional text'], ['termsText', 'Terms text']].map(([key, label]) => <label key={key} className="space-y-1 text-sm"><span>{label}</span><Input type={['monthlyPrice', 'annualPrice', 'trialDays', 'displayOrder'].includes(key) ? 'number' : 'text'} value={String(form[key as keyof typeof form])} onChange={(event) => update(key, event.target.value)} /></label>)}<div className="flex flex-wrap gap-4 text-sm sm:col-span-2">{[['monthlyEnabled', 'Monthly enabled'], ['annualEnabled', 'Annual enabled'], ['isActive', 'Active']].map(([key, label]) => <label key={key} className="flex items-center gap-2"><input type="checkbox" checked={Boolean(form[key as keyof typeof form])} onChange={(event) => update(key, event.target.checked)} />{label}</label>)}</div><div className="flex gap-2 sm:col-span-2"><Button disabled={pending} onClick={submit}>{pending ? 'Saving...' : 'Save plan'}</Button><Button variant="outline" onClick={onCancel}>Cancel</Button></div></CardContent></Card>
}

function AdminFeatures() {
  const client = useQueryClient(); const [editing, setEditing] = useState<AdminFeature | null>(null); const [form, setForm] = useState({ key: '', displayName: '', description: '', featureText: '', displayOrder: '0', isActive: true })
  const query = useQuery({ queryKey: ['admin-subscription-features'], queryFn: subscriptionService.getAdminFeatures })
  const save = useMutation({ mutationFn: () => editing ? subscriptionService.updateAdminFeature(editing.id, { ...form, displayOrder: Number(form.displayOrder) }) : subscriptionService.createAdminFeature({ ...form, displayOrder: Number(form.displayOrder) }), onSuccess: () => { void client.invalidateQueries({ queryKey: ['admin-subscription-features'] }); setEditing(null); setForm({ key: '', displayName: '', description: '', featureText: '', displayOrder: '0', isActive: true }); toast.success('Feature saved.') }, onError: (error) => toast.error(subscriptionErrorMessage(error)) })
  return <section className="space-y-5"><Card><CardHeader><CardTitle>{editing ? 'Edit feature' : 'Add feature'}</CardTitle></CardHeader><CardContent className="grid gap-3 sm:grid-cols-2"><Input placeholder="Feature key" value={form.key} onChange={(event) => setForm({ ...form, key: event.target.value })} /><Input placeholder="Display name" value={form.displayName} onChange={(event) => setForm({ ...form, displayName: event.target.value })} /><Input placeholder="Description" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /><Input placeholder="Feature text" value={form.featureText} onChange={(event) => setForm({ ...form, featureText: event.target.value })} /><Input type="number" placeholder="Display order" value={form.displayOrder} onChange={(event) => setForm({ ...form, displayOrder: event.target.value })} /><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.isActive} onChange={(event) => setForm({ ...form, isActive: event.target.checked })} /> Active</label><div className="flex gap-2"><Button disabled={save.isPending || !form.key || !form.displayName} onClick={() => save.mutate()}>{editing ? 'Update feature' : 'Create feature'}</Button>{editing && <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>}</div></CardContent></Card><RecordTable loading={query.isLoading} error={query.isError} empty="No features found."><table className="w-full text-left text-sm"><tbody>{(query.data || []).map((feature) => <tr key={feature.id} className="border-b"><td className="px-3 py-3 font-mono text-xs">{feature.key}</td><td className="px-3 py-3">{feature.displayName}</td><td className="px-3 py-3">{feature.description || '—'}</td><td className="px-3 py-3"><Button size="sm" variant="outline" onClick={() => { setEditing(feature); setForm({ key: feature.key, displayName: feature.displayName, description: feature.description || '', featureText: feature.featureText || '', displayOrder: String(feature.displayOrder || 0), isActive: feature.isActive !== false }) }}><Edit className="h-4 w-4" /> Edit</Button></td></tr>)}</tbody></table></RecordTable></section>
}

function AdminSubscribers() {
  const [search, setSearch] = useState(''); const [status, setStatus] = useState(''); const [billingCycle, setBillingCycle] = useState(''); const [page, setPage] = useState(1)
  const query = useQuery({ queryKey: ['admin-subscription-subscribers', search, status, billingCycle, page], queryFn: () => subscriptionService.getAdminSubscribers({ search: search || undefined, status: status || undefined, billingCycle: billingCycle || undefined, page, limit: 20 }) })
  return <section className="space-y-5"><div className="flex flex-wrap gap-3"><Input className="min-w-56 flex-1" placeholder="Search vendors" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1) }} /><select className="h-9 rounded-md border bg-background px-3 text-sm" value={status} onChange={(event) => setStatus(event.target.value)}><option value="">All statuses</option><option value="ACTIVE">Active</option><option value="EXPIRED">Expired</option><option value="CANCELLED">Cancelled</option></select><select className="h-9 rounded-md border bg-background px-3 text-sm" value={billingCycle} onChange={(event) => setBillingCycle(event.target.value)}><option value="">All billing cycles</option><option value="MONTHLY">Monthly</option><option value="ANNUAL">Annual</option></select></div><RecordTable loading={query.isLoading} error={query.isError} empty="No subscribers found."><table className="w-full text-left text-sm"><thead><tr className="border-b text-muted-foreground"><th className="px-3 py-3">Vendor</th><th className="px-3 py-3">Plan</th><th className="px-3 py-3">Billing</th><th className="px-3 py-3">Amount</th><th className="px-3 py-3">Status</th><th className="px-3 py-3">Expiry</th><th className="px-3 py-3">Actions</th></tr></thead><tbody>{(query.data?.data || []).map((subscriber, index) => <tr key={subscriber.id || index} className="border-b"><td className="px-3 py-3">{subscriber.vendor?.name || subscriber.vendor?.email || '—'}</td><td className="px-3 py-3">{subscriber.plan?.name || '—'}</td><td className="px-3 py-3">{subscriber.billingCycle || '—'}</td><td className="px-3 py-3">{formatSubscriptionCurrency(subscriber.amount, subscriber.currency || undefined)}</td><td className="px-3 py-3"><Badge variant={subscriber.status === 'ACTIVE' ? 'default' : 'outline'}>{subscriber.status || 'Unknown'}</Badge></td><td className="px-3 py-3">{formatSubscriptionDate(subscriber.expiresAt)}</td><td className="px-3 py-3"><SubscriberActions subscriber={subscriber} onDone={() => void query.refetch()} /></td></tr>)}</tbody></table></RecordTable><Pager page={page} pages={query.data?.meta.pages || 1} onPage={setPage} /></section>
}

function SubscriberActions({ subscriber, onDone }: { subscriber: { id?: string; status?: string | null }; onDone: () => void }) {
  const navigate = useNavigate(); const client = useQueryClient()
  const action = useMutation({ mutationFn: async (request: { type: 'assign' | 'cancel' | 'extend'; payload?: Record<string, unknown> }) => { if (!subscriber.id) throw new Error('Subscriber id is missing.'); if (request.type === 'assign') return subscriptionService.assignAdminSubscription(subscriber.id, request.payload || {}); if (request.type === 'extend') return subscriptionService.extendAdminSubscription(subscriber.id, String(request.payload?.expiresAt)); return subscriptionService.cancelAdminSubscription(subscriber.id, String(request.payload?.reason || '')) }, onSuccess: () => { void client.invalidateQueries({ queryKey: ['admin-subscription-subscribers'] }); onDone(); toast.success('Subscriber subscription updated.') }, onError: (error) => toast.error(subscriptionErrorMessage(error)) })
  const assign = () => { const planId = window.prompt('Plan ID'); const billingCycle = window.prompt('Billing cycle (MONTHLY or ANNUAL)', 'MONTHLY'); const amount = window.prompt('Amount'); if (!planId || !billingCycle || !amount || !Number.isFinite(Number(amount)) || Number(amount) < 0) return toast.error('Plan, billing cycle, and a valid amount are required.'); action.mutate({ type: 'assign', payload: { planId, billingCycle, amount: Number(amount), startsAt: window.prompt('Starts at (ISO date, optional)') || undefined, expiresAt: window.prompt('Expires at (ISO date, optional)') || undefined, notes: window.prompt('Notes (optional)') || undefined } }) }
  const extend = () => { const expiresAt = window.prompt('New expiration date (ISO date)'); if (!expiresAt || new Date(expiresAt) <= new Date()) return toast.error('Expiration must be later than the current date.'); action.mutate({ type: 'extend', payload: { expiresAt } }) }
  const cancel = () => { if (!window.confirm('Cancel this subscription?')) return; action.mutate({ type: 'cancel', payload: { reason: window.prompt('Reason (optional)') || '' } }) }
  return <div className="flex flex-wrap gap-1"><Button size="sm" variant="outline" onClick={() => navigate(`/admin/subscriptions/subscribers/${subscriber.id}`)}>View</Button><Button size="sm" variant="outline" disabled={action.isPending} onClick={assign}>Assign</Button><Button size="sm" variant="outline" disabled={action.isPending} onClick={extend}>Extend</Button>{subscriber.status === 'ACTIVE' && <Button size="sm" variant="destructive" disabled={action.isPending} onClick={cancel}>Cancel</Button>}</div>
}

function AdminPayments() { const query = useQuery({ queryKey: ['admin-subscription-payments'], queryFn: () => subscriptionService.getAdminPayments() }); return <AdminRecord title="Admin payments" query={query} columns={['Vendor', 'Plan', 'Amount', 'Status', 'Created']} rows={(query.data?.data || []).map((record) => [record.vendor?.name || record.vendor?.email || '—', record.plan?.name || record.planName || '—', formatSubscriptionCurrency(record.amount, record.currency || undefined), record.status || 'Unknown', formatSubscriptionDate(record.createdAt)])} /> }
function AdminInvoices() { const query = useQuery({ queryKey: ['admin-subscription-invoices'], queryFn: () => subscriptionService.getAdminInvoices() }); return <AdminRecord title="Admin invoices" query={query} columns={['Invoice', 'Vendor', 'Plan', 'Amount', 'Issued']} rows={(query.data?.data || []).map((record) => [record.invoiceNumber || '—', record.vendor?.name || record.vendor?.email || '—', record.plan?.name || record.planName || '—', formatSubscriptionCurrency(record.amount, record.currency || undefined), formatSubscriptionDate(record.issuedAt || record.createdAt)])} /> }
function AdminAuditLogs() { const query = useQuery({ queryKey: ['admin-subscription-audit-logs'], queryFn: () => subscriptionService.getAdminAuditLogs() }); return <AdminRecord title="Audit logs" query={query} columns={['Actor', 'Action', 'Target', 'Details', 'Timestamp']} rows={(query.data?.data || []).map((record) => [record.actor?.name || record.actor?.email || '—', record.action || '—', `${record.targetType || '—'} ${record.targetId || ''}`, formatUnknownDetails(record.details), formatSubscriptionDate(record.timestamp || record.createdAt)])} /> }

function AdminRecord({ title, query, columns, rows }: { title: string; query: { data?: { data: unknown[] }; isLoading: boolean; isError: boolean; refetch: () => Promise<unknown> }; columns: string[]; rows: string[][] }) { return <section className="space-y-5"><AdminRefresh onRefresh={() => void query.refetch()} /><Card><CardHeader><CardTitle>{title}</CardTitle></CardHeader><CardContent><RecordTable loading={query.isLoading} error={query.isError} empty="No records found."><table className="w-full text-left text-sm"><thead><tr className="border-b text-muted-foreground">{columns.map((column) => <th key={column} className="px-3 py-3">{column}</th>)}</tr></thead><tbody>{rows.map((row, rowIndex) => <tr key={rowIndex} className="border-b align-top">{row.map((cell, cellIndex) => <td key={cellIndex} className="max-w-xs whitespace-pre-wrap px-3 py-3">{cell}</td>)}</tr>)}</tbody></table></RecordTable></CardContent></Card></section> }
function RecordTable({ loading, error, empty, children }: { loading: boolean; error: boolean; empty: string; children: React.ReactNode }) { if (loading) return <Loading />; if (error) return <p className="p-8 text-center text-destructive">Unable to load records.</p>; if (!children) return <p className="p-8 text-center text-muted-foreground">{empty}</p>; return <Card><CardContent className="overflow-x-auto p-0">{children}</CardContent></Card> }
function Loading() { return <p className="p-8 text-center text-muted-foreground">Loading subscription data...</p> }
function AdminRefresh({ onRefresh }: { onRefresh: () => void }) { return <div className="flex justify-end"><Button variant="outline" onClick={onRefresh}><RefreshCw className="h-4 w-4" /> Refresh</Button></div> }
function Pager({ page, pages, onPage }: { page: number; pages: number; onPage: (page: number) => void }) { return <div className="flex items-center justify-end gap-3 text-sm"><span className="text-muted-foreground">Page {page} of {pages}</span><Button size="sm" variant="outline" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</Button><Button size="sm" variant="outline" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</Button></div> }
