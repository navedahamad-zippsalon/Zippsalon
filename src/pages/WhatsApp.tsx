import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery } from '@tanstack/react-query'
import { AlertCircle, ArrowLeft, Check, ChevronRight, Plus, RefreshCw, Search, Send } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { whatsappService } from '@/services/whatsapp.service'
import { adminService } from '@/services/admin.service'
import type { WhatsAppPricing } from '@/types/whatsapp'
import { WhatsAppCostPreview, WhatsAppLoading, WhatsAppStatsCards, WhatsAppStatusBadge } from '@/components/whatsapp/WhatsAppPrimitives'
import { useAuthStore } from '@/store/useAuthStore'
import { usePermissionContext } from '@/components/PermissionGuard'

const errorMessage = (error: unknown) => { const code = (error as { response?: { data?: { code?: string; message?: string } } })?.response?.data; const messages: Record<string, string> = { WHATSAPP_NOT_CONFIGURED: 'WhatsApp is not configured yet.', WHATSAPP_INVALID_TOKEN: 'The WhatsApp credentials are invalid.', WHATSAPP_TEMPLATE_NOT_APPROVED: 'This template has not been approved by Meta.', WHATSAPP_CONTACT_NOT_OPTED_IN: 'The contact has not opted in.', WHATSAPP_RATE_LIMITED: 'Too many requests. Please try again shortly.' }; return messages[code?.code || ''] || code?.message || (error instanceof Error ? error.message : 'Unable to load WhatsApp data.') }
const display = (value: unknown) => value == null || value === '' ? '-' : String(value)
const money = (value: unknown, currency: unknown) => typeof value === 'number' && Number.isFinite(value) ? `${display(currency)} ${value.toFixed(2)}` : '-'
const maskedPhone = (value: unknown) => {
  const phone = String(value || '')
  const digits = phone.replace(/\D/g, '')
  return digits.length >= 4 ? `••••${digits.slice(-4)}` : phone ? '••••' : '-'
}
const localDateTimeValue = (date = new Date()) => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
const optionRows = (value: unknown, keys: string[]) => {
  const root = value && typeof value === 'object' ? value as Record<string, unknown> : {}
  const nested = root.data && typeof root.data === 'object' && !Array.isArray(root.data) ? root.data as Record<string, unknown> : root
  const collections = [Array.isArray(value) ? value : undefined, ...keys.map((key) => nested[key]), ...keys.map((key) => root[key])]
  const rows = collections.find(Array.isArray) as unknown[] | undefined
  return (rows || []).flatMap((row) => {
    if (!row || typeof row !== 'object') return []
    const record = row as Record<string, unknown>
    const fullName = [record.firstName, record.lastName].filter((part): part is string => typeof part === 'string' && Boolean(part.trim())).join(' ')
    const id = typeof record.id === 'string' ? record.id : ''
    const name = typeof record.name === 'string' ? record.name : fullName || (typeof record.email === 'string' ? record.email : '')
    return id && name ? [{ id, name, parentId: typeof record.parentId === 'string' ? record.parentId : undefined, vendorId: typeof record.vendorId === 'string' ? record.vendorId : undefined }] : []
  })
}

function DataTable({ title, items, kind, admin, onRefresh, search, onSearch, meta, onPage, limit, onLimit }: { title: string; items: unknown[]; kind: 'templates' | 'contacts' | 'campaigns' | 'messages' | 'connections'; admin: boolean; onRefresh: () => void; search: string; onSearch: (value: string) => void; meta?: { total?: number; page?: number; pages?: number }; onPage: (page: number) => void; limit: number; onLimit: (limit: number) => void }) {
  const filtered = items
  const headers = kind === 'templates' ? ['Template', 'Category', 'Language', 'Status', 'Salon', 'Provider status'] : kind === 'contacts' ? ['Name', 'Phone', 'Salon', 'Branch', 'Opt-in', 'Tags'] : kind === 'campaigns' ? [...(admin ? ['Campaign', 'Vendor'] : ['Campaign']), 'Salon', 'Branch', 'Type', 'Audience', 'Template', 'Recipients', 'Sent', 'Delivered', 'Read', 'Failed', 'Clicks', 'Responses', 'Bookings', 'Delivery rate', 'Response rate', ...(admin ? ['Vendor charge', 'Provider cost', 'Admin margin'] : ['Charge']), 'Billing', 'Status'] : kind === 'messages' ? ['Created', 'Customer', 'Masked mobile', 'Campaign', 'Template', 'Provider message ID', 'Status', 'Sent', 'Delivered', 'Read', 'Failed', 'Failure reason', ...(admin ? ['Vendor charge', 'Provider cost', 'Admin margin'] : ['Charge'])] : ['Vendor', 'Salon', 'Branch', 'Phone Number', 'Business Name', 'Status', 'Quality', 'Last health check']
  return <Card><CardHeader className="flex-row items-center justify-between"><CardTitle>{title}</CardTitle><Button variant="outline" size="sm" onClick={onRefresh}><RefreshCw className="mr-2 h-4 w-4" />Refresh</Button></CardHeader><CardContent><div className="mb-4 flex gap-2"><div className="relative max-w-sm flex-1"><Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" /><Input className="pl-9" placeholder="Search..." value={search} onChange={(event) => onSearch(event.target.value)} /></div><select className="h-10 rounded-md border bg-background px-3 text-sm" value={limit} onChange={(event) => onLimit(Number(event.target.value))}><option value="10">10 / page</option><option value="20">20 / page</option><option value="50">50 / page</option><option value="100">100 / page</option></select></div><div className="hidden overflow-x-auto md:block"><Table><TableHeader><TableRow>{headers.map((header) => <TableHead key={header}>{header}</TableHead>)}</TableRow></TableHeader><TableBody>{filtered.map((item, index) => <WhatsAppRow key={String((item as { id?: string }).id || index)} item={item} kind={kind} admin={admin} />)}</TableBody></Table></div><div className="space-y-3 md:hidden">{filtered.map((item, index) => <WhatsAppCard key={String((item as { id?: string }).id || index)} item={item} kind={kind} admin={admin} />)}</div>{filtered.length === 0 && <div className="py-10 text-center text-muted-foreground">No {kind} found.</div>}<div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground"><span>{meta?.total ?? filtered.length} total</span><div className="flex items-center gap-2"><Button variant="outline" size="sm" disabled={(meta?.page ?? 1) <= 1} onClick={() => onPage((meta?.page ?? 1) - 1)}>Previous</Button><span>Page {meta?.page ?? 1} of {meta?.pages ?? 1}</span><Button variant="outline" size="sm" disabled={(meta?.page ?? 1) >= (meta?.pages ?? 1)} onClick={() => onPage((meta?.page ?? 1) + 1)}>Next</Button></div></div></CardContent></Card>
}
function WhatsAppRow({ item, kind, admin }: { item: unknown; kind: string; admin: boolean }) {
  const record = item as Record<string, unknown>
  const salon = record.salon as { name?: string } | undefined
  const branch = record.branch as { name?: string } | undefined
  const vendor = record.vendor as { name?: string; firstName?: string; lastName?: string } | undefined
  const template = record.template as { name?: string } | undefined
  const customer = (record.contact || record.customer) as { name?: string; phone?: string; phoneNumber?: string } | undefined
  if (kind === 'templates') return <TableRow><TableCell className="font-medium">{display(record.name)}</TableCell><TableCell>{display(record.category)}</TableCell><TableCell>{display(record.language)}</TableCell><TableCell><WhatsAppStatusBadge status={String(record.status || '')} /></TableCell><TableCell>{display(salon?.name)}</TableCell><TableCell>{display(record.providerStatus)}</TableCell></TableRow>
  if (kind === 'contacts') return <TableRow><TableCell className="font-medium">{display(record.name)}</TableCell><TableCell>{display(record.phoneNumber)}</TableCell><TableCell>{display(salon?.name)}</TableCell><TableCell>{display(branch?.name)}</TableCell><TableCell><WhatsAppStatusBadge status={String(record.optInStatus || '')} /></TableCell><TableCell>{Array.isArray(record.tags) ? record.tags.join(', ') : '-'}</TableCell></TableRow>
  if (kind === 'campaigns') {
    const billing = record.billing as { totalCharge?: number; providerCostTotal?: number; adminMarginTotal?: number; billingStatus?: string } | null
    const campaignPath = `${admin ? '/admin' : ''}/whatsapp/campaigns/${record.id}`
    const vendorName = vendor?.name || [vendor?.firstName, vendor?.lastName].filter(Boolean).join(' ') || [record.vendorFirstName, record.vendorLastName].filter(Boolean).join(' ')
    const charge = billing?.totalCharge != null ? `${display(record.currency)} ${billing.totalCharge.toFixed(2)}` : record.estimatedCost != null ? `${display(record.currency)} ${Number(record.estimatedCost).toFixed(2)} (est.)` : '-'
    return <TableRow><TableCell className="font-medium"><Link className="text-primary hover:underline" to={campaignPath}>{display(record.name)}</Link></TableCell>{admin && <TableCell>{display(vendorName)}</TableCell>}<TableCell>{display(salon?.name)}</TableCell><TableCell>{display(branch?.name)}</TableCell><TableCell>{display(record.campaignType)}</TableCell><TableCell>{display(record.audienceType)}</TableCell><TableCell>{display(template?.name)}</TableCell><TableCell>{display(record.totalRecipients)}</TableCell><TableCell>{display(record.sentCount)}</TableCell><TableCell>{display(record.deliveredCount)}</TableCell><TableCell>{display(record.readCount)}</TableCell><TableCell>{display(record.failedCount)}</TableCell><TableCell>{display(record.clickCount ?? record.clicks)}</TableCell><TableCell>{display(record.responseCount ?? record.repliedCount ?? record.responses)}</TableCell><TableCell>{display(record.bookingCount ?? record.bookings)}</TableCell><TableCell>{display(record.deliveryRate)}</TableCell><TableCell>{display(record.responseRate)}</TableCell>{admin ? <><TableCell>{charge}</TableCell><TableCell>{billing?.providerCostTotal == null ? '-' : `${display(record.currency)} ${billing.providerCostTotal.toFixed(2)}`}</TableCell><TableCell>{billing?.adminMarginTotal == null ? '-' : `${display(record.currency)} ${billing.adminMarginTotal.toFixed(2)}`}</TableCell></> : <TableCell>{charge}</TableCell>}<TableCell><WhatsAppStatusBadge status={billing?.billingStatus || 'NOT_BILLED'} /></TableCell><TableCell><WhatsAppStatusBadge status={String(record.status || '')} /></TableCell></TableRow>
  }
  if (kind === 'messages') return <TableRow><TableCell>{display(record.createdAt)}</TableCell><TableCell>{display(customer?.name)}</TableCell><TableCell>{maskedPhone(customer?.phone || customer?.phoneNumber || record.phoneNumber)}</TableCell><TableCell>{display((record.campaign as { name?: string } | undefined)?.name)}</TableCell><TableCell>{display(template?.name)}</TableCell><TableCell>{display(record.providerMessageId)}</TableCell><TableCell><WhatsAppStatusBadge status={String(record.status || '')} /></TableCell><TableCell>{display(record.sentAt)}</TableCell><TableCell>{display(record.deliveredAt)}</TableCell><TableCell>{display(record.readAt)}</TableCell><TableCell>{display(record.failedAt)}</TableCell><TableCell>{display(record.failureReason)}</TableCell>{admin ? <><TableCell>{record.vendorCharge == null ? '-' : `${display(record.currency)} ${Number(record.vendorCharge).toFixed(2)}`}</TableCell><TableCell>{record.providerCost == null && record.unitCost == null ? '-' : `${display(record.currency)} ${Number(record.providerCost ?? record.unitCost).toFixed(2)}`}</TableCell><TableCell>{record.adminMargin == null ? '-' : `${display(record.currency)} ${Number(record.adminMargin).toFixed(2)}`}</TableCell></> : <TableCell>{display(record.currency)} {record.unitCost == null ? '-' : Number(record.unitCost).toFixed(2)}</TableCell>}</TableRow>
  return <TableRow><TableCell>{display(vendor?.name)}</TableCell><TableCell>{display(salon?.name)}</TableCell><TableCell>{display(branch?.name)}</TableCell><TableCell>{display(record.displayPhoneNumber || record.phoneNumber)}</TableCell><TableCell>{display(record.businessName)}</TableCell><TableCell><WhatsAppStatusBadge status={String(record.status || '')} /></TableCell><TableCell>{display(record.qualityRating || record.quality)}</TableCell><TableCell>{display(record.lastHealthCheckAt)}</TableCell></TableRow>
}

function WhatsAppCard({ item, kind, admin }: { item: unknown; kind: 'templates' | 'contacts' | 'campaigns' | 'messages' | 'connections'; admin: boolean }) {
  const record = item as Record<string, unknown>
  const customer = (record.contact || record.customer) as { name?: string; phone?: string; phoneNumber?: string } | undefined
  const salon = record.salon as { name?: string } | undefined
  const title = kind === 'messages' ? customer?.name || 'Message' : kind === 'connections' ? display(record.displayPhoneNumber || record.phoneNumber) : display(record.name)
  const status = kind === 'contacts' ? record.optInStatus : record.status
  const campaign = record.campaign as { name?: string } | undefined
  const charge = record.actualCost ?? record.estimatedCost
  const detailPath = kind === 'campaigns' ? `${admin ? '/admin' : ''}/whatsapp/campaigns/${record.id}` : !admin && kind === 'messages' ? `/whatsapp/messages/${record.id}` : undefined
  const content = <div className="space-y-2 rounded-lg border p-4 text-sm">
    <div className="flex items-start justify-between gap-3"><p className="font-semibold">{title}</p>{status != null && status !== '' ? <WhatsAppStatusBadge status={String(status)} /> : null}</div>
    {kind === 'campaigns' && <><p>{admin && `Vendor: ${display((record.vendor as { name?: string } | undefined)?.name)} · `}Salon: {display(salon?.name)} · Branch: {display((record.branch as { name?: string } | undefined)?.name)}</p><p>Type: {display(record.campaignType)} · Audience: {display(record.audienceType)}</p><p>Recipients: {display(record.totalRecipients)} · Sent: {display(record.sentCount)} · Delivered: {display(record.deliveredCount)} · Read: {display(record.readCount)} · Failed: {display(record.failedCount)}</p><p>Clicks: {display(record.clickCount ?? record.clicks)} · Responses: {display(record.responseCount ?? record.repliedCount ?? record.responses)} · Bookings: {display(record.bookingCount ?? record.bookings)}</p><p>Charge: {charge == null ? '-' : `${display(record.currency)} ${Number(charge).toFixed(2)}`}</p>{admin && <p>Provider cost: {display((record.billing as { providerCostTotal?: number } | undefined)?.providerCostTotal)} · Admin margin: {display((record.billing as { adminMarginTotal?: number } | undefined)?.adminMarginTotal)}</p>}</>}
    {kind === 'messages' && <><p>Mobile: {maskedPhone(customer?.phone || customer?.phoneNumber || record.phoneNumber)}</p><p>Campaign: {display(campaign?.name)}</p><p>Template: {display((record.template as { name?: string } | undefined)?.name)}</p><p>Sent: {display(record.sentAt)} · Delivered: {display(record.deliveredAt)} · Read: {display(record.readAt)}</p><p>Failure: {display(record.failureReason)}</p><p>Vendor charge: {money(admin ? record.vendorCharge : record.unitCost, record.currency)}</p>{admin && <p>Provider cost: {money(record.providerCost ?? record.unitCost, record.currency)} · Admin margin: {money(record.adminMargin, record.currency)}</p>}</>}
    {kind === 'contacts' && <><p>Mobile: {maskedPhone(record.phoneNumber)}</p><p>Salon: {display(salon?.name)}</p></>}
    {kind === 'templates' && <><p>{display(record.category)} · {display(record.language)}</p><p>{display(record.body)}</p></>}
    {kind === 'connections' && <><p>Salon: {display(salon?.name)}</p><p>Quality: {display(record.qualityRating)}</p></>}
  </div>
  return detailPath ? <Link className="block" to={detailPath}>{content}</Link> : content
}

function useWhatsAppList<T>(key: readonly unknown[], request: () => Promise<T[]>, enabled = true) { return useQuery<T[]>({ queryKey: ['whatsapp', ...key], queryFn: request, enabled, retry: 1 }) }
function PageError({ error, retry }: { error: unknown; retry: () => void }) { return <Card><CardContent className="flex flex-col items-center gap-3 py-14 text-center"><AlertCircle className="h-8 w-8 text-destructive" /><p>{errorMessage(error)}</p><Button variant="outline" onClick={retry}>Retry</Button></CardContent></Card> }

function Dashboard({ admin }: { admin: boolean }) {
  const query = useQuery({ queryKey: ['whatsapp', admin ? 'admin-dashboard' : 'dashboard'], queryFn: admin ? whatsappService.getAdminDashboard : whatsappService.getDashboard, retry: 1 })
  const campaignsQuery = useQuery({ queryKey: ['whatsapp', admin ? 'admin-dashboard-campaigns' : 'dashboard-campaigns'], queryFn: () => admin ? whatsappService.getAdminCampaigns({ page: 1, limit: 6 }) : whatsappService.getCampaigns({ page: 1, limit: 6 }), retry: 1 })
  const recentCampaigns = query.data?.recentCampaigns?.length ? query.data.recentCampaigns : campaignsQuery.data || []
  return <Workspace title={admin ? 'WhatsApp overview' : 'WhatsApp'} subtitle={admin ? 'Monitor messaging performance across your network.' : 'Your messaging workspace at a glance.'}>
    {query.isLoading ? <WhatsAppLoading /> : query.isError ? <PageError error={query.error} retry={() => query.refetch()} /> : <>
      <WhatsAppStatsCards stats={query.data} admin={admin} />
      <ReadinessSummary admin={admin} />
      <AnalyticsPanel admin={admin} />
      <Card><CardHeader className="flex-row items-center justify-between"><CardTitle>Recent campaigns</CardTitle><Button asChild size="sm"><Link to={`${admin ? '/admin' : ''}/whatsapp/campaigns/create`}><Plus className="mr-2 h-4 w-4" />Create campaign</Link></Button></CardHeader><CardContent>{campaignsQuery.isLoading && !recentCampaigns.length ? <WhatsAppLoading /> : campaignsQuery.isError && !recentCampaigns.length ? <PageError error={campaignsQuery.error} retry={() => campaignsQuery.refetch()} /> : recentCampaigns.length ? <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{recentCampaigns.map((campaign) => <Card key={campaign.id} className="min-w-0"><CardContent className="space-y-3 p-4"><div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="truncate font-semibold">{campaign.name}</p><p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{campaign.template?.name || campaign.description || 'WhatsApp campaign'}</p></div><WhatsAppStatusBadge status={campaign.status} /></div><p className="text-xs text-muted-foreground">{display(campaign.createdAt)}{admin && campaign.vendor ? ` · ${campaign.vendor.name || [campaign.vendor.firstName, campaign.vendor.lastName].filter(Boolean).join(' ')}` : ''}</p><div className="grid grid-cols-3 gap-2 text-xs"><span>Sent <strong className="block text-sm text-foreground">{campaign.sentCount}</strong></span><span>Delivered <strong className="block text-sm text-foreground">{campaign.deliveredCount}</strong></span><span>Read <strong className="block text-sm text-foreground">{campaign.readCount}</strong></span><span>Failed <strong className="block text-sm text-foreground">{campaign.failedCount}</strong></span><span>Responses <strong className="block text-sm text-foreground">{display(campaign.repliedCount)}</strong></span><span>Charge <strong className="block text-sm text-foreground">{campaign.currency} {Number(campaign.billing?.totalCharge ?? campaign.estimatedCost ?? 0).toFixed(2)}</strong></span></div><Button asChild variant="outline" size="sm" className="w-full"><Link to={`${admin ? '/admin' : ''}/whatsapp/campaigns/${campaign.id}`}>View details</Link></Button></CardContent></Card>)}</div> : <p className="py-8 text-center text-sm text-muted-foreground">No WhatsApp campaigns have been returned for this account.</p>}</CardContent></Card>
    </>}
  </Workspace>
}

function readinessEntries(value: unknown, prefix = ''): Array<[string, string | number | boolean]> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return []
  return Object.entries(value as Record<string, unknown>).flatMap(([key, entry]) => {
    if (/token|secret|payload|(^|_)id$/i.test(key)) return []
    const label = prefix ? `${prefix}.${key}` : key
    if (typeof entry === 'boolean' || typeof entry === 'string' || typeof entry === 'number') return [[label, entry]]
    return readinessEntries(entry, label)
  })
}

function ReadinessSummary({ admin }: { admin: boolean }) {
  const query = useQuery({ queryKey: ['whatsapp', admin ? 'admin-readiness' : 'readiness'], queryFn: admin ? whatsappService.getAdminReadiness : whatsappService.getReadiness, retry: 1 })
  return <Card><CardHeader><CardTitle>WhatsApp readiness</CardTitle></CardHeader><CardContent>{query.isLoading ? <WhatsAppLoading /> : query.isError ? <PageError error={query.error} retry={() => query.refetch()} /> : <>
    {readinessEntries(query.data).length ? <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{readinessEntries(query.data).map(([key, value]) => <div key={key} className="flex items-center justify-between gap-3 rounded-md border p-3 text-sm"><span className="capitalize">{key.replaceAll(/([a-z])([A-Z])/g, '$1 $2').replaceAll(/[._]/g, ' ')}</span>{typeof value === 'boolean' ? <WhatsAppStatusBadge status={value ? 'READY' : 'NOT_READY'} /> : <span className="text-right font-medium">{display(value)}</span>}</div>)}</div> : <p className="text-sm text-muted-foreground">The backend did not return readiness details.</p>}
  </>}</CardContent></Card>
}

function dateInputValue(date: Date) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
}

function analyticsDates(range: string) {
  const today = new Date()
  const start = new Date(today)
  const end = new Date(today)
  if (range === 'yesterday') {
    start.setDate(start.getDate() - 1)
    end.setDate(end.getDate() - 1)
  }
  else if (range === 'week') start.setDate(start.getDate() - 6)
  else if (range === 'last-week') {
    const day = (today.getDay() + 6) % 7
    start.setDate(today.getDate() - day - 7)
    end.setDate(today.getDate() - day - 1)
  } else if (range === 'month') start.setDate(1)
  else if (range === 'last-month') {
    start.setDate(1)
    start.setMonth(start.getMonth() - 1)
    end.setDate(0)
  } else if (range !== 'today') start.setDate(start.getDate() - 29)
  return { dateFrom: dateInputValue(start), dateTo: dateInputValue(end) }
}

function analyticsNumber(data: Record<string, unknown> | undefined, keys: string[]) {
  if (!data) return undefined
  const sources = [data, data.summary, data.metrics, data.totals].filter((value): value is Record<string, unknown> => Boolean(value && typeof value === 'object' && !Array.isArray(value)))
  for (const source of sources) {
    for (const key of keys) {
      if (typeof source[key] === 'number' && Number.isFinite(source[key])) return source[key] as number
    }
  }
  return undefined
}

function AnalyticsPanel({ admin }: { admin: boolean }) {
  const [range, setRange] = useState('month')
  const [granularity, setGranularity] = useState<'day' | 'week' | 'month'>('day')
  const [customFrom, setCustomFrom] = useState(() => analyticsDates('month').dateFrom)
  const [customTo, setCustomTo] = useState(() => analyticsDates('month').dateTo)
  const [vendorId, setVendorId] = useState('')
  const [salonId, setSalonId] = useState('')
  const [branchId, setBranchId] = useState('')
  const [templateId, setTemplateId] = useState('')
  const [campaignId, setCampaignId] = useState('')
  const [campaignType, setCampaignType] = useState('')
  const [status, setStatus] = useState('')
  const dates = range === 'custom' ? { dateFrom: customFrom, dateTo: customTo } : analyticsDates(range)
  const connectionsQuery = useQuery({ queryKey: ['whatsapp', 'analytics-connections', admin], queryFn: () => admin ? whatsappService.getAdminConnections({ page: 1, limit: 100 }) : whatsappService.getConnections({ page: 1, limit: 100 }), retry: 1 })
  const templatesQuery = useQuery({ queryKey: ['whatsapp', 'analytics-templates', admin], queryFn: () => admin ? whatsappService.getAdminTemplates({ limit: 100 }) : whatsappService.getTemplates({ limit: 100 }), retry: 1 })
  const campaignsQuery = useQuery({ queryKey: ['whatsapp', 'analytics-campaign-options', admin], queryFn: () => admin ? whatsappService.getAdminCampaigns({ page: 1, limit: 100 }) : whatsappService.getCampaigns({ page: 1, limit: 100 }), retry: 1 })
  const connections = connectionsQuery.data || []
  const scopedConnections = connections.filter((connection) => (!vendorId || connection.vendorId === vendorId) && (!salonId || connection.salonId === salonId))
  const vendors = Array.from(connections.reduce((options, connection) => {
    if (connection.vendorId && connection.vendor) options.set(connection.vendorId, connection.vendor)
    return options
  }, new Map<string, { id: string; name: string }>()).values())
  const salons = Array.from(connections.filter((connection) => !vendorId || connection.vendorId === vendorId).reduce((options, connection) => {
    if (connection.salon) options.set(connection.salonId, connection.salon)
    return options
  }, new Map<string, { id: string; name: string }>()).values())
  const branches = Array.from(scopedConnections.reduce((options, connection) => {
    if (connection.branchId && connection.branch) options.set(connection.branchId, connection.branch)
    return options
  }, new Map<string, { id: string; name: string }>()).values())
  const templates = templatesQuery.data || []
  const campaigns = campaignsQuery.data || []
  const query = useQuery({
    queryKey: ['whatsapp', admin ? 'admin-analytics' : 'analytics', range, dates, granularity, vendorId, salonId, branchId, templateId, campaignId, campaignType, status],
    queryFn: () => (admin ? whatsappService.getAdminAnalytics : whatsappService.getAnalytics)({ ...dates, granularity, vendorId: admin ? vendorId || undefined : undefined, salonId: salonId || undefined, branchId: branchId || undefined, templateId: templateId || undefined, campaignId: campaignId || undefined, campaignType: campaignType ? campaignType as 'SEND_NOW' | 'SCHEDULED' : undefined, status: status || undefined }),
    enabled: range !== 'custom' || Boolean(customFrom && customTo && customFrom <= customTo),
    retry: 1,
  })
  const metrics: Array<[string, string[]]> = [
    ['Campaigns', ['campaigns', 'totalCampaigns', 'campaignCount']],
    ['Messages', ['messages', 'totalMessages', 'messageCount']],
    ['Sent', ['sent', 'messagesSent', 'sentCount']],
    ['Delivered', ['delivered', 'deliveredCount']],
    ['Read', ['read', 'readCount']],
    ['Failed', ['failed', 'failedCount']],
    ['Responses', ['responses', 'responseCount']],
    ['Delivery rate', ['deliveryRate', 'deliveryRatePercent']],
    ['Response rate', ['responseRate', 'responseRatePercent']],
    ['Booking conversion', ['bookingConversion', 'bookingConversionRate']],
    ['Billable messages', ['billableMessages', 'billableMessageCount']],
    ['WhatsApp charges', ['actualCharge', 'actualCharges', 'actualCost', 'totalCharges']],
  ]
  if (admin) metrics.push(['Provider cost', ['providerCost']], ['Admin margin', ['adminMargin']])
  const data = query.data
  const series = data ? [data.timeSeries, data.series, data.timeline, data.trend].find(Array.isArray) as Array<Record<string, unknown>> | undefined : undefined
  const chartMetrics: Array<[string, string[]]> = [['Messages', ['messages', 'sent', 'messagesSent', 'count']], ['Delivered', ['delivered', 'deliveredCount']], ['Clicks', ['clicks', 'clickCount']], ['Responses', ['responses', 'responseCount']], ['Bookings', ['bookings', 'bookingCount']], ['Charges', ['actualCost', 'charges', 'cost']]]
  return <Card><CardHeader><div className="flex flex-wrap items-center justify-between gap-3"><CardTitle>WhatsApp analytics</CardTitle><div className="flex flex-wrap gap-2">
    <select aria-label="Analytics date range" className="h-10 rounded-md border bg-background px-3 text-sm" value={range} onChange={(event) => setRange(event.target.value)}><option value="today">Today</option><option value="yesterday">Yesterday</option><option value="week">This week</option><option value="last-week">Last week</option><option value="month">This month</option><option value="last-month">Last month</option><option value="custom">Custom range</option></select>
    <select aria-label="Chart granularity" className="h-10 rounded-md border bg-background px-3 text-sm" value={granularity} onChange={(event) => setGranularity(event.target.value as 'day' | 'week' | 'month')}><option value="day">Daily</option><option value="week">Weekly</option><option value="month">Monthly</option></select>
  </div></div></CardHeader><CardContent className="space-y-5">
    {range === 'custom' && <div className="grid gap-3 sm:grid-cols-2"><label className="space-y-2 text-sm font-medium">From<Input type="date" value={customFrom} max={customTo} onChange={(event) => setCustomFrom(event.target.value)} /></label><label className="space-y-2 text-sm font-medium">To<Input type="date" value={customTo} min={customFrom} onChange={(event) => setCustomTo(event.target.value)} /></label></div>}
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {admin && <label className="space-y-1 text-xs font-medium text-muted-foreground">Vendor<select className="h-10 w-full rounded-md border bg-background px-3 text-sm text-foreground" value={vendorId} onChange={(event) => { setVendorId(event.target.value); setSalonId(''); setBranchId('') }}><option value="">All vendors</option>{vendors.map((vendor) => <option key={vendor.id} value={vendor.id}>{vendor.name}</option>)}</select></label>}
      <label className="space-y-1 text-xs font-medium text-muted-foreground">Salon<select className="h-10 w-full rounded-md border bg-background px-3 text-sm text-foreground" value={salonId} onChange={(event) => { setSalonId(event.target.value); setBranchId('') }}><option value="">All salons</option>{salons.map((salon) => <option key={salon.id} value={salon.id}>{salon.name}</option>)}</select></label>
      <label className="space-y-1 text-xs font-medium text-muted-foreground">Branch<select className="h-10 w-full rounded-md border bg-background px-3 text-sm text-foreground" value={branchId} onChange={(event) => setBranchId(event.target.value)}><option value="">All branches</option>{branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></label>
      <label className="space-y-1 text-xs font-medium text-muted-foreground">Template<select className="h-10 w-full rounded-md border bg-background px-3 text-sm text-foreground" value={templateId} onChange={(event) => setTemplateId(event.target.value)}><option value="">All templates</option>{templates.map((template) => <option key={template.id} value={template.id}>{template.name}</option>)}</select></label>
      <label className="space-y-1 text-xs font-medium text-muted-foreground">Campaign<select className="h-10 w-full rounded-md border bg-background px-3 text-sm text-foreground" value={campaignId} onChange={(event) => setCampaignId(event.target.value)}><option value="">All campaigns</option>{campaigns.map((campaign) => <option key={campaign.id} value={campaign.id}>{campaign.name}</option>)}</select></label>
      <label className="space-y-1 text-xs font-medium text-muted-foreground">Campaign type<select className="h-10 w-full rounded-md border bg-background px-3 text-sm text-foreground" value={campaignType} onChange={(event) => setCampaignType(event.target.value)}><option value="">All types</option><option value="SEND_NOW">Send now</option><option value="SCHEDULED">Scheduled</option></select></label>
      <label className="space-y-1 text-xs font-medium text-muted-foreground">Status<select className="h-10 w-full rounded-md border bg-background px-3 text-sm text-foreground" value={status} onChange={(event) => setStatus(event.target.value)}><option value="">All statuses</option>{['DRAFT', 'SCHEDULED', 'QUEUED', 'PROCESSING', 'PAUSED', 'COMPLETED', 'PARTIALLY_COMPLETED', 'FAILED', 'CANCELLED'].map((value) => <option key={value} value={value}>{value.replaceAll('_', ' ')}</option>)}</select></label>
    </div>
    {query.isLoading ? <WhatsAppLoading /> : query.isError ? <PageError error={query.error} retry={() => query.refetch()} /> : <>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{metrics.map(([label, keys]) => {
        const value = analyticsNumber(data, keys)
        const isRate = label.toLowerCase().includes('rate') || label.toLowerCase().includes('conversion')
        const isCharge = /charges|cost|margin/i.test(label)
        return <div key={label} className="rounded-md border p-3"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 font-semibold">{value == null ? '—' : isRate ? `${value.toFixed(2)}%` : isCharge ? value.toFixed(2) : value.toLocaleString()}</p></div>
      })}</div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{chartMetrics.map(([label, keys]) => {
        const values = (series || []).map((row) => ({ label: String(row.date || row.period || row.label || ''), value: keys.map((key) => row[key]).find((value): value is number => typeof value === 'number' && Number.isFinite(value)) })).filter((entry): entry is { label: string; value: number } => entry.value != null)
        const maximum = Math.max(0, ...values.map((entry) => entry.value))
        return <div key={label} className="rounded-md border p-3"><p className="mb-3 text-sm font-medium">{label}</p>{values.length ? <div className="flex h-28 items-end gap-1" aria-label={`${label} analytics chart`}>{values.slice(-20).map((entry, index) => <div key={`${entry.label}-${index}`} className="min-w-1 flex-1 rounded-t bg-primary/70" style={{ height: `${maximum > 0 ? Math.max(4, (entry.value / maximum) * 100) : 4}%` }} title={`${entry.label}: ${entry.value}`} />)}</div> : <p className="py-8 text-center text-xs text-muted-foreground">No time-series data returned for this period.</p>}</div>
      })}</div>
    </>}</CardContent></Card>
}
function Workspace({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) { return <div className="mx-auto max-w-7xl space-y-6 p-6 md:p-8"><div><h1 className="text-3xl font-bold tracking-tight">{title}</h1>{subtitle && <p className="mt-1 text-muted-foreground">{subtitle}</p>}</div>{children}</div> }
function CapabilityUnavailable({ title, message }: { title: string; message: string }) { return <Workspace title={title}><Card><CardHeader><CardTitle>Backend capability unavailable</CardTitle></CardHeader><CardContent><p className="text-sm text-muted-foreground">{message}</p></CardContent></Card></Workspace> }
function ListPage({ kind, admin }: { kind: 'templates' | 'contacts' | 'campaigns' | 'messages' | 'connections'; admin: boolean }) {
  const { hasPermission } = usePermissionContext()
  const canCreateCampaign = admin || hasPermission('whatsapp.create')
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [pageNumber, setPageNumber] = useState(1)
  const [limit, setLimit] = useState(20)
  const [statusFilter, setStatusFilter] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [languageFilter, setLanguageFilter] = useState('')
  const [campaignTypeFilter, setCampaignTypeFilter] = useState('')
  const [vendorIdFilter, setVendorIdFilter] = useState('')
  const [salonIdFilter, setSalonIdFilter] = useState('')
  const [branchIdFilter, setBranchIdFilter] = useState('')
  const [campaignTemplateFilter, setCampaignTemplateFilter] = useState('')
  const [templateIdFilter, setTemplateIdFilter] = useState('')
  const [campaignIdFilter, setCampaignIdFilter] = useState('')
  const [directionFilter, setDirectionFilter] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 350)
    return () => window.clearTimeout(timer)
  }, [search])
  const filterParams = {
    status: kind !== 'contacts' ? statusFilter || undefined : undefined,
    category: kind === 'templates' ? categoryFilter || undefined : undefined,
    language: kind === 'templates' ? languageFilter || undefined : undefined,
    optInStatus: kind === 'contacts' ? statusFilter as 'OPTED_IN' | 'OPTED_OUT' | 'UNKNOWN' || undefined : undefined,
    campaignType: kind === 'campaigns' ? campaignTypeFilter as 'SEND_NOW' | 'SCHEDULED' || undefined : undefined,
    vendorId: ['campaigns', 'messages'].includes(kind) && admin ? vendorIdFilter || undefined : undefined,
    salonId: ['campaigns', 'messages'].includes(kind) ? salonIdFilter || undefined : undefined,
    branchId: ['campaigns', 'messages'].includes(kind) ? branchIdFilter || undefined : undefined,
    templateId: kind === 'campaigns' ? campaignTemplateFilter || undefined : kind === 'messages' ? templateIdFilter || undefined : undefined,
    campaignId: kind === 'messages' ? campaignIdFilter || undefined : undefined,
    direction: kind === 'messages' ? directionFilter as 'INBOUND' | 'OUTBOUND' || undefined : undefined,
    dateFrom: ['campaigns', 'messages'].includes(kind) ? dateFrom || undefined : undefined,
    dateTo: ['campaigns', 'messages'].includes(kind) ? dateTo || undefined : undefined,
  }
  const params = { search: debouncedSearch || undefined, page: pageNumber, limit, ...filterParams }
  const vendorOptions = useQuery({ queryKey: ['whatsapp', 'filter-vendors', admin], queryFn: () => admin ? whatsappService.getAdminConnections({ page: 1, limit: 100 }) : whatsappService.getConnections({ page: 1, limit: 100 }), enabled: kind === 'campaigns' || kind === 'messages' })
  const templateOptions = useQuery({ queryKey: ['whatsapp', 'filter-templates', admin], queryFn: () => admin ? whatsappService.getAdminTemplates({ limit: 100 }) : whatsappService.getTemplates({ limit: 100 }), enabled: kind === 'messages' || kind === 'campaigns' })
  const campaignOptions = useQuery({ queryKey: ['whatsapp', 'filter-campaigns', admin], queryFn: () => admin ? whatsappService.getAdminCampaigns({ page: 1, limit: 100 }) : whatsappService.getCampaigns({ page: 1, limit: 100 }), enabled: kind === 'messages' })
  const requests: Record<typeof kind, () => Promise<unknown[]>> = {
    templates: () => (admin ? whatsappService.getAdminTemplates(params) : whatsappService.getTemplates(params)),
    contacts: () => whatsappService.getContacts(params),
    campaigns: () => (admin ? whatsappService.getAdminCampaigns(params) : whatsappService.getCampaigns(params)),
    messages: () => (admin ? whatsappService.getAdminMessages(params) : whatsappService.getMessages(params)),
    connections: () => (admin ? whatsappService.getAdminConnections(params) : whatsappService.getConnections(params)),
  }
  const query = useWhatsAppList([admin ? 'admin' : 'vendor', kind, params], requests[kind], search.trim() === debouncedSearch)
  const sync = useMutation({
    mutationFn: () => whatsappService.syncAdminTemplates(),
    onSuccess: () => { toast.success('Templates synchronized from WhatsApp.'); query.refetch() },
    onError: (error) => toast.error(errorMessage(error)),
  })
  const titles = { templates: 'Templates', contacts: 'Contacts', campaigns: 'Campaigns', messages: 'Messages', connections: 'Connections' }
  const meta = (query.data as (unknown[] & { meta?: { total?: number; page?: number; pages?: number } }) | undefined)?.meta
  const statuses: Record<typeof kind, string[]> = {
    templates: ['DRAFT', 'PENDING', 'APPROVED', 'REJECTED', 'PAUSED', 'DISABLED'],
    contacts: ['OPTED_IN', 'OPTED_OUT', 'UNKNOWN'],
    campaigns: ['DRAFT', 'SCHEDULED', 'QUEUED', 'PROCESSING', 'PAUSED', 'COMPLETED', 'PARTIALLY_COMPLETED', 'FAILED', 'CANCELLED'],
    messages: ['QUEUED', 'SENT', 'DELIVERED', 'READ', 'FAILED', 'CANCELLED'],
    connections: ['PENDING', 'CONNECTED', 'DISCONNECTED', 'INVALID', 'ERROR', 'INACTIVE'],
  }
  const distinctById = <T extends { id: string }>(items: T[], key: (item: T) => string | undefined) => {
    const seen = new Set<string>()
    return items.filter((item) => { const value = key(item); if (!value || seen.has(value)) return false; seen.add(value); return true })
  }
  const vendorConnections = vendorOptions.data || []
  const vendors = distinctById(vendorConnections.filter((item) => item.vendor) as Array<typeof vendorConnections[number] & { vendor: { id: string; name: string } }>, (item) => item.vendor.id)
  const templates = kind === 'templates' ? (query.data || []) as typeof templateOptions.data : templateOptions.data
  const templatesQueryData = templateOptions.data || []
  const campaigns = campaignOptions.data || []
  const campaignSalons = distinctById(vendorConnections.filter((item) => item.salon) as Array<typeof vendorConnections[number] & { salon: { id: string; name: string } }>, (item) => !vendorIdFilter || item.vendorId === vendorIdFilter ? item.salon.id : undefined)
  const campaignBranches = distinctById(vendorConnections.filter((item) => item.branch) as Array<typeof vendorConnections[number] & { branch: { id: string; name: string } }>, (item) => (!vendorIdFilter || item.vendorId === vendorIdFilter) && (!salonIdFilter || item.salonId === salonIdFilter) ? item.branch.id : undefined)
  const clearFilters = () => {
    setStatusFilter(''); setCategoryFilter(''); setLanguageFilter(''); setCampaignTypeFilter(''); setVendorIdFilter('')
    setSalonIdFilter(''); setBranchIdFilter(''); setCampaignTemplateFilter('')
    setTemplateIdFilter(''); setCampaignIdFilter(''); setDirectionFilter(''); setDateFrom(''); setDateTo(''); setPageNumber(1)
  }
  return <Workspace title={titles[kind]} subtitle="Search, filter, and manage your WhatsApp data.">
    {kind === 'campaigns' && canCreateCampaign && <div className="flex justify-end"><Button asChild><Link to={`${admin ? '/admin' : ''}/whatsapp/campaigns/create`}><Plus className="mr-2 h-4 w-4" />Create campaign</Link></Button></div>}
    {admin && kind === 'templates' && <div className="flex justify-end"><Button disabled={sync.isPending} onClick={() => sync.mutate()}><RefreshCw className="mr-2 h-4 w-4" />{sync.isPending ? 'Syncing...' : 'Sync provider templates'}</Button></div>}
    <Card><CardContent className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
      <label className="space-y-1 text-xs font-medium text-muted-foreground">Status<select className="h-10 w-full rounded-md border bg-background px-3 text-sm text-foreground" value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setPageNumber(1) }}><option value="">All statuses</option>{statuses[kind].map((status) => <option key={status} value={status}>{status.replaceAll('_', ' ')}</option>)}</select></label>
      {kind === 'templates' && <><label className="space-y-1 text-xs font-medium text-muted-foreground">Category<select className="h-10 w-full rounded-md border bg-background px-3 text-sm text-foreground" value={categoryFilter} onChange={(event) => { setCategoryFilter(event.target.value); setPageNumber(1) }}><option value="">All categories</option>{distinctById(templates as Array<{ id: string; category?: string; name?: string }>, (item) => item.category).map((item) => <option key={item.id} value={item.category}>{item.category}</option>)}</select></label><label className="space-y-1 text-xs font-medium text-muted-foreground">Language<select className="h-10 w-full rounded-md border bg-background px-3 text-sm text-foreground" value={languageFilter} onChange={(event) => { setLanguageFilter(event.target.value); setPageNumber(1) }}><option value="">All languages</option>{distinctById(templates as Array<{ id: string; language?: string }>, (item) => item.language).map((item) => <option key={item.id} value={item.language}>{item.language}</option>)}</select></label></>}
      {kind === 'campaigns' && <>
        <label className="space-y-1 text-xs font-medium text-muted-foreground">Campaign type<select className="h-10 w-full rounded-md border bg-background px-3 text-sm text-foreground" value={campaignTypeFilter} onChange={(event) => { setCampaignTypeFilter(event.target.value); setPageNumber(1) }}><option value="">All types</option><option value="SEND_NOW">Send now</option><option value="SCHEDULED">Scheduled</option></select></label>
        {admin && <label className="space-y-1 text-xs font-medium text-muted-foreground">Vendor<select className="h-10 w-full rounded-md border bg-background px-3 text-sm text-foreground" value={vendorIdFilter} onChange={(event) => { setVendorIdFilter(event.target.value); setSalonIdFilter(''); setBranchIdFilter(''); setPageNumber(1) }}><option value="">All vendors</option>{vendors.map((item) => <option key={item.vendor.id} value={item.vendor.id}>{item.vendor.name}</option>)}</select></label>}
        <label className="space-y-1 text-xs font-medium text-muted-foreground">Salon<select className="h-10 w-full rounded-md border bg-background px-3 text-sm text-foreground" value={salonIdFilter} onChange={(event) => { setSalonIdFilter(event.target.value); setBranchIdFilter(''); setPageNumber(1) }}><option value="">All salons</option>{campaignSalons.map((item) => <option key={item.salon.id} value={item.salon.id}>{item.salon.name}</option>)}</select></label>
        <label className="space-y-1 text-xs font-medium text-muted-foreground">Branch<select className="h-10 w-full rounded-md border bg-background px-3 text-sm text-foreground" value={branchIdFilter} onChange={(event) => { setBranchIdFilter(event.target.value); setPageNumber(1) }}><option value="">All branches</option>{campaignBranches.map((item) => <option key={item.branch.id} value={item.branch.id}>{item.branch.name}</option>)}</select></label>
        <label className="space-y-1 text-xs font-medium text-muted-foreground">Template<select className="h-10 w-full rounded-md border bg-background px-3 text-sm text-foreground" value={campaignTemplateFilter} onChange={(event) => { setCampaignTemplateFilter(event.target.value); setPageNumber(1) }}><option value="">All templates</option>{templatesQueryData.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      </>}
      {kind === 'messages' && <>
        {admin && <label className="space-y-1 text-xs font-medium text-muted-foreground">Vendor<select className="h-10 w-full rounded-md border bg-background px-3 text-sm text-foreground" value={vendorIdFilter} onChange={(event) => { setVendorIdFilter(event.target.value); setSalonIdFilter(''); setBranchIdFilter(''); setPageNumber(1) }}><option value="">All vendors</option>{vendors.map((item) => <option key={item.vendor.id} value={item.vendor.id}>{item.vendor.name}</option>)}</select></label>}
        <label className="space-y-1 text-xs font-medium text-muted-foreground">Salon<select className="h-10 w-full rounded-md border bg-background px-3 text-sm text-foreground" value={salonIdFilter} onChange={(event) => { setSalonIdFilter(event.target.value); setBranchIdFilter(''); setPageNumber(1) }}><option value="">All salons</option>{campaignSalons.map((item) => <option key={item.salon.id} value={item.salon.id}>{item.salon.name}</option>)}</select></label>
        <label className="space-y-1 text-xs font-medium text-muted-foreground">Branch<select className="h-10 w-full rounded-md border bg-background px-3 text-sm text-foreground" value={branchIdFilter} onChange={(event) => { setBranchIdFilter(event.target.value); setPageNumber(1) }}><option value="">All branches</option>{campaignBranches.map((item) => <option key={item.branch.id} value={item.branch.id}>{item.branch.name}</option>)}</select></label>
        <label className="space-y-1 text-xs font-medium text-muted-foreground">Direction<select className="h-10 w-full rounded-md border bg-background px-3 text-sm text-foreground" value={directionFilter} onChange={(event) => { setDirectionFilter(event.target.value); setPageNumber(1) }}><option value="">All directions</option><option value="INBOUND">Inbound</option><option value="OUTBOUND">Outbound</option></select></label><label className="space-y-1 text-xs font-medium text-muted-foreground">Template<select className="h-10 w-full rounded-md border bg-background px-3 text-sm text-foreground" value={templateIdFilter} onChange={(event) => { setTemplateIdFilter(event.target.value); setPageNumber(1) }}><option value="">All templates</option>{templates?.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label className="space-y-1 text-xs font-medium text-muted-foreground">Campaign<select className="h-10 w-full rounded-md border bg-background px-3 text-sm text-foreground" value={campaignIdFilter} onChange={(event) => { setCampaignIdFilter(event.target.value); setPageNumber(1) }}><option value="">All campaigns</option>{campaigns.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      </>}
      {['campaigns', 'messages'].includes(kind) && <><label className="space-y-1 text-xs font-medium text-muted-foreground">From<Input type="date" value={dateFrom} max={dateTo || undefined} onChange={(event) => { setDateFrom(event.target.value); setPageNumber(1) }} /></label><label className="space-y-1 text-xs font-medium text-muted-foreground">To<Input type="date" value={dateTo} min={dateFrom || undefined} onChange={(event) => { setDateTo(event.target.value); setPageNumber(1) }} /></label></>}
      <div className="flex items-end"><Button type="button" variant="outline" onClick={clearFilters}>Clear filters</Button></div>
    </CardContent></Card>
    {query.isLoading || search.trim() !== debouncedSearch ? <WhatsAppLoading /> : query.isError ? <PageError error={query.error} retry={() => query.refetch()} /> : <DataTable title={titles[kind]} items={query.data || []} kind={kind} admin={admin} search={search} onSearch={(value) => { setSearch(value); setPageNumber(1) }} meta={meta} onPage={setPageNumber} limit={limit} onLimit={(value) => { setLimit(value); setPageNumber(1) }} onRefresh={() => query.refetch()} />}
  </Workspace>
}

function Configuration() {
  const query = useQuery({ queryKey: ['whatsapp', 'config'], queryFn: whatsappService.getAdminConfig })
  const [form, setForm] = useState<Record<string, string>>({})
  const [testState, setTestState] = useState<'idle' | 'testing' | 'connected' | 'failed'>('idle')
  const configured = Boolean(query.data?.id)
  const testConnection = async () => {
    setTestState('testing')
    try {
      const result = await whatsappService.testConfiguration()
      setTestState(result.valid ? 'connected' : 'failed')
      if (result.valid) toast.success('WhatsApp connection verified.')
      else toast.error('WhatsApp connection test failed. Check the saved configuration and provider response.')
    } catch (error) {
      setTestState('failed')
      toast.error(errorMessage(error))
    }
  }
  const mutation = useMutation({
    mutationFn: () => {
      const required = ['metaAppId', 'businessAccountId', 'accessToken', 'webhookVerifyToken', 'webhookSecret']
      const missing = required.filter((key) => !form[key]?.trim())
      if (configured) throw new Error('The backend does not expose an update-by-ID endpoint for the global WhatsApp configuration.')
      if (missing.length) throw new Error(`Enter all required fields before saving: ${missing.join(', ')}.`)
      return whatsappService.createConfiguration(form)
    },
    onSuccess: () => { setForm({}); toast.success('Configuration saved.'); query.refetch() },
    onError: (error) => toast.error(errorMessage(error)),
  })
  if (query.isLoading) return <Workspace title="Meta configuration"><WhatsAppLoading /></Workspace>
  if (query.isError) return <Workspace title="Meta configuration"><PageError error={query.error} retry={() => query.refetch()} /></Workspace>
  const config = query.data || {}
  const fields: Array<[string, string, boolean]> = [['metaAppId', 'Meta App ID', false], ['businessAccountId', 'Business Account ID', false], ['apiVersion', 'API Version', false], ['metaAppSecret', 'Meta App Secret', true], ['accessToken', 'Access Token', true], ['webhookVerifyToken', 'Webhook Verify Token', true], ['webhookSecret', 'Webhook Secret', true]]
  return <Workspace title="Meta configuration" subtitle="Secrets are write-only and are never displayed from the backend.">
    <Card><CardHeader><CardTitle>WhatsApp Business API</CardTitle></CardHeader><CardContent className="grid gap-5 md:grid-cols-2">
      {configured && <p className="md:col-span-2 rounded-md border border-amber-500/40 bg-amber-500/5 p-3 text-sm">An existing global configuration was returned. The backend does not currently expose an update-by-ID route, so saving here is disabled to avoid creating a duplicate configuration.</p>}
      {fields.map(([key, label, secret]) => <label key={key} className="space-y-2 text-sm font-medium">{label}<Input disabled={configured} type={secret ? 'password' : 'text'} value={form[key] || ''} onChange={(event) => setForm({ ...form, [key]: event.target.value })} placeholder={secret ? 'Enter to set; stored value is hidden' : String(config[key] || '')} autoComplete="off" /></label>)}
      <label className="space-y-2 text-sm font-medium">Environment<select disabled={configured} className="h-10 w-full rounded-md border bg-background px-3" value={form.environment || String(config.environment || 'PRODUCTION')} onChange={(event) => setForm({ ...form, environment: event.target.value })}><option value="SANDBOX">Sandbox</option><option value="PRODUCTION">Production</option></select></label>
      <div className="md:col-span-2 flex flex-wrap gap-2">
        <Button disabled={configured || mutation.isPending || !Object.keys(form).length} onClick={() => mutation.mutate()}>{mutation.isPending ? 'Saving...' : 'Save Configuration'}</Button>
        <Button variant="outline" disabled={mutation.isPending || testState === 'testing'} onClick={() => void testConnection()}>{testState === 'testing' ? 'Testing...' : 'Test WhatsApp connection'}</Button>
        <Button variant="outline" disabled={mutation.isPending} onClick={() => whatsappService.validateConfiguration().then(() => toast.success('Credentials validated.')).catch((error) => toast.error(errorMessage(error)))}>Validate Credentials</Button>
        {testState !== 'idle' && testState !== 'testing' && <div className="flex items-center"><WhatsAppStatusBadge status={testState === 'connected' ? 'CONNECTED' : 'FAILED'} /></div>}
      </div>
    </CardContent></Card>
  </Workspace>
}

function Pricing() {
  const query = useQuery({ queryKey: ['whatsapp', 'pricing'], queryFn: whatsappService.getAdminPricing })
  const [category, setCategory] = useState('MARKETING')
  const [providerCost, setProviderCost] = useState('')
  const [vendorPrice, setVendorPrice] = useState('')
  const [campaignCharge, setCampaignCharge] = useState('')
  const [currency, setCurrency] = useState('')
  const [notes, setNotes] = useState('')
  const [effectiveFrom, setEffectiveFrom] = useState(() => localDateTimeValue())
  const numericProviderCost = Number(providerCost)
  const numericVendorPrice = Number(vendorPrice)
  const pricingWarning = providerCost !== '' && vendorPrice !== '' && Number.isFinite(numericProviderCost) && Number.isFinite(numericVendorPrice) && numericVendorPrice < numericProviderCost
  const togglePricing = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) => active ? whatsappService.activatePricing(id) : whatsappService.deactivatePricing(id),
    onSuccess: () => { toast.success('WhatsApp pricing status updated.'); query.refetch() },
    onError: (error) => toast.error(errorMessage(error)),
  })
  const mutation = useMutation({
    mutationFn: () => whatsappService.createPricing({
      provider: 'meta',
      messageCategory: category,
      providerCostPerMessage: numericProviderCost,
      vendorPricePerMessage: numericVendorPrice,
      campaignCharge: Number(campaignCharge),
      currency,
      effectiveFrom: new Date(effectiveFrom).toISOString(),
      active: true,
      notes: notes.trim() || undefined,
    }),
    onSuccess: () => { toast.success('WhatsApp pricing saved. Existing campaign rates remain unchanged.'); query.refetch() },
    onError: (error) => toast.error(errorMessage(error)),
  })
  return <Workspace title="WhatsApp pricing" subtitle="New pricing applies to new campaigns only; historical campaign pricing snapshots are preserved.">
    {query.isLoading ? <WhatsAppLoading /> : query.isError ? <PageError error={query.error} retry={() => query.refetch()} /> : <>
      <Card><CardHeader><CardTitle>Configure pricing</CardTitle></CardHeader><CardContent className="grid gap-4 md:grid-cols-2 lg:grid-cols-6">
        <label className="space-y-2 text-sm font-medium">Message category<select className="h-10 w-full rounded-md border bg-background px-3" value={category} onChange={(event) => setCategory(event.target.value)}>{['MARKETING', 'UTILITY', 'AUTHENTICATION', 'SERVICE'].map((value) => <option key={value}>{value}</option>)}</select></label>
        <label className="space-y-2 text-sm font-medium">Provider / Meta cost per message<Input type="number" min="0" step="0.01" value={providerCost} onChange={(event) => setProviderCost(event.target.value)} placeholder="Provider cost" /></label>
        <label className="space-y-2 text-sm font-medium">Vendor selling price per message<Input type="number" min="0" step="0.01" value={vendorPrice} onChange={(event) => setVendorPrice(event.target.value)} placeholder="Vendor price" /></label>
        <label className="space-y-2 text-sm font-medium">Fixed campaign charge<Input type="number" min="0" step="0.01" value={campaignCharge} onChange={(event) => setCampaignCharge(event.target.value)} placeholder="Enter charge" /></label>
        <label className="space-y-2 text-sm font-medium">Currency<Input maxLength={3} value={currency} onChange={(event) => setCurrency(event.target.value.toUpperCase())} placeholder="Currency code" /></label>
        <label className="space-y-2 text-sm font-medium">Effective from<Input type="datetime-local" value={effectiveFrom} onChange={(event) => setEffectiveFrom(event.target.value)} /></label>
        <label className="space-y-2 text-sm font-medium lg:col-span-2">Notes<Input value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Optional pricing notes" /></label>
        <div className="rounded-md border p-3 text-sm"><span className="text-muted-foreground">Calculated margin per message</span><strong className="mt-1 block">{currency || '-'} {providerCost !== '' && vendorPrice !== '' && Number.isFinite(numericVendorPrice - numericProviderCost) ? (numericVendorPrice - numericProviderCost).toFixed(2) : '—'}</strong></div>
        {pricingWarning && <p role="alert" className="rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-200 lg:col-span-6">Vendor price is below provider cost. This may result in a negative margin. The entered price will not be changed automatically.</p>}
        <div className="flex items-end"><Button disabled={mutation.isPending || !providerCost.trim() || !vendorPrice.trim() || !campaignCharge.trim() || !/^[A-Z]{3}$/.test(currency) || !Number.isFinite(numericProviderCost) || !Number.isFinite(numericVendorPrice) || !Number.isFinite(Number(campaignCharge)) || numericProviderCost < 0 || numericVendorPrice < 0 || Number(campaignCharge) < 0} onClick={() => mutation.mutate()}><Plus className="mr-2 h-4 w-4" />{mutation.isPending ? 'Saving...' : 'Add effective pricing'}</Button></div>
      </CardContent></Card>
      <Card><CardHeader className="flex-row items-center justify-between"><CardTitle>Pricing history</CardTitle><Button variant="outline" size="sm" onClick={() => query.refetch()}><RefreshCw className="mr-2 h-4 w-4" />Refresh</Button></CardHeader><CardContent><div className="overflow-x-auto"><Table><TableHeader><TableRow>{['Category', 'Provider cost', 'Vendor price', 'Margin', 'Campaign charge', 'Currency', 'Effective from', 'Effective to', 'Status', 'Action'].map((header) => <TableHead key={header}>{header}</TableHead>)}</TableRow></TableHeader><TableBody>{(query.data || []).map((price: WhatsAppPricing) => <TableRow key={price.id}><TableCell>{price.category}</TableCell><TableCell>{price.providerCostPerMessage ?? '-'}</TableCell><TableCell>{price.vendorPricePerMessage ?? price.unitCost ?? '-'}</TableCell><TableCell>{price.marginPerMessage ?? '-'}</TableCell><TableCell>{price.campaignCharge ?? 0}</TableCell><TableCell>{price.currency}</TableCell><TableCell>{display(price.effectiveFrom)}</TableCell><TableCell>{display(price.effectiveTo)}</TableCell><TableCell><WhatsAppStatusBadge status={price.status} /></TableCell><TableCell><Button variant="outline" size="sm" disabled={togglePricing.isPending} onClick={() => togglePricing.mutate({ id: price.id, active: !price.active })}>{price.active ? 'Deactivate' : 'Activate'}</Button></TableCell></TableRow>)}</TableBody></Table></div>{!query.data?.length && <div className="py-10 text-center text-muted-foreground">No pricing configured.</div>}</CardContent></Card>
    </>}
  </Workspace>
}

function Webhooks() {
  const [pageNumber, setPageNumber] = useState(1)
  const [status, setStatus] = useState('')
  const query = useQuery({ queryKey: ['whatsapp', 'webhooks', pageNumber, status], queryFn: () => whatsappService.getWebhookEvents({ page: pageNumber, limit: 20, status: status || undefined }), retry: 1 })
  const retry = useMutation({
    mutationFn: (id: string) => whatsappService.retryWebhook(id),
    onSuccess: () => { toast.success('Webhook event retried.'); query.refetch() },
    onError: (error) => toast.error(errorMessage(error)),
  })
  const meta = (query.data as (typeof query.data & { meta?: { page?: number; pages?: number; total?: number } }) | undefined)?.meta
  return <Workspace title="Webhooks" subtitle="Inspect provider event processing and retry only events marked retryable by the backend.">
    <Card><CardHeader className="flex-row items-center justify-between"><CardTitle>Webhook activity</CardTitle><Button variant="outline" onClick={() => query.refetch()}><RefreshCw className="mr-2 h-4 w-4" />Refresh</Button></CardHeader><CardContent>
      <label className="mb-4 block max-w-xs space-y-1 text-sm font-medium">Status<select className="h-10 w-full rounded-md border bg-background px-3" value={status} onChange={(event) => { setStatus(event.target.value); setPageNumber(1) }}><option value="">All statuses</option>{['RECEIVED', 'PROCESSED', 'FAILED', 'RETRYING'].map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
      {query.isLoading ? <WhatsAppLoading /> : query.isError ? <PageError error={query.error} retry={() => query.refetch()} /> : <>
        <div className="overflow-x-auto"><Table><TableHeader><TableRow>{['Date', 'Event ID', 'Event type', 'Processed', 'Status', 'Error', 'Action'].map((header) => <TableHead key={header}>{header}</TableHead>)}</TableRow></TableHeader><TableBody>{query.data?.map((event) => <TableRow key={event.id}><TableCell>{display(event.createdAt)}</TableCell><TableCell>{display(event.eventId)}</TableCell><TableCell>{display(event.eventType)}</TableCell><TableCell>{event.processed ? <Check className="h-4 w-4 text-green-600" /> : 'No'}</TableCell><TableCell><WhatsAppStatusBadge status={event.status} /></TableCell><TableCell>{display(event.error)}</TableCell><TableCell>{event.retryable === true && <Button variant="outline" size="sm" disabled={retry.isPending} onClick={() => retry.mutate(event.id)}>Retry</Button>}</TableCell></TableRow>)}</TableBody></Table></div>
        {!query.data?.length && <p className="py-8 text-center text-sm text-muted-foreground">No webhook events match this filter.</p>}
        <div className="mt-4 flex items-center justify-between text-sm text-muted-foreground"><span>{meta?.total ?? query.data?.length ?? 0} events</span><div className="flex items-center gap-2"><Button variant="outline" size="sm" disabled={(meta?.page ?? pageNumber) <= 1} onClick={() => setPageNumber((page) => page - 1)}>Previous</Button><span>Page {meta?.page ?? pageNumber} of {meta?.pages ?? 1}</span><Button variant="outline" size="sm" disabled={(meta?.page ?? pageNumber) >= (meta?.pages ?? 1)} onClick={() => setPageNumber((page) => page + 1)}>Next</Button></div></div>
      </>}
    </CardContent></Card>
  </Workspace>
}

function CampaignWizard() {
  const navigate = useNavigate()
  const { user } = useAuthStore()
  const access = usePermissionContext()
  const admin = user?.roles?.some((role) => ['ADMIN', 'SUPER_ADMIN'].includes(role)) ?? false
  const [step, setStep] = useState(1)
  const [name, setName] = useState('')
  const [vendorId, setVendorId] = useState('')
  const [salonId, setSalonId] = useState('')
  const [branchId, setBranchId] = useState('')
  const [connectionId, setConnectionId] = useState('')
  const [templateId, setTemplateId] = useState('')
  const [variables, setVariables] = useState<Record<string, string>>({})
  const [audienceType, setAudienceType] = useState<'ALL' | 'CUSTOM'>('ALL')
  const [contactSearch, setContactSearch] = useState('')
  const [debouncedContactSearch, setDebouncedContactSearch] = useState('')
  const [selectedContactIds, setSelectedContactIds] = useState<string[]>([])
  const [deliveryMode, setDeliveryMode] = useState<'SEND_NOW' | 'SCHEDULED'>('SEND_NOW')
  const [scheduledAt, setScheduledAt] = useState('')
  const [confirmOpen, setConfirmOpen] = useState(false)
  const idempotencyKey = useRef<string | null>(null)
  const connections = useQuery({ queryKey: ['whatsapp', 'campaign-connections', admin], queryFn: () => admin ? whatsappService.getAdminConnections({ status: 'CONNECTED', limit: 100 }) : whatsappService.getConnections({ status: 'CONNECTED', limit: 20 }) })
  const templates = useQuery({ queryKey: ['whatsapp', 'campaign-templates', admin], queryFn: () => admin ? whatsappService.getAdminTemplates({ limit: 100 }) : whatsappService.getTemplates({ limit: 100 }) })
  const vendorOptionsQuery = useQuery({ queryKey: ['whatsapp', 'campaign-vendors'], queryFn: () => adminService.searchVendors({ page: 1, limit: 100 }), enabled: admin })
  const salonOptionsQuery = useQuery({ queryKey: ['whatsapp', 'campaign-salons', vendorId], queryFn: () => adminService.getAllSalons({ page: 1, limit: 100, filter: 'only_head_offices', vendorId }), enabled: admin && Boolean(vendorId) })
  const branchOptionsQuery = useQuery({ queryKey: ['whatsapp', 'campaign-branches', vendorId, salonId], queryFn: () => adminService.getAllSalons({ page: 1, limit: 100, filter: 'only_branches', parentId: salonId, vendorId }), enabled: admin && Boolean(vendorId && salonId) })
  const connectedNumbers = connections.data || []
  const vendors = optionRows(vendorOptionsQuery.data, ['vendors', 'items', 'results', 'rows', 'data'])
  const salons = admin ? optionRows(salonOptionsQuery.data, ['salons', 'items', 'results', 'rows', 'data']) : optionRows(access.salons, ['salons', 'items', 'results', 'rows', 'data'])
  const branches = admin ? optionRows(branchOptionsQuery.data, ['branches', 'salons', 'items', 'results', 'rows', 'data']) : optionRows(access.branches, ['branches', 'items', 'results', 'rows', 'data']).filter((item) => !salonId || item.parentId === salonId)
  const scopedConnections = connectedNumbers.filter((item) => (!admin || !vendorId || item.vendorId === vendorId) && (!salonId || item.salonId === salonId) && (!branchId || item.branchId === branchId))
  const connection = scopedConnections.find((item) => item.id === connectionId)
  const template = templates.data?.find((item) => item.id === templateId && item.status === 'APPROVED' && item.providerStatus === 'APPROVED')
  const variableIndexes = Array.from(new Set((template?.body.match(/{{(\d+)}}/g) || []).map((variable) => Number(variable.replace(/[{}]/g, ''))))).sort((a, b) => a - b)
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedContactSearch(contactSearch.trim()), 350)
    return () => window.clearTimeout(timer)
  }, [contactSearch])
  useEffect(() => {
    idempotencyKey.current = null
  }, [name, vendorId, salonId, branchId, connectionId, audienceType, selectedContactIds, templateId, variables, deliveryMode, scheduledAt])
  const contacts = useQuery({
    queryKey: ['whatsapp', 'campaign-contacts', connection?.salonId, connection?.branchId, debouncedContactSearch],
    queryFn: () => whatsappService.getContacts({ salonId: connection!.salonId, branchId: connection?.branchId, optInStatus: 'OPTED_IN', search: debouncedContactSearch || undefined, page: 1, limit: 20 }),
    enabled: Boolean(connection && audienceType === 'CUSTOM' && contactSearch.trim() === debouncedContactSearch),
  })
  const preview = useQuery({
    queryKey: ['whatsapp', 'campaign-preview', connectionId, templateId, audienceType, selectedContactIds, variables],
    queryFn: () => whatsappService.previewCampaign({ salonId: connection!.salonId, branchId: connection!.branchId, connectionId, templateId, audienceType, variables, ...(audienceType === 'CUSTOM' ? { contactIds: selectedContactIds } : {}) }),
    enabled: Boolean(connection && template && (audienceType === 'ALL' || selectedContactIds.length > 0)),
  })
  const mutation = useMutation({
    mutationFn: async (idempotencyKey: string) => {
      if (!connection || !template) throw new Error('Select a connected WhatsApp number and an approved template.')
      const campaign = await whatsappService.createCampaign({
        name,
        salonId: connection.salonId,
        branchId: connection.branchId,
        connectionId,
        templateId,
        campaignType: deliveryMode,
        audienceType,
        variables,
        ...(admin ? { vendorId: connection.vendorId || vendorId } : {}),
        ...(audienceType === 'CUSTOM' ? { contactIds: selectedContactIds } : {}),
      }, `${idempotencyKey}-create`)
      if (deliveryMode === 'SCHEDULED') {
        return whatsappService.scheduleCampaign(campaign.id, {
          scheduledAt: new Date(scheduledAt).toISOString(),
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        }, `${idempotencyKey}-schedule`)
      }
      return whatsappService.sendCampaign(campaign.id, `${idempotencyKey}-send`)
    },
    onSuccess: (campaign) => {
      toast.success(deliveryMode === 'SCHEDULED' ? 'Campaign scheduled.' : 'Campaign queued. WhatsApp charges reflect provider-accepted messages only.')
      navigate(`${admin ? '/admin' : ''}/whatsapp/campaigns/${campaign.id}`)
    },
    onError: (error) => toast.error(errorMessage(error)),
  })
  const steps = ['Campaign', 'Audience', 'Template', 'Preview', 'Send or schedule']
  const canContinue = step === 1 ? Boolean(name.trim() && connection && salonId && (!admin || vendorId))
    : step === 2 ? audienceType === 'ALL' || selectedContactIds.length > 0
      : step === 3 ? Boolean(template && variableIndexes.every((index) => variables[String(index)]?.trim()))
        : step === 4 ? Boolean(preview.data?.eligible)
          : deliveryMode === 'SEND_NOW' || Boolean(scheduledAt && scheduledAt > localDateTimeValue())
  return <Workspace title="Create campaign" subtitle="Recipients, consent eligibility, and usage charges are calculated by the WhatsApp backend.">
    <div className="flex flex-wrap gap-2">{steps.map((label, index) => <Button key={label} variant={step === index + 1 ? 'default' : 'outline'} size="sm" disabled={index + 1 > step && !canContinue} onClick={() => setStep(index + 1)}>{index + 1}. {label}</Button>)}</div>
    <Card><CardHeader><CardTitle>{steps[step - 1]}</CardTitle></CardHeader><CardContent className="space-y-5">
      {step === 1 && <>
        <label className="block space-y-2 text-sm font-medium">Campaign name<Input value={name} onChange={(event) => setName(event.target.value)} placeholder="Campaign name" /></label>
        {admin && <label className="block space-y-2 text-sm font-medium">Vendor<select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={vendorId} onChange={(event) => { setVendorId(event.target.value); setSalonId(''); setBranchId(''); setConnectionId(''); setTemplateId(''); setSelectedContactIds([]) }}><option value="">Select a vendor</option>{vendors.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}
        {vendorOptionsQuery.isError && admin && <PageError error={vendorOptionsQuery.error} retry={() => vendorOptionsQuery.refetch()} />}
        <label className="block space-y-2 text-sm font-medium">Salon<select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={salonId} onChange={(event) => { setSalonId(event.target.value); setBranchId(''); setConnectionId(''); setSelectedContactIds([]) }}><option value="">Select a salon</option>{salons.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        {admin && salonOptionsQuery.isError && <PageError error={salonOptionsQuery.error} retry={() => salonOptionsQuery.refetch()} />}
        <label className="block space-y-2 text-sm font-medium">Branch<select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={branchId} onChange={(event) => { setBranchId(event.target.value); setConnectionId(''); setSelectedContactIds([]) }}><option value="">All salon / select branch</option>{branches.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        {admin && branchOptionsQuery.isError && <PageError error={branchOptionsQuery.error} retry={() => branchOptionsQuery.refetch()} />}
        <label className="block space-y-2 text-sm font-medium">Connected WhatsApp number<select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={connectionId} onChange={(event) => { setConnectionId(event.target.value); setSelectedContactIds([]) }}><option value="">Select a connected salon number</option>{scopedConnections.map((item) => <option key={item.id} value={item.id}>{salons.find((salon) => salon.id === item.salonId)?.name || 'Salon'}{item.branchId ? ` · ${branches.find((branch) => branch.id === item.branchId)?.name || 'Branch'}` : ''} — {item.displayPhoneNumber || item.phoneNumberId}</option>)}</select></label>
        {connections.isLoading && <WhatsAppLoading />}
        {connections.isError && <PageError error={connections.error} retry={() => connections.refetch()} />}
        {!connections.isLoading && !connections.isError && salonId && scopedConnections.length === 0 && <p role="status" className="rounded-md border border-amber-500/40 bg-amber-500/5 p-3 text-sm">No connected WhatsApp number is available for this salon and branch. Configure a number before creating a campaign.</p>}
      </>}
      {step === 2 && <>
        <div className="grid gap-3 sm:grid-cols-2">
          <button type="button" className={`rounded-lg border p-4 text-left ${audienceType === 'ALL' ? 'border-primary bg-primary/5' : ''}`} onClick={() => setAudienceType('ALL')}><span className="block font-medium">All eligible customers</span><span className="mt-1 block text-sm text-muted-foreground">The backend excludes opted-out and ineligible customers.</span></button>
          <button type="button" className={`rounded-lg border p-4 text-left ${audienceType === 'CUSTOM' ? 'border-primary bg-primary/5' : ''}`} onClick={() => setAudienceType('CUSTOM')}><span className="block font-medium">Choose customers</span><span className="mt-1 block text-sm text-muted-foreground">Select only contacts currently opted in.</span></button>
        </div>
        {audienceType === 'CUSTOM' && <>
          <label className="block space-y-2 text-sm font-medium">Search eligible customers<Input value={contactSearch} onChange={(event) => setContactSearch(event.target.value)} placeholder="Search name or mobile" /></label>
          {contacts.isLoading || contactSearch.trim() !== debouncedContactSearch ? <WhatsAppLoading /> : contacts.isError ? <PageError error={contacts.error} retry={() => contacts.refetch()} /> : <div className="max-h-72 space-y-2 overflow-y-auto rounded-md border p-3">
            {contacts.data?.map((contact) => <label key={contact.id} className="flex items-center gap-3 rounded-md p-2 hover:bg-muted"><input type="checkbox" checked={selectedContactIds.includes(contact.id)} onChange={(event) => setSelectedContactIds((current) => event.target.checked ? [...current, contact.id] : current.filter((id) => id !== contact.id))} /><span className="min-w-0 flex-1"><span className="block font-medium">{contact.name}</span><span className="text-xs text-muted-foreground">{maskedPhone(contact.phoneNumber)} · {contact.optInStatus.replaceAll('_', ' ')}</span></span><WhatsAppStatusBadge status={contact.optInStatus} /></label>)}
            {!contacts.data?.length && <p className="py-6 text-center text-sm text-muted-foreground">No opted-in contacts match this search.</p>}
          </div>}
          <p className="text-sm text-muted-foreground">{selectedContactIds.length} selected · Only opted-in contacts can be selected.</p>
        </>}
      </>}
      {step === 3 && <>
        {templates.isLoading ? <WhatsAppLoading /> : templates.isError ? <PageError error={templates.error} retry={() => templates.refetch()} /> : <>
          <label className="block space-y-2 text-sm font-medium">Approved template<select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={templateId} onChange={(event) => { setTemplateId(event.target.value); setVariables({}) }}><option value="">Select an approved template</option>{templates.data?.filter((item) => item.status === 'APPROVED' && item.providerStatus === 'APPROVED').map((item) => <option key={item.id} value={item.id}>{item.name} — {item.category} · {item.language}</option>)}</select></label>
          {variableIndexes.map((index) => <label key={index} className="block space-y-2 text-sm font-medium">Template variable {index}<Input value={variables[String(index)] || ''} onChange={(event) => setVariables((current) => ({ ...current, [String(index)]: event.target.value }))} /></label>)}
          {template && <div className="rounded-lg border bg-emerald-50 p-4 text-sm whitespace-pre-wrap dark:bg-emerald-950/30"><p className="mb-2 font-semibold">WhatsApp message preview</p>{template.headerText && <p className="mb-2 font-semibold">{template.headerText}</p>}{template.body.replace(/{{(\d+)}}/g, (match, index: string) => variables[index] || match)}{template.footerText && <p className="mt-2 text-xs text-muted-foreground">{template.footerText}</p>}</div>}
          {!templates.data?.some((item) => item.status === 'APPROVED' && item.providerStatus === 'APPROVED') && <p className="text-sm text-muted-foreground">No templates are approved by WhatsApp and the backend yet.</p>}
        </>}
      </>}
      {step === 4 && <>
        {preview.isLoading ? <WhatsAppLoading /> : preview.isError ? <PageError error={preview.error} retry={() => preview.refetch()} /> : preview.data ? <><div className="grid gap-3 sm:grid-cols-2"><p className="rounded-md border p-3 text-sm">Eligible recipients: <strong>{preview.data.eligible.toLocaleString()}</strong></p><p className="rounded-md border p-3 text-sm">Excluded: <strong>{preview.data.excluded.toLocaleString()}</strong></p><p className="rounded-md border p-3 text-sm">Opted out: <strong>{preview.data.optedOut.toLocaleString()}</strong></p><p className="rounded-md border p-3 text-sm">Unknown consent: <strong>{preview.data.unknownConsent.toLocaleString()}</strong></p></div><WhatsAppCostPreview recipients={preview.data.eligible} category={template?.category} unitCost={preview.data.costPerMessage} campaignCharge={preview.data.campaignCharge} total={preview.data.estimatedCost} currency={preview.data.currency} admin={admin} providerCost={preview.data.estimatedProviderCost} margin={preview.data.estimatedAdminMargin} /></> : <p className="text-sm text-muted-foreground">Choose an audience and approved template to preview eligible recipients and pricing.</p>}
        {template && <div className="rounded-lg border bg-emerald-50 p-4 text-sm whitespace-pre-wrap dark:bg-emerald-950/30"><p className="mb-2 font-semibold">WhatsApp message preview</p>{template.body.replace(/{{(\d+)}}/g, (match, index: string) => variables[index] || match)}</div>}
      </>}
      {step === 5 && <>
        <div className="grid gap-3 sm:grid-cols-2">
          <button type="button" className={`rounded-lg border p-4 text-left ${deliveryMode === 'SEND_NOW' ? 'border-primary bg-primary/5' : ''}`} onClick={() => setDeliveryMode('SEND_NOW')}><span className="block font-medium">Send now</span><span className="mt-1 block text-sm text-muted-foreground">Queue this campaign after confirmation.</span></button>
          <button type="button" className={`rounded-lg border p-4 text-left ${deliveryMode === 'SCHEDULED' ? 'border-primary bg-primary/5' : ''}`} onClick={() => setDeliveryMode('SCHEDULED')}><span className="block font-medium">Schedule</span><span className="mt-1 block text-sm text-muted-foreground">Choose a future local date and time.</span></button>
        </div>
        {deliveryMode === 'SCHEDULED' && <label className="block space-y-2 text-sm font-medium">Schedule date and time<Input type="datetime-local" min={localDateTimeValue()} value={scheduledAt} onChange={(event) => setScheduledAt(event.target.value)} /><span className="block text-xs text-muted-foreground">Timezone: {Intl.DateTimeFormat().resolvedOptions().timeZone}</span></label>}
        <div className="rounded-md border p-4 text-sm"><p>Campaign: <strong>{name}</strong></p><p>Salon: {display(connection?.salon?.name)}</p><p>Audience: {audienceType === 'ALL' ? 'All eligible customers' : `${selectedContactIds.length} selected customers`}</p><p>Template: {display(template?.name)}</p><p>Recipients: {preview.data?.eligible.toLocaleString() ?? '-'}</p><p>Estimated WhatsApp charge: {preview.data ? `${preview.data.currency} ${preview.data.estimatedCost.toFixed(2)}` : '-'}</p><p className="mt-2 text-xs text-muted-foreground">This is WhatsApp usage billing only. No Vendor Wallet balance or payment is used.</p></div>
      </>}
      <div className="flex justify-between"><Button variant="outline" disabled={step === 1 || mutation.isPending} onClick={() => setStep(step - 1)}><ArrowLeft className="mr-2 h-4 w-4" />Back</Button>{step < steps.length ? <Button disabled={!canContinue} onClick={() => setStep(step + 1)}>Continue<ChevronRight className="ml-2 h-4 w-4" /></Button> : <Button disabled={!canContinue || !preview.data?.eligible || mutation.isPending} onClick={() => setConfirmOpen(true)}><Send className="mr-2 h-4 w-4" />Review and confirm</Button>}</div>
    </CardContent></Card>
    <AlertDialog open={confirmOpen} onOpenChange={(open) => !mutation.isPending && setConfirmOpen(open)}>
      <AlertDialogContent>
        <AlertDialogHeader><AlertDialogTitle>{deliveryMode === 'SCHEDULED' ? 'Schedule WhatsApp campaign?' : 'Send WhatsApp campaign?'}</AlertDialogTitle><AlertDialogDescription>Confirm the campaign details before handing off to the WhatsApp backend.</AlertDialogDescription></AlertDialogHeader>
        <div className="space-y-1 text-sm"><p>Campaign: <strong>{name}</strong></p><p>Recipients: <strong>{preview.data?.eligible.toLocaleString()}</strong></p><p>Estimated messages: <strong>{preview.data?.eligible.toLocaleString()}</strong></p><p>Vendor charge: <strong>{preview.data?.currency} {preview.data?.estimatedCost.toFixed(2)}</strong></p>{admin && <><p>Estimated provider cost: <strong>{preview.data?.currency} {preview.data?.estimatedProviderCost?.toFixed(2) ?? '—'}</strong></p><p>Estimated admin margin: <strong>{preview.data?.currency} {preview.data?.estimatedAdminMargin?.toFixed(2) ?? '—'}</strong></p></>}{deliveryMode === 'SCHEDULED' && <p>Scheduled: <strong>{scheduledAt} ({Intl.DateTimeFormat().resolvedOptions().timeZone})</strong></p>}</div>
        <AlertDialogFooter><AlertDialogCancel disabled={mutation.isPending}>Cancel</AlertDialogCancel><AlertDialogAction disabled={mutation.isPending} onClick={(event) => { event.preventDefault(); idempotencyKey.current ||= crypto.randomUUID(); mutation.mutate(idempotencyKey.current) }}>{mutation.isPending ? 'Submitting...' : deliveryMode === 'SCHEDULED' ? 'Confirm schedule' : 'Confirm & send'}</AlertDialogAction></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </Workspace>
}

function CampaignDetail() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const { user } = useAuthStore()
  const { hasPermission } = usePermissionContext()
  const admin = user?.roles?.some((role) => ['ADMIN', 'SUPER_ADMIN'].includes(role)) ?? false
  const [recipientPage, setRecipientPage] = useState(1)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const query = useQuery({ queryKey: ['whatsapp', admin ? 'admin-campaign' : 'campaign', id], queryFn: () => admin ? whatsappService.getAdminCampaign(id) : whatsappService.getCampaign(id), enabled: Boolean(id), refetchInterval: (current) => ['PROCESSING', 'QUEUED'].includes(current.state.data?.status || '') ? 7000 : false })
  const statsQuery = useQuery({ queryKey: ['whatsapp', 'campaign-stats', id], queryFn: () => whatsappService.getCampaignStats(id), enabled: Boolean(id) })
  const recipients = useQuery({ queryKey: ['whatsapp', 'campaign-recipients', id, recipientPage], queryFn: () => whatsappService.getCampaignRecipients(id, { page: recipientPage, limit: 20 }), enabled: Boolean(id) })
  const canEdit = admin || hasPermission('whatsapp.edit')
  const canCreate = admin || hasPermission('whatsapp.create')
  const canDelete = admin || hasPermission('whatsapp.delete')
  const action = useMutation({
    mutationFn: (name: 'send' | 'pause' | 'resume' | 'cancel' | 'retry-failed' | 'duplicate') => ({
      send: whatsappService.sendCampaign,
      pause: whatsappService.pauseCampaign,
      resume: whatsappService.resumeCampaign,
      cancel: whatsappService.cancelCampaign,
      'retry-failed': whatsappService.retryFailedCampaign,
      duplicate: whatsappService.duplicateCampaign,
    }[name](id)),
    onSuccess: () => { toast.success('Campaign updated.'); query.refetch() },
    onError: (error) => toast.error(errorMessage(error)),
  })
  const remove = useMutation({
    mutationFn: () => whatsappService.deleteCampaign(id),
    onSuccess: (result) => {
      toast.success(result.data?.data?.archived ? 'Campaign archived. Its history and billing records were retained.' : 'Draft campaign deleted.')
      navigate(`${admin ? '/admin' : ''}/whatsapp/campaigns`)
    },
    onError: (error) => toast.error(errorMessage(error)),
  })
  if (query.isLoading) return <Workspace title="Campaign details"><WhatsAppLoading /></Workspace>
  if (query.isError || !query.data) return <Workspace title="Campaign details"><PageError error={query.error} retry={() => query.refetch()} /></Workspace>
  const campaign = query.data
  const actions: Array<['send' | 'pause' | 'resume' | 'cancel' | 'retry-failed' | 'duplicate', string]> =
    campaign.status === 'PROCESSING' ? [['pause', 'Pause'], ['cancel', 'Cancel']]
      : campaign.status === 'PAUSED' ? [['resume', 'Resume'], ['cancel', 'Cancel']]
        : ['FAILED', 'PARTIALLY_COMPLETED'].includes(campaign.status) ? [['retry-failed', 'Retry failed'], ['duplicate', 'Duplicate']]
          : ['COMPLETED', 'CANCELLED'].includes(campaign.status) ? [['duplicate', 'Duplicate']]
            : campaign.status === 'QUEUED' ? [['send', 'Retry queueing'], ['cancel', 'Cancel']]
            : ['DRAFT', 'SCHEDULED'].includes(campaign.status) ? [['send', 'Send campaign'], ['cancel', 'Cancel']]
              : [['cancel', 'Cancel']]
  const progress = campaign.totalRecipients ? Math.round(((campaign.deliveredCount + campaign.failedCount) / campaign.totalRecipients) * 100) : 0
  const billing = campaign.billing
  const recipientMeta = (recipients.data as (typeof recipients.data & { meta?: { page?: number; pages?: number; total?: number } }) | undefined)?.meta
  const permittedActions = actions.filter(([name]) => name === 'duplicate' ? canCreate : canEdit)
  const sentHistory = campaign.sentCount > 0 || (campaign.billing?.messageCount ?? 0) > 0
  return <Workspace title={campaign.name}>
    <div className="flex flex-wrap items-center gap-2"><WhatsAppStatusBadge status={campaign.status} />{permittedActions.map(([name, label]) => <Button key={name} variant={name === 'cancel' ? 'destructive' : 'outline'} disabled={action.isPending} onClick={() => action.mutate(name)}>{label}</Button>)}{canDelete && <Button variant="destructive" disabled={remove.isPending} onClick={() => setDeleteOpen(true)}>Delete / archive</Button>}</div>
    <div className="grid gap-6 md:grid-cols-2">
      <Card><CardHeader><CardTitle>Campaign information</CardTitle></CardHeader><CardContent className="space-y-2 text-sm"><p>Type: {display(campaign.campaignType)}</p><p>Audience: {display(campaign.audienceType)}</p><p>Salon: {display(campaign.salon?.name)}</p><p>Branch: {display(campaign.branch?.name)}</p><p>Template: {display(campaign.template?.name)}</p><p>Created: {display(campaign.createdAt)}</p><p>Schedule: {display(campaign.scheduledAt)} {display(campaign.timezone)}</p><p>Estimated vendor charge: {campaign.currency} {campaign.estimatedCost.toFixed(2)}</p></CardContent></Card>
      <Card><CardHeader><CardTitle>Progress</CardTitle></CardHeader><CardContent><div className="h-3 overflow-hidden rounded bg-muted"><div className="h-full bg-primary transition-all" style={{ width: `${Math.min(progress, 100)}%` }} /></div><p className="mt-3 text-sm text-muted-foreground">{campaign.deliveredCount + campaign.failedCount} / {campaign.totalRecipients} processed</p><div className="mt-4 grid grid-cols-2 gap-3 text-sm"><p>Queued: {campaign.queuedCount}</p><p>Sent: {campaign.sentCount}</p><p>Delivered: {campaign.deliveredCount}</p><p>Read: {campaign.readCount}</p><p>Failed: {campaign.failedCount}</p></div></CardContent></Card>
      <Card className="md:col-span-2"><CardHeader><CardTitle>WhatsApp billing</CardTitle></CardHeader><CardContent className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
        <p>Messages sent: {billing?.messageCount ?? 0}</p><p>Billable messages: {billing?.billableMessageCount ?? 0}</p><p>Rate/message: {campaign.currency} {(billing?.perMessageRate ?? 0).toFixed(2)}</p><p>Campaign charge: {campaign.currency} {(billing?.campaignCharge ?? 0).toFixed(2)}</p><p>Actual WhatsApp charge: {campaign.currency} {(billing?.totalCharge ?? 0).toFixed(2)}</p><p>Billing status: {billing?.billingStatus ?? 'Not billed yet'}</p>
        {admin && <><p>Provider cost: {campaign.currency} {(billing?.providerCostTotal ?? campaign.providerCostTotal ?? 0).toFixed(2)}</p><p>Admin margin: {campaign.currency} {(billing?.adminMarginTotal ?? campaign.adminMarginTotal ?? 0).toFixed(2)}</p></>}
        <p className="text-muted-foreground sm:col-span-2 lg:col-span-3">Charges reflect provider-accepted messages only. This module records usage, not payment collection; calculated charges remain outstanding until a separate system records payment. Vendor Wallet balances are never used or changed.</p>
      </CardContent></Card>
      <Card className="md:col-span-2"><CardHeader><CardTitle>Recipient delivery</CardTitle></CardHeader><CardContent>{recipients.isLoading ? <WhatsAppLoading /> : recipients.isError ? <PageError error={recipients.error} retry={() => recipients.refetch()} /> : <>
        <div className="overflow-x-auto"><Table><TableHeader><TableRow>{['Customer', 'Mobile', 'Status', 'Provider message ID', 'Failure reason', 'Sent', 'Delivered', 'Read', ...(admin ? ['Vendor charge', 'Provider cost', 'Rate margin'] : ['Charge'])].map((header) => <TableHead key={header}>{header}</TableHead>)}</TableRow></TableHeader><TableBody>{recipients.data?.map((recipient) => <TableRow key={recipient.id}><TableCell>{recipient.nameSnapshot}</TableCell><TableCell>{maskedPhone(recipient.phoneNumberSnapshot)}</TableCell><TableCell><WhatsAppStatusBadge status={recipient.status} /></TableCell><TableCell>{display(recipient.providerMessageId)}</TableCell><TableCell>{display(recipient.failureReason)}</TableCell><TableCell>{display(recipient.sentAt)}</TableCell><TableCell>{display(recipient.deliveredAt)}</TableCell><TableCell>{display(recipient.readAt)}</TableCell>{admin ? <><TableCell>{money(billing?.perMessageRate, campaign.currency)}</TableCell><TableCell>{money(recipient.unitCost, campaign.currency)}</TableCell><TableCell>{billing?.perMessageRate == null ? '-' : money(billing.perMessageRate - recipient.unitCost, campaign.currency)}</TableCell></> : <TableCell>{money(recipient.unitCost, campaign.currency)}</TableCell>}</TableRow>)}</TableBody></Table></div>
        {!recipients.data?.length && <p className="py-8 text-center text-sm text-muted-foreground">No campaign recipients are available yet.</p>}
        <div className="mt-3 flex items-center justify-between gap-3 text-sm text-muted-foreground"><span>{recipientMeta?.total ?? recipients.data?.length ?? 0} recipients</span><div className="flex items-center gap-2"><Button variant="outline" size="sm" disabled={(recipientMeta?.page ?? recipientPage) <= 1} onClick={() => setRecipientPage((page) => page - 1)}>Previous</Button><span>Page {recipientMeta?.page ?? recipientPage} of {recipientMeta?.pages ?? 1}</span><Button variant="outline" size="sm" disabled={(recipientMeta?.page ?? recipientPage) >= (recipientMeta?.pages ?? 1)} onClick={() => setRecipientPage((page) => page + 1)}>Next</Button></div></div>
      </>}</CardContent></Card>
    </div>
    <Card><CardHeader><CardTitle>Campaign delivery statistics</CardTitle></CardHeader><CardContent>{statsQuery.isLoading ? <WhatsAppLoading /> : statsQuery.isError ? <PageError error={statsQuery.error} retry={() => statsQuery.refetch()} /> : <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{[['Recipients', statsQuery.data?.recipients], ['Delivery rate', statsQuery.data?.deliveryRate == null ? undefined : `${statsQuery.data.deliveryRate}%`], ['Response rate', statsQuery.data?.responseRate == null ? undefined : `${statsQuery.data.responseRate}%`], ['Responses', statsQuery.data?.responses]].map(([label, value]) => <div key={String(label)} className="rounded-md border p-3 text-sm"><span className="text-muted-foreground">{label}</span><strong className="mt-1 block">{display(value)}</strong></div>)}</div>}</CardContent></Card>
    <AlertDialog open={deleteOpen} onOpenChange={(open) => !remove.isPending && setDeleteOpen(open)}>
      <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Delete campaign?</AlertDialogTitle><AlertDialogDescription>{sentHistory ? 'This campaign contains message history or billing records. The backend will archive it and retain those records.' : 'This campaign has no sent message history. The backend may permanently delete this draft.'}</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel disabled={remove.isPending}>Cancel</AlertDialogCancel><AlertDialogAction disabled={remove.isPending} onClick={(event) => { event.preventDefault(); remove.mutate() }}>{remove.isPending ? 'Deleting...' : 'Confirm'}</AlertDialogAction></AlertDialogFooter></AlertDialogContent>
    </AlertDialog>
  </Workspace>
}

function MessageDetail() {
  const { id = '' } = useParams()
  const { user } = useAuthStore()
  const admin = user?.roles?.some((role) => ['ADMIN', 'SUPER_ADMIN'].includes(role)) ?? false
  const query = useQuery({ queryKey: ['whatsapp', 'message', id], queryFn: () => whatsappService.getMessage(id), enabled: Boolean(id) })
  if (query.isLoading) return <Workspace title="Message details"><WhatsAppLoading /></Workspace>
  if (query.isError || !query.data) return <Workspace title="Message details"><PageError error={query.error} retry={() => query.refetch()} /></Workspace>
  const message = query.data
  return <Workspace title="Message details"><Card><CardHeader><CardTitle>{message.contact?.name || maskedPhone(message.phoneNumber)}</CardTitle></CardHeader><CardContent className="grid gap-3 text-sm md:grid-cols-2">
    <p>Phone: {maskedPhone(message.phoneNumber)}</p><p>Status: <WhatsAppStatusBadge status={message.status} /></p><p>Direction: {message.direction}</p><p>Type: {message.messageType}</p><p>Campaign: {display(message.campaign?.name)}</p><p>Template: {display(message.template?.name)}</p><p className="md:col-span-2">Message: {display(message.messageBody)}</p><p>Provider message ID: {display(message.providerMessageId)}</p><p>Vendor charge: {money(admin ? message.vendorCharge : message.unitCost, message.currency)}</p>{admin && <><p>Provider cost: {money(message.providerCost ?? message.unitCost, message.currency)}</p><p>Admin margin: {money(message.adminMargin, message.currency)}</p></>}<p>Failure code: {display(message.failureCode)}</p><p>Failure reason: {display(message.failureReason)}</p><p>Created: {display(message.createdAt)}</p><p>Sent: {display(message.sentAt)}</p><p>Delivered: {display(message.deliveredAt)}</p><p>Read: {display(message.readAt)}</p><p>Failed: {display(message.failedAt)}</p>
  </CardContent></Card></Workspace>
}

function Automation() { return <Workspace title="WhatsApp automation" subtitle="Automation settings are controlled by backend capabilities."><Card><CardHeader><CardTitle>Automation is not available</CardTitle></CardHeader><CardContent><p className="text-sm text-muted-foreground">The current WhatsApp API does not expose automation settings. No local or sample settings are shown.</p></CardContent></Card></Workspace> }

function SettingsPage() { return <Workspace title="WhatsApp settings"><Card><CardHeader><CardTitle>Salon WhatsApp configuration</CardTitle></CardHeader><CardContent className="space-y-3"><p className="text-sm text-muted-foreground">Manage the salon-scoped WhatsApp delivery configuration using the existing communication settings screen.</p><Button asChild><Link to="/settings/whatsapp">Open WhatsApp configuration</Link></Button></CardContent></Card></Workspace> }

function Usage() {
  const { user } = useAuthStore()
  const admin = user?.roles?.some((role) => ['ADMIN', 'SUPER_ADMIN'].includes(role)) ?? false
  const [pageNumber, setPageNumber] = useState(1)
  const [billingStatus, setBillingStatus] = useState('')
  const [vendorId, setVendorId] = useState('')
  const [salonId, setSalonId] = useState('')
  const [branchId, setBranchId] = useState('')
  const [campaignId, setCampaignId] = useState('')
  const [campaignType, setCampaignType] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const connectionsQuery = useQuery({ queryKey: ['whatsapp', 'billing-connections', admin], queryFn: () => admin ? whatsappService.getAdminConnections({ page: 1, limit: 100 }) : whatsappService.getConnections({ page: 1, limit: 100 }), retry: 1 })
  const campaignsQuery = useQuery({ queryKey: ['whatsapp', 'billing-campaigns', admin], queryFn: () => admin ? whatsappService.getAdminCampaigns({ page: 1, limit: 100 }) : whatsappService.getCampaigns({ page: 1, limit: 100 }), retry: 1 })
  const connections = connectionsQuery.data || []
  const vendors = Array.from(connections.reduce((options, connection) => {
    if (connection.vendorId && connection.vendor) options.set(connection.vendorId, connection.vendor)
    return options
  }, new Map<string, { id: string; name: string }>()).values())
  const scopedConnections = connections.filter((connection) => (!vendorId || connection.vendorId === vendorId) && (!salonId || connection.salonId === salonId))
  const salons = Array.from(connections.filter((connection) => !vendorId || connection.vendorId === vendorId).reduce((options, connection) => {
    if (connection.salon) options.set(connection.salonId, connection.salon)
    return options
  }, new Map<string, { id: string; name: string }>()).values())
  const branches = Array.from(scopedConnections.reduce((options, connection) => {
    if (connection.branchId && connection.branch) options.set(connection.branchId, connection.branch)
    return options
  }, new Map<string, { id: string; name: string }>()).values())
  const campaigns = campaignsQuery.data || []
  const params = { page: pageNumber, limit: 20, billingStatus: billingStatus || undefined, vendorId: admin ? vendorId || undefined : undefined, salonId: salonId || undefined, branchId: branchId || undefined, campaignId: campaignId || undefined, campaignType: campaignType ? campaignType as 'SEND_NOW' | 'SCHEDULED' : undefined, dateFrom: dateFrom || undefined, dateTo: dateTo || undefined }
  const query = useQuery({ queryKey: ['whatsapp', 'billing', admin ? 'admin' : 'vendor', params], queryFn: () => admin ? whatsappService.getAdminBilling(params) : whatsappService.getVendorBilling(params), retry: 1 })
  const rows = query.data?.data || []
  const summary = query.data?.summary
  const meta = query.data?.meta
  const currency = summary?.currency || rows[0]?.currency || ''
  return <Workspace title="WhatsApp usage & billing" subtitle={admin ? 'Charges are usage calculations only; payment is not recorded by this module.' : 'Your WhatsApp usage is isolated from the Vendor Wallet.'}>
    {query.isLoading ? <WhatsAppLoading /> : query.isError ? <PageError error={query.error} retry={() => query.refetch()} /> : <>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ['Messages sent', summary?.messages?.toLocaleString() ?? '—'],
          ['Billable messages', summary?.billableMessages?.toLocaleString() ?? '—'],
          ['Total WhatsApp charges', summary ? `${currency} ${summary.totalCharges.toFixed(2)}` : '—'],
          ...(admin ? [['Provider cost', summary ? `${currency} ${(summary.providerCost ?? 0).toFixed(2)}` : '—'], ['Admin margin', summary ? `${currency} ${(summary.adminMargin ?? 0).toFixed(2)}` : '—']] : []),
          ['Outstanding WhatsApp charges', summary ? `${currency} ${summary.outstandingAmount.toFixed(2)}` : '—'],
          ['This month', summary ? `${currency} ${summary.thisMonthCharges.toFixed(2)}` : '—'],
          ['Last month', summary ? `${currency} ${summary.lastMonthCharges.toFixed(2)}` : '—'],
        ].map(([label, value]) => <Card key={String(label)}><CardContent className="p-5"><p className="text-sm text-muted-foreground">{label}</p><p className="mt-1 text-xl font-semibold">{value}</p></CardContent></Card>)}
      </div>
      <Card><CardContent className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
        {admin && <label className="space-y-1 text-xs font-medium text-muted-foreground">Vendor<select className="h-10 w-full rounded-md border bg-background px-3 text-sm text-foreground" value={vendorId} onChange={(event) => { setVendorId(event.target.value); setSalonId(''); setBranchId(''); setPageNumber(1) }}><option value="">All vendors</option>{vendors.map((vendor) => <option key={vendor.id} value={vendor.id}>{vendor.name}</option>)}</select></label>}
        <label className="space-y-1 text-xs font-medium text-muted-foreground">Salon<select className="h-10 w-full rounded-md border bg-background px-3 text-sm text-foreground" value={salonId} onChange={(event) => { setSalonId(event.target.value); setBranchId(''); setPageNumber(1) }}><option value="">All salons</option>{salons.map((salon) => <option key={salon.id} value={salon.id}>{salon.name}</option>)}</select></label>
        <label className="space-y-1 text-xs font-medium text-muted-foreground">Branch<select className="h-10 w-full rounded-md border bg-background px-3 text-sm text-foreground" value={branchId} onChange={(event) => { setBranchId(event.target.value); setPageNumber(1) }}><option value="">All branches</option>{branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></label>
        <label className="space-y-1 text-xs font-medium text-muted-foreground">Campaign<select className="h-10 w-full rounded-md border bg-background px-3 text-sm text-foreground" value={campaignId} onChange={(event) => { setCampaignId(event.target.value); setPageNumber(1) }}><option value="">All campaigns</option>{campaigns.map((campaign) => <option key={campaign.id} value={campaign.id}>{campaign.name}</option>)}</select></label>
        <label className="space-y-1 text-xs font-medium text-muted-foreground">Campaign type<select className="h-10 w-full rounded-md border bg-background px-3 text-sm text-foreground" value={campaignType} onChange={(event) => { setCampaignType(event.target.value); setPageNumber(1) }}><option value="">All types</option><option value="SEND_NOW">Send now</option><option value="SCHEDULED">Scheduled</option></select></label>
        <label className="space-y-1 text-xs font-medium text-muted-foreground">Billing status<select className="h-10 w-full rounded-md border bg-background px-3 text-sm text-foreground" value={billingStatus} onChange={(event) => { setBillingStatus(event.target.value); setPageNumber(1) }}><option value="">All billing statuses</option>{['CALCULATED', 'PENDING', 'CANCELLED', 'FAILED'].map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
        <label className="space-y-1 text-xs font-medium text-muted-foreground">From<Input type="date" value={dateFrom} max={dateTo || undefined} onChange={(event) => { setDateFrom(event.target.value); setPageNumber(1) }} /></label>
        <label className="space-y-1 text-xs font-medium text-muted-foreground">To<Input type="date" value={dateTo} min={dateFrom || undefined} onChange={(event) => { setDateTo(event.target.value); setPageNumber(1) }} /></label>
      </CardContent></Card>
      <div className="flex items-center justify-between text-sm text-muted-foreground"><span>{meta?.total ?? rows.length} billing records</span><div className="flex items-center gap-2"><Button variant="outline" size="sm" disabled={(meta?.page ?? pageNumber) <= 1} onClick={() => setPageNumber((page) => page - 1)}>Previous</Button><span>Page {meta?.page ?? pageNumber} of {meta?.pages ?? 1}</span><Button variant="outline" size="sm" disabled={(meta?.page ?? pageNumber) >= (meta?.pages ?? 1)} onClick={() => setPageNumber((page) => page + 1)}>Next</Button></div></div>
      <Card><CardHeader className="flex-row items-center justify-between"><CardTitle>Campaign billing records</CardTitle><Button variant="outline" size="sm" onClick={() => query.refetch()}><RefreshCw className="mr-2 h-4 w-4" />Refresh</Button></CardHeader><CardContent className="overflow-x-auto"><Table><TableHeader><TableRow>{[...(admin ? ['Vendor'] : []), 'Salon', 'Branch', 'Campaign', 'Type', 'Date', 'Messages', 'Billable', 'Rate/message', 'Campaign charge', 'Total charge', ...(admin ? ['Provider cost', 'Admin margin'] : []), 'Billing status'].map((header) => <TableHead key={header}>{header}</TableHead>)}</TableRow></TableHeader><TableBody>{rows.map((row) => {
        const vendor = row.vendor as { firstName?: string; lastName?: string } | undefined
        return <TableRow key={row.id}>{admin && <TableCell>{[vendor?.firstName, vendor?.lastName].filter(Boolean).join(' ') || '-'}</TableCell>}<TableCell>{display(row.salon?.name)}</TableCell><TableCell>{display(row.branch?.name)}</TableCell><TableCell>{display(row.campaign?.name)}</TableCell><TableCell>{display(row.campaign?.campaignType)}</TableCell><TableCell>{new Date(row.createdAt).toLocaleDateString()}</TableCell><TableCell>{row.messageCount}</TableCell><TableCell>{row.billableMessageCount}</TableCell><TableCell>{row.currency} {row.perMessageRate.toFixed(2)}</TableCell><TableCell>{row.currency} {row.campaignCharge.toFixed(2)}</TableCell><TableCell className="font-medium">{row.currency} {row.totalCharge.toFixed(2)}</TableCell>{admin && <><TableCell>{row.currency} {(row.providerCostTotal ?? 0).toFixed(2)}</TableCell><TableCell>{row.currency} {(row.adminMarginTotal ?? 0).toFixed(2)}</TableCell></>}<TableCell><WhatsAppStatusBadge status={row.billingStatus} /></TableCell></TableRow>
      })}</TableBody></Table>{!rows.length && <div className="py-10 text-center text-muted-foreground">No WhatsApp billing has been calculated for accepted messages yet.</div>}<p className="mt-4 text-xs text-muted-foreground">No payment is collected or represented by this usage view. Calculated charges remain outstanding until a separate payment system records successful collection. WhatsApp charges never deduct from or reserve the Vendor Wallet.</p></CardContent></Card>
    </>}
  </Workspace>
}

function TemplateCreate() {
  const navigate = useNavigate()
  const { user } = useAuthStore()
  const admin = user?.roles?.some((role) => ['ADMIN', 'SUPER_ADMIN'].includes(role)) ?? false
  const [name, setName] = useState('')
  const [category, setCategory] = useState('UTILITY')
  const [language, setLanguage] = useState('en')
  const [body, setBody] = useState('')
  const mutation = useMutation({
    mutationFn: () => (admin ? whatsappService.createAdminTemplate : whatsappService.createTemplate)({ name: name.trim(), category, language: language.trim(), body: body.trim() }, crypto.randomUUID()),
    onSuccess: () => { toast.success('Template submitted for WhatsApp approval.'); navigate(`${admin ? '/admin' : ''}/whatsapp/templates`) },
    onError: (error) => toast.error(errorMessage(error)),
  })
  return <Workspace title="Create template" subtitle="WhatsApp templates must be approved by the provider before campaigns can use them."><div className="grid gap-6 lg:grid-cols-2"><Card><CardHeader><CardTitle>Template details</CardTitle></CardHeader><CardContent className="space-y-4"><label className="block space-y-2 text-sm font-medium">Template name<Input value={name} onChange={(event) => setName(event.target.value)} required /></label><label className="block space-y-2 text-sm font-medium">Category<select className="h-10 w-full rounded-md border bg-background px-3" value={category} onChange={(event) => setCategory(event.target.value)}>{['UTILITY', 'MARKETING', 'AUTHENTICATION', 'SERVICE'].map((value) => <option key={value} value={value}>{value}</option>)}</select></label><label className="block space-y-2 text-sm font-medium">Language<Input value={language} onChange={(event) => setLanguage(event.target.value)} placeholder="en" required /></label><label className="block space-y-2 text-sm font-medium">Body<textarea className="min-h-32 w-full rounded-md border bg-background p-3" value={body} onChange={(event) => setBody(event.target.value)} placeholder="Hello {{1}}, your appointment is confirmed for {{2}}." required /></label><Button disabled={!name.trim() || !language.trim() || !body.trim() || mutation.isPending} onClick={() => mutation.mutate()}>{mutation.isPending ? 'Submitting...' : 'Submit template'}</Button></CardContent></Card><Card><CardHeader><CardTitle>WhatsApp preview</CardTitle></CardHeader><CardContent><div className="rounded-lg bg-green-50 p-4 text-sm whitespace-pre-wrap dark:bg-green-950/30">{body || 'Enter template text to preview it.'}</div></CardContent></Card></div></Workspace>
}

export default function WhatsAppPage() { const location = useLocation(); const { user } = useAuthStore(); const admin = user?.roles?.some((role) => ['ADMIN', 'SUPER_ADMIN'].includes(role)) ?? false; const path = location.pathname; if (path.endsWith('/configuration')) return admin ? <Configuration /> : null; if (path.endsWith('/pricing')) return admin ? <Pricing /> : null; if (path.endsWith('/webhooks')) return admin ? <Webhooks /> : null; if (path.endsWith('/automation')) return <Automation />; if (path.endsWith('/usage')) return <Usage />; if (path.endsWith('/settings')) return <SettingsPage />; if (path.endsWith('/campaigns/create') || path.endsWith('/campaigns/new')) return <CampaignWizard />; if (path.endsWith('/templates/create')) return <TemplateCreate />; if (/\/campaigns\/[^/]+$/.test(path)) return <CampaignDetail />; if (/\/messages\/[^/]+$/.test(path)) return <MessageDetail />; if (path.includes('/templates')) return <ListPage kind="templates" admin={admin} />; if (path.includes('/contacts') && admin) return <CapabilityUnavailable title="WhatsApp recipients" message="The backend currently exposes customer contacts only within vendor scope and has no cross-vendor admin contacts endpoint. No vendor-scoped contact data is requested here." />; if (path.includes('/contacts')) return <ListPage kind="contacts" admin={admin} />; if (path.includes('/campaigns')) return <ListPage kind="campaigns" admin={admin} />; if (path.includes('/messages')) return <ListPage kind="messages" admin={admin} />; if (path.includes('/connections')) return <ListPage kind="connections" admin={admin} />; return <Dashboard admin={admin} /> }