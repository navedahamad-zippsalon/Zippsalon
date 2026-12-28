import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { usePermissionContext } from '@/components/PermissionGuard'
import { adminService } from '@/services/admin.service'
import { inventoryService, type LowStockNotificationSettings } from '@/services/inventory.service'
import { userService } from '@/services/user.service'
import { whatsappService } from '@/services/whatsapp.service'
import { useAuthStore } from '@/store/useAuthStore'
import { InventoryPagination } from '@/components/inventory/InventoryPagination'

interface SalonChoice {
  id: string
  name: string
  parentId?: string | null
  branches?: SalonChoice[]
}

const record = (value: unknown) => value && typeof value === 'object' ? value as Record<string, unknown> : {}

function salonChoices(value: unknown): SalonChoice[] {
  const root = record(value)
  const rows = Array.isArray(value) ? value : (root.salons || root.data || root.items || []) as unknown[]
  return rows.flatMap((entry) => {
    const rawSalon = record(entry)
    const salon: SalonChoice = {
      id: typeof rawSalon.id === 'string' ? rawSalon.id : '',
      name: typeof rawSalon.name === 'string' ? rawSalon.name : '',
      parentId: typeof rawSalon.parentId === 'string' ? rawSalon.parentId : null,
      branches: Array.isArray(rawSalon.branches) ? rawSalon.branches.map((value) => {
        const branch = record(value)
        return {
          id: typeof branch.id === 'string' ? branch.id : '',
          name: typeof branch.name === 'string' ? branch.name : '',
          parentId: typeof branch.parentId === 'string' ? branch.parentId : null,
        }
      }) : [],
    }
    return [
      { id: salon.id, name: salon.name, parentId: salon.parentId },
      ...(salon.branches || []).map((branch) => ({ ...branch, parentId: branch.parentId || salon.id })),
    ]
  }).filter((salon) => Boolean(salon.id && salon.name))
}

const blankSettings = (salonId: string, branchId: string): LowStockNotificationSettings => ({
  salonId,
  branchId: branchId || null,
  enabled: false,
  connectionId: null,
  templateId: null,
  recipient: '',
})

const notificationStatus = (entry: Record<string, unknown>) => {
  const message = record(entry.whatsAppMessage)
  return String(message.status || entry.status || 'PROCESSING').replace(/_/g, ' ')
}

export default function InventoryLowStockNotificationSettings() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const { user } = useAuthStore()
  const { hasPermission, isLoading: permissionsLoading } = usePermissionContext()
  const isAdmin = user?.roles?.some((role) => ['ADMIN', 'SUPER_ADMIN'].includes(role)) ?? false
  const canView = hasPermission('inventory.view')
  const canEdit = hasPermission('inventory.edit')
  const canViewWhatsApp = hasPermission('whatsapp.view')
  const [selectedSalonId, setSelectedSalonId] = useState('')
  const [selectedBranchId, setSelectedBranchId] = useState('')
  const [draftState, setDraftState] = useState<{ scopeKey: string; value: LowStockNotificationSettings } | null>(null)
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(20)

  const salonsQuery = useQuery({
    queryKey: ['inventory-low-stock-settings-salons', isAdmin],
    queryFn: async () => salonChoices(isAdmin
      ? await adminService.getAllSalons({ limit: 100 })
      : await userService.getAllMySalons()),
    enabled: canView,
  })
  const salons = salonsQuery.data || []
  const rootSalons = salons.filter((salon) => !salon.parentId)
  const salonId = selectedSalonId || rootSalons[0]?.id || ''
  const scopeKey = `${salonId}:${selectedBranchId || ''}`
  const branches = salons.filter((salon) => salon.parentId === salonId)
  const settingsQuery = useQuery({
    queryKey: ['inventory-low-stock-notification-settings', salonId, selectedBranchId],
    queryFn: () => inventoryService.getLowStockNotificationSettings(salonId, selectedBranchId || undefined),
    enabled: Boolean(salonId) && canView,
  })
  const historyQuery = useQuery({
    queryKey: ['inventory-low-stock-notification-history', salonId, selectedBranchId, page, limit],
    queryFn: () => inventoryService.getLowStockNotificationHistory({
      salonId,
      branchId: selectedBranchId || undefined,
      page,
      limit,
    }),
    enabled: Boolean(salonId) && canView,
  })
  const connectionsQuery = useQuery({
    queryKey: ['low-stock-whatsapp-connections', salonId, selectedBranchId],
    queryFn: () => whatsappService.getConnections({ salonId, limit: 100 }),
    enabled: Boolean(salonId) && canViewWhatsApp,
  })
  const templatesQuery = useQuery({
    queryKey: ['low-stock-whatsapp-templates', salonId, selectedBranchId],
    queryFn: () => whatsappService.getTemplates({ salonId, category: 'UTILITY', limit: 100 }),
    enabled: Boolean(salonId) && canViewWhatsApp,
  })
  const templates = useMemo(
    () => (templatesQuery.data || []).filter((template) =>
      template.status === 'APPROVED' && template.providerStatus === 'APPROVED' && template.category === 'UTILITY',
    ),
    [templatesQuery.data],
  )

  const serverDraft = settingsQuery.isSuccess && salonId ? settingsQuery.data ? {
      ...settingsQuery.data,
      branchId: selectedBranchId || null,
      connectionId: settingsQuery.data.connectionId || null,
      templateId: settingsQuery.data.templateId || null,
    } : blankSettings(salonId, selectedBranchId) : null
  const draft = draftState?.scopeKey === scopeKey ? draftState.value : serverDraft

  const saveMutation = useMutation({
    mutationFn: () => {
      if (!draft) throw new Error('Choose a salon before saving notification settings.')
      if (!/^\+?[1-9]\d{7,14}$/.test(draft.recipient.trim())) throw new Error('Enter a valid Salon Owner WhatsApp number, including country code.')
      if (draft.enabled && (!draft.connectionId || !draft.templateId)) throw new Error('Select a connected WhatsApp number and approved utility template.')
      return inventoryService.saveLowStockNotificationSettings({
        ...draft,
        salonId,
        branchId: selectedBranchId || null,
        recipient: draft.recipient.trim(),
      })
    },
    onSuccess: async (savedSettings) => {
      setDraftState({ scopeKey, value: savedSettings })
      toast.success('Low-stock WhatsApp settings saved.')
      await queryClient.invalidateQueries({ queryKey: ['inventory-low-stock-notification-settings', salonId, selectedBranchId] })
    },
    onError: (error) => toast.error(
      (error as { response?: { data?: { message?: string } } })?.response?.data?.message
      || (error instanceof Error ? error.message : 'Unable to save low-stock notification settings.'),
    ),
  })
  const update = (patch: Partial<LowStockNotificationSettings>) => {
    if (draft) setDraftState({ scopeKey, value: { ...draft, ...patch } })
  }

  if (permissionsLoading || (canView && salonsQuery.isLoading)) {
    return <p role="status" className="rounded-xl border p-8 text-center text-muted-foreground">Loading notification settings…</p>
  }
  if (!canView) return <p role="alert" className="rounded-xl border p-6 text-sm text-muted-foreground">Inventory notifications are unavailable for your role.</p>
  if (salonsQuery.isError) return <ErrorMessage message="Unable to load salon locations." onRetry={() => void salonsQuery.refetch()} />
  if (!rootSalons.length) return <p className="rounded-xl border border-dashed p-8 text-center text-muted-foreground">No salon is available for notification settings.</p>

  return (
    <section className="mx-auto max-w-6xl space-y-6 p-4 md:p-8">
      <header>
        <div className="mb-3 flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => navigate('/inventory')}>Inventory overview</Button>
          <Button variant="outline" size="sm" onClick={() => navigate('/inventory/settings')}>Daily WhatsApp reports</Button>
        </div>
        <h1 className="text-3xl font-bold">Low-stock notification settings</h1>
        <p className="mt-1 text-sm text-muted-foreground">Configure the backend to send an alert when stock reaches its minimum threshold. The alert is re-armed after stock rises above the threshold; reminder intervals are not supported by the current API.</p>
      </header>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-sm font-medium">Salon
          <select className="h-10 w-full rounded-md border bg-background px-3" value={salonId} onChange={(event) => { setSelectedSalonId(event.target.value); setSelectedBranchId(''); setPage(1) }}>
            {rootSalons.map((salon) => <option key={salon.id} value={salon.id}>{salon.name}</option>)}
          </select>
        </label>
        <label className="space-y-1 text-sm font-medium">Notification scope
          <select className="h-10 w-full rounded-md border bg-background px-3" value={selectedBranchId} onChange={(event) => { setSelectedBranchId(event.target.value); setPage(1) }}>
            <option value="">All branches</option>{branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
          </select>
        </label>
      </div>

      {settingsQuery.isLoading ? <div role="status" className="h-48 animate-pulse rounded-xl bg-muted" />
        : settingsQuery.isError ? <ErrorMessage message="Unable to load low-stock notification settings." onRetry={() => void settingsQuery.refetch()} />
          : draft && <article className="space-y-5 rounded-xl border p-5 sm:p-7">
            <label className="flex items-start gap-3 text-sm font-medium">
              <input type="checkbox" className="mt-1" checked={draft.enabled} onChange={(event) => update({ enabled: event.target.checked })} disabled={!canEdit} />
              <span>Enable WhatsApp low-stock alerts<span className="mt-1 block text-xs font-normal text-muted-foreground">Messages are queued by the backend only; this page never sends WhatsApp messages directly.</span></span>
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="space-y-1 text-sm">Salon Owner's WhatsApp number
                <Input type="tel" placeholder="+919876543210" value={draft.recipient} onChange={(event) => update({ recipient: event.target.value })} disabled={!canEdit} />
                <span className="text-xs text-muted-foreground">Include the country code. The backend requires a valid recipient even while alerts are disabled.</span>
              </label>
              <label className="space-y-1 text-sm">Connected WhatsApp account
                <select className="h-10 w-full rounded-md border bg-background px-3" value={draft.connectionId || ''} onChange={(event) => update({ connectionId: event.target.value || null })} disabled={!canEdit || !canViewWhatsApp || connectionsQuery.isLoading || !draft.enabled}>
                  <option value="">Select a connected number</option>
                  {(connectionsQuery.data || []).filter((connection) => connection.status === 'CONNECTED').map((connection) => <option key={connection.id} value={connection.id}>{connection.displayPhoneNumber || connection.verifiedName || connection.id}</option>)}
                </select>
                {!canViewWhatsApp && <span className="text-xs text-muted-foreground">WhatsApp view permission is required to select an account.</span>}
                {connectionsQuery.isError && <span className="text-xs text-destructive">Unable to load WhatsApp accounts.</span>}
              </label>
              <label className="space-y-1 text-sm">Approved utility template
                <select className="h-10 w-full rounded-md border bg-background px-3" value={draft.templateId || ''} onChange={(event) => update({ templateId: event.target.value || null })} disabled={!canEdit || !canViewWhatsApp || templatesQuery.isLoading || !draft.enabled}>
                  <option value="">Select an approved template</option>
                  {templates.map((template) => <option key={template.id} value={template.id}>{template.name} · {template.language}</option>)}
                </select>
                <span className="text-xs text-muted-foreground">The backend requires an approved utility template with a product-name placeholder.</span>
                {templatesQuery.isError && <span className="text-xs text-destructive">Unable to load approved templates.</span>}
              </label>
            </div>
            {canEdit && <Button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending || !draft.recipient.trim() || (draft.enabled && (!draft.connectionId || !draft.templateId))}>
              {saveMutation.isPending ? 'Saving…' : 'Save notification settings'}
            </Button>}
          </article>}

      <article className="space-y-4 rounded-xl border p-5">
        <div><h2 className="font-semibold">Notification history</h2><p className="text-sm text-muted-foreground">Delivery status is provided by the backend and WhatsApp provider.</p></div>
        {historyQuery.isLoading ? <div role="status" className="h-24 animate-pulse rounded bg-muted" />
          : historyQuery.isError ? <ErrorMessage message="Unable to load notification history." onRetry={() => void historyQuery.refetch()} />
            : !historyQuery.data?.data.length ? <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">No low-stock notifications have been queued.</p>
              : <div className="overflow-x-auto rounded-lg border"><table className="w-full min-w-[720px] text-left text-sm">
                <thead className="bg-muted/40"><tr>{['Product', 'Available stock', 'Threshold', 'Notification date', 'WhatsApp status'].map((label) => <th className="p-3" key={label}>{label}</th>)}</tr></thead>
                <tbody className="divide-y">{historyQuery.data.data.map((entry) => {
                  const stock = record(entry.stock)
                  const variant = record(stock.variant)
                  const product = record(variant.product)
                  const available = Math.max(Number(stock.quantity || 0) - Number(stock.reservedQuantity || 0), 0)
                  const unit = String(variant.stockUnit || '')
                  return <tr key={String(entry.id)}>
                    <td className="p-3 font-medium">{String(product.name || 'Inventory product')}</td>
                    <td className="p-3">{available.toLocaleString()} {unit}</td>
                    <td className="p-3">{Number(stock.reorderLevel || 0).toLocaleString()} {unit}</td>
                    <td className="p-3">{entry.createdAt ? new Date(String(entry.createdAt)).toLocaleString() : '—'}</td>
                    <td className="p-3"><span className="rounded-full border px-2 py-1 text-xs">{notificationStatus(entry)}</span></td>
                  </tr>
                })}</tbody>
              </table></div>}
        {historyQuery.data?.meta.total ? <InventoryPagination
          page={page}
          pages={historyQuery.data.meta.pages}
          total={historyQuery.data.meta.total}
          limit={limit}
          isFetching={historyQuery.isFetching}
          setPage={setPage}
          setLimit={(value) => { setLimit(value); setPage(1) }}
        /> : null}
      </article>
    </section>
  )
}

function ErrorMessage({ message, onRetry }: { message: string; onRetry: () => void }) {
  return <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/40 p-3 text-sm text-destructive">{message}<Button size="sm" variant="outline" onClick={onRetry}>Retry</Button></div>
}
