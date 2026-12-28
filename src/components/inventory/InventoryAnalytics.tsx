import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { inventoryReportService, type InventoryAnalyticsFilters } from '@/services/inventory-report.service'
import { inventoryService } from '@/services/inventory.service'
import { InventoryPagination } from '@/components/inventory/InventoryPagination'
import type { InventoryTransaction } from '@/types/inventory'

interface InventoryAnalyticsProps {
  salonId?: string
  isAdmin?: boolean
  categories: Array<{ id: string; name: string }>
  branches?: Array<{ id: string; name: string }>
}

type DatePreset = 'today' | 'yesterday' | 'last7' | 'last30' | 'thisMonth' | 'lastMonth' | 'custom'

const dateInputValue = (date: Date) => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

const shiftDate = (date: Date, days: number) => {
  const shifted = new Date(date)
  shifted.setDate(shifted.getDate() + days)
  return shifted
}

const dateValue = (value: string, endOfDay = false) => value
  ? new Date(`${value}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z`).toISOString()
  : undefined

const quantity = (value: number) => Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 3 })

const errorMessage = (error: unknown, fallback: string) => {
  if (!error || typeof error !== 'object') return fallback
  const apiError = error as {
    message?: string
    response?: { status?: number; data?: { message?: unknown } }
  }
  const status = apiError.response?.status
  if (status === 401) return 'Your session has expired. Sign in again to view inventory analytics.'
  if (status === 403) return 'You do not have permission to view this inventory data.'
  if (status && status >= 500) return 'The inventory service encountered an error. Please retry.'
  return typeof apiError.response?.data?.message === 'string'
    ? apiError.response.data.message
    : fallback
}

const consumptionTotal = (rows: Array<{ unit: string; quantity: number }>) => {
  const totals = new Map<string, number>()
  rows.forEach((row) => totals.set(row.unit, (totals.get(row.unit) || 0) + Number(row.quantity)))
  return totals.size
    ? [...totals].map(([unit, total]) => `${quantity(total)} ${unit}`).join(' · ')
    : 'No consumption'
}

export default function InventoryAnalytics({ salonId, isAdmin = false, categories, branches = [] }: InventoryAnalyticsProps) {
  const [datePreset, setDatePreset] = useState<DatePreset>('today')
  const [startDate, setStartDate] = useState(() => dateInputValue(new Date()))
  const [endDate, setEndDate] = useState(() => dateInputValue(new Date()))
  const [branchId, setBranchId] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [productId, setProductId] = useState('')
  const [serviceId, setServiceId] = useState('')
  const [staffId, setStaffId] = useState('')
  const [transactionType, setTransactionType] = useState('')
  const [selectedTransaction, setSelectedTransaction] = useState<InventoryTransaction | null>(null)
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(20)
  const filters: InventoryAnalyticsFilters = {
    salonId: salonId || undefined,
    branchId: branchId || undefined,
    categoryId: categoryId || undefined,
    productId: productId || undefined,
    serviceId: serviceId || undefined,
    startDate: dateValue(startDate),
    endDate: dateValue(endDate, true),
  }
  const analyticsQuery = useQuery({
    queryKey: ['inventory-consumption-analytics', filters],
    queryFn: ({ signal }) => inventoryReportService.getConsumptionAnalytics(filters, signal),
  })
  const now = new Date()
  const todayKey = dateInputValue(now)
  const monthStartKey = `${todayKey.slice(0, 7)}-01`
  const weekStartDate = new Date(`${todayKey}T00:00:00.000Z`)
  weekStartDate.setUTCDate(weekStartDate.getUTCDate() - ((weekStartDate.getUTCDay() + 6) % 7))
  const weekStartKey = weekStartDate.toISOString().slice(0, 10)
  const stockSummaryFilters = {
    salonId: salonId || undefined,
    branchId: branchId || undefined,
    categoryId: categoryId || undefined,
    productId: productId || undefined,
  }
  const stockSummaryQuery = useQuery({
    queryKey: ['inventory-analytics-stock-summary', isAdmin, stockSummaryFilters],
    queryFn: ({ signal }) => isAdmin
      ? inventoryService.getSalonProductStats(stockSummaryFilters, signal)
      : inventoryService.getVendorProductStats(stockSummaryFilters, signal),
  })
  const periodSummaryFilters = {
    salonId: salonId || undefined,
    branchId: branchId || undefined,
    categoryId: categoryId || undefined,
    productId: productId || undefined,
    serviceId: serviceId || undefined,
    startDate: dateValue(monthStartKey),
    endDate: dateValue(todayKey, true),
  }
  const periodSummaryQuery = useQuery({
    queryKey: ['inventory-consumption-period-summary', periodSummaryFilters],
    queryFn: ({ signal }) => inventoryReportService.getConsumptionAnalytics(periodSummaryFilters, signal),
  })
  const transactionFilters = { ...filters, staffId: staffId || undefined, type: transactionType || undefined }
  const transactionQuery = useQuery({
    queryKey: ['inventory-transactions', transactionFilters, page, limit],
    queryFn: ({ signal }) => inventoryReportService.getTransactions({ ...transactionFilters, page, limit }, signal),
    placeholderData: (previous) => previous,
  })
  const wastageQuery = useQuery({
    queryKey: ['inventory-wastage', filters],
    queryFn: ({ signal }) => inventoryReportService.getTransactions({ ...filters, type: 'WASTAGE', page: 1, limit: 10 }, signal),
  })
  const extraConsumptionQuery = useQuery({
    queryKey: ['inventory-extra-consumption-summary', filters],
    queryFn: ({ signal }) => inventoryReportService.getExtraConsumptions({ ...filters, page: 1, limit: 10 }, signal),
    enabled: Boolean(filters.salonId || filters.branchId),
  })
  const analytics = analyticsQuery.data
  const transactions = transactionQuery.data
  const units = [...new Set((analytics?.daily || []).map((item) => item.unit))]
  const branchOptions = branches.length ? branches : (analytics?.branches || []).flatMap((item) =>
    item.branchId ? [{ id: item.branchId, name: item.branchName }] : [],
  )
  const productOptions = [...new Map((analytics?.products || []).map((item) => [item.productId, item])).values()]
  const serviceOptions = [...new Map((analytics?.services || []).map((item) => [item.serviceId || item.serviceName, item])).values()]
  const staffOptions = [...new Map((analytics?.staff || []).filter((item) => item.staffId).map((item) => [item.staffId, item])).values()]
  const maxForUnit = (unit: string) => Math.max(...(analytics?.daily || []).filter((item) => item.unit === unit).map((item) => item.quantity), 1)
  const setPreset = (preset: DatePreset) => {
    setDatePreset(preset)
    if (preset === 'custom') return
    const today = new Date()
    let start = today
    let end = today
    if (preset === 'yesterday') start = end = shiftDate(today, -1)
    if (preset === 'last7') start = shiftDate(today, -6)
    if (preset === 'last30') start = shiftDate(today, -29)
    if (preset === 'thisMonth') start = new Date(today.getFullYear(), today.getMonth(), 1)
    if (preset === 'lastMonth') {
      end = new Date(today.getFullYear(), today.getMonth(), 0)
      start = new Date(end.getFullYear(), end.getMonth(), 1)
    }
    setStartDate(dateInputValue(start))
    setEndDate(dateInputValue(end))
    setPage(1)
  }

  return (
    <section className="space-y-6">
      <header>
        <h1 className="text-3xl font-bold">Inventory analytics</h1>
        <p className="mt-1 text-sm text-muted-foreground">Consumption and stock movement from recorded inventory transactions.</p>
      </header>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="space-y-1 text-sm">Date range
          <select className="h-10 w-full rounded-md border bg-background px-3" value={datePreset} onChange={(event) => setPreset(event.target.value as DatePreset)}>
            <option value="today">Today</option><option value="yesterday">Yesterday</option><option value="last7">Last 7 days</option><option value="last30">Last 30 days</option><option value="thisMonth">This month</option><option value="lastMonth">Last month</option><option value="custom">Custom date range</option>
          </select>
        </label>
        {datePreset === 'custom' && <>
          <label className="space-y-1 text-sm">From date<Input type="date" value={startDate} onChange={(event) => { setStartDate(event.target.value); setPage(1) }} /></label>
          <label className="space-y-1 text-sm">To date<Input type="date" value={endDate} onChange={(event) => { setEndDate(event.target.value); setPage(1) }} /></label>
        </>}
        <label className="space-y-1 text-sm">Branch
          <select className="h-10 w-full rounded-md border bg-background px-3" value={branchId} onChange={(event) => { setBranchId(event.target.value); setPage(1) }}>
            <option value="">All branches</option>{branchOptions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <label className="space-y-1 text-sm">Category
          <select className="h-10 w-full rounded-md border bg-background px-3" value={categoryId} onChange={(event) => { setCategoryId(event.target.value); setPage(1) }}>
            <option value="">All categories</option>{categories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <label className="space-y-1 text-sm">Product
          <select className="h-10 w-full rounded-md border bg-background px-3" value={productId} onChange={(event) => { setProductId(event.target.value); setPage(1) }}>
            <option value="">All products</option>{productOptions.map((item) => <option key={item.productId} value={item.productId}>{item.productName}</option>)}
          </select>
        </label>
        <label className="space-y-1 text-sm">Service
          <select className="h-10 w-full rounded-md border bg-background px-3" value={serviceId} onChange={(event) => { setServiceId(event.target.value); setPage(1) }}>
            <option value="">All services</option>{serviceOptions.map((item) => item.serviceId && <option key={item.serviceId} value={item.serviceId}>{item.serviceName}</option>)}
          </select>
        </label>
        <label className="space-y-1 text-sm">Staff (transaction history)
          <select className="h-10 w-full rounded-md border bg-background px-3" value={staffId} onChange={(event) => { setStaffId(event.target.value); setPage(1) }}>
            <option value="">All staff</option>{staffOptions.map((item) => <option key={item.staffId} value={item.staffId || ''}>{item.staffName}</option>)}
          </select>
        </label>
        <label className="space-y-1 text-sm">Transaction type
          <select className="h-10 w-full rounded-md border bg-background px-3" value={transactionType} onChange={(event) => { setTransactionType(event.target.value); setPage(1) }}>
            <option value="">All transaction types</option>
            {['PURCHASE', 'DEFAULT_CONSUMPTION', 'EXTRA_CONSUMPTION', 'SERVICE_CONSUMPTION', 'MANUAL_ADJUSTMENT', 'WASTAGE', 'RETURN', 'REVERSAL'].map((type) => <option key={type} value={type}>{type.replace(/_/g, ' ')}</option>)}
          </select>
        </label>
      </div>
      <p className="text-xs text-muted-foreground">The backend consumption summary supports product, category, branch, service, and date filters. Staff and transaction-type filters apply to the ledger below.</p>

      {stockSummaryQuery.isError && <ErrorPanel message={errorMessage(stockSummaryQuery.error, 'Unable to load inventory stock summary.')} onRetry={() => void stockSummaryQuery.refetch()} />}
      {analyticsQuery.isError && <ErrorPanel message={errorMessage(analyticsQuery.error, 'Unable to load inventory analytics.')} onRetry={() => void analyticsQuery.refetch()} />}
      {periodSummaryQuery.isError && <ErrorPanel message="Unable to load period consumption totals." onRetry={() => void periodSummaryQuery.refetch()} />}
      {stockSummaryQuery.isLoading ? <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"><div className="h-24 animate-pulse rounded-xl bg-muted" /><div className="h-24 animate-pulse rounded-xl bg-muted" /><div className="h-24 animate-pulse rounded-xl bg-muted" /><div className="h-24 animate-pulse rounded-xl bg-muted" /><div className="h-24 animate-pulse rounded-xl bg-muted" /><div className="h-24 animate-pulse rounded-xl bg-muted" /></div> : stockSummaryQuery.data && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Metric label="Total products" value={stockSummaryQuery.data.totalProducts.toLocaleString()} />
          <Metric label="Available stock quantity" value={quantity(stockSummaryQuery.data.availableStock ?? stockSummaryQuery.data.totalStock)} />
          <Metric label="Inventory value (cost)" value={Number(stockSummaryQuery.data.stockValue || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })} />
          <Metric label="Low stock products" value={stockSummaryQuery.data.lowStock.toLocaleString()} />
          <Metric label="Out of stock products" value={stockSummaryQuery.data.outOfStock.toLocaleString()} />
          <Metric label="Stock consumed in period" value={consumptionTotal(analytics?.daily || [])} />
        </div>
      )}
      {!analyticsQuery.isLoading && !stockSummaryQuery.isLoading && analytics && stockSummaryQuery.data?.totalProducts === 0 && analytics.products.length === 0 && (
        <Empty text="No inventory analytics available yet. Add inventory products and record stock movements to see your reports." />
      )}
      {analyticsQuery.isLoading ? <div className="h-24 animate-pulse rounded-xl bg-muted" /> : analytics && (
        <>
          <div className="grid gap-3 md:grid-cols-3">
            <PeriodTotals label="Today's total consumption" rows={(periodSummaryQuery.data?.daily || []).filter((item) => item.day === todayKey)} loading={periodSummaryQuery.isLoading} />
            <PeriodTotals label="This week's consumption" rows={(periodSummaryQuery.data?.weekly || []).filter((item) => item.week === weekStartKey)} loading={periodSummaryQuery.isLoading} />
            <PeriodTotals label="This month's consumption" rows={(periodSummaryQuery.data?.monthly || []).filter((item) => item.month === todayKey.slice(0, 7))} loading={periodSummaryQuery.isLoading} />
          </div>
          <article className="space-y-3 rounded-xl border p-5">
            <div><h2 className="font-semibold">Recent product wastage</h2><p className="text-sm text-muted-foreground">Latest wastage transactions matching the selected date and inventory filters.</p></div>
            {wastageQuery.isLoading ? <div role="status" className="h-20 animate-pulse rounded bg-muted" />
              : wastageQuery.isError ? <ErrorPanel message="Unable to load wastage transactions." onRetry={() => void wastageQuery.refetch()} />
                : !wastageQuery.data?.items.length ? <Empty text="No wastage transactions match these filters." />
                  : <ul className="divide-y">{(wastageQuery.data?.items || []).map((row) => <li className="flex flex-wrap justify-between gap-2 py-2 text-sm" key={row.id}>
                    <span>{row.stock?.variant?.product?.name || 'Inventory product'} · {new Date(row.createdAt).toLocaleString()}</span>
                    <strong>{quantity(Math.abs(Number(row.quantity)))} {row.unit || ''}</strong>
                  </li>)}</ul>}
          </article>
          <article className="space-y-3 rounded-xl border p-5">
            <div><h2 className="font-semibold">Recent extra product consumption</h2><p className="text-sm text-muted-foreground">Additional product usage staged or recorded for completed services.</p></div>
            {!filters.salonId && !filters.branchId ? <Empty text="Select a salon or branch to view extra product consumption." />
              : extraConsumptionQuery.isLoading ? <div role="status" className="h-20 animate-pulse rounded bg-muted" />
              : extraConsumptionQuery.isError ? <ErrorPanel message="Unable to load extra consumption." onRetry={() => void extraConsumptionQuery.refetch()} />
                : !extraConsumptionQuery.data?.items.length ? <Empty text="No extra product consumption matches these filters." />
                  : <ul className="divide-y">{(extraConsumptionQuery.data?.items || []).map((row, index) => {
                    const stock = row.stock && typeof row.stock === 'object' ? row.stock as Record<string, unknown> : {}
                    const variant = stock.variant && typeof stock.variant === 'object' ? stock.variant as Record<string, unknown> : {}
                    const product = variant.product && typeof variant.product === 'object' ? variant.product as Record<string, unknown> : {}
                    return <li className="flex flex-wrap justify-between gap-2 py-2 text-sm" key={String(row.id || index)}>
                      <span>{String(product.name || 'Inventory product')} · {row.createdAt ? new Date(String(row.createdAt)).toLocaleString() : '—'}</span>
                      <strong>{quantity(Number(row.quantity || 0))} {String(row.unit || '')}</strong>
                    </li>
                  })}</ul>}
          </article>
          <div className="grid gap-4 lg:grid-cols-2">
            <article className="space-y-4 rounded-xl border p-5">
              <h2 className="font-semibold">Daily consumption</h2>
              {units.length ? units.map((unit) => {
                const points = analytics.daily.filter((item) => item.unit === unit)
                const max = maxForUnit(unit)
                return <div key={unit} className="space-y-2">
                  <h3 className="text-sm font-medium">{unit}</h3>
                  {points.map((item) => <div key={`${item.day}-${unit}`} className="grid grid-cols-[90px_1fr_80px] items-center gap-2 text-xs">
                    <span>{item.day}</span>
                    <div className="h-2 overflow-hidden rounded bg-muted"><div className="h-full rounded bg-primary" style={{ width: `${Math.min(item.quantity / max * 100, 100)}%` }} /></div>
                    <span className="text-right tabular-nums">{quantity(item.quantity)}</span>
                  </div>)}
                </div>
              }) : <Empty text="No consumption recorded for this period." />}
            </article>
            <ConsumptionChart
              title="Weekly consumption"
              rows={(analytics.weekly || []).map((item) => ({ label: item.week, unit: item.unit, quantity: item.quantity }))}
            />
            <ConsumptionChart
              title="Monthly consumption"
              rows={(analytics.monthly || []).map((item) => ({ label: item.month, unit: item.unit, quantity: item.quantity }))}
            />
            <article className="space-y-4 rounded-xl border p-5">
              <h2 className="font-semibold">Most consumed products</h2>
              {analytics.products.length ? <ul className="divide-y">{analytics.products.slice(0, 8).map((item) => <li className="flex justify-between gap-3 py-2 text-sm" key={`${item.productId}-${item.unit}`}><span>{item.productName}</span><strong>{quantity(item.quantity)} {item.unit}</strong></li>)}</ul> : <Empty text="No products consumed in this period." />}
            </article>
            <article className="space-y-4 rounded-xl border p-5">
              <h2 className="font-semibold">Service-wise product use</h2>
              {analytics.services.length ? <ul className="divide-y">{analytics.services.slice(0, 8).map((item, index) => <li className="flex justify-between gap-3 py-2 text-sm" key={`${item.serviceId}-${item.productId}-${index}`}><span>{item.serviceName} · {item.productName}</span><strong>{quantity(item.quantity)} {item.unit}</strong></li>)}</ul> : <Empty text="No service consumption recorded." />}
            </article>
            <article className="space-y-4 rounded-xl border p-5">
              <h2 className="font-semibold">Branch-wise consumption</h2>
              {analytics.branches.length ? <ul className="divide-y">{analytics.branches.map((item) => <li className="flex justify-between gap-3 py-2 text-sm" key={`${item.branchId}-${item.unit}`}><span>{item.branchName}</span><strong>{quantity(item.quantity)} {item.unit}</strong></li>)}</ul> : <Empty text="No branch consumption recorded." />}
            </article>
            <article className="space-y-4 rounded-xl border p-5">
              <h2 className="font-semibold">Staff-wise consumption</h2>
              {analytics.staff?.length ? <ul className="divide-y">{analytics.staff.slice(0, 10).map((item) => <li className="flex justify-between gap-3 py-2 text-sm" key={`${item.staffId}-${item.unit}`}><span>{item.staffName}</span><strong>{quantity(item.quantity)} {item.unit}</strong></li>)}</ul> : <Empty text="No staff consumption recorded." />}
            </article>
          </div>
        </>
      )}

      <article className="space-y-4 rounded-xl border p-5">
        <div>
          <h2 className="font-semibold">Inventory transaction history</h2>
          <p className="text-sm text-muted-foreground">Paginated stock ledger, including default use, extra use, wastage, purchases, and adjustments.</p>
        </div>
        {transactionQuery.isError && <ErrorPanel message="Unable to load transaction history." onRetry={() => void transactionQuery.refetch()} />}
        {transactionQuery.isLoading ? <div className="h-32 animate-pulse rounded bg-muted" /> : !transactions?.items.length ? <Empty text="No inventory transactions match these filters." /> : (
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full min-w-[1120px] text-left text-sm">
              <thead className="bg-muted/40"><tr>{['Date', 'Product', 'Transaction type', 'Booking / invoice', 'Staff', 'Previous stock', 'Consumed quantity', 'Remaining stock', 'Details'].map((label) => <th className="p-3" key={label}>{label}</th>)}</tr></thead>
              <tbody className="divide-y">{transactions.items.map((entry) => {
                const row = entry as InventoryTransaction
                const unit = row.unit ? ` ${row.unit}` : ''
                const reference = row.booking?.bookingNumber || row.bookingId || row.invoice?.invoiceNumber || row.invoiceId || '—'
                return <tr key={entry.id}>
                  <td className="p-3">{new Date(entry.createdAt).toLocaleString()}</td>
                  <td className="p-3">{row.stock?.variant?.product?.name || '—'}</td>
                  <td className="p-3">{entry.type.replace(/_/g, ' ')}</td>
                  <td className="p-3 font-mono text-xs">{reference}</td>
                  <td className="p-3">{staffOptions.find((staff) => staff.staffId === row.staffId)?.staffName || row.staffId || '—'}</td>
                  <td className="p-3">{row.previousQuantity == null ? '—' : `${quantity(Number(row.previousQuantity))}${unit}`}</td>
                  <td className="p-3">{quantity(Math.abs(Number(entry.quantity)))}{unit}</td>
                  <td className="p-3">{row.updatedQuantity == null ? '—' : `${quantity(Number(row.updatedQuantity))}${unit}`}</td>
                  <td className="p-3"><Button size="sm" variant="outline" onClick={() => setSelectedTransaction(entry)}>View</Button></td>
                </tr>
              })}</tbody>
            </table>
          </div>
        )}
        {transactions?.pagination && <InventoryPagination page={page} pages={transactions.pagination.totalPages} total={transactions.pagination.total} limit={limit} isFetching={transactionQuery.isFetching} setPage={setPage} setLimit={(value) => { setLimit(value); setPage(1) }} />}
      </article>
      <Dialog open={Boolean(selectedTransaction)} onOpenChange={(open) => { if (!open) setSelectedTransaction(null) }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Transaction details</DialogTitle><DialogDescription>Stock movement recorded by the backend.</DialogDescription></DialogHeader>
          {selectedTransaction && <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <Detail label="Product" value={selectedTransaction.stock?.variant?.product?.name || '—'} />
            <Detail label="Transaction type" value={selectedTransaction.type.replace(/_/g, ' ')} />
            <Detail label="Date" value={new Date(selectedTransaction.createdAt).toLocaleString()} />
            <Detail label="Quantity" value={`${quantity(Math.abs(Number(selectedTransaction.quantity)))} ${selectedTransaction.unit || ''}`} />
            <Detail label="Previous stock" value={selectedTransaction.previousQuantity == null ? '—' : `${quantity(Number(selectedTransaction.previousQuantity))} ${selectedTransaction.unit || ''}`} />
            <Detail label="Remaining stock" value={selectedTransaction.updatedQuantity == null ? '—' : `${quantity(Number(selectedTransaction.updatedQuantity))} ${selectedTransaction.unit || ''}`} />
            <Detail label="Booking" value={selectedTransaction.booking?.bookingNumber || selectedTransaction.bookingId || '—'} />
            <Detail label="Invoice" value={selectedTransaction.invoice?.invoiceNumber || selectedTransaction.invoiceId || '—'} />
            <Detail label="Staff" value={staffOptions.find((staff) => staff.staffId === selectedTransaction.staffId)?.staffName || selectedTransaction.staffId || '—'} />
            <Detail label="Branch" value={selectedTransaction.stock?.branch?.name || selectedTransaction.stock?.salon?.name || '—'} />
            <div className="sm:col-span-2"><dt className="text-xs text-muted-foreground">Notes</dt><dd className="mt-1 whitespace-pre-wrap">{selectedTransaction.note || selectedTransaction.adjustmentReason || '—'}</dd></div>
          </dl>}
        </DialogContent>
      </Dialog>
    </section>
  )
}

function ConsumptionChart({ title, rows }: { title: string; rows: Array<{ label: string; unit: string; quantity: number }> }) {
  const units = [...new Set(rows.map((item) => item.unit))]
  return (
    <article className="space-y-4 rounded-xl border p-5">
      <h2 className="font-semibold">{title}</h2>
      {rows.length ? units.map((unit) => {
        const points = rows.filter((item) => item.unit === unit)
        const max = Math.max(...points.map((item) => item.quantity), 1)
        return <div key={unit} className="space-y-2">
          <h3 className="text-sm font-medium">{unit}</h3>
          {points.map((item) => <div key={`${item.label}-${unit}`} className="grid grid-cols-[90px_1fr_80px] items-center gap-2 text-xs">
            <span>{item.label}</span>
            <div className="h-2 overflow-hidden rounded bg-muted"><div className="h-full rounded bg-primary" style={{ width: `${Math.min(item.quantity / max * 100, 100)}%` }} /></div>
            <span className="text-right tabular-nums">{quantity(item.quantity)}</span>
          </div>)}
        </div>
      }) : <Empty text="No consumption recorded for this period." />}
    </article>
  )
}

function Metric({ label, value }: { label: string; value: string }) {
  return <article className="rounded-xl border p-5"><p className="text-sm text-muted-foreground">{label}</p><p className="mt-2 text-2xl font-semibold">{value.toLocaleString()}</p></article>
}

function PeriodTotals({ label, rows, loading }: { label: string; rows: Array<{ unit: string; quantity: number }>; loading: boolean }) {
  const totals = rows.reduce((grouped, row) => {
    grouped.set(row.unit, (grouped.get(row.unit) || 0) + Number(row.quantity || 0))
    return grouped
  }, new Map<string, number>())
  return <article className="rounded-xl border p-5">
    <p className="text-sm text-muted-foreground">{label}</p>
    {loading ? <div role="status" className="mt-3 h-6 animate-pulse rounded bg-muted" />
      : totals.size ? <ul className="mt-2 space-y-1 text-sm">{[...totals.entries()].map(([unit, amount]) => <li className="flex justify-between gap-3" key={unit}><span>{unit}</span><strong>{quantity(amount)}</strong></li>)}</ul>
        : <p className="mt-2 text-sm text-muted-foreground">No consumption recorded.</p>}
  </article>
}

function Empty({ text }: { text: string }) {
  return <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">{text}</p>
}

function ErrorPanel({ message, onRetry }: { message: string; onRetry: () => void }) {
  return <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/40 p-3 text-sm text-destructive"><span>{message}</span><Button variant="outline" size="sm" onClick={onRetry}>Retry</Button></div>
}

function Detail({ label, value }: { label: string; value: string }) {
  return <div><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 break-words font-medium">{value}</dd></div>
}
