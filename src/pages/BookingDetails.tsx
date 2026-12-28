import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, CalendarDays, CheckCircle2, PackageCheck, UserRound } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { usePermissionContext } from '@/components/PermissionGuard'
import BookingCompletionModal from '@/components/booking/BookingCompletionModal'
import BookingInventoryConsumption from '@/components/booking/BookingInventoryConsumption'
import { bookingService } from '@/services/booking.service'
import { billingService } from '@/services/billing.service'
import { featureFlags } from '@/config/feature-flags'
import { Input } from '@/components/ui/input'
import { toast } from 'sonner'
import {
  formatBookingAppointmentDate,
  formatBookingAppointmentTime,
} from '@/utils/booking-appointment'

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}

const display = (value: unknown) => value === undefined || value === null || value === '' ? '—' : String(value)

const fullName = (value: unknown) => {
  const person = record(value)
  const user = record(person.user)
  return [user.firstName || person.firstName, user.lastName || person.lastName].filter(Boolean).join(' ') || display(person.name)
}

const bookingSourceLabel = (value: unknown) => ({
  FRONT_DESK: 'Front desk',
  PARTNER_APP: 'Partner app',
  STAFF_APP: 'Staff app',
  APP: 'Customer app',
  WEB: 'Website',
  DIRECT_LINK: 'Direct link',
  WHATSAPP: 'WhatsApp',
}[String(value || '').toUpperCase()] || display(value))

export default function BookingDetails({ inventoryOnly = false }: { inventoryOnly?: boolean }) {
  const { id = '' } = useParams()
  const queryClient = useQueryClient()
  const { hasPermission } = usePermissionContext()
  const [completionOpen, setCompletionOpen] = useState(false)
  const [onlineAmount, setOnlineAmount] = useState('')
  const query = useQuery({
    queryKey: ['booking', id],
    queryFn: () => bookingService.getBookingById(id),
    enabled: Boolean(id),
    retry: 1,
  })
  const booking = record(query.data)
  const customer = record(booking.customer)
  const staff = record(booking.staff)
  const services = Array.isArray(booking.services) ? booking.services.map(record) : []
  const status = String(booking.status || '').toUpperCase()
  const canComplete = hasPermission('bookings.edit') && ['CHECKED_IN', 'IN_PROGRESS'].includes(status)
  const canCollect = hasPermission('billing.payment.collect')
  const bookingBalance = Math.max(0, Number(booking.finalAmount || 0) - Number(booking.totalPaid || 0))
  const paymentRequestsQuery = useQuery({
    queryKey: ['booking-payment-requests', id],
    queryFn: () => billingService.listBookingPaymentRequests(id),
    enabled: Boolean(id && featureFlags.paymentRequests),
  })
  const createPaymentRequestMutation = useMutation({
    mutationFn: (type: 'PAYMENT_LINK' | 'UPI_QR') => {
      const amount = Number(onlineAmount || bookingBalance)
      if (!Number.isFinite(amount) || amount <= 0 || amount > bookingBalance) throw new Error('AMOUNT_EXCEEDS_BALANCE')
      return billingService.createBookingPaymentRequest(id, { type, amount, sendVia: type === 'PAYMENT_LINK' ? 'WHATSAPP' : 'NONE' })
    },
    onSuccess: async () => {
      toast.success('Payment request created.')
      await queryClient.invalidateQueries({ queryKey: ['booking-payment-requests', id] })
    },
    onError: (error) => toast.error(error instanceof Error && error.message === 'AMOUNT_EXCEEDS_BALANCE'
      ? 'Amount is more than the balance due.'
      : 'Unable to create the payment request.'),
  })
  const completionServices = services.map((service) => ({
    serviceId: String(service.serviceId || record(service.service).id || service.id || ''),
    name: String(service.name || service.serviceName || record(service.service).name || 'Service'),
    quantity: Number(service.quantity || 1),
  }))

  if (query.isLoading) return <main className="mx-auto max-w-5xl p-8 text-center text-muted-foreground" role="status">Loading booking…</main>
  if (query.isError || !query.data) return (
    <main className="mx-auto max-w-5xl space-y-4 p-4 sm:p-8">
      <Button variant="ghost" asChild><Link to="/bookings"><ArrowLeft className="mr-2 h-4 w-4" />Bookings</Link></Button>
      <div role="alert" className="rounded-xl border border-destructive/40 p-6 text-sm text-destructive">
        Unable to load this booking. Check your access and try again.
        <Button className="ml-3" size="sm" variant="outline" onClick={() => void query.refetch()}>Retry</Button>
      </div>
    </main>
  )

  return (
    <main className="mx-auto max-w-5xl space-y-6 p-4 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" className="-ml-3" asChild><Link to="/bookings"><ArrowLeft className="mr-2 h-4 w-4" />Bookings</Link></Button>
        <Link className="inline-flex items-center gap-2 text-sm text-primary hover:underline" to={`/bookings/${encodeURIComponent(id)}/inventory`}>
          <PackageCheck className="h-4 w-4" />Inventory consumption
        </Link>
      </div>

      {inventoryOnly ? (
        <header>
          <p className="text-sm font-medium text-primary">Booking {display(booking.bookingNumber || booking.id)}</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight">Inventory consumption</h1>
          <p className="mt-2 text-sm text-muted-foreground">Product-level default consumption and stock availability for this booking.</p>
        </header>
      ) : (
        <>
          <header className="flex flex-col gap-4 rounded-xl border bg-card p-5 sm:flex-row sm:items-center sm:justify-between sm:p-7">
            <div>
              <p className="text-sm font-medium text-primary">Booking details</p>
              <h1 className="mt-1 text-3xl font-bold tracking-tight">{display(booking.bookingNumber || booking.id)}</h1>
              <p className="mt-2 flex items-center gap-2 text-sm text-muted-foreground">
                <CalendarDays className="h-4 w-4" />
                {formatBookingAppointmentDate(booking)}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline">{status === 'IN_PROGRESS' ? 'In service' : display(status)}</Badge>
              {canComplete && <Button onClick={() => setCompletionOpen(true)}><CheckCircle2 className="mr-2 h-4 w-4" />Complete booking</Button>}
            </div>
          </header>

          <section className="grid gap-5 rounded-xl border bg-card p-5 sm:grid-cols-2 sm:p-7">
            <div>
              <h2 className="mb-3 font-semibold">Customer information</h2>
              <p className="font-medium">{fullName(customer)}</p>
              <p className="mt-1 text-sm text-muted-foreground">{display(customer.mobile || customer.phone)}</p>
              <p className="mt-1 text-sm text-muted-foreground">{display(customer.email)}</p>
              <p className="mt-1 text-sm text-muted-foreground">{display(customer.gender)}</p>
              <p className="mt-1 text-sm text-muted-foreground">{display(typeof customer.address === 'string' ? customer.address : record(customer.address).line1)}</p>
            </div>
            <div>
              <h2 className="mb-3 font-semibold">Booking information</h2>
              <dl className="space-y-2 text-sm">
                <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Time</dt><dd>{formatBookingAppointmentTime(booking)}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Status</dt><dd>{display(status)}</dd></div>
                {booking.checkedInAt != null && <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Checked in</dt><dd>{new Date(String(booking.checkedInAt)).toLocaleString()}</dd></div>}
                <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Source</dt><dd>{bookingSourceLabel(booking.bookingSource)}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Professional</dt><dd className="inline-flex items-center gap-1"><UserRound className="h-3 w-3" />{fullName(staff)}</dd></div>
              </dl>
            </div>
          </section>
          {featureFlags.paymentRequests && (
            <section className="space-y-3 rounded-xl border bg-card p-5 sm:p-7">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-semibold">Payments</h2>
                <span className="text-sm text-muted-foreground">Balance {display(bookingBalance)}</span>
              </div>
              {canCollect && bookingBalance > 0 && (
                <div className="grid gap-3 sm:grid-cols-[minmax(180px,240px)_auto_auto] sm:items-end">
                  <label className="space-y-1 text-sm"><span>Amount</span><Input type="number" min="0.01" max={bookingBalance} step="0.01" value={onlineAmount} onChange={(event) => setOnlineAmount(event.target.value)} placeholder={bookingBalance.toFixed(2)} /></label>
                  <Button type="button" variant="outline" disabled={createPaymentRequestMutation.isPending} onClick={() => createPaymentRequestMutation.mutate('PAYMENT_LINK')}>Send payment link</Button>
                  <Button type="button" variant="outline" disabled={createPaymentRequestMutation.isPending} onClick={() => createPaymentRequestMutation.mutate('UPI_QR')}>Show UPI QR</Button>
                </div>
              )}
              {!!paymentRequestsQuery.data?.length && (
                <div className="divide-y rounded-lg border">
                  {paymentRequestsQuery.data.map((request) => (
                    <div key={request.id} className="flex flex-wrap justify-between gap-2 p-3 text-sm">
                      <span>{request.type === 'UPI_QR' ? 'UPI QR' : 'Payment link'}</span>
                      <span>{display(request.status)} · ₹{Number(request.amount).toLocaleString('en-IN')}</span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          <section className="space-y-3 rounded-xl border bg-card p-5 sm:p-7">
            <h2 className="font-semibold">Services</h2>
            <div className="divide-y rounded-lg border">
              {services.map((service, index) => (
                <div key={String(service.id || service.serviceId || index)} className="flex flex-wrap justify-between gap-2 p-3">
                  <span className="font-medium">{display(service.name || service.serviceName || record(service.service).name)}</span>
                  <span className="text-sm text-muted-foreground">{display(record(service.category).name || service.categoryName)} · {display(service.duration || service.durationMinutes)} min · Qty {display(service.quantity || 1)}</span>
                </div>
              ))}
              {!services.length && <p className="p-5 text-center text-sm text-muted-foreground">No services were returned for this booking.</p>}
            </div>
          </section>
        </>
      )}

      <BookingInventoryConsumption bookingId={id} />
      {canComplete && (
        <BookingCompletionModal
          bookingId={id}
          salonId={String(record(booking.salon).parent ? record(record(booking.salon).parent).id : booking.salonId || record(booking.salon).id || '') || undefined}
          branchId={String(booking.branchId || (record(booking.salon).parentId ? booking.salonId : record(booking.branch).id) || '') || undefined}
          services={completionServices}
          open={completionOpen}
          onOpenChange={setCompletionOpen}
          onCompleted={async (completedBooking: Record<string, unknown>) => {
            queryClient.setQueryData(['booking', id], { ...booking, ...completedBooking, status: 'DONE' })
            await Promise.all([
              queryClient.invalidateQueries({ queryKey: ['booking', id] }),
              queryClient.invalidateQueries({ queryKey: ['bookings'] }),
              queryClient.invalidateQueries({ queryKey: ['billing-recent-bookings'] }),
              queryClient.invalidateQueries({ queryKey: ['billing-customer-search'] }),
              queryClient.invalidateQueries({ queryKey: ['booking-inventory-consumption', id] }),
              queryClient.invalidateQueries({ queryKey: ['inventory-stock'] }),
              queryClient.invalidateQueries({ queryKey: ['inventory-salon-stats'] }),
            ])
          }}
        />
      )}
    </main>
  )
}
