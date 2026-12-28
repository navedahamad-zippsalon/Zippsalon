import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2, Plus, Save, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { usePermissionContext } from '@/components/PermissionGuard'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { useSalonBranchFilter } from '@/hooks/useSalonBranchFilter'
import { billingService, type UpsellRecommendation } from '@/services/billing.service'
import { salonService } from '@/services/service.service'

type RecommendationDraft = UpsellRecommendation & { rowKey: string }

const rowsFrom = (items: UpsellRecommendation[] = []): RecommendationDraft[] =>
  items.map((item, index) => ({ ...item, rowKey: item.id || `${item.sourceServiceId}-${item.recommendedServiceId}-${index}` }))

export default function ServiceUpsellSettings() {
  const queryClient = useQueryClient()
  const { hasPermission, hasModuleAccess, isLoading: permissionsLoading } = usePermissionContext()
  const [selectedSalonId, setSelectedSalonId] = useState('')
  const [selectedBranchId, setSelectedBranchId] = useState('')
  const [draft, setDraft] = useState<RecommendationDraft[] | null>(null)
  const canView = hasPermission('services.view')
  const canManage = hasPermission('services.edit') && hasPermission('billing.invoice.edit')
  const hasBranchAccess = hasModuleAccess('branches')
  const { salonOptions, branchOptions, isSalonsLoading, isBranchesLoading } = useSalonBranchFilter(selectedSalonId || undefined)
  const locationId = selectedBranchId || selectedSalonId

  useEffect(() => {
    if (!selectedSalonId && salonOptions[0]?.value) setSelectedSalonId(salonOptions[0].value)
  }, [salonOptions, selectedSalonId])

  const servicesQuery = useQuery({
    queryKey: ['upsell-service-options', locationId],
    queryFn: async () => {
      const firstPage = await salonService.getSalonServices(locationId, { page: 1, limit: 100, status: 'ACTIVE' })
      const pageCount = Math.max(1, Number(firstPage.meta?.pages || 1))
      const remainingPages = await Promise.all(Array.from({ length: pageCount - 1 }, (_, index) =>
        salonService.getSalonServices(locationId, { page: index + 2, limit: 100, status: 'ACTIVE' }),
      ))
      return [firstPage, ...remainingPages].flatMap((page) => page.data).filter((service) => service.isActive)
    },
    enabled: Boolean(locationId) && canView,
    retry: 1,
  })

  const recommendationsQuery = useQuery({
    queryKey: ['service-upsell-recommendations', locationId],
    queryFn: ({ signal }) => billingService.getUpsellRecommendations(locationId, signal),
    enabled: Boolean(locationId) && canView,
    retry: 1,
  })

  useEffect(() => {
    if (recommendationsQuery.isSuccess) setDraft(rowsFrom(recommendationsQuery.data))
  }, [recommendationsQuery.data, recommendationsQuery.isSuccess])

  const services = servicesQuery.data || []
  const serviceName = useMemo(() => new Map(services.map((service) => [service.id, service.name])), [services])
  const rows = draft ?? rowsFrom(recommendationsQuery.data)
  const duplicate = rows.some((row, index) => row.sourceServiceId && row.recommendedServiceId
    && rows.findIndex((other) => other.sourceServiceId === row.sourceServiceId && other.recommendedServiceId === row.recommendedServiceId) !== index)
  const invalid = rows.some((row) => !row.sourceServiceId || !row.recommendedServiceId
    || row.sourceServiceId === row.recommendedServiceId
    || !Number.isInteger(row.priority) || row.priority < 0 || row.priority > 1000)

  const saveMutation = useMutation({
    mutationFn: () => billingService.saveUpsellRecommendations(locationId, rows.map((row) => ({
      sourceServiceId: row.sourceServiceId,
      recommendedServiceId: row.recommendedServiceId,
      priority: row.priority,
      isActive: row.isActive,
    }))),
    onSuccess: async (items) => {
      setDraft(rowsFrom(items))
      toast.success('Service recommendations saved.')
      await queryClient.invalidateQueries({ queryKey: ['service-upsell-recommendations', locationId] })
    },
    onError: (error) => toast.error(
      (error as { response?: { data?: { message?: string } } })?.response?.data?.message
        || 'Unable to save service recommendations. Your changes are still available to retry.',
    ),
  })

  const updateRow = (rowKey: string, patch: Partial<RecommendationDraft>) =>
    setDraft(rows.map((row) => row.rowKey === rowKey ? { ...row, ...patch } : row))

  if (permissionsLoading || isSalonsLoading) return <p role="status" className="rounded-xl border p-8 text-center text-muted-foreground">Loading recommendation settings…</p>
  if (!canView) return <p role="alert" className="rounded-xl border p-6 text-sm text-muted-foreground">Service recommendation settings are unavailable for your role.</p>

  return (
    <section className="mx-auto max-w-6xl space-y-6 p-4 md:p-8">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold">Service recommendations</h1>
          <p className="mt-1 text-sm text-muted-foreground">Choose which services to recommend when a customer books a matching service.</p>
        </div>
        {canManage && <Button type="button" variant="outline" onClick={() => setDraft([...rows, {
          rowKey: `new-${Date.now()}-${Math.random()}`,
          sourceServiceId: '',
          recommendedServiceId: '',
          priority: 0,
          isActive: true,
        }])} disabled={!locationId || servicesQuery.isLoading}>
          <Plus className="mr-2 h-4 w-4" />Add recommendation
        </Button>}
      </header>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-sm font-medium">Salon
          <select className="h-10 w-full rounded-md border bg-background px-3" value={selectedSalonId} onChange={(event) => {
            setSelectedSalonId(event.target.value)
            setSelectedBranchId('')
            setDraft(null)
          }}>
            {salonOptions.map((salon) => <option key={salon.value} value={salon.value}>{salon.label}</option>)}
          </select>
        </label>
        {hasBranchAccess && <label className="space-y-1 text-sm font-medium">Branch
          <select className="h-10 w-full rounded-md border bg-background px-3" value={selectedBranchId} onChange={(event) => {
            setSelectedBranchId(event.target.value)
            setDraft(null)
          }} disabled={!selectedSalonId || isBranchesLoading}>
            <option value="">Main salon</option>{branchOptions.map((branch) => <option key={branch.value} value={branch.value}>{branch.label}</option>)}
          </select>
        </label>}
      </div>

      {servicesQuery.isError && <ErrorMessage message="Unable to load active salon services." onRetry={() => void servicesQuery.refetch()} />}
      {recommendationsQuery.isError && <ErrorMessage message="Unable to load saved recommendations." onRetry={() => void recommendationsQuery.refetch()} />}
      {(servicesQuery.isLoading || recommendationsQuery.isLoading) && <div role="status" className="h-28 animate-pulse rounded-xl bg-muted" />}

      {!servicesQuery.isLoading && !services.length && <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">No active services are available at this location.</p>}

      {services.length > 0 && !recommendationsQuery.isLoading && (
        <div className="space-y-3">
          {rows.length ? rows.map((row) => (
            <article key={row.rowKey} className="grid gap-3 rounded-xl border p-4 sm:grid-cols-[1fr_1fr_110px_110px_auto] sm:items-end">
              <label className="space-y-1 text-sm">When customer books
                <select className="h-10 w-full rounded-md border bg-background px-3" value={row.sourceServiceId} onChange={(event) => updateRow(row.rowKey, { sourceServiceId: event.target.value })} disabled={!canManage || servicesQuery.isLoading}>
                  <option value="">Select a main service</option>{services.map((service) => <option key={service.id} value={service.id}>{service.name}</option>)}
                  {row.sourceServiceId && !serviceName.has(row.sourceServiceId) && <option value={row.sourceServiceId}>{row.sourceService?.name || 'Previously selected service'}</option>}
                </select>
              </label>
              <label className="space-y-1 text-sm">Recommend
                <select className="h-10 w-full rounded-md border bg-background px-3" value={row.recommendedServiceId} onChange={(event) => updateRow(row.rowKey, { recommendedServiceId: event.target.value })} disabled={!canManage || servicesQuery.isLoading}>
                  <option value="">Select a recommended service</option>{services.map((service) => <option key={service.id} value={service.id}>{service.name}</option>)}
                  {row.recommendedServiceId && !serviceName.has(row.recommendedServiceId) && <option value={row.recommendedServiceId}>{row.recommendedService?.name || 'Previously selected service'}</option>}
                </select>
              </label>
              <label className="space-y-1 text-sm">Priority
                <Input type="number" min="0" max="1000" step="1" value={row.priority} onChange={(event) => updateRow(row.rowKey, { priority: Number(event.target.value) })} disabled={!canManage} />
              </label>
              <label className="flex h-10 items-center gap-2 text-sm">Active
                <Switch checked={row.isActive} onCheckedChange={(checked) => updateRow(row.rowKey, { isActive: checked })} disabled={!canManage} />
              </label>
              {canManage && <Button type="button" size="icon" variant="ghost" aria-label="Remove recommendation" onClick={() => setDraft(rows.filter((item) => item.rowKey !== row.rowKey))}>
                <Trash2 className="h-4 w-4 text-destructive" />
              </Button>}
            </article>
          )) : <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">No recommendations configured. Add a service pair to get started.</p>}
        </div>
      )}

      {canManage && services.length > 0 && (
        <div className="space-y-2 border-t pt-4">
          {duplicate && <p role="alert" className="text-sm text-destructive">Each main-service and recommendation pair can only be configured once.</p>}
          {invalid && !duplicate && <p role="alert" className="text-sm text-destructive">Choose two different services and enter a priority from 0 to 1000.</p>}
          <Button type="button" onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending || servicesQuery.isLoading || recommendationsQuery.isLoading || invalid || duplicate}>
            {saveMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
            Save recommendations
          </Button>
        </div>
      )}
    </section>
  )
}

function ErrorMessage({ message, onRetry }: { message: string; onRetry: () => void }) {
  return <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/40 p-3 text-sm text-destructive">{message}<Button type="button" size="sm" variant="outline" onClick={onRetry}>Retry</Button></div>
}
