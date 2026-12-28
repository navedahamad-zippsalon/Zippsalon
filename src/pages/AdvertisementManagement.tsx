import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Edit, Eye, Grid2X2, GripVertical, List, Loader2, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { AdvertisementForm } from '@/components/advertisements/AdvertisementForm'
import { AdvertisementCard, mediaUrl } from '@/components/advertisements/AdvertisementCard'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { PaginationControls } from '@/components/ui/pagination-controls'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Can } from '@/components/PermissionGuard'
import {
  advertisementService,
  type Advertisement,
  type AdvertisementAudience,
  type AdvertisementMediaType,
  type AdvertisementPayload,
  type AdvertisementStatus,
  type AdvertisementTargetType,
} from '@/services/advertisement.service'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

type ViewMode = 'list' | 'cards'

const errorMessage = (error: unknown, fallback: string) => {
  const value = error as { response?: { status?: number; data?: { message?: string } }; message?: string }
  if (value.response?.status === 403) return 'You do not have permission to manage advertisements.'
  const message = value.response?.data?.message
  if (message && !/stack|prisma|internal server error/i.test(message)) return message
  return fallback
}

const statusLabel = (status?: string | null) => {
  if (!status) return 'Unknown'
  const normalized = status.toLowerCase()
  return normalized.charAt(0).toUpperCase() + normalized.slice(1)
}

const statusVariant = (status?: string | null): 'default' | 'secondary' | 'destructive' | 'outline' => {
  if (status === 'ACTIVE') return 'default'
  if (status === 'EXPIRED') return 'destructive'
  if (status === 'SCHEDULED' || status === 'DRAFT') return 'outline'
  return 'secondary'
}

const formatDate = (value?: string | null, fallback = '—') => {
  if (!value) return fallback
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  const date = dateOnly
    ? new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]))
    : new Date(value)
  return Number.isNaN(date.getTime()) ? fallback : date.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' })
}

const getPincodes = (advertisement: Advertisement) => {
  const pincodes = advertisement.pincodes || advertisement.targetPincodes || []
  return Array.isArray(pincodes) ? pincodes : []
}

function AdvertisementMediaPreview({ advertisement }: { advertisement: Advertisement }) {
  if (advertisement.mediaType === 'TEXT') {
    return <div className="flex h-12 w-16 items-center justify-center overflow-hidden rounded bg-primary/5 p-1 text-center text-[8px] leading-tight">{advertisement.textContent || advertisement.description || 'Text ad'}</div>
  }
  if (!advertisement.mediaUrl) {
    return <div className="flex h-12 w-16 items-center justify-center rounded bg-muted text-[8px] text-muted-foreground">No media</div>
  }
  if (advertisement.mediaType === 'VIDEO') {
    return <video src={mediaUrl(advertisement.mediaUrl)} muted playsInline className="h-12 w-16 rounded bg-black object-cover" aria-label={`${advertisement.title} video preview`} />
  }
  return <img src={mediaUrl(advertisement.mediaUrl)} alt={`${advertisement.title} preview`} className="h-12 w-16 rounded object-cover" />
}

const isPincodeTargeted = (advertisement: Advertisement) => advertisement.targetType === 'PINCODE'
const durationLabel = (advertisement: Advertisement) => {
  if (!advertisement.duration || !advertisement.durationUnit) return '—'
  const unit = advertisement.durationUnit.toLowerCase().replace(/s$/, '')
  return `${advertisement.duration} ${advertisement.duration === 1 ? unit : `${unit}s`}`
}

function AdvertisementMetadata({ advertisement }: { advertisement: Advertisement }) {
  const pincodeTarget = isPincodeTargeted(advertisement)
  return (
    <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-2">
      <div><dt className="text-muted-foreground">Target</dt><dd className="font-medium">{pincodeTarget ? 'Selected Pincodes' : 'All Locations'}</dd></div>
      <div><dt className="text-muted-foreground">Pincodes</dt><dd className="break-words font-medium">{pincodeTarget ? getPincodes(advertisement).join(', ') || 'None listed' : 'All'}</dd></div>
      <div><dt className="text-muted-foreground">Media type</dt><dd className="font-medium">{advertisement.mediaType}</dd></div>
      <div><dt className="text-muted-foreground">Duration</dt><dd className="font-medium">{durationLabel(advertisement)}</dd></div>
      <div><dt className="text-muted-foreground">Status</dt><dd><Badge variant={statusVariant(advertisement.status)}>{statusLabel(advertisement.status)}</Badge></dd></div>
      <div><dt className="text-muted-foreground">Start date</dt><dd className="font-medium">{formatDate(advertisement.startAt, 'Immediately')}</dd></div>
      <div><dt className="text-muted-foreground">End date</dt><dd className="font-medium">{formatDate(advertisement.endAt)}</dd></div>
    </dl>
  )
}

function AdvertisementActions({
  advertisement,
  loadingEdit,
  loadingView,
  statusPending,
  onView,
  onEdit,
  onStatus,
  onDelete,
}: {
  advertisement: Advertisement
  loadingEdit: boolean
  loadingView: boolean
  statusPending: boolean
  onView: () => void
  onEdit: () => void
  onStatus: () => void
  onDelete: () => void
}) {
  return (
    <div className="flex flex-wrap items-center gap-1">
      <Button size="icon" variant="ghost" aria-label={`View ${advertisement.title}`} disabled={loadingView} onClick={onView}>
        {loadingView ? <Loader2 className="h-4 w-4 animate-spin" /> : <Eye className="h-4 w-4" />}
      </Button>
      <Can permission="advertisement.update">
        <Button size="icon" variant="ghost" aria-label={`Edit ${advertisement.title}`} disabled={loadingEdit} onClick={onEdit}>
          {loadingEdit ? <Loader2 className="h-4 w-4 animate-spin" /> : <Edit className="h-4 w-4" />}
        </Button>
      </Can>
      <Can permission="advertisement.status">
        <Button size="icon" variant="ghost" aria-label={`Toggle ${advertisement.title}`} disabled={statusPending} onClick={onStatus}>
          {statusPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
        </Button>
      </Can>
      <Can permission="advertisement.delete">
        <Button size="icon" variant="ghost" aria-label={`Delete ${advertisement.title}`} onClick={onDelete}><Trash2 className="h-4 w-4 text-destructive" /></Button>
      </Can>
    </div>
  )
}

export default function AdvertisementManagement() {
  const client = useQueryClient()
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [mediaType, setMediaType] = useState<AdvertisementMediaType | ''>('')
  const [audience, setAudience] = useState<AdvertisementAudience | ''>('')
  const [status, setStatus] = useState<AdvertisementStatus | ''>('')
  const [targetType, setTargetType] = useState<AdvertisementTargetType | ''>('')
  const [pincode, setPincode] = useState('')
  const [date, setDate] = useState('')
  const [page, setPage] = useState(1)
  const [viewMode, setViewMode] = useState<ViewMode>('list')
  const [editing, setEditing] = useState<Advertisement | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [viewing, setViewing] = useState<Advertisement | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Advertisement | null>(null)
  const [loadingEditId, setLoadingEditId] = useState<string | null>(null)
  const [loadingViewId, setLoadingViewId] = useState<string | null>(null)
  const [orderDraft, setOrderDraft] = useState<Record<string, number>>({})

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [search])

  const params = {
    page,
    limit: 10,
    search: debouncedSearch || undefined,
    mediaType: mediaType || undefined,
    targetAudience: audience || undefined,
    status: status || undefined,
    targetType: targetType || undefined,
    pincode: pincode.trim() || undefined,
    date: date || undefined,
    sortBy: 'createdAt',
    sortOrder: 'desc' as const,
  }
  const query = useQuery({
    queryKey: ['admin-advertisements', params],
    queryFn: () => advertisementService.getAdvertisements(params),
  })
  const items = query.data?.items || []

  const save = useMutation({
    mutationFn: (payload: AdvertisementPayload) => editing
      ? advertisementService.updateAdvertisement(editing.id, payload)
      : advertisementService.createAdvertisement(payload),
    onSuccess: async () => {
      toast.success(editing ? 'Advertisement updated.' : 'Advertisement created.')
      let resetList = false
      if (!editing) {
        resetList = page !== 1 || Boolean(search || mediaType || audience || status || targetType || pincode || date)
        setSearch('')
        setDebouncedSearch('')
        setMediaType('')
        setAudience('')
        setStatus('')
        setTargetType('')
        setPincode('')
        setDate('')
        setPage(1)
      }
      await client.invalidateQueries({
        queryKey: ['admin-advertisements'],
        ...(resetList ? { refetchType: 'none' as const } : {}),
      })
      setFormOpen(false)
      setEditing(null)
    },
    onError: error => toast.error(errorMessage(error, 'Unable to save advertisement.')),
  })
  const statusMutation = useMutation({
    mutationFn: ({ id, next }: { id: string; next: AdvertisementStatus }) => advertisementService.updateAdvertisementStatus(id, next),
    onSuccess: () => {
      toast.success('Advertisement status updated.')
      void client.invalidateQueries({ queryKey: ['admin-advertisements'] })
    },
    onError: error => toast.error(errorMessage(error, 'Unable to update advertisement status.')),
  })
  const deleteMutation = useMutation({
    mutationFn: (id: string) => advertisementService.deleteAdvertisement(id),
    onSuccess: () => {
      toast.success('Advertisement deleted.')
      if (items.length === 1 && page > 1) setPage(current => current - 1)
      void client.invalidateQueries({ queryKey: ['admin-advertisements'] })
      setDeleteTarget(null)
    },
    onError: error => toast.error(errorMessage(error, 'Unable to delete advertisement.')),
  })
  const reorder = useMutation({
    mutationFn: (orderedItems: Array<{ id: string; displayOrder: number }>) => advertisementService.reorderAdvertisements(orderedItems),
    onSuccess: () => {
      toast.success('Display order saved.')
      void client.invalidateQueries({ queryKey: ['admin-advertisements'] })
    },
    onError: error => toast.error(errorMessage(error, 'Unable to save display order.')),
  })

  const openCreate = () => {
    setEditing(null)
    setFormOpen(true)
  }
  const openEdit = async (item: Advertisement) => {
    setLoadingEditId(item.id)
    try {
      const detail = await advertisementService.getAdvertisement(item.id)
      setEditing(detail)
      setFormOpen(true)
    } catch (error) {
      toast.error(errorMessage(error, 'Unable to load advertisement.'))
    } finally {
      setLoadingEditId(null)
    }
  }
  const openView = async (item: Advertisement) => {
    setLoadingViewId(item.id)
    try {
      setViewing(await advertisementService.getAdvertisement(item.id))
    } catch (error) {
      toast.error(errorMessage(error, 'Unable to load advertisement details.'))
    } finally {
      setLoadingViewId(null)
    }
  }
  const clearFilters = () => {
    setSearch('')
    setMediaType('')
    setAudience('')
    setStatus('')
    setTargetType('')
    setPincode('')
    setDate('')
    setPage(1)
  }
  const hasActiveFilters = Boolean(search || mediaType || audience || status || targetType || pincode || date)
  const renderActions = (item: Advertisement) => (
    <AdvertisementActions
      advertisement={item}
      loadingEdit={loadingEditId === item.id}
      loadingView={loadingViewId === item.id}
      statusPending={statusMutation.isPending}
      onView={() => void openView(item)}
      onEdit={() => void openEdit(item)}
      onStatus={() => statusMutation.mutate({ id: item.id, next: item.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' })}
      onDelete={() => setDeleteTarget(item)}
    />
  )

  if (formOpen) {
    return (
      <main className="space-y-6 p-4 md:p-8">
        <div>
          <h1 className="text-3xl font-bold">{editing ? 'Edit advertisement' : 'Create advertisement'}</h1>
          <p className="mt-1 text-sm text-muted-foreground">Manage promotional content shown to customers and vendors.</p>
        </div>
        <AdvertisementForm
          advertisement={editing || undefined}
          submitting={save.isPending}
          onSubmit={payload => save.mutate(payload)}
          onCancel={() => { if (!save.isPending) { setFormOpen(false); setEditing(null) } }}
        />
      </main>
    )
  }

  return (
    <main className="space-y-6 p-4 md:p-8">
      <header className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-3xl font-bold">Advertisements</h1>
          <p className="mt-1 text-sm text-muted-foreground">Create, schedule, and manage promotional content.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-md border p-1" role="group" aria-label="Advertisement display mode">
            <Button type="button" variant={viewMode === 'list' ? 'secondary' : 'ghost'} size="sm" aria-pressed={viewMode === 'list'} onClick={() => setViewMode('list')}>
              <List className="mr-2 h-4 w-4" />List
            </Button>
            <Button type="button" variant={viewMode === 'cards' ? 'secondary' : 'ghost'} size="sm" aria-pressed={viewMode === 'cards'} onClick={() => setViewMode('cards')}>
              <Grid2X2 className="mr-2 h-4 w-4" />Cards
            </Button>
          </div>
          <Can permission="advertisement.create">
            <Button onClick={openCreate}><Plus className="mr-2 h-4 w-4" />Create advertisement</Button>
          </Can>
        </div>
      </header>

      <section className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="space-y-1 sm:col-span-2">
          <Label htmlFor="advertisement-search">Search</Label>
          <Input id="advertisement-search" placeholder="Search title, description, or pincode..." value={search} onChange={event => { setSearch(event.target.value); setPage(1) }} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="advertisement-status-filter">Status</Label>
          <Select value={status || 'ALL'} onValueChange={value => { setStatus(value === 'ALL' ? '' : value as AdvertisementStatus); setPage(1) }}>
            <SelectTrigger id="advertisement-status-filter"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All statuses</SelectItem>
              {(['DRAFT', 'ACTIVE', 'SCHEDULED', 'EXPIRED', 'INACTIVE'] as AdvertisementStatus[]).map(value => <SelectItem key={value} value={value}>{statusLabel(value)}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="advertisement-target-filter">Target type</Label>
          <Select value={targetType || 'ALL_TYPES'} onValueChange={value => { setTargetType(value === 'ALL_TYPES' ? '' : value as AdvertisementTargetType); setPage(1) }}>
            <SelectTrigger id="advertisement-target-filter"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="ALL_TYPES">All targets</SelectItem><SelectItem value="ALL">All Locations</SelectItem><SelectItem value="PINCODE">Selected Pincodes</SelectItem></SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="advertisement-pincode-filter">Pincode</Label>
          <Input id="advertisement-pincode-filter" inputMode="numeric" maxLength={6} placeholder="Search pincode" value={pincode} onChange={event => { setPincode(event.target.value.replace(/\D/g, '').slice(0, 6)); setPage(1) }} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="advertisement-media-filter">Media type</Label>
          <Select value={mediaType || 'ALL'} onValueChange={value => { setMediaType(value === 'ALL' ? '' : value as AdvertisementMediaType); setPage(1) }}>
            <SelectTrigger id="advertisement-media-filter"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="ALL">All media</SelectItem><SelectItem value="IMAGE">Image</SelectItem><SelectItem value="VIDEO">Video</SelectItem><SelectItem value="TEXT">Text</SelectItem></SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="advertisement-audience-filter">Audience</Label>
          <Select value={audience || 'ALL'} onValueChange={value => { setAudience(value === 'ALL' ? '' : value as AdvertisementAudience); setPage(1) }}>
            <SelectTrigger id="advertisement-audience-filter"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="ALL">All audiences</SelectItem><SelectItem value="CUSTOMER">Customer</SelectItem><SelectItem value="VENDOR">Vendor</SelectItem><SelectItem value="BOTH">Both</SelectItem></SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="advertisement-date-filter">Date</Label>
          <Input id="advertisement-date-filter" type="date" value={date} onChange={event => { setDate(event.target.value); setPage(1) }} />
        </div>
        {hasActiveFilters && <div className="flex items-end"><Button type="button" variant="ghost" onClick={clearFilters}>Clear filters</Button></div>}
      </section>

      {query.isError ? (
        <section className="rounded-xl border border-destructive/30 p-8 text-center">
          <p className="text-sm text-destructive">{errorMessage(query.error, 'Unable to load advertisements.')}</p>
          <Button className="mt-4" variant="outline" onClick={() => void query.refetch()}><RefreshCw className="mr-2 h-4 w-4" />Retry</Button>
        </section>
      ) : (
        <section className="overflow-hidden rounded-xl border bg-card">
          {viewMode === 'list' ? (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Advertisement</TableHead>
                    <TableHead>Media</TableHead>
                    <TableHead>Target</TableHead>
                    <TableHead>Pincodes</TableHead>
                    <TableHead>Duration</TableHead>
                    <TableHead>Start date</TableHead>
                    <TableHead>End date</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Action</TableHead>
                    <TableHead>Created</TableHead>
                    <TableHead>Order</TableHead>
                    <TableHead>Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {query.isLoading ? (
                    <TableRow><TableCell colSpan={12} className="h-40 text-center"><Loader2 className="mx-auto h-6 w-6 animate-spin" /></TableCell></TableRow>
                  ) : items.length ? items.map(item => (
                    <TableRow key={item.id}>
                      <TableCell className="min-w-48">
                        <div className="flex items-center gap-3">
                          <AdvertisementMediaPreview advertisement={item} />
                          <div><p className="font-medium">{item.title}</p>{item.description && <p className="line-clamp-2 max-w-56 text-xs text-muted-foreground">{item.description}</p>}</div>
                        </div>
                      </TableCell>
                      <TableCell>{item.mediaType}</TableCell>
                      <TableCell>{isPincodeTargeted(item) ? 'Pincode' : 'All Locations'}</TableCell>
                      <TableCell className="min-w-32 break-words">{isPincodeTargeted(item) ? getPincodes(item).join(', ') || '—' : 'All'}</TableCell>
                      <TableCell className="whitespace-nowrap">{durationLabel(item)}</TableCell>
                      <TableCell className="whitespace-nowrap">{formatDate(item.startAt, 'Immediately')}</TableCell>
                      <TableCell className="whitespace-nowrap">{formatDate(item.endAt)}</TableCell>
                      <TableCell><Badge variant={statusVariant(item.status)}>{statusLabel(item.status)}</Badge></TableCell>
                      <TableCell>{item.actionButtonEnabled ? item.actionButtonName || 'Enabled' : '—'}</TableCell>
                      <TableCell className="whitespace-nowrap">{formatDate(item.createdAt)}</TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1">
                          <GripVertical className="h-4 w-4 text-muted-foreground" />
                          <Input className="h-8 w-16" aria-label={`Display order for ${item.title}`} type="number" min={0} value={orderDraft[item.id] ?? item.displayOrder} onChange={event => setOrderDraft(current => ({ ...current, [item.id]: Number(event.target.value) }))} />
                        </div>
                      </TableCell>
                      <TableCell>{renderActions(item)}</TableCell>
                    </TableRow>
                  )) : (
                    <TableRow><TableCell colSpan={12} className="h-40 text-center text-muted-foreground">{hasActiveFilters ? 'No advertisements match your selected filters.' : 'No advertisements found.'}</TableCell></TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          ) : query.isLoading ? (
            <div className="grid gap-4 p-4 sm:grid-cols-2 xl:grid-cols-3">
              {[0, 1, 2].map(item => <div key={item} className="h-80 animate-pulse rounded-xl bg-muted" />)}
            </div>
          ) : items.length ? (
            <div className="grid gap-4 p-4 sm:grid-cols-2 xl:grid-cols-3">
              {items.map(item => (
                <article key={item.id} className="flex min-w-0 flex-col overflow-hidden rounded-xl border bg-background">
                  <AdvertisementCard advertisement={item} />
                  <div className="flex-1 space-y-4 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0"><h2 className="break-words font-semibold">{item.title}</h2><p className="mt-1 text-sm text-muted-foreground">{item.description || item.textContent || '—'}</p></div>
                      <Badge variant={statusVariant(item.status)}>{statusLabel(item.status)}</Badge>
                    </div>
                    <AdvertisementMetadata advertisement={item} />
                    {item.actionButtonEnabled && <p className="break-words text-sm"><span className="text-muted-foreground">Action:</span> {item.actionButtonName || 'Enabled'}{item.actionUrl ? ` · ${item.actionUrl}` : ''}</p>}
                    <p className="text-xs text-muted-foreground">Created {formatDate(item.createdAt)}</p>
                    {renderActions(item)}
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="p-12 text-center">
              <p className="text-muted-foreground">{hasActiveFilters ? 'No advertisements match your selected filters.' : 'No advertisements found.'}</p>
              {hasActiveFilters && <Button className="mt-3" variant="outline" onClick={clearFilters}>Clear filters</Button>}
            </div>
          )}

          {query.data && query.data.pagination.totalPages > 1 && (
            <div className="flex flex-col gap-3 border-t p-4 sm:flex-row sm:items-center sm:justify-between">
              <span className="text-sm text-muted-foreground" aria-live="polite">
                {query.data.pagination.total} advertisements · Page {page} of {query.data.pagination.totalPages}
                {query.isFetching && <span className="ml-2">Updating…</span>}
              </span>
              <PaginationControls
                page={page}
                pages={query.data.pagination.totalPages}
                setPage={setPage}
                isFetching={query.isFetching}
                trailingWindow
                ariaLabel="Advertisement pages"
              />
            </div>
          )}
        </section>
      )}

      <Can permission="advertisement.reorder">
        <Button variant="outline" disabled={reorder.isPending || items.length < 1} onClick={() => reorder.mutate(items.map(item => ({ id: item.id, displayOrder: orderDraft[item.id] ?? item.displayOrder })))}>
          <GripVertical className="mr-2 h-4 w-4" />Save display order
        </Button>
      </Can>

      <Dialog open={Boolean(viewing)} onOpenChange={open => !open && setViewing(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          {viewing && (
            <>
              <DialogHeader>
                <DialogTitle>{viewing.title}</DialogTitle>
                <DialogDescription>Advertisement details and delivery settings.</DialogDescription>
              </DialogHeader>
              <AdvertisementCard advertisement={viewing} />
              <div className="space-y-4">
                <p className="whitespace-pre-wrap text-sm text-muted-foreground">{viewing.description || viewing.textContent || 'No description provided.'}</p>
                <AdvertisementMetadata advertisement={viewing} />
                <dl className="grid gap-3 border-t pt-4 text-sm sm:grid-cols-2">
                  <div><dt className="text-muted-foreground">ID</dt><dd className="break-all">{viewing.id}</dd></div>
                  <div><dt className="text-muted-foreground">Media type</dt><dd>{viewing.mediaType}</dd></div>
                  <div><dt className="text-muted-foreground">Target audience</dt><dd>{viewing.targetAudience}</dd></div>
                  <div><dt className="text-muted-foreground">Action button</dt><dd>{viewing.actionButtonEnabled ? viewing.actionButtonName || 'Enabled' : 'Not enabled'}</dd></div>
                  {viewing.actionButtonEnabled && <div><dt className="text-muted-foreground">Action URL</dt><dd className="break-all">{viewing.actionUrl || '—'}</dd></div>}
                  <div><dt className="text-muted-foreground">Created by</dt><dd>{typeof viewing.createdBy === 'string' ? viewing.createdBy : viewing.createdBy?.name || viewing.createdBy?.email || '—'}</dd></div>
                  <div><dt className="text-muted-foreground">Created at</dt><dd>{formatDate(viewing.createdAt)}</dd></div>
                  <div><dt className="text-muted-foreground">Updated at</dt><dd>{formatDate(viewing.updatedAt)}</dd></div>
                </dl>
                <DialogFooter>
                  <Can permission="advertisement.update">
                    <Button type="button" variant="outline" onClick={() => { const item = viewing; setViewing(null); void openEdit(item) }}>Edit</Button>
                  </Can>
                  <Can permission="advertisement.delete">
                    <Button type="button" variant="destructive" onClick={() => { setDeleteTarget(viewing); setViewing(null) }}>Delete</Button>
                  </Can>
                </DialogFooter>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {loadingViewId && <span className="sr-only" role="status">Loading advertisement details</span>}

      <AlertDialog open={Boolean(deleteTarget)} onOpenChange={open => !open && !deleteMutation.isPending && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete advertisement?</AlertDialogTitle>
            <AlertDialogDescription>Are you sure you want to delete {deleteTarget?.title ? `"${deleteTarget.title}"` : 'this advertisement'}?</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteMutation.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={deleteMutation.isPending} onClick={event => { event.preventDefault(); if (deleteTarget) deleteMutation.mutate(deleteTarget.id) }}>
              {deleteMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  )
}
