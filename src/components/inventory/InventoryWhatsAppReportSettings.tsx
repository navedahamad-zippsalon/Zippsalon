import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { usePermissionContext } from '@/components/PermissionGuard'
import { adminService } from '@/services/admin.service'
import { inventoryReportService, type DailyInventoryReportSettings } from '@/services/inventory-report.service'
import { userService } from '@/services/user.service'
import { whatsappService } from '@/services/whatsapp.service'
import { useAuthStore } from '@/store/useAuthStore'

interface SalonChoice {
  id: string
  name: string
  parentId?: string | null
}

const blankSettings = (salonId: string): DailyInventoryReportSettings => ({
  salonId,
  branchId: null,
  connectionId: null,
  templateId: null,
  recipient: '',
  timezone: 'Asia/Kolkata',
  morningEnabled: false,
  eveningEnabled: true,
  morningReportTime: '09:00',
  eveningReportTime: '21:00',
  includeProductConsumption: true,
  includeLowStockAlerts: true,
  includeDailyServiceSummary: true,
  enabled: false,
})

function salonChoices(value: unknown): SalonChoice[] {
  const root = value && typeof value === 'object' ? value as { salons?: unknown[]; data?: unknown[]; items?: unknown[] } : {}
  const rows = Array.isArray(value) ? value : root.salons || root.data || root.items || []
  return rows.flatMap((entry) => {
    if (!entry || typeof entry !== 'object') return []
    const salon = entry as SalonChoice & { branches?: SalonChoice[] }
    return [
      { id: salon.id, name: salon.name, parentId: salon.parentId },
      ...(salon.branches || []).map((branch) => ({ ...branch, parentId: branch.parentId || salon.id })),
    ]
  }).filter((salon) => Boolean(salon.id && salon.name))
}

const reportStatus = (value: unknown) => {
  const status = String(value || '').toUpperCase()
  if (status === 'QUEUED') return 'Scheduled'
  if (status === 'SENT' || status === 'READ') return 'Sent'
  if (status === 'DELIVERED') return 'Delivered'
  if (status === 'FAILED') return 'Failed'
  return status || 'Processing'
}

export default function InventoryWhatsAppReportSettings() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const { user } = useAuthStore()
  const { hasPermission, isLoading: permissionsLoading } = usePermissionContext()
  const isAdmin = user?.roles?.some((role) => ['ADMIN', 'SUPER_ADMIN'].includes(role)) ?? false
  const canView = hasPermission('whatsapp.view')
  const canEdit = hasPermission('inventory.edit') && hasPermission('whatsapp.edit')
  const [selectedSalonId, setSelectedSalonId] = useState('')
  const [selectedBranchId, setSelectedBranchId] = useState('')
  const [previewPeriod, setPreviewPeriod] = useState<'MORNING' | 'EVENING'>('EVENING')
  const [draft, setDraft] = useState<DailyInventoryReportSettings | null>(null)

  const salonsQuery = useQuery({
    queryKey: ['inventory-report-salons', isAdmin],
    queryFn: async () => salonChoices(isAdmin
      ? await adminService.getAllSalons({ limit: 100 })
      : await userService.getAllMySalons()),
  })
  const salons = salonsQuery.data || []
  const rootSalons = salons.filter((salon) => !salon.parentId)

  useEffect(() => {
    if (!selectedSalonId && rootSalons[0]?.id) setSelectedSalonId(rootSalons[0].id)
  }, [rootSalons, selectedSalonId])

  const settingsQuery = useQuery({
    queryKey: ['inventory-daily-report-settings', selectedSalonId, selectedBranchId],
    queryFn: () => inventoryReportService.getDailySettings(selectedSalonId, selectedBranchId || undefined),
    enabled: Boolean(selectedSalonId) && canView,
  })
  const connectionsQuery = useQuery({
    queryKey: ['whatsapp-report-connections', selectedSalonId, selectedBranchId],
    queryFn: () => whatsappService.getConnections({ salonId: selectedSalonId, limit: 100 }),
    enabled: Boolean(selectedSalonId) && canView,
  })
  const templatesQuery = useQuery({
    queryKey: ['whatsapp-report-templates', selectedSalonId, selectedBranchId],
    queryFn: () => whatsappService.getTemplates({ salonId: selectedSalonId, category: 'UTILITY', limit: 100 }),
    enabled: Boolean(selectedSalonId) && canView,
  })
  const previewQuery = useQuery({
    queryKey: ['inventory-daily-report-preview', selectedSalonId, selectedBranchId, previewPeriod, settingsQuery.data?.updatedAt],
    queryFn: () => inventoryReportService.getDailyPreview(selectedSalonId, selectedBranchId || undefined, previewPeriod),
    enabled: Boolean(selectedSalonId) && canView,
  })
  const historyQuery = useQuery({
    queryKey: ['inventory-daily-report-history', selectedSalonId, selectedBranchId],
    queryFn: () => inventoryReportService.getDailyHistory(selectedSalonId, selectedBranchId || undefined),
    enabled: Boolean(selectedSalonId) && canView,
  })

  useEffect(() => {
    if (!selectedSalonId || !settingsQuery.isSuccess) return
    const saved = settingsQuery.data
    setDraft(saved ? {
      ...saved,
      branchId: selectedBranchId || null,
      connectionId: saved.connectionId || null,
      templateId: saved.templateId || null,
    } : { ...blankSettings(selectedSalonId), branchId: selectedBranchId || null })
  }, [selectedSalonId, selectedBranchId, settingsQuery.data, settingsQuery.isSuccess])

  const connections = connectionsQuery.data || []
  const templates = useMemo(
    () => (templatesQuery.data || []).filter((template) => template.status === 'APPROVED' && template.providerStatus === 'APPROVED' && template.category === 'UTILITY'),
    [templatesQuery.data],
  )
  const branches = salons.filter((salon) => salon.parentId === selectedSalonId)
  const saveMutation = useMutation({
    mutationFn: () => {
      if (!draft) throw new Error('Select a salon before saving report settings.')
      if (!draft.connectionId || !draft.templateId || !draft.recipient.trim()) throw new Error('Choose a WhatsApp connection, approved template, and recipient number.')
      return inventoryReportService.saveDailySettings({
        ...draft,
        salonId: selectedSalonId,
        branchId: selectedBranchId || null,
        connectionId: draft.connectionId,
        templateId: draft.templateId,
      })
    },
    onSuccess: async () => {
      toast.success('Daily WhatsApp report settings saved.')
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['inventory-daily-report-settings', selectedSalonId, selectedBranchId] }),
        queryClient.invalidateQueries({ queryKey: ['inventory-daily-report-preview', selectedSalonId, selectedBranchId] }),
      ])
    },
    onError: (error) => toast.error((error as { response?: { data?: { message?: string } } })?.response?.data?.message || (error instanceof Error ? error.message : 'Unable to save report settings.')),
  })
  const testMutation = useMutation({
    mutationFn: () => inventoryReportService.sendTestReport(selectedSalonId, selectedBranchId || undefined),
    onSuccess: (result) => toast.success(`Test report queued for ${result.recipient}.`),
    onError: (error) => toast.error((error as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Unable to queue the test report.'),
  })
  const retryMutation = useMutation({
    mutationFn: (id: string) => inventoryReportService.retryDailyReport(id),
    onSuccess: async () => {
      toast.success('Failed report queued for retry.')
      await queryClient.invalidateQueries({ queryKey: ['inventory-daily-report-history', selectedSalonId, selectedBranchId] })
    },
    onError: () => toast.error('Unable to retry this report.'),
  })
  const update = (patch: Partial<DailyInventoryReportSettings>) => setDraft((current) => current ? { ...current, ...patch } : current)

  if (permissionsLoading || salonsQuery.isLoading) return <p role="status" className="rounded-xl border p-8 text-center text-muted-foreground">Loading report settings…</p>
  if (!canView) return <p role="alert" className="rounded-xl border p-6 text-sm text-muted-foreground">WhatsApp report settings are unavailable for your role.</p>
  if (salonsQuery.isError) return <ErrorMessage message="Unable to load salon locations." onRetry={() => void salonsQuery.refetch()} />
  if (!rootSalons.length) return <p className="rounded-xl border border-dashed p-8 text-center text-muted-foreground">No salon is available for report settings.</p>

  return (
    <section className="mx-auto max-w-6xl space-y-6 p-4 md:p-8">
      <header>
        <Button className="mb-3" variant="outline" size="sm" onClick={() => navigate('/inventory')}>Inventory overview</Button>
        <h1 className="text-3xl font-bold">Automated WhatsApp inventory reports</h1>
        <p className="mt-1 text-sm text-muted-foreground">Morning reports cover the previous day; evening reports cover the current day. Enabled reports are queued automatically in the selected timezone.</p>
      </header>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-sm font-medium">Salon
          <select className="h-10 w-full rounded-md border bg-background px-3" value={selectedSalonId} onChange={(event) => { setSelectedSalonId(event.target.value); setSelectedBranchId('') }}>
            {rootSalons.map((salon) => <option key={salon.id} value={salon.id}>{salon.name}</option>)}
          </select>
        </label>
        <label className="space-y-1 text-sm font-medium">Report location
          <select className="h-10 w-full rounded-md border bg-background px-3" value={selectedBranchId} onChange={(event) => setSelectedBranchId(event.target.value)}>
            <option value="">All branches</option>{branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
          </select>
        </label>
      </div>

      {settingsQuery.isLoading ? <div className="h-48 animate-pulse rounded-xl bg-muted" /> : settingsQuery.isError ? <ErrorMessage message="Unable to load report settings." onRetry={() => void settingsQuery.refetch()} /> : draft && (
        <article className="space-y-5 rounded-xl border p-5 sm:p-7">
          <label className="flex items-center gap-3 text-sm font-medium">
            <input type="checkbox" checked={draft.enabled} onChange={(event) => update({ enabled: event.target.checked })} disabled={!canEdit} />
            Enable automatic reports for this location
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <section className="space-y-3 rounded-lg border p-4">
              <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={draft.morningEnabled} onChange={(event) => update({ morningEnabled: event.target.checked })} disabled={!canEdit || !draft.enabled} />Enable morning report</label>
              <label className="block space-y-1 text-sm">Morning report time<Input type="time" value={draft.morningReportTime} onChange={(event) => update({ morningReportTime: event.target.value })} disabled={!canEdit || !draft.enabled || !draft.morningEnabled} /></label>
              <p className="text-xs text-muted-foreground">Default 9:00 AM · summarizes the previous calendar day.</p>
            </section>
            <section className="space-y-3 rounded-lg border p-4">
              <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={draft.eveningEnabled} onChange={(event) => update({ eveningEnabled: event.target.checked })} disabled={!canEdit || !draft.enabled} />Enable evening report</label>
              <label className="block space-y-1 text-sm">Evening report time<Input type="time" value={draft.eveningReportTime} onChange={(event) => update({ eveningReportTime: event.target.value })} disabled={!canEdit || !draft.enabled || !draft.eveningEnabled} /></label>
              <p className="text-xs text-muted-foreground">Default 9:00 PM · summarizes the current calendar day.</p>
            </section>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-1 text-sm">WhatsApp connection
              <select className="h-10 w-full rounded-md border bg-background px-3" value={draft.connectionId || ''} onChange={(event) => update({ connectionId: event.target.value || null })} disabled={!canEdit || connectionsQuery.isLoading}>
                <option value="">Select a connected number</option>
                {connections.map((connection) => <option key={connection.id} value={connection.id}>{connection.displayPhoneNumber || connection.verifiedName || connection.id} · {connection.status}</option>)}
              </select>
              {connectionsQuery.isError && <span className="text-xs text-destructive">Unable to load WhatsApp connections.</span>}
            </label>
            <label className="space-y-1 text-sm">Approved utility template
              <select className="h-10 w-full rounded-md border bg-background px-3" value={draft.templateId || ''} onChange={(event) => update({ templateId: event.target.value || null })} disabled={!canEdit || templatesQuery.isLoading}>
                <option value="">Select an approved template</option>
                {templates.map((template) => <option key={template.id} value={template.id}>{template.name} · {template.language}</option>)}
              </select>
              {templatesQuery.isError && <span className="text-xs text-destructive">Unable to load WhatsApp templates.</span>}
            </label>
            <label className="space-y-1 text-sm">WhatsApp mobile number<Input type="tel" placeholder="+919876543210" value={draft.recipient} onChange={(event) => update({ recipient: event.target.value })} disabled={!canEdit} /></label>
            <label className="space-y-1 text-sm">Timezone<Input value={draft.timezone} onChange={(event) => update({ timezone: event.target.value })} placeholder="Asia/Kolkata" disabled={!canEdit} /></label>
          </div>
          <div className="flex flex-wrap gap-5">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.includeProductConsumption} onChange={(event) => update({ includeProductConsumption: event.target.checked })} disabled={!canEdit} />Include product consumption</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.includeLowStockAlerts} onChange={(event) => update({ includeLowStockAlerts: event.target.checked })} disabled={!canEdit} />Include low-stock alerts</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.includeDailyServiceSummary} onChange={(event) => update({ includeDailyServiceSummary: event.target.checked })} disabled={!canEdit} />Include daily service summary</label>
          </div>
          {canEdit && <div className="flex flex-wrap gap-2">
            <Button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending || !draft.connectionId || !draft.templateId || !draft.recipient.trim()}>{saveMutation.isPending ? 'Saving…' : 'Save settings'}</Button>
            <Button variant="outline" onClick={() => testMutation.mutate()} disabled={testMutation.isPending || !settingsQuery.data?.connectionId || !settingsQuery.data?.templateId}>{testMutation.isPending ? 'Queueing…' : 'Send test report'}</Button>
          </div>}
        </article>
      )}

      <article className="space-y-3 rounded-xl border p-5">
        <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-semibold">Report preview</h2><p className="text-sm text-muted-foreground">Generated from inventory transactions and saved report options.</p></div>
          <label className="flex items-center gap-2 text-sm">Preview
            <select className="h-10 rounded-md border bg-background px-3" value={previewPeriod} onChange={(event) => setPreviewPeriod(event.target.value as 'MORNING' | 'EVENING')}>
              <option value="MORNING">Morning · previous day</option><option value="EVENING">Evening · current day</option>
            </select>
          </label>
        </div>
        {previewQuery.isLoading ? <div className="h-24 animate-pulse rounded bg-muted" /> : previewQuery.isError ? <ErrorMessage message="Unable to generate report preview." onRetry={() => void previewQuery.refetch()} /> : previewQuery.data?.messages.map((message, index) => <pre key={index} className="max-h-80 overflow-auto whitespace-pre-wrap rounded-lg bg-muted/40 p-4 text-xs">{message}</pre>)}
      </article>

      <article className="space-y-3 rounded-xl border p-5">
        <div><h2 className="font-semibold">Report history</h2><p className="text-sm text-muted-foreground">Delivery status is updated by the WhatsApp provider.</p></div>
        {historyQuery.isLoading ? <div className="h-20 animate-pulse rounded bg-muted" /> : historyQuery.isError ? <ErrorMessage message="Unable to load report history." onRetry={() => void historyQuery.refetch()} /> : !historyQuery.data?.length ? <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">No daily reports have been scheduled yet.</p> : (
          <div className="overflow-x-auto rounded-lg border"><table className="w-full min-w-[760px] text-left text-sm">
            <thead className="bg-muted/40"><tr>{['Report date', 'Report type', 'Scheduled time', 'WhatsApp number', 'Branch', 'Status', 'Error', ''].map((label) => <th className="p-3" key={label}>{label}</th>)}</tr></thead>
            <tbody className="divide-y">{historyQuery.data.map((entry) => {
              const status = reportStatus(entry.status)
              const id = String(entry.id || '')
              const period = String(entry.period || '').toUpperCase()
              const scheduledTime = period === 'MORNING' ? draft?.morningReportTime : draft?.eveningReportTime
              return <tr key={id}>
                <td className="p-3">{entry.reportDate ? new Date(String(entry.reportDate)).toLocaleDateString() : '—'}</td>
                <td className="p-3">{period === 'MORNING' ? 'Morning' : period === 'EVENING' ? 'Evening' : '—'}</td>
                <td className="p-3">{scheduledTime || '—'} · {draft?.timezone || 'Asia/Kolkata'}</td>
                <td className="p-3">{String(entry.recipient || '—')}</td>
                <td className="p-3">{branches.find((branch) => branch.id === String(entry.branchId || ''))?.name || (entry.branchId ? 'Branch' : 'All branches')}</td>
                <td className="p-3"><span className="rounded-full border px-2 py-1 text-xs">{status}</span></td>
                <td className="max-w-56 truncate p-3" title={String(entry.failureReason || '')}>{String(entry.failureReason || '—')}</td>
                <td className="p-3">{status === 'Failed' && canEdit && <Button size="sm" variant="outline" onClick={() => retryMutation.mutate(id)} disabled={retryMutation.isPending}>Retry</Button>}</td>
              </tr>
            })}</tbody>
          </table></div>
        )}
      </article>
    </section>
  )
}

function ErrorMessage({ message, onRetry }: { message: string; onRetry: () => void }) {
  return <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/40 p-3 text-sm text-destructive">{message}<Button size="sm" variant="outline" onClick={onRetry}>Retry</Button></div>
}
