import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQueries, useQuery } from '@tanstack/react-query'
import { CalendarDays, CircleDollarSign, Clock3, Download, FileText, History, Printer, Search, UserRound, Wallet } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { usePermissionContext } from '@/components/PermissionGuard'
import { billingBookingSearchFilters, billingService } from '@/services/billing.service'
import type { BillingBookingFilters, InvoiceRecord } from '@/services/billing.service'
import { toast } from 'sonner'
import { bookingService } from '@/services/booking.service'
import { customerService } from '@/services/customer.service'
import { staffService } from '@/services/staff.service'
import BillingCreate from '@/pages/BillingCreate'
import { useAuthStore } from '@/store/useAuthStore'
import { formatBookingAppointmentDate, formatBookingAppointmentTime } from '@/utils/booking-appointment'

const money = (value: number | undefined) => new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR', maximumFractionDigits: 2,
}).format(Number(value ?? 0))

const errorStatus = (error: unknown) =>
  (error as { response?: { status?: number } })?.response?.status

const billingErrorMessage = (error: unknown) => {
  const responseData = (error as { response?: { data?: { message?: unknown; error?: unknown } } })?.response?.data
  for (const candidate of [responseData?.message, responseData?.error]) {
    if (typeof candidate === 'string' && candidate.trim()) return candidate.trim()
  }
  const status = errorStatus(error)
  const isHttpError = Boolean((error as { isAxiosError?: boolean })?.isAxiosError)
  if (status === 401) return 'Your session has expired. Sign in again to view billing data.'
  if (status === 403) return 'You do not have permission to view billing dashboard data.'
  if (status === 404) return 'The billing dashboard endpoint was not found. Contact your administrator.'
  if (status === 422) return 'The billing service rejected the selected date range. Check the dates and try again.'
  if (status === 500) return 'The billing service encountered a server error. Try again.'
  if (status) return `The billing request failed (HTTP ${status}). Try again.`
  if (error instanceof Error && !isHttpError) return `The billing service returned an unexpected response: ${error.message}`
  return 'Could not reach the billing service. Check your connection and try again.'
}

const periods = [
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: 'week', label: 'This week' },
  { value: 'month', label: 'This month' },
  { value: 'custom', label: 'Custom' },
]

const dateOnly = (date: Date) => date.toISOString().slice(0, 10)

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}

const invoiceItems = (invoice: InvoiceRecord) => Array.isArray(invoice.items) ? invoice.items : []

const bookingRows = (value: unknown) => {
  if (Array.isArray(value)) return value.map(asRecord).filter((item) => Object.keys(item).length > 0)
  const root = asRecord(value)
  const rows = [root.bookings, root.items, root.results, root.data].find(Array.isArray) as unknown[] | undefined
  if (rows) return rows.map(asRecord).filter((item) => Object.keys(item).length > 0)
  if (root.data && root.data !== value) return bookingRows(root.data)
  const single = asRecord(root.booking || value)
  return Object.keys(single).length ? [single] : []
}

const localDateOnly = (date: Date) => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

const bookingPeriodDates = (period: string, startDate: string, endDate: string) => {
  if (period === 'all') return { startDate: '', endDate: '' }
  if (period === 'custom') return { startDate, endDate }
  const end = new Date()
  end.setHours(0, 0, 0, 0)
  const start = new Date(end)
  if (period === 'yesterday') start.setDate(start.getDate() - 1)
  else if (period === 'week') start.setDate(start.getDate() - ((start.getDay() + 6) % 7))
  else if (period === 'last7') start.setDate(start.getDate() - 6)
  else if (period === 'last30') start.setDate(start.getDate() - 29)
  return { startDate: localDateOnly(start), endDate: localDateOnly(period === 'yesterday' ? start : end) }
}

const readableStatus = (status: unknown) => {
  const value = String(status || '').toLowerCase().replace(/_/g, ' ')
  return value ? value.replace(/\b\w/g, (letter) => letter.toUpperCase()) : 'Unknown'
}

const bookingStatusTone = (status: unknown) => {
  const value = String(status || '').toUpperCase()
  if (['DONE', 'COMPLETED'].includes(value)) return 'bg-emerald-100 text-emerald-800'
  if (['CANCELLED', 'NO_SHOW'].includes(value)) return 'bg-rose-100 text-rose-800'
  if (['PENDING'].includes(value)) return 'bg-amber-100 text-amber-800'
  return 'bg-sky-100 text-sky-800'
}

const periodDates = (period: string, startDate: string, endDate: string) => {
  if (period === 'custom') return { startDate, endDate }
  if (period === 'all') return { startDate: '', endDate: '' }
  const end = new Date()
  end.setUTCHours(0, 0, 0, 0)
  const start = new Date(end)
  if (period === 'yesterday') {
    start.setUTCDate(start.getUTCDate() - 1)
    return { startDate: dateOnly(start), endDate: dateOnly(start) }
  }
  if (period === 'last7') {
    start.setUTCDate(start.getUTCDate() - 6)
  } else if (period === 'week') {
    const weekday = (start.getUTCDay() + 6) % 7
    start.setUTCDate(start.getUTCDate() - weekday)
  } else if (period === 'month') {
    start.setUTCDate(1)
  }
  return { startDate: dateOnly(start), endDate: dateOnly(end) }
}

export default function BillingDashboard() {
  const salonId = useAuthStore((state) => state.user?.salonId)
  const { hasPermission, hasModuleAccess, hasRole, isAdmin, isLoading: permissionsLoading, branches, salons } = usePermissionContext()
  const contextSalonId = salonId || String(asRecord(salons[0]).id || '')
  const activeBranch = branches
    .map(asRecord)
    .find((branch) => String(branch.id || branch.branchId || '') === contextSalonId)
  const parentSalonId = String(activeBranch?.parentId || '')
  const canUseParentSalon = Boolean(parentSalonId)
    && (isAdmin || hasRole('VENDOR'))
    && salons.some((salon) => String(asRecord(salon).id || '') === parentSalonId)
  const billingSalonId = canUseParentSalon ? parentSalonId : contextSalonId
  const canCreateInvoice = hasPermission('billing.invoice.create')
  const canCreateCustomer = hasPermission('customers.create')
  const canPrintInvoice = hasPermission('billing.invoice.print')
  const canDownloadInvoice = hasPermission('billing.invoice.download')
  const [period, setPeriod] = useState('today')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [invoicePeriod, setInvoicePeriod] = useState('all')
  const [invoiceStartDate, setInvoiceStartDate] = useState('')
  const [invoiceEndDate, setInvoiceEndDate] = useState('')
  const [invoiceNumber, setInvoiceNumber] = useState('')
  const [bookingId, setBookingId] = useState('')
  const [invoiceCustomerName, setInvoiceCustomerName] = useState('')
  const [invoiceMobile, setInvoiceMobile] = useState('')
  const [appliedInvoiceFilters, setAppliedInvoiceFilters] = useState({ invoiceNumber: '', bookingId: '', customerName: '', mobile: '' })
  const [paymentStatus, setPaymentStatus] = useState('')
  const [customerSearch, setCustomerSearch] = useState('')
  const [bookingQuerySearch, setBookingQuerySearch] = useState('')
  const [bookingPeriod, setBookingPeriod] = useState('all')
  const [bookingStartDate, setBookingStartDate] = useState('')
  const [bookingEndDate, setBookingEndDate] = useState('')
  const [bookingStatusFilter, setBookingStatusFilter] = useState('')
  const [billingStatusFilter, setBillingStatusFilter] = useState<NonNullable<BillingBookingFilters['billingStatus']> | ''>('')
  const [bookingPaymentStatusFilter, setBookingPaymentStatusFilter] = useState('')
  const [bookingBranchFilter, setBookingBranchFilter] = useState('')
  const [bookingStaffFilter, setBookingStaffFilter] = useState('')
  const [bookingPage, setBookingPage] = useState(1)
  const [bookingLimit, setBookingLimit] = useState(8)
  const [selectedCustomer, setSelectedCustomer] = useState<{
    id: string
    name: string
    mobile: string
    email?: string
    visits?: unknown
    lastVisit?: unknown
    spending?: unknown
    bookingId?: string
    bookingNumber?: string
    bookingDate?: string
    bookingStatus?: string
    bookingAmount?: number
    bookingServices?: string[]
    invoiceId?: string
    invoiceExists?: boolean
    invoiceCheckFailed?: boolean
    invoiceCheckPending?: boolean
  } | null>(null)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [billingLaunch, setBillingLaunch] = useState<{ bookingId?: string; customer?: { id: string; name: string; mobile: string; email?: string; address?: string } } | null>(null)
  const [downloadingInvoiceId, setDownloadingInvoiceId] = useState('')
  useEffect(() => {
    const timer = window.setTimeout(() => setBookingQuerySearch(customerSearch.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [customerSearch])
  useEffect(() => {
    const timer = window.setTimeout(() => setAppliedInvoiceFilters({
      invoiceNumber: invoiceNumber.trim(),
      bookingId: bookingId.trim(),
      customerName: invoiceCustomerName.trim(),
      mobile: invoiceMobile.trim(),
    }), 300)
    return () => window.clearTimeout(timer)
  }, [bookingId, invoiceCustomerName, invoiceMobile, invoiceNumber])
  const customerBookingsQuery = useQuery({
    queryKey: ['billing-customer-bookings', salonId, selectedCustomer?.id, selectedCustomer?.mobile],
    queryFn: ({ signal }) => bookingService.getBookings({
      salonId,
      search: selectedCustomer!.mobile.replace(/\D/g, '') || selectedCustomer!.name,
      page: 1,
      limit: 20,
      signal,
    }),
    enabled: Boolean(selectedCustomer?.id && salonId),
    retry: 1,
  })
  const customerBookings = bookingRows(customerBookingsQuery.data)
  const customerDetailsQuery = useQuery({
    queryKey: ['billing-customer-summary', selectedCustomer?.id, salonId],
    queryFn: async ({ signal }) => {
      try {
        return await billingService.getCustomerBillingSummary(selectedCustomer!.id, { salonId }, signal)
      } catch (error) {
        if (errorStatus(error) !== 404) throw error
        return customerService.getCustomerFullDetails(selectedCustomer!.id, salonId || '')
      }
    },
    enabled: Boolean(selectedCustomer?.id && salonId),
    retry: 1,
  })
  const customerInvoicesQuery = useQuery({
    queryKey: ['billing-customer-invoices', selectedCustomer?.id, selectedCustomer?.mobile],
    queryFn: ({ signal }) => billingService.getInvoices({
      page: 1,
      limit: 50,
      ...(selectedCustomer?.mobile ? { mobile: selectedCustomer.mobile } : { customerName: selectedCustomer?.name }),
    }, signal),
    enabled: historyOpen && Boolean(selectedCustomer),
    retry: 1,
  })
  const invoiceDateFilters = periodDates(invoicePeriod, invoiceStartDate, invoiceEndDate)
  const query = useQuery({
    queryKey: ['billing-dashboard', period, startDate, endDate],
    queryFn: async ({ signal }) => {
      try {
        return await billingService.getBillingDashboard(
          period,
          period === 'custom' ? startDate : undefined,
          period === 'custom' ? endDate : undefined,
          signal,
        )
      } catch (error) {
        const request = error as { config?: { url?: string }; response?: { status?: number } }
        console.error('Billing dashboard request failed', {
          endpoint: request.config?.url || '/billing/dashboard',
          status: request.response?.status,
          message: error instanceof Error ? error.message : String(error),
        })
        throw error
      }
    },
    enabled: period !== 'custom' || Boolean(startDate && endDate && startDate <= endDate),
    retry: 1,
  })
  const todayQuery = useQuery({
    queryKey: ['billing-dashboard', 'today'],
    queryFn: ({ signal }) => billingService.getBillingDashboard('today', undefined, undefined, signal),
    staleTime: 30_000,
    retry: 1,
  })
  const recentInvoicesQuery = useQuery({
    queryKey: ['billing-dashboard-recent', invoicePeriod, invoiceStartDate, invoiceEndDate, appliedInvoiceFilters, paymentStatus],
    queryFn: ({ signal }) => billingService.getInvoices({
      page: 1,
      limit: 10,
      ...(appliedInvoiceFilters.invoiceNumber ? { invoiceNumber: appliedInvoiceFilters.invoiceNumber } : {}),
      ...(appliedInvoiceFilters.bookingId ? { bookingId: appliedInvoiceFilters.bookingId } : {}),
      ...(appliedInvoiceFilters.customerName ? { customerName: appliedInvoiceFilters.customerName } : {}),
      ...(appliedInvoiceFilters.mobile ? { mobile: appliedInvoiceFilters.mobile } : {}),
      ...(paymentStatus ? { paymentStatus } : {}),
      ...(invoiceDateFilters.startDate ? { startDate: invoiceDateFilters.startDate } : {}),
      ...(invoiceDateFilters.endDate ? { endDate: invoiceDateFilters.endDate } : {}),
    }, signal),
    enabled: invoicePeriod !== 'custom' || Boolean(invoiceStartDate && invoiceEndDate && invoiceStartDate <= invoiceEndDate),
    retry: 1,
  })
  const canViewRecentBookings = hasModuleAccess('bookings') && hasPermission('billing.view')
  const bookingDateFilters = bookingPeriodDates(bookingPeriod, bookingStartDate, bookingEndDate)
  const validBookingDateRange = bookingPeriod !== 'custom'
    || Boolean(bookingStartDate && bookingEndDate && bookingStartDate <= bookingEndDate)
  const recentBookingsQuery = useQuery({
    queryKey: [
      'billing-recent-bookings',
      billingSalonId,
      bookingQuerySearch,
      bookingDateFilters.startDate,
      bookingDateFilters.endDate,
      bookingStatusFilter,
      billingStatusFilter,
      bookingPaymentStatusFilter,
      bookingBranchFilter,
      bookingStaffFilter,
      bookingPage,
      bookingLimit,
    ],
    queryFn: async ({ signal }) => {
      const filters: BillingBookingFilters = {
        salonId: billingSalonId,
        ...(bookingQuerySearch ? billingBookingSearchFilters(bookingQuerySearch) : {}),
        ...(bookingDateFilters.startDate ? { startDate: bookingDateFilters.startDate } : {}),
        ...(bookingDateFilters.endDate ? { endDate: bookingDateFilters.endDate } : {}),
        ...(bookingStatusFilter ? { bookingStatus: bookingStatusFilter } : {}),
        ...(billingStatusFilter ? { billingStatus: billingStatusFilter } : {}),
        ...(bookingPaymentStatusFilter ? { paymentStatus: bookingPaymentStatusFilter } : {}),
        ...(bookingBranchFilter ? { branchId: bookingBranchFilter } : {}),
        ...(bookingStaffFilter ? { staffId: bookingStaffFilter } : {}),
        sortBy: 'createdAt',
        sortOrder: 'desc',
        page: bookingPage,
        limit: bookingLimit,
      }
      try {
        return await billingService.getRecentBookings(filters, signal)
      } catch (error) {
        if (errorStatus(error) !== 404) throw error
        const fallback = await bookingService.getBookings({
          salonId: billingSalonId,
          ...(bookingQuerySearch ? billingBookingSearchFilters(bookingQuerySearch) : {}),
          startDate: bookingDateFilters.startDate || undefined,
          endDate: bookingDateFilters.endDate || undefined,
          status: bookingStatusFilter || undefined,
          branchId: bookingBranchFilter || undefined,
          staffId: bookingStaffFilter || undefined,
          sortBy: 'createdAt',
          sortOrder: 'desc',
          page: bookingPage,
          limit: bookingLimit,
          signal,
        })
        const fallbackRoot = asRecord(fallback)
        const bookings = bookingRows(fallback)
        const pagination = asRecord(fallbackRoot.pagination)
        const enrichedBookings = await Promise.all(bookings.map(async (booking): Promise<Record<string, unknown>> => {
          const existingInvoice = asRecord(booking.billingInvoice || booking.invoice || booking.existingInvoice)
          if (existingInvoice.id || existingInvoice.invoiceId || booking.invoiceExists) {
            return { ...booking, invoice: { ...existingInvoice, exists: true }, invoiceExists: true }
          }
          const id = String(booking.id || booking.bookingId || '')
          if (!id) return { ...booking, invoiceCheckFailed: true }
          try {
            const invoicePage = await billingService.getInvoices({ page: 1, limit: 1, bookingId: id }, signal)
            const invoice = invoicePage.data[0]
            return invoice
              ? { ...booking, invoice: { exists: true, invoiceId: invoice.id, invoiceNumber: invoice.invoiceNumber, status: invoice.status, paymentStatus: invoice.paymentStatus }, invoiceExists: true }
              : { ...booking, invoice: { exists: false }, invoiceExists: false }
          } catch (invoiceError) {
            return { ...booking, invoiceCheckFailed: true, invoiceCheckError: billingErrorMessage(invoiceError) }
          }
        }))
        const filteredBookings = enrichedBookings.filter((booking) => {
          const invoice = asRecord(booking.invoice)
          const bookingStatus = String(booking.status || booking.bookingStatus || '').toUpperCase()
          const effectiveBillingStatus = String(
            booking.billingStatus
            || (invoice.exists || booking.invoiceExists
              ? invoice.status === 'DRAFT' ? 'DRAFT' : invoice.paymentStatus || 'UNPAID'
              : 'NOT_BILLED'),
          ).toUpperCase()
          const paymentStatus = String(invoice.paymentStatus || booking.paymentStatus || booking.bookingPaymentStatus || asRecord(booking.payment).paymentStatus || '').toUpperCase()
          const eligibleStatus = bookingStatusFilter
            ? bookingStatus === bookingStatusFilter
            : ['PENDING', 'CONFIRMED', 'CHECKED_IN', 'IN_PROGRESS', 'DONE', 'COMPLETED', 'CANCELLED', 'NO_SHOW'].includes(bookingStatus)
          return eligibleStatus
            && (!billingStatusFilter || effectiveBillingStatus === billingStatusFilter)
            && (!bookingPaymentStatusFilter || paymentStatus === bookingPaymentStatusFilter)
        })
        return {
          bookings: filteredBookings,
          pagination: Object.keys(pagination).length ? pagination : {
            page: bookingPage,
            limit: bookingLimit,
            total: filteredBookings.length,
            totalPages: bookingPage + (bookings.length === bookingLimit ? 1 : 0),
            hasNextPage: bookings.length === bookingLimit,
            hasPreviousPage: bookingPage > 1,
          },
        }
      }
    },
    enabled: Boolean(billingSalonId && canViewRecentBookings && validBookingDateRange),
    refetchInterval: 60_000,
    staleTime: 30_000,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
    retry: 1,
  })
  const canFilterStaff = hasModuleAccess('staff')
  const bookingStaffQuery = useQuery({
    queryKey: ['billing-booking-staff-options', billingSalonId],
    queryFn: ({ signal }) => staffService.getStaffPage(billingSalonId || undefined, { page: 1, limit: 100, status: 'ACTIVE' }, signal),
    enabled: Boolean(billingSalonId && canViewRecentBookings && canFilterStaff),
    staleTime: 5 * 60_000,
    retry: 1,
  })
  const data = query.data
  const todayData = todayQuery.data
  const recentBookings = bookingRows(recentBookingsQuery.data)
  const recentBookingsPayload = asRecord(recentBookingsQuery.data)
  const recentBookingPagination = asRecord(recentBookingsPayload.pagination)
  const recentBookingInvoiceChecks = useQueries({
    queries: recentBookings.map((booking) => {
      const id = String(booking.id || booking.bookingId || '')
      return {
        queryKey: ['billing-recent-booking-invoice', id],
        queryFn: ({ signal }: { signal: AbortSignal }) => billingService.getInvoices({ page: 1, limit: 1, bookingId: id }, signal),
        enabled: Boolean(id) && Boolean(booking.invoiceCheckFailed),
        staleTime: 30_000,
        retry: 1,
      }
    }),
  })
  const branchOptions = branches.map((entry) => {
    const branch = asRecord(entry)
    const nestedBranch = asRecord(branch.branch)
    return {
      id: String(branch.id || branch.branchId || nestedBranch.id || ''),
      name: String(branch.name || branch.branchName || nestedBranch.name || 'Branch'),
    }
  }).filter((branch) => branch.id)
  const staffOptions = (bookingStaffQuery.data?.items || []).map((staff) => ({
    id: staff.id,
    name: [staff.user.firstName, staff.user.lastName].filter(Boolean).join(' ') || staff.designation || staff.role || 'Staff',
  }))
  const cards = [
    { title: 'Bills today', amount: todayData?.totalInvoices, icon: FileText, count: true },
    { title: 'Revenue today', amount: todayData?.todayRevenue, icon: CircleDollarSign },
    { title: 'Pending payments', amount: todayData?.outstandingAmount, icon: Wallet },
    { title: 'Completed payments', amount: todayData?.paidInvoices, icon: Clock3, count: true },
  ]
  const downloadInvoice = async (invoice: InvoiceRecord) => {
    setDownloadingInvoiceId(invoice.id)
    try {
      const blob = await billingService.downloadInvoice(invoice.id)
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `${invoice.invoiceNumber || invoice.id}.pdf`
      link.click()
      URL.revokeObjectURL(url)
    } catch (error) {
      console.error('Billing dashboard invoice download failed', error)
      toast.error('Unable to download this invoice. Please try again.')
    } finally {
      setDownloadingInvoiceId('')
    }
  }
  const historyData = asRecord(customerDetailsQuery.data)
  const historyCustomer = asRecord(historyData.customer)
  const historySummary = asRecord(historyData.summary)
  const historyStats = asRecord(historyData.stats)
  const customerInvoices = customerInvoicesQuery.data?.data || []
  const lastCompletedBooking = customerBookings.find((booking) => ['DONE', 'COMPLETED'].includes(String(booking.status || booking.bookingStatus || '').toUpperCase()))
  const totalVisits = historySummary.totalVisits ?? historyData.totalVisits ?? historyCustomer.totalVisits ?? historyStats.totalBookings ?? selectedCustomer?.visits
  const lifetimeSpending = historySummary.lifetimeSpending ?? historySummary.totalSpending ?? historyData.lifetimeSpending ?? historyData.totalSpent ?? historyData.totalSpending ?? historyStats.totalPaid ?? historyStats.totalAmount ?? historyCustomer.lifetimeSpending ?? selectedCustomer?.spending
  const pendingCustomerBalance = historyData.outstandingAmount ?? historySummary.outstandingAmount ?? historyStats.balance
  const lastVisitDate = historyData.lastVisitDate ?? historySummary.lastVisitDate ?? asRecord(lastCompletedBooking).bookingDate
  const averageBill = historySummary.averageBillValue ?? historyData.averageBillValue ?? historyCustomer.averageBillValue

  const existingBillsSection = (
    <section aria-label="Existing bills" className="space-y-4 rounded-2xl border bg-card p-4 sm:p-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <h2 className="text-xl font-semibold">Existing Bills</h2>
          <p className="text-sm text-muted-foreground">Open an invoice to review items, collect payment, or print.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <select aria-label="Filter invoices by date" className="h-10 rounded-md border border-input bg-background px-3 text-sm" value={invoicePeriod} onChange={(event) => setInvoicePeriod(event.target.value)}>
            <option value="all">All dates</option>
            <option value="today">Today</option>
            <option value="yesterday">Yesterday</option>
            <option value="last7">Last 7 days</option>
            <option value="month">This month</option>
            <option value="custom">Custom date</option>
          </select>
          <select aria-label="Filter invoices by payment status" className="h-10 rounded-md border border-input bg-background px-3 text-sm" value={paymentStatus} onChange={(event) => setPaymentStatus(event.target.value)}>
            <option value="">All payment statuses</option>
            <option value="PAID">Paid</option>
            <option value="PARTIALLY_PAID">Partially paid</option>
            <option value="UNPAID">Unpaid</option>
            <option value="REFUNDED">Refunded</option>
          </select>
          <Button variant="outline" asChild><Link to="/billing/invoices">View all bills</Link></Button>
        </div>
      </div>
      {invoicePeriod === 'custom' && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Input aria-label="Invoice start date" type="date" value={invoiceStartDate} onChange={(event) => setInvoiceStartDate(event.target.value)} />
          <Input aria-label="Invoice end date" type="date" value={invoiceEndDate} onChange={(event) => setInvoiceEndDate(event.target.value)} />
        </div>
      )}
      {invoicePeriod === 'custom' && (!invoiceStartDate || !invoiceEndDate || invoiceStartDate > invoiceEndDate) && (
        <p role="alert" className="text-sm text-destructive">Choose a valid invoice date range.</p>
      )}
      <form className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4" onSubmit={(event) => {
        event.preventDefault()
        setAppliedInvoiceFilters({
          invoiceNumber: invoiceNumber.trim(),
          bookingId: bookingId.trim(),
          customerName: invoiceCustomerName.trim(),
          mobile: invoiceMobile.trim(),
        })
      }}>
        <Input aria-label="Search invoice number" placeholder="Invoice number" value={invoiceNumber} onChange={(event) => setInvoiceNumber(event.target.value)} />
        <Input aria-label="Search customer name" placeholder="Customer name" value={invoiceCustomerName} onChange={(event) => setInvoiceCustomerName(event.target.value)} />
        <Input aria-label="Search customer mobile" placeholder="Mobile number" value={invoiceMobile} onChange={(event) => setInvoiceMobile(event.target.value)} />
        <Input aria-label="Search booking ID" placeholder="Booking ID" value={bookingId} onChange={(event) => setBookingId(event.target.value)} />
      </form>
      {invoiceNumber + invoiceCustomerName + invoiceMobile + bookingId
        && (appliedInvoiceFilters.invoiceNumber !== invoiceNumber.trim()
          || appliedInvoiceFilters.customerName !== invoiceCustomerName.trim()
          || appliedInvoiceFilters.mobile !== invoiceMobile.trim()
          || appliedInvoiceFilters.bookingId !== bookingId.trim())
        && <p role="status" className="text-xs text-muted-foreground">Searching invoices…</p>}
      {recentInvoicesQuery.isLoading && <div role="status" className="rounded-lg border p-6 text-center text-sm text-muted-foreground">Loading existing bills…</div>}
      {recentInvoicesQuery.isFetching && !recentInvoicesQuery.isLoading && <p role="status" className="text-xs text-muted-foreground">Refreshing bills…</p>}
      {recentInvoicesQuery.isError && <div role="alert" className="rounded-lg border border-destructive/40 p-5 text-sm text-destructive">Unable to load existing bills. <Button type="button" className="ml-2" size="sm" variant="outline" onClick={() => void recentInvoicesQuery.refetch()}>Retry</Button></div>}
      {recentInvoicesQuery.isSuccess && !recentInvoicesQuery.data.data.length && <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">No bills match these filters.</div>}
      {!!recentInvoicesQuery.data?.data.length && (
        <>
          <div className="hidden overflow-x-auto rounded-xl border lg:block">
            <table className="w-full min-w-[1200px] text-left text-sm">
              <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
                <tr>{['Invoice', 'Customer', 'Mobile', 'Booking date', 'Time', 'Services', 'Products', 'Total', 'Paid', 'Balance', 'Payment status', 'Actions'].map((column) => <th key={column} className="whitespace-nowrap px-3 py-3">{column}</th>)}</tr>
              </thead>
              <tbody className="divide-y">
                {recentInvoicesQuery.data.data.map((invoice) => {
                  const booking = asRecord(invoice.booking)
                  const appointment = booking.bookingDate || invoice.bookingDate || invoice.invoiceDate
                  const items = invoiceItems(invoice)
                  const services = items.filter((item) => String(item.itemType || item.type || '').toUpperCase() !== 'PRODUCT')
                  const products = items.filter((item) => String(item.itemType || item.type || '').toUpperCase() === 'PRODUCT')
                  return (
                    <tr key={invoice.id} className="hover:bg-muted/20">
                      <td className="whitespace-nowrap px-3 py-3 font-semibold">{invoice.invoiceNumber}</td>
                      <td className="px-3 py-3">{invoice.customer.name || [invoice.customer.firstName, invoice.customer.lastName].filter(Boolean).join(' ') || 'Customer'}</td>
                      <td className="whitespace-nowrap px-3 py-3">{invoice.customer.mobile || invoice.customer.phone || '—'}</td>
                      <td className="whitespace-nowrap px-3 py-3">{new Date(String(appointment)).toLocaleDateString()}</td>
                      <td className="whitespace-nowrap px-3 py-3">{booking.bookingDate || invoice.bookingDate ? new Date(String(appointment)).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—'}</td>
                      <td className="max-w-48 px-3 py-3">{services.map((item) => item.name).join(', ') || '—'}</td>
                      <td className="max-w-48 px-3 py-3">{products.map((item) => item.name).join(', ') || '—'}</td>
                      <td className="whitespace-nowrap px-3 py-3 font-semibold">{money(invoice.grandTotal)}</td>
                      <td className="whitespace-nowrap px-3 py-3">{money(invoice.paidAmount)}</td>
                      <td className="whitespace-nowrap px-3 py-3">{money(invoice.balance)}</td>
                      <td className="whitespace-nowrap px-3 py-3"><span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium">{readableStatus(invoice.paymentStatus)}</span></td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-1">
                          <Button size="sm" variant="outline" asChild><Link to={`/billing/invoices/${encodeURIComponent(invoice.id)}`}>View</Link></Button>
                          {canPrintInvoice && <Button size="icon" variant="ghost" aria-label={`Print ${invoice.invoiceNumber}`} asChild><Link to={`/billing/invoices/${encodeURIComponent(invoice.id)}/print`}><Printer className="h-4 w-4" /></Link></Button>}
                          {canDownloadInvoice && <Button size="icon" variant="ghost" aria-label={`Download ${invoice.invoiceNumber}`} disabled={downloadingInvoiceId === invoice.id} onClick={() => void downloadInvoice(invoice)}><Download className="h-4 w-4" /></Button>}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <div className="grid gap-3 lg:hidden">
            {recentInvoicesQuery.data.data.map((invoice) => {
              const booking = asRecord(invoice.booking)
              const appointment = booking.bookingDate || invoice.bookingDate || invoice.invoiceDate
              const items = invoiceItems(invoice)
              const services = items.filter((item) => String(item.itemType || item.type || '').toUpperCase() !== 'PRODUCT')
              const products = items.filter((item) => String(item.itemType || item.type || '').toUpperCase() === 'PRODUCT')
              return (
                <article key={invoice.id} className="space-y-3 rounded-xl border p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0"><p className="truncate font-semibold">{invoice.invoiceNumber}</p><p className="text-sm text-muted-foreground">{invoice.customer.name || 'Customer'} · {invoice.customer.mobile || invoice.customer.phone || 'No mobile'}</p></div>
                    <span className="shrink-0 rounded-full bg-muted px-2 py-1 text-xs">{readableStatus(invoice.paymentStatus)}</span>
                  </div>
                  <p className="text-sm text-muted-foreground">{new Date(String(appointment)).toLocaleString()}</p>
                  <p className="text-sm"><span className="font-medium">Services: </span>{services.map((item) => item.name).join(', ') || '—'}</p>
                  <p className="text-sm"><span className="font-medium">Products: </span>{products.map((item) => item.name).join(', ') || '—'}</p>
                  <div className="grid grid-cols-3 gap-2 border-t pt-3 text-sm">
                    <div><p className="text-xs text-muted-foreground">Total</p><p className="font-semibold">{money(invoice.grandTotal)}</p></div>
                    <div><p className="text-xs text-muted-foreground">Paid</p><p>{money(invoice.paidAmount)}</p></div>
                    <div><p className="text-xs text-muted-foreground">Balance</p><p>{money(invoice.balance)}</p></div>
                  </div>
                  <Button className="w-full" variant="outline" asChild><Link to={`/billing/invoices/${encodeURIComponent(invoice.id)}`}>View invoice</Link></Button>
                </article>
              )
            })}
          </div>
        </>
      )}
    </section>
  )

  if (billingLaunch) {
    return (
      <BillingCreate
        key={billingLaunch.bookingId || billingLaunch.customer?.id || 'walk-in'}
        initialBookingId={billingLaunch.bookingId}
        initialCustomer={billingLaunch.customer}
        onExit={() => setBillingLaunch(null)}
      />
    )
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-8">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-medium text-primary">Salon billing</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight">Billing dashboard</h1>
          <p className="mt-2 text-sm text-muted-foreground">Revenue and payment summaries from your billing records.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {!permissionsLoading && canCreateInvoice && <Button type="button" onClick={() => setBillingLaunch({})}>Create new bill</Button>}
          <Button variant="outline" asChild><Link to="/billing/invoices"><Search className="mr-2 h-4 w-4" />Search existing bill</Link></Button>
        </div>
      </header>

      {todayQuery.isLoading && <div role="status" className="h-28 animate-pulse rounded-xl bg-muted" />}
      {todayQuery.isError && <div role="alert" className="rounded-lg border border-destructive/40 p-4 text-sm text-destructive">Unable to load today’s bill totals. <Button type="button" size="sm" variant="outline" onClick={() => void todayQuery.refetch()}>Retry</Button></div>}
      {todayData && (
        <section aria-label="Billing summary" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {cards.map(({ title, amount, icon: Icon, count }) => (
            <Card key={title}>
              <CardContent className="flex items-center justify-between p-5">
                <div>
                  <p className="text-sm text-muted-foreground">{title}</p>
                  <p className="mt-2 text-2xl font-semibold tabular-nums">{count ? Number(amount ?? 0).toLocaleString('en-IN') : money(amount)}</p>
                </div>
                <span className="rounded-xl bg-primary/10 p-3 text-primary"><Icon className="h-5 w-5" /></span>
              </CardContent>
            </Card>
          ))}
        </section>
      )}

      {canViewRecentBookings && (
        <section aria-label="Upcoming and completed bookings" className="space-y-4">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
            <div>
              <h2 className="text-xl font-semibold">Bookings Available for Billing</h2>
              <p className="text-sm text-muted-foreground">Bookings and their billing status load automatically, including cancelled and no-show history.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {!permissionsLoading && canCreateCustomer && <Button type="button" variant="outline" asChild><Link to="/customers">Add customer</Link></Button>}
              <Button type="button" variant="outline" onClick={() => {
                setBookingPage(1)
                setBookingLimit((limit) => limit === 8 ? 25 : 8)
              }}>
                {bookingLimit === 8 ? 'Show more' : 'Show fewer'}
              </Button>
            </div>
          </div>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="pl-9 pr-20"
              aria-label="Search customer name, mobile, email, or booking number"
              placeholder="Search by customer name, mobile, email or booking number..."
              value={customerSearch}
              onChange={(event) => {
                setCustomerSearch(event.target.value)
                setBookingPage(1)
              }}
            />
            {customerSearch && <Button type="button" size="sm" variant="ghost" className="absolute right-1 top-1/2 -translate-y-1/2" onClick={() => { setCustomerSearch(''); setBookingQuerySearch(''); setSelectedCustomer(null); setBookingPage(1) }}>Clear</Button>}
          </div>
          {customerSearch.trim() && bookingQuerySearch !== customerSearch.trim() && <p role="status" className="text-xs text-muted-foreground">Searching bookings…</p>}
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filter bookings by status">
            {[
              { label: 'All', value: '' },
              { label: 'Pending', value: 'PENDING' },
              { label: 'Confirmed', value: 'CONFIRMED' },
              { label: 'Checked In', value: 'CHECKED_IN' },
              { label: 'Completed', value: 'DONE' },
              { label: 'Cancelled', value: 'CANCELLED' },
              { label: 'No-show', value: 'NO_SHOW' },
            ].map((option) => (
              <Button
                key={option.label}
                type="button"
                size="sm"
                variant={bookingStatusFilter === option.value ? 'default' : 'outline'}
                aria-pressed={bookingStatusFilter === option.value}
                onClick={() => { setBookingStatusFilter(option.value); setBookingPage(1) }}
              >
                {option.label}
              </Button>
            ))}
          </div>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
            <select aria-label="Filter bookings by date" className="h-10 min-w-0 rounded-md border border-input bg-background px-3 text-sm" value={bookingPeriod} onChange={(event) => { setBookingPeriod(event.target.value); setBookingPage(1) }}>
              <option value="all">All dates</option>
              <option value="today">Today</option>
              <option value="yesterday">Yesterday</option>
              <option value="week">This week</option>
              <option value="last7">Last 7 days</option>
              <option value="last30">Last 30 days</option>
              <option value="custom">Custom date range</option>
            </select>
            <select aria-label="Filter bookings by billing status" className="h-10 min-w-0 rounded-md border border-input bg-background px-3 text-sm" value={billingStatusFilter} onChange={(event) => {
              const value = event.target.value
              if (value === '' || value === 'NOT_BILLED' || value === 'DRAFT' || value === 'UNPAID' || value === 'PARTIALLY_PAID' || value === 'PAID' || value === 'CANCELLED') {
                setBillingStatusFilter(value)
                setBookingPage(1)
              }
            }}>
              <option value="">All billing statuses</option>
              <option value="NOT_BILLED">Pending billing</option>
              <option value="DRAFT">Draft invoice</option>
              <option value="UNPAID">Unpaid invoice</option>
              <option value="PARTIALLY_PAID">Partially paid</option>
              <option value="PAID">Paid</option>
            </select>
            <select aria-label="Filter bookings by payment status" className="h-10 min-w-0 rounded-md border border-input bg-background px-3 text-sm" value={bookingPaymentStatusFilter} onChange={(event) => { setBookingPaymentStatusFilter(event.target.value); setBookingPage(1) }}>
              <option value="">All payment statuses</option>
              {['UNPAID', 'PARTIALLY_PAID', 'PAID', 'REFUNDED', 'PARTIALLY_REFUNDED'].map((status) => <option key={status} value={status}>{readableStatus(status)}</option>)}
            </select>
            {canFilterStaff && <select aria-label="Filter bookings by staff" className="h-10 min-w-0 rounded-md border border-input bg-background px-3 text-sm" value={bookingStaffFilter} onChange={(event) => { setBookingStaffFilter(event.target.value); setBookingPage(1) }}>
              <option value="">All staff</option>
              {staffOptions.map((staff) => <option key={staff.id} value={staff.id}>{staff.name}</option>)}
            </select>}
            {branchOptions.length > 0 && (
              <select aria-label="Filter bookings by branch" className="h-10 min-w-0 rounded-md border border-input bg-background px-3 text-sm" value={bookingBranchFilter} onChange={(event) => { setBookingBranchFilter(event.target.value); setBookingPage(1) }}>
                <option value="">All branches</option>
                {branchOptions.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
              </select>
            )}
            {bookingPeriod === 'custom' && (
              <>
                <Input aria-label="Booking start date" type="date" value={bookingStartDate} onChange={(event) => { setBookingStartDate(event.target.value); setBookingPage(1) }} />
                <Input aria-label="Booking end date" type="date" value={bookingEndDate} onChange={(event) => { setBookingEndDate(event.target.value); setBookingPage(1) }} />
              </>
            )}
            <Button type="button" variant="ghost" className="sm:col-span-2 lg:col-span-1" onClick={() => {
              setBookingPeriod('all')
              setBookingStartDate('')
              setBookingEndDate('')
              setBookingStatusFilter('')
              setBillingStatusFilter('')
              setBookingPaymentStatusFilter('')
              setBookingBranchFilter('')
              setBookingStaffFilter('')
              setBookingPage(1)
            }}>Reset filters</Button>
          </div>
          {bookingPeriod === 'custom' && !validBookingDateRange && <p role="alert" className="text-sm text-destructive">Choose a valid start and end date.</p>}

          {selectedCustomer && (
            <Card>
              <CardContent className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wide text-primary">Customer summary</p>
                  <h3 className="mt-1 text-lg font-semibold">{selectedCustomer.name}</h3>
                  <p className="text-sm text-muted-foreground">{selectedCustomer.mobile || 'No mobile recorded'}</p>
                  <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
                    <span>Total visits: <strong>{totalVisits == null ? '—' : String(totalVisits)}</strong></span>
                    <span>Lifetime spend: <strong>{lifetimeSpending == null ? '—' : money(Number(lifetimeSpending))}</strong></span>
                    <span>Pending balance: <strong>{pendingCustomerBalance == null ? '—' : money(Number(pendingCustomerBalance))}</strong></span>
                    <span>Last visit: <strong>{lastVisitDate ? new Date(String(lastVisitDate)).toLocaleDateString() : '—'}</strong></span>
                  </div>
                  {customerDetailsQuery.isError && <p role="alert" className="mt-2 text-sm text-destructive">Unable to load customer billing summary. <Button type="button" size="sm" variant="outline" onClick={() => void customerDetailsQuery.refetch()}>Retry</Button></p>}
                  {customerBookingsQuery.isError && <p role="alert" className="mt-2 text-sm text-destructive">Unable to load customer booking history. <Button type="button" size="sm" variant="outline" onClick={() => void customerBookingsQuery.refetch()}>Retry</Button></p>}
                  {customerBookingsQuery.isSuccess && (
                    <div className="mt-3 space-y-1 text-sm">
                      <p className="font-medium">Booking history</p>
                      {customerBookings.slice(0, 3).map((booking) => {
                        const services = Array.isArray(booking.services) ? booking.services.map(asRecord) : []
                        const names = services.map((service) => String(service.name || '')).filter(Boolean)
                        return <p key={String(booking.id || booking.bookingId)} className="text-muted-foreground">
                          {String(booking.bookingNumber || booking.id || 'Booking')} · {booking.bookingDate ? new Date(String(booking.bookingDate)).toLocaleString() : 'Date unavailable'}
                          {names.length ? ` · ${names.join(', ')}` : ''}
                          {` · ${readableStatus(booking.status || booking.bookingStatus)}`}
                          {` · ${asRecord(booking.invoice).exists || booking.invoiceExists ? 'Invoice generated' : 'Not generated'}`}
                        </p>
                      })}
                    </div>
                  )}
                  {selectedCustomer.bookingId && (
                    <div className="mt-4 rounded-lg border bg-muted/20 p-3">
                      <p className="text-sm font-semibold">Latest Booking</p>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {selectedCustomer.bookingNumber || selectedCustomer.bookingId}
                        {selectedCustomer.bookingDate ? ` · ${new Date(selectedCustomer.bookingDate).toLocaleString()}` : ''}
                      </p>
                      <p className="mt-1 text-sm">{selectedCustomer.bookingServices?.join(', ') || 'No services listed'}</p>
                      {selectedCustomer.bookingAmount != null && <p className="mt-1 text-sm font-medium">{money(selectedCustomer.bookingAmount)}</p>}
                      <div className="mt-3 flex flex-wrap gap-2">
                        {selectedCustomer.invoiceExists ? (
                          selectedCustomer.invoiceId
                            ? <Button type="button" size="sm" asChild><Link to={`/billing/invoices/${encodeURIComponent(selectedCustomer.invoiceId)}`}>View / Edit Invoice</Link></Button>
                            : <Button type="button" size="sm" disabled>Invoice already generated</Button>
                        ) : (
                          <Button
                            type="button"
                            size="sm"
                            disabled={!canCreateInvoice || selectedCustomer.invoiceCheckFailed || selectedCustomer.invoiceCheckPending || !['DONE', 'COMPLETED'].includes(String(selectedCustomer.bookingStatus || '').toUpperCase())}
                            onClick={() => setBillingLaunch({ bookingId: selectedCustomer.bookingId })}
                          >
                            {selectedCustomer.invoiceCheckPending
                              ? 'Checking invoice status…'
                              : selectedCustomer.invoiceCheckFailed
                                ? 'Invoice status unavailable'
                              : ['DONE', 'COMPLETED'].includes(String(selectedCustomer.bookingStatus || '').toUpperCase())
                                ? 'Generate Bill'
                                : 'Available after completion'}
                          </Button>
                        )}
                        <Button type="button" size="sm" variant="outline" onClick={() => setHistoryOpen(true)}>View booking history</Button>
                      </div>
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {!selectedCustomer.bookingId && <Button type="button" variant="outline" onClick={() => setHistoryOpen(true)}><History className="mr-2 h-4 w-4" />View history</Button>}
                  {canCreateInvoice && <Button type="button" onClick={() => setBillingLaunch({ customer: selectedCustomer })}>Create walk-in bill</Button>}
                </div>
              </CardContent>
            </Card>
          )}

          {recentBookingsQuery.isLoading && <div role="status" className="grid gap-3 md:grid-cols-2">{Array.from({ length: 2 }, (_, index) => <div key={index} className="h-40 animate-pulse rounded-xl bg-muted" />)}</div>}
          {recentBookingsQuery.isError && (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/40 p-4 text-sm text-destructive">
              <span>{billingErrorMessage(recentBookingsQuery.error)}</span>
              <Button type="button" size="sm" variant="outline" onClick={() => void recentBookingsQuery.refetch()}>Retry</Button>
            </div>
          )}
          {bookingStaffQuery.isError && canFilterStaff && <p role="alert" className="text-sm text-destructive">Unable to load staff filters. <Button type="button" size="sm" variant="outline" onClick={() => void bookingStaffQuery.refetch()}>Retry</Button></p>}
          {recentBookingsQuery.isSuccess && !recentBookings.length && <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">{bookingQuerySearch ? 'No customer or booking found.' : 'No bookings are currently available for this salon.'}</div>}
          {!!recentBookings.length && (
            <div className="grid gap-3 xl:grid-cols-2">
              {recentBookings.map((booking, index) => {
                const id = String(booking.id || booking.bookingId || '')
                const invoiceCheck = recentBookingInvoiceChecks[index]
                const fallbackInvoice = invoiceCheck?.data?.data[0]
                const customer = asRecord(booking.customer)
                const customerUser = asRecord(customer.user)
                const customerName = String(customer.name || [
                  customer.firstName || customerUser.firstName || booking.customerFirstName,
                  customer.lastName || customerUser.lastName || booking.customerLastName,
                ].filter(Boolean).join(' ') || booking.customerName || 'Customer')
                const mobile = String(customer.phone || customer.mobile || customerUser.phone || booking.customerMobile || booking.mobile || '—')
                const services = Array.isArray(booking.services) ? booking.services.map(asRecord) : []
                const serviceNames = services.map((service) => String(service.name || service.serviceName || '')).filter(Boolean)
                const products = Array.isArray(booking.products) ? booking.products.map(asRecord) : []
                const inventoryUsage = asRecord(booking.inventoryUsage)
                const inventoryItems = [
                  ...(Array.isArray(inventoryUsage.items) ? inventoryUsage.items : []),
                  ...(Array.isArray(inventoryUsage.extraItems) ? inventoryUsage.extraItems : []),
                ].map(asRecord)
                const bookingStatus = String(booking.status || booking.bookingStatus || '')
                const displayBookingStatus = ['DONE', 'COMPLETED'].includes(bookingStatus.toUpperCase()) ? 'COMPLETED' : bookingStatus
                const isCompleted = ['DONE', 'COMPLETED'].includes(bookingStatus.toUpperCase())
                const staff = asRecord(booking.staff)
                const staffUser = asRecord(staff.user)
                const staffName = String(staff.name || [staffUser.firstName, staffUser.lastName].filter(Boolean).join(' ') || booking.staffName || 'Not assigned')
                const branchName = String(asRecord(booking.branch).name || '—')
                const invoice = asRecord(booking.invoice)
                const invoiceExists = Boolean(invoice.exists || booking.invoiceExists || booking.existingInvoiceId || fallbackInvoice)
                const invoiceId = String(invoice.invoiceId || invoice.id || booking.existingInvoiceId || fallbackInvoice?.id || '')
                const invoiceNumberValue = String(invoice.invoiceNumber || fallbackInvoice?.invoiceNumber || '')
                const invoicePaymentStatus = invoice.paymentStatus || fallbackInvoice?.paymentStatus || booking.paymentStatus
                const amountSummary = asRecord(booking.amountSummary)
                const paymentSummary = asRecord(booking.payment)
                const originalAmount = amountSummary.originalSubtotal ?? booking.totalAmount
                const amount = amountSummary.grandTotal ?? booking.finalAmount ?? booking.totalAmount
                const amountPaid = amountSummary.amountPaid ?? booking.amountPaid ?? paymentSummary.amountPaid ?? paymentSummary.advancePayment
                const amountDue = amountSummary.amountDue ?? booking.amountDue ?? paymentSummary.outstandingAmount
                const appointmentDate = formatBookingAppointmentDate(booking)
                const appointmentTime = formatBookingAppointmentTime(booking)
                const billingStatus = String(booking.billingStatus || (invoiceExists ? invoice.status || 'UNPAID' : 'NOT_BILLED'))
                const customerId = String(customer.id || customerUser.id || booking.customerId || '')
                const initials = customerName.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()

                return (
                  <article key={id || index} className="min-w-0 rounded-xl border bg-card p-4 shadow-sm">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">{initials || <UserRound className="h-4 w-4" />}</span>
                        <div className="min-w-0">
                          <p className="truncate font-semibold">{customerName}</p>
                          <p className="text-sm text-muted-foreground">{mobile}</p>
                        </div>
                      </div>
                      <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${bookingStatusTone(bookingStatus)}`}>{readableStatus(displayBookingStatus)}</span>
                    </div>
                    <dl className="mt-4 grid gap-x-4 gap-y-3 text-sm sm:grid-cols-2">
                      <div><dt className="text-xs text-muted-foreground">Booking number</dt><dd className="mt-0.5 break-all font-medium">{String(booking.bookingNumber || '—')}</dd></div>
                      <div><dt className="text-xs text-muted-foreground">Appointment date</dt><dd className="mt-0.5 flex items-center gap-1.5 font-medium"><CalendarDays className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />{appointmentDate}</dd></div>
                      <div><dt className="text-xs text-muted-foreground">Appointment time</dt><dd className="mt-0.5 font-medium">{appointmentTime}</dd></div>
                      <div><dt className="text-xs text-muted-foreground">Services</dt><dd className="mt-0.5 font-medium">{serviceNames.length ? `${serviceNames.length} · ${serviceNames.join(', ')}` : 'No services listed'}</dd></div>
                      <div><dt className="text-xs text-muted-foreground">Invoice products</dt><dd className="mt-0.5 font-medium">{products.length ? `${products.length} · ${products.map((product) => String(product.name || product.productName || '')).filter(Boolean).join(', ')}` : 'None added'}</dd></div>
                      <div><dt className="text-xs text-muted-foreground">Inventory usage</dt><dd className="mt-0.5 font-medium">{inventoryItems.length ? inventoryItems.map((item) => `${String(item.productName || item.name || 'Product')} · ${Number(item.quantity || 0)} ${String(item.unit || '')}`.trim()).join(', ') : 'None recorded'}</dd></div>
                      <div><dt className="text-xs text-muted-foreground">Original booking amount</dt><dd className="mt-0.5 font-semibold">{originalAmount == null ? '—' : money(Number(originalAmount))}</dd></div>
                      <div><dt className="text-xs text-muted-foreground">Invoice total</dt><dd className="mt-0.5 font-semibold">{amount == null ? '—' : money(Number(amount))}</dd></div>
                      <div><dt className="text-xs text-muted-foreground">Amount paid</dt><dd className="mt-0.5 font-medium">{amountPaid == null ? '—' : money(Number(amountPaid))}</dd></div>
                      <div><dt className="text-xs text-muted-foreground">Amount due</dt><dd className="mt-0.5 font-medium">{amountDue == null ? '—' : money(Number(amountDue))}</dd></div>
                      <div><dt className="text-xs text-muted-foreground">Assigned staff</dt><dd className="mt-0.5 font-medium">{staffName}</dd></div>
                      <div><dt className="text-xs text-muted-foreground">Branch</dt><dd className="mt-0.5 font-medium">{branchName}</dd></div>
                      <div><dt className="text-xs text-muted-foreground">Billing status</dt><dd className="mt-0.5 font-medium">{booking.invoiceCheckFailed && !invoiceExists && !invoiceCheck?.isSuccess ? invoiceCheck?.isError ? 'Unable to verify' : 'Checking…' : readableStatus(billingStatus)}</dd></div>
                      <div><dt className="text-xs text-muted-foreground">Payment status</dt><dd className="mt-0.5 font-medium">{readableStatus(invoicePaymentStatus || asRecord(booking.payment).paymentStatus || 'UNPAID')}</dd></div>
                    </dl>
                    <div className="mt-4 flex flex-col gap-2 border-t pt-3 sm:flex-row">
                      {customerId && <Button type="button" variant="outline" className="min-w-0 flex-1" onClick={() => setSelectedCustomer({
                        id: customerId,
                        name: customerName,
                        mobile,
                        bookingId: id,
                        bookingNumber: String(booking.bookingNumber || id),
                        ...(typeof (booking.appointmentLocalDate || booking.appointmentDate || booking.bookingDate) === 'string'
                          ? { bookingDate: String(booking.appointmentLocalDate || booking.appointmentDate || booking.bookingDate) }
                          : {}),
                        bookingStatus,
                        ...(amount == null ? {} : { bookingAmount: Number(amount) }),
                        bookingServices: serviceNames,
                        invoiceExists,
                        invoiceCheckFailed: Boolean(booking.invoiceCheckFailed && !invoiceCheck?.isSuccess),
                        invoiceCheckPending: Boolean(booking.invoiceCheckFailed && invoiceCheck?.isLoading),
                        ...(invoiceId ? { invoiceId } : {}),
                        ...(typeof (customer.email || customerUser.email) === 'string' ? { email: String(customer.email || customerUser.email) } : {}),
                      })}>Customer history</Button>}
                      {invoiceExists ? (
                      invoiceId
                        ? <Button type="button" variant="outline" className="min-w-0 flex-1" asChild><Link to={`/billing/invoices/${encodeURIComponent(invoiceId)}`}>View {invoiceNumberValue || 'Invoice'}</Link></Button>
                        : <Button type="button" variant="outline" className="min-w-0 flex-1" disabled>Invoice generated</Button>
                      ) : booking.invoiceCheckFailed ? (
                      <div className="min-w-0 flex-1">
                        <Button type="button" variant="outline" className="w-full" disabled={!invoiceCheck?.isError} onClick={() => void invoiceCheck?.refetch()}>
                          {invoiceCheck?.isError ? 'Retry invoice check' : 'Checking invoice status…'}
                        </Button>
                        {invoiceCheck?.isError && <p role="alert" className="mt-1 text-xs text-destructive">{String(booking.invoiceCheckError || 'Unable to verify whether an invoice exists.')}</p>}
                      </div>
                      ) : (
                        <Button
                          type="button"
                          className="min-w-0 flex-1"
                          disabled={isCompleted && !canCreateInvoice || !id}
                          onClick={() => setBillingLaunch({ bookingId: id })}
                        >
                          {isCompleted ? 'Create Bill' : 'Review Booking'}
                        </Button>
                      )}
                    </div>
                  </article>
                )
              })}
            </div>
          )}
          {Number(recentBookingPagination.totalPages || 0) > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-muted-foreground">
                Page {bookingPage} of {Number(recentBookingPagination.totalPages)} · {Number(recentBookingPagination.total || 0)} bookings
              </p>
              <div className="flex gap-2">
                <Button type="button" variant="outline" disabled={!recentBookingPagination.hasPreviousPage} onClick={() => setBookingPage((page) => Math.max(1, page - 1))}>Previous</Button>
                <Button type="button" variant="outline" disabled={!recentBookingPagination.hasNextPage} onClick={() => setBookingPage((page) => page + 1)}>Next</Button>
              </div>
            </div>
          )}
        </section>
      )}

      {existingBillsSection}

      <section aria-label="Revenue period" className="flex flex-wrap items-center gap-2">
        {periods.map((option) => (
          <Button key={option.value} size="sm" variant={period === option.value ? 'default' : 'outline'} onClick={() => setPeriod(option.value)}>
            {option.label}
          </Button>
        ))}
        {period === 'custom' && (
          <div className="flex flex-wrap items-center gap-2">
            <Input aria-label="Start date" type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} />
            <Input aria-label="End date" type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} />
          </div>
        )}
      </section>

      <Dialog open={historyOpen} onOpenChange={setHistoryOpen}>
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle>Customer billing history</DialogTitle>
            <DialogDescription>{selectedCustomer?.name} · {selectedCustomer?.mobile || 'No mobile recorded'}</DialogDescription>
          </DialogHeader>
          {customerDetailsQuery.isLoading && <p role="status" className="py-6 text-center text-sm text-muted-foreground">Loading customer overview…</p>}
          {customerDetailsQuery.isError && <div role="alert" className="rounded-lg border border-destructive/40 p-4 text-sm text-destructive">Could not load customer statistics. Billing history is shown separately where available.</div>}
          <div className="grid gap-3 sm:grid-cols-3">
            <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Total visits</p><p className="mt-1 text-xl font-semibold">{totalVisits == null ? '—' : String(totalVisits)}</p></CardContent></Card>
            <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Lifetime spending</p><p className="mt-1 text-xl font-semibold">{lifetimeSpending == null ? '—' : money(Number(lifetimeSpending))}</p></CardContent></Card>
            <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Average bill value</p><p className="mt-1 text-xl font-semibold">{averageBill == null ? '—' : money(Number(averageBill))}</p></CardContent></Card>
          </div>
          <section className="max-h-[55vh] space-y-3 overflow-y-auto">
            <h3 className="font-semibold">Billing history</h3>
            {customerInvoicesQuery.isLoading && <p role="status" className="py-6 text-center text-sm text-muted-foreground">Loading invoices…</p>}
            {customerInvoicesQuery.isError && <p role="alert" className="rounded-lg border border-destructive/40 p-4 text-sm text-destructive">Unable to load invoices for this customer.</p>}
            {customerInvoicesQuery.isSuccess && !customerInvoices.length && <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">No invoices found for this customer.</p>}
            {customerInvoices.map((invoice) => {
              const services = invoiceItems(invoice).filter((item) => String(item.itemType || item.type || '').toUpperCase() !== 'PRODUCT')
              const products = invoiceItems(invoice).filter((item) => String(item.itemType || item.type || '').toUpperCase() === 'PRODUCT')
              const staffNames = [...new Set(invoiceItems(invoice).map((item) => {
                const staff = asRecord(item.staff)
                const user = asRecord(staff.user)
                return String(item.professionalName || staff.name || [user.firstName, user.lastName].filter(Boolean).join(' '))
              }).filter(Boolean))]
              return (
                <article key={invoice.id} className="rounded-lg border p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div><h4 className="font-semibold">{invoice.invoiceNumber || 'Invoice'}</h4><p className="text-xs text-muted-foreground">{new Date(invoice.invoiceDate).toLocaleString()}</p></div>
                    <div className="text-right"><p className="font-semibold">{money(invoice.grandTotal)}</p><span className="text-xs text-muted-foreground">{invoice.paymentStatus}</span></div>
                  </div>
                  <p className="mt-2 text-sm text-muted-foreground">
                    {services.length ? `Services: ${services.map((item) => item.name).join(', ')}` : ''}
                    {services.length && products.length ? ' · ' : ''}
                    {products.length ? `Products: ${products.map((item) => item.name).join(', ')}` : ''}
                    {!services.length && !products.length ? 'Invoice items not provided' : ''}
                  </p>
                  {!!staffNames.length && <p className="mt-1 text-xs text-muted-foreground">Staff: {staffNames.join(', ')}</p>}
                  <Button className="mt-3" size="sm" variant="outline" asChild><Link to={`/billing/invoices/${encodeURIComponent(invoice.id)}`}>View invoice</Link></Button>
                </article>
              )
            })}
          </section>
        </DialogContent>
      </Dialog>

      {query.isLoading ? <div role="status" className="rounded-lg border p-8 text-center text-muted-foreground">Loading billing summary…</div> : null}
      {query.isError && (
        <div role="alert" className="rounded-lg border border-destructive/40 p-6 text-sm text-destructive">
          {billingErrorMessage(query.error)}
          {errorStatus(query.error) !== 401 && errorStatus(query.error) !== 403 && <Button className="ml-3" size="sm" variant="outline" onClick={() => void query.refetch()}>Retry</Button>}
        </div>
      )}
      {data && (
        <>
          <section className="grid min-w-0 gap-6 lg:grid-cols-3">
            <Card className="min-w-0 lg:col-span-2">
              <CardHeader><CardTitle className="text-base">Revenue trend</CardTitle></CardHeader>
              <CardContent className="min-w-0">
                {data.revenueSeries.length ? (
                  <div className="flex h-56 items-end gap-3 overflow-x-auto border-b px-2">
                    {data.revenueSeries.map((point) => {
                      const max = Math.max(...data.revenueSeries.map((item) => Number(item.revenue)), 1)
                      const height = Math.max(Number(point.revenue) / max * 100, point.revenue > 0 ? 4 : 0)
                      return (
                        <div key={point.label} className="flex h-full min-w-8 flex-1 flex-col items-center justify-end gap-2">
                          <span className="text-[10px] text-muted-foreground">{money(point.revenue)}</span>
                          <div title={`${point.label}: ${money(point.revenue)}`} className="w-full rounded-t-md bg-primary" style={{ height: `${height}%` }} />
                          <span className="pb-2 text-xs text-muted-foreground">{point.label}</span>
                        </div>
                      )
                    })}
                  </div>
                ) : <p className="py-12 text-center text-sm text-muted-foreground">No revenue activity for this period.</p>}
              </CardContent>
            </Card>
            <Card className="min-w-0">
              <CardHeader><CardTitle className="text-base">Payment methods</CardTitle></CardHeader>
              <CardContent className="space-y-4">
                {data.paymentMethods.length ? data.paymentMethods.map((method) => (
                  <div key={method.method} className="flex items-center justify-between gap-3 text-sm">
                    <span className="flex items-center gap-2"><CalendarDays className="h-4 w-4 text-muted-foreground" />{method.method}</span>
                    <span className="font-semibold tabular-nums">{money(method.amount)}</span>
                  </div>
                )) : <p className="py-8 text-center text-sm text-muted-foreground">No payments for this period.</p>}
              </CardContent>
            </Card>
          </section>

        </>
      )}
    </div>
  )
}
