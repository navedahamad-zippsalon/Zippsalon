import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Download, Printer, Search } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { PaginationControls } from '@/components/ui/pagination-controls'
import { billingService } from '@/services/billing.service'
import { usePermissionContext } from '@/components/PermissionGuard'

const money = (value: number | undefined) => new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR', maximumFractionDigits: 2,
}).format(Number(value ?? 0))

const invoiceCustomer = (record: { name?: string; firstName?: string; lastName?: string }) =>
  record.name || [record.firstName, record.lastName].filter(Boolean).join(' ') || '—'

const errorStatus = (error: unknown) =>
  (error as { response?: { status?: number } })?.response?.status

const billingResponseError = (error: unknown) =>
  error instanceof Error && !(error as { isAxiosError?: boolean }).isAxiosError

const isFiltered = (...values: Array<string | undefined>) => values.some((value) => Boolean(value?.trim()))

export default function BillingList() {
  const { hasPermission, isLoading: permissionsLoading } = usePermissionContext()
  const canCreate = hasPermission('billing.invoice.create')
  const canPrint = hasPermission('billing.invoice.print')
  const canDownload = hasPermission('billing.invoice.download')
  const canCollect = hasPermission('billing.payment.collect')
  const [searchParams] = useSearchParams()
  const [search, setSearch] = useState(() => searchParams.get('search') || searchParams.get('bookingId') || '')
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState('')
  const [paymentMethod, setPaymentMethod] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [bookingId, setBookingId] = useState('')
  const [customerName, setCustomerName] = useState('')
  const [mobile, setMobile] = useState('')
  const [downloadingId, setDownloadingId] = useState('')
  const query = useQuery({
    queryKey: ['billing-invoices', search, bookingId, customerName, mobile, status, paymentMethod, startDate, endDate, page],
    queryFn: async ({ signal }) => {
      try {
        return await billingService.getInvoices({
          page,
          limit: 20,
          search: search.trim() || undefined,
          bookingId: bookingId.trim() || undefined,
          customerName: customerName.trim() || undefined,
          mobile: mobile.trim() || undefined,
          paymentStatus: status || undefined,
          paymentMethod: paymentMethod || undefined,
          startDate: startDate || undefined,
          endDate: endDate || undefined,
        }, signal)
      } catch (error) {
        const request = error as { config?: { url?: string }; response?: { status?: number } }
        console.error('Billing invoice list request failed', {
          endpoint: request.config?.url || '/billing/invoices',
          status: request.response?.status,
          message: error instanceof Error ? error.message : String(error),
        })
        throw error
      }
    },
    retry: 1,
  })
  const invoices = query.data?.data ?? []
  const downloadInvoice = async (id: string, invoiceNumber: string) => {
    setDownloadingId(id)
    try {
      const blob = await billingService.downloadInvoice(id)
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `${invoiceNumber || id}.pdf`
      link.click()
      URL.revokeObjectURL(url)
    } catch (error) {
      const status = (error as { response?: { status?: number } })?.response?.status
      toast.error(status === 403 ? 'You do not have permission to download invoices.' : 'Unable to download this invoice.')
    } finally {
      setDownloadingId('')
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-8">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-medium text-primary">Salon billing</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight">Invoices</h1>
          <p className="mt-2 text-sm text-muted-foreground">Search, review, and manage invoices and outstanding balances.</p>
        </div>
        {!permissionsLoading && canCreate && <Button asChild><Link to="/billing/create">Create bill</Link></Button>}
      </header>

      <div className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="pl-9" placeholder="Invoice, booking, customer or mobile" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1) }} />
        </div>
        <Input aria-label="Filter by booking ID" placeholder="Booking ID" value={bookingId} onChange={(event) => { setBookingId(event.target.value); setPage(1) }} />
        <Input aria-label="Filter by customer name" placeholder="Customer name" value={customerName} onChange={(event) => { setCustomerName(event.target.value); setPage(1) }} />
        <Input aria-label="Filter by mobile" placeholder="Mobile number" value={mobile} onChange={(event) => { setMobile(event.target.value); setPage(1) }} />
        <select aria-label="Payment status" className="h-10 rounded-md border border-input bg-background px-3 text-sm" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1) }}>
          <option value="">All payment statuses</option>
          <option value="PAID">Paid</option>
          <option value="PARTIAL">Partially paid</option>
          <option value="UNPAID">Unpaid</option>
        </select>
        <select aria-label="Payment method" className="h-10 rounded-md border border-input bg-background px-3 text-sm" value={paymentMethod} onChange={(event) => { setPaymentMethod(event.target.value); setPage(1) }}>
          <option value="">All payment methods</option>
          {['CASH', 'UPI', 'CARD', 'ONLINE', 'RAZORPAY', 'OTHER'].map((method) => <option key={method}>{method}</option>)}
        </select>
        <Input aria-label="Invoice date from" type="date" value={startDate} onChange={(event) => { setStartDate(event.target.value); setPage(1) }} />
        <Input aria-label="Invoice date to" type="date" value={endDate} onChange={(event) => { setEndDate(event.target.value); setPage(1) }} />
      </div>

      {query.isLoading && <div role="status" className="rounded-lg border p-8 text-center text-muted-foreground">Loading invoices…</div>}
      {query.isError && (
        <div role="alert" className="rounded-lg border border-destructive/40 p-6 text-sm text-destructive">
          {billingResponseError(query.error)
            ? `The billing service returned an unexpected response: ${(query.error as Error).message}`
            : errorStatus(query.error) === 403
            ? 'You do not have permission to view invoices.'
            : errorStatus(query.error) === 401
              ? 'Your session has expired. Sign in again to view invoices.'
            : errorStatus(query.error) === 404
              ? 'The invoice list endpoint was not found. Contact your administrator.'
              : errorStatus(query.error) === 422
                ? 'The billing service rejected one or more invoice filters. Update the filters and try again.'
              : errorStatus(query.error) === 500
                ? 'The billing service encountered a server error. Try again.'
                : errorStatus(query.error)
                  ? `The invoice request failed (HTTP ${errorStatus(query.error)}).`
                  : 'Could not reach the billing service. Check your connection and try again.'}
          {errorStatus(query.error) !== 401 && errorStatus(query.error) !== 403 && <Button className="ml-3" size="sm" variant="outline" onClick={() => void query.refetch()}>Retry</Button>}
        </div>
      )}
      {query.isSuccess && invoices.length === 0 && <div className="rounded-xl border border-dashed p-12 text-center text-sm text-muted-foreground">{isFiltered(search, bookingId, customerName, mobile, status, paymentMethod, startDate, endDate) ? 'No invoices match these filters.' : 'No invoices available yet.'}</div>}
      {invoices.length > 0 && (
        <>
          <div className="overflow-x-auto rounded-xl border bg-card">
            <table className="w-full min-w-[1050px] text-left text-sm">
              <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
                <tr>{['Invoice', 'Booking', 'Customer', 'Date', 'Subtotal', 'Discount', 'Coupon', 'Service GST', 'Product GST', 'GST', 'Total', 'Paid', 'Balance', 'Status', 'Actions'].map((column) => <th key={column} className="whitespace-nowrap px-4 py-3">{column}</th>)}</tr>
              </thead>
              <tbody className="divide-y">
                {invoices.map((invoice) => (
                  <tr key={invoice.id} className="hover:bg-muted/20">
                    <td className="px-4 py-3 font-semibold">{invoice.invoiceNumber}</td>
                    <td className="px-4 py-3">{invoice.bookingNumber || invoice.bookingId || '—'}</td>
                    <td className="px-4 py-3"><div>{invoiceCustomer(invoice.customer)}</div><div className="text-xs text-muted-foreground">{invoice.customer.mobile || invoice.customer.phone || '—'}</div></td>
                    <td className="whitespace-nowrap px-4 py-3">{new Date(invoice.invoiceDate).toLocaleDateString()}</td>
                    <td className="px-4 py-3">{money(invoice.subtotal)}</td>
                    <td className="px-4 py-3">{money(invoice.discount)}</td>
                    <td className="px-4 py-3">{(invoice as typeof invoice & { couponCode?: string }).couponCode
                      ? <span className="inline-flex rounded-full bg-primary/10 px-2 py-1 text-xs font-medium text-primary">{(invoice as typeof invoice & { couponCode?: string }).couponCode}</span>
                      : money(invoice.couponDiscount)}</td>
                    <td className="px-4 py-3">{Number(invoice.serviceGstRate || 0) > 0 ? money(invoice.serviceGst) : '—'}</td>
                    <td className="px-4 py-3">{Number(invoice.productGstRate || 0) > 0 ? money(invoice.productGst) : '—'}</td>
                    <td className="px-4 py-3">{money(invoice.gst)}</td>
                    <td className="px-4 py-3 font-semibold">{money(invoice.grandTotal)}</td>
                    <td className="px-4 py-3">{money(invoice.paidAmount)}</td>
                    <td className="px-4 py-3">{money(invoice.balance)}</td>
                    <td className="px-4 py-3"><span className="rounded-full bg-muted px-2 py-1 text-xs">{statusLabel(invoice.paymentStatus)}</span></td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1">
                        <Button size="sm" variant="outline" asChild><Link to={`/billing/invoices/${encodeURIComponent(invoice.id)}`}>View</Link></Button>
                        {canCollect && invoice.balance > 0 && <Button size="sm" variant="outline" asChild><Link to={`/billing/invoices/${encodeURIComponent(invoice.id)}#collect-payment`}>Collect</Link></Button>}
                        {canPrint && <Button size="icon" variant="ghost" aria-label={`Print ${invoice.invoiceNumber}`} asChild><Link to={`/billing/invoices/${encodeURIComponent(invoice.id)}/print`}><Printer className="h-4 w-4" /></Link></Button>}
                        {canDownload && <Button size="icon" variant="ghost" aria-label={`Download ${invoice.invoiceNumber}`} disabled={downloadingId === invoice.id} onClick={() => void downloadInvoice(invoice.id, invoice.invoiceNumber)}><Download className="h-4 w-4" /></Button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {query.data?.pagination && (
            <PaginationControls page={page} pages={query.data.pagination.totalPages} setPage={setPage} isFetching={query.isFetching} ariaLabel="Invoice pagination" />
          )}
        </>
      )}
    </div>
  )
}

function statusLabel(status: string) {
  if (status === 'PARTIALLY_PAID' || status === 'PARTIAL') return 'Partially paid'
  if (status === 'UNPAID') return 'Unpaid'
  if (status === 'PAID') return 'Paid'
  if (status === 'REFUNDED') return 'Refunded'
  if (status === 'CANCELLED') return 'Cancelled'
  return status
}
