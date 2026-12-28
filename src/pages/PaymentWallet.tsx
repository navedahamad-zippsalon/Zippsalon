import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowDownLeft, ArrowUpRight, Wallet } from 'lucide-react'
import { toast } from 'sonner'
import SearchableSelect, { type SearchableOptionPage } from '@/components/filters/SearchableSelect'
import { useBranchAccess, usePermissionContext } from '@/components/PermissionGuard'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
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
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { PaginationControls } from '@/components/ui/pagination-controls'
import { formatWalletAmount } from '@/utils/wallet-currency'
import {
  paymentWalletService,
  type CommissionTransaction,
  type CustomerWallet,
  type CustomerWalletTransaction,
  type FinancialReport,
  type PaymentOverview,
  type PaymentWalletFilters,
  type PaymentWalletLookup,
  type PaymentWalletPage,
  type PaymentWalletPayment,
  type PaymentWalletSettlementSettings,
  type RefundRecord,
  type SettlementHistoryItem,
  type WalletLedger,
  type WalletOverview,
} from '@/services/payment-wallet.service'

type LookupChoice = { id: string; name: string; contact?: string }
type Filters = {
  search: string
  debouncedSearch: string
  startDate: string
  endDate: string
  vendor: LookupChoice | null
  salon: LookupChoice | null
  branch: LookupChoice | null
  customer: LookupChoice | null
  bookingNumber: string
  transactionReference: string
  status: string
  paymentMethod: string
  paymentTransactionType: string
  approvalStatus: string
  settlementStatus: string
  settlementRecordStatus: string
  ledgerStatus: string
  transactionType: string
  walletTransactionType: string
  walletTransactionStatus: string
  refundStatus: string
  customerStatus: string
  page: number
}

const initialFilters: Filters = {
  search: '',
  debouncedSearch: '',
  startDate: '',
  endDate: '',
  vendor: null,
  salon: null,
  branch: null,
  customer: null,
  bookingNumber: '',
  transactionReference: '',
  status: '',
  paymentMethod: '',
  paymentTransactionType: '',
  approvalStatus: '',
  settlementStatus: '',
  settlementRecordStatus: '',
  ledgerStatus: '',
  transactionType: '',
  walletTransactionType: '',
  walletTransactionStatus: '',
  refundStatus: '',
  customerStatus: '',
  page: 1,
}

const hasValidDateRange = (filters: Filters) => !filters.startDate || !filters.endDate || filters.startDate <= filters.endDate

const formatter = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 })
const money = (amount: unknown) => amount === undefined || amount === null ? '—' : formatter.format(Number(amount))
const walletMoney = formatWalletAmount
const dateLabel = (value: unknown) => typeof value === 'string' && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString() : '—'
const text = (value: unknown) => value === undefined || value === null || value === '' ? '—' : Array.isArray(value) ? value.join(', ') || '—' : String(value)
const displayError = (error: unknown) => {
  const response = (error as { response?: { status?: number; data?: { message?: unknown; error?: unknown; errors?: unknown } } })?.response
  const status = response?.status
  const details = response?.data?.message ?? response?.data?.error ?? response?.data?.errors
  const message = typeof details === 'string'
    ? details
    : Array.isArray(details)
      ? details.map((detail) => typeof detail === 'string' ? detail : JSON.stringify(detail)).join(' ')
      : error instanceof Error ? error.message : 'The request failed.'
  const code = (error as { code?: string })?.code
  if (status === 401) return 'Your session has expired. Please sign in again.'
  if (status === 403) return typeof details === 'string' ? message : 'You do not have permission to perform this action.'
  if (status === 400) return `The backend rejected the request (HTTP 400): ${message}`
  if (status === 404) return `The backend endpoint or record was not found${import.meta.env.DEV ? ` (HTTP 404: ${message})` : '.'}`
  if (status === 408) return 'The wallet request timed out. Check your connection and retry.'
  if (status === 422) return `The backend rejected one or more filters (HTTP 422): ${message}`
  if (status === 409 || status && status >= 500) return `${status >= 500 ? `The backend could not complete the request (HTTP ${status})` : 'The transaction could not be updated'}: ${message}`
  if (code === 'ECONNABORTED' || code === 'ETIMEDOUT') return 'The wallet request timed out. Check your connection and retry.'
  if (!response || code === 'ERR_NETWORK') return 'Unable to connect to the wallet service. Check your connection and retry.'
  return message
}

const routeTitles: Record<string, string> = {
  '/payment-wallet/overview': 'Payment Overview',
  '/payments': 'Payments',
  '/payments/transactions': 'Payment Transactions',
  '/refunds': 'Refunds',
  '/customer-wallet': 'Customer Wallet',
  '/booking/commission/dashboard': 'Wallet Overview',
  '/booking/commission/wallet-transactions': 'Wallet Transactions',
  '/booking/commission/summary': 'Booking Commission',
  '/booking/commission/transactions': 'Commission Transactions',
  '/booking/commission/pending-settlement': 'Pending Settlements',
  '/booking/commission/settlements': 'Settlement History',
  '/booking/commission/settlement-settings': 'Settlement Settings',
  '/booking/commission/reports': 'Financial Reports',
}

function useWalletFilters() {
  const { hasAccess: hasBranchAccess } = useBranchAccess()
  const [filters, setFilters] = useState<Filters>(initialFilters)
  useEffect(() => {
    if (hasBranchAccess) return
    setFilters((current) => current.branch ? { ...current, branch: null } : current)
  }, [hasBranchAccess])
  useEffect(() => {
    const timer = window.setTimeout(() => setFilters((current) => current.debouncedSearch === current.search.trim()
      ? current
      : { ...current, debouncedSearch: current.search.trim(), page: 1 }), 350)
    return () => window.clearTimeout(timer)
  }, [filters.search])
  const update = (patch: Partial<Filters>) => setFilters((current) => ({ ...current, ...patch, page: patch.page ?? 1 }))
  const clear = () => setFilters(initialFilters)
  const params = (page = filters.page): PaymentWalletFilters => ({
    page,
    limit: 10,
    sortBy: 'createdAt',
    sortOrder: 'desc',
    ...(filters.debouncedSearch ? { search: filters.debouncedSearch } : {}),
    ...(filters.startDate ? { startDate: new Date(`${filters.startDate}T00:00:00.000Z`).toISOString() } : {}),
    ...(filters.endDate ? { endDate: new Date(`${filters.endDate}T23:59:59.999Z`).toISOString() } : {}),
    ...(filters.vendor ? { vendorName: filters.vendor.name } : {}),
    ...(filters.salon ? { salonName: filters.salon.name } : {}),
    ...(hasBranchAccess && filters.branch ? { branchName: filters.branch.name } : {}),
    ...(filters.customer ? { customerName: filters.customer.name } : {}),
    ...(filters.customer?.contact ? { customerContact: filters.customer.contact } : {}),
    ...(filters.bookingNumber.trim() ? { bookingNumber: filters.bookingNumber.trim() } : {}),
    ...(filters.transactionReference.trim() ? { transactionReference: filters.transactionReference.trim() } : {}),
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.refundStatus ? { refundStatus: filters.refundStatus } : {}),
    ...(filters.paymentMethod ? { paymentMethod: filters.paymentMethod } : {}),
    ...(filters.paymentTransactionType ? { paymentTransactionType: filters.paymentTransactionType } : {}),
    ...(filters.approvalStatus ? { approvalStatus: filters.approvalStatus } : {}),
    ...(filters.settlementStatus ? { settlementStatus: filters.settlementStatus } : {}),
    ...(filters.settlementRecordStatus ? { settlementRecordStatus: filters.settlementRecordStatus } : {}),
    ...(filters.ledgerStatus ? { ledgerStatus: filters.ledgerStatus } : {}),
    ...(filters.transactionType ? { transactionType: filters.transactionType } : {}),
    ...(filters.walletTransactionType ? { walletTransactionType: filters.walletTransactionType } : {}),
    ...(filters.walletTransactionStatus ? { walletTransactionStatus: filters.walletTransactionStatus } : {}),
    ...(filters.customerStatus ? { customerStatus: filters.customerStatus } : {}),
  })
  return { filters, update, clear, params, hasBranchAccess }
}

type FilterMode = 'payments' | 'transactions' | 'refunds' | 'wallet' | 'commission' | 'pending' | 'settlements' | 'customers' | 'customerTransactions' | 'reports' | 'paymentOverview' | 'walletOverview'

function FilterBar({ mode, state }: { mode: FilterMode; state: ReturnType<typeof useWalletFilters> }) {
  const { filters, update, clear, hasBranchAccess } = state
  const [selectedLabels, setSelectedLabels] = useState<Record<string, string>>({})
  const load = (type: 'salons' | 'branches' | 'vendors' | 'customers', salonName?: string) =>
    async (search: string, page: number, signal: AbortSignal): Promise<SearchableOptionPage> => {
      const result = await paymentWalletService.lookup(type, search, page, signal, salonName)
      return {
        items: result.data.map((item: PaymentWalletLookup) => ({
          id: item.id,
          name: item.name || item.label || '',
          ...(type === 'customers' && (item.phone || item.email) ? { description: [item.phone, item.email].filter(Boolean).join(' · '), phone: item.phone, email: item.email } : {}),
        })),
        hasMore: result.pagination.page < result.pagination.totalPages,
        nextPage: result.pagination.page + 1,
      }
    }
  const setChoice = (field: 'vendor' | 'salon' | 'branch' | 'customer', value: string, option?: { id: string; name: string; phone?: string; email?: string }) => {
    update({
      [field]: value && option ? { id: option.id, name: option.name, ...(field === 'customer' ? { contact: option.phone || option.email } : {}) } : null,
      ...(field === 'salon' ? { branch: null } : {}),
    })
    setSelectedLabels((current) => ({
      ...current,
      [field]: value && option ? option.name : '',
      ...(field === 'salon' ? { branch: '' } : {}),
    }))
  }
  const lookup = (type: 'salons' | 'branches' | 'vendors' | 'customers', field: 'vendor' | 'salon' | 'branch' | 'customer', label: string) => (
    <SearchableSelect
      key={`${field}-${filters.salon?.name ?? ''}`}
      label={label}
      value={filters[field]?.id}
      valueLabel={selectedLabels[field]}
      queryKey={['payment-wallet-lookups', type, type === 'branches' ? filters.salon?.name ?? '' : '']}
      loadOptions={load(type, type === 'branches' ? filters.salon?.name : undefined)}
      onChange={(value, option) => setChoice(field, value, option)}
    />
  )
  const showCustomer = ['payments', 'transactions', 'refunds', 'customers'].includes(mode)
  const showSearch = ['payments', 'transactions', 'refunds', 'wallet', 'commission', 'pending', 'settlements', 'customers', 'customerTransactions', 'paymentOverview'].includes(mode)
  const showVendor = !['customers', 'customerTransactions'].includes(mode)
  const showLocation = !['customers', 'customerTransactions'].includes(mode)
  const showBooking = ['payments', 'transactions', 'refunds', 'wallet', 'commission', 'pending'].includes(mode)
  const showReference = ['payments', 'transactions', 'refunds', 'wallet', 'commission', 'settlements', 'customerTransactions'].includes(mode)
  const statusOptions = mode === 'payments' || mode === 'transactions' || mode === 'paymentOverview'
    ? ['PENDING', 'COMPLETED', 'FAILED', 'REFUNDED']
    : mode === 'refunds'
      ? ['PENDING', 'PROCESSED', 'FAILED']
    : mode === 'commission'
      ? ['PENDING', 'APPROVED', 'HELD', 'REJECTED', 'MANUAL_REVIEW']
      : mode === 'settlements'
        ? ['PROCESSING', 'PENDING', 'QUEUED', 'PAID', 'FAILED', 'REVERSED', 'MANUAL_REVIEW']
        : mode === 'wallet'
          ? ['COMPLETED', 'PROCESSING', 'PENDING', 'QUEUED', 'PAID', 'FAILED', 'REVERSED', 'MANUAL_REVIEW']
          : mode === 'customers'
          ? ['ACTIVE', 'INACTIVE']
          : mode === 'customerTransactions'
            ? ['PENDING', 'COMPLETED', 'FAILED', 'REVERSED']
          : []
  const statusField = mode === 'refunds' ? 'refundStatus'
    : mode === 'customerTransactions' ? 'walletTransactionStatus'
    : mode === 'commission' ? 'approvalStatus'
    : mode === 'settlements' ? 'settlementRecordStatus'
      : mode === 'wallet' ? 'ledgerStatus'
        : mode === 'customers' ? 'customerStatus' : 'status'

  return <section className="space-y-3 rounded-lg border bg-card p-4" aria-label="Payment and wallet filters">
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {showSearch && <div className="space-y-1"><Label htmlFor="pwallet-search">Search</Label><Input id="pwallet-search" value={filters.search} onChange={(event) => update({ search: event.target.value })} placeholder="Search names, references, booking number, email or mobile" /></div>}
      <div className="space-y-1"><Label htmlFor="pwallet-from">From</Label><Input id="pwallet-from" type="date" value={filters.startDate} onChange={(event) => update({ startDate: event.target.value })} /></div>
      <div className="space-y-1"><Label htmlFor="pwallet-to">To</Label><Input id="pwallet-to" type="date" value={filters.endDate} onChange={(event) => update({ endDate: event.target.value })} /></div>
      {showVendor && lookup('vendors', 'vendor', 'Vendor')}
      {showLocation && lookup('salons', 'salon', 'Salon')}
      {showLocation && hasBranchAccess && lookup('branches', 'branch', 'Branch')}
      {showCustomer && lookup('customers', 'customer', 'Customer')}
      {showBooking && <div className="space-y-1"><Label htmlFor="pwallet-booking">Booking Number</Label><Input id="pwallet-booking" value={filters.bookingNumber} onChange={(event) => update({ bookingNumber: event.target.value })} placeholder="BOOK-2026-000123" /></div>}
      {showReference && <div className="space-y-1"><Label htmlFor="pwallet-reference">{mode === 'settlements' ? 'Settlement Reference' : mode === 'wallet' || mode === 'customerTransactions' ? 'Transaction Reference' : mode === 'refunds' ? 'Refund / Payment Reference' : 'Payment / Transaction Reference'}</Label><Input id="pwallet-reference" value={filters.transactionReference} onChange={(event) => update({ transactionReference: event.target.value })} /></div>}
      {mode === 'payments' || mode === 'transactions' || mode === 'paymentOverview' ? <div className="space-y-1"><Label htmlFor="pwallet-method">Payment Method</Label><select id="pwallet-method" className="h-9 w-full rounded-md border bg-background px-3 text-sm" value={filters.paymentMethod} onChange={(event) => update({ paymentMethod: event.target.value })}><option value="">All methods</option>{['CASH', 'UPI', 'CARD', 'OTHER', 'RAZORPAY'].map((item) => <option key={item} value={item}>{item}</option>)}</select></div> : null}
      {mode === 'transactions' ? <div className="space-y-1"><Label htmlFor="pwallet-transaction-type">Transaction Type</Label><select id="pwallet-transaction-type" className="h-9 w-full rounded-md border bg-background px-3 text-sm" value={filters.paymentTransactionType} onChange={(event) => update({ paymentTransactionType: event.target.value })}><option value="">All types</option><option value="PAYMENT">Payment</option></select></div> : null}
      {mode === 'reports' ? <div className="space-y-1"><Label htmlFor="pwallet-report-payment-status">Payment Status</Label><select id="pwallet-report-payment-status" className="h-9 w-full rounded-md border bg-background px-3 text-sm" value={filters.status} onChange={(event) => update({ status: event.target.value })}><option value="">All statuses</option>{['PENDING', 'COMPLETED', 'FAILED', 'REFUNDED'].map((item) => <option key={item}>{item}</option>)}</select></div> : null}
      {mode === 'reports' ? <div className="space-y-1"><Label htmlFor="pwallet-report-settlement-status">Settlement Status</Label><select id="pwallet-report-settlement-status" className="h-9 w-full rounded-md border bg-background px-3 text-sm" value={filters.settlementStatus} onChange={(event) => update({ settlementStatus: event.target.value })}><option value="">All statuses</option>{['NOT_READY', 'ELIGIBLE', 'PROCESSING', 'PAID', 'FAILED', 'REVERSED', 'MANUAL_REVIEW'].map((item) => <option key={item}>{item}</option>)}</select></div> : null}
      {mode === 'commission' ? <div className="space-y-1"><Label htmlFor="pwallet-settlement-status">Settlement Status</Label><select id="pwallet-settlement-status" className="h-9 w-full rounded-md border bg-background px-3 text-sm" value={filters.settlementStatus} onChange={(event) => update({ settlementStatus: event.target.value })}><option value="">All statuses</option>{['NOT_READY', 'ELIGIBLE', 'PROCESSING', 'PAID', 'FAILED', 'REVERSED', 'MANUAL_REVIEW'].map((item) => <option key={item}>{item}</option>)}</select></div> : null}
      {mode === 'wallet' ? <div className="space-y-1"><Label htmlFor="pwallet-type">Transaction Type</Label><Input id="pwallet-type" value={filters.transactionType} onChange={(event) => update({ transactionType: event.target.value })} placeholder="e.g. COMMISSION_DEBIT" /></div> : null}
      {mode === 'customerTransactions' ? <div className="space-y-1"><Label htmlFor="pwallet-customer-transaction-type">Transaction Type</Label><select id="pwallet-customer-transaction-type" className="h-9 w-full rounded-md border bg-background px-3 text-sm" value={filters.walletTransactionType} onChange={(event) => update({ walletTransactionType: event.target.value })}><option value="">All types</option>{['CREDIT', 'DEBIT', 'REFUND', 'REFERRAL_REWARD', 'PROMOTIONAL_REWARD', 'BOOKING_ADJUSTMENT'].map((item) => <option key={item}>{item}</option>)}</select></div> : null}
      {statusOptions.length > 0 && <div className="space-y-1"><Label htmlFor="pwallet-status">Status</Label><select id="pwallet-status" className="h-9 w-full rounded-md border bg-background px-3 text-sm" value={filters[statusField]} onChange={(event) => update({ [statusField]: event.target.value })}><option value="">All statuses</option>{statusOptions.map((item) => <option key={item} value={item}>{item.replaceAll('_', ' ')}</option>)}</select></div>}
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
        {filters.vendor && <FilterChip label="Vendor" value={filters.vendor.name} />}
        {filters.salon && <FilterChip label="Salon" value={filters.salon.name} />}
        {hasBranchAccess && filters.branch && <FilterChip label="Branch" value={filters.branch.name} />}
        {filters.customer && <FilterChip label="Customer" value={filters.customer.name} />}
          {filters.bookingNumber && <FilterChip label="Booking" value={filters.bookingNumber} />}
          {filters.transactionReference && <FilterChip label="Reference" value={filters.transactionReference} />}
          {filters.status && <FilterChip label="Status" value={filters.status.replaceAll('_', ' ')} />}
              {filters.refundStatus && <FilterChip label="Status" value={filters.refundStatus.replaceAll('_', ' ')} />}
          {filters.approvalStatus && <FilterChip label="Approval" value={filters.approvalStatus.replaceAll('_', ' ')} />}
          {filters.settlementStatus && <FilterChip label="Settlement" value={filters.settlementStatus.replaceAll('_', ' ')} />}
        {filters.startDate && <FilterChip label="From" value={filters.startDate} />}
        {filters.endDate && <FilterChip label="To" value={filters.endDate} />}
      </div>
      <Button type="button" variant="outline" size="sm" onClick={() => { clear(); setSelectedLabels({}) }}>Clear All</Button>
    </div>
  </section>
}

function FilterChip({ label, value }: { label: string; value: string }) {
  return <span className="rounded-full border px-2.5 py-1">{label}: {value}</span>
}

function PageHeader({ title }: { title: string }) {
  return <header><h1 className="text-2xl font-semibold tracking-tight">{title}</h1></header>
}

function RequestState({ loading, error, endpoint, retry }: { loading: boolean; error?: unknown; endpoint: string; retry: () => void }) {
  if (loading) return <div role="status" className="rounded-lg border p-8 text-center text-sm text-muted-foreground">Loading financial data…</div>
  if (error) return <div role="alert" className="space-y-3 rounded-lg border border-destructive/40 p-6">
    <p className="text-sm text-destructive">{displayError(error)}</p>
    {import.meta.env.DEV && <p className="break-all font-mono text-xs text-muted-foreground">Endpoint: {endpoint}</p>}
    <Button variant="outline" onClick={retry}>Retry</Button>
  </div>
  return null
}

function ValueCard({ label, value, format = 'money' }: { label: string; value: unknown; format?: 'money' | 'wallet-money' | 'number' | 'text' }) {
  const shown = format === 'wallet-money'
    ? walletMoney(value)
    : value === undefined || value === null
      ? '—'
      : format === 'number'
        ? Number(value).toLocaleString()
        : format === 'text' ? String(value) : money(value)
  return <Card><CardContent className="p-4"><div className="flex items-center justify-between gap-2"><p className="text-sm text-muted-foreground">{label}</p>{format === 'wallet-money' && <Wallet aria-hidden="true" className="h-4 w-4 text-primary" />}</div><p className="mt-2 text-xl font-semibold tabular-nums">{shown}</p></CardContent></Card>
}

function DataTable<T>({ rows, columns, empty = 'No records found', actions }: {
  rows: T[]
  columns: Array<{ label: string; value: (row: T) => unknown; money?: boolean; walletMoney?: boolean; date?: boolean; direction?: boolean }>
  empty?: string
  actions?: (row: T) => React.ReactNode
}) {
  const { hasAccess: hasBranchAccess } = useBranchAccess()
  const visibleColumns = hasBranchAccess ? columns : columns.filter((column) => column.label !== 'Branch')
  if (!rows.length) return <div className="rounded-lg border border-dashed p-10 text-center text-sm text-muted-foreground">{empty}</div>
  return <div className="overflow-x-auto rounded-lg border"><table className="w-full min-w-[900px] text-left text-sm">
    <thead className="bg-muted/60 text-xs uppercase text-muted-foreground"><tr>{visibleColumns.map((column) => <th key={column.label} className="p-3">{column.label}</th>)}{actions && <th className="p-3">Actions</th>}</tr></thead>
    <tbody className="divide-y">{rows.map((row, index) => <tr key={String((row as { id?: string }).id ?? index)}>{visibleColumns.map((column) => {
      const value = column.value(row)
      const direction = column.direction ? text(value) : ''
      return <td key={column.label} className="max-w-64 break-words p-3">{column.direction
        ? <span className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-medium ${direction === 'Credit' ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400' : direction === 'Debit' ? 'bg-destructive/10 text-destructive' : 'bg-muted text-muted-foreground'}`}>
          {direction === 'Credit' ? <ArrowDownLeft className="h-3.5 w-3.5" /> : direction === 'Debit' ? <ArrowUpRight className="h-3.5 w-3.5" /> : null}
          {direction}
        </span>
        : column.walletMoney ? walletMoney(value) : column.money ? money(value) : column.date ? dateLabel(value) : text(value)}</td>
    })}{actions && <td className="p-3">{actions(row)}</td>}</tr>)}</tbody>
  </table></div>
}

function TableSkeleton() {
  return <div role="status" aria-label="Loading transactions" className="space-y-2 rounded-lg border p-4">
    {Array.from({ length: 4 }, (_, row) => <div key={row} className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
      {Array.from({ length: 6 }, (_, cell) => <div key={cell} className="h-5 animate-pulse rounded bg-muted" />)}
    </div>)}
  </div>
}

function PagedList<T>({ page, onPage, query, endpoint, columns, actions, empty }: {
  page: number
  onPage: (page: number) => void
  query: { data?: PaymentWalletPage<T>; isLoading: boolean; isFetching: boolean; error: unknown; isError: boolean; refetch: () => Promise<unknown> }
  endpoint: string
  columns: Array<{ label: string; value: (row: T) => unknown; money?: boolean; walletMoney?: boolean; date?: boolean; direction?: boolean }>
  actions?: (row: T) => React.ReactNode
  empty?: string
}) {
  if (query.isError) return <RequestState loading={false} error={query.error} endpoint={endpoint} retry={() => void query.refetch()} />
  if (query.isLoading) return <TableSkeleton />
  const rows = query.data?.data ?? query.data?.items ?? []
  return <div className="space-y-3" aria-busy={query.isFetching}>
    {query.isFetching && <p role="status" className="text-xs text-muted-foreground">Updating results…</p>}
    <DataTable rows={rows} columns={columns} actions={actions} empty={empty} />
    {query.data?.pagination && query.data.pagination.totalPages > 1 && <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
      <span>{query.data.pagination.total.toLocaleString()} records</span>
      <PaginationControls page={page} pages={query.data.pagination.totalPages} setPage={onPage} isFetching={query.isFetching} pageWindow={3} />
    </div>}
  </div>
}

function ListPage<T>({ mode, endpoint, load, columns, actions, empty }: {
  mode: FilterMode
  endpoint: string
  load: (filters: PaymentWalletFilters, signal: AbortSignal) => Promise<PaymentWalletPage<T>>
  columns: Array<{ label: string; value: (row: T) => unknown; money?: boolean; walletMoney?: boolean; date?: boolean; direction?: boolean }>
  actions?: (row: T) => React.ReactNode
  empty?: string
}) {
  const state = useWalletFilters()
  const { filters, params, update } = state
  const request = params()
  const query = useQuery({
    queryKey: ['payment-wallet', endpoint, request],
    queryFn: ({ signal }) => load(request, signal),
    enabled: hasValidDateRange(filters),
    staleTime: 15_000,
    retry: 1,
    placeholderData: (previous) => previous,
  })
  const path = useLocation().pathname
  const endpointPath = `/api/v1/admin/payment-wallet${endpoint}`
  return <div className="space-y-5">
    <PageHeader title={routeTitles[path] ?? 'Payment & Wallet'} />
    <FilterBar mode={mode} state={state} />
    {!hasValidDateRange(filters)
      ? <p role="alert" className="text-sm text-destructive">The start date must be on or before the end date.</p>
      : <PagedList page={filters.page} onPage={(page) => update({ page })} query={query} endpoint={endpointPath} columns={columns} actions={actions} empty={empty} />}
  </div>
}

function useSummaryQuery<T>(endpoint: string, filters: PaymentWalletFilters, load: (filters: PaymentWalletFilters, signal: AbortSignal) => Promise<T>, enabled = true) {
  return useQuery({
    queryKey: ['payment-wallet', endpoint, filters],
    queryFn: ({ signal }) => load(filters, signal),
    enabled,
    staleTime: 15_000,
    retry: 1,
  })
}

function SummaryPage<T>({ mode, endpoint, load, cards }: {
  mode: FilterMode
  endpoint: string
  load: (filters: PaymentWalletFilters, signal: AbortSignal) => Promise<T>
  cards: (data: T) => Array<{ label: string; value: unknown; format?: 'money' | 'wallet-money' | 'number' | 'text' }>
}) {
  const state = useWalletFilters()
  const { params, filters } = state
  const request = params(1)
  const query = useSummaryQuery(endpoint, request, load, hasValidDateRange(filters))
  const path = useLocation().pathname
  const title = routeTitles[path] ?? 'Payment & Wallet'
  return <div className="space-y-5">
    <PageHeader title={title} />
    <FilterBar mode={mode} state={state} />
    {!hasValidDateRange(filters)
      ? <p role="alert" className="text-sm text-destructive">The start date must be on or before the end date.</p>
      : query.isError ? <RequestState loading={false} error={query.error} endpoint={`/api/v1/admin/payment-wallet${endpoint}`} retry={() => void query.refetch()} /> : query.isLoading ? <RequestState loading endpoint={`/api/v1/admin/payment-wallet${endpoint}`} retry={() => undefined} /> : query.data && <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-busy={query.isFetching}>
      {cards(query.data).map((card) => <ValueCard key={card.label} {...card} />)}
    </section>}
  </div>
}

function PaymentOverviewPage() {
  return <SummaryPage<PaymentOverview>
    mode="paymentOverview" endpoint="/overview" load={paymentWalletService.overview}
    cards={(data) => [
      { label: 'Total Payments', value: data.totalPayments, format: 'number' },
      { label: "Today's Payments", value: data.todayRevenue },
      { label: 'Successful', value: data.successfulPayments?.amount },
      { label: 'Successful Count', value: data.successfulPayments?.count, format: 'number' },
      { label: 'Pending', value: data.pendingPayments?.amount },
      { label: 'Pending Count', value: data.pendingPayments?.count, format: 'number' },
      { label: 'Failed', value: data.failedPayments?.amount },
      { label: 'Failed Count', value: data.failedPayments?.count, format: 'number' },
      { label: 'Refunded', value: data.refundedPayments?.amount },
      { label: 'Refunded Count', value: data.refundedPayments?.count, format: 'number' },
    ]}
  />
}

function WalletOverviewPage() {
  return <>
    <SummaryPage<WalletOverview>
      mode="walletOverview" endpoint="/wallet/overview" load={paymentWalletService.walletOverview}
      cards={(data) => [
        { label: 'Current Wallet Balance', value: data.totalWallet, format: 'wallet-money' },
        { label: 'Pending Wallet', value: data.pendingWallet, format: 'wallet-money' },
        { label: 'Available Balance', value: data.availableWallet, format: 'wallet-money' },
        { label: 'Processing Wallet', value: data.processingWallet, format: 'wallet-money' },
        { label: 'Total Credit', value: data.totalEarned, format: 'wallet-money' },
        { label: 'Total Commission', value: data.totalCommission, format: 'wallet-money' },
        { label: 'Vendor Payable', value: data.totalVendorPayable, format: 'wallet-money' },
        { label: 'Total Settled', value: data.settledWallet, format: 'wallet-money' },
        { label: 'Transactions', value: data.transactionCount, format: 'number' },
      ]}
    />
    <WalletRecentTransactions />
  </>
}

function walletDirection(type: string, direction?: string | null) {
  const value = (direction || type).toUpperCase()
  if (value.includes('CREDIT')) return 'Credit'
  if (value.includes('DEBIT')) return 'Debit'
  return type
}

const recentWalletColumns = [
  { label: 'Transaction ID', value: (row: WalletLedger) => row.transactionReference },
  { label: 'Date and Time', value: (row: WalletLedger) => row.createdAt, date: true },
  { label: 'Description', value: (row: WalletLedger) => row.description || row.type || 'Wallet transaction' },
  { label: 'Credit / Debit', value: (row: WalletLedger) => walletDirection(row.type, row.direction), direction: true },
  { label: 'Amount', value: (row: WalletLedger) => row.amount, walletMoney: true },
  { label: 'Payment Method', value: (row: WalletLedger) => row.paymentMethod },
  { label: 'Status', value: (row: WalletLedger) => row.status },
  { label: 'Updated Balance', value: (row: WalletLedger) => row.balanceAfter, walletMoney: true },
]

function WalletRecentTransactions() {
  const query = useQuery({
    queryKey: ['payment-wallet', '/wallet/transactions', 'recent'],
    queryFn: ({ signal }) => paymentWalletService.walletTransactions({
      page: 1,
      limit: 5,
      sortBy: 'createdAt',
      sortOrder: 'desc',
    }, signal),
    staleTime: 15_000,
    retry: 1,
  })
  return <section className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div><h2 className="text-lg font-semibold">Recent Wallet Transactions</h2><p className="text-sm text-muted-foreground">Latest activity reported by the wallet ledger.</p></div>
      <Link className="text-sm font-medium text-primary hover:underline" to="/booking/commission/wallet-transactions">View transaction history</Link>
    </div>
    {query.isError
      ? <RequestState loading={false} error={query.error} endpoint="/api/v1/admin/payment-wallet/wallet/transactions" retry={() => void query.refetch()} />
      : query.isLoading
        ? <TableSkeleton />
        : <DataTable rows={query.data?.data ?? query.data?.items ?? []} columns={recentWalletColumns} empty="No wallet transactions yet." />}
  </section>
}

const paymentColumns = [
  { label: 'Payment Reference', value: (row: PaymentWalletPayment) => row.paymentReference || row.transactionReference },
  { label: 'Transaction Reference', value: (row: PaymentWalletPayment) => row.transactionReference },
  { label: 'Booking Number', value: (row: PaymentWalletPayment) => row.bookingNumber },
  { label: 'Customer', value: (row: PaymentWalletPayment) => `${row.customerName}${row.customerMobile ? ` · ${row.customerMobile}` : ''}` },
  { label: 'Vendor', value: (row: PaymentWalletPayment) => row.vendorName },
  { label: 'Salon', value: (row: PaymentWalletPayment) => row.salonName },
  { label: 'Branch', value: (row: PaymentWalletPayment) => row.branchName },
  { label: 'Amount', value: (row: PaymentWalletPayment) => row.amount, money: true },
  { label: 'Gateway', value: (row: PaymentWalletPayment) => row.gateway },
  { label: 'Transaction Type', value: (row: PaymentWalletPayment) => row.transactionType },
  { label: 'Payment Method', value: (row: PaymentWalletPayment) => row.paymentMethod },
  { label: 'Status', value: (row: PaymentWalletPayment) => row.status },
  { label: 'Created Date', value: (row: PaymentWalletPayment) => row.createdAt, date: true },
  { label: 'Successful Date', value: (row: PaymentWalletPayment) => row.completedAt, date: true },
]

function PaymentsPage({ endpoint, mode }: { endpoint: string; mode: 'payments' | 'transactions' }) {
  const load = mode === 'payments' ? paymentWalletService.payments : paymentWalletService.paymentTransactions
  const columns = mode === 'transactions'
    ? paymentColumns.filter((column) => column.label !== 'Payment Reference')
    : paymentColumns.filter((column) => column.label !== 'Transaction Reference')
  const actions = mode === 'payments' ? (row: PaymentWalletPayment) => <Link className="text-primary hover:underline" to={`/payments/${encodeURIComponent(row.transactionReference)}`}>View</Link> : undefined
  return <ListPage mode={mode} endpoint={endpoint} load={load} columns={columns} actions={actions} empty={mode === 'transactions' ? 'No payment transactions found.' : 'No payments found.'} />
}

const refundColumns = [
  { label: 'Refund Reference', value: (row: RefundRecord) => row.refundReference },
  { label: 'Payment Reference', value: (row: RefundRecord) => row.paymentReference },
  { label: 'Booking Number', value: (row: RefundRecord) => row.bookingNumber },
  { label: 'Customer', value: (row: RefundRecord) => row.customerName },
  { label: 'Vendor', value: (row: RefundRecord) => row.vendorName },
  { label: 'Salon', value: (row: RefundRecord) => row.salonName },
  { label: 'Branch', value: (row: RefundRecord) => row.branchName },
  { label: 'Original Amount', value: (row: RefundRecord) => row.paymentAmount, walletMoney: true },
  { label: 'Refund Amount', value: (row: RefundRecord) => row.refundAmount, walletMoney: true },
  { label: 'Reason', value: (row: RefundRecord) => row.reason },
  { label: 'Record Type', value: (row: RefundRecord) => row.developmentRecord ? 'Development test' : 'Live' },
  { label: 'Status', value: (row: RefundRecord) => row.status },
  { label: 'Created Date', value: (row: RefundRecord) => row.createdAt, date: true },
  { label: 'Processed Date', value: (row: RefundRecord) => row.processedAt, date: true },
]

function RefundCreatePanel() {
  const { hasPermission } = usePermissionContext()
  const queryClient = useQueryClient()
  const [paymentReference, setPaymentReference] = useState('')
  const [amount, setAmount] = useState('')
  const [reason, setReason] = useState('')
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID())
  const [confirmOpen, setConfirmOpen] = useState(false)
  const mutation = useMutation({
    mutationFn: () => {
      const parsedAmount = amount.trim() ? Number(amount) : undefined
      if (parsedAmount !== undefined && (!Number.isFinite(parsedAmount) || parsedAmount <= 0)) {
        throw new Error('Enter a valid refund amount greater than zero.')
      }
      return paymentWalletService.createRefund({
        paymentReference: paymentReference.trim(),
        ...(parsedAmount !== undefined ? { amount: parsedAmount } : {}),
        reason: reason.trim(),
        idempotencyKey,
      })
    },
    onSuccess: async (refund) => {
      toast.success(`Refund request ${refund.refundReference} submitted.`)
      setConfirmOpen(false)
      setPaymentReference('')
      setAmount('')
      setReason('')
      setIdempotencyKey(crypto.randomUUID())
      await queryClient.invalidateQueries({ queryKey: ['payment-wallet'] })
      await queryClient.invalidateQueries({ queryKey: ['booking-finance'] })
    },
    onError: (error) => toast.error(displayError(error)),
  })
  if (!hasPermission('payment-wallet.refunds.create')) return null
  return <>
    <form className="grid gap-3 rounded-lg border bg-card p-4 sm:grid-cols-2 lg:grid-cols-4" onSubmit={(event) => { event.preventDefault(); setConfirmOpen(true) }}>
      <div className="space-y-1"><Label htmlFor="refund-payment-reference">Payment Reference</Label><Input id="refund-payment-reference" required maxLength={200} value={paymentReference} onChange={(event) => setPaymentReference(event.target.value)} /></div>
      <div className="space-y-1"><Label htmlFor="refund-amount">Refund Amount (optional)</Label><Input id="refund-amount" type="number" min="0.01" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="Full remaining amount" /></div>
      <div className="space-y-1"><Label htmlFor="refund-reason">Reason</Label><Input id="refund-reason" required minLength={3} maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} /></div>
      <Button className="self-end" type="submit" disabled={mutation.isPending}>Request refund</Button>
    </form>
    <AlertDialog open={confirmOpen} onOpenChange={(open) => !mutation.isPending && setConfirmOpen(open)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Submit this refund?</AlertDialogTitle>
          <AlertDialogDescription>
            This sends a refund request to the payment gateway. Confirm the reference and amount before continuing.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={mutation.isPending}>Cancel</AlertDialogCancel>
          <AlertDialogAction disabled={mutation.isPending} onClick={(event) => { event.preventDefault(); mutation.mutate() }}>
            {mutation.isPending ? 'Submitting…' : 'Confirm refund'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </>
}

function RefundsPage() {
  const actions = (row: RefundRecord) => <Link className="text-primary hover:underline" to={`/refunds/${encodeURIComponent(row.refundReference)}`}>View</Link>
  return <div className="space-y-4">
    <RefundCreatePanel />
    <ListPage mode="refunds" endpoint="/refunds" load={paymentWalletService.refunds} columns={refundColumns} actions={actions} empty="No refunds found." />
  </div>
}

function RefundDetailsPage({ reference }: { reference: string }) {
  const { hasAccess: hasBranchAccess } = useBranchAccess()
  const query = useQuery({
    queryKey: ['payment-wallet', 'refund', reference],
    queryFn: ({ signal }) => paymentWalletService.refund(reference, signal),
    retry: 1,
  })
  const row = query.data
  const fields: Array<[string, unknown, boolean?]> = row ? [
    ['Refund Reference', row.refundReference],
    ['Payment Reference', row.paymentReference],
    ['Booking Number', row.bookingNumber],
    ['Customer', row.customerName],
    ['Mobile', row.customerMobile],
    ['Email', row.customerEmail],
    ['Vendor', row.vendorName],
    ['Salon', row.salonName],
    ...(hasBranchAccess ? [['Branch', row.branchName] as [string, unknown]] : []),
    ['Original Amount', row.paymentAmount, true],
    ['Refund Amount', row.refundAmount, true],
    ['Gateway', row.gateway],
    ['Gateway Refund Reference', row.gatewayRefundId],
    ['Reason', row.reason],
    ['Record Type', row.developmentRecord ? 'Development test' : 'Live'],
    ['Status', row.status],
    ['Failure Reason', row.failureReason],
    ['Created Date', row.createdAt],
    ['Processed Date', row.processedAt],
  ] : []
  return <div className="space-y-5">
    <div className="flex items-center justify-between gap-3"><PageHeader title="Refund Details" /><Link className="text-sm text-primary hover:underline" to="/refunds">Back to Refunds</Link></div>
    {query.isError ? <RequestState loading={false} error={query.error} endpoint={`/api/v1/admin/payment-wallet/refunds/${encodeURIComponent(reference)}`} retry={() => void query.refetch()} /> : query.isLoading ? <RequestState loading endpoint={`/api/v1/admin/payment-wallet/refunds/${encodeURIComponent(reference)}`} retry={() => undefined} /> : row && <Card><CardContent className="grid gap-4 p-6 sm:grid-cols-2 lg:grid-cols-3">
      {fields.map(([label, value, isMoney]) => <div key={label}><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 break-words font-medium">{isMoney ? walletMoney(value) : text(value)}</p></div>)}
    </CardContent></Card>}
  </div>
}

function CustomerWalletPage() {
  const columns = [
    { label: 'Customer', value: (row: CustomerWallet) => row.customerName },
    { label: 'Mobile', value: (row: CustomerWallet) => row.mobile },
    { label: 'Email', value: (row: CustomerWallet) => row.email },
    { label: 'Wallet Balance', value: (row: CustomerWallet) => row.balance, walletMoney: true },
    { label: 'Total Credit', value: (row: CustomerWallet) => row.totalCredit, walletMoney: true },
    { label: 'Total Debit', value: (row: CustomerWallet) => row.totalDebit, walletMoney: true },
    { label: 'Last Transaction', value: (row: CustomerWallet) => row.lastTransaction ? `${row.lastTransaction.type} · ${dateLabel(row.lastTransaction.createdAt)}` : '—' },
    { label: 'Status', value: (row: CustomerWallet) => row.status },
  ]
  const actions = (row: CustomerWallet) => <Link className="text-primary hover:underline" to={`/customer-wallet/${encodeURIComponent(row.customerId)}`}>View</Link>
  return <ListPage mode="customers" endpoint="/customer-wallets" load={paymentWalletService.customerWallets} columns={columns} actions={actions} empty="No customer wallets found." />
}

function CustomerWalletDetailsPage({ customerId }: { customerId: string }) {
  const state = useWalletFilters()
  const { filters, params, update } = state
  const request = { ...params(), customerId }
  const walletQuery = useQuery({
    queryKey: ['payment-wallet', 'customer-wallet', customerId],
    queryFn: ({ signal }) => paymentWalletService.customerWallet(customerId, signal),
    retry: 1,
  })
  const transactionsQuery = useQuery({
    queryKey: ['payment-wallet', '/customer-wallet-transactions', request],
    queryFn: ({ signal }) => paymentWalletService.customerWalletTransactions(customerId, request, signal),
    enabled: hasValidDateRange(filters),
    retry: 1,
    placeholderData: (previous) => previous,
  })
  const wallet = walletQuery.data
  const columns = [
    { label: 'Transaction Reference', value: (row: CustomerWalletTransaction) => row.transactionReference },
    { label: 'Booking Number', value: (row: CustomerWalletTransaction) => row.bookingNumber },
    { label: 'Type', value: (row: CustomerWalletTransaction) => row.type },
    { label: 'Credit / Debit', value: (row: CustomerWalletTransaction) => walletDirection(row.type, row.direction), direction: true },
    { label: 'Amount', value: (row: CustomerWalletTransaction) => row.amount, walletMoney: true },
    { label: 'Status', value: (row: CustomerWalletTransaction) => row.status },
    { label: 'Description', value: (row: CustomerWalletTransaction) => row.description || row.type || 'Wallet transaction' },
    { label: 'Payment Method', value: (row: CustomerWalletTransaction) => row.paymentMethod },
    { label: 'Updated Balance', value: (row: CustomerWalletTransaction) => row.balanceAfter, walletMoney: true },
    { label: 'Date', value: (row: CustomerWalletTransaction) => row.createdAt, date: true },
  ]
  return <div className="space-y-5">
    <div className="flex items-center justify-between gap-3">
      <PageHeader title={wallet?.customerName ? `${wallet.customerName} Wallet` : 'Customer Wallet Details'} />
      <Link className="text-sm text-primary hover:underline" to="/customer-wallet">Back to Customer Wallets</Link>
    </div>
    {walletQuery.isError ? <RequestState loading={false} error={walletQuery.error} endpoint={`/api/v1/admin/payment-wallet/customer-wallets/${customerId}`} retry={() => void walletQuery.refetch()} /> : walletQuery.isLoading ? <RequestState loading endpoint={`/api/v1/admin/payment-wallet/customer-wallets/${customerId}`} retry={() => undefined} /> : wallet && <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <ValueCard label="Wallet Balance" value={wallet.balance} format="wallet-money" />
      <ValueCard label="Total Credit" value={wallet.totalCredit} format="wallet-money" />
      <ValueCard label="Total Debit" value={wallet.totalDebit} format="wallet-money" />
      <ValueCard label="Status" value={wallet.status} format="text" />
      <ValueCard label="Customer" value={wallet.customerName} format="text" />
      <ValueCard label="Mobile" value={wallet.mobile} format="text" />
      <ValueCard label="Email" value={wallet.email} format="text" />
    </section>}
    <FilterBar mode="customerTransactions" state={state} />
    {!hasValidDateRange(filters)
      ? <p role="alert" className="text-sm text-destructive">The start date must be on or before the end date.</p>
      : <PagedList page={filters.page} onPage={(page) => update({ page })} query={transactionsQuery} endpoint={`/api/v1/admin/payment-wallet/customer-wallets/${customerId}/transactions`} columns={columns} empty="No customer wallet transactions found." />}
  </div>
}

const ledgerColumns = [
  { label: 'Transaction Reference', value: (row: WalletLedger) => row.transactionReference },
  { label: 'Booking Number', value: (row: WalletLedger) => row.bookingNumber },
  { label: 'Vendor', value: (row: WalletLedger) => row.vendorName },
  { label: 'Salon', value: (row: WalletLedger) => row.salonName },
  { label: 'Branch', value: (row: WalletLedger) => row.branchName },
  { label: 'Description', value: (row: WalletLedger) => row.description || row.type || 'Wallet transaction' },
  { label: 'Transaction Type', value: (row: WalletLedger) => row.type },
  { label: 'Credit / Debit', value: (row: WalletLedger) => walletDirection(row.type, row.direction), direction: true },
  { label: 'Amount', value: (row: WalletLedger) => row.amount, walletMoney: true },
  { label: 'Balance Before', value: (row: WalletLedger) => row.balanceBefore, walletMoney: true },
  { label: 'Balance After', value: (row: WalletLedger) => row.balanceAfter, walletMoney: true },
  { label: 'Payment Method', value: (row: WalletLedger) => row.paymentMethod },
  { label: 'Status', value: (row: WalletLedger) => row.status },
  { label: 'Date', value: (row: WalletLedger) => row.createdAt, date: true },
]

const commissionColumns = [
  { label: 'Commission Reference', value: (row: CommissionTransaction) => row.commissionReference },
  { label: 'Booking Number', value: (row: CommissionTransaction) => row.bookingNumber },
  { label: 'Vendor', value: (row: CommissionTransaction) => row.vendorName },
  { label: 'Salon', value: (row: CommissionTransaction) => row.salonName },
  { label: 'Branch', value: (row: CommissionTransaction) => row.branchName },
  { label: 'Booking Amount', value: (row: CommissionTransaction) => row.bookingAmount, walletMoney: true },
  { label: 'Commission Rate', value: (row: CommissionTransaction) => row.commissionRate == null ? '—' : `${row.commissionRate}%` },
  { label: 'Commission Amount', value: (row: CommissionTransaction) => row.commissionAmount, walletMoney: true },
  { label: 'Vendor Payable', value: (row: CommissionTransaction) => row.vendorPayable, walletMoney: true },
  { label: 'Approval Status', value: (row: CommissionTransaction) => row.approvalStatus },
  { label: 'Settlement Status', value: (row: CommissionTransaction) => row.settlementStatus },
  { label: 'Date', value: (row: CommissionTransaction) => row.createdAt, date: true },
]

function CommissionOverviewPage() {
  const state = useWalletFilters()
  const query = useSummaryQuery('/reports', state.params(1), paymentWalletService.financialReport, hasValidDateRange(state.filters))
  const data = query.data
  const path = useLocation().pathname
  return <div className="space-y-5">
    <PageHeader title={routeTitles[path] ?? 'Booking Commission'} />
    <FilterBar mode="reports" state={state} />
    {!hasValidDateRange(state.filters) ? <p role="alert" className="text-sm text-destructive">The start date must be on or before the end date.</p> : query.isError ? <RequestState loading={false} error={query.error} endpoint="/api/v1/admin/payment-wallet/reports" retry={() => void query.refetch()} /> : query.isLoading ? <RequestState loading endpoint="/api/v1/admin/payment-wallet/reports" retry={() => undefined} /> : data && <>
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          ['Booking Revenue', data.bookingRevenue, false],
          ['Total Commission', data.commission, false],
          ['Vendor Payable', data.vendorPayable, false],
          ['Pending Wallet', data.wallet?.pending, true],
          ['Available Wallet', data.wallet?.available, true],
          ['Settlement', data.settlement, true],
          ['Total Settled', data.wallet?.settled, true],
        ].map(([label, value, isWallet]) => <ValueCard key={String(label)} label={String(label)} value={value} format={isWallet ? 'wallet-money' : 'money'} />)}
      </section>
    </>}
  </div>
}

function useActionMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (action: () => Promise<unknown>) => action(),
    onSuccess: async () => {
      toast.success('Payment & Wallet data updated.')
      await queryClient.invalidateQueries({ queryKey: ['payment-wallet'] })
      await queryClient.invalidateQueries({ queryKey: ['booking-finance'] })
    },
    onError: (error) => toast.error(displayError(error)),
  })
}

function CommissionTransactionsPage({ pending = false }: { pending?: boolean }) {
  const { hasPermission } = usePermissionContext()
  const queryClient = useQueryClient()
  const processingRows = useRef(new Set<string>())
  const [processingActions, setProcessingActions] = useState<Record<string, 'approve' | 'hold'>>({})
  const load = pending ? paymentWalletService.pendingSettlements : paymentWalletService.commissionTransactions
  const endpoint = pending ? '/settlements/pending' : '/commission/transactions'
  const runDecision = async (row: CommissionTransaction, action: 'approve' | 'hold') => {
    if (processingRows.current.has(row.id)) return
    processingRows.current.add(row.id)
    setProcessingActions((current) => ({ ...current, [row.id]: action }))
    try {
      if (action === 'approve') await paymentWalletService.approveCommission(row.id)
      else await paymentWalletService.holdCommission(row.id)
      await queryClient.invalidateQueries({ queryKey: ['payment-wallet'] })
      await queryClient.invalidateQueries({ queryKey: ['booking-finance'] })
      toast.success(action === 'approve' ? 'Commission transaction approved.' : 'Commission transaction placed on hold.')
    } catch (error) {
      toast.error(displayError(error))
      const response = (error as { response?: { status?: number; data?: { code?: string } } })?.response
      if (response?.status === 409 || ['COMMISSION_ALREADY_APPROVED', 'COMMISSION_ALREADY_ON_HOLD'].includes(response?.data?.code ?? '')) {
        await queryClient.invalidateQueries({ queryKey: ['payment-wallet', '/commission/transactions'] })
      }
    } finally {
      processingRows.current.delete(row.id)
      setProcessingActions((current) => {
        const next = { ...current }
        delete next[row.id]
        return next
      })
    }
  }
  const actions = (row: CommissionTransaction) => {
    const processing = processingActions[row.id]
    return <div className="flex flex-wrap gap-2">
      {hasPermission('booking-finance.approve') && row.actions.approve.visible && <Button size="sm" disabled={!row.actions.approve.allowed || Boolean(processing)} onClick={() => void runDecision(row, 'approve')}>
        {processing === 'approve' ? 'Approving…' : row.actions.approve.label}
      </Button>}
      {hasPermission('booking-finance.approve') && row.actions.hold.visible && <Button size="sm" variant="outline" disabled={!row.actions.hold.allowed || Boolean(processing)} onClick={() => void runDecision(row, 'hold')}>
        {processing === 'hold' ? 'Holding…' : row.actions.hold.label}
      </Button>}
      {pending && hasPermission('booking-finance.settle') && row.vendorId && <Button size="sm" variant="outline" disabled={Boolean(processing)} onClick={() => void paymentWalletService.startSettlement(row.vendorId!)}>Settle</Button>}
    </div>
  }
  if (pending) return <PendingSettlementPage />
  return <ListPage mode={pending ? 'pending' : 'commission'} endpoint={endpoint} load={load} columns={commissionColumns} actions={actions} />
}

function PendingSettlementPage() {
  const state = useWalletFilters()
  const { filters, params, update } = state
  const request = params()
  const listQuery = useQuery({
    queryKey: ['payment-wallet', '/settlements/pending', request],
    queryFn: ({ signal }) => paymentWalletService.pendingSettlements(request, signal),
    enabled: hasValidDateRange(filters),
    staleTime: 15_000,
    retry: 1,
    placeholderData: (previous) => previous,
  })
  const summaryQuery = useQuery({
    queryKey: ['payment-wallet', '/commission', 'settlement-totals'],
    queryFn: ({ signal }) => paymentWalletService.commission({}, signal),
    staleTime: 15_000,
    retry: 1,
  })
  const eligibleQuery = useQuery({
    queryKey: ['payment-wallet', '/booking-finance/pending-settlement', 'totals'],
    queryFn: ({ signal }) => paymentWalletService.pendingSettlementSummary(signal),
    staleTime: 15_000,
    retry: 1,
  })
  const summary = summaryQuery.data?.settlement as Record<string, unknown> | undefined
  return <div className="space-y-5">
    <PageHeader title="Pending Settlements" />
    <FilterBar mode="pending" state={state} />
    {summaryQuery.isError
      ? <RequestState loading={false} error={summaryQuery.error} endpoint="/api/v1/admin/payment-wallet/commission" retry={() => void summaryQuery.refetch()} />
      : summaryQuery.isLoading ? <RequestState loading endpoint="/api/v1/admin/payment-wallet/commission" retry={() => undefined} />
        : eligibleQuery.isError
          ? <RequestState loading={false} error={eligibleQuery.error} endpoint="/api/v1/admin/booking-finance/pending-settlement" retry={() => void eligibleQuery.refetch()} />
          : eligibleQuery.isLoading ? <RequestState loading endpoint="/api/v1/admin/booking-finance/pending-settlement" retry={() => undefined} />
            : <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <ValueCard label="Ready to Send Today" value={summary?.readyToSendToday} format="wallet-money" />
              <ValueCard label="Eligible Amount" value={eligibleQuery.data?.totalEligibleAmount} format="wallet-money" />
              <ValueCard label="Pending Approval" value={summary?.pendingApproval} format="wallet-money" />
              <ValueCard label="Processing" value={summary?.processing} format="wallet-money" />
              <ValueCard label="Already Settled Today" value={summary?.settledToday} format="wallet-money" />
              <ValueCard label="Eligible Vendors" value={eligibleQuery.data?.eligibleVendorCount} format="number" />
              <ValueCard label="Eligible Transactions" value={eligibleQuery.data?.eligibleTransactionCount} format="number" />
            </section>}
    {!hasValidDateRange(filters) ? <p role="alert" className="text-sm text-destructive">The start date must be on or before the end date.</p> : listQuery.isError ? <RequestState loading={false} error={listQuery.error} endpoint="/api/v1/admin/payment-wallet/settlements/pending" retry={() => void listQuery.refetch()} /> : listQuery.isLoading ? <RequestState loading endpoint="/api/v1/admin/payment-wallet/settlements/pending" retry={() => undefined} /> : <PagedList page={filters.page} onPage={(page) => update({ page })} query={listQuery} endpoint="/api/v1/admin/payment-wallet/settlements/pending" columns={commissionColumns} />}
    <p className="text-xs text-muted-foreground">Settlement summary totals come from backend summary endpoints that do not accept the table filters. The pending-settlement row DTO omits the vendor identifier required by the settlement-initiation endpoint, and the endpoint returns only already-approved eligible rows; approval, hold, and settle actions therefore cannot be safely enabled for these rows.</p>
  </div>
}

const settlementColumns = [
  { label: 'Settlement Reference', value: (row: SettlementHistoryItem) => row.settlementReference },
  { label: 'Vendor', value: (row: SettlementHistoryItem) => row.vendorName },
  { label: 'Salon', value: (row: SettlementHistoryItem) => row.salonNames },
  { label: 'Branch', value: (row: SettlementHistoryItem) => row.branchNames },
  { label: 'Amount', value: (row: SettlementHistoryItem) => row.amount, walletMoney: true },
  { label: 'Status', value: (row: SettlementHistoryItem) => row.status },
  { label: 'Razorpay Reference', value: (row: SettlementHistoryItem) => row.razorpayReference },
  { label: 'Initiated Date', value: (row: SettlementHistoryItem) => row.initiatedAt, date: true },
  { label: 'Completed Date', value: (row: SettlementHistoryItem) => row.completedAt, date: true },
  { label: 'Failure Reason', value: (row: SettlementHistoryItem) => row.failureReason },
]

function SettlementHistoryPage() {
  const { hasPermission } = usePermissionContext()
  const mutation = useActionMutation()
  const actions = (row: SettlementHistoryItem) => <div className="flex gap-2">
    {hasPermission('booking-finance.settle') && ['PENDING', 'QUEUED', 'PROCESSING'].includes(row.status) && <Button size="sm" disabled={mutation.isPending} onClick={() => mutation.mutate(() => paymentWalletService.processSettlement(row.id))}>Process</Button>}
    {hasPermission('booking-finance.settle') && ['FAILED', 'REVERSED'].includes(row.status) && <Button size="sm" variant="outline" disabled={mutation.isPending} onClick={() => mutation.mutate(() => paymentWalletService.retrySettlement(row.id))}>Retry</Button>}
  </div>
  return <ListPage mode="settlements" endpoint="/settlements/history" load={paymentWalletService.settlementHistory} columns={settlementColumns} actions={actions} />
}

function SettlementSettingsPage() {
  const { hasPermission } = usePermissionContext()
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: ['payment-wallet', 'settlements-settings'],
    queryFn: ({ signal }) => paymentWalletService.settlementSettings(signal),
    retry: 1,
  })
  const [draft, setDraft] = useState<Partial<PaymentWalletSettlementSettings>>({})
  const [sourceAccountNumber, setSourceAccountNumber] = useState('')
  const settings = query.data ? { ...query.data, ...draft } : null
  const mutation = useMutation({
    mutationFn: () => {
      if (!settings) throw new Error('Settlement settings have not loaded.')
      return paymentWalletService.updateSettlementSettings({
        settlementMode: settings.settlementMode,
        intervalValue: Number(settings.intervalValue),
        intervalUnit: settings.intervalUnit,
        minimumSettlementAmount: Number(settings.minimumSettlementAmount),
        autoSettlementEnabled: settings.autoSettlementEnabled,
        payoutMode: settings.payoutMode,
        ...(sourceAccountNumber.trim() ? { sourceAccountNumber: sourceAccountNumber.trim() } : {}),
      })
    },
    onSuccess: async () => {
      toast.success('Settlement settings saved.')
      setSourceAccountNumber('')
      setDraft({})
      await queryClient.invalidateQueries({ queryKey: ['payment-wallet', 'settlements-settings'] })
    },
    onError: (error) => toast.error(displayError(error)),
  })
  const canUpdate = hasPermission('booking-finance.configure')
  const update = (patch: Partial<PaymentWalletSettlementSettings>) => setDraft((current) => ({ ...current, ...patch }))
  return <div className="space-y-5">
    <PageHeader title="Settlement Settings" />
    {query.isError ? <RequestState loading={false} error={query.error} endpoint="/api/v1/admin/payment-wallet/settlements/settings" retry={() => void query.refetch()} /> : query.isLoading || !settings ? <RequestState loading endpoint="/api/v1/admin/payment-wallet/settlements/settings" retry={() => undefined} /> : <Card><CardContent className="grid max-w-3xl gap-5 p-6 sm:grid-cols-2">
      <div className="space-y-2"><Label htmlFor="wallet-settlement-mode">Settlement Mode</Label><select id="wallet-settlement-mode" className="h-10 w-full rounded-md border bg-background px-3" disabled={!canUpdate} value={settings.settlementMode} onChange={(event) => update({ settlementMode: event.target.value as PaymentWalletSettlementSettings['settlementMode'] })}><option value="MANUAL">Manual</option><option value="AUTOMATIC">Automatic</option></select></div>
      <div className="space-y-2"><Label htmlFor="wallet-settlement-interval">Interval Value</Label><Input id="wallet-settlement-interval" type="number" min="1" disabled={!canUpdate} value={settings.intervalValue} onChange={(event) => update({ intervalValue: Number(event.target.value) })} /></div>
      <div className="space-y-2"><Label htmlFor="wallet-settlement-unit">Interval Unit</Label><select id="wallet-settlement-unit" className="h-10 w-full rounded-md border bg-background px-3" disabled={!canUpdate} value={settings.intervalUnit} onChange={(event) => update({ intervalUnit: event.target.value as PaymentWalletSettlementSettings['intervalUnit'] })}>{['SECONDS', 'MINUTES', 'HOURS', 'DAYS', 'WEEKS', 'MONTHS'].map((unit) => <option key={unit} value={unit}>{unit}</option>)}</select></div>
      <div className="space-y-2"><Label htmlFor="wallet-minimum-amount">Minimum Settlement Amount</Label><Input id="wallet-minimum-amount" type="number" min="0" disabled={!canUpdate} value={settings.minimumSettlementAmount} onChange={(event) => update({ minimumSettlementAmount: event.target.value })} /></div>
      <div className="space-y-2"><Label htmlFor="wallet-payout-mode">Payout Mode</Label><select id="wallet-payout-mode" className="h-10 w-full rounded-md border bg-background px-3" disabled={!canUpdate} value={settings.payoutMode ?? ''} onChange={(event) => update({ payoutMode: event.target.value as PaymentWalletSettlementSettings['payoutMode'] })}><option value="">Select payout mode</option>{['IMPS', 'NEFT', 'RTGS', 'UPI'].map((mode) => <option key={mode}>{mode}</option>)}</select></div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={!canUpdate} checked={settings.autoSettlementEnabled} onChange={(event) => update({ autoSettlementEnabled: event.target.checked })} />Auto Settlement</label>
      <div className="space-y-2 sm:col-span-2"><Label htmlFor="wallet-source-account">Platform Source Account (optional)</Label><Input id="wallet-source-account" type="password" autoComplete="new-password" disabled={!canUpdate} value={sourceAccountNumber} onChange={(event) => setSourceAccountNumber(event.target.value)} placeholder={settings.sourceAccountNumber ?? 'Leave blank to keep the configured account'} /></div>
      <div className="rounded-md bg-muted/40 p-4 text-sm sm:col-span-2"><p>Source account configured: {settings.sourceAccountConfigured ? 'Yes' : 'No'}</p><p>Next Settlement: {settings.nextSettlementAt ? dateLabel(settings.nextSettlementAt) : 'Not scheduled'}</p></div>
      {canUpdate && <Button className="sm:col-span-2 sm:w-fit" disabled={mutation.isPending || !settings.payoutMode || settings.intervalValue < 1 || Number(settings.minimumSettlementAmount) < 0 || (settings.autoSettlementEnabled && settings.settlementMode !== 'AUTOMATIC')} onClick={() => mutation.mutate()}>{mutation.isPending ? 'Saving…' : 'Save Settings'}</Button>}
    </CardContent></Card>}
  </div>
}

function FinancialReportsPage() {
  const state = useWalletFilters()
  const query = useSummaryQuery('/reports', state.params(1), paymentWalletService.financialReport, hasValidDateRange(state.filters))
  const data = query.data as FinancialReport | undefined
  return <div className="space-y-5">
    <PageHeader title="Financial Reports" />
    <FilterBar mode="reports" state={state} />
    {!hasValidDateRange(state.filters) ? <p role="alert" className="text-sm text-destructive">The start date must be on or before the end date.</p> : query.isError ? <RequestState loading={false} error={query.error} endpoint="/api/v1/admin/payment-wallet/reports" retry={() => void query.refetch()} /> : query.isLoading ? <RequestState loading endpoint="/api/v1/admin/payment-wallet/reports" retry={() => undefined} /> : data && <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <ValueCard label="Payment Revenue" value={data.paymentRevenue} />
      <ValueCard label="Booking Revenue" value={data.bookingRevenue} />
      <ValueCard label="Commission" value={data.commission} />
      <ValueCard label="Vendor Payable" value={data.vendorPayable} />
      <ValueCard label="Pending Wallet" value={data.wallet?.pending} format="wallet-money" />
      <ValueCard label="Available Wallet" value={data.wallet?.available} format="wallet-money" />
      <ValueCard label="Processing Wallet" value={data.wallet?.processing} format="wallet-money" />
      <ValueCard label="Settled Wallet" value={data.wallet?.settled} format="wallet-money" />
      <ValueCard label="Settlement" value={data.settlement} />
      <ValueCard label="Refund" value={data.refund} />
      <ValueCard label="Failed Payments" value={data.failedPayment} />
    </section>}
    <p className="text-xs text-muted-foreground">The reports API returns aggregate totals, not time-series points; no synthetic chart is shown.</p>
  </div>
}

export default function PaymentWalletPage() {
  const path = useLocation().pathname
  if (path === '/payment-wallet/overview') return <PaymentOverviewPage />
  if (path === '/payments') return <PaymentsPage mode="payments" endpoint="/payments" />
  if (path === '/payments/transactions') return <PaymentsPage mode="transactions" endpoint="/transactions" />
  if (path.startsWith('/payments/')) {
    const reference = decodeURIComponent(path.slice('/payments/'.length))
    return <PaymentDetailsPage reference={reference} />
  }
  if (path === '/refunds') return <RefundsPage />
  if (path.startsWith('/refunds/')) {
    const reference = decodeURIComponent(path.slice('/refunds/'.length))
    return <RefundDetailsPage reference={reference} />
  }
  if (path === '/customer-wallet') return <CustomerWalletPage />
  if (path.startsWith('/customer-wallet/')) {
    const customerId = decodeURIComponent(path.slice('/customer-wallet/'.length))
    return <CustomerWalletDetailsPage customerId={customerId} />
  }
  if (path === '/booking/commission/dashboard') return <WalletOverviewPage />
  if (path === '/booking/commission/wallet-transactions') return <ListPage mode="wallet" endpoint="/wallet/transactions" load={paymentWalletService.walletTransactions} columns={ledgerColumns} />
  if (path === '/booking/commission/summary') return <CommissionOverviewPage />
  if (path === '/booking/commission/transactions') return <CommissionTransactionsPage />
  if (path === '/booking/commission/pending-settlement') return <CommissionTransactionsPage pending />
  if (path === '/booking/commission/settlements') return <SettlementHistoryPage />
  if (path === '/booking/commission/settlement-settings') return <SettlementSettingsPage />
  if (path === '/booking/commission/reports') return <FinancialReportsPage />
  return <div role="alert" className="p-6 text-destructive">No Payment & Wallet page is configured for this route: {path}</div>
}

function PaymentDetailsPage({ reference }: { reference: string }) {
  const query = useQuery({
    queryKey: ['payment-wallet', 'payment', reference],
    queryFn: ({ signal }) => paymentWalletService.payment(reference, signal),
    retry: 1,
  })
  const row = query.data
  return <div className="space-y-5">
    <div className="flex items-center justify-between gap-3"><PageHeader title="Payment Details" /><Link className="text-sm text-primary hover:underline" to="/payments">Back to Payments</Link></div>
    {query.isError ? <RequestState loading={false} error={query.error} endpoint={`/api/v1/admin/payment-wallet/payments/${encodeURIComponent(reference)}`} retry={() => void query.refetch()} /> : query.isLoading ? <RequestState loading endpoint={`/api/v1/admin/payment-wallet/payments/${encodeURIComponent(reference)}`} retry={() => undefined} /> : row && <Card><CardContent className="grid gap-4 p-6 sm:grid-cols-2 lg:grid-cols-3">
      {paymentColumns.map((column) => <div key={column.label}><p className="text-xs text-muted-foreground">{column.label}</p><p className="mt-1 break-words font-medium">{column.money ? money(column.value(row)) : column.date ? dateLabel(column.value(row)) : text(column.value(row))}</p></div>)}
    </CardContent></Card>}
  </div>
}
