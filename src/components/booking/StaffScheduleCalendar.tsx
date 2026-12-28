import { addDays, endOfWeek, format, isSameDay, startOfWeek } from 'date-fns'
import { AlertTriangle, CalendarDays, ChevronLeft, ChevronRight, Clock3, Loader2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { Staff } from '@/services/staff.service'
import type { SlotSocketStatus } from '@/services/socketService'
import {
  formatBookingAppointmentTime,
  getBookingAppointmentDate,
  parseBookingInstant,
} from '@/utils/booking-appointment'

type ScheduleBooking = {
  id: string
  bookingNumber?: string | null
  bookingDate?: string | Date | null
  appointmentDate?: string | Date | null
  appointmentLocalDate?: string | null
  appointmentTime?: string | Date | null
  startTime?: string | Date | null
  endTime?: string | Date | null
  status: string
  customer?: { firstName?: string | null; lastName?: string | null } | null
  services?: Array<{ id?: string; name: string }> | null
  staff?: {
    id?: string
    user?: { firstName?: string | null; lastName?: string | null } | null
  } | null
}

type Props = {
  date: Date
  mode: 'day' | 'week'
  staff: Staff[]
  bookings: ScheduleBooking[]
  isLoading: boolean
  isError: boolean
  errorMessage?: string
  onDateChange: (date: Date) => void
  onModeChange: (mode: 'day' | 'week') => void
  onRetry: () => void
  onBookingSelect: (booking: ScheduleBooking) => void
  realtimeStatus: SlotSocketStatus
  realtimeMessage?: string
}

const STATUS_STYLES: Record<string, string> = {
  PENDING: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  CONFIRMED: 'border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300',
  CHECKED_IN: 'border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300',
  IN_PROGRESS: 'border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300',
  DONE: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  COMPLETED: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  CANCELLED: 'border-muted bg-muted/50 text-muted-foreground',
  NO_SHOW: 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300',
  UNAVAILABLE: 'border-muted bg-muted/50 text-muted-foreground',
  BUSY: 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300',
  AVAILABLE: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
}

const statusLabel = (status: string) => ({
  PENDING: 'Pending',
  CONFIRMED: 'Confirmed · Busy',
  CHECKED_IN: 'In progress · Busy',
  IN_PROGRESS: 'In progress · Busy',
  DONE: 'Completed',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
  NO_SHOW: 'No-show',
  UNAVAILABLE: 'Unavailable',
  BUSY: 'Busy',
  AVAILABLE: 'Available',
}[status] || status.replace(/_/g, ' '))

const staffName = (person: Staff) =>
  `${person.user.firstName} ${person.user.lastName || ''}`.trim()

const bookingStaffName = (booking: ScheduleBooking) =>
  [booking.staff?.user?.firstName, booking.staff?.user?.lastName].filter(Boolean).join(' ')

const includesBooking = (booking: ScheduleBooking, date: Date) => {
  const appointmentDate = getBookingAppointmentDate(booking)
  return appointmentDate ? isSameDay(appointmentDate, date) : false
}

const bookingStartTimestamp = (booking: ScheduleBooking) =>
  parseBookingInstant(booking.startTime)
  || parseBookingInstant(booking.appointmentTime)
  || parseBookingInstant(booking.bookingDate)

export default function StaffScheduleCalendar({
  date,
  mode,
  staff,
  bookings,
  isLoading,
  isError,
  errorMessage,
  onDateChange,
  onModeChange,
  onRetry,
  onBookingSelect,
  realtimeStatus,
  realtimeMessage,
}: Props) {
  const dates = mode === 'day'
    ? [date]
    : Array.from({ length: 7 }, (_, index) => addDays(startOfWeek(date, { weekStartsOn: 1 }), index))
  const rangeLabel = mode === 'day'
    ? format(date, 'EEEE, d MMMM yyyy')
    : `${format(startOfWeek(date, { weekStartsOn: 1 }), 'd MMM')} – ${format(endOfWeek(date, { weekStartsOn: 1 }), 'd MMM yyyy')}`

  const moveDate = (direction: -1 | 1) =>
    onDateChange(addDays(date, direction * (mode === 'day' ? 1 : 7)))

  return (
    <section aria-label="Staff schedule calendar" className="overflow-hidden rounded-2xl border border-border bg-card">
      <header className="flex flex-col gap-3 border-b border-border p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-2">
          <CalendarDays className="h-5 w-5 shrink-0 text-primary" />
          <div className="min-w-0">
            <h2 className="font-semibold">Staff schedule</h2>
            <p className="truncate text-sm text-muted-foreground">{rangeLabel}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-lg border border-border p-1">
            <Button
              type="button"
              size="sm"
              variant={mode === 'day' ? 'secondary' : 'ghost'}
              aria-pressed={mode === 'day'}
              onClick={() => onModeChange('day')}
            >
              Day
            </Button>
            <Button
              type="button"
              size="sm"
              variant={mode === 'week' ? 'secondary' : 'ghost'}
              aria-pressed={mode === 'week'}
              onClick={() => onModeChange('week')}
            >
              Week
            </Button>
          </div>
          <Button type="button" size="sm" variant="outline" onClick={() => onDateChange(new Date())}>Today</Button>
          <Button type="button" size="icon" variant="outline" aria-label="Previous date range" onClick={() => moveDate(-1)}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button type="button" size="icon" variant="outline" aria-label="Next date range" onClick={() => moveDate(1)}>
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </header>

      <div className="flex flex-wrap gap-x-4 gap-y-2 border-b border-border bg-muted/20 px-4 py-3 text-xs text-muted-foreground">
        <span className="font-medium text-foreground">Booking status</span>
        <span><i className="mr-1.5 inline-block h-2 w-2 rounded-full bg-amber-500" />Pending request</span>
        <span><i className="mr-1.5 inline-block h-2 w-2 rounded-full bg-blue-500" />Confirmed · Busy</span>
        <span><i className="mr-1.5 inline-block h-2 w-2 rounded-full bg-violet-500" />In progress · Busy</span>
        <span><i className="mr-1.5 inline-block h-2 w-2 rounded-full bg-emerald-500" />Completed</span>
      </div>

      <p className="border-b border-border px-4 py-2 text-xs text-muted-foreground">
        Availability is determined by the booking service for the selected services and staff. Empty calendar time is not a booking guarantee.
      </p>
      <p
        role="status"
        className={cn(
          'border-b border-border px-4 py-2 text-xs',
          realtimeStatus === 'connected' ? 'text-emerald-700 dark:text-emerald-300' : 'text-muted-foreground',
        )}
      >
        {realtimeStatus === 'connected'
          ? 'Live socket connected; schedule remains verified by the booking API'
          : realtimeMessage || (realtimeStatus === 'reconnecting'
            ? 'Reconnecting to live slot updates…'
            : 'Live updates unavailable. Schedule data refreshes from the booking API.')}
      </p>

      {isLoading ? (
        <div role="status" aria-label="Loading staff schedule" className="flex min-h-56 items-center justify-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading staff schedule…
        </div>
      ) : isError ? (
        <div className="flex min-h-56 flex-col items-center justify-center gap-3 p-6 text-center">
          <AlertTriangle className="h-7 w-7 text-destructive" />
          <p className="font-medium">Unable to load the staff schedule</p>
          {errorMessage && <p className="max-w-lg text-sm text-muted-foreground">{errorMessage}</p>}
          <Button variant="outline" size="sm" onClick={onRetry}>Retry</Button>
        </div>
      ) : staff.length === 0 ? (
        <div className="flex min-h-56 flex-col items-center justify-center gap-2 p-6 text-center">
          <p className="font-medium">No staff members found</p>
          <p className="text-sm text-muted-foreground">Choose a salon or branch with active staff.</p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <div className={cn(
            'grid min-w-full divide-x divide-border',
            mode === 'day'
              ? 'grid-flow-col auto-cols-[minmax(240px,1fr)]'
              : 'grid-cols-1 md:min-w-[980px] md:grid-cols-2 xl:grid-cols-3',
          )}>
            {staff.map((person) => {
              const personBookings = bookings.filter((booking) =>
                booking.staff?.id === person.id
                || (bookingStaffName(booking) && bookingStaffName(booking) === staffName(person)),
              )
              return (
                <article key={person.id} className="min-w-0">
                  <div className="sticky top-0 z-[1] border-b border-border bg-card px-4 py-3">
                    <h3 className="truncate font-semibold">{staffName(person)}</h3>
                    <p className="text-xs text-muted-foreground">
                      {person.staffProfile?.designation || person.designation || 'Staff member'}
                    </p>
                  </div>
                  <div className={cn('divide-y divide-border/70', mode === 'week' && 'grid sm:grid-cols-2 md:grid-cols-1')}>
                    {dates.map((day) => {
                      const dayBookings = personBookings
                        .filter((booking) => includesBooking(booking, day))
                        .sort((left, right) =>
                          (bookingStartTimestamp(left)?.getTime() ?? Number.MAX_SAFE_INTEGER)
                          - (bookingStartTimestamp(right)?.getTime() ?? Number.MAX_SAFE_INTEGER),
                        )
                      return (
                        <section key={day.toISOString()} className="min-h-36 p-3">
                          {mode === 'week' && (
                            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                              {format(day, 'EEE, d MMM')}
                            </h4>
                          )}
                          {dayBookings.length ? (
                            <div className="space-y-2">
                              {dayBookings.map((booking) => {
                                const status = booking.status.toUpperCase()
                                const customer = [booking.customer?.firstName, booking.customer?.lastName].filter(Boolean).join(' ') || 'Customer'
                                const services = booking.services?.map((service) => service.name).filter(Boolean).join(', ')
                                return (
                                  <button
                                    key={booking.id}
                                    type="button"
                                    onClick={() => onBookingSelect(booking)}
                                    className={cn(
                                      'w-full rounded-lg border p-3 text-left transition-colors hover:ring-2 hover:ring-primary/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                                      STATUS_STYLES[status] || STATUS_STYLES.PENDING,
                                    )}
                                    aria-label={`${customer}, ${formatBookingAppointmentTime(booking)}, ${statusLabel(status)}`}
                                  >
                                    <div className="flex items-start justify-between gap-2">
                                      <span className="flex min-w-0 items-center gap-1.5 text-sm font-semibold">
                                        <Clock3 className="h-3.5 w-3.5 shrink-0" />
                                        <span className="truncate">{formatBookingAppointmentTime(booking)}</span>
                                      </span>
                                      <Badge variant="outline" className="shrink-0 border-current/20 bg-background/50 text-[10px]">
                                        {statusLabel(status)}
                                      </Badge>
                                    </div>
                                    <p className="mt-2 truncate text-sm font-medium">{customer}</p>
                                    {services && <p className="mt-1 line-clamp-2 text-xs opacity-80">{services}</p>}
                                    <p className="mt-1 text-[10px] opacity-70">{booking.bookingNumber || `#${booking.id}`}</p>
                                  </button>
                                )
                              })}
                            </div>
                          ) : (
                            <p className="rounded-lg border border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground">
                              No appointments
                            </p>
                          )}
                        </section>
                      )
                    })}
                  </div>
                </article>
              )
            })}
          </div>
        </div>
      )}
    </section>
  )
}
