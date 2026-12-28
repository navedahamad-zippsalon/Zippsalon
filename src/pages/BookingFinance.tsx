import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Wallet } from 'lucide-react'
import { toast } from 'sonner'
import SearchableSelect, { type SearchableOptionPage } from '@/components/filters/SearchableSelect'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { PaginationControls } from '@/components/ui/pagination-controls'
import { formatWalletAmount } from '@/utils/wallet-currency'
import { useBranchAccess, usePermissionContext } from '@/components/PermissionGuard'
import { paymentWalletService } from '@/services/payment-wallet.service'
import {
  bookingFinanceService,
  type FinanceDashboard,
  type FinanceFilters,
  type FinanceGranularity,
  type FinancePage,
  type FinancePeriod,
  type FinancialTransaction,
  type VendorPayoutAccount,
  type PendingSettlement,
  type VendorWalletActivity,
  type VendorWalletSummary,
  type WalletLedgerEntry,
} from '@/services/booking-finance.service'

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 })
const money = (amount: string | number | null | undefined) => inr.format(Number(amount ?? 0))
const walletMoney = formatWalletAmount
const walletDirection = (type: string, direction?: string | null) => {
  const value = (direction || type).toUpperCase()
  if (value.includes('CREDIT')) return 'Credit'
  if (value.includes('DEBIT')) return 'Debit'
  return type || '—'
}
const personName = (person: Record<string, unknown> | null | undefined) => {
  if (!person) return '—'
  const first = typeof person.firstName === 'string' ? person.firstName : ''
  const last = typeof person.lastName === 'string' ? person.lastName : ''
  return `${first} ${last}`.trim() || (typeof person.name === 'string' ? person.name : '—')
}
const objectText = (item: unknown, key: string) => {
  if (!item || typeof item !== 'object') return '—'
  const value = (item as Record<string, unknown>)[key]
  return typeof value === 'string' || typeof value === 'number' ? String(value) : '—'
}
const dateText = (date: string | null | undefined) => date ? new Date(date).toLocaleString() : '—'
const errorText = (error: unknown) => {
  const response = (error as { response?: { status?: number; data?: unknown } } | null)?.response
  const messages: string[] = []
  const collectMessages = (value: unknown) => {
    if (typeof value === 'string') {
      const message = value.trim()
      if (message && !/^internal server error$/i.test(message) && !messages.includes(message)) messages.push(message)
      return
    }
    if (Array.isArray(value)) {
      value.forEach(collectMessages)
      return
    }
    if (!value || typeof value !== 'object') return
    const record = value as Record<string, unknown>
    for (const key of ['message', 'error', 'errors', 'details', 'data']) {
      if (key in record) collectMessages(record[key])
    }
  }
  collectMessages(response?.data)
  if (response?.status === 401) return 'Your session has expired. Please sign in again.'
  if (messages.length) return messages.join(' ')
  if (response?.status === 403) return 'You do not have permission to access this financial resource.'
  if (response?.status === 404) return 'The financial API endpoint or record was not found.'
  if (response?.status === 409) return 'The request conflicts with the latest financial state. Refresh and try again.'
  if (response?.status === 400) return 'The request was rejected by the server. Check the submitted information and try again.'
  if (response?.status === 408 || ['ECONNABORTED', 'ETIMEDOUT'].includes((error as { code?: string } | null)?.code ?? '')) return 'The request timed out. Check your connection and retry.'
  if (!response && (error as { code?: string } | null)?.code === 'ERR_NETWORK') return 'Unable to connect to the server. Check your connection and try again.'
  if (response?.status === 422 || response?.status === 400) return `The financial request was rejected (HTTP ${response.status}). Check the submitted information and try again.`
  if (response?.status && response.status >= 500) return `The server could not complete the financial request (HTTP ${response.status}). Please retry.`
  if (!response && (error as { code?: string } | null)?.code === 'ERR_NETWORK') return 'Unable to connect to the server. Check your connection and try again.'
  return (error as { message?: string } | null)?.message ?? 'The finance request failed. Please try again.'
}

const periodOptions: { value: FinancePeriod; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
  { value: 'year', label: 'Year' },
  { value: 'custom', label: 'Custom' },
]
const granularityOptions: { value: FinanceGranularity; label: string }[] = [
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'yearly', label: 'Yearly' },
]

function FinanceHeading({ title, description }: { title: string; description: string }) {
  return (
    <div className="mb-6">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{description}</p>
    </div>
  )
}

function RequestState({ loading, error, retry }: { loading: boolean; error?: unknown; retry: () => void }) {
  if (loading) return <div role="status" className="rounded-lg border p-8 text-center text-sm text-muted-foreground">Loading financial data…</div>
  if (error) return (
    <div role="alert" className="rounded-lg border border-destructive/40 p-8 text-center">
      <p className="text-sm text-destructive">{error === true ? 'Unable to load financial data.' : errorText(error)}</p>
      <Button className="mt-3" variant="outline" onClick={retry}>Retry</Button>
    </div>
  )
  return null
}

function EmptyState({ children = 'No financial records were returned.' }: { children?: string }) {
  return <div className="rounded-lg border border-dashed p-10 text-center text-sm text-muted-foreground">{children}</div>
}

function ValueCard({ label, value, format = 'money' }: { label: string; value: string | number | null | undefined; format?: 'money' | 'wallet-money' | 'text' }) {
  return (
    <Card>
      <CardContent className="p-5">
        <div className="flex items-center justify-between gap-2"><p className="text-sm text-muted-foreground">{label}</p>{format === 'wallet-money' && <Wallet aria-hidden="true" className="h-4 w-4 text-primary" />}</div>
        <p className="mt-2 break-words text-xl font-semibold tabular-nums">{format === 'wallet-money' ? walletMoney(value) : value === undefined || value === null ? '—' : format === 'text' ? String(value) : typeof value === 'number' ? value.toLocaleString() : money(value)}</p>
      </CardContent>
    </Card>
  )
}

function WalletTableSkeleton() {
  return <div role="status" aria-label="Loading wallet transactions" className="space-y-2 rounded-lg border p-4">
    {Array.from({ length: 4 }, (_, row) => <div key={row} className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
      {Array.from({ length: 6 }, (_, cell) => <div key={cell} className="h-5 animate-pulse rounded bg-muted" />)}
    </div>)}
  </div>
}
function FinanceSeriesChart({ series }: { series: FinanceDashboard['series'] }) {
  const lines = [
    { key: 'bookingAmount', name: 'Booking amount', color: '#2563eb' },
    { key: 'commission', name: 'Commission', color: '#9333ea' },
    { key: 'vendorPayable', name: 'Vendor payable', color: '#059669' },
    { key: 'settled', name: 'Settled', color: '#d97706' },
  ] as const
  const values = series.flatMap((point) => lines.map(({ key }) => Number(point[key] ?? 0)))
  const maximum = Math.max(...values, 0)
  const pointsFor = (key: typeof lines[number]['key']) => series.map((point, index) => {
    const x = series.length < 2 ? 380 : 36 + (index * 688) / (series.length - 1)
    const y = maximum === 0 ? 162 : 282 - (Number(point[key] ?? 0) / maximum) * 240
    return `${x},${y}`
  }).join(' ')

  return (
    <Card>
      <CardHeader className="pb-2"><CardTitle className="text-base">Financial trend</CardTitle></CardHeader>
      <CardContent>
        {!series.length ? <EmptyState>No trend points are available for this period.</EmptyState> : (
          <>
            <div className="w-full overflow-x-auto">
              <svg role="img" aria-label="Backend-reported booking, commission, vendor payable and settlement trends" viewBox="0 0 760 310" className="min-w-[600px] w-full">
                {[42, 102, 162, 222, 282].map((y) => <line key={y} x1="32" x2="728" y1={y} y2={y} stroke="currentColor" className="text-border" strokeDasharray="3 5" />)}
                {lines.map(({ key, name, color }) => (
                  <polyline key={key} fill="none" stroke={color} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" points={pointsFor(key)} aria-label={name} />
                ))}
                {series.map((point, index) => {
                  const x = series.length < 2 ? 380 : 36 + (index * 688) / (series.length - 1)
                  return <text key={`${point.period}-${index}`} x={x} y="305" textAnchor="middle" className="fill-muted-foreground text-[10px]">{new Date(point.period).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</text>
                })}
              </svg>
            </div>
            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-xs">
              {lines.map((line) => <span key={line.key} className="inline-flex items-center gap-2"><span className="h-2 w-2 rounded-full" style={{ backgroundColor: line.color }} />{line.name}</span>)}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}

function DashboardView({ walletOnly = false }: { walletOnly?: boolean }) {
  const [period, setPeriod] = useState<FinancePeriod>('month')
  const [granularity, setGranularity] = useState<FinanceGranularity>('daily')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const startDate = fromDate ? new Date(`${fromDate}T00:00:00.000Z`).toISOString() : undefined
  const endDate = toDate ? new Date(`${toDate}T23:59:59.999Z`).toISOString() : undefined
  const queryEnabled = period !== 'custom' || Boolean(startDate && endDate && startDate <= endDate)
  const query = useQuery({
    queryKey: ['booking-finance', 'dashboard', period, granularity, startDate, endDate],
    queryFn: async ({ signal }) => {
      const [dashboard, selected] = await Promise.all([
        bookingFinanceService.getDashboard(period, granularity, startDate, endDate, signal),
        bookingFinanceService.getSummary(period, startDate, endDate, signal),
      ])
      return { ...dashboard, selected }
    },
    enabled: queryEnabled,
    staleTime: 30_000,
    retry: 1,
  })
  const data = query.data
  const summaryCards = walletOnly ? [
    ['Total Wallet', data?.summary.totalWalletAmount],
    ['Pending Wallet', data?.summary.totalPendingWallet],
    ['Available Wallet', data?.summary.totalAvailableWallet],
    ['Pending Settlement', data?.summary.totalPendingSettlement],
    ['Total Commission', data?.summary.totalCommission],
    ['Total Settled', data?.summary.totalSettled],
  ] as const : [
    ['Total Booking Amount', data?.summary.totalBookingAmount],
    ['Total Commission', data?.summary.totalCommission],
    ['Total Vendor Payable', data?.summary.totalVendorPayable],
    ['Total Wallet', data?.summary.totalWalletAmount],
    ['Pending Wallet', data?.summary.totalPendingWallet],
    ['Available Wallet', data?.summary.totalAvailableWallet],
    ['Pending Settlement', data?.summary.totalPendingSettlement],
    ['Total Settled', data?.summary.totalSettled],
  ] as const

  return (
    <div className="space-y-6">
      <FinanceHeading
        title={walletOnly ? 'Wallet Overview' : 'Booking Commission'}
        description="Financial balances and aggregations reported by the booking finance API."
      />
      {!walletOnly && (
        <section aria-label="Report filters" className="flex flex-wrap items-end gap-3 rounded-lg border bg-card p-4">
          <div className="space-y-1"><Label htmlFor="finance-period">Period</Label><select id="finance-period" className="h-10 rounded-md border bg-background px-3 text-sm" value={period} onChange={(event) => setPeriod(event.target.value as FinancePeriod)}>{periodOptions.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></div>
          <div className="space-y-1"><Label htmlFor="finance-granularity">Trend</Label><select id="finance-granularity" className="h-10 rounded-md border bg-background px-3 text-sm" value={granularity} onChange={(event) => setGranularity(event.target.value as FinanceGranularity)}>{granularityOptions.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></div>
          {period === 'custom' && <>
            <div className="space-y-1"><Label htmlFor="finance-from">From</Label><Input id="finance-from" type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} /></div>
            <div className="space-y-1"><Label htmlFor="finance-to">To</Label><Input id="finance-to" type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} /></div>
          </>}
          {period === 'custom' && !queryEnabled && <p className="text-sm text-destructive">Select a valid start and end date.</p>}
        </section>
      )}
      {query.isError ? <RequestState loading={false} error retry={() => void query.refetch()} /> : query.isLoading ? <RequestState loading error={false} retry={() => undefined} /> : data && (
        <>
          <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Financial totals">
            {summaryCards.map(([label, amount]) => {
              const isWalletMetric = /wallet|settled|pending settlement/i.test(label)
              return <ValueCard key={label} label={label} value={amount} format={isWalletMetric ? 'wallet-money' : 'money'} />
            })}
          </section>
          {walletOnly && (
            <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Settled totals by period">
              <ValueCard label="Settled today" value={data.today.settled} format="wallet-money" />
              <ValueCard label="Settled this week" value={data.week.settled} format="wallet-money" />
              <ValueCard label="Settled this month" value={data.month.settled} format="wallet-money" />
              <ValueCard label="Settled this year" value={data.year.settled} format="wallet-money" />
            </section>
          )}
          {!walletOnly && (
            <>
              <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label={`${period} financial totals`}>
                {[
                  ['Booking Amount', (period === 'custom' ? data.selected : data[period])?.bookingAmount],
                  ['Commission', (period === 'custom' ? data.selected : data[period])?.commission],
                  ['Vendor Payable', (period === 'custom' ? data.selected : data[period])?.vendorPayable],
                  ['Pending', data.selected?.pending],
                  ['Approved', data.selected?.approved],
                  ['Processing', data.selected?.processing],
                  ['Settled', (period === 'custom' ? data.selected : data[period])?.settled],
                ].map(([label, amount]) => <ValueCard key={label} label={`${periodOptions.find((item) => item.value === period)?.label ?? 'Selected'} ${label}`} value={amount} />)}
              </section>
              <Card>
                <CardHeader><CardTitle className="text-base">Today’s settlement</CardTitle></CardHeader>
                <CardContent className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
                  <ValueCard label="Ready to send" value={data.settlement.readyToSendToday} format="wallet-money" />
                  <ValueCard label="Eligible vendors" value={data.settlement.eligibleVendorCount} />
                  <ValueCard label="Eligible transactions" value={data.settlement.eligibleTransactionCount} />
                  <ValueCard label="Pending approval" value={data.settlement.pendingApproval} format="wallet-money" />
                  <ValueCard label="Processing" value={data.settlement.processing} format="wallet-money" />
                  <ValueCard label="Settled today" value={data.settlement.settledToday} format="wallet-money" />
                </CardContent>
              </Card>
              <FinanceSeriesChart series={data.series} />
            </>
          )}
        </>
      )}
    </div>
  )
}

function useFinanceMutation(onSuccessMessage: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (operation: () => Promise<unknown>) => operation(),
    onSuccess: async () => {
      toast.success(onSuccessMessage)
      await queryClient.invalidateQueries({ queryKey: ['booking-finance'] })
      await queryClient.invalidateQueries({ queryKey: ['vendor-finance'] })
    },
    onError: (error) => toast.error(errorText(error)),
  })
}

function FinancialReportsView() {
  const [period, setPeriod] = useState<FinancePeriod>('month')
  const [granularity, setGranularity] = useState<FinanceGranularity>('daily')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const startDate = fromDate ? new Date(`${fromDate}T00:00:00.000Z`).toISOString() : undefined
  const endDate = toDate ? new Date(`${toDate}T23:59:59.999Z`).toISOString() : undefined
  const validRange = period !== 'custom' || Boolean(startDate && endDate && startDate <= endDate)
  const query = useQuery({
    queryKey: ['booking-finance', 'reports', period, granularity, startDate, endDate],
    queryFn: ({ signal }) => bookingFinanceService.getFinanceReport(period, granularity, startDate, endDate, signal),
    enabled: validRange,
    staleTime: 30_000,
    retry: 1,
  })
  const data = query.data

  return (
    <div className="space-y-6">
      <FinanceHeading title="Financial Reports" description="Period totals and trend data returned by the financial reports API." />
      <section aria-label="Report filters" className="flex flex-wrap items-end gap-3 rounded-lg border bg-card p-4">
        <div className="space-y-1"><Label htmlFor="financial-report-period">Period</Label><select id="financial-report-period" className="h-10 rounded-md border bg-background px-3 text-sm" value={period} onChange={(event) => setPeriod(event.target.value as FinancePeriod)}>{periodOptions.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></div>
        <div className="space-y-1"><Label htmlFor="financial-report-granularity">Trend</Label><select id="financial-report-granularity" className="h-10 rounded-md border bg-background px-3 text-sm" value={granularity} onChange={(event) => setGranularity(event.target.value as FinanceGranularity)}>{granularityOptions.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></div>
        {period === 'custom' && <>
          <div className="space-y-1"><Label htmlFor="financial-report-from">From</Label><Input id="financial-report-from" type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} /></div>
          <div className="space-y-1"><Label htmlFor="financial-report-to">To</Label><Input id="financial-report-to" type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} /></div>
        </>}
        {period === 'custom' && !validRange && <p className="text-sm text-destructive">Select a valid start and end date.</p>}
      </section>
      {query.isError ? <RequestState loading={false} error retry={() => void query.refetch()} /> : query.isLoading ? <RequestState loading error={false} retry={() => undefined} /> : data && <>
        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Financial report totals">
          <ValueCard label="Total booking amount" value={data.summary.totalBookingAmount} />
          <ValueCard label="Total commission" value={data.summary.totalCommission} />
          <ValueCard label="Total vendor payable" value={data.summary.totalVendorPayable} />
          <ValueCard label="Total wallet" value={data.summary.totalWalletAmount} format="wallet-money" />
          <ValueCard label="Pending wallet" value={data.summary.totalPendingWallet} format="wallet-money" />
          <ValueCard label="Available wallet" value={data.summary.totalAvailableWallet} format="wallet-money" />
          <ValueCard label="Pending settlement" value={data.summary.totalPendingSettlement} format="wallet-money" />
          <ValueCard label="Total settled" value={data.summary.totalSettled} format="wallet-money" />
        </section>
        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Reported period totals">
          <ValueCard label="Today booking amount" value={data.todayBookingAmount} />
          <ValueCard label="Today commission" value={data.todayCommission} />
          <ValueCard label="Today vendor payable" value={data.todayVendorPayable} />
          <ValueCard label="Today pending settlement" value={data.todayPendingSettlement} format="wallet-money" />
          <ValueCard label="Today settled" value={data.todaySettled} format="wallet-money" />
          <ValueCard label="Week booking amount" value={data.weekBookingAmount} />
          <ValueCard label="Week commission" value={data.weekCommission} />
          <ValueCard label="Week settled" value={data.weekSettled} format="wallet-money" />
          <ValueCard label="Month booking amount" value={data.monthBookingAmount} />
          <ValueCard label="Month commission" value={data.monthCommission} />
          <ValueCard label="Month settled" value={data.monthSettled} format="wallet-money" />
          <ValueCard label="Year booking amount" value={data.yearBookingAmount} />
          <ValueCard label="Year commission" value={data.yearCommission} />
          <ValueCard label="Year settled" value={data.yearSettled} format="wallet-money" />
        </section>
        <FinanceSeriesChart series={data.series} />
      </>}
    </div>
  )
}

function WalletTransactionsView() {
  const { hasAccess: hasBranchAccess } = useBranchAccess()
  const [page, setPage] = useState(1)
  const [bookingId, setBookingId] = useState('')
  const [bookingFilter, setBookingFilter] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const filters = useMemo(() => ({
    page,
    limit: 20,
    sortBy: 'createdAt' as const,
    sortOrder: 'desc' as const,
    ...(bookingFilter ? { bookingId: bookingFilter } : {}),
    ...(startDate ? { startDate: new Date(`${startDate}T00:00:00.000Z`).toISOString() } : {}),
    ...(endDate ? { endDate: new Date(`${endDate}T23:59:59.999Z`).toISOString() } : {}),
  }), [page, bookingFilter, startDate, endDate])
  const query = useQuery({
    queryKey: ['booking-finance', 'wallet-ledger', filters],
    queryFn: ({ signal }) => bookingFinanceService.getWalletLedger(filters, signal),
    staleTime: 20_000,
    retry: 1,
  })
  const rows = query.data?.data ?? query.data?.items ?? []
  const applyBookingFilter = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setPage(1)
    setBookingFilter(bookingId.trim())
  }

  return (
    <div className="space-y-5">
      <FinanceHeading title="Wallet Transactions" description="Wallet ledger entries returned by the backend, with server-side pagination." />
      <form onSubmit={applyBookingFilter} className="flex flex-wrap items-end gap-3 rounded-lg border bg-card p-4">
        <div className="space-y-1"><Label htmlFor="wallet-ledger-booking">Booking ID</Label><Input id="wallet-ledger-booking" value={bookingId} onChange={(event) => setBookingId(event.target.value)} /></div>
        <div className="space-y-1"><Label htmlFor="wallet-ledger-from">From</Label><Input id="wallet-ledger-from" type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} /></div>
        <div className="space-y-1"><Label htmlFor="wallet-ledger-to">To</Label><Input id="wallet-ledger-to" type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} /></div>
        <Button type="submit">Apply filters</Button>
      </form>
      {query.isError ? <RequestState loading={false} error retry={() => void query.refetch()} /> : query.isLoading ? <RequestState loading error={false} retry={() => undefined} /> : (
        <Card>
          {rows.length ? <div className="overflow-x-auto"><table className="w-full min-w-[1200px] text-left text-sm">
            <thead className="bg-muted/60 text-xs uppercase text-muted-foreground"><tr>
              <th className="p-3">Ledger ID</th><th className="p-3">Vendor</th><th className="p-3">Booking ID</th><th className="p-3">Customer</th><th className="p-3">Salon</th>{hasBranchAccess && <th className="p-3">Branch</th>}<th className="p-3">Description</th><th className="p-3">Type</th><th className="p-3">Credit / Debit</th><th className="p-3">Bucket</th><th className="p-3">Amount</th><th className="p-3">Payment Method</th><th className="p-3">Balance before</th><th className="p-3">Updated Balance</th><th className="p-3">Reference</th><th className="p-3">Created</th>
            </tr></thead>
            <tbody className="divide-y">{rows.map((entry: WalletLedgerEntry) => <tr key={entry.id}>
              <td className="p-3 font-mono text-xs">{entry.id}</td><td className="p-3">{personName(entry.wallet?.vendor)}</td><td className="p-3">{entry.bookingFinance?.bookingId ?? entry.reference ?? '—'}</td><td className="p-3">{personName(entry.bookingFinance?.customer)}</td><td className="p-3">{objectText(entry.bookingFinance?.salon, 'name')}</td>{hasBranchAccess && <td className="p-3">{objectText(entry.bookingFinance?.branch, 'name')}</td>}<td className="p-3">{entry.description || entry.type || 'Wallet transaction'}</td><td className="p-3">{entry.type}</td><td className="p-3">{walletDirection(entry.type, entry.direction)}</td><td className="p-3">{entry.bucket}</td><td className="p-3 tabular-nums">{walletMoney(entry.amount)}</td><td className="p-3">{entry.paymentMethod ?? '—'}</td><td className="p-3 tabular-nums">{walletMoney(entry.balanceBefore)}</td><td className="p-3 tabular-nums">{walletMoney(entry.balanceAfter)}</td><td className="p-3 font-mono text-xs">{entry.razorpayReference ?? entry.paymentReference ?? entry.settlement?.utr ?? '—'}</td><td className="p-3">{dateText(entry.createdAt)}</td>
            </tr>)}</tbody>
          </table></div> : <CardContent className="pt-6"><EmptyState /></CardContent>}
          <Pagination result={query.data} page={page} setPage={setPage} isFetching={query.isFetching} />
        </Card>
      )}
    </div>
  )
}

function Pagination({ result, page, setPage, isFetching }: {
  result: FinancePage<unknown> | undefined
  page: number
  setPage: (page: number) => void
  isFetching: boolean
}) {
  if (!result?.pagination || result.pagination.totalPages < 2) return null
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t p-4 text-sm text-muted-foreground">
      <span>{result.pagination.total.toLocaleString()} records</span>
      <PaginationControls page={page} pages={result.pagination.totalPages} setPage={setPage} isFetching={isFetching} pageWindow={3} />
    </div>
  )
}

function TransactionTable({ rows, showActions, onAction, onSettle, isPending, vendor = false }: {
  rows: FinancialTransaction[]
  showActions: boolean
  onAction?: (transaction: FinancialTransaction, action: 'approve' | 'reject' | 'hold') => void
  onSettle?: (transaction: FinancialTransaction) => void
  isPending?: boolean
  vendor?: boolean
}) {
  const { hasAccess: hasBranchAccess } = useBranchAccess()
  const prefix = vendor ? '/vendor/finance/wallet/transactions' : '/booking/commission/transactions'
  const settledVendorIds = new Set<string>()
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[1120px] text-left text-sm">
        <thead className="bg-muted/60 text-xs uppercase text-muted-foreground"><tr>
          <th className="p-3">Transaction ID</th><th className="p-3">Booking ID</th>{!vendor && <th className="p-3">Customer</th>}
          <th className="p-3">Vendor</th><th className="p-3">Salon</th>{hasBranchAccess && <th className="p-3">Branch</th>}
          <th className="p-3">Booking Amount</th><th className="p-3">Commission</th><th className="p-3">Vendor Payable</th><th className="p-3">Transaction type</th><th className="p-3">Payment status</th>
          <th className="p-3">Approval</th><th className="p-3">Settlement</th><th className="p-3">Razorpay Reference</th><th className="p-3">Created</th><th className="p-3">Settled</th><th className="p-3">Actions</th>
        </tr></thead>
        <tbody className="divide-y">
          {rows.map((row) => {
            const vendorId = typeof row.vendor.id === 'string' ? row.vendor.id : undefined
            const showSettle = Boolean(onSettle && vendorId && !settledVendorIds.has(vendorId))
            if (vendorId) settledVendorIds.add(vendorId)
            return <tr key={row.transactionId} className="align-top">
            <td className="p-3 font-mono text-xs"><Link className="text-primary underline-offset-4 hover:underline" to={`${prefix}/${row.transactionId}`}>{row.transactionId}</Link></td>
            <td className="p-3 font-mono text-xs">{row.bookingId}</td>
            {!vendor && <td className="p-3">{personName(row.customer)}</td>}
            <td className="p-3">{personName(row.vendor)}</td><td className="p-3">{objectText(row.salon, 'name')}</td>{hasBranchAccess && <td className="p-3">{objectText(row.branch, 'name')}</td>}
            <td className="p-3 tabular-nums">{money(row.bookingAmount)}</td><td className="p-3 tabular-nums">{money(row.commissionAmount)}</td><td className="p-3 tabular-nums">{money(row.vendorPayableAmount)}</td><td className="p-3">{row.transactionType}</td><td className="p-3">{row.paymentStatus}</td>
            <td className="p-3">{row.approvalStatus}</td><td className="p-3">{row.settlementStatus}</td><td className="p-3 font-mono text-xs">{row.razorpayReference ?? '—'}</td>
            <td className="p-3">{dateText(row.createdAt)}</td><td className="p-3">{dateText(row.settledAt)}</td>
            <td className="p-3"><div className="flex flex-wrap gap-2">
              <Link className="text-primary underline-offset-4 hover:underline" to={`${prefix}/${row.transactionId}`}>View</Link>
              {showActions && (row.approvalStatus === 'PENDING' || row.approvalStatus === 'HELD') && onAction && <>
                <Button size="sm" disabled={isPending} onClick={() => onAction(row, 'approve')}>Approve</Button>
                <Button size="sm" variant="outline" disabled={isPending} onClick={() => onAction(row, 'reject')}>Reject</Button>
                <Button size="sm" variant="ghost" disabled={isPending} onClick={() => onAction(row, 'hold')}>Hold</Button>
              </>}
              {showSettle && onSettle && <Button size="sm" disabled={isPending} onClick={() => onSettle(row)}>Settle vendor</Button>}
            </div></td>
          </tr>
          })}
        </tbody>
      </table>
    </div>
  )
}

function TransactionListView({ pendingOnly = false, vendor = false }: { pendingOnly?: boolean; vendor?: boolean }) {
  const { hasPermission, hasModuleAccess } = usePermissionContext()
  const hasBranchAccess = hasModuleAccess('branches')
  const [page, setPage] = useState(1)
  const [limit] = useState(20)
  const [searchText, setSearchText] = useState('')
  const [search, setSearch] = useState('')
  const [approvalStatus, setApprovalStatus] = useState('')
  const [settlementStatus, setSettlementStatus] = useState('')
  const [paymentStatus, setPaymentStatus] = useState('')
  const [transactionType, setTransactionType] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [vendorId, setVendorId] = useState('')
  const [vendorName, setVendorName] = useState('')
  const [salonId, setSalonId] = useState('')
  const [salonName, setSalonName] = useState('')
  const [branchId, setBranchId] = useState('')
  const [branchName, setBranchName] = useState('')
  const [customerId, setCustomerId] = useState('')
  const [customerName, setCustomerName] = useState('')
  const [bookingId, setBookingId] = useState('')
  useEffect(() => {
    if (hasBranchAccess) return
    setBranchId('')
    setBranchName('')
  }, [hasBranchAccess])
  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(searchText.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [searchText])
  const filters = useMemo<FinanceFilters>(() => ({
    page,
    limit,
    ...(search ? { search } : {}),
    ...(approvalStatus ? { approvalStatus: approvalStatus as FinanceFilters['approvalStatus'] } : {}),
    ...(settlementStatus ? { settlementStatus: settlementStatus as FinanceFilters['settlementStatus'] } : {}),
    ...(paymentStatus ? { paymentStatus: paymentStatus as FinanceFilters['paymentStatus'] } : {}),
    ...(transactionType ? { transactionType } : {}),
    ...(startDate ? { startDate: new Date(`${startDate}T00:00:00.000Z`).toISOString() } : {}),
    ...(endDate ? { endDate: new Date(`${endDate}T23:59:59.999Z`).toISOString() } : {}),
    ...(!vendor && vendorId ? { vendorId } : {}),
    ...(!vendor && salonId ? { salonId } : {}),
    ...(!vendor && hasBranchAccess && branchId ? { branchId } : {}),
    ...(!vendor && customerId ? { customerId } : {}),
    ...(bookingId ? { bookingId } : {}),
  }), [page, limit, search, approvalStatus, settlementStatus, paymentStatus, transactionType, startDate, endDate, vendor, vendorId, salonId, hasBranchAccess, branchId, customerId, bookingId])
  const query = useQuery({
    queryKey: [vendor ? 'vendor-finance' : 'booking-finance', pendingOnly ? 'pending-transactions' : 'transactions', filters],
    queryFn: async ({ signal }): Promise<{ page: FinancePage<FinancialTransaction>; pending?: PendingSettlement; dashboard?: FinanceDashboard }> => {
      if (pendingOnly && !vendor) {
        const [pending, dashboard] = await Promise.all([
          bookingFinanceService.getPendingSettlement(page, limit, signal),
          bookingFinanceService.getDashboard('today', 'daily', undefined, undefined, signal),
        ])
        return { page: { data: pending.data, pagination: pending.pagination }, pending, dashboard }
      }
      const result = vendor
        ? await bookingFinanceService.getVendorTransactions({
          ...filters,
          ...(pendingOnly ? { settlementStatus: 'ELIGIBLE' as const } : {}),
        }, signal)
        : await bookingFinanceService.getTransactions(filters, signal)
      return { page: result }
    },
    staleTime: 20_000,
    retry: 1,
  })
  const loadAdminLookup = (type: 'vendors' | 'salons' | 'branches' | 'customers', parentSalonName?: string) =>
    async (searchTerm: string, lookupPage: number, signal: AbortSignal): Promise<SearchableOptionPage> => {
      const result = await paymentWalletService.lookup(type, searchTerm, lookupPage, signal, parentSalonName)
      return {
        items: result.data.map((item) => ({
          id: item.id,
          name: item.name || item.label || '',
          ...(item.phone || item.email ? { description: [item.phone, item.email].filter(Boolean).join(' · '), phone: item.phone, email: item.email } : {}),
        })),
        hasMore: result.pagination.page < result.pagination.totalPages,
        nextPage: result.pagination.page + 1,
      }
    }
  const mutation = useFinanceMutation('Transaction status updated.')
  const showApprovalActions = !vendor && hasPermission('booking-finance.approve')
  const showSettlementActions = pendingOnly && hasPermission('booking-finance.settle')
  const handleAction = (transaction: FinancialTransaction, action: 'approve' | 'reject' | 'hold') => {
    const verb = action === 'approve' ? 'Approve' : action === 'reject' ? 'Reject' : 'Hold'
    if (!window.confirm(`${verb} transaction ${transaction.transactionId} for vendor payable ${money(transaction.vendorPayableAmount)}?`)) return
    mutation.mutate(() => action === 'approve'
      ? bookingFinanceService.approveTransaction(transaction.transactionId)
      : action === 'reject'
        ? bookingFinanceService.rejectTransaction(transaction.transactionId)
        : bookingFinanceService.holdTransaction(transaction.transactionId))
  }
  const handleSettlement = (transaction: FinancialTransaction) => {
    const vendorId = transaction.vendor.id
    if (typeof vendorId !== 'string') {
      toast.error('The transaction response did not include a vendor ID; settlement cannot be initiated.')
      return
    }
    if (!window.confirm(`Initiate settlement for ${personName(transaction.vendor)}? The backend will determine the eligible amount.`)) return
    mutation.mutate(() => bookingFinanceService.startVendorSettlement(vendorId))
  }
  const title = pendingOnly ? 'Pending Settlements' : vendor ? 'Vendor Wallet Transactions' : 'Wallet Transactions'
  const result = query.data?.page
  const data = result?.data ?? result?.items ?? []

  return (
    <div className="space-y-5">
      <FinanceHeading title={title} description={pendingOnly && vendor ? 'Eligible transactions for the authenticated vendor, as returned by the vendor finance API.' : vendor ? 'Transactions for the authenticated vendor account.' : 'Server-filtered booking finance transactions and approval states.'} />
      {!pendingOnly && (
        <section aria-label="Transaction filters" className="flex flex-wrap items-end gap-3 rounded-lg border bg-card p-4">
          <div className="min-w-[220px] flex-1 space-y-1"><Label htmlFor="finance-search">Search</Label><Input id="finance-search" value={searchText} onChange={(event) => { setSearchText(event.target.value); setPage(1) }} placeholder="Booking, customer or vendor" /></div>
          {!vendor && <div className="space-y-1"><Label htmlFor="approval-filter">Approval status</Label><select id="approval-filter" className="h-10 rounded-md border bg-background px-3 text-sm" value={approvalStatus} onChange={(event) => { setApprovalStatus(event.target.value); setPage(1) }}><option value="">All</option>{['PENDING', 'HELD', 'APPROVED', 'REJECTED', 'MANUAL_REVIEW'].map((status) => <option key={status}>{status}</option>)}</select></div>}
          <div className="space-y-1"><Label htmlFor="settlement-filter">Settlement status</Label><select id="settlement-filter" className="h-10 rounded-md border bg-background px-3 text-sm" value={settlementStatus} onChange={(event) => { setSettlementStatus(event.target.value); setPage(1) }}><option value="">All</option>{['NOT_READY', 'ELIGIBLE', 'PROCESSING', 'PAID', 'FAILED', 'REVERSED', 'MANUAL_REVIEW'].map((status) => <option key={status}>{status}</option>)}</select></div>
          <div className="space-y-1"><Label htmlFor="payment-filter">Payment status</Label><select id="payment-filter" className="h-10 rounded-md border bg-background px-3 text-sm" value={paymentStatus} onChange={(event) => { setPaymentStatus(event.target.value); setPage(1) }}><option value="">All</option><option value="COMPLETED">COMPLETED</option></select></div>
          <div className="space-y-1"><Label htmlFor="transaction-type-filter">Transaction type</Label><Input id="transaction-type-filter" value={transactionType} onChange={(event) => { setTransactionType(event.target.value); setPage(1) }} /></div>
          <div className="space-y-1"><Label htmlFor="transaction-from">From</Label><Input id="transaction-from" type="date" value={startDate} onChange={(event) => { setStartDate(event.target.value); setPage(1) }} /></div>
          <div className="space-y-1"><Label htmlFor="transaction-to">To</Label><Input id="transaction-to" type="date" value={endDate} onChange={(event) => { setEndDate(event.target.value); setPage(1) }} /></div>
          {!vendor && <SearchableSelect label="Vendor" value={vendorId} valueLabel={vendorName} queryKey={['booking-finance-lookups', 'vendors']} loadOptions={loadAdminLookup('vendors')} onChange={(value, option) => { setVendorId(value); setVendorName(option?.name ?? ''); setPage(1) }} />}
          {!vendor && <SearchableSelect label="Salon" value={salonId} valueLabel={salonName} queryKey={['booking-finance-lookups', 'salons']} loadOptions={loadAdminLookup('salons')} onChange={(value, option) => { setSalonId(value); setSalonName(option?.name ?? ''); setBranchId(''); setBranchName(''); setPage(1) }} />}
          {!vendor && hasBranchAccess && <SearchableSelect label="Branch" value={branchId} valueLabel={branchName} queryKey={['booking-finance-lookups', 'branches', salonName]} loadOptions={loadAdminLookup('branches', salonName || undefined)} onChange={(value, option) => { setBranchId(value); setBranchName(option?.name ?? ''); setPage(1) }} />}
          {!vendor && <SearchableSelect label="Customer" value={customerId} valueLabel={customerName} queryKey={['booking-finance-lookups', 'customers']} loadOptions={loadAdminLookup('customers')} onChange={(value, option) => { setCustomerId(value); setCustomerName(option?.name ?? ''); setPage(1) }} />}
          <div className="space-y-1"><Label htmlFor="booking-id-filter">Booking ID</Label><Input id="booking-id-filter" value={bookingId} onChange={(event) => { setBookingId(event.target.value); setPage(1) }} /></div>
          <Button variant="outline" onClick={() => { setSearchText(''); setSearch(''); setApprovalStatus(''); setSettlementStatus(''); setPaymentStatus(''); setTransactionType(''); setStartDate(''); setEndDate(''); setVendorId(''); setVendorName(''); setSalonId(''); setSalonName(''); setBranchId(''); setBranchName(''); setCustomerId(''); setCustomerName(''); setBookingId(''); setPage(1) }}>Clear all</Button>
        </section>
      )}
      {pendingOnly && query.data?.pending && (
        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <ValueCard label="Ready to send today" value={query.data.pending.todaySettlementAmount} format="wallet-money" />
          <ValueCard label="Eligible vendors" value={query.data.pending.eligibleVendorCount} />
          <ValueCard label="Eligible transactions" value={query.data.pending.eligibleTransactionCount} />
          <ValueCard label="Next settlement" value={query.data.pending.nextSettlementAt ? dateText(query.data.pending.nextSettlementAt) : 'Not scheduled'} format="text" />
          <ValueCard label="Pending approval" value={query.data.pending.pendingApprovalAmount} format="wallet-money" />
          <ValueCard label="Processing" value={query.data.pending.processingAmount} format="wallet-money" />
          <ValueCard label="Already settled today" value={query.data.dashboard?.settlement.settledToday} format="wallet-money" />
          <ValueCard label="Failed" value={query.data.pending.failedAmount} format="wallet-money" />
        </section>
      )}
      {query.isError ? <RequestState loading={false} error retry={() => void query.refetch()} /> : query.isLoading ? <WalletTableSkeleton /> : (
        <Card>
          {data.length ? <TransactionTable rows={data} vendor={vendor} showActions={showApprovalActions} onAction={handleAction} onSettle={showSettlementActions ? handleSettlement : undefined} isPending={mutation.isPending} /> : <CardContent className="pt-6"><EmptyState /></CardContent>}
          <Pagination result={result} page={page} setPage={setPage} isFetching={query.isFetching} />
        </Card>
      )}
    </div>
  )
}

function TransactionDetailView({ vendor = false }: { vendor?: boolean }) {
  const { id = '' } = useParams()
  const { hasPermission } = usePermissionContext()
  const { hasAccess: hasBranchAccess } = useBranchAccess()
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: [vendor ? 'vendor-finance' : 'booking-finance', 'transaction', id],
    queryFn: ({ signal }) => vendor ? bookingFinanceService.getVendorTransaction(id, signal) : bookingFinanceService.getTransaction(id, signal),
    enabled: Boolean(id),
    staleTime: 20_000,
    retry: 1,
  })
  const transaction = query.data
  const decision = useMutation({
    mutationFn: (action: 'approve' | 'reject' | 'hold') => action === 'approve'
      ? bookingFinanceService.approveTransaction(id)
      : action === 'reject'
        ? bookingFinanceService.rejectTransaction(id)
        : bookingFinanceService.holdTransaction(id),
    onSuccess: async () => {
      toast.success('Transaction status updated.')
      await queryClient.invalidateQueries({ queryKey: ['booking-finance'] })
      await queryClient.invalidateQueries({ queryKey: ['vendor-finance'] })
    },
    onError: (error) => toast.error(errorText(error)),
  })
  const entries = transaction?.walletEntries ?? []
  const settlements = transaction?.settlements ?? []
  const logs = transaction?.auditLogs ?? []
  const canDecide = !vendor && hasPermission('booking-finance.approve') && (transaction?.approvalStatus === 'PENDING' || transaction?.approvalStatus === 'HELD')
  const performDecision = (action: 'approve' | 'reject' | 'hold') => {
    if (!transaction) return
    if (!window.confirm(`${action === 'approve' ? 'Approve' : action === 'reject' ? 'Reject' : 'Hold'} vendor payable ${money(transaction.vendorPayableAmount)}?`)) return
    decision.mutate(action)
  }

  return (
    <div className="space-y-5">
      <FinanceHeading title="Transaction details" description="Booking finance, wallet movements, linked settlements and backend audit events." />
      {query.isError ? <RequestState loading={false} error retry={() => void query.refetch()} /> : query.isLoading ? <RequestState loading error={false} retry={() => undefined} /> : transaction && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="break-all font-mono text-sm">{transaction.transactionId}</p>
            {canDecide && <div className="flex gap-2">
              <Button disabled={decision.isPending} onClick={() => performDecision('approve')}>Approve</Button>
              <Button variant="outline" disabled={decision.isPending} onClick={() => performDecision('reject')}>Reject</Button>
              <Button variant="ghost" disabled={decision.isPending} onClick={() => performDecision('hold')}>Hold</Button>
            </div>}
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card><CardHeader><CardTitle className="text-base">Booking information</CardTitle></CardHeader><CardContent className="grid grid-cols-2 gap-3 text-sm">
              <Info label="Booking ID" value={transaction.bookingId} /><Info label="Customer" value={personName(transaction.customer)} /><Info label="Vendor" value={personName(transaction.vendor)} /><Info label="Salon" value={objectText(transaction.salon, 'name')} />{hasBranchAccess && <Info label="Branch" value={objectText(transaction.branch, 'name')} />}<Info label="Finance transaction created" value={dateText(transaction.createdAt)} />
            </CardContent></Card>
            <Card><CardHeader><CardTitle className="text-base">Financial information</CardTitle></CardHeader><CardContent className="grid grid-cols-2 gap-3 text-sm">
              <Info label="Booking amount" value={money(transaction.bookingAmount)} /><Info label="Commission rate" value={transaction.commissionRate ?? '—'} /><Info label="Commission amount" value={money(transaction.commissionAmount)} /><Info label="Vendor gross" value={money(transaction.vendorGrossAmount)} /><Info label="Vendor payable" value={money(transaction.vendorPayableAmount)} /><Info label="Approval status" value={transaction.approvalStatus} /><Info label="Settlement status" value={transaction.settlementStatus} /><Info label="Payment status" value={transaction.paymentStatus} />
            </CardContent></Card>
            <Card><CardHeader><CardTitle className="text-base">Wallet and payment</CardTitle></CardHeader><CardContent className="grid grid-cols-2 gap-3 text-sm">
              <Info label="Transaction type" value={transaction.transactionType} /><Info label="Payment reference" value={transaction.razorpayReference ?? '—'} /><Info label="Approved at" value={dateText(transaction.approvedAt)} /><Info label="Settled at" value={dateText(transaction.settledAt)} />
            </CardContent></Card>
            <Card><CardHeader><CardTitle className="text-base">Booking payload</CardTitle></CardHeader><CardContent><pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words text-xs">{transaction.booking ? JSON.stringify(transaction.booking, null, 2) : 'No booking detail was returned.'}</pre></CardContent></Card>
          </div>
          <RecordList title="Wallet entries" items={entries} />
          <RecordList title="Linked settlements" items={settlements} />
          <RecordList title="Audit timeline" items={logs} />
        </>
      )}
    </div>
  )
}

function Info({ label, value }: { label: string; value: string }) {
  return <div className="min-w-0"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 break-words font-medium">{value}</p></div>
}

function RecordList({ title, items }: { title: string; items: Record<string, unknown>[] }) {
  return (
    <Card><CardHeader><CardTitle className="text-base">{title}</CardTitle></CardHeader><CardContent>
      {!items.length ? <p className="text-sm text-muted-foreground">No {title.toLowerCase()} were returned.</p> : (
        <ol className="space-y-3">
          {items.map((item, index) => <li key={String(item.id ?? item.settlementId ?? `${title}-${index}`)} className="rounded-md border p-3">
            <p className="font-medium">{String(item.action ?? item.type ?? item.status ?? item.description ?? title)}</p>
            <div className="mt-2 grid gap-x-5 gap-y-1 text-xs text-muted-foreground sm:grid-cols-2">
              {Object.entries(item).filter(([key, value]) => !['id', 'details'].includes(key) && (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean')).map(([key, value]) => <span key={key} className="break-all">{key}: {String(value)}</span>)}
            </div>
            {item.details !== undefined && <pre className="mt-2 overflow-auto whitespace-pre-wrap break-words text-xs">{JSON.stringify(item.details, null, 2)}</pre>}
          </li>)}
        </ol>
      )}
    </CardContent></Card>
  )
}

function SettlementListView({ vendor = false }: { vendor?: boolean }) {
  const { hasPermission } = usePermissionContext()
  const { hasAccess: hasBranchAccess } = useBranchAccess()
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState('')
  const filters = useMemo<FinanceFilters>(() => ({ page, limit: 20, ...(status ? { status: status as FinanceFilters['status'] } : {}) }), [page, status])
  const query = useQuery({
    queryKey: [vendor ? 'vendor-finance' : 'booking-finance', 'settlements', filters],
    queryFn: ({ signal }) => vendor ? bookingFinanceService.getVendorSettlements(filters, signal) : bookingFinanceService.getSettlements(filters, signal),
    staleTime: 20_000,
    retry: 1,
  })
  const mutation = useFinanceMutation('Settlement action completed.')
  const canSettle = !vendor && hasPermission('booking-finance.settle')
  const rows = query.data?.data ?? query.data?.items ?? []
  const prefix = '/booking/commission/settlements'

  return (
    <div className="space-y-5">
      <FinanceHeading title={vendor ? 'Vendor Settlement History' : 'Settlement History'} description={vendor ? 'Settlement records for the authenticated vendor.' : 'Backend settlement records and payout status.'} />
      {!vendor && <div className="flex flex-wrap items-end gap-3"><div className="space-y-1"><Label htmlFor="settlement-status-filter">Status</Label><select id="settlement-status-filter" className="h-10 rounded-md border bg-background px-3 text-sm" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1) }}><option value="">All statuses</option>{['PROCESSING', 'PENDING', 'QUEUED', 'PAID', 'FAILED', 'REVERSED', 'MANUAL_REVIEW'].map((item) => <option key={item}>{item}</option>)}</select></div></div>}
      {query.isError ? <RequestState loading={false} error retry={() => void query.refetch()} /> : query.isLoading ? <RequestState loading error={false} retry={() => undefined} /> : (
        <Card>
          {rows.length ? <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-left text-sm">
            <thead className="bg-muted/60 text-xs uppercase text-muted-foreground"><tr><th className="p-3">Settlement ID</th><th className="p-3">Vendor</th><th className="p-3">Salon</th>{hasBranchAccess && <th className="p-3">Branch</th>}<th className="p-3">Amount</th><th className="p-3">Status</th><th className="p-3">Razorpay Reference</th><th className="p-3">Initiated</th><th className="p-3">Completed</th><th className="p-3">Failure reason</th><th className="p-3">Actions</th></tr></thead>
            <tbody className="divide-y">{rows.map((item) => <tr key={item.settlementId}>
              <td className="p-3 font-mono text-xs">{vendor ? item.settlementId : <Link className="text-primary hover:underline" to={`${prefix}/${item.settlementId}`}>{item.settlementId}</Link>}</td><td className="p-3">{personName(item.vendor)}</td>
              <td className="p-3">{objectText(item.salon, 'name')}</td>{hasBranchAccess && <td className="p-3">{objectText(item.branch, 'name')}</td>}<td className="p-3 tabular-nums">{walletMoney(item.amount)}</td><td className="p-3">{item.status}</td>
              <td className="p-3 font-mono text-xs">{item.razorpayReference ?? '—'}</td><td className="p-3">{dateText(item.initiatedAt)}</td><td className="p-3">{dateText(item.completedAt)}</td><td className="p-3">{item.failureReason ?? '—'}</td>
              <td className="p-3"><div className="flex gap-2">
                {canSettle && ['PROCESSING', 'PENDING', 'QUEUED'].includes(item.status) && <Button size="sm" disabled={mutation.isPending} onClick={() => { if (window.confirm(`Process settlement ${item.settlementId} for ${walletMoney(item.amount)}?`)) mutation.mutate(() => bookingFinanceService.processSettlement(item.settlementId)) }}>Process</Button>}
                {canSettle && ['FAILED', 'REVERSED'].includes(item.status) && <Button size="sm" variant="outline" disabled={mutation.isPending} onClick={() => { if (window.confirm(`Retry settlement ${item.settlementId}?`)) mutation.mutate(() => bookingFinanceService.retrySettlement(item.settlementId)) }}>Retry</Button>}
                {!vendor && <Link className="self-center text-primary hover:underline" to={`${prefix}/${item.settlementId}`}>View</Link>}
              </div></td>
            </tr>)}</tbody>
          </table></div> : <CardContent className="pt-6"><EmptyState /></CardContent>}
          <Pagination result={query.data} page={page} setPage={setPage} isFetching={query.isFetching} />
        </Card>
      )}
    </div>
  )
}

function SettlementDetailView({ vendor = false }: { vendor?: boolean }) {
  const { id = '' } = useParams()
  const query = useQuery({
    queryKey: [vendor ? 'vendor-finance' : 'booking-finance', 'settlement', id],
    queryFn: ({ signal }) => bookingFinanceService.getSettlement(id, signal),
    enabled: Boolean(id) && !vendor,
    staleTime: 20_000,
    retry: 1,
  })
  const settlement = query.data
  if (vendor) {
    return <div role="alert" className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-5 text-sm">The vendor finance API exposes a paginated settlement list but no settlement-by-ID endpoint. No administrative endpoint was called.</div>
  }
  return (
    <div className="space-y-5">
      <FinanceHeading title="Settlement details" description="Settlement status, payout reference and audit events from the finance API." />
      {query.isError ? <RequestState loading={false} error retry={() => void query.refetch()} /> : query.isLoading ? <RequestState loading error={false} retry={() => undefined} /> : settlement && <>
        <Card><CardHeader><CardTitle className="text-base">Settlement</CardTitle></CardHeader><CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Info label="Settlement ID" value={settlement.settlementId} /><Info label="Vendor" value={personName(settlement.vendor)} /><Info label="Amount" value={walletMoney(settlement.amount)} /><Info label="Status" value={settlement.status} /><Info label="Razorpay reference" value={settlement.razorpayReference ?? '—'} /><Info label="Initiated" value={dateText(settlement.initiatedAt)} /><Info label="Completed" value={dateText(settlement.completedAt)} /><Info label="Failure reason" value={settlement.failureReason ?? '—'} />
        </CardContent></Card>
        <RecordList title="Audit timeline" items={settlement.auditLogs ?? []} />
        <RecordList title="Related booking transactions" items={Array.isArray(settlement.bookingTransactions) ? settlement.bookingTransactions as Record<string, unknown>[] : []} />
      </>}
    </div>
  )
}

function CommissionSettingsView() {
  const queryClient = useQueryClient()
  const query = useQuery({ queryKey: ['booking-finance', 'commission-settings'], queryFn: ({ signal }) => bookingFinanceService.getCommissionSettings(signal), retry: 1 })
  const { hasPermission } = usePermissionContext()
  const canConfigure = hasPermission('booking-finance.configure')
  const [commissionTypeDraft, setCommissionTypeDraft] = useState<'PERCENTAGE' | 'FIXED'>()
  const [commissionValueDraft, setCommissionValueDraft] = useState<string>()
  const [currencyDraft, setCurrencyDraft] = useState<string>()
  const commissionType = commissionTypeDraft ?? query.data?.commissionType ?? 'PERCENTAGE'
  const commissionValue = commissionValueDraft ?? (query.data ? String(query.data.commissionValue) : '')
  const currency = currencyDraft ?? query.data?.currency ?? 'INR'
  const mutation = useMutation({
    mutationFn: () => bookingFinanceService.updateCommissionSettings({ commissionType, commissionValue: Number(commissionValue), currency }),
    onSuccess: async () => {
      setCommissionTypeDraft(undefined)
      setCommissionValueDraft(undefined)
      setCurrencyDraft(undefined)
      toast.success('Commission settings updated.')
      await queryClient.invalidateQueries({ queryKey: ['booking-finance', 'commission-settings'] })
      await query.refetch()
    },
    onError: (error) => toast.error(errorText(error)),
  })
  return (
    <div className="space-y-5">
      <FinanceHeading title="Commission Settings" description="Configure the commission rule that the backend applies to new eligible transactions." />
      {query.isError ? <RequestState loading={false} error={query.error} retry={() => void query.refetch()} /> : query.isLoading ? <RequestState loading retry={() => undefined} /> : (
        <Card><CardContent className="max-w-2xl space-y-5 p-6">
          {!query.data && <p className="text-sm text-muted-foreground">The API returned no active commission rule. Enter a rule to create one.</p>}
          {query.data && <div className="grid gap-3 rounded-md bg-muted/40 p-4 sm:grid-cols-2"><Info label="Current status" value={query.data.status} /><Info label="Effective from" value={dateText(query.data.effectiveFrom)} /></div>}
          <div className="space-y-2"><Label htmlFor="commission-type">Commission type</Label><select id="commission-type" disabled={!canConfigure} className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={commissionType} onChange={(event) => setCommissionTypeDraft(event.target.value as 'PERCENTAGE' | 'FIXED')}><option value="PERCENTAGE">Percentage</option><option value="FIXED">Fixed</option></select></div>
          <div className="space-y-2"><Label htmlFor="commission-value">Commission value</Label><Input id="commission-value" type="number" min="0" step="any" required readOnly={!canConfigure} value={commissionValue} onChange={(event) => setCommissionValueDraft(event.target.value)} /></div>
          <div className="space-y-2"><Label htmlFor="commission-currency">Currency</Label><Input id="commission-currency" minLength={3} maxLength={3} required readOnly={!canConfigure} value={currency} onChange={(event) => setCurrencyDraft(event.target.value.toUpperCase())} /></div>
          <p className="text-sm text-amber-700 dark:text-amber-400">Commission configuration applies to new eligible transactions. Historical transactions are not recalculated.</p>
          {canConfigure && <Button disabled={mutation.isPending || !commissionValue || Number(commissionValue) < 0 || currency.length !== 3} onClick={() => mutation.mutate()}>{mutation.isPending ? 'Saving…' : 'Save commission settings'}</Button>}
        </CardContent></Card>
      )}
    </div>
  )
}

function SettlementSettingsView() {
  const queryClient = useQueryClient()
  const query = useQuery({ queryKey: ['booking-finance', 'settlement-settings'], queryFn: ({ signal }) => bookingFinanceService.getSettlementSettings(signal), retry: 1 })
  const { hasPermission } = usePermissionContext()
  const canConfigure = hasPermission('booking-finance.configure')
  const [settlementModeDraft, setSettlementModeDraft] = useState<'MANUAL' | 'AUTOMATIC'>()
  const [intervalValueDraft, setIntervalValueDraft] = useState<string>()
  const [intervalUnitDraft, setIntervalUnitDraft] = useState<'SECONDS' | 'MINUTES' | 'HOURS' | 'DAYS' | 'WEEKS' | 'MONTHS'>()
  const [minimumSettlementAmountDraft, setMinimumSettlementAmountDraft] = useState<string>()
  const [autoSettlementEnabledDraft, setAutoSettlementEnabledDraft] = useState<boolean>()
  const [sourceAccountNumber, setSourceAccountNumber] = useState('')
  const [payoutModeDraft, setPayoutModeDraft] = useState<'' | 'IMPS' | 'NEFT' | 'RTGS' | 'UPI'>('')
  const settlementMode = settlementModeDraft ?? query.data?.settlementMode ?? 'MANUAL'
  const intervalValue = intervalValueDraft ?? (query.data ? String(query.data.intervalValue) : '1')
  const intervalUnit = intervalUnitDraft ?? query.data?.intervalUnit ?? 'DAYS'
  const minimumSettlementAmount = minimumSettlementAmountDraft ?? query.data?.minimumSettlementAmount ?? '0'
  const autoSettlementEnabled = autoSettlementEnabledDraft ?? query.data?.autoSettlementEnabled ?? false
  const payoutMode = payoutModeDraft
  const mutation = useMutation({
    mutationFn: () => {
      if (!payoutMode) throw new Error('Select a payout mode before saving settlement settings.')
      return bookingFinanceService.updateSettlementSettings({
        settlementMode,
        intervalValue: Number(intervalValue),
        intervalUnit,
        minimumSettlementAmount: Number(minimumSettlementAmount),
        autoSettlementEnabled,
        ...(sourceAccountNumber.trim() ? { sourceAccountNumber: sourceAccountNumber.trim() } : {}),
        payoutMode,
      })
    },
    onSuccess: async () => {
      setSourceAccountNumber('')
      toast.success('Settlement settings updated.')
      await queryClient.invalidateQueries({ queryKey: ['booking-finance'] })
    },
    onError: (error) => toast.error(errorText(error)),
  })
  return (
    <div className="space-y-5">
      <FinanceHeading title="Settlement Settings" description="Configure backend settlement schedule, minimum and payout mode." />
      {query.isError ? <RequestState loading={false} error retry={() => void query.refetch()} /> : query.isLoading ? <RequestState loading error={false} retry={() => undefined} /> : (
        <Card><CardContent className="grid max-w-3xl gap-5 p-6 sm:grid-cols-2">
          <div className="space-y-2"><Label htmlFor="settlement-mode">Settlement mode</Label><select id="settlement-mode" disabled={!canConfigure} className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={settlementMode} onChange={(event) => setSettlementModeDraft(event.target.value as 'MANUAL' | 'AUTOMATIC')}><option value="MANUAL">Manual</option><option value="AUTOMATIC">Automatic</option></select></div>
          <div className="space-y-2"><Label htmlFor="settlement-frequency-value">Every</Label><Input id="settlement-frequency-value" type="number" min="1" step="1" required readOnly={!canConfigure} value={intervalValue} onChange={(event) => setIntervalValueDraft(event.target.value)} /></div>
          <div className="space-y-2"><Label htmlFor="settlement-frequency-unit">Interval unit</Label><select id="settlement-frequency-unit" disabled={!canConfigure} className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={intervalUnit} onChange={(event) => setIntervalUnitDraft(event.target.value as typeof intervalUnit)}>{['SECONDS', 'MINUTES', 'HOURS', 'DAYS', 'WEEKS', 'MONTHS'].map((unit) => <option key={unit} value={unit}>{unit.toLowerCase()}</option>)}</select></div>
          <div className="space-y-2"><Label htmlFor="settlement-minimum">Minimum settlement amount</Label><Input id="settlement-minimum" type="number" min="0" step="any" required readOnly={!canConfigure} value={minimumSettlementAmount} onChange={(event) => setMinimumSettlementAmountDraft(event.target.value)} /></div>
          <div className="space-y-2"><Label htmlFor="payout-mode">Payout mode</Label><select id="payout-mode" disabled={!canConfigure} required className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={payoutMode} onChange={(event) => setPayoutModeDraft(event.target.value as typeof payoutMode)}><option value="">Select payout mode</option>{['IMPS', 'NEFT', 'RTGS', 'UPI'].map((mode) => <option key={mode}>{mode}</option>)}</select></div>
          <div className="space-y-2"><Label htmlFor="platform-source-account">Platform source account (optional update)</Label><Input id="platform-source-account" disabled={!canConfigure} type="password" autoComplete="new-password" value={sourceAccountNumber} onChange={(event) => setSourceAccountNumber(event.target.value)} placeholder={query.data?.sourceAccountNumber ?? 'Leave blank to keep existing account'} /></div>
          <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" disabled={!canConfigure} checked={autoSettlementEnabled} onChange={(event) => setAutoSettlementEnabledDraft(event.target.checked)} />Enable automatic settlements</label>
          <p className="text-sm text-muted-foreground sm:col-span-2">The documented settings response does not include the current payout mode, so select a mode before saving.</p>
          <div className="rounded-md bg-muted/40 p-4 text-sm sm:col-span-2">
            <p>Source account configured: {query.data?.sourceAccountConfigured ? 'Yes' : 'No'}</p>
            <p>Next settlement: {query.data?.nextSettlementAt ? dateText(query.data.nextSettlementAt) : 'Not scheduled'}</p>
          </div>
          {canConfigure && <Button className="sm:col-span-2 sm:w-fit" disabled={mutation.isPending || !payoutMode || !Number.isInteger(Number(intervalValue)) || Number(intervalValue) <= 0 || Number(minimumSettlementAmount) < 0 || (autoSettlementEnabled && settlementMode !== 'AUTOMATIC')} onClick={() => mutation.mutate()}>{mutation.isPending ? 'Saving…' : 'Save settlement settings'}</Button>}
        </CardContent></Card>
      )}
    </div>
  )
}

function VendorWalletActivityTable({ rows }: { rows: VendorWalletActivity[] }) {
  const { hasAccess: hasBranchAccess } = useBranchAccess()
  if (!rows.length) return <EmptyState>No wallet transactions found.</EmptyState>
  return <div className="overflow-x-auto rounded-lg border">
    <table className="w-full min-w-[1050px] text-left text-sm">
      <thead className="bg-muted/60 text-xs uppercase text-muted-foreground"><tr>
        <th className="p-3">Date</th><th className="p-3">Transaction Type</th><th className="p-3">Credit / Debit</th><th className="p-3">Reference</th><th className="p-3">Booking Number</th>
        <th className="p-3">Description</th><th className="p-3">Salon</th>{hasBranchAccess && <th className="p-3">Branch</th>}<th className="p-3">Amount</th><th className="p-3">Payment Method</th><th className="p-3">Updated Balance</th><th className="p-3">Status</th><th className="p-3">Action</th>
      </tr></thead>
      <tbody className="divide-y">{rows.map((row) => <tr key={row.id}>
        <td className="p-3">{dateText(row.createdAt)}</td><td className="p-3">{row.type || '—'}</td><td className="p-3">{walletDirection(row.type, row.direction)}</td><td className="p-3 font-mono text-xs">{row.transactionReference || row.id}</td>
        <td className="p-3">{row.bookingNumber ?? '—'}</td><td className="p-3">{row.description || row.type || 'Wallet transaction'}</td><td className="p-3">{row.salonName ?? '—'}</td>{hasBranchAccess && <td className="p-3">{row.branchName ?? '—'}</td>}
        <td className="p-3 tabular-nums">{walletMoney(row.amount)}</td><td className="p-3">{row.paymentMethod ?? '—'}</td><td className="p-3 tabular-nums">{walletMoney(row.balanceAfter)}</td><td className="p-3">{row.status || '—'}</td>
        <td className="p-3"><Link className="text-primary hover:underline" to={`/vendor/finance/wallet/transactions/${encodeURIComponent(row.id)}`}>View</Link></td>
      </tr>)}</tbody>
    </table>
  </div>
}

function VendorWalletEntriesView() {
  const { hasAccess: hasBranchAccess } = useBranchAccess()
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [transactionType, setTransactionType] = useState('')
  const [status, setStatus] = useState('')
  const [bookingNumber, setBookingNumber] = useState('')
  const [transactionReference, setTransactionReference] = useState('')
  const [salon, setSalon] = useState<{ id: string; name: string } | null>(null)
  const [branch, setBranch] = useState<{ id: string; name: string } | null>(null)
  const filters = {
    page,
    limit: 10,
    sortBy: 'createdAt' as const,
    sortOrder: 'desc' as const,
    ...(search.trim() ? { search: search.trim() } : {}),
    ...(bookingNumber.trim() ? { bookingNumber: bookingNumber.trim() } : {}),
    ...(transactionReference.trim() ? { transactionReference: transactionReference.trim() } : {}),
    ...(salon ? { salonName: salon.name } : {}),
    ...(hasBranchAccess && branch ? { branchName: branch.name } : {}),
    ...(startDate ? { startDate: new Date(`${startDate}T00:00:00.000Z`).toISOString() } : {}),
    ...(endDate ? { endDate: new Date(`${endDate}T23:59:59.999Z`).toISOString() } : {}),
    ...(transactionType ? { type: transactionType } : {}),
    ...(status ? { status } : {}),
  }
  const query = useQuery({
    queryKey: ['vendor-finance', 'wallet-entries', filters],
    queryFn: ({ signal }) => bookingFinanceService.getVendorWalletEntries(filters, signal),
    retry: 1,
    placeholderData: (previous) => previous,
  })
  const resetPage = (setter: (value: string) => void, value: string) => { setter(value); setPage(1) }
  const loadLookup = (type: 'salons' | 'branches', salonId?: string) =>
    async (searchTerm: string, lookupPage: number, signal: AbortSignal): Promise<SearchableOptionPage> => {
      const result = await bookingFinanceService.getVendorFinanceLookup(type, searchTerm, lookupPage, signal, salonId)
      return {
        items: result.data.map(({ id, name }) => ({ id, name })),
        hasMore: result.pagination.page < result.pagination.totalPages,
        nextPage: result.pagination.page + 1,
      }
    }
  return <div className="space-y-4">
    <FinanceHeading title="Wallet Transactions" description="Transaction ledger and balance changes for the authenticated vendor." />
    <div className="grid gap-3 rounded-lg border bg-card p-4 sm:grid-cols-2 lg:grid-cols-4">
      <div className="space-y-1"><Label htmlFor="vendor-wallet-search">Search</Label><Input id="vendor-wallet-search" value={search} onChange={(event) => resetPage(setSearch, event.target.value)} placeholder="Search reference or description" /></div>
      <div className="space-y-1"><Label htmlFor="vendor-wallet-from">From</Label><Input id="vendor-wallet-from" type="date" value={startDate} onChange={(event) => resetPage(setStartDate, event.target.value)} /></div>
      <div className="space-y-1"><Label htmlFor="vendor-wallet-to">To</Label><Input id="vendor-wallet-to" type="date" value={endDate} onChange={(event) => resetPage(setEndDate, event.target.value)} /></div>
      <div className="space-y-1"><Label htmlFor="vendor-wallet-type">Transaction Type</Label><select id="vendor-wallet-type" className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={transactionType} onChange={(event) => resetPage(setTransactionType, event.target.value)}><option value="">All types</option>{['BOOKING_PENDING_CREDIT', 'PENDING_RELEASE', 'VENDOR_PAYABLE_CREDIT', 'COMMISSION_DEBIT', 'SETTLEMENT_INITIATED', 'SETTLEMENT_PAID', 'SETTLEMENT_RETURNED', 'CANCELLATION_REVERSAL', 'MANUAL_ADJUSTMENT'].map((type) => <option key={type}>{type}</option>)}</select></div>
      <div className="space-y-1"><Label htmlFor="vendor-wallet-status">Status</Label><select id="vendor-wallet-status" className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={status} onChange={(event) => resetPage(setStatus, event.target.value)}><option value="">All statuses</option>{['PROCESSING', 'PENDING', 'QUEUED', 'PAID', 'FAILED', 'REVERSED', 'MANUAL_REVIEW'].map((item) => <option key={item}>{item}</option>)}</select></div>
      <SearchableSelect label="Salon" value={salon?.id} valueLabel={salon?.name} queryKey={['vendor-finance-lookups', 'salons']} loadOptions={loadLookup('salons')} onChange={(value, option) => { setSalon(value && option ? { id: value, name: option.name } : null); setBranch(null); setPage(1) }} />
      {hasBranchAccess && <SearchableSelect label="Branch" value={branch?.id} valueLabel={branch?.name} queryKey={['vendor-finance-lookups', 'branches', salon?.id ?? 'all']} loadOptions={loadLookup('branches', salon?.id)} onChange={(value, option) => { setBranch(value && option ? { id: value, name: option.name } : null); setPage(1) }} />}
      <div className="space-y-1"><Label htmlFor="vendor-wallet-booking">Booking</Label><Input id="vendor-wallet-booking" value={bookingNumber} onChange={(event) => resetPage(setBookingNumber, event.target.value)} placeholder="Booking number" /></div>
      <div className="space-y-1"><Label htmlFor="vendor-wallet-reference">Transaction Reference</Label><Input id="vendor-wallet-reference" value={transactionReference} onChange={(event) => resetPage(setTransactionReference, event.target.value)} placeholder="Reference" /></div>
    </div>
    {query.isError ? <RequestState loading={false} error={query.error} retry={() => void query.refetch()} /> : query.isLoading ? <WalletTableSkeleton /> : <>
      <VendorWalletActivityTable rows={query.data?.data ?? []} />
      <Pagination result={query.data} page={page} setPage={setPage} isFetching={query.isFetching} />
    </>}
  </div>
}

function VendorWalletEntryDetailView() {
  const { id = '' } = useParams()
  const { hasAccess: hasBranchAccess } = useBranchAccess()
  const query = useQuery({
    queryKey: ['vendor-finance', 'wallet-entry', id],
    queryFn: ({ signal }) => bookingFinanceService.getVendorWalletEntry(id, signal),
    enabled: Boolean(id),
    retry: 1,
  })
  const entry = query.data
  return <div className="space-y-5">
    <div className="flex items-center justify-between gap-3"><FinanceHeading title="Wallet Transaction" description="Transaction details returned by the vendor wallet ledger." /><Link className="text-sm text-primary hover:underline" to="/vendor/finance/wallet/transactions">Back to transactions</Link></div>
    {query.isError ? <RequestState loading={false} error={query.error} retry={() => void query.refetch()} /> : query.isLoading ? <RequestState loading retry={() => undefined} /> : entry && <Card><CardContent className="grid gap-4 p-6 sm:grid-cols-2 lg:grid-cols-3">
      <Info label="Transaction Reference" value={entry.transactionReference} /><Info label="Booking Number" value={entry.bookingNumber ?? '—'} />
      <Info label="Salon" value={entry.salonName ?? '—'} />{hasBranchAccess && <Info label="Branch" value={entry.branchName ?? '—'} />}
      <Info label="Transaction Type" value={entry.type} /><Info label="Wallet Bucket" value={entry.bucket} />
      <Info label="Commission" value={walletMoney(entry.commissionAmount)} />
      <Info label="Amount" value={walletMoney(entry.amount)} /><Info label="Balance Before" value={walletMoney(entry.balanceBefore)} />
      <Info label="Balance After" value={walletMoney(entry.balanceAfter)} /><Info label="Status" value={entry.status || '—'} /><Info label="Created" value={dateText(entry.createdAt)} />
      <div className="sm:col-span-2 lg:col-span-3"><Info label="Description" value={entry.description ?? '—'} /></div>
    </CardContent></Card>}
  </div>
}

function VendorWalletView() {
  const path = useLocation().pathname
  const section = path.endsWith('/transactions') ? 'transactions' : path.endsWith('/settlements') ? 'settlements' : 'overview'
  const { hasMenuAccess } = usePermissionContext()
  const query = useQuery({
    queryKey: ['vendor-finance', 'wallet-summary'],
    queryFn: ({ signal }) => bookingFinanceService.getVendorWallet(signal),
    staleTime: 30_000,
    retry: 1,
    enabled: section === 'overview',
  })
  const data = query.data
  return (
    <div className="space-y-5">
      <FinanceHeading title="Vendor Wallet" description="Wallet balances and financial records returned for the authenticated vendor only." />
      <nav className="flex flex-wrap gap-2" aria-label="Vendor wallet sections">
        {[
          ['overview', '/vendor/finance/wallet', 'Overview'],
          ['transactions', '/vendor/finance/wallet/transactions', 'Transactions'],
          ['settlements', '/vendor/finance/wallet/settlements', 'Settlements'],
          ...(hasMenuAccess('/vendor/finance/payout-account') ? [['payout-account', '/vendor/finance/payout-account', 'Payout account'] as const] : []),
        ].map(([value, href, label]) => <Link key={value} to={href} className={`rounded-md border px-3 py-2 text-sm ${section === value ? 'bg-primary text-primary-foreground' : 'bg-background hover:bg-muted'}`}>{label}</Link>)}
      </nav>
      {section === 'transactions' ? <VendorWalletEntriesView /> : section === 'settlements' ? <SettlementListView vendor /> : (
        query.isError ? <RequestState loading={false} error={query.error} retry={() => void query.refetch()} /> : query.isLoading ? <RequestState loading retry={() => undefined} /> : data && <>
          <VendorWalletCards data={data} />
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-3"><h2 className="text-lg font-semibold">Recent Transactions</h2><Link className="text-sm text-primary hover:underline" to="/vendor/finance/wallet/transactions">View transaction history</Link></div>
            <VendorWalletActivityTable rows={data.recentTransactions ?? []} />
          </section>
        </>
      )}
    </div>
  )
}

function VendorPayoutAccountView() {
  const queryClient = useQueryClient()
  const { hasPermission } = usePermissionContext()
  const canManage = hasPermission('booking-finance.payout-account.manage')
  const query = useQuery({
    queryKey: ['vendor-finance', 'payout-account'],
    queryFn: ({ signal }) => bookingFinanceService.getVendorPayoutAccount(signal),
    retry: 1,
  })
  const [accountHolderName, setAccountHolderName] = useState('')
  const [bankName, setBankName] = useState('')
  const [accountNumber, setAccountNumber] = useState('')
  const [confirmAccountNumber, setConfirmAccountNumber] = useState('')
  const [ifscCode, setIfscCode] = useState('')
  const [accountType, setAccountType] = useState<VendorPayoutAccount['accountType']>('CURRENT')
  const mutation = useMutation({
    mutationFn: () => bookingFinanceService.updateVendorPayoutAccount({ accountHolderName, bankName, accountNumber, ifscCode, accountType }),
    onSuccess: async () => {
      setAccountNumber('')
      setConfirmAccountNumber('')
      toast.success('Payout account saved successfully.')
      await queryClient.invalidateQueries({ queryKey: ['vendor-finance'] })
      await query.refetch()
    },
    onError: (error) => toast.error(errorText(error)),
  })
  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!canManage) return
    mutation.mutate()
  }

  return (
    <div className="space-y-5">
      <FinanceHeading title="Payout Account" description="Manage the authenticated vendor’s payout account. Account numbers are only returned masked by the API." />
      {query.isError ? <RequestState loading={false} error={query.error} retry={() => void query.refetch()} /> : query.isLoading ? <RequestState loading retry={() => undefined} /> : (
        <>
          {query.data && <Card><CardHeader><CardTitle className="text-base">Current payout account</CardTitle></CardHeader><CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Info label="Account holder" value={query.data.accountHolderName} /><Info label="Bank" value={query.data.bankName} /><Info label="Account number" value={query.data.accountNumber} /><Info label="IFSC" value={query.data.ifscCode} /><Info label="Account type" value={query.data.accountType} /><Info label="Status" value={query.data.isVerified ? 'Verified' : 'Not verified'} /><Info label="Razorpay linked" value={query.data.razorpayAccountLinked ? 'Yes' : 'No'} />
          </CardContent></Card>}
          {!query.data && <EmptyState>Add your payout account to receive settlements.</EmptyState>}
          {canManage && <Card><CardHeader><CardTitle className="text-base">{query.data ? 'Replace payout account' : 'Add payout account'}</CardTitle></CardHeader>
            <CardContent>
              <form className="grid max-w-3xl gap-4 sm:grid-cols-2" onSubmit={submit}>
                <p className="text-sm text-amber-700 dark:text-amber-400 sm:col-span-2">Replacing the payout account can reset verification; settlements require a verified account.</p>
                <div className="space-y-2"><Label htmlFor="payout-holder">Account holder name</Label><Input id="payout-holder" required minLength={3} maxLength={120} value={accountHolderName} onChange={(event) => setAccountHolderName(event.target.value)} /></div>
                <div className="space-y-2"><Label htmlFor="payout-bank">Bank name</Label><Input id="payout-bank" required minLength={2} maxLength={120} value={bankName} onChange={(event) => setBankName(event.target.value)} /></div>
                <div className="space-y-2"><Label htmlFor="payout-account-number">Account number</Label><Input id="payout-account-number" type="password" inputMode="text" autoComplete="new-password" required minLength={5} maxLength={35} pattern="[A-Za-z0-9]{5,35}" value={accountNumber} onChange={(event) => setAccountNumber(event.target.value)} /></div>
                <div className="space-y-2"><Label htmlFor="payout-confirm-account-number">Confirm account number</Label><Input id="payout-confirm-account-number" type="password" inputMode="text" autoComplete="new-password" required minLength={5} maxLength={35} pattern="[A-Za-z0-9]{5,35}" value={confirmAccountNumber} onChange={(event) => setConfirmAccountNumber(event.target.value)} aria-invalid={Boolean(confirmAccountNumber && accountNumber !== confirmAccountNumber)} /></div>
                {confirmAccountNumber && accountNumber !== confirmAccountNumber && <p className="text-sm text-destructive sm:col-span-2" role="alert">Account numbers do not match.</p>}
                <div className="space-y-2"><Label htmlFor="payout-ifsc">IFSC code</Label><Input id="payout-ifsc" required minLength={11} maxLength={11} pattern="[A-Za-z]{4}0[A-Za-z0-9]{6}" value={ifscCode} onChange={(event) => setIfscCode(event.target.value.toUpperCase())} /></div>
                <div className="space-y-2"><Label htmlFor="payout-account-type">Account type</Label><select id="payout-account-type" className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={accountType} onChange={(event) => setAccountType(event.target.value as VendorPayoutAccount['accountType'])}>{['SAVINGS', 'CURRENT', 'SALARY', 'OTHER'].map((type) => <option key={type}>{type}</option>)}</select></div>
                {mutation.isError && <p className="text-sm text-destructive sm:col-span-2" role="alert">{errorText(mutation.error)}</p>}
                <Button className="self-end sm:w-fit" type="submit" disabled={mutation.isPending || !accountHolderName.trim() || accountHolderName.trim().length < 3 || !bankName.trim() || bankName.trim().length < 2 || !/^[A-Za-z0-9]{5,35}$/.test(accountNumber) || accountNumber !== confirmAccountNumber || !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifscCode)}>{mutation.isPending ? 'Saving…' : 'Save payout account'}</Button>
              </form>
            </CardContent>
          </Card>}
        </>
      )}
    </div>
  )
}

function VendorWalletCards({ data }: { data: VendorWalletSummary }) {
  return <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
    <ValueCard label="Available Balance" value={data.wallet.availableBalance} format="wallet-money" />
    <ValueCard label="Pending Balance" value={data.wallet.pendingBalance} format="wallet-money" />
    <ValueCard label="Total Credits" value={data.totals.totalCredited} format="wallet-money" />
    <ValueCard label="Total Debits" value={data.totals.totalDebited} format="wallet-money" />
    <ValueCard label="Commission Deducted" value={data.totals.commissionDeducted} format="wallet-money" />
    <ValueCard label="Total Settled" value={data.totals.totalSettled} format="wallet-money" />
  </section>
}

export default function BookingFinance() {
  const { pathname } = useLocation()
  const isVendor = pathname.startsWith('/vendor/finance')
  const { hasPermission } = usePermissionContext()
  const vendorScoped = isVendor || (
    hasPermission('booking-finance.wallet.view') &&
    !hasPermission('booking-finance.view')
  )

  if (pathname === '/vendor/finance/wallet/transactions') return <VendorWalletEntriesView />
  if (pathname === '/booking/commission/transactions') {
    return <TransactionListView vendor={vendorScoped} />
  }
  if (pathname === '/booking/commission/wallet-transactions') return <WalletTransactionsView />
  if (pathname.startsWith('/booking/commission/transactions/')) return <TransactionDetailView vendor={vendorScoped} />
  if (pathname.startsWith('/vendor/finance/wallet/transactions/')) return <VendorWalletEntryDetailView />
  if (pathname === '/booking/commission/pending-settlement') return <TransactionListView pendingOnly vendor={vendorScoped} />
  if (pathname === '/booking/commission/settlements') return <SettlementListView vendor={vendorScoped} />
  if (pathname.startsWith('/booking/commission/settlements/')) return <SettlementDetailView vendor={vendorScoped} />
  if (pathname === '/vendor/finance/wallet/settlements') return <SettlementListView vendor />
  if (pathname.startsWith('/vendor/finance/wallet/settlements/')) return <SettlementDetailView vendor />
  if (pathname === '/vendor/finance/payout-account') return <VendorPayoutAccountView />
  if (pathname === '/booking/commission/settings') return <CommissionSettingsView />
  if (pathname === '/booking/commission/settlement-settings') return <SettlementSettingsView />
  if (pathname === '/booking/commission/reports') return <FinancialReportsView />
  if (pathname === '/payment-wallet/overview') return vendorScoped ? <VendorWalletView /> : <DashboardView walletOnly />
  if (pathname === '/booking/commission/dashboard') return vendorScoped ? <VendorWalletView /> : <DashboardView walletOnly />
  if (pathname === '/booking/commission/summary') return vendorScoped ? <VendorWalletView /> : <DashboardView />
  if (pathname.startsWith('/vendor/finance/wallet')) return <VendorWalletView />
  return <DashboardView />
}
