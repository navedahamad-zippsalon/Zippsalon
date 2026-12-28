import { format } from 'date-fns'

export type BookingAppointment = {
  appointmentDate?: unknown
  appointmentLocalDate?: unknown
  appointmentTime?: unknown
  bookingDate?: unknown
  startTime?: unknown
  endTime?: unknown
}

const parseLocalDate = (value: string) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return null

  const [, yearText, monthText, dayText] = match
  const year = Number(yearText)
  const month = Number(monthText)
  const day = Number(dayText)
  const date = new Date(year, month - 1, day)
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
    ? date
    : null
}

export const parseBookingInstant = (value: unknown): Date | null => {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value
  if (typeof value !== 'string' && typeof value !== 'number') return null
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (!trimmed) return null
    const localDate = parseLocalDate(trimmed)
    if (localDate) return localDate
  }
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

export const getBookingAppointmentDate = (booking: BookingAppointment) =>
  parseLocalDate(typeof booking.appointmentLocalDate === 'string' ? booking.appointmentLocalDate : '')
  || parseBookingInstant(booking.appointmentDate)
  || parseBookingInstant(booking.bookingDate)

export const formatBookingAppointmentDate = (booking: BookingAppointment) => {
  const date = getBookingAppointmentDate(booking)
  return date ? format(date, 'dd MMM yyyy') : '—'
}

export const formatBookingAppointmentTime = (booking: BookingAppointment) => {
  const start = parseBookingInstant(booking.startTime)
    || parseBookingInstant(booking.appointmentTime)
    || parseBookingInstant(booking.bookingDate)
  if (!start) return '—'

  const end = parseBookingInstant(booking.endTime)
  const startText = format(start, 'hh:mm a')
  return end && end >= start ? `${startText} – ${format(end, 'hh:mm a')}` : startText
}

export const formatBookingAppointmentDateTime = (booking: BookingAppointment) => {
  const date = getBookingAppointmentDate(booking)
  const time = formatBookingAppointmentTime(booking)
  if (!date) return '—'
  return `${format(date, 'EEEE, dd MMM yyyy')}${time !== '—' ? ` · ${time}` : ''}`
}
