import { useEffect, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarDays, Check, Clock3, Loader2, MapPin, Phone, Share2, UserRound, WalletCards } from 'lucide-react'
import { toast } from 'sonner'
import { parsePhoneNumberFromString } from 'libphonenumber-js'
import { startOfDay } from 'date-fns'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { Calendar } from '@/components/ui/calendar'
import { useSlotRealtime } from '@/hooks/useSlotRealtime'
import { directBookingService, type DirectBookingCreateResponse, type PublicDirectService } from '@/services/direct-booking.service'
import { CustomerCouponPicker } from '@/components/coupons/CustomerCouponComponents'
import { customerCouponApi, type CustomerCouponContext, type CustomerCouponValidation } from '@/services/customerCouponApi'
import { useLanguage } from '@/i18n/useLanguage'
import { normalizeRole, useAuthStore } from '@/store/useAuthStore'

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void
      on: (event: string, callback: (response: Record<string, string>) => void) => void
    }
  }
}

const errorMessage = (error: unknown) => {
  const failure = error as {
    response?: { status?: number; data?: { message?: unknown; error?: unknown; errors?: unknown; data?: unknown } }
    code?: string
    isAxiosError?: boolean
    message?: string
  }
  const responseData = failure.response?.data
  if (failure.response?.status === 409) {
    return 'This time slot is no longer available. Please select another time.'
  }
  const messageFrom = (value: unknown): string | undefined => {
    if (typeof value === 'string' && value.trim()) return value.trim()
    if (Array.isArray(value)) {
      const messages = value.map(messageFrom).filter((message): message is string => Boolean(message))
      return messages.length ? messages.join(' ') : undefined
    }
    if (value && typeof value === 'object') {
      const message = value as { message?: unknown; error?: unknown; detail?: unknown; errors?: unknown }
      return messageFrom(message.message) || messageFrom(message.error) || messageFrom(message.detail) || messageFrom(message.errors)
    }
    return undefined
  }
  const apiMessage = messageFrom(responseData?.message)
    || messageFrom(responseData?.errors)
    || messageFrom(responseData?.error)
    || messageFrom(responseData?.data)
  if (apiMessage) return apiMessage
  if (failure.isAxiosError && !failure.response) {
    return failure.code === 'ECONNABORTED'
      ? 'The booking request timed out. Check your connection before trying again.'
      : 'Unable to reach the booking service. Check your connection and try again.'
  }
  if (failure.response?.status === 503) return 'The booking service is temporarily unavailable. Please try again shortly.'
  if (failure.response?.status === 400 || failure.response?.status === 422) return 'The booking service rejected the submitted details. Review them and try again.'
  return error instanceof Error ? error.message : 'Unable to complete the booking.'
}

const availabilityErrorMessage = (error: unknown) => {
  const failure = error as {
    response?: { status?: number; data?: { code?: string; message?: unknown; error?: unknown } }
  }
  const responseMessage = failure.response?.data?.message
  const status = failure.response?.status
  const code = failure.response?.data?.code
  if (code === 'WORKING_HOURS_NOT_CONFIGURED' || status === 409) {
    return typeof responseMessage === 'string' && responseMessage.trim()
      ? responseMessage
      : 'Salon hours are not configured for this date. Please contact the salon.'
  }
  const message = errorMessage(error)
  return /<!doctype\b|<[a-z][^>]*>|^\s*Cannot\s+(?:GET|POST|PUT|PATCH|DELETE)\s+|(?:^|\n)\s*at\s+.+:\d+:\d+/i.test(message)
    ? 'Unable to load appointment availability. Please try again.'
    : message
}

const loadRazorpay = () => new Promise<boolean>((resolve) => {
  if (window.Razorpay) return resolve(true)
  const script = document.createElement('script')
  script.src = 'https://checkout.razorpay.com/v1/checkout.js'
  script.onload = () => resolve(true)
  script.onerror = () => resolve(false)
  document.body.appendChild(script)
})

const formatCurrency = (amount: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(amount)
const formatTime = (time: string) => {
  const [hours, minutes] = time.split(':').map(Number)
  const suffix = hours >= 12 ? 'PM' : 'AM'
  const display = hours % 12 || 12
  return `${display}:${String(minutes).padStart(2, '0')} ${suffix}`
}
const estimatedEndTime = (start: string, durationMinutes: number) => {
  const [hours, minutes] = start.split(':').map(Number)
  if (!Number.isInteger(hours) || !Number.isInteger(minutes) || !Number.isFinite(durationMinutes)) return ''
  const end = new Date(2000, 0, 1, hours, minutes + durationMinutes)
  return formatTime(`${String(end.getHours()).padStart(2, '0')}:${String(end.getMinutes()).padStart(2, '0')}`)
}
const dateKey = (date: Date) => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}
const slotDateTime = (date: Date, time: string) => {
  const match = /^([01]?\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/.exec(time)
  if (!match) return null
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    Number(match[1]),
    Number(match[2]),
    Number(match[3] || 0),
  )
}
const isSlotInPast = (date: Date | undefined, time: string, now = new Date()) => {
  if (!date) return false
  const appointment = slotDateTime(date, time)
  return !appointment || appointment.getTime() <= now.getTime()
}
const displayDate = (value: string) => value ? new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'long', year: 'numeric' }).format(new Date(`${value}T12:00:00`)) : ''
const createIdempotencyKey = () => globalThis.crypto?.randomUUID?.()
  || `booking-${Date.now()}-${Math.random().toString(36).slice(2)}`

export default function PublicBooking() {
  const { slug = '' } = useParams()
  const queryClient = useQueryClient()
  const { t } = useLanguage()
  const authUser = useAuthStore((state) => state.user)
  const authToken = useAuthStore((state) => state.token)
  const canUseCustomerCoupons = Boolean(authToken && authUser?.roles.some((role) => normalizeRole(role) === 'CUSTOMER'))
  const [step, setStep] = useState(1)
  const [branchId, setBranchId] = useState('')
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>([])
  const [staffId, setStaffId] = useState('ANY_AVAILABLE')
  const [selectedDate, setSelectedDate] = useState<Date>()
  const [selectedTime, setSelectedTime] = useState('')
  const [mobile, setMobile] = useState('')
  const [customerExisting, setCustomerExisting] = useState(false)
  const [customerCanContinueWithoutDetails, setCustomerCanContinueWithoutDetails] = useState(false)
  const [existingCustomerName, setExistingCustomerName] = useState('')
  const [customerChecked, setCustomerChecked] = useState(false)
  const [customer, setCustomer] = useState({ firstName: '', lastName: '', email: '', gender: '', age: '', address: '' })
  const [customerFormError, setCustomerFormError] = useState('')
  const [paymentMethod, setPaymentMethod] = useState<'pay_later' | 'pay_online'>('pay_later')
  const [appliedCoupon, setAppliedCoupon] = useState<{
    code: string;
    validation: CustomerCouponValidation;
    contextKey: string;
  } | null>(null)
  const [confirmation, setConfirmation] = useState<DirectBookingCreateResponse | null>(null)
  const createLock = useRef(false)
  const bookingIdempotencyKey = useRef<string | null>(null)
  const phoneNumber = parsePhoneNumberFromString(mobile.trim(), 'IN')
  const normalizedMobile = phoneNumber?.isValid() ? phoneNumber.number : ''

  const detailsQuery = useQuery({
    queryKey: ['public-direct-booking', slug],
    queryFn: () => directBookingService.getPublicDetails(slug),
  })
  const details = detailsQuery.data
  const restrictedBranchId = details?.bookingLink.branchId || ''
  const activeBranchId = restrictedBranchId || branchId

  const servicesQuery = useQuery({
    queryKey: ['public-direct-services', slug, activeBranchId],
    queryFn: () => directBookingService.getPublicServices(slug, activeBranchId || undefined),
  })
  const selectedServices = (servicesQuery.data?.services || []).filter((service) => selectedServiceIds.includes(service.id))
  const totalAmount = selectedServices.reduce((sum, service) => sum + Number(service.price), 0)
  const duration = selectedServices.reduce((sum, service) => sum + Number(service.duration), 0)
  const couponContext: CustomerCouponContext | null = details?.salon.id ? {
    salonId: details.salon.id,
    ...(activeBranchId ? { branchId: activeBranchId } : {}),
    serviceIds: selectedServiceIds,
    amount: totalAmount,
    bookingType: 'ONLINE',
    paymentMethod: paymentMethod === 'pay_online' ? 'RAZORPAY' : 'CASH',
  } : null
  const couponContextKey = details?.salon.id ? JSON.stringify({
    salonId: details.salon.id,
    branchId: activeBranchId || undefined,
    serviceIds: [...selectedServiceIds].sort(),
    amount: totalAmount,
    bookingType: 'ONLINE',
    paymentMethod: paymentMethod === 'pay_online' ? 'RAZORPAY' : 'CASH',
  }) : ''
  const couponRevalidating = Boolean(appliedCoupon && appliedCoupon.contextKey !== couponContextKey)
  const billingPreviewQuery = useQuery({
    queryKey: ['customer-booking-billing-preview', details?.salon.id, activeBranchId, [...selectedServiceIds].sort(), appliedCoupon?.code],
    queryFn: () => directBookingService.getCustomerBillingPreview({
      salonId: details?.salon.id || '',
      ...(activeBranchId ? { branchId: activeBranchId } : {}),
      ...(appliedCoupon ? { couponCode: appliedCoupon.code } : {}),
      items: selectedServiceIds.map((serviceId) => ({ serviceId, quantity: 1 })),
    }),
    enabled: canUseCustomerCoupons && Boolean(details?.salon.id) && selectedServiceIds.length > 0,
  })

  useEffect(() => {
    if (!appliedCoupon || !details?.salon.id || appliedCoupon.contextKey === couponContextKey) return
    let active = true
    const context: CustomerCouponContext = {
      salonId: details.salon.id,
      ...(activeBranchId ? { branchId: activeBranchId } : {}),
      serviceIds: selectedServiceIds,
      amount: totalAmount,
      bookingType: 'ONLINE',
      paymentMethod: paymentMethod === 'pay_online' ? 'RAZORPAY' : 'CASH',
    }
    customerCouponApi.validate(appliedCoupon.code, context)
      .then((validation) => {
        if (active) setAppliedCoupon({ code: appliedCoupon.code, validation, contextKey: couponContextKey })
      })
      .catch((error) => {
        if (!active) return
        setAppliedCoupon(null)
        toast.error(errorMessage(error))
      })
    return () => { active = false }
  }, [appliedCoupon, details?.salon.id, activeBranchId, selectedServiceIds, totalAmount, paymentMethod, couponContextKey])

  const staffQuery = useQuery({
    queryKey: ['public-direct-staff', slug, activeBranchId, selectedServiceIds],
    queryFn: () => directBookingService.getPublicStaff(slug, activeBranchId || undefined, selectedServiceIds),
    enabled: selectedServiceIds.length > 0,
    refetchOnMount: 'always',
  })

  const dateText = selectedDate ? dateKey(selectedDate) : ''
  const availabilityQuery = useQuery({
    queryKey: ['public-direct-availability', slug, activeBranchId, selectedServiceIds, staffId, dateText],
    queryFn: ({ signal }) => directBookingService.getAvailability(slug, {
      branchId: activeBranchId || undefined,
      serviceIds: selectedServiceIds,
      staffId: staffId !== 'ANY_AVAILABLE' ? staffId : undefined,
      date: dateText,
    }, signal),
    enabled: Boolean(selectedDate && selectedServiceIds.length),
    refetchOnMount: 'always',
    refetchInterval: 30_000,
    refetchOnWindowFocus: 'always',
  })
  const availabilityRealtime = useSlotRealtime(
    details?.salon.id && dateText
      ? { salonId: details.salon.id, branchId: activeBranchId || undefined, date: dateText, allowGuest: true }
      : null,
    [['public-direct-availability', slug, activeBranchId, selectedServiceIds, staffId, dateText]],
    Boolean(details?.salon.id && dateText && selectedServiceIds.length),
  )
  const selectedSlotIsAvailable = Boolean(
    selectedDate
    && selectedTime
    && availabilityQuery.isSuccess
    && availabilityQuery.data?.slots.some((slot) =>
      slot.start === selectedTime && slot.available && !isSlotInPast(selectedDate, slot.start)),
  )

  const checkCustomerMutation = useMutation({
    mutationFn: () => {
      if (!details?.salon.id) throw new Error('Salon information is unavailable.')
      return directBookingService.checkCustomer(details.salon.id, normalizedMobile)
    },
    onSuccess: (result) => {
      setCustomerExisting(result.exists)
      setCustomerCanContinueWithoutDetails(result.canContinueWithoutDetails)
      setExistingCustomerName(result.customer?.name || [result.customer?.firstName, result.customer?.lastName].filter(Boolean).join(' '))
      setCustomerChecked(true)
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  const createMutation = useMutation({
    mutationFn: async () => {
      if (!selectedDate || !selectedTime) throw new Error('Select a booking date and time.')
      if (isSlotInPast(selectedDate, selectedTime)) {
        throw new Error('The selected time has already passed. Choose a future time slot.')
      }
      if (!normalizedMobile) throw new Error('Enter a valid mobile number.')
      if ((!customerExisting || !customerCanContinueWithoutDetails) && !customer.firstName.trim()) throw new Error('Enter your first name.')
      if (customer.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email.trim())) throw new Error('Enter a valid email address.')
      if (customer.age && (!Number.isInteger(Number(customer.age)) || Number(customer.age) < 1 || Number(customer.age) > 120)) throw new Error('Enter an age between 1 and 120, or leave it blank.')
      if (!selectedServiceIds.length) throw new Error('Select at least one service.')
      if (!bookingIdempotencyKey.current) throw new Error('The booking request could not be prepared. Please try again.')
      const currentAvailability = await availabilityQuery.refetch()
      if (currentAvailability.isError) throw currentAvailability.error
      const currentSlot = currentAvailability.data?.slots.find((slot) => slot.start === selectedTime)
      if (!currentSlot?.available) {
        setSelectedTime('')
        throw new Error('This time slot is no longer available. Please select another time.')
      }
      if (isSlotInPast(selectedDate, selectedTime)) {
        throw new Error('The selected time has already passed. Choose a future time slot.')
      }
      const idempotencyKey = bookingIdempotencyKey.current
      return directBookingService.createBooking({
        slug,
        branchId: activeBranchId || null,
        customer: {
          mobile: normalizedMobile,
          firstName: customer.firstName.trim() || undefined,
          lastName: customer.lastName.trim() || undefined,
          email: customer.email.trim() || undefined,
          gender: customer.gender || undefined,
          age: customer.age ? Number(customer.age) : undefined,
          address: customer.address.trim() || undefined,
        },
        services: selectedServiceIds.map((serviceId) => ({ serviceId })),
        ...(staffId !== 'ANY_AVAILABLE' ? { staffId } : {}),
        bookingDate: dateText,
        startTime: selectedTime,
        paymentMethod,
        ...(appliedCoupon ? { couponCode: appliedCoupon.code } : {}),
        idempotencyKey,
        source: 'DIRECT_LINK',
      })
    },
    onSuccess: async (result) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['customers'] }),
        queryClient.invalidateQueries({ queryKey: ['billing-customer-search'] }),
        queryClient.invalidateQueries({ queryKey: ['billing-customer-summary'] }),
        queryClient.invalidateQueries({ queryKey: ['billing-customer-bookings'] }),
        queryClient.invalidateQueries({ queryKey: ['billing-search-booking'] }),
        queryClient.invalidateQueries({ queryKey: ['customer-bookings'] }),
        queryClient.invalidateQueries({ queryKey: ['public-direct-availability'] }),
      ])
      if (result.payment.method === 'pay_later') {
        setConfirmation(result)
        setStep(7)
        toast.success('Booking confirmed.')
        return
      }
      if (!result.checkout) {
        setConfirmation(result)
        setStep(7)
        toast.error('Your booking was saved, but online checkout is unavailable. The payment status is shown below.')
        return
      }
      const loaded = await loadRazorpay()
      if (!loaded || !window.Razorpay) {
        setConfirmation(result)
        setStep(7)
        toast.error('Your booking was saved, but payment checkout could not be loaded. The payment status is shown below.')
        return
      }
      const razorpay = new window.Razorpay({
        key: result.checkout.keyId,
        amount: result.checkout.amount,
        currency: result.checkout.currency || 'INR',
        order_id: result.checkout.orderId,
        name: details?.salon.name || 'ZippSalon',
        description: 'Salon appointment',
        handler: async (response: Record<string, string>) => {
          try {
            await directBookingService.verifyPayment({
              bookingId: result.booking.id,
              razorpayOrderId: response.razorpay_order_id,
              razorpayPaymentId: response.razorpay_payment_id,
              razorpaySignature: response.razorpay_signature,
            })
            setConfirmation({
              ...result,
              booking: { ...result.booking, paymentStatus: 'PAID' },
              payment: { ...result.payment, status: 'PAID' },
            })
            setStep(7)
            toast.success('Payment verified and booking confirmed.')
          } catch (error) {
            setConfirmation(result)
            setStep(7)
            toast.error(errorMessage(error))
          }
        },
        modal: {
          ondismiss: () => {
            setConfirmation(result)
            setStep(7)
            toast.info('Your booking was saved, but online payment was not completed.')
          },
        },
      })
      razorpay.on('payment.failed', () => {
        setConfirmation(result)
        setStep(7)
        toast.error('Payment failed. Your booking is saved with the payment status shown below.')
      })
      razorpay.open()
    },
    onError: (error) => {
      createLock.current = false
      if ((error as { response?: { status?: number } })?.response?.status === 409) {
        setSelectedTime('')
        void availabilityQuery.refetch()
      }
      toast.error(errorMessage(error))
    },
  })

  const branchOptions = details?.branches || []
  const canContinueServices = (details?.bookingLink.branchId ? true : !branchOptions.length || Boolean(activeBranchId)) && selectedServiceIds.length > 0
  const onlineAvailable = details?.availablePaymentOptions.includes('pay_online') ?? false
  const eligibleStaff = (staffQuery.data?.staff || []).filter((staff) => staff.appointmentAvailable)
  const selectedStaff = eligibleStaff.find((staff) => staff.id === staffId)
  const selectedDuration = availabilityQuery.data?.durationMinutes || duration
  const hasAvailableTimeSlots = Boolean(
    selectedDate && availabilityQuery.data?.slots.some((slot) =>
      slot.available && !isSlotInPast(selectedDate, slot.start)),
  )
  const closedReason = ['SALON_CLOSED', 'BRANCH_CLOSED', 'CLOSED_ON_DATE', 'CLOSED'].includes(
    (availabilityQuery.data?.code || availabilityQuery.data?.reason || '').toUpperCase(),
  )
  const emptyAvailabilityMessage = availabilityQuery.data?.message
    && !/retrieved successfully/i.test(availabilityQuery.data.message)
    ? availabilityQuery.data.message
    : closedReason
      ? 'The salon is closed on this date.'
      : availabilityQuery.data?.reason && !/^[A-Z0-9_]+$/.test(availabilityQuery.data.reason)
        ? availabilityQuery.data.reason
        : 'No available appointment times for this date. Please select another date.'
  const continueCustomer = () => {
    if (!customerChecked) {
      checkCustomerMutation.mutate()
      return
    }
    if ((!customerExisting || !customerCanContinueWithoutDetails) && !customer.firstName.trim()) {
      setCustomerFormError('Enter your first name to continue.')
      return
    }
    if (customer.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email.trim())) {
      setCustomerFormError('Enter a valid email address, or leave it blank.')
      return
    }
    if (customer.age && (!Number.isInteger(Number(customer.age)) || Number(customer.age) < 1 || Number(customer.age) > 120)) {
      setCustomerFormError('Enter an age between 1 and 120, or leave it blank.')
      return
    }
    setCustomerFormError('')
    setStep(6)
  }
  const submitBooking = () => {
    if (createLock.current || createMutation.isPending || couponRevalidating) return
    if (!bookingIdempotencyKey.current) bookingIdempotencyKey.current = createIdempotencyKey()
    createLock.current = true
    createMutation.mutate()
  }
  const selectBranch = (id: string) => {
    bookingIdempotencyKey.current = null
    setBranchId(id)
    setSelectedServiceIds([])
    setStaffId('ANY_AVAILABLE')
    setSelectedDate(undefined)
    setSelectedTime('')
  }
  const toggleService = (serviceId: string) => {
    bookingIdempotencyKey.current = null
    setStaffId('ANY_AVAILABLE')
    setSelectedTime('')
    setSelectedServiceIds((current) => (
      current.includes(serviceId)
        ? current.filter((id) => id !== serviceId)
        : [...current, serviceId]
    ))
  }

  const addToCalendar = () => {
    if (!confirmation || !selectedDate || !selectedTime) return
    const start = new Date(`${dateText}T${selectedTime}:00`)
    const end = new Date(start.getTime() + duration * 60000)
    const stamp = (value: Date) => value.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')
    const ics = [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ZippSalon//Direct Booking//EN',
      'BEGIN:VEVENT',
      `UID:${confirmation.booking.id}@zippsalon.com`,
      `DTSTART:${stamp(start)}`,
      `DTEND:${stamp(end)}`,
      `SUMMARY:${details?.salon.name || 'Salon'} Appointment`,
      `DESCRIPTION:${selectedServices.map((service) => service.name).join(', ')}`,
      'END:VEVENT', 'END:VCALENDAR',
    ].join('\r\n')
    const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `booking-${confirmation.booking.bookingNumber || confirmation.booking.id}.ics`
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 30000)
  }

  if (detailsQuery.isLoading) return <PublicState title="Loading booking..." />
  if (detailsQuery.isError) return <PublicState title="Booking unavailable" description={errorMessage(detailsQuery.error)} />
  if (!details) return <PublicState title="Booking unavailable" description="This booking link is invalid or inactive." />

  if (step === 7 && confirmation) {
    const salonAddress = details.salon.address
    const addressText = salonAddress ? [salonAddress.line1, salonAddress.line2, salonAddress.city, salonAddress.state, salonAddress.postalCode].filter(Boolean).join(', ') : ''
    const confirmedCustomer = confirmation.booking.customer
    const confirmedCustomerName = confirmedCustomer?.name
      || [confirmedCustomer?.firstName, confirmedCustomer?.lastName].filter(Boolean).join(' ')
      || [customer.firstName, customer.lastName].filter(Boolean).join(' ')
      || existingCustomerName
      || 'Customer'
    const paymentStatus = confirmation.booking.paymentStatus || confirmation.payment.status
    const bookingConfirmed = confirmation.payment.method === 'pay_later' || ['PAID', 'SUCCESS', 'COMPLETED'].includes(paymentStatus.toUpperCase())
    return <main className="min-h-screen bg-muted/30 px-4 py-8 sm:py-12">
      <section className="mx-auto max-w-2xl rounded-2xl border border-border bg-card p-6 text-center shadow-sm sm:p-10">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-700"><Check className="h-8 w-8" /></div>
        <h1 className="mt-5 text-3xl font-bold">{bookingConfirmed ? 'Booking Confirmed!' : 'Booking Received'}</h1>
        <p className="mt-2 text-muted-foreground">{bookingConfirmed ? `Thank you, ${confirmedCustomerName}, for booking with ${details.salon.name}.` : `Your appointment with ${details.salon.name} has been saved. Payment is not yet confirmed.`}</p>
        <div className="mt-6 rounded-xl bg-muted/50 p-5 text-left">
          <dl className="grid gap-4 sm:grid-cols-2">
            <ConfirmItem label="Booking reference" value={confirmation.booking.bookingNumber || confirmation.booking.id} />
            <ConfirmItem label="Customer" value={confirmedCustomerName} />
            <ConfirmItem label="Salon" value={details.salon.name} />
            <ConfirmItem label="Booking status" value={confirmation.booking.status} />
            <ConfirmItem label="Payment status" value={paymentStatus} />
            <ConfirmItem label="Payment method" value={confirmation.payment.method === 'pay_later' ? 'Pay at Salon' : 'Online'} />
            <ConfirmItem label="Services" value={selectedServices.map((service) => service.name).join(' + ')} />
            <ConfirmItem label="Staff" value={selectedStaff?.name || 'Any Available Staff'} />
            <ConfirmItem label="Date" value={displayDate(dateText)} />
            <ConfirmItem label="Time" value={formatTime(selectedTime)} />
            <ConfirmItem label="Total" value={formatCurrency(confirmation.booking.finalAmount || totalAmount)} />
          </dl>
        </div>
        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          <Button variant="outline" onClick={addToCalendar}><CalendarDays className="mr-2 h-4 w-4" />Add to Calendar</Button>
          {details.salon.contact?.phone && <Button variant="outline" onClick={() => window.location.href = `tel:${details.salon.contact?.phone}`}><Phone className="mr-2 h-4 w-4" />Contact Salon</Button>}
          {details.salon.contact?.phone && <Button variant="outline" onClick={() => window.open(`https://wa.me/${String(details.salon.contact?.phone).replace(/\D/g, '')}`, '_blank', 'noopener,noreferrer')}><Share2 className="mr-2 h-4 w-4" />WhatsApp Salon</Button>}
          {addressText && <Button variant="ghost" onClick={() => window.open(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addressText)}`, '_blank', 'noopener,noreferrer')}><MapPin className="mr-2 h-4 w-4" />View Booking Details</Button>}
        </div>
      </section>
    </main>
  }

  return <main className="min-h-screen bg-muted/30">
    <header className="border-b border-border bg-card">
      <div className="mx-auto flex max-w-5xl items-center gap-4 px-4 py-4 sm:px-6">
        <div className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-full bg-primary/10 text-primary">
          {details.salon.logo ? <img src={details.salon.logo} alt={details.salon.name} className="h-full w-full object-cover" /> : <UserRound className="h-6 w-6" />}
        </div>
        <div className="min-w-0"><h1 className="truncate text-lg font-bold sm:text-xl">{details.salon.name}</h1><p className="truncate text-xs text-muted-foreground sm:text-sm">{details.salon.address ? [details.salon.address.line1, details.salon.address.city].filter(Boolean).join(', ') : 'Direct appointment booking'}</p></div>
      </div>
    </header>

    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
      <div className="mb-5 grid grid-cols-7 gap-1">
        {[1, 2, 3, 4, 5, 6, 7].map((item) => <div key={item} className={`h-1.5 rounded-full ${item <= step ? 'bg-primary' : 'bg-border'}`} />)}
      </div>

      {step === 1 && <section className="rounded-2xl border border-border bg-card p-5 sm:p-7">
        <StepHeading number={1} title="Select Branch" description={restrictedBranchId ? 'This booking link is restricted to a specific branch.' : 'Choose where you want to visit.'} />
        {restrictedBranchId ? <div className="mt-5 rounded-xl border border-primary/30 bg-primary/5 p-4 font-medium">{branchOptions.find((branch) => branch.id === restrictedBranchId)?.name || 'Selected branch'}</div> : branchOptions.length ? <div className="mt-5 grid gap-3 sm:grid-cols-2">{branchOptions.map((branch) => <button key={branch.id} type="button" onClick={() => selectBranch(branch.id)} className={`rounded-xl border p-4 text-left ${activeBranchId === branch.id ? 'border-primary bg-primary/5' : 'border-border bg-background'}`}><span className="font-semibold">{branch.name}</span>{typeof branch.address === 'object' && branch.address && <span className="mt-1 block text-sm text-muted-foreground">{Object.values(branch.address as Record<string, unknown>).filter(Boolean).slice(0, 3).join(', ')}</span>}</button>)}</div> : <div className="mt-5 rounded-xl border border-border p-4 text-sm text-muted-foreground">The main salon is selected. {details.salon.address ? [details.salon.address.line1, details.salon.address.city].filter(Boolean).join(', ') : ''}</div>}
        <StepFooter back={null} nextLabel="Continue" onNext={() => setStep(2)} nextDisabled={!restrictedBranchId && branchOptions.length > 0 && !branchId} />
      </section>}

      {step === 2 && <section className="rounded-2xl border border-border bg-card p-5 sm:p-7">
        <StepHeading number={2} title="Select Services" description="Choose one or more services." />
        {servicesQuery.isLoading ? <InlineLoading /> : servicesQuery.isError ? <InlineError message={errorMessage(servicesQuery.error)} /> : (
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            {(servicesQuery.data?.services || []).length === 0 ? (
              <div className="col-span-full rounded-xl border border-dashed border-border p-6 text-center">
                <p className="font-medium">No active services available</p>
                <p className="mt-1 text-sm text-muted-foreground">This salon or branch has no active services to book right now.</p>
                <Button type="button" variant="outline" size="sm" className="mt-3" onClick={() => void servicesQuery.refetch()}>
                  Try again
                </Button>
              </div>
            ) : (servicesQuery.data?.services || []).map((service) => (
              <ServiceCard
                key={service.id}
                service={service}
                selected={selectedServiceIds.includes(service.id)} 
                onToggle={() => toggleService(service.id)} 
              />
            ))}
          </div>
        )}
        <div className="mt-5 flex items-center justify-between rounded-xl bg-muted/60 p-4"><div><p className="text-xs text-muted-foreground">Running total</p><p className="text-lg font-bold">{formatCurrency(totalAmount)}</p></div><div className="text-right"><p className="text-xs text-muted-foreground">Duration</p><p className="font-medium">{duration} min</p></div></div>
        <StepFooter back={() => setStep(1)} nextLabel="Continue" onNext={() => setStep(3)} nextDisabled={!canContinueServices} />
      </section>}

      {step === 3 && <section className="rounded-2xl border border-border bg-card p-5 sm:p-7">
        <StepHeading number={3} title="Select Staff" description="Choose a professional or let us assign the next available staff member." />
        {staffQuery.isLoading ? <InlineLoading /> : staffQuery.isError ? <InlineError message={errorMessage(staffQuery.error)} /> : <div className="mt-5 grid gap-3 sm:grid-cols-2">
          {eligibleStaff.length > 0 && <button type="button" onClick={() => { bookingIdempotencyKey.current = null; setStaffId('ANY_AVAILABLE'); setSelectedTime('') }} className={`flex items-center gap-3 rounded-xl border p-4 text-left ${staffId === 'ANY_AVAILABLE' ? 'border-primary bg-primary/5' : 'border-border'}`}>
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary"><UserRound className="h-5 w-5" /></div>
            <div><p className="font-semibold">Any available staff</p><p className="text-sm text-muted-foreground">Book with the first eligible professional.</p></div>
          </button>}
          {eligibleStaff.map((staff) => <button key={staff.id} type="button" onClick={() => { bookingIdempotencyKey.current = null; setStaffId(staff.id); setSelectedTime('') }} className={`flex items-center gap-3 rounded-xl border p-4 text-left ${staffId === staff.id ? 'border-primary bg-primary/5' : 'border-border'}`}>
            <div className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-full bg-muted">{staff.profileImage ? <img src={staff.profileImage} alt={staff.name} className="h-full w-full object-cover" /> : <UserRound className="h-5 w-5" />}</div>
            <div className="min-w-0"><p className="font-semibold">{staff.name}</p><p className="text-sm text-muted-foreground">{staff.designation || 'Salon professional'}</p><Badge variant="default" className="mt-2">Available for booking</Badge></div>
          </button>)}
          {eligibleStaff.length === 0 && <p className="text-sm text-muted-foreground">No active staff members are available for the selected services.</p>}
        </div>}
        <StepFooter back={() => setStep(2)} nextLabel="Continue" onNext={() => setStep(4)} nextDisabled={!staffId || eligibleStaff.length === 0} />
      </section>}

      {step === 4 && <section className="rounded-2xl border border-border bg-card p-5 sm:p-7">
        <StepHeading number={4} title="Date and Time" description="Available slots are checked against the salon and staff schedule." />
        <div className="mt-5 grid gap-5 lg:grid-cols-[auto_1fr]">
          <Calendar mode="single" selected={selectedDate} onSelect={(date) => { bookingIdempotencyKey.current = null; setSelectedDate(date); setSelectedTime('') }} disabled={{ before: startOfDay(new Date()) }} className="mx-auto" />
          <div>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-medium"><Clock3 className="h-4 w-4" />{selectedDate ? displayDate(dateText) : 'Select a date'}</div>
              <p role="status" className="text-xs text-muted-foreground">
                {availabilityRealtime.status === 'connected'
                  ? 'Live updates are on. The latest slot is verified before booking.'
                  : availabilityRealtime.status === 'connecting' || availabilityRealtime.status === 'reconnecting'
                    ? 'Connecting to live updates. Availability is also refreshed periodically.'
                    : 'Live updates are unavailable. Availability refreshes periodically and is verified before booking.'}
              </p>
            </div>
            {availabilityQuery.isLoading ? <InlineLoading message="Loading available slots..." /> : availabilityQuery.isError && !availabilityQuery.data ? <InlineError message={availabilityErrorMessage(availabilityQuery.error)} onRetry={() => { void availabilityQuery.refetch() }} /> : selectedDate ? (
              availabilityQuery.data?.slots.length ? (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {availabilityQuery.data.slots.map((slot) => {
                    const isPast = isSlotInPast(selectedDate, slot.start)
                    const selectable = slot.available && !isPast && !availabilityQuery.isError
                    return <button key={slot.start} type="button" disabled={!selectable} onClick={() => { bookingIdempotencyKey.current = null; setSelectedTime(slot.start) }} className={`rounded-lg border px-3 py-3 text-sm font-medium ${selectedTime === slot.start && selectable ? 'border-primary bg-primary text-primary-foreground' : selectable ? 'border-border bg-background hover:border-primary' : 'border-border bg-muted text-muted-foreground opacity-50'}`}>{formatTime(slot.start)}</button>
                  })}
                </div>
              ) : <p role="status" className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">{emptyAvailabilityMessage}</p>
            ) : <p className="text-sm text-muted-foreground">Choose an available date to see time slots.</p>}
            {availabilityQuery.isFetching && availabilityQuery.data && (
              <p role="status" className="mt-2 text-xs text-muted-foreground">Refreshing availability…</p>
            )}
            {availabilityQuery.isError && availabilityQuery.data && (
              <InlineError
                message={`Availability could not be refreshed. ${availabilityErrorMessage(availabilityQuery.error)}`}
                onRetry={() => { void availabilityQuery.refetch() }}
              />
            )}
            {selectedDate && availabilityQuery.isSuccess && availabilityQuery.data?.slots.length > 0 && !hasAvailableTimeSlots && (
              <p role="status" className="mt-3 rounded-lg border border-dashed p-3 text-sm text-muted-foreground">{emptyAvailabilityMessage}</p>
            )}
            {selectedSlotIsAvailable && <div role="status" className="mt-3 rounded-lg bg-primary/5 p-3 text-sm">
              <p className="font-semibold text-primary">
                {formatTime(selectedTime)} – {estimatedEndTime(selectedTime, selectedDuration)}
                {' · '}{selectedStaff?.name || 'Any available staff'}
              </p>
              <p className="mt-1 text-muted-foreground">
                {displayDate(dateText)} · {selectedServices.map((service) => service.name).join(', ')} · {selectedDuration} minutes
              </p>
            </div>}
            {selectedTime && isSlotInPast(selectedDate, selectedTime) && <p role="alert" className="mt-3 text-sm text-destructive">This time has passed. Select a future slot.</p>}
          </div>
        </div>
        <StepFooter
          back={() => setStep(3)}
          nextLabel="Continue"
          onNext={() => {
            if (isSlotInPast(selectedDate, selectedTime)) {
              setSelectedTime('')
              toast.error('The selected time has passed. Choose a future time slot.')
              return
            }
            setStep(5)
          }}
          nextDisabled={!selectedDate || !selectedSlotIsAvailable}
        />
      </section>}

      {step === 5 && <section className="rounded-2xl border border-border bg-card p-5 sm:p-7">
        <StepHeading number={5} title="Customer Information" description="Only a mobile number is required." />
        <div className="mt-5 max-w-xl space-y-4">
          <div className="space-y-2"><Label htmlFor="booking-mobile">Mobile Number *</Label><Input id="booking-mobile" type="tel" inputMode="tel" autoComplete="tel" aria-invalid={Boolean(mobile && !normalizedMobile)} value={mobile} onChange={(event) => { bookingIdempotencyKey.current = null; setMobile(event.target.value); setCustomerChecked(false); setCustomerExisting(false); setCustomerCanContinueWithoutDetails(false); setExistingCustomerName(''); setCustomerFormError('') }} placeholder="+91 9876543210" />{mobile && !normalizedMobile && <p className="text-sm text-destructive">Enter a valid mobile number, including the country code if needed.</p>}</div>
          {checkCustomerMutation.isError && <p role="alert" className="text-sm text-destructive">{errorMessage(checkCustomerMutation.error)}</p>}
          {customerChecked && customerExisting && <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 text-sm text-emerald-700">Existing customer found. You can continue without adding optional details.</div>}
          {customerChecked && <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2"><Label htmlFor="booking-first-name">First Name {customerExisting && customerCanContinueWithoutDetails ? '(Optional)' : '*'}</Label><Input id="booking-first-name" autoComplete="given-name" aria-required={!customerExisting || !customerCanContinueWithoutDetails} value={customer.firstName} onChange={(event) => { bookingIdempotencyKey.current = null; setCustomer((current) => ({ ...current, firstName: event.target.value })); setCustomerFormError('') }} /></div>
            <div className="space-y-2"><Label htmlFor="booking-last-name">Last Name (Optional)</Label><Input id="booking-last-name" autoComplete="family-name" value={customer.lastName} onChange={(event) => { bookingIdempotencyKey.current = null; setCustomer((current) => ({ ...current, lastName: event.target.value })) }} /></div>
            <div className="space-y-2"><Label htmlFor="booking-email">Email (Optional)</Label><Input id="booking-email" type="email" autoComplete="email" value={customer.email} onChange={(event) => { bookingIdempotencyKey.current = null; setCustomer((current) => ({ ...current, email: event.target.value })); setCustomerFormError('') }} /></div>
            <div className="space-y-2"><Label htmlFor="booking-gender">Gender (Optional)</Label><select id="booking-gender" value={customer.gender} onChange={(event) => { bookingIdempotencyKey.current = null; setCustomer((current) => ({ ...current, gender: event.target.value })) }} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="">Prefer not to say</option><option value="MALE">Male</option><option value="FEMALE">Female</option><option value="OTHER">Other</option></select></div>
            <div className="space-y-2"><Label htmlFor="booking-age">Age (Optional)</Label><Input id="booking-age" type="number" min="1" max="120" value={customer.age} onChange={(event) => { bookingIdempotencyKey.current = null; setCustomer((current) => ({ ...current, age: event.target.value })); setCustomerFormError('') }} /></div>
            <div className="space-y-2 sm:col-span-2"><Label htmlFor="booking-address">Address (Optional)</Label><Textarea id="booking-address" autoComplete="street-address" value={customer.address} onChange={(event) => { bookingIdempotencyKey.current = null; setCustomer((current) => ({ ...current, address: event.target.value })) }} /></div>
          </div>}
          {customerFormError && <p role="alert" className="text-sm text-destructive">{customerFormError}</p>}
        </div>
        <StepFooter back={() => setStep(4)} nextLabel={customerChecked ? 'Continue' : 'Check Mobile'} loading={checkCustomerMutation.isPending} onNext={continueCustomer} nextDisabled={!normalizedMobile || checkCustomerMutation.isPending} />
      </section>}

      {step === 6 && <section className="rounded-2xl border border-border bg-card p-5 sm:p-7">
        <StepHeading number={6} title="Booking Summary" description="Review your appointment before confirming." />
        <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_320px]">
          <dl className="grid gap-3 rounded-xl border border-border p-4 sm:grid-cols-2">
            <SummaryItem label="Salon" value={details.salon.name} />
            <SummaryItem label="Branch" value={activeBranchId ? branchOptions.find((branch) => branch.id === activeBranchId)?.name || 'Selected branch' : 'Main salon'} />
            <SummaryItem label="Customer" value={[customer.firstName, customer.lastName].filter(Boolean).join(' ') || existingCustomerName || (customerExisting ? 'Existing customer' : 'Customer')} />
            <SummaryItem label="Services" value={selectedServices.map((service) => service.name).join(', ')} />
            <SummaryItem label="Staff" value={selectedStaff?.name || 'Any Available Staff'} />
            <SummaryItem label="Date" value={displayDate(dateText)} />
            <SummaryItem label="Time" value={formatTime(selectedTime)} />
            <SummaryItem label="Mobile" value={mobile} />
            <SummaryItem label="Duration" value={`${duration} minutes`} />
          </dl>
          <aside className="rounded-xl bg-muted/50 p-5">
            {billingPreviewQuery.isLoading ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Updating billing preview…</p>
            ) : billingPreviewQuery.data ? (
              <div className="space-y-2 text-sm">
                <div className="flex justify-between gap-3"><span className="text-muted-foreground">Subtotal</span><span>{formatCurrency(billingPreviewQuery.data.billing.subtotal)}</span></div>
                {Number(billingPreviewQuery.data.billing.discount || 0) > 0 && <div className="flex justify-between gap-3"><span className="text-muted-foreground">Discount</span><span>−{formatCurrency(Number(billingPreviewQuery.data.billing.discount))}</span></div>}
                {Number(billingPreviewQuery.data.billing.couponDiscount || 0) > 0 && <div className="flex justify-between gap-3"><span className="text-muted-foreground">{t('coupons.discount')}</span><span className="font-medium text-emerald-700">−{formatCurrency(Number(billingPreviewQuery.data.billing.couponDiscount))}</span></div>}
                {billingPreviewQuery.data.gst.enabled
                  ? <div className="flex justify-between gap-3"><span className="text-muted-foreground">GST ({billingPreviewQuery.data.gst.gstPercentage}%)</span><span>{formatCurrency(billingPreviewQuery.data.gst.totalGstAmount)}</span></div>
                  : <div className="flex justify-between gap-3"><span className="text-muted-foreground">GST</span><span>{formatCurrency(0)}</span></div>}
                <div className="flex justify-between gap-3 border-t pt-2 font-semibold"><span>Final payable</span><span>{formatCurrency(billingPreviewQuery.data.billing.finalPayableAmount)}</span></div>
              </div>
            ) : appliedCoupon ? (
              <div className="mb-4 space-y-2 rounded-lg border bg-background p-3 text-sm">
                <p className="font-semibold">{t('coupons.coupon')}: {appliedCoupon.code}</p>
                <div className="flex justify-between gap-3"><span className="text-muted-foreground">{t('coupons.original_amount')}</span><span>{formatCurrency(appliedCoupon.validation.originalAmount)}</span></div>
                <div className="flex justify-between gap-3"><span className="text-muted-foreground">{t('coupons.discount')}</span><span className="font-medium text-emerald-700">−{formatCurrency(appliedCoupon.validation.discountAmount)}</span></div>
                <div className="flex justify-between gap-3 border-t pt-2 font-semibold"><span>{t('coupons.total_after_coupon')}</span><span>{formatCurrency(appliedCoupon.validation.finalAmount)}</span></div>
              </div>
            ) : <><p className="text-sm text-muted-foreground">Total amount</p><p className="mt-1 text-2xl font-bold">{formatCurrency(totalAmount)}</p></>}
            {appliedCoupon && <Button type="button" size="sm" variant="ghost" disabled={createMutation.isPending || couponRevalidating} onClick={() => { setAppliedCoupon(null); toast.success(t('coupons.coupon_removed')) }}>{t('coupons.remove_coupon')}</Button>}
            {billingPreviewQuery.isError && canUseCustomerCoupons && <p role="alert" className="mt-2 text-xs text-destructive">Billing preview unavailable. Please try again.</p>}
            {canUseCustomerCoupons && couponContext && selectedServiceIds.length > 0 && (
              <div className="mt-3">
                {appliedCoupon
                  ? <p role="status" className="text-xs text-muted-foreground">{couponRevalidating ? t('coupons.revalidating') : t('coupons.applied')}</p>
                  : <CustomerCouponPicker
                    context={couponContext}
                    salonName={details.salon.name}
                    disabled={createMutation.isPending || couponRevalidating}
                    onApplied={({ code, validation }) => {
                      setAppliedCoupon({ code, validation, contextKey: couponContextKey })
                      if (validation.finalAmount <= 0 && paymentMethod === 'pay_online') setPaymentMethod('pay_later')
                    }}
                  />}
              </div>
            )}
            <div className="mt-5 space-y-2">
              {onlineAvailable && <button type="button" disabled={createMutation.isPending} onClick={() => { bookingIdempotencyKey.current = null; setPaymentMethod('pay_online') }} className={`flex w-full items-center gap-3 rounded-lg border p-3 text-left disabled:cursor-not-allowed disabled:opacity-60 ${paymentMethod === 'pay_online' ? 'border-primary bg-primary/5' : 'border-border'}`}><WalletCards className="h-5 w-5" /><span><span className="block font-medium">Pay Online & Confirm</span><span className="text-xs text-muted-foreground">Secure Razorpay checkout</span></span></button>}
              <button type="button" disabled={createMutation.isPending} onClick={() => { bookingIdempotencyKey.current = null; setPaymentMethod('pay_later') }} className={`flex w-full items-center gap-3 rounded-lg border p-3 text-left disabled:cursor-not-allowed disabled:opacity-60 ${paymentMethod === 'pay_later' ? 'border-primary bg-primary/5' : 'border-border'}`}><MapPin className="h-5 w-5" /><span><span className="block font-medium">Book Now – Pay at Salon</span><span className="text-xs text-muted-foreground">No online payment required</span></span></button>
            </div>
          </aside>
        </div>
        {createMutation.isError && <p role="alert" className="mt-4 text-sm text-destructive">{errorMessage(createMutation.error)}</p>}
        <StepFooter back={() => setStep(5)} nextLabel={paymentMethod === 'pay_online' ? 'Pay Online & Confirm' : 'Book Now – Pay at Salon'} loading={createMutation.isPending || couponRevalidating} loadingLabel={couponRevalidating ? t('coupons.revalidating') : 'Submitting booking…'} onNext={submitBooking} nextDisabled={createMutation.isPending || couponRevalidating} />
      </section>}
    </div>
  </main>
}

function ServiceCard({ service, selected, onToggle }: { service: PublicDirectService; selected: boolean; onToggle: () => void }) {
  return <button type="button" onClick={onToggle} className={`overflow-hidden rounded-xl border text-left ${selected ? 'border-primary ring-2 ring-primary/10' : 'border-border'}`}>
    {service.image ? <img src={service.image} alt={service.name} className="h-36 w-full object-cover" /> : <div className="flex h-36 items-center justify-center bg-muted"><CalendarDays className="h-8 w-8 text-muted-foreground" /></div>}
    <div className="p-4"><div className="flex items-start justify-between gap-3"><div><h3 className="font-semibold">{service.name}</h3>{service.description && <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{service.description}</p>}</div><span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${selected ? 'border-primary bg-primary text-primary-foreground' : 'border-border'}`}>{selected && <Check className="h-4 w-4" />}</span></div><div className="mt-3 flex items-center justify-between text-sm"><span className="text-muted-foreground">{service.duration} min</span><span className="font-bold">{formatCurrency(Number(service.price))}</span></div></div>
  </button>
}

function StepHeading({ number, title, description }: { number: number; title: string; description: string }) {
  return <div><p className="text-xs font-semibold uppercase tracking-wide text-primary">Step {number} of 7</p><h2 className="mt-1 text-xl font-bold sm:text-2xl">{title}</h2><p className="mt-1 text-sm text-muted-foreground">{description}</p></div>
}

function StepFooter({ back, nextLabel, loadingLabel, loading = false, onNext, nextDisabled }: { back: (() => void) | null; nextLabel: string; loadingLabel?: string; loading?: boolean; onNext: () => void; nextDisabled?: boolean }) {
  return <div className="mt-6 flex justify-between gap-3 border-t border-border pt-5"><div>{back && <Button type="button" variant="outline" onClick={back} disabled={loading}>Previous</Button>}</div><Button type="button" onClick={onNext} disabled={nextDisabled || loading} aria-busy={loading}>{loading && <Loader2 className="h-4 w-4 animate-spin" />}{loading ? loadingLabel || nextLabel : nextLabel}</Button></div>
}

function SummaryItem({ label, value }: { label: string; value: string }) {
  return <div><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 break-words font-medium">{value}</dd></div>
}

function ConfirmItem({ label, value }: { label: string; value: string }) {
  return <div><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 break-words font-semibold">{value}</dd></div>
}

function InlineLoading({ message = 'Loading...' }: { message?: string }) {
  return <div role="status" className="flex min-h-32 items-center justify-center text-sm text-muted-foreground"><Loader2 className="mr-2 h-5 w-5 animate-spin" />{message}</div>
}

function InlineError({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/30 p-4 text-sm text-destructive">
    <span>{message}</span>
    {onRetry && <Button type="button" variant="outline" size="sm" onClick={onRetry}>Retry</Button>}
  </div>
}

function PublicState({ title, description }: { title: string; description?: string }) {
  return <main className="flex min-h-screen items-center justify-center bg-muted/30 px-4"><section className="w-full max-w-md rounded-2xl border border-border bg-card p-8 text-center"><h1 className="text-2xl font-bold">{title}</h1>{description && <p className="mt-2 text-sm text-muted-foreground">{description}</p>}</section></main>
}
