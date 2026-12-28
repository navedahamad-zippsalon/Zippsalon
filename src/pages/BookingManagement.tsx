import { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { bookingService } from '@/services/booking.service'
import type { BookingLookupType } from '@/services/booking.service'
import { adminService } from '@/services/admin.service'
import { customerBookingApi } from '@/services/customerBookingApi'
import type { CustomerAvailabilitySlot } from '@/services/customerBookingApi'
import { salonLocationApi } from '@/services/salonLocationApi'
import { salonService } from '@/services/service.service'
import { staffService, type Staff } from '@/services/staff.service'
import { customerService, type CustomerMobileLookup } from '@/services/customer.service'
import { useAuthStore } from '@/store/useAuthStore'
import { Button } from '@/components/ui/button'
import { PaginationControls } from '@/components/ui/pagination-controls'
import { Input } from '@/components/ui/input'
import { toast } from 'sonner'
import {
  Calendar as CalendarIcon, Plus, Search, Mail, Phone,
  Loader2, User,
  Building2, Trash2, Eye, CalendarCheck2,
  CheckCircle, History,
  AlertTriangle,
  Clock,
  AlertCircle,
  CheckCircle2,
  XCircle,
  Scissors,
  Play,
  MoreHorizontal,
  Link2,
  RotateCcw,
} from 'lucide-react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Calendar as CalendarUI } from "@/components/ui/calendar"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import PhoneInput from 'react-phone-number-input'
import 'react-phone-number-input/style.css'
import { isValidPhoneNumber } from 'libphonenumber-js'
import {
  type ColumnDef,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Badge } from '@/components/ui/badge'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { endOfMonth, endOfWeek, format, startOfDay, startOfMonth, startOfWeek, subDays } from 'date-fns'
import { cn } from '@/lib/utils'
import { AdminFilterPanel } from '@/components/admin/AdminFilterPanel'
import { compactFilters, type BookingAdminFilters } from '@/types/admin-filters'
import { useSalonBranchFilter } from '@/hooks/useSalonBranchFilter'
import { usePermissionContext } from '@/components/PermissionGuard'
import SearchableSelect, { type SearchableOptionPage } from '@/components/filters/SearchableSelect'
import BookingInventoryConsumption from '@/components/booking/BookingInventoryConsumption'
import BookingCompletionModal from '@/components/booking/BookingCompletionModal'
import StaffScheduleCalendar from '@/components/booking/StaffScheduleCalendar'
import { useSlotRealtime } from '@/hooks/useSlotRealtime'
import {
  formatBookingAppointmentDate,
  formatBookingAppointmentDateTime,
  formatBookingAppointmentTime,
  parseBookingInstant,
} from '@/utils/booking-appointment'

const STATUS_COLORS = {
  PENDING: 'bg-yellow-500/10 text-yellow-500 border-yellow-500/20',
  CONFIRMED: 'bg-blue-500/10 text-blue-500 border-blue-500/20',
  CHECKED_IN: 'bg-indigo-500/10 text-indigo-500 border-indigo-500/20',
  IN_PROGRESS: 'bg-violet-500/10 text-violet-700 border-violet-500/20',
  DONE: 'bg-green-500/10 text-green-500 border-green-500/20',
  CANCELLED: 'bg-red-500/10 text-red-500 border-red-500/20',
  NO_SHOW: 'bg-gray-500/10 text-gray-500 border-gray-500/20',
}

const STATUS_ICONS = {
  PENDING: <Clock className="h-3 w-3" />,
  CONFIRMED: <CheckCircle2 className="h-3 w-3" />,
  CHECKED_IN: <History className="h-3 w-3" />,
  IN_PROGRESS: <Scissors className="h-3 w-3" />,
  DONE: <CheckCircle2 className="h-3 w-3" />,
  CANCELLED: <XCircle className="h-3 w-3" />,
  NO_SHOW: <AlertCircle className="h-3 w-3" />,
}

type CustomerLookupStatus = 'idle' | 'searching' | 'existing' | 'new' | 'created' | 'error'
type BookingFormItem = {
  serviceId?: string
  comboId?: string
  name: string
  price: number
  duration?: number
  quantity?: number
}
type BookingListItem = {
  id: string
  bookingNumber?: string | null
  bookingDate?: string | Date | null
  appointmentDate?: string | Date | null
  appointmentLocalDate?: string | null
  appointmentTime?: string | Date | null
  startTime?: string | Date | null
  endTime?: string | Date | null
  checkedInAt?: string | Date | null
  status: string
  customer?: { firstName?: string | null; lastName?: string | null; phone?: string | null } | null
  services?: Array<{ id?: string; name: string }> | null
  staff?: { id?: string; user?: { firstName?: string | null; lastName?: string | null } | null } | null
  staffId?: string | null
  branch?: { name?: string | null } | null
  salon?: { name?: string | null } | null
}
type BookingListResponse = {
  bookings: BookingListItem[]
  stats?: { todayBookings?: number; pending?: number; completed?: number }
  meta?: { total?: number; pages?: number }
}
type EditableCustomerFields = {
  firstName: boolean
  lastName: boolean
  email: boolean
  gender: boolean
  address: boolean
}

const NO_EDITABLE_CUSTOMER_FIELDS: EditableCustomerFields = {
  firstName: false,
  lastName: false,
  email: false,
  gender: false,
  address: false,
}

const createEmptyCustomerData = (phone = '') => ({
  firstName: '',
  lastName: '',
  email: '',
  phone,
  countryCode: '+91',
  gender: '',
  address: '',
})

const bookingSourceLabel = (source?: string | null) => {
  if (source === 'APP') return 'Mobile App'
  if (source === 'WEB') return 'Web'
  return 'Unknown'
}

const isStaffSelectable = (staff: Staff) => (
  staff.isActive
  && (!staff.employmentStatus || staff.employmentStatus === 'ACTIVE')
  && (!staff.staffProfile?.employmentStatus || staff.staffProfile.employmentStatus === 'ACTIVE')
  && staff.staffProfile?.workingSchedule?.isActive !== false
  && staff.staffProfile?.workingSchedule?.appointmentAvailability !== false
)
const formatBookingCurrency = (amount: number) => new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
}).format(amount)

const bookingDateFilterValue = (date: Date) => format(date, 'yyyy-MM-dd')

const getBookingDatePresetRange = (preset: string, now = new Date()) => {
  const today = startOfDay(now)
  switch (preset) {
    case 'today':
      return { dateFrom: bookingDateFilterValue(today), dateTo: bookingDateFilterValue(today) }
    case 'yesterday': {
      const yesterday = subDays(today, 1)
      return { dateFrom: bookingDateFilterValue(yesterday), dateTo: bookingDateFilterValue(yesterday) }
    }
    case 'last7Days':
      return { dateFrom: bookingDateFilterValue(subDays(today, 6)), dateTo: bookingDateFilterValue(today) }
    case 'last30Days':
      return { dateFrom: bookingDateFilterValue(subDays(today, 29)), dateTo: bookingDateFilterValue(today) }
    case 'thisMonth':
      return { dateFrom: bookingDateFilterValue(startOfMonth(today)), dateTo: bookingDateFilterValue(endOfMonth(today)) }
    default:
      return { dateFrom: undefined, dateTo: undefined }
  }
}

const getBookingDatePreset = (dateFrom?: string, dateTo?: string) => {
  if (!dateFrom && !dateTo) return 'all'
  const presets = ['today', 'yesterday', 'last7Days', 'last30Days', 'thisMonth']
  return presets.find((preset) => {
    const range = getBookingDatePresetRange(preset)
    return range.dateFrom === dateFrom && range.dateTo === dateTo
  }) || 'custom'
}

const bookingStatusLabel = (status: string) => ({
  PENDING: 'Pending',
  CONFIRMED: 'Confirmed',
  CHECKED_IN: 'Checked-in',
  IN_PROGRESS: 'In service',
  DONE: 'Completed',
  CANCELLED: 'Cancelled',
  NO_SHOW: 'No-show',
}[status] || status.replace(/_/g, ' ').toLowerCase())

const buildBookingPayload = (bookingForm: any, customerId?: string, isAdmin = false, hasBranchAccess = true, timeZone?: string) => {
  return {
    ...(bookingForm.salonId ? { salonId: bookingForm.salonId } : {}),
    ...(hasBranchAccess && bookingForm.branchId ? { branchId: bookingForm.branchId } : {}),
    ...(isAdmin && bookingForm.vendorId ? { vendorId: bookingForm.vendorId } : {}),
    ...(customerId || bookingForm.customerId ? { customerId: customerId || bookingForm.customerId } : {}),
    staffId: bookingForm.staffId,
    bookingDate: bookingDateToISOString(bookingForm.bookingDate, timeZone),
    notes: bookingForm.notes || '',
    items: (bookingForm.items || []).map((item: any) => ({
      ...(item.serviceId ? { serviceId: item.serviceId } : {}),
      ...(item.comboId ? { comboId: item.comboId } : {}),
      name: item.name,
      price: Number(item.price || 0),
      quantity: item.quantity || 1,
    })),
  }
}

const backendMessage = (value: unknown): string | undefined => {
  if (typeof value === 'string' && value.trim()) return value.trim()
  if (Array.isArray(value)) {
    const messages = value.map(backendMessage).filter((message): message is string => Boolean(message))
    return messages.length ? messages.join(' ') : undefined
  }
  if (!value || typeof value !== 'object') return undefined
  const record = value as { message?: unknown; error?: unknown; detail?: unknown; errors?: unknown }
  return backendMessage(record.message)
    || backendMessage(record.error)
    || backendMessage(record.detail)
    || backendMessage(record.errors)
}

const bookingErrorMessage = (error: unknown) => {
  const failure = error as { isAxiosError?: boolean; message?: string }
  const response = (error as {
    response?: {
      status?: number
      data?: {
        code?: string
        message?: unknown
        error?: unknown
        data?: unknown
        errors?: Array<{ field?: string; path?: Array<string | number>; message?: string }> | string[]
      }
    }
  })?.response
  const code = response?.data?.code
  const apiMessage = backendMessage(response?.data?.message)
    || backendMessage(response?.data?.error)
    || backendMessage(response?.data?.data)
  const validationMessages = Array.isArray(response?.data?.errors)
    ? response.data.errors.map((issue) => {
      if (typeof issue === 'string') return issue
      const field = issue.field || issue.path?.join('.')
      return issue.message ? `${field ? `${field}: ` : ''}${issue.message}` : ''
    }).filter(Boolean)
    : []
  if (code === 'SALON_ACCESS_DENIED') return 'You do not have access to this salon.'
  if (code === 'BRANCH_ACCESS_DENIED') return 'You do not have access to this branch.'
  if (code === 'BOOKING_ACCESS_DENIED') return 'You do not have permission to update this booking.'
  if (code === 'VENDOR_ACCESS_DENIED') return 'You do not have access to this Vendor.'
  if (code === 'BOOKING_UPDATE_NOT_ALLOWED') {
    return 'Existing booking records prevent this change.'
  }
  if (code === 'BOOKING_AMOUNT_BELOW_PAID') {
    return 'Existing booking records prevent this change.'
  }

  switch (response?.status) {
    case 400:
    case 422:
      return validationMessages.join(' ') || (apiMessage && !/^validation failed\.?$/i.test(apiMessage)
        ? apiMessage
        : 'Some booking details are invalid. Review the form and try again.')
    case 401:
      return 'Your session has expired. Please sign in again.'
    case 403:
      return 'You are not authorized to save this booking.'
    case 404:
      return 'The selected booking or location could not be found.'
    case 409:
      return apiMessage || 'This appointment conflicts with an existing booking. Choose another time.'
    case 429:
      return 'Too many requests. Please wait a moment and try again.'
    default:
      return response?.status
        ? apiMessage || 'Unable to save this booking right now. Please try again.'
        : !failure.isAxiosError && failure.message
          ? failure.message
          : 'Unable to reach the server. Check your connection and try again.'
  }
}

const bookingAvailabilityErrorMessage = (error: unknown, canManageHours = false) => {
  const responseData = (error as { response?: { data?: unknown } })?.response?.data
  const errorCode = responseData && typeof responseData === 'object'
    ? (responseData as Record<string, unknown>).code
    : undefined
  if (errorCode === 'WORKING_HOURS_NOT_CONFIGURED') {
    return canManageHours
      ? 'Appointment hours are not configured. Update the selected salon or branch schedule, or choose another date.'
      : 'Appointment hours are not configured. Please contact the salon administrator.'
  }
  const apiMessage = backendMessage(responseData)
  const isRawBackendPage = (message: string) => /<!doctype\b|<[a-z][^>]*>|^\s*Cannot\s+(?:GET|POST|PUT|PATCH|DELETE)\s+|(?:^|\n)\s*at\s+.+:\d+:\d+/i.test(message)
  if (apiMessage && !isRawBackendPage(apiMessage)) {
    return apiMessage
  }
  const failure = error as { isAxiosError?: boolean; message?: string }
  if (!failure.isAxiosError && failure.message && !isRawBackendPage(failure.message)) {
    return failure.message
  }
  return 'Unable to load appointment availability. Please try again.'
}

const getApiErrorMessage = (error: unknown, fallback: string) => {
  const status = (error as { response?: { status?: number } })?.response?.status
  if (status === 401) return 'Your session has expired. Please sign in again.'
  if (status === 403) return 'You are not authorized to look up this customer.'
  if (status === 404) return 'No customer matched this mobile number.'
  if (status === 429) return 'Too many requests. Please wait a moment and try again.'
  return fallback
}

const BOOKING_LOOKUP_LIMIT = 20
const AVAILABILITY_DAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'] as const
const AVAILABILITY_DAY_LABELS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const
const apiStatus = (error: unknown) => (error as { response?: { status?: number } })?.response?.status
const isTransientRequestFailure = (error: unknown) => {
  const status = apiStatus(error)
  return status === undefined || status === 408 || status === 429 || status >= 500
}

const slotTime = (slot: CustomerAvailabilitySlot, timeZone?: string) => {
  const embeddedTime = /T(\d{2}:\d{2})/.exec(slot.start)?.[1]
  const hasTimezone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(slot.start)
  if (embeddedTime && !hasTimezone) return embeddedTime
  const localTime = /^([01]\d|2[0-3]):[0-5]\d/.exec(slot.start)?.[0]
  if (localTime) return localTime
  const date = new Date(slot.start)
  if (Number.isNaN(date.getTime())) return slot.start.slice(0, 5)
  return new Intl.DateTimeFormat('en-GB', {
    ...(timeZone ? { timeZone } : {}),
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date)
}

const normalizeOperatingHours = (value: unknown) => {
  const source = value && typeof value === 'object' && !Array.isArray(value) && 'workingHours' in value
    ? (value as { workingHours?: unknown }).workingHours
    : value
  const rows: Array<[string, Record<string, unknown>]> = Array.isArray(source)
    ? source.flatMap((item) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return []
      const row = item as Record<string, unknown>
      return typeof (row.dayOfWeek ?? row.day) === 'string'
        ? [[String(row.dayOfWeek ?? row.day).toUpperCase(), row]]
        : []
    })
    : source && typeof source === 'object'
      ? Object.entries(source as Record<string, unknown>).flatMap(([day, item]) => (
        item && typeof item === 'object' && !Array.isArray(item)
          ? [[day.toUpperCase(), item as Record<string, unknown>]]
          : []
      ))
      : []
  const byDay = new Map(rows)

  return AVAILABILITY_DAYS.map((day, index) => {
    const row = byDay.get(day)
    if (!row) return { day: AVAILABILITY_DAY_LABELS[index], configured: false, isOpen: false, open: '', close: '' }
    const open = row.openTime ?? row.open
    const close = row.closeTime ?? row.close
    return {
      day: AVAILABILITY_DAY_LABELS[index],
      configured: true,
      isOpen: row.isOpen === undefined ? Boolean(open && close) : row.isOpen === true || row.isOpen === 'true',
      open: typeof open === 'string' ? open.slice(0, 5) : '',
      close: typeof close === 'string' ? close.slice(0, 5) : '',
    }
  })
}

const readTimezone = (...values: unknown[]) => {
  for (const value of values) {
    if (!value || typeof value !== 'object') continue
    const record = value as Record<string, unknown>
    const timezone = record.timezone ?? record.timeZone ?? record.timezoneId ?? record.timeZoneId
    if (typeof timezone === 'string' && timezone.trim()) return timezone.trim()
  }
  return undefined
}

const validatedTimezone = (...values: unknown[]) => {
  const timeZone = readTimezone(...values)
  if (timeZone) new Intl.DateTimeFormat('en-US', { timeZone })
  return timeZone
}

const bookingDateToISOString = (date: Date, timeZone?: string) => {
  if (!timeZone) return date.toISOString()
  const wallTime = Date.UTC(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    date.getHours(),
    date.getMinutes(),
    date.getSeconds(),
  )
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  })
  let timestamp = wallTime
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const parts = formatter.formatToParts(new Date(timestamp))
    const part = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((item) => item.type === type)?.value)
    const zonedTime = Date.UTC(part('year'), part('month') - 1, part('day'), part('hour'), part('minute'), part('second'))
    const correction = wallTime - zonedTime
    timestamp += correction
    if (correction === 0) break
  }
  return new Date(timestamp).toISOString()
}

const isFutureAvailabilitySlot = (slot: CustomerAvailabilitySlot, date: string, timeZone?: string) => {
  const hasTimezone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(slot.start)
  const appointment = hasTimezone
    ? new Date(slot.start)
    : new Date(bookingDateToISOString(new Date(`${date}T${slotTime(slot, timeZone)}:00`), timeZone))
  return appointment.getTime() > Date.now()
}

export default function BookingManagement() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const { user } = useAuthStore()
  const { hasPermission, hasModuleAccess, isLoading: isPermissionLoading } = usePermissionContext()
  const hasBranchAccess = hasModuleAccess('branches')
  const canCreateBooking = !isPermissionLoading && hasPermission('bookings.create')
  const isAdmin = Boolean(user?.roles.includes('ADMIN') || user?.roles.includes('SUPER_ADMIN'))
  const isVendor = Boolean(user?.roles.includes('VENDOR'))
  const canEditBooking = !isPermissionLoading && (isAdmin || hasPermission('bookings.edit'))
  const canCancelBooking = !isPermissionLoading && (
    isAdmin || hasPermission('bookings.cancel') || hasPermission('bookings.edit')
  )
  const [page, setPage] = useState(1)
  const [scheduleDate, setScheduleDate] = useState(new Date())
  const [scheduleMode, setScheduleMode] = useState<'day' | 'week'>('day')
  const [bookingView, setBookingView] = useState<'list' | 'calendar'>('list')
  const [search, setSearch] = useState(() => searchParams.get('search') || searchParams.get('bookingId') || '')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>(() => searchParams.get('sortOrder') === 'asc' ? 'asc' : 'desc')
  const [customDateRangeSelected, setCustomDateRangeSelected] = useState(false)
  const [filters, setFilters] = useState<BookingAdminFilters>(() => ({
    vendorId: searchParams.get('vendorId') || undefined,
    salonId: searchParams.get('salonId') || undefined,
    branchId: searchParams.get('branchId') || undefined,
    source: searchParams.get('source') === 'APP' || searchParams.get('source') === 'WEB'
      ? searchParams.get('source') as 'APP' | 'WEB'
      : undefined,
    status: searchParams.get('status') || undefined,
    dateFrom: searchParams.get('dateFrom') || undefined,
    dateTo: searchParams.get('dateTo') || undefined,
  }))

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search)
      setPage(1)
    }, 400)
    return () => window.clearTimeout(timer)
  }, [search])
  const [isExporting, setIsExporting] = useState(false)
  const [isBookingModalOpen, setIsBookingModalOpen] = useState(false)
  const [isDetailsModalOpen, setIsDetailsModalOpen] = useState(false)
  const [isRescheduleModalOpen, setIsRescheduleModalOpen] = useState(false)
  const [isCompletionDialogOpen, setIsCompletionDialogOpen] = useState(false)
  const [isCancelDialogOpen, setIsCancelDialogOpen] = useState(false)
  const [isEditMode, setIsEditMode] = useState(false)
  const [selectedBooking, setSelectedBooking] = useState<any>(null)
  const [createdBooking, setCreatedBooking] = useState<any>(null)
  const [isSubmittingBooking, setIsSubmittingBooking] = useState(false)
  const [isSavingCustomer, setIsSavingCustomer] = useState(false)
  const [locationValidationAttempted, setLocationValidationAttempted] = useState(false)
  const [bookingValidationAttempted, setBookingValidationAttempted] = useState(false)
  const [searchService, setSearchService] = useState('')
  const [searchCombo, setSearchCombo] = useState('')

  // Reschedule Form State
  const [rescheduleDate, setRescheduleDate] = useState<Date>(new Date())


  const normalizeScopeId = (value?: string) => {
    if (!value || value === 'all' || value === '__all__') return undefined
    return value
  }

  const { vendorOptions, isVendorsLoading, salonOptions, isSalonsLoading, branchOptions, isBranchesLoading } = useSalonBranchFilter(filters.salonId, filters.vendorId)
  useEffect(() => {
    if (hasBranchAccess) return
    setFilters((current) => current.branchId ? ({ ...current, branchId: undefined }) : current)
    setBookingForm((current) => current.branchId || current.branchName ? ({ ...current, branchId: '', branchName: '' }) : current)
    if (searchParams.has('branchId')) {
      const next = new URLSearchParams(searchParams)
      next.delete('branchId')
      setSearchParams(next, { replace: true })
    }
  }, [hasBranchAccess, searchParams, setSearchParams])

  const updateFilters = (next: BookingAdminFilters, searchValue = search) => {
    const sanitized: BookingAdminFilters = {
      ...next,
      salonId: normalizeScopeId(next.salonId),
      branchId: hasBranchAccess ? normalizeScopeId(next.branchId) : undefined,
      status: next.status === 'ALL' ? undefined : (next.status || undefined),
      dateFrom: next.dateFrom || undefined,
      dateTo: next.dateTo || undefined,
    }

    if (sanitized.salonId && sanitized.branchId && branchOptions.length && !branchOptions.some((option) => option.value === sanitized.branchId)) {
      sanitized.branchId = undefined
    }

    setFilters(sanitized)
    setPage(1)
    const params = new URLSearchParams()
    Object.entries(sanitized).forEach(([key, value]) => { if (value) params.set(key, String(value)) })
    if (searchValue.trim()) params.set('search', searchValue.trim())
    params.set('sortBy', 'createdAt')
    params.set('sortOrder', sortOrder)
    setSearchParams(params)
  }

  const applyBookingFilters = (next: BookingAdminFilters, searchValue = search) => {
    setCustomDateRangeSelected(false)
    setSearch(searchValue)
    setDebouncedSearch(searchValue.trim())
    updateFilters(next, searchValue)
  }

  const clearFilters = () => {
    setCustomDateRangeSelected(false)
    setSearch('')
    setDebouncedSearch('')
    setFilters({})
    setPage(1)
    const params = new URLSearchParams({ sortBy: 'createdAt', sortOrder })
    setSearchParams(params)
  }

  const changeSortOrder = (value: string) => {
    if (value !== 'asc' && value !== 'desc') return
    setSortOrder(value)
    setPage(1)
    const params = new URLSearchParams(searchParams)
    params.set('sortBy', 'createdAt')
    params.set('sortOrder', value)
    setSearchParams(params)
  }

  const applyDatePreset = (preset: string) => {
    if (preset === 'custom') {
      setCustomDateRangeSelected(true)
      return
    }
    setCustomDateRangeSelected(false)
    const range = getBookingDatePresetRange(preset)
    applyBookingFilters({ ...filters, ...range })
  }

  const exportBookings = async () => {
    setIsExporting(true)
    try {
      await bookingService.exportBookings((hasBranchAccess && filters.branchId) || filters.salonId || undefined, {
        ...filters,
        ...(!hasBranchAccess ? { branchId: undefined } : {}),
        search: debouncedSearch.trim() || undefined,
        dateFrom: filters.dateFrom,
        dateTo: filters.dateTo,
      })
      toast.success('Bookings CSV exported')
    } catch (err: any) {
      toast.error(err.response?.data?.message || err.message || 'Unable to export bookings')
    } finally {
      setIsExporting(false)
    }
  }

  useEffect(() => {
    if (filters.branchId && filters.salonId && branchOptions.length && !branchOptions.some((option) => option.value === filters.branchId)) {
      setFilters((current) => ({ ...current, branchId: undefined }))
      setPage(1)
    }
  }, [branchOptions, filters.branchId, filters.salonId])

  const queryFilters = useMemo(() => {
    const effectiveSalonId = normalizeScopeId(filters.salonId)
    const effectiveBranchId = hasBranchAccess ? normalizeScopeId(filters.branchId) : undefined

    const base = {
      ...filters,
      salonId: effectiveSalonId,
      branchId: effectiveBranchId,
      page,
      limit: 10,
      search: debouncedSearch.trim() || undefined,
      status: filters.status || undefined,
      dateFrom: filters.dateFrom || undefined,
      dateTo: filters.dateTo || undefined,
      sortBy: 'createdAt',
      sortOrder,
    }

    return compactFilters(base)
  }, [debouncedSearch, filters, hasBranchAccess, page, sortOrder])

  // Booking Form State
  const [bookingForm, setBookingForm] = useState({
    vendorId: '',
    vendorName: '',
    branchId: '',
    branchName: '',
    customerId: '',
    customerSearch: '',
    customerData: createEmptyCustomerData(),
    staffId: '',
    bookingDate: new Date(),
    items: [] as BookingFormItem[],
    notes: '',
    salonId: '',
    salonName: '',
  })
  const [selectedAvailabilityTime, setSelectedAvailabilityTime] = useState('')

  // Search Results
  const [customerResults, setCustomerResults] = useState<any[]>([])
  const [customerLookupStatus, setCustomerLookupStatus] = useState<CustomerLookupStatus>('idle')
  const [customerLookupError, setCustomerLookupError] = useState('')
  const [customerPhoneTouched, setCustomerPhoneTouched] = useState(false)
  const [identifiedCustomerKey, setIdentifiedCustomerKey] = useState('')
  const [isLookupMatchedCustomer, setIsLookupMatchedCustomer] = useState(false)
  const [isCustomerProfileEdited, setIsCustomerProfileEdited] = useState(false)
  const [editableCustomerFields, setEditableCustomerFields] = useState<EditableCustomerFields>(NO_EDITABLE_CUSTOMER_FIELDS)
  const customerLookupVersionRef = useRef(0)
  const customerLookupRequestRef = useRef<{ key: string; promise: Promise<CustomerMobileLookup> } | null>(null)

  const loadBookingOptions = (
    type: BookingLookupType,
    scope: { vendorId?: string; salonId?: string } = {},
  ) => async (search: string, page: number, signal: AbortSignal): Promise<SearchableOptionPage> => {
    const searchTerms = type === 'vendors' ? search.trim().split(/\s+/).filter(Boolean) : [search]
    const searches = searchTerms.length > 1 ? searchTerms : [search || undefined]
    const results = await Promise.all(searches.map((term) => bookingService.getBookingLookups(type, {
      ...scope,
      search: term || undefined,
      page,
      limit: BOOKING_LOOKUP_LIMIT,
    }, signal)))
    const options = new Map(results.flatMap((result) => result.data).map((option) => [option.id, option]))
    const hasMore = results.some((result) => result.pagination.page < result.pagination.totalPages)
    return {
      items: [...options.values()].map(({ id, name }) => ({ id, name })),
      hasMore,
      nextPage: hasMore ? page + 1 : undefined,
    }
  }

  const activeBookingSalonId = bookingForm.salonId || (
    !isAdmin && !isVendor
      ? filters.salonId || user?.salonId || ''
      : ''
  )
  const activeBookingLocationId = (hasBranchAccess && bookingForm.branchId) || activeBookingSalonId
  const bookingDateKey = format(bookingForm.bookingDate, 'yyyy-MM-dd')
  const bookingHoursQuery = useQuery({
    queryKey: ['booking-form-hours', activeBookingSalonId, bookingForm.branchId],
    queryFn: async ({ signal }) => {
      const salon = await salonLocationApi.get(activeBookingSalonId, signal)
      if (!bookingForm.branchId) {
        return {
          days: normalizeOperatingHours(salon?.timings),
          timeZone: validatedTimezone(salon, salon?.settings, salon?.address),
        }
      }

      const branch = await salonLocationApi.get(bookingForm.branchId, signal)
      let hours: unknown
      try {
        hours = await adminService.getBranchWorkingHours(bookingForm.branchId, signal)
      } catch (error) {
        if (apiStatus(error) !== 404) throw error
        hours = branch?.timings
      }
      return {
        days: normalizeOperatingHours(hours),
        timeZone: validatedTimezone(branch, branch?.settings, branch?.address, branch?.parent, branch?.salon, salon, salon?.settings, salon?.address),
      }
    },
    enabled: isBookingModalOpen && Boolean(activeBookingSalonId),
    retry: (attempt, error) => isTransientRequestFailure(error) && attempt < 1,
  })
  const canEditMatchedCustomer = Boolean(
    isLookupMatchedCustomer &&
    bookingForm.customerId &&
    !isPermissionLoading &&
    hasPermission('customers.create')
  )

  const resetCustomerLookup = (status: CustomerLookupStatus = 'idle', identifiedKey = '') => {
    customerLookupVersionRef.current += 1
    customerLookupRequestRef.current = null
    setCustomerLookupStatus(status)
    setCustomerLookupError('')
    setCustomerPhoneTouched(false)
    setIdentifiedCustomerKey(identifiedKey)
    setIsLookupMatchedCustomer(false)
    setIsCustomerProfileEdited(false)
    setEditableCustomerFields(NO_EDITABLE_CUSTOMER_FIELDS)
  }

  const lookupCustomerByMobile = useCallback((mobile: string) => {
    const key = `${activeBookingSalonId}:${mobile}`
    const pendingLookup = customerLookupRequestRef.current
    if (pendingLookup?.key === key) return pendingLookup.promise

    const requestVersion = customerLookupVersionRef.current
    setCustomerLookupStatus('searching')
    setCustomerLookupError('')

    const lookupPromise = customerService.lookupCustomerByMobile(
      activeBookingSalonId,
      mobile,
      bookingForm.customerData.countryCode || '+91',
    ).then((response) => {
      if (requestVersion !== customerLookupVersionRef.current) return response

      if (response.exists && response.data?.id) {
        const customer = response.data
        setBookingForm((current) => current.customerData.phone === mobile
          ? {
            ...current,
            customerId: customer.id,
            customerSearch: `${customer.firstName || ''} ${customer.lastName || ''}`.trim(),
            customerData: {
              firstName: customer.firstName || '',
              lastName: customer.lastName || '',
              email: customer.email || '',
              phone: customer.mobile || customer.phone || mobile,
              countryCode: customer.countryCode || current.customerData.countryCode || '+91',
              gender: customer.gender || '',
              address: customer.address || '',
            },
          }
          : current)
        setIsLookupMatchedCustomer(true)
        setEditableCustomerFields({
          firstName: !customer.firstName || customer.firstName === 'Guest',
          lastName: !customer.lastName,
          email: !customer.email,
          gender: !customer.gender,
          address: !customer.address,
        })
        setIsCustomerProfileEdited(false)
        setCustomerLookupStatus('existing')
      } else if (response.exists) {
        throw new Error('Customer lookup returned no customer details.')
      } else {
        setBookingForm((current) => current.customerData.phone === mobile
          ? {
            ...current,
            customerId: '',
            customerSearch: '',
            customerData: {
              ...current.customerData,
              firstName: '',
              lastName: '',
              email: '',
              gender: '',
              address: '',
            },
          }
          : current)
        setIsLookupMatchedCustomer(false)
        setEditableCustomerFields(NO_EDITABLE_CUSTOMER_FIELDS)
        setIsCustomerProfileEdited(false)
        setCustomerLookupStatus('new')
      }

      setIdentifiedCustomerKey(key)
      return response
    }).catch((error) => {
      if (requestVersion === customerLookupVersionRef.current) {
        setCustomerLookupStatus('error')
        setCustomerLookupError(getApiErrorMessage(error, 'Unable to check this mobile number. Please retry.'))
      }
      throw error
    }).finally(() => {
      if (customerLookupRequestRef.current?.promise === lookupPromise) {
        customerLookupRequestRef.current = null
      }
    })

    customerLookupRequestRef.current = { key, promise: lookupPromise }
    return lookupPromise
  }, [activeBookingSalonId, bookingForm.customerData.countryCode])

  const handleCustomerMobileChange = (mobile?: string) => {
    resetCustomerLookup()
    setBookingForm((current) => ({
      ...current,
      customerId: '',
      customerSearch: '',
      customerData: { ...createEmptyCustomerData(mobile || ''), countryCode: current.customerData.countryCode || '+91' },
    }))
    setCustomerResults([])
  }

  useEffect(() => {
    if (!isBookingModalOpen || isEditMode || !activeBookingSalonId) return
    const mobile = bookingForm.customerData.phone
    if (!mobile || !isValidPhoneNumber(mobile)) return

    const key = `${activeBookingSalonId}:${mobile}`
    if (identifiedCustomerKey === key || customerLookupRequestRef.current?.key === key) return

    const timer = window.setTimeout(() => {
      lookupCustomerByMobile(mobile).catch(() => undefined)
    }, 450)
    return () => window.clearTimeout(timer)
  }, [
    activeBookingSalonId,
    bookingForm.customerData.phone,
    identifiedCustomerKey,
    isBookingModalOpen,
    isEditMode,
    lookupCustomerByMobile,
  ])

  // Fetch Services & Combos
  const { data: servicesData, isLoading: isServicesLoading, isError: isServicesError, refetch: refetchServices } = useQuery({
    queryKey: ['booking-services', activeBookingSalonId, activeBookingLocationId],
    queryFn: async () => {
      const params = { limit: 100, status: 'ACTIVE' }
      const locationIds = activeBookingLocationId === activeBookingSalonId
        ? [activeBookingSalonId]
        : [activeBookingLocationId, activeBookingSalonId]
      const results = await Promise.allSettled(
        locationIds.map((locationId) => salonService.getSalonServices(locationId, params)),
      )
      const loaded = results.flatMap((result) => result.status === 'fulfilled' ? [result.value] : [])
      const failure = results.find((result): result is PromiseRejectedResult => result.status === 'rejected')
      if (!loaded.length) {
        throw failure?.reason ?? new Error('Unable to load salon services.')
      }

      const locationServices = results[0].status === 'fulfilled' ? results[0].value.data : []
      const salonServices = activeBookingLocationId !== activeBookingSalonId && results[1].status === 'fulfilled'
        ? results[1].value.data
        : []
      const locationServiceIds = new Set(locationServices.map((service) => service.id))
      const response = results[0].status === 'fulfilled' ? results[0].value : loaded[0]
      return {
        ...response,
        data: [
          ...locationServices,
          ...salonServices.filter((service) => !locationServiceIds.has(service.id)),
        ],
        partialError: Boolean(failure),
      }
    },
    enabled: !!activeBookingLocationId && isBookingModalOpen,
    retry: (attempt, error: any) => error?.response?.status !== 403 && attempt < 1,
  })

  const { data: combosData, isLoading: isCombosLoading, isError: isCombosError, refetch: refetchCombos } = useQuery({
    queryKey: ['booking-combos', activeBookingSalonId, activeBookingLocationId],
    queryFn: async () => {
      const params = { limit: 100, status: 'ACTIVE' }
      const locationIds = activeBookingLocationId === activeBookingSalonId
        ? [activeBookingSalonId]
        : [activeBookingLocationId, activeBookingSalonId]
      const results = await Promise.allSettled(
        locationIds.map((locationId) => salonService.getCombos(locationId, params)),
      )
      const loaded = results.flatMap((result) => result.status === 'fulfilled' ? [result.value] : [])
      const failure = results.find((result): result is PromiseRejectedResult => result.status === 'rejected')
      if (!loaded.length) {
        throw failure?.reason ?? new Error('Unable to load salon combos.')
      }

      const locationCombos = results[0].status === 'fulfilled' ? results[0].value.data : []
      const salonCombos = activeBookingLocationId !== activeBookingSalonId && results[1].status === 'fulfilled'
        ? results[1].value.data
        : []
      const locationComboIds = new Set(locationCombos.map((combo) => combo.id))
      const response = results[0].status === 'fulfilled' ? results[0].value : loaded[0]
      return {
        ...response,
        data: [
          ...locationCombos,
          ...salonCombos.filter((combo) => !locationComboIds.has(combo.id)),
        ],
        partialError: Boolean(failure),
      }
    },
    enabled: !!activeBookingLocationId && isBookingModalOpen,
    retry: (attempt, error: any) => error?.response?.status !== 403 && attempt < 1,
  })

  // Fetch Staff
  const { data: staffData } = useQuery({
    queryKey: ['staff-all', activeBookingLocationId],
    queryFn: () => staffService.getAllStaff(activeBookingLocationId),
    enabled: !!activeBookingLocationId && isBookingModalOpen
  })
  const selectableStaff = (staffData || []).filter(isStaffSelectable)
  const selectedStaff = staffData?.find((staff) => staff.id === bookingForm.staffId)
  const selectedStaffIsSelectable = Boolean(selectedStaff && isStaffSelectable(selectedStaff))

  const availabilityServiceIds = bookingForm.items.flatMap((item) => {
    const itemServiceIds = item.serviceId
      ? [item.serviceId]
      : combosData?.data.find((combo) => combo.id === item.comboId)
        ?.items.map(({ service }) => service.id).filter(Boolean) || []
    const quantity = Number(item.quantity || 1)
    const repetitions = Number.isInteger(quantity) && quantity > 0 ? quantity : 1
    return Array.from({ length: repetitions }, () => itemServiceIds).flat()
  })
  const hasAvailabilityPrerequisites = Boolean(
    activeBookingSalonId
    && bookingForm.staffId
    && selectedStaffIsSelectable
    && availabilityServiceIds.length
    && (!(isAdmin || isVendor) || !hasBranchAccess || bookingForm.branchId),
  )
  const bookingAvailabilityQuery = useQuery({
    queryKey: [
      'booking-form-availability',
      activeBookingSalonId,
      bookingForm.branchId,
      bookingDateKey,
      bookingForm.staffId,
      availabilityServiceIds,
      bookingForm.items.map((item) => `${item.serviceId || item.comboId}:${item.quantity || 1}`),
    ],
    queryFn: ({ signal }) => customerBookingApi.availability(activeBookingSalonId, {
      branchId: bookingForm.branchId || undefined,
      serviceIds: availabilityServiceIds.join(','),
      staffId: bookingForm.staffId,
      appointmentDate: bookingDateKey,
    }, signal),
    enabled: isBookingModalOpen
      && !isEditMode
      && hasAvailabilityPrerequisites,
    retry: (attempt, error) => isTransientRequestFailure(error) && attempt < 1,
  })
  const bookingTimeZone = bookingAvailabilityQuery.data?.timezone || bookingHoursQuery.data?.timeZone
  const availableBookingSlots = hasAvailabilityPrerequisites && bookingAvailabilityQuery.isSuccess && !bookingAvailabilityQuery.isFetching
    ? bookingAvailabilityQuery.data.slots.filter((slot) =>
      slot.available && isFutureAvailabilitySlot(slot, bookingDateKey, bookingTimeZone))
    : []
  const selectedAvailabilitySlot = availableBookingSlots.find((slot) =>
    slotTime(slot, bookingTimeZone) === selectedAvailabilityTime)
  const selectedBookingDayHours = bookingHoursQuery.data?.days.find(
    (day) => day.day.toUpperCase() === format(bookingForm.bookingDate, 'EEEE').toUpperCase(),
  )
  const responseAvailabilityMessage = bookingAvailabilityQuery.data?.message
  const closedMessage = /closed on the selected date/i.test(responseAvailabilityMessage || '')
  const noAvailabilityMessage = closedMessage
    ? bookingForm.branchId ? 'Selected branch is closed on this date.' : 'Salon is closed on the selected date.'
    : (responseAvailabilityMessage && !/retrieved successfully/i.test(responseAvailabilityMessage)
    ? responseAvailabilityMessage
    : undefined)
    || bookingAvailabilityQuery.data?.reason
    || (selectedBookingDayHours?.configured && !selectedBookingDayHours.isOpen
      ? bookingForm.branchId ? 'Selected branch is closed on this date.' : 'Salon is closed on the selected date.'
      : !selectedBookingDayHours?.configured
        ? isAdmin || isVendor
          ? 'Appointment hours are not configured. Update the selected salon or branch schedule.'
          : 'Appointment hours are not configured. Please contact the salon administrator.'
        : selectedStaff
          ? 'No available appointment times for this date and selected staff. Choose another staff member or date.'
          : 'No available appointment times for this date. Please select another date.')
  const catalogBookingDuration = bookingForm.items.reduce(
    (total, item) => total + Number(item.duration || 0) * Number(item.quantity || 1),
    0,
  )
  const bookingEstimatedDuration = bookingAvailabilityQuery.data?.durationMinutes || catalogBookingDuration
  const bookingTotalAmount = bookingForm.items.reduce(
    (total, item) => total + Number(item.price || 0) * Number(item.quantity || 1),
    0,
  )

  const filteredBookingServices = useMemo(
    () => (servicesData?.data ?? []).filter((service) =>
      service.isActive && service.name.toLowerCase().includes(searchService.toLowerCase())),
    [searchService, servicesData?.data],
  )
  const filteredBookingCombos = useMemo(
    () => (combosData?.data ?? []).filter((combo) =>
      combo.isActive && combo.name.toLowerCase().includes(searchCombo.toLowerCase())),
    [combosData?.data, searchCombo],
  )

  // Fetch Bookings
  const { data, isLoading, isFetching, isError, error, refetch } = useQuery<BookingListResponse>({
    queryKey: [
      'bookings',
      queryFilters.page ?? 1,
      queryFilters.limit ?? 10,
      queryFilters.salonId ?? '',
      queryFilters.branchId ?? '',
      queryFilters.vendorId ?? '',
      queryFilters.staffId ?? '',
      queryFilters.status ?? '',
      queryFilters.source ?? '',
      queryFilters.dateFrom ?? '',
      queryFilters.dateTo ?? '',
      queryFilters.search ?? '',
      queryFilters.sortBy ?? 'createdAt',
      queryFilters.sortOrder ?? 'desc',
    ],
    queryFn: ({ signal }) => bookingService.getBookings({
      ...queryFilters,
      signal,
    }),
    staleTime: 30_000,
  })
  const scheduleDateFrom = format(
    scheduleMode === 'day' ? scheduleDate : startOfWeek(scheduleDate, { weekStartsOn: 1 }),
    'yyyy-MM-dd',
  )
  const scheduleDateTo = format(
    scheduleMode === 'day' ? scheduleDate : endOfWeek(scheduleDate, { weekStartsOn: 1 }),
    'yyyy-MM-dd',
  )
  const scheduleSalonId = normalizeScopeId(filters.salonId) || (!isAdmin && !isVendor ? user?.salonId : undefined)
  const scheduleBranchId = hasBranchAccess ? normalizeScopeId(filters.branchId) : undefined
  const scheduleQuery = useQuery<BookingListResponse>({
    queryKey: [
      'booking-staff-schedule',
      scheduleDateFrom,
      scheduleDateTo,
      scheduleSalonId || '',
      scheduleBranchId || '',
      filters.vendorId || '',
      filters.staffId || '',
      filters.status || '',
      filters.source || '',
      debouncedSearch.trim(),
    ],
    queryFn: ({ signal }) => bookingService.getBookings({
      page: 1,
      limit: 100,
      salonId: scheduleSalonId,
      branchId: scheduleBranchId,
      vendorId: filters.vendorId,
      staffId: filters.staffId,
      status: filters.status,
      source: filters.source,
      search: debouncedSearch.trim() || undefined,
      dateFrom: scheduleDateFrom,
      dateTo: scheduleDateTo,
      signal,
    }),
    enabled: bookingView === 'calendar',
    staleTime: 30_000,
    refetchOnMount: 'always',
  })
  const scheduleStaffQuery = useQuery({
    queryKey: ['booking-staff-schedule-staff', scheduleSalonId || '', scheduleBranchId || ''],
    queryFn: ({ signal }) => staffService.getAllStaff(
      scheduleSalonId,
      { branchId: scheduleBranchId },
      signal,
    ),
    enabled: bookingView === 'calendar',
    staleTime: 60_000,
    refetchOnMount: 'always',
  })
  const scheduleRealtime = useSlotRealtime(
    scheduleSalonId ? { salonId: scheduleSalonId, branchId: scheduleBranchId, date: scheduleDateFrom } : null,
    [['booking-staff-schedule'], ['booking-staff-schedule-staff'], ['booking-form-availability']],
    bookingView === 'calendar',
  )
  const bookingTotal = data?.meta?.total ?? 0
  const bookingPages = data?.meta?.pages ?? 1

  // Customer Search Logic
  useEffect(() => {
    if (bookingForm.customerSearch.length > 2) {
      const delay = setTimeout(async () => {
        try {
          const results = await customerService.searchCustomers(bookingForm.customerSearch)
          setCustomerResults(results)
        } catch (err) {
          console.error(err)
        }
      }, 500)
      return () => clearTimeout(delay)
    } else {
      setCustomerResults([])
    }
  }, [bookingForm.customerSearch])

  const createBookingMutation = useMutation({
    mutationFn: (payload: any) => {
      return bookingService.createBooking(activeBookingSalonId, payload);
    },
    onSuccess: async (booking) => {
      setCreatedBooking(booking)
      setSelectedBooking(booking)
      setPage(1)
      toast.success('Appointment booked successfully.')
      setIsBookingModalOpen(false)
      resetBookingForm()
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['bookings'] }),
        queryClient.invalidateQueries({ queryKey: ['billing-customer-search'] }),
        queryClient.invalidateQueries({ queryKey: ['billing-recent-bookings'] }),
        // Refresh every mounted dashboard scope so its KPIs, charts, and
        // schedules immediately include the newly created appointment.
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['booking-staff-schedule'] }),
        queryClient.invalidateQueries({ queryKey: ['booking-form-availability'] }),
      ])
    },
  })

  const cancelBookingMutation = useMutation({
    mutationFn: (id: string) => bookingService.cancelBooking(id),
    onSuccess: async () => {
      toast.success('Booking cancelled')
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['bookings'] }),
        queryClient.invalidateQueries({ queryKey: ['billing-recent-bookings'] }),
        queryClient.invalidateQueries({ queryKey: ['billing-customer-search'] }),
        queryClient.invalidateQueries({ queryKey: ['booking-staff-schedule'] }),
        queryClient.invalidateQueries({ queryKey: ['booking-form-availability'] }),
      ])
      setIsDetailsModalOpen(false)
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Failed to cancel booking')
    }
  })

  const updateStatusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string, status: string }) => bookingService.updateBookingStatus(id, status),
    onSuccess: async (updatedBooking, variables) => {
      queryClient.setQueriesData({ queryKey: ['bookings'] }, (cached: any) => {
        if (!cached || !Array.isArray(cached.bookings)) return cached
        return {
          ...cached,
          bookings: cached.bookings.map((booking: BookingListItem) =>
            booking.id === updatedBooking.id ? { ...booking, ...updatedBooking } : booking),
        }
      })
      if (selectedBooking?.id === updatedBooking.id) {
        setSelectedBooking((current: Record<string, unknown> | null) =>
          current ? { ...current, ...updatedBooking } : current)
      }
      toast.success(variables.status === 'CHECKED_IN'
        ? 'Customer checked in successfully.'
        : variables.status === 'IN_PROGRESS'
          ? 'Service started successfully.'
          : 'Booking confirmed successfully.')
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['bookings'] }),
        queryClient.invalidateQueries({ queryKey: ['billing-recent-bookings'] }),
        queryClient.invalidateQueries({ queryKey: ['billing-customer-search'] }),
        queryClient.invalidateQueries({ queryKey: ['booking-staff-schedule'] }),
        queryClient.invalidateQueries({ queryKey: ['booking-form-availability'] }),
      ])
      setIsDetailsModalOpen(false)
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Failed to update status')
    }
  })

  const rescheduleMutation = useMutation({
    mutationFn: ({ id, date }: { id: string, date: Date }) => bookingService.updateBooking(id, { bookingDate: date }),
    onSuccess: async () => {
      toast.success('Appointment rescheduled')
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['bookings'] }),
        queryClient.invalidateQueries({ queryKey: ['billing-recent-bookings'] }),
        queryClient.invalidateQueries({ queryKey: ['booking-staff-schedule'] }),
        queryClient.invalidateQueries({ queryKey: ['booking-form-availability'] }),
      ])
      setIsRescheduleModalOpen(false)
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Failed to reschedule')
    }
  })

  const updateBookingMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string, payload: any }) => bookingService.updateBooking(id, payload),
    onSuccess: async (updatedBooking) => {
      queryClient.setQueriesData({ queryKey: ['bookings'] }, (cached: any) => {
        if (!cached || !Array.isArray(cached.bookings)) return cached
        return {
          ...cached,
          bookings: cached.bookings.map((booking: any) =>
            booking.id === updatedBooking.id ? { ...booking, ...updatedBooking } : booking),
        }
      })
      setSelectedBooking((current: any) =>
        current?.id === updatedBooking.id ? { ...current, ...updatedBooking } : current)
      toast.success('Booking updated successfully')
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['bookings'] }),
        queryClient.invalidateQueries({ queryKey: ['billing-recent-bookings'] }),
        queryClient.invalidateQueries({ queryKey: ['billing-customer-search'] }),
        queryClient.invalidateQueries({ queryKey: ['booking-staff-schedule'] }),
        queryClient.invalidateQueries({ queryKey: ['booking-form-availability'] }),
      ])
      setIsBookingModalOpen(false)
      setIsDetailsModalOpen(false)
      resetBookingForm()
    },
  })

  const loadBookingIntoForm = (booking: any) => {
    const appointmentDate = parseBookingInstant(booking.startTime || booking.bookingDate)
    if (!appointmentDate) {
      toast.error('This booking has no valid appointment date and cannot be edited.')
      return
    }
    setSelectedAvailabilityTime('')
    const rootSalon = booking.salon?.parent ?? booking.salon
    const vendor = rootSalon?.owner ?? booking.salon?.owner
    const branch = booking.branch ?? (booking.salon?.parentId ? booking.salon : null)
    const vendorName = [vendor?.firstName, vendor?.lastName].filter(Boolean).join(' ')
    setBookingForm({
      vendorId: vendor?.id ?? '',
      vendorName: vendorName || '',
      branchId: booking.branchId ?? branch?.id ?? '',
      branchName: branch?.name ?? '',
      customerId: booking.customerId,
      customerSearch: `${booking.customer?.firstName || ''} ${booking.customer?.lastName || ''}`.trim(),
      customerData: { ...createEmptyCustomerData(), ...booking.customer },
      staffId: booking.staffId,
      bookingDate: appointmentDate,
      items: (booking.services || []).map((s: any) => ({
        serviceId: s.serviceId,
        comboId: s.comboId,
        name: s.name,
        price: s.price,
        quantity: s.quantity ?? 1,
      })),
      notes: booking.notes || '',
      salonId: rootSalon?.id ?? booking.salonId ?? '',
      salonName: rootSalon?.name ?? booking.salon?.name ?? '',
    })
    resetCustomerLookup(booking.customerId ? 'existing' : 'idle')
    setLocationValidationAttempted(false)
    setSelectedBooking(booking)
    setIsEditMode(true)
    setIsBookingModalOpen(true)
  }

  const resetBookingForm = () => {
    setSelectedAvailabilityTime('')
    setBookingValidationAttempted(false)
    setLocationValidationAttempted(false)
    setBookingForm({
      vendorId: '',
      vendorName: '',
      branchId: '',
      branchName: '',
      customerId: '',
      customerSearch: '',
      customerData: createEmptyCustomerData(),
      staffId: '',
      bookingDate: new Date(),
      items: [],
      notes: '',
      salonId: '',
      salonName: '',
    })
    setCustomerResults([])
    resetCustomerLookup()
    setLocationValidationAttempted(false)
    setIsEditMode(false)
    setSelectedBooking(null)
  }

  const bookingSubmitLock = useRef(false)
  const handleConfirmAppointment = async () => {
    if (bookingSubmitLock.current || createBookingMutation.isPending || updateBookingMutation.isPending) return
    if (isSubmittingBooking || createBookingMutation.isPending || updateBookingMutation.isPending) return
    if (!isEditMode && !canCreateBooking) return
    setBookingValidationAttempted(true)
    if (
      (isAdmin && !bookingForm.vendorId) ||
      ((isAdmin || isVendor) && (!bookingForm.salonId || (hasBranchAccess && !bookingForm.branchId)))
    ) {
      setLocationValidationAttempted(true)
      return
    }
    if (!activeBookingSalonId) return toast.error('Please select a location.')
    if (!bookingForm.customerId && !isValidPhoneNumber(bookingForm.customerData.phone)) {
      setCustomerPhoneTouched(true)
      return toast.error('Enter a valid mobile number to continue.')
    }
    if (!bookingForm.staffId) return toast.error('Please select a staff member.')
    if (!isEditMode && !selectedStaffIsSelectable) return toast.error('Select an available staff member.')
    if (!(bookingForm.bookingDate instanceof Date) || Number.isNaN(bookingForm.bookingDate.getTime())) return toast.error('Please select appointment date and time.')
    if (!bookingForm.items.length) return toast.error('Please add at least one service or combo.')
    if (!isEditMode && !selectedAvailabilitySlot) {
      if (bookingAvailabilityQuery.isError) {
        return toast.error(bookingAvailabilityErrorMessage(bookingAvailabilityQuery.error, isAdmin || isVendor))
      }
      if (bookingAvailabilityQuery.isFetching) {
        return toast.error('Checking available appointment times. Please wait.')
      }
      if (bookingAvailabilityQuery.isSuccess && availableBookingSlots.length === 0) {
        return toast.error(noAvailabilityMessage)
      }
      return toast.error('Select an available appointment time.')
    }
    if (bookingForm.items.some((item: any) =>
      !Number.isInteger(Number(item.quantity || 1)) || Number(item.quantity || 1) < 1
    )) return toast.error('Enter a valid quantity for every service.')

    bookingSubmitLock.current = true
    setIsSubmittingBooking(true)
    try {
      if (!isEditMode) {
        const latestAvailability = await bookingAvailabilityQuery.refetch()
        if (latestAvailability.isError) throw latestAvailability.error
        const stillAvailable = latestAvailability.data?.slots.some((slot) =>
          slotTime(slot, bookingTimeZone) === selectedAvailabilityTime
          && slot.available
          && isFutureAvailabilitySlot(slot, bookingDateKey, bookingTimeZone))
        if (!stillAvailable) {
          setSelectedAvailabilityTime('')
          throw new Error('That appointment time is no longer available. Choose another available time.')
        }
        if (bookingTimeZone) {
          bookingDateToISOString(bookingForm.bookingDate, bookingTimeZone)
        }
      }

      let customerId = bookingForm.customerId
      if (!customerId) {
        const mobile = bookingForm.customerData.phone
        const lookupKey = `${activeBookingSalonId}:${mobile}`
        const lookup = identifiedCustomerKey === lookupKey && customerLookupStatus === 'new'
          ? null
          : await lookupCustomerByMobile(mobile)

        if (lookup?.exists) customerId = lookup.data?.id || ''
        if (!customerId) {
          setIsSavingCustomer(true)
          try {
            const customer = await customerService.createCustomer(activeBookingSalonId, {
              ...bookingForm.customerData,
              mobile,
            })
            void queryClient.invalidateQueries({ queryKey: ['billing-customer-search'] })
            customerId = customer.id
            setBookingForm((current) => current.customerData.phone === mobile
              ? {
                ...current,
                customerId,
                customerSearch: `${current.customerData.firstName} ${current.customerData.lastName}`.trim(),
              }
              : current)
            setCustomerLookupStatus('created')
            setIdentifiedCustomerKey(lookupKey)
          } finally {
            setIsSavingCustomer(false)
          }
        }
      } else if (isCustomerProfileEdited && canEditMatchedCustomer) {
        const updatedCustomer = await customerService.createCustomer(activeBookingSalonId, {
          ...bookingForm.customerData,
          mobile: bookingForm.customerData.phone,
        })
        if (updatedCustomer?.id !== customerId) {
          throw new Error('The selected customer profile could not be updated.')
        }
      }
      if (!customerId) {
        throw new Error('Customer could not be created.')
      }

      const payload = buildBookingPayload(
        bookingForm,
        customerId,
        Boolean(isAdmin),
        hasBranchAccess,
        isEditMode ? undefined : bookingTimeZone,
      )
      if (isEditMode && selectedBooking) {
        await updateBookingMutation.mutateAsync({ id: selectedBooking.id, payload })
      } else {
        await createBookingMutation.mutateAsync(payload)
      }
    } catch (err: any) {
      if (import.meta.env.DEV) {
        console.error('Booking submission failed.', {
          status: err?.response?.status,
          code: err?.response?.data?.code,
          message: err?.response?.data?.message || err?.message,
          requestId: err?.response?.data?.requestId,
        })
      }
      const errorCode = err?.response?.data?.code
      const availabilityConflict = !isEditMode
        && err?.response?.status === 409
        && (
          ['BOOKING_CONFLICT', 'BOOKING_SLOT_CONFLICT', 'BOOKING_AVAILABILITY_CHANGED', 'STAFF_UNAVAILABLE', 'NO_AVAILABLE_STAFF']
            .includes(errorCode)
          || /slot is currently being booked/i.test(String(err?.response?.data?.message || ''))
        )
      if (availabilityConflict) {
        setSelectedAvailabilityTime('')
        void bookingAvailabilityQuery.refetch()
        toast.error('That appointment time is no longer available. Times have been refreshed; choose another time.')
      } else if (errorCode === 'WORKING_HOURS_NOT_CONFIGURED') {
        toast.error(bookingAvailabilityErrorMessage(err, isAdmin || isVendor))
      } else {
        toast.error(bookingErrorMessage(err))
      }
    } finally {
      bookingSubmitLock.current = false
      setIsSubmittingBooking(false)
      setIsSavingCustomer(false)
    }
  }

  const renderBookingActions = useCallback((booking: BookingListItem) => (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {((canEditBooking && ['PENDING', 'CONFIRMED', 'CHECKED_IN', 'IN_PROGRESS'].includes(booking.status))
        || (canCancelBooking && !['DONE', 'CANCELLED', 'NO_SHOW'].includes(booking.status))) && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              aria-label={`Actions for booking ${booking.bookingNumber || booking.id}`}
              disabled={updateStatusMutation.isPending}
            >
              {updateStatusMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <MoreHorizontal className="h-4 w-4" />}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuLabel>Booking actions</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {canEditBooking && booking.status === 'PENDING' && (
              <DropdownMenuItem disabled={updateStatusMutation.isPending} onSelect={() => updateStatusMutation.mutate({ id: booking.id, status: 'CONFIRMED' })}>
                <CheckCircle2 className="mr-2 h-4 w-4" />Confirm Booking
              </DropdownMenuItem>
            )}
            {canEditBooking && booking.status === 'CONFIRMED' && (
              <DropdownMenuItem disabled={updateStatusMutation.isPending} onSelect={() => updateStatusMutation.mutate({ id: booking.id, status: 'CHECKED_IN' })}>
                <CalendarCheck2 className="mr-2 h-4 w-4" />Checked-In
              </DropdownMenuItem>
            )}
            {canEditBooking && booking.status === 'CHECKED_IN' && (
              <DropdownMenuItem disabled={updateStatusMutation.isPending} onSelect={() => updateStatusMutation.mutate({ id: booking.id, status: 'IN_PROGRESS' })}>
                <Play className="mr-2 h-4 w-4" />Start Service
              </DropdownMenuItem>
            )}
            {canEditBooking && ['CHECKED_IN', 'IN_PROGRESS'].includes(booking.status) && (
              <DropdownMenuItem disabled={updateStatusMutation.isPending} onSelect={() => {
                setSelectedBooking(booking)
                setIsCompletionDialogOpen(true)
              }}>
                <CheckCircle className="mr-2 h-4 w-4" />Complete Service
              </DropdownMenuItem>
            )}
            {canCancelBooking && !['DONE', 'CANCELLED', 'NO_SHOW'].includes(booking.status) && (
              <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => {
                setSelectedBooking(booking)
                setIsCancelDialogOpen(true)
              }}>
                <XCircle className="mr-2 h-4 w-4" />Cancel Booking
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <Button
        variant="ghost"
        size="icon"
        title={booking.status === 'DONE' || !canEditBooking ? 'View Booking' : 'Edit Booking'}
        aria-label={booking.status === 'DONE' || !canEditBooking ? 'View booking' : 'Edit booking'}
        className="h-8 w-8 hover:text-blue-500 hover:bg-blue-500/5"
        onClick={() => {
          if (booking.status === 'DONE' || !canEditBooking) {
            setSelectedBooking(booking)
            setIsDetailsModalOpen(true)
          } else {
            loadBookingIntoForm(booking)
          }
        }}
      >
        {booking.status === 'DONE' || !canEditBooking ? <Eye className="h-4 w-4" /> : <Clock className="h-4 w-4" />}
      </Button>
    </div>
  ), [canCancelBooking, canEditBooking, loadBookingIntoForm, updateStatusMutation])

  const columns = useMemo<ColumnDef<BookingListItem>[]>(() => [
    {
      accessorKey: 'id',
      header: 'Booking ID',
      cell: ({ row }) => <span className="font-mono text-xs">{row.original.bookingNumber || row.original.id}</span>,
    },
    {
      accessorKey: 'customer',
      header: 'Customer',
      cell: ({ row }) => (
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
            {(row.original.customer?.firstName || '?').slice(0, 1).toUpperCase()}
          </div>
          <span className="font-medium">{[row.original.customer?.firstName, row.original.customer?.lastName].filter(Boolean).join(' ') || 'Customer'}</span>
        </div>
      ),
    },
    {
      id: 'mobile',
      header: 'Mobile',
      cell: ({ row }) => (
        <span className="whitespace-nowrap text-sm text-muted-foreground">{row.original.customer?.phone || '—'}</span>
      ),
    },
    {
      accessorKey: 'bookingDate',
      header: 'Booking Date',
      cell: ({ row }) => (
        <span className="whitespace-nowrap font-semibold text-foreground">{formatBookingAppointmentDate(row.original)}</span>
      ),
    },
    {
      id: 'bookingTime',
      header: 'Booking Time',
      cell: ({ row }) => (
        <span className="whitespace-nowrap font-semibold text-primary">{formatBookingAppointmentTime(row.original)}</span>
      ),
    },
    {
      accessorKey: 'services',
      header: 'Services',
      cell: ({ row }) => (
        <div className="flex flex-wrap gap-1 max-w-[200px]">
          {(row.original.services || []).map((s, i) => (
            <Badge key={s.id || i} variant="secondary" className="text-[10px] py-0 px-1.5 bg-muted/50 text-muted-foreground border-none">
              {s.name}
            </Badge>
          ))}
        </div>
      )
    },
    {
      accessorKey: 'staff',
      header: 'Staff',
      cell: ({ row }) => {
        const user = row.original.staff?.user
        return <span>{[user?.firstName, user?.lastName].filter(Boolean).join(' ') || 'Unassigned'}</span>
      },
    },
    {
      id: 'branch',
      header: 'Branch',
      cell: ({ row }) => <span className="whitespace-nowrap">{row.original.branch?.name || row.original.salon?.name || '—'}</span>,
    },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => (
        <div className="space-y-1">
          <Badge className={cn("flex w-fit items-center gap-1 whitespace-nowrap", STATUS_COLORS[row.original.status as keyof typeof STATUS_COLORS] || STATUS_COLORS.PENDING)}>
            {STATUS_ICONS[row.original.status as keyof typeof STATUS_ICONS]}
            {bookingStatusLabel(row.original.status)}
          </Badge>
          {row.original.checkedInAt && ['CHECKED_IN', 'IN_PROGRESS'].includes(row.original.status) && (
            <span className="block text-xs text-muted-foreground">
              Checked in {new Date(row.original.checkedInAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
            </span>
          )}
        </div>
      ),
    },
    {
      id: 'actions',
      header: 'Action',
      cell: ({ row }) => renderBookingActions(row.original),
    }
  ], [renderBookingActions])

  const table = useReactTable<BookingListItem>({
    data: data?.bookings || [],
    columns,
    getCoreRowModel: getCoreRowModel(),
  })

  const addItem = (item: any, type: 'service' | 'combo') => {
    setSelectedAvailabilityTime('')
    setBookingForm(prev => {
      const itemId = item.id
      const existingIndex = prev.items.findIndex((entry: any) =>
        (type === 'service' ? entry.serviceId : entry.comboId) === itemId
      )
      if (existingIndex >= 0) {
        const items = [...prev.items]
        items[existingIndex] = { ...items[existingIndex], quantity: Number(items[existingIndex].quantity || 1) + 1 }
        return { ...prev, items }
      }
      const newItem = {
        serviceId: type === 'service' ? itemId : undefined,
        comboId: type === 'combo' ? itemId : undefined,
        name: item.name,
        price: type === 'service' ? item.basePrice : item.price,
        duration: Number(item.baseDuration ?? item.duration ?? item.durationMinutes ?? 0),
        quantity: 1,
      }
      return {
        ...prev,
        items: [...prev.items, newItem]
      }
    })
  }

  const removeItem = (index: number) => {
    setSelectedAvailabilityTime('')
    setBookingForm(prev => ({
      ...prev,
      items: prev.items.filter((_, i) => i !== index)
    }))
  }

  const openNewBooking = useCallback(() => {
    if (!canCreateBooking) return
    setBookingValidationAttempted(false)
    setSelectedAvailabilityTime('')
    setBookingForm({
      vendorId: filters.vendorId || '',
      vendorName: '',
      branchId: hasBranchAccess ? filters.branchId || '' : '',
      branchName: '',
      customerId: '',
      customerSearch: '',
      customerData: createEmptyCustomerData(),
      staffId: '',
      bookingDate: new Date(),
      items: [],
      notes: '',
      salonId: filters.salonId || user?.salonId || '',
      salonName: '',
    })
    resetCustomerLookup()
    setLocationValidationAttempted(false)
    setSelectedBooking(null)
    setIsEditMode(false)
    setIsBookingModalOpen(true)
  }, [canCreateBooking, filters.branchId, filters.salonId, filters.vendorId, hasBranchAccess, user?.salonId])

  useEffect(() => {
    if (searchParams.get('action') !== 'create' || isPermissionLoading) return
    if (canCreateBooking) openNewBooking()
    const next = new URLSearchParams(searchParams)
    next.delete('action')
    setSearchParams(next, { replace: true })
  }, [canCreateBooking, isPermissionLoading, openNewBooking, searchParams, setSearchParams])

  return (
    <div className="mx-auto max-w-7xl animate-in fade-in duration-500 space-y-6 p-4 pb-20 sm:p-6 lg:space-y-8 lg:p-8">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div>
          <h1 className="flex min-w-0 items-center gap-2 text-2xl font-bold text-foreground sm:gap-3 sm:text-3xl">
            <CalendarIcon className="h-7 w-7 shrink-0 text-primary sm:h-8 sm:w-8" />
            Bookings & Appointments
          </h1>
          <p className="text-muted-foreground mt-2">Manage your salon's daily schedule and appointments</p>
        </div>

        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center sm:gap-4">
          <Button
            variant="outline"
            onClick={() => navigate('/bookings/direct-link')}
            className="h-11 w-full px-4 sm:w-auto"
          >
            <Link2 className="h-4 w-4 mr-2" />
            Direct Booking Link
          </Button>
          <Button 
            disabled={!canCreateBooking}
            onClick={openNewBooking}
            className="h-11 w-full px-6 shadow-lg shadow-primary/20 sm:w-auto"
          >
            <Plus className="h-4 w-4 mr-2" />
            New Appointment
          </Button>
        </div>
      </div>

      {/* Stats Section */}
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
        {[
          { label: "Today's Bookings", value: data?.stats?.todayBookings ?? (data?.meta?.total || 0), icon: CalendarIcon, color: "text-blue-500", bg: "bg-blue-500/10" },
          { label: "Pending", value: data?.stats?.pending ?? (data?.bookings?.filter((b: any) => b.status === 'PENDING').length || 0), icon: Clock, color: "text-yellow-500", bg: "bg-yellow-500/10" },
          { label: "Completed", value: data?.stats?.completed ?? (data?.bookings?.filter((b: any) => b.status === 'DONE').length || 0), icon: CheckCircle2, color: "text-green-500", bg: "bg-green-500/10" },
        ].map((stat, i) => (
          <div key={i} className="bg-card border border-border p-4 sm:p-6 rounded-xl shadow-sm hover:shadow-md transition-shadow">
            <div className="flex items-center justify-between mb-4">
              <div className={cn("p-2 rounded-lg", stat.bg)}>
                <stat.icon className={cn("h-5 w-5", stat.color)} />
              </div>
            </div>
            <p className="text-sm text-muted-foreground font-medium">{stat.label}</p>
            <h3 className="text-2xl font-bold mt-1">{stat.value}</h3>
          </div>
        ))}
      </div>

      {/* Main Table Section */}
      <div className="bg-card border border-border rounded-2xl shadow-sm overflow-hidden backdrop-blur-sm bg-card/50">
        <div className="p-4 border-b border-border bg-muted/20">
          <div className="mb-4 flex items-center justify-between gap-3">
            <p className="text-sm font-medium text-muted-foreground">Appointments</p>
            <div className="flex items-center rounded-lg border border-border bg-background p-1">
              <Button
                type="button"
                size="sm"
                variant={bookingView === 'list' ? 'secondary' : 'ghost'}
                aria-pressed={bookingView === 'list'}
                onClick={() => setBookingView('list')}
              >
                List
              </Button>
              <Button
                type="button"
                size="sm"
                variant={bookingView === 'calendar' ? 'secondary' : 'ghost'}
                aria-pressed={bookingView === 'calendar'}
                onClick={() => setBookingView('calendar')}
              >
                Staff calendar
              </Button>
            </div>
          </div>
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div className="w-full space-y-1.5 sm:w-56">
              <label className="text-xs font-medium text-muted-foreground" htmlFor="booking-date-preset">Booking dates</label>
              <Select value={customDateRangeSelected && !filters.dateFrom && !filters.dateTo ? 'custom' : getBookingDatePreset(filters.dateFrom, filters.dateTo)} onValueChange={applyDatePreset}>
                <SelectTrigger id="booking-date-preset" className="h-9 bg-background">
                  <SelectValue placeholder="All dates" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All dates</SelectItem>
                  <SelectItem value="today">Today</SelectItem>
                  <SelectItem value="yesterday">Yesterday</SelectItem>
                  <SelectItem value="last7Days">Last 7 days</SelectItem>
                  <SelectItem value="last30Days">Last 30 days</SelectItem>
                  <SelectItem value="thisMonth">This month</SelectItem>
                  <SelectItem value="custom">Custom date range</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">Use the date fields below for a custom range.</p>
            </div>
            <div className="w-full space-y-1.5 sm:w-48">
              <label className="text-xs font-medium text-muted-foreground" htmlFor="booking-sort-order">Sort bookings</label>
              <Select value={sortOrder} onValueChange={changeSortOrder}>
                <SelectTrigger id="booking-sort-order" className="h-9 bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="desc">Latest first</SelectItem>
                  <SelectItem value="asc">Oldest first</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <AdminFilterPanel
            module="bookings"
            filters={filters}
            onChange={updateFilters}
            onClear={clearFilters}
            deferApply
            onApplyFilters={(next, nextSearch) => applyBookingFilters(next as BookingAdminFilters, nextSearch)}
            search={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search customer by name, phone, email..."
            showCountry={false}
            showCity={false}
            salonOptions={salonOptions}
            isSalonsLoading={isSalonsLoading}
            branchOptions={branchOptions}
            isBranchesLoading={isBranchesLoading}
            showVendor={Boolean(isAdmin)}
            vendorOptions={vendorOptions}
            isVendorsLoading={isVendorsLoading}
            showStaff
            statusOptions={[
              { value: 'PENDING', label: 'Pending' },
              { value: 'CONFIRMED', label: 'Confirmed' },
              { value: 'CHECKED_IN', label: 'Checked-in' },
              { value: 'IN_PROGRESS', label: 'In service' },
              { value: 'DONE', label: 'Completed' },
              { value: 'CANCELLED', label: 'Cancelled' },
              { value: 'NO_SHOW', label: 'No-show' },
            ]}
            sourceOptions={[
              { value: 'APP', label: 'Mobile App' },
              { value: 'WEB', label: 'Web' },
            ]}
            showDateRange={true}
            totalCount={data?.meta?.total}
            resourceName="appointments"
            exporting={isExporting}
            onExport={exportBookings}
          />
        </div>

        {bookingView === 'calendar' && (
          <StaffScheduleCalendar
            date={scheduleDate}
            mode={scheduleMode}
            staff={(scheduleStaffQuery.data || []).filter((person) => !filters.staffId || person.id === filters.staffId)}
            bookings={scheduleQuery.data?.bookings || []}
            isLoading={scheduleQuery.isLoading || scheduleStaffQuery.isLoading}
            isError={scheduleQuery.isError || scheduleStaffQuery.isError}
            errorMessage={scheduleQuery.error instanceof Error
              ? scheduleQuery.error.message
              : scheduleStaffQuery.error instanceof Error ? scheduleStaffQuery.error.message : undefined}
            onDateChange={setScheduleDate}
            onModeChange={setScheduleMode}
            realtimeStatus={scheduleRealtime.status}
            realtimeMessage={scheduleRealtime.errorMessage}
            onRetry={() => {
              void scheduleQuery.refetch()
              void scheduleStaffQuery.refetch()
            }}
            onBookingSelect={(booking) => {
              setSelectedBooking(booking)
              setIsDetailsModalOpen(true)
            }}
          />
        )}

        <div className={cn("relative", bookingView === 'calendar' && "hidden")}>
          {isLoading ? (
            <div role="status" aria-label="Loading bookings" className="space-y-3 p-4">
              <div className="hidden space-y-3 lg:block">
                {Array.from({ length: 6 }).map((_, index) => (
                  <div key={index} className="grid grid-cols-10 gap-4 rounded-lg border border-border/50 p-4">
                    {Array.from({ length: 10 }).map((__, cellIndex) => (
                      <div key={cellIndex} className="h-5 animate-pulse rounded bg-muted" />
                    ))}
                  </div>
                ))}
              </div>
              <div className="space-y-3 lg:hidden">
                {Array.from({ length: 4 }).map((_, index) => (
                  <div key={index} className="space-y-3 rounded-xl border border-border/50 p-4">
                    <div className="h-5 w-2/3 animate-pulse rounded bg-muted" />
                    <div className="h-4 w-1/2 animate-pulse rounded bg-muted" />
                    <div className="h-12 animate-pulse rounded bg-muted" />
                  </div>
                ))}
              </div>
            </div>
          ) : isError ? (
            <div className="flex min-h-64 flex-col items-center justify-center gap-3 p-6 text-center">
              <AlertTriangle className="h-8 w-8 text-destructive" />
              <p className="font-semibold">Unable to load bookings</p>
              <p className="max-w-md text-sm text-muted-foreground">
                {backendMessage((error as { response?: { data?: unknown } })?.response?.data) || (error instanceof Error ? error.message : 'Please check your connection and try again.')}
              </p>
              <Button variant="outline" size="sm" onClick={() => void refetch()}>
                <RotateCcw className="mr-2 h-4 w-4" />
                Retry
              </Button>
            </div>
          ) : (data?.bookings?.length || 0) === 0 ? (
            <div className="flex min-h-72 flex-col items-center justify-center gap-4 p-6 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-muted/50">
                <CalendarIcon className="h-8 w-8 text-muted-foreground/50" />
              </div>
              <div className="space-y-1">
                <p className="text-lg font-semibold text-foreground/80">
                  {filters.source ? `No ${bookingSourceLabel(filters.source)} bookings found` : 'No appointments found'}
                </p>
                <p className="text-sm text-muted-foreground">There are no bookings matching the selected filters.</p>
              </div>
              <Button variant="outline" size="sm" onClick={clearFilters}>Clear all filters</Button>
            </div>
          ) : (
            <>
              <div className="hidden overflow-x-auto lg:block">
                <Table className="min-w-[1180px]">
                  <TableHeader>
                    {table.getHeaderGroups().map((headerGroup) => (
                      <TableRow key={headerGroup.id} className="bg-muted/30 border-b border-border/50 hover:bg-transparent">
                        {headerGroup.headers.map((header) => (
                          <TableHead key={header.id} className="h-12 font-semibold text-foreground/70 uppercase text-[11px] tracking-wider">
                            {flexRender(header.column.columnDef.header, header.getContext())}
                          </TableHead>
                        ))}
                      </TableRow>
                    ))}
                  </TableHeader>
                  <TableBody>
                    {table.getRowModel().rows.map((row) => (
                      <TableRow key={row.id} className="hover:bg-primary/[0.02] transition-colors border-b border-border/30 group">
                        {row.getVisibleCells().map((cell) => (
                          <TableCell key={cell.id} className="py-4">
                            {flexRender(cell.column.columnDef.cell, cell.getContext())}
                          </TableCell>
                        ))}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <div className="grid gap-3 p-3 lg:hidden">
                {(data?.bookings || []).map((booking) => (
                  <article key={booking.id} className="rounded-xl border border-border bg-background p-4 shadow-sm">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate font-semibold">
                          {[booking.customer?.firstName, booking.customer?.lastName].filter(Boolean).join(' ') || 'Customer'}
                        </p>
                        <p className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground">
                          <Phone className="h-3.5 w-3.5" />
                          {booking.customer?.phone || 'Mobile not available'}
                        </p>
                      </div>
                      <Badge className={cn("shrink-0 whitespace-nowrap", STATUS_COLORS[booking.status as keyof typeof STATUS_COLORS] || STATUS_COLORS.PENDING)}>
                        {bookingStatusLabel(booking.status)}
                      </Badge>
                    </div>
                    <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1">
                      <span className="font-semibold text-foreground">{formatBookingAppointmentDate(booking)}</span>
                      <span className="font-semibold text-primary">{formatBookingAppointmentTime(booking)}</span>
                    </div>
                    <div className="mt-3">
                      <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">Services</p>
                      <div className="flex flex-wrap gap-1.5">
                        {(booking.services || []).map((service, index) => (
                          <Badge key={service.id || index} variant="secondary">{service.name}</Badge>
                        ))}
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
                      <span>Booking ID: {booking.bookingNumber || booking.id}</span>
                      <span>{booking.branch?.name || booking.salon?.name || 'Branch not assigned'}</span>
                    </div>
                    <div className="mt-3 flex justify-end border-t border-border pt-2">
                      {renderBookingActions(booking)}
                    </div>
                  </article>
                ))}
              </div>
            </>
          )}
        </div>

        {bookingView === 'list' && bookingPages > 1 && (
          <div className="p-5 border-t border-border bg-muted/10 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-muted-foreground font-medium">
              Showing <span className="text-foreground">{(page - 1) * 10 + 1}</span> to <span className="text-foreground">{Math.min(page * 10, bookingTotal)}</span> of <span className="text-foreground">{bookingTotal}</span> bookings
            </p>
            <PaginationControls
              page={page}
              pages={bookingPages}
              setPage={setPage}
              isFetching={isFetching}
              trailingWindow
            />
          </div>
        )}
      </div>

      {/* New Booking Modal */}
      <Dialog open={isBookingModalOpen} onOpenChange={(open) => { setIsBookingModalOpen(open); if (!open) resetBookingForm(); }}>
        <DialogContent className="sm:max-w-[850px] max-h-[90vh] overflow-hidden flex flex-col p-0 border-none shadow-2xl">
          <DialogHeader className="p-6 bg-primary/5 border-b border-primary/10">
            <DialogTitle className="text-2xl font-bold flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-primary/10 flex items-center justify-center text-primary">
                <CalendarIcon className="h-6 w-6" />
              </div>
              {isEditMode ? 'Update Appointment' : 'New Appointment Booking'}
            </DialogTitle>
          </DialogHeader>

          <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6 space-y-8">
            {/* Salon / Location Selection */}
            {(isAdmin || isVendor) ? (
              <section className="space-y-3 border-b border-border pb-5">
                <div className="flex items-center gap-2">
                  <Building2 className="h-4 w-4 text-primary" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Booking Location</h3>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {isAdmin && (
                    <div className="space-y-1">
                      <SearchableSelect
                        label="Vendor"
                        value={bookingForm.vendorId || null}
                        valueLabel={bookingForm.vendorName}
                        queryKey={['booking-form-lookups', 'vendors']}
                        loadOptions={loadBookingOptions('vendors')}
                        preload={isBookingModalOpen}
                        disabled={isSubmittingBooking || createBookingMutation.isPending || updateBookingMutation.isPending}
                        allowEmptySelection={false}
                        emptyLabel="No vendors found."
                        placeholder="Search vendors..."
                        allLabel="Select Vendor"
                        onChange={(vendorId, option) => {
                          resetCustomerLookup()
                          setSelectedAvailabilityTime('')
                          setBookingForm(current => ({
                            ...current,
                            vendorId,
                            vendorName: option?.name || '',
                            salonId: '',
                            salonName: '',
                            branchId: '',
                            branchName: '',
                            customerId: '',
                            customerSearch: '',
                            customerData: createEmptyCustomerData(current.customerData.phone),
                            staffId: '',
                            items: [],
                          }))
                        }}
                      />
                      {locationValidationAttempted && !bookingForm.vendorId && (
                        <p role="alert" className="text-xs text-destructive">Please select a vendor.</p>
                      )}
                    </div>
                  )}
                  <div className="space-y-1">
                    <SearchableSelect
                      label="Salon"
                      value={bookingForm.salonId || null}
                      valueLabel={bookingForm.salonName}
                      queryKey={['booking-form-lookups', 'salons', isAdmin ? bookingForm.vendorId : 'authenticated-vendor']}
                      loadOptions={loadBookingOptions('salons', isAdmin ? { vendorId: bookingForm.vendorId || undefined } : {})}
                      preload={isBookingModalOpen && (isVendor || Boolean(bookingForm.vendorId))}
                      disabled={(isAdmin && !bookingForm.vendorId) || isSubmittingBooking || createBookingMutation.isPending || updateBookingMutation.isPending}
                      allowEmptySelection={false}
                      emptyLabel="No salons available."
                      placeholder="Search salons..."
                      allLabel="Select Salon"
                      onChange={(salonId, option) => {
                        resetCustomerLookup()
                        setSelectedAvailabilityTime('')
                        setBookingForm(current => ({
                          ...current,
                          salonId,
                          salonName: option?.name || '',
                          branchId: '',
                          branchName: '',
                          customerId: '',
                          customerSearch: '',
                          customerData: createEmptyCustomerData(current.customerData.phone),
                          staffId: '',
                          items: [],
                        }))
                      }}
                    />
                    {locationValidationAttempted && !bookingForm.salonId && (
                      <p role="alert" className="text-xs text-destructive">Please select a salon.</p>
                    )}
                  </div>
                  <div className="space-y-1">
                      {hasBranchAccess && <SearchableSelect
                      label="Branch"
                      value={bookingForm.branchId || null}
                      valueLabel={bookingForm.branchName}
                      queryKey={['booking-form-lookups', 'branches', bookingForm.salonId, isAdmin ? bookingForm.vendorId : 'authenticated-vendor']}
                      loadOptions={loadBookingOptions('branches', {
                        salonId: bookingForm.salonId || undefined,
                        ...(isAdmin ? { vendorId: bookingForm.vendorId || undefined } : {}),
                      })}
                      preload={isBookingModalOpen && Boolean(bookingForm.salonId)}
                      disabled={!bookingForm.salonId || isSubmittingBooking || createBookingMutation.isPending || updateBookingMutation.isPending}
                      allowEmptySelection={false}
                      emptyLabel="No branches available."
                      placeholder="Search branches..."
                      allLabel="Select Branch"
                      onChange={(branchId, option) => {
                        setSelectedAvailabilityTime('')
                        setBookingForm(current => ({
                          ...current,
                          branchId,
                          branchName: option?.name || '',
                          staffId: '',
                          items: [],
                        }))
                      }}
                    />}
                    {hasBranchAccess && locationValidationAttempted && !bookingForm.branchId && (
                      <p role="alert" className="text-xs text-destructive">Please select a branch.</p>
                    )}
                  </div>
                </div>
              </section>
            ) : (
              <div className="p-3 border rounded-md bg-muted text-muted-foreground flex items-center gap-2 text-sm">
                <Building2 className="h-4 w-4 text-primary" />
                <span>{hasBranchAccess ? 'Assigned to your branch' : 'Assigned to your salon'}</span>
              </div>
            )}

            {/* Step 1: Customer Selection */}
            <section className="space-y-4">
              <div className="flex items-center gap-2">
                <div className="h-6 w-6 rounded-full bg-primary/10 text-primary text-xs flex items-center justify-center font-bold">1</div>
                <h3 className="font-semibold text-lg">Customer Information</h3>
              </div>

              <div className="space-y-4">
                <div className="space-y-2">
                  <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider block">Mobile Number *</label>
                  <div className="relative">
                    <PhoneInput
                      defaultCountry="IN"
                      countries={['IN']}
                      placeholder="Enter mobile number"
                      className="flex h-11 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm transition-colors focus-within:ring-1 focus-within:ring-ring"
                      value={bookingForm.customerData.phone}
                      onChange={handleCustomerMobileChange}
                      onBlur={() => setCustomerPhoneTouched(true)}
                      disabled={isSubmittingBooking || createBookingMutation.isPending || updateBookingMutation.isPending}
                    />
                    {customerLookupStatus === 'searching' && (
                      <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-2 text-xs text-muted-foreground">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span className="hidden sm:inline">Checking customer</span>
                      </div>
                    )}
                  </div>
                  {customerPhoneTouched && !bookingForm.customerId && !isValidPhoneNumber(bookingForm.customerData.phone) && (
                    <p role="alert" className="text-xs text-destructive">
                      {bookingForm.customerData.phone ? 'Enter a valid mobile number.' : 'Mobile number is required.'}
                    </p>
                  )}

                  {customerLookupStatus === 'existing' && (
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-emerald-700">
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Existing Customer
                      </span>
                      <span>Customer details fetched successfully.</span>
                    </div>
                  )}
                  {customerLookupStatus === 'created' && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Customer saved
                    </span>
                  )}
                  {customerLookupStatus === 'new' && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-blue-500/10 px-2.5 py-1 text-xs font-semibold text-blue-700">
                      <User className="h-3.5 w-3.5" /> New Customer
                    </span>
                  )}
                  {customerLookupStatus === 'error' && (
                    <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
                      <span>{customerLookupError}</span>
                      <Button
                        type="button"
                        variant="link"
                        className="h-auto p-0 text-destructive"
                        onClick={() => lookupCustomerByMobile(bookingForm.customerData.phone).catch(() => undefined)}
                      >
                        Retry
                      </Button>
                    </div>
                  )}
                </div>

                <div className="relative">
                  <label className="text-xs font-semibold text-muted-foreground mb-1.5 block">Or search existing customer by name or email</label>
                  <Search className="absolute left-3 top-9 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Search name or email..."
                    className="pl-9 h-10 bg-muted/20 border-transparent focus:bg-background focus:border-primary/30 transition-all"
                    value={bookingForm.customerSearch}
                    onChange={e => setBookingForm(current => ({ ...current, customerSearch: e.target.value }))}
                  />
                  {customerResults.length > 0 && (
                    <div className="absolute z-10 w-full mt-2 bg-popover border border-border rounded-xl shadow-xl animate-in slide-in-from-top-2 duration-200">
                      {customerResults.map((customer) => (
                        <button
                          type="button"
                          key={customer.id}
                          className="w-full p-3 text-left hover:bg-primary/5 flex items-center justify-between group first:rounded-t-xl last:rounded-b-xl border-b border-border/50 last:border-0"
                          onClick={() => {
                            const phone = customer.mobile || customer.phone || ''
                            setBookingForm(current => ({
                              ...current,
                              customerId: customer.id,
                              customerSearch: `${customer.firstName || ''} ${customer.lastName || ''}`.trim(),
                              customerData: {
                                ...createEmptyCustomerData(phone),
                                firstName: customer.firstName || '',
                                lastName: customer.lastName || '',
                                email: customer.email || '',
                                phone,
                                countryCode: customer.countryCode || '+91',
                                gender: customer.gender || '',
                                address: customer.address || '',
                              },
                            }))
                            resetCustomerLookup('existing', `${activeBookingSalonId}:${phone}`)
                            setCustomerResults([])
                          }}
                        >
                          <div className="flex items-center gap-3">
                            <div className="h-9 w-9 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold group-hover:bg-primary group-hover:text-white transition-colors">
                              {(customer.firstName || '?')[0]}
                            </div>
                            <div>
                              <p className="font-bold text-sm">{customer.firstName} {customer.lastName}</p>
                              <p className="text-xs text-muted-foreground">{customer.mobile || customer.phone}</p>
                            </div>
                          </div>
                          <Plus className="h-4 w-4 text-muted-foreground group-hover:text-primary" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {(customerLookupStatus === 'existing' || customerLookupStatus === 'new' || Boolean(bookingForm.customerId)) && (
                  <div className="animate-in fade-in slide-in-from-top-2 duration-300 bg-muted/30 p-4 rounded-xl border border-border/50 space-y-4">
                    <div className="flex items-center justify-between gap-3">
                      <h4 className="font-semibold text-sm">
                        {customerLookupStatus === 'new' && !bookingForm.customerId ? 'New Customer' : 'Customer Details'}
                      </h4>
                      {bookingForm.customerId && (
                        <span className="text-xs text-muted-foreground">Saved customer</span>
                      )}
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <label className="text-[10px] font-bold text-muted-foreground uppercase">First Name</label>
                        <Input
                          className="h-9 bg-background"
                          placeholder="Enter first name"
                          value={bookingForm.customerData.firstName}
                          onChange={e => {
                            if (canEditMatchedCustomer) setIsCustomerProfileEdited(true)
                            setBookingForm(current => ({ ...current, customerData: { ...current.customerData, firstName: e.target.value } }))
                          }}
                          disabled={!!bookingForm.customerId && !(canEditMatchedCustomer && editableCustomerFields.firstName)}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-[10px] font-bold text-muted-foreground uppercase">Last Name</label>
                        <Input
                          className="h-9 bg-background"
                          placeholder="Enter last name"
                          value={bookingForm.customerData.lastName}
                          onChange={e => {
                            if (canEditMatchedCustomer) setIsCustomerProfileEdited(true)
                            setBookingForm(current => ({ ...current, customerData: { ...current.customerData, lastName: e.target.value } }))
                          }}
                          disabled={!!bookingForm.customerId && !(canEditMatchedCustomer && editableCustomerFields.lastName)}
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <label className="text-[10px] font-bold text-muted-foreground uppercase">Email</label>
                        <Input
                          className="h-9 bg-background"
                          placeholder="Enter email (optional)"
                          value={bookingForm.customerData.email}
                          onChange={e => {
                            if (canEditMatchedCustomer) setIsCustomerProfileEdited(true)
                            setBookingForm(current => ({ ...current, customerData: { ...current.customerData, email: e.target.value } }))
                          }}
                          disabled={!!bookingForm.customerId && !(canEditMatchedCustomer && editableCustomerFields.email)}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-[10px] font-bold text-muted-foreground uppercase">Gender</label>
                        <Select
                          value={bookingForm.customerData.gender || undefined}
                          onValueChange={gender => {
                            if (canEditMatchedCustomer) setIsCustomerProfileEdited(true)
                            setBookingForm(current => ({ ...current, customerData: { ...current.customerData, gender } }))
                          }}
                          disabled={!!bookingForm.customerId && !(canEditMatchedCustomer && editableCustomerFields.gender)}
                        >
                          <SelectTrigger className="h-9 bg-background">
                            <SelectValue placeholder="Select gender (optional)" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="MALE">Male</SelectItem>
                            <SelectItem value="FEMALE">Female</SelectItem>
                            <SelectItem value="OTHER">Other</SelectItem>
                            <SelectItem value="PREFER_NOT_TO_SAY">Prefer not to say</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-bold text-muted-foreground uppercase">Address</label>
                      <Input
                        className="h-9 bg-background"
                        placeholder="Enter address (optional)"
                        value={bookingForm.customerData.address}
                        onChange={e => {
                          if (canEditMatchedCustomer) setIsCustomerProfileEdited(true)
                          setBookingForm(current => ({ ...current, customerData: { ...current.customerData, address: e.target.value } }))
                        }}
                        disabled={!!bookingForm.customerId && !(canEditMatchedCustomer && editableCustomerFields.address)}
                      />
                    </div>
                    {bookingForm.customerId && (
                      <Button type="button" variant="link" className="h-4 p-0 text-xs text-primary" onClick={() => handleCustomerMobileChange('')}>
                        Clear & use a different customer
                      </Button>
                    )}
                  </div>
                )}
              </div>
            </section>

            {/* Step 2: Schedule & Staff */}
            <section className="space-y-4">
              <div className="flex items-center gap-2">
                <div className="h-6 w-6 rounded-full bg-primary/10 text-primary text-xs flex items-center justify-center font-bold">2</div>
                <h3 className="font-semibold text-lg">Schedule & Staff</h3>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1.5 block">Appointment Date & Time</label>
                  <div className="grid min-w-0 grid-cols-1 gap-3">
                    <Popover>
                      <PopoverTrigger asChild>
                        <Button variant="outline" className="h-11 min-w-0 w-full justify-start text-left font-normal bg-muted/20 border-transparent">
                          <CalendarIcon className="mr-2 h-4 w-4" />
                          {bookingForm.bookingDate ? format(bookingForm.bookingDate, "PPP") : <span>Pick a date</span>}
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-0">
                        <CalendarUI
                          mode="single"
                          selected={bookingForm.bookingDate}
                          disabled={!isEditMode ? { before: startOfDay(new Date()) } : undefined}
                          onSelect={(date) => {
                            if (date) {
                              const newDate = new Date(date);
                              if (isEditMode) {
                                newDate.setHours(bookingForm.bookingDate.getHours(), bookingForm.bookingDate.getMinutes(), 0, 0)
                              } else {
                                newDate.setHours(0, 0, 0, 0)
                                setSelectedAvailabilityTime('')
                              }
                              setBookingForm((current) => ({ ...current, bookingDate: newDate }));
                            }
                          }}
                        />
                      </PopoverContent>
                    </Popover>
                    {isEditMode ? (
                      <Input
                        type="time"
                        className="h-11 w-full bg-muted/20 border-transparent sm:w-32"
                        value={format(bookingForm.bookingDate, "HH:mm")}
                        onChange={(event) => {
                          const [hours, minutes] = event.target.value.split(':').map(Number)
                          const newDate = new Date(bookingForm.bookingDate)
                          newDate.setHours(hours, minutes, 0, 0)
                          setBookingForm((current) => ({ ...current, bookingDate: newDate }))
                        }}
                      />
                    ) : (
                      <div className="min-w-0 space-y-3">
                        <div className="flex flex-col items-start gap-1 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                          <p className="text-sm font-semibold">Select appointment time</p>
                          {selectedBookingDayHours?.configured && selectedBookingDayHours.isOpen && (
                            <p className="text-xs text-muted-foreground">
                              Hours: {selectedBookingDayHours.open} - {selectedBookingDayHours.close}
                            </p>
                          )}
                        </div>
                        {bookingAvailabilityQuery.isFetching && (
                          <div role="status" aria-live="polite" className="space-y-2">
                            <p className="flex items-center gap-2 text-xs text-muted-foreground">
                              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Checking available appointment times...
                            </p>
                            <div className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(5.5rem,1fr))] gap-2" aria-hidden="true">
                              {Array.from({ length: 5 }, (_, index) => (
                                <div key={index} className="h-11 animate-pulse rounded-md bg-muted" />
                              ))}
                            </div>
                          </div>
                        )}
                        {bookingAvailabilityQuery.isSuccess && !bookingAvailabilityQuery.isFetching && availableBookingSlots.length > 0 && (
                          <div className="space-y-2">
                            <p role="status" className="text-xs font-medium text-muted-foreground">Available appointment times.</p>
                            <div className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(5.5rem,1fr))] gap-2">
                              {availableBookingSlots.map((slot) => {
                                const time = slotTime(slot, bookingTimeZone)
                                const selected = selectedAvailabilityTime === time
                                return (
                                  <Button
                                    key={slot.start}
                                    type="button"
                                    size="sm"
                                    variant={selected ? 'default' : 'outline'}
                                    aria-pressed={selected}
                                    className="h-11 w-full px-2 text-xs sm:text-sm"
                                    onClick={() => {
                                      const [hours, minutes] = time.split(':').map(Number)
                                      const newDate = new Date(bookingForm.bookingDate)
                                      newDate.setHours(hours, minutes, 0, 0)
                                      setSelectedAvailabilityTime(time)
                                      setBookingForm((current) => ({ ...current, bookingDate: newDate }))
                                    }}
                                  >
                                    {format(new Date(`${bookingDateKey}T${time}:00`), 'hh:mm a')}
                                  </Button>
                                )
                              })}
                            </div>
                          </div>
                        )}
                        {(isAdmin || isVendor) && hasBranchAccess && !bookingForm.branchId && (
                          <p className="text-xs text-muted-foreground">Select a branch to check available appointment times.</p>
                        )}
                        {!bookingForm.items.length && <p className="text-xs text-muted-foreground">Add services to check available appointment times.</p>}
                        {bookingForm.items.length > 0 && !bookingForm.staffId && <p className="text-xs text-muted-foreground">Select staff to check available appointment times.</p>}
                      </div>
                    )}
                  </div>
                  {selectedAvailabilitySlot && (
                    <p role="status" className="mt-2 text-xs font-medium text-primary">
                      Selected appointment time: {format(new Date(`${bookingDateKey}T${slotTime(selectedAvailabilitySlot, bookingTimeZone)}:00`), 'hh:mm a')}
                    </p>
                  )}
                  {!isEditMode && bookingForm.items.length > 0 && bookingForm.staffId && availabilityServiceIds.length === 0 && (
                    <p role="status" className="text-xs text-destructive">Unable to identify the services in this selection. Remove and add the service or combo again.</p>
                  )}
                  {!isEditMode && hasAvailabilityPrerequisites && bookingAvailabilityQuery.isError && !bookingAvailabilityQuery.isFetching && (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p role="alert" className="text-xs text-destructive">{bookingAvailabilityErrorMessage(bookingAvailabilityQuery.error, isAdmin || isVendor)}</p>
                      {isTransientRequestFailure(bookingAvailabilityQuery.error) && (
                        <Button type="button" variant="outline" size="sm" disabled={bookingAvailabilityQuery.isFetching} onClick={() => { void bookingAvailabilityQuery.refetch() }}>
                          Retry
                        </Button>
                      )}
                    </div>
                  )}
                  {!isEditMode && hasAvailabilityPrerequisites && bookingAvailabilityQuery.isSuccess && !bookingAvailabilityQuery.isFetching && availableBookingSlots.length === 0 && (
                    <p role="status" className="text-xs text-muted-foreground">{noAvailabilityMessage}</p>
                  )}
                  {bookingValidationAttempted && (!(bookingForm.bookingDate instanceof Date) || Number.isNaN(bookingForm.bookingDate.getTime())) && (
                    <p role="alert" className="text-xs text-destructive">Choose a valid appointment date and time.</p>
                  )}
                  {bookingValidationAttempted
                    && !isEditMode
                    && hasAvailabilityPrerequisites
                    && bookingAvailabilityQuery.isSuccess
                    && availableBookingSlots.length > 0
                    && !selectedAvailabilitySlot && (
                    <p role="alert" className="text-xs text-destructive">Select an available appointment time.</p>
                  )}
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1.5 block">Assign Staff (Mandatory)</label>
                  <Select value={bookingForm.staffId} onValueChange={id => {
                    setSelectedAvailabilityTime('')
                    setBookingForm((current) => ({ ...current, staffId: id }))
                  }}>
                    <SelectTrigger aria-invalid={bookingValidationAttempted && !bookingForm.staffId} className={cn("h-11 bg-muted/20 border-transparent", !bookingForm.staffId && "border-red-500/50")}>
                      <SelectValue placeholder="Select Staff Member" />
                    </SelectTrigger>
                    <SelectContent>
                      {staffData?.map((staff) => {
                        const name = `${staff.user.firstName} ${staff.user.lastName || ''}`.trim()
                        const photo = staff.avatar || staff.profileImage || staff.user.avatar
                          || staff.user.profileImage || staff.staffProfile?.profilePhotoUrl
                        const selectable = isStaffSelectable(staff)
                        return (
                          <SelectItem key={staff.id} value={staff.id} disabled={!selectable}>
                            <span className="flex min-w-0 items-center gap-2">
                              <span className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary/10 text-[10px] font-semibold text-primary">
                                {photo
                                  ? <img src={photo} alt="" className="h-full w-full object-cover" loading="lazy" />
                                  : name.split(/\s+/).map((part) => part[0]).slice(0, 2).join('').toUpperCase()}
                              </span>
                              <span className="min-w-0 truncate">{name}</span>
                              <span className={cn(
                                'ml-auto text-[10px]',
                                selectable ? 'text-muted-foreground' : 'text-destructive',
                              )}>
                                {selectable ? 'Eligible' : 'Unavailable'}
                              </span>
                            </span>
                          </SelectItem>
                        )
                      })}
                    </SelectContent>
                  </Select>
                    {staffData?.length && selectableStaff.length === 0 && (
                      <p role="status" className="text-xs text-destructive">No available staff members for this location.</p>
                    )}
                    {selectedStaff && !selectedStaffIsSelectable && (
                      <p role="alert" className="text-xs text-destructive">This staff member is unavailable. Select another staff member.</p>
                    )}
                  {bookingValidationAttempted && !bookingForm.staffId && (
                    <p role="alert" className="text-xs text-destructive">Select a professional for this appointment.</p>
                  )}
                </div>
              </div>
              {!isEditMode && (
                <section aria-label="Location operating hours" className="rounded-lg border border-border bg-muted/20 p-3">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold">Operating hours · {bookingForm.branchName || bookingForm.salonName || 'Selected location'}</p>
                    {bookingTimeZone && <p className="text-xs text-muted-foreground">{bookingTimeZone}</p>}
                  </div>
                  {bookingHoursQuery.isLoading ? (
                    <p role="status" className="text-xs text-muted-foreground">Loading location hours…</p>
                  ) : bookingHoursQuery.isError ? (
                    <p role="status" className="text-xs text-muted-foreground">
                      Location hours could not be loaded. Available times are still checked against the booking service.
                    </p>
                  ) : bookingHoursQuery.data?.days.some((day) => day.configured) ? (
                    <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4 lg:grid-cols-7">
                      {bookingHoursQuery.data.days.map((day) => (
                        <div key={day.day} className={cn(
                          'rounded-md border px-2 py-1.5',
                          day.day.toUpperCase() === format(bookingForm.bookingDate, 'EEEE').toUpperCase()
                            ? 'border-primary/40 bg-primary/5'
                            : 'border-border bg-background',
                        )}>
                          <p className="font-medium">{day.day}</p>
                          <p className="mt-0.5 text-muted-foreground">
                            {!day.configured ? 'Not provided' : !day.isOpen ? 'Closed' : `${day.open || '—'}–${day.close || '—'}`}
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p role="status" className="text-xs text-muted-foreground">
                      The location details API did not return a weekly schedule. Available times are determined by the booking service.
                    </p>
                  )}
                </section>
              )}
            </section>

            {/* Step 3: Services & Pricing */}
            <section className="space-y-4">
              <div className="flex items-center gap-2">
                <div className="h-6 w-6 rounded-full bg-primary/10 text-primary text-xs flex items-center justify-center font-bold">3</div>
                <h3 className="font-semibold text-lg">Services & Combos</h3>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                <div className="space-y-4">
                  <div className="bg-card border border-border rounded-xl p-4 max-h-[300px] overflow-hidden flex flex-col shadow-inner">
                    <div className="flex items-center justify-between border-b pb-2 mb-2">
                      <h4 className="text-sm font-bold flex items-center gap-2">
                        <Scissors className="h-4 w-4 text-primary" />
                        Services
                      </h4>
                      <div className="relative w-32">
                        <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3 w-3 text-muted-foreground" />
                        <Input
                          placeholder="Search..."
                          className="h-7 text-[10px] pl-6 bg-muted/50 border-none"
                          onChange={(e) => setSearchService(e.target.value)}
                        />
                      </div>
                    </div>
                    <div className="flex-1 overflow-y-auto space-y-1 pr-1">
                      {!activeBookingSalonId ? (
                        <p className="p-5 text-center text-xs text-muted-foreground">Select a location to load its services.</p>
                      ) : isServicesLoading ? (
                        <div className="flex items-center justify-center gap-2 p-5 text-xs text-muted-foreground">
                          <Loader2 className="h-4 w-4 animate-spin" /> Loading salon services...
                        </div>
                      ) : isServicesError || (servicesData?.partialError && filteredBookingServices.length === 0) ? (
                        <div className="flex flex-col items-center gap-2 p-5 text-center">
                          <p className="text-xs text-destructive">
                            {isServicesError ? 'Unable to load salon services.' : 'No services could be loaded from the available locations.'}
                          </p>
                          <Button type="button" variant="outline" size="sm" onClick={() => { void refetchServices() }}>Retry</Button>
                        </div>
                      ) : filteredBookingServices.length > 0 ? (
                        <>
                          {servicesData?.partialError && (
                            <div role="status" className="flex items-center justify-between gap-2 rounded-md bg-amber-500/10 p-2 text-[11px] text-amber-800">
                              <span>Some services could not be loaded.</span>
                              <Button type="button" variant="link" className="h-auto p-0 text-[11px]" onClick={() => { void refetchServices() }}>Retry</Button>
                            </div>
                          )}
                          {filteredBookingServices.map((s) => (
                            <button
                              type="button"
                              key={s.id}
                              className="flex w-full items-center justify-between gap-3 rounded-lg p-2 text-left transition-all hover:bg-muted/50 group"
                              onClick={() => addItem(s, 'service')}
                            >
                              <div className="flex min-w-0 items-center gap-3">
                                <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-primary/10 text-primary">
                                  {s.images?.[0]?.url
                                    ? <img src={s.images[0].url} alt="" className="h-full w-full object-cover" loading="lazy" />
                                    : <Scissors className="h-4 w-4" />}
                                </div>
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-medium">{s.name}</p>
                                  <p className="text-[10px] text-muted-foreground">{s.baseDuration} mins · {formatBookingCurrency(Number(s.basePrice || 0))}</p>
                                </div>
                              </div>
                              <Plus className="h-4 w-4 shrink-0 text-primary opacity-0 transition-opacity group-hover:opacity-100" />
                            </button>
                          ))}
                        </>
                      ) : (
                        <div className="flex flex-col items-center justify-center gap-2 p-5 text-center">
                          <p className="text-xs text-muted-foreground">
                            {searchService.trim() ? 'No services match your search.' : 'No active services are available for this salon or branch.'}
                          </p>
                          <Button type="button" variant="outline" size="sm" onClick={() => { setIsBookingModalOpen(false); navigate('/services') }}>
                            Add a service
                          </Button>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="bg-card border border-border rounded-xl p-4 max-h-[300px] overflow-hidden flex flex-col shadow-inner">
                    <div className="flex items-center justify-between border-b pb-2 mb-2">
                      <h4 className="text-sm font-bold flex items-center gap-2">
                        <Building2 className="h-4 w-4 text-primary" />
                        Combos
                      </h4>
                      <div className="relative w-32">
                        <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3 w-3 text-muted-foreground" />
                        <Input
                          placeholder="Search..."
                          className="h-7 text-[10px] pl-6 bg-muted/50 border-none"
                          onChange={(e) => setSearchCombo(e.target.value)}
                        />
                      </div>
                    </div>
                    <div className="flex-1 overflow-y-auto space-y-1 pr-1">
                      {!activeBookingSalonId ? (
                        <p className="p-5 text-center text-xs text-muted-foreground">Select a location to load its combos.</p>
                      ) : isCombosLoading ? (
                        <div className="flex items-center justify-center gap-2 p-5 text-xs text-muted-foreground">
                          <Loader2 className="h-4 w-4 animate-spin" /> Loading combos...
                        </div>
                      ) : isCombosError || (combosData?.partialError && filteredBookingCombos.length === 0) ? (
                        <div className="flex flex-col items-center gap-2 p-5 text-center">
                          <p className="text-xs text-destructive">
                            {isCombosError ? 'Unable to load combos.' : 'No combos could be loaded from the available locations.'}
                          </p>
                          <Button type="button" variant="outline" size="sm" onClick={() => { void refetchCombos() }}>Retry</Button>
                        </div>
                      ) : filteredBookingCombos.length > 0 ? (
                        <>
                          {combosData?.partialError && (
                            <div role="status" className="flex items-center justify-between gap-2 rounded-md bg-amber-500/10 p-2 text-[11px] text-amber-800">
                              <span>Some combos could not be loaded.</span>
                              <Button type="button" variant="link" className="h-auto p-0 text-[11px]" onClick={() => { void refetchCombos() }}>Retry</Button>
                            </div>
                          )}
                          {filteredBookingCombos.map((c) => (
                            <button
                              type="button"
                              key={c.id}
                              className="flex w-full items-center justify-between gap-3 rounded-lg p-2 text-left transition-all hover:bg-muted/50 group"
                              onClick={() => addItem(c, 'combo')}
                            >
                              <div className="flex min-w-0 items-center gap-3">
                                <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-primary/10 text-primary">
                                  {c.imageUrl
                                    ? <img src={c.imageUrl} alt="" className="h-full w-full object-cover" loading="lazy" />
                                    : <Building2 className="h-4 w-4" />}
                                </div>
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-medium">{c.name}</p>
                                  <p className="text-[10px] text-muted-foreground">{c.duration} mins · {formatBookingCurrency(Number(c.price || 0))}</p>
                                </div>
                              </div>
                              <Plus className="h-4 w-4 shrink-0 text-primary opacity-0 transition-opacity group-hover:opacity-100" />
                            </button>
                          ))}
                        </>
                      ) : (
                        <p className="p-5 text-center text-xs text-muted-foreground">
                          {searchCombo.trim() ? 'No combos match your search.' : 'No active combos are available for this salon or branch.'}
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                <div className="bg-primary/[0.03] border border-primary/10 rounded-2xl p-6 flex flex-col h-full min-h-[400px]">
                  <h4 className="font-bold text-primary flex items-center gap-2 mb-6 uppercase tracking-widest text-[11px]">
                    Booking Cart
                  </h4>
                  {bookingEstimatedDuration > 0 && (
                    <p className="-mt-4 mb-4 text-xs text-muted-foreground">
                      Estimated appointment duration: <span className="font-semibold text-foreground">{bookingEstimatedDuration} min</span>
                    </p>
                  )}
                  <div className="flex-1 space-y-4 overflow-y-auto max-h-[400px] pr-2">
                    {bookingForm.items.length === 0 ? (
                      <div className="h-full flex flex-col items-center justify-center text-center p-8 border-2 border-dashed border-primary/10 rounded-xl bg-white/50">
                        <Scissors className="h-8 w-8 text-primary/20 mb-3" />
                        <p className="text-sm text-muted-foreground font-medium">No items added to the booking</p>
                      </div>
                    ) : (
                      bookingForm.items.map((item, i) => (
                        <div key={i} className="flex flex-col gap-3 rounded-xl border border-border/50 bg-white p-3 shadow-sm animate-in slide-in-from-right-4 duration-200 sm:flex-row sm:items-center sm:justify-between" style={{ animationDelay: `${i * 50}ms` }}>
                          <div className="min-w-0">
                            <p className="text-sm font-bold">{item.name}</p>
                            <p className="text-[10px] text-muted-foreground">
                              {item.serviceId ? 'Service' : 'Combo'} · {item.duration || '—'} min · {formatBookingCurrency(Number(item.price || 0))} each
                            </p>
                          </div>
                          <div className="flex items-center justify-between gap-3 sm:justify-end">
                            <div className="flex items-center gap-1">
                              <Button
                                type="button"
                                variant="outline"
                                size="icon"
                                className="h-7 w-7"
                                onClick={() => {
                                  setSelectedAvailabilityTime('')
                                  setBookingForm(prev => ({
                                    ...prev,
                                    items: prev.items.map((entry, index) => index === i
                                      ? { ...entry, quantity: Math.max(Number(entry.quantity || 1) - 1, 1) }
                                      : entry)
                                  }))
                                }}
                              >-</Button>
                              <span className="w-6 text-center text-sm font-bold">{item.quantity || 1}</span>
                              <Button
                                type="button"
                                variant="outline"
                                size="icon"
                                className="h-7 w-7"
                                onClick={() => {
                                  setSelectedAvailabilityTime('')
                                  setBookingForm(prev => ({
                                    ...prev,
                                    items: prev.items.map((entry, index) => index === i
                                      ? { ...entry, quantity: Number(entry.quantity || 1) + 1 }
                                      : entry)
                                  }))
                                }}
                              >+</Button>
                            </div>
                            <button type="button" onClick={() => removeItem(i)} className="text-muted-foreground hover:text-red-500 transition-colors">
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                  {bookingValidationAttempted && bookingForm.items.length === 0 && (
                    <p role="alert" className="mt-2 text-xs text-destructive">Add at least one service or combo.</p>
                  )}
                  {bookingForm.items.length > 0 && (
                    <div className="mt-4 space-y-1 border-t border-border/70 pt-4 text-sm">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-muted-foreground">Total duration</span>
                        <span className="font-semibold">{bookingEstimatedDuration} min</span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-muted-foreground">Service total</span>
                        <span className="font-semibold">{formatBookingCurrency(bookingTotalAmount)}</span>
                      </div>
                    </div>
                  )}

                  {bookingForm.items.some((item) => item.serviceId) && (
                    <div className="mt-6 border-t pt-5">
                      <BookingInventoryConsumption
                        salonId={activeBookingSalonId}
                        branchId={activeBookingLocationId !== activeBookingSalonId ? activeBookingLocationId : undefined}
                        services={bookingForm.items
                          .filter((item): item is BookingFormItem & { serviceId: string } => Boolean(item.serviceId))
                          .map((item) => ({ serviceId: item.serviceId, quantity: Number(item.quantity || 1) }))}
                      />
                    </div>
                  )}
                </div>
              </div>
            </section>
          </div>

          <DialogFooter className="mt-auto border-t border-border bg-muted/20 p-4 sm:p-6">
            <div className="flex w-full flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
              <div className="ml-auto flex w-full gap-3 sm:w-auto">
                <Button variant="ghost" onClick={() => setIsBookingModalOpen(false)} className="h-11 flex-1 px-3 hover:bg-red-50 hover:text-red-500 sm:flex-none sm:px-6">
                  Discard
                </Button>
                <Button
                  onClick={handleConfirmAppointment}
                  disabled={
                    isSubmittingBooking ||
                    createBookingMutation.isPending ||
                    updateBookingMutation.isPending ||
                    (!isEditMode && bookingForm.items.length > 0 && Boolean(bookingForm.staffId) && bookingAvailabilityQuery.isFetching) ||
                    (!isEditMode && !canCreateBooking)
                  }
                  className="h-11 min-w-0 flex-1 whitespace-normal px-2 text-xs leading-tight bg-primary shadow-xl shadow-primary/20 hover:bg-primary/90 sm:min-w-[180px] sm:flex-none sm:px-8 sm:text-sm"
                >
                  {isSubmittingBooking || createBookingMutation.isPending || updateBookingMutation.isPending ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      {isSavingCustomer ? 'Saving customer...' : isEditMode ? 'Updating...' : 'Booking Appointment...'}
                    </>
                  ) : (
                    isEditMode ? 'Update Appointment' : 'Confirm Appointment'
                  )}
                </Button>
              </div>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <BookingCompletionModal
        bookingId={selectedBooking?.id || ''}
        salonId={selectedBooking?.salon?.parent?.id || selectedBooking?.salonId || selectedBooking?.salon?.id}
        branchId={selectedBooking?.branchId || (selectedBooking?.salon?.parentId ? selectedBooking?.salonId : selectedBooking?.branch?.id)}
        services={selectedBooking?.services?.map((service: { id?: string; serviceId?: string; service?: { id?: string }; name?: string; serviceName?: string; quantity?: number }) => ({
          serviceId: String(service.serviceId || service.service?.id || service.id || ''),
          name: service.name || service.serviceName || 'Service',
          quantity: service.quantity,
        })) || []}
        open={isCompletionDialogOpen}
        onOpenChange={setIsCompletionDialogOpen}
        onCompleted={(booking) => {
          setSelectedBooking((current: Record<string, unknown> | null) =>
            current ? { ...current, ...booking, status: 'DONE' } : current)
          void Promise.all([
            queryClient.invalidateQueries({ queryKey: ['bookings'] }),
            queryClient.invalidateQueries({ queryKey: ['billing-recent-bookings'] }),
            queryClient.invalidateQueries({ queryKey: ['billing-customer-search'] }),
            queryClient.invalidateQueries({ queryKey: ['booking-staff-schedule'] }),
            queryClient.invalidateQueries({ queryKey: ['booking-form-availability'] }),
            queryClient.invalidateQueries({ queryKey: ['booking-inventory-consumption', selectedBooking?.id] }),
            queryClient.invalidateQueries({ queryKey: ['inventory-stock'] }),
            queryClient.invalidateQueries({ queryKey: ['inventory-salon-stats'] }),
          ])
        }}
      />

      {/* Booking Details Modal */}
      <Dialog open={isDetailsModalOpen} onOpenChange={setIsDetailsModalOpen}>
        <DialogContent className="sm:max-w-[600px] p-0 overflow-hidden border-none shadow-2xl">
          {selectedBooking && (
            <div className="flex flex-col h-150 overflow-y-auto">
              <div className={cn("p-8 text-white",
                selectedBooking.status === 'DONE' ? 'bg-green-500' :
                  selectedBooking.status === 'CANCELLED' ? 'bg-red-500' :
                    selectedBooking.status === 'PENDING' ? 'bg-yellow-500' : 'bg-blue-500'
              )}>
                <div className="flex justify-between items-start mb-6">
                  <div className="p-3 bg-white/20 rounded-2xl backdrop-blur-md">
                    <CalendarIcon className="h-8 w-8" />
                  </div>
                  <Badge variant="outline" className="bg-white/20 text-white border-white/30 text-xs font-bold uppercase tracking-widest px-3 py-1">
                    {selectedBooking.status}
                  </Badge>
                </div>
                <h2 className="text-3xl font-black mb-1">{[selectedBooking.customer?.firstName, selectedBooking.customer?.lastName].filter(Boolean).join(' ') || 'Customer'}</h2>
                <p className="mb-1 text-xs text-white/75">Booking ID: {selectedBooking.bookingNumber || selectedBooking.id}</p>
                <p className="text-white/80 font-medium">{formatBookingAppointmentDateTime(selectedBooking)}</p>
              </div>

              <div className="p-8 space-y-8 bg-card">
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 sm:gap-8">
                  <div className="space-y-1">
                    <p className="text-[10px] font-black text-muted-foreground uppercase tracking-widest">Contact Details</p>
                    <p className="font-bold flex items-center gap-2 mt-1">
                      <Phone className="h-4 w-4 text-primary" /> {selectedBooking.customer?.phone || '—'}
                    </p>
                    <p className="font-medium text-sm text-muted-foreground flex items-center gap-2">
                      <Mail className="h-4 w-4 text-primary/50" /> {selectedBooking.customer?.email || '—'}
                    </p>
                    <p className="text-sm text-muted-foreground">Gender: {selectedBooking.customer?.gender || '—'}</p>
                    <p className="text-sm text-muted-foreground">
                      Address: {typeof selectedBooking.customer?.address === 'string'
                        ? selectedBooking.customer.address || '—'
                        : [
                          selectedBooking.customer?.address?.line1,
                          selectedBooking.customer?.address?.line2,
                          selectedBooking.customer?.address?.city,
                          selectedBooking.customer?.address?.state,
                        ].filter(Boolean).join(', ') || '—'}
                    </p>
                  </div>
                  <div className="space-y-1">
                    <p className="text-[10px] font-black text-muted-foreground uppercase tracking-widest">Assigned Staff</p>
                    <p className="font-bold flex items-center gap-2 mt-1">
                      <User className="h-4 w-4 text-primary" />
                      {selectedBooking.staff ? `${selectedBooking.staff.user.firstName} ${selectedBooking.staff.user.lastName}` : 'Unassigned'}
                    </p>
                  </div>
                  <div className="space-y-1">
                    <p className="text-[10px] font-black text-muted-foreground uppercase tracking-widest">Booking Source</p>
                    <Badge variant="secondary" className="mt-1">
                      {bookingSourceLabel(selectedBooking.bookingSource)}
                    </Badge>
                  </div>
                </div>

                <div className="space-y-4">
                  <p className="text-[10px] font-black text-muted-foreground uppercase tracking-widest border-b pb-2">Services Booked</p>
                  <div className="space-y-3">
                    {selectedBooking.services.map((s: any, i: number) => (
                      <div key={i} className="flex justify-between items-center group">
                        <div className="flex items-center gap-3">
                          <div className="h-2 w-2 rounded-full bg-primary/30 group-hover:bg-primary transition-colors" />
                          <div>
                            <span className="font-bold text-sm text-foreground/80">{s.name}</span>
                            <p className="text-xs text-muted-foreground">
                              {s.category?.name || s.categoryName || 'Service'} · {s.duration || s.durationMinutes || s.service?.duration || '—'} min · Qty {s.quantity || 1}
                            </p>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="space-y-4 pt-6 border-t-2 border-dashed border-border/50">
                  <div className="flex justify-between items-center">
                    <div className="flex items-center gap-2">
                      {canEditBooking && selectedBooking.status !== 'CANCELLED' && (
                        <>
                          {selectedBooking.status !== 'DONE' && (
                            <Button
                              variant="outline"
                              className="rounded-full px-6"
                              onClick={() => {
                                const appointmentStart = parseBookingInstant(selectedBooking.startTime || selectedBooking.bookingDate)
                                if (!appointmentStart) return
                                setRescheduleDate(appointmentStart)
                                setIsRescheduleModalOpen(true)
                              }}
                              disabled={!parseBookingInstant(selectedBooking.startTime || selectedBooking.bookingDate)}
                            >
                              Reschedule
                            </Button>
                          )}

                          {canEditBooking && selectedBooking.status === 'CHECKED_IN' && (
                            <Button
                              className="rounded-full bg-emerald-600 px-6 hover:bg-emerald-700"
                              onClick={() => setIsCompletionDialogOpen(true)}
                            >
                              <CheckCircle className="mr-2 h-4 w-4" />
                              Complete booking
                            </Button>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                </div>
                <BookingInventoryConsumption bookingId={selectedBooking.id} />
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
      {/* Reschedule Modal */}
      <Dialog open={isRescheduleModalOpen} onOpenChange={setIsRescheduleModalOpen}>
        <DialogContent className="sm:max-w-[450px] p-0 overflow-hidden border-none shadow-2xl">
          <DialogHeader className="p-6 bg-blue-50 border-b border-blue-100">
            <DialogTitle className="flex items-center gap-3 text-blue-700">
              <Clock className="h-6 w-6" />
              Reschedule Appointment
            </DialogTitle>
          </DialogHeader>
          <div className="p-6 space-y-6">
            <div className="space-y-4">
              <div className="space-y-2">
                <label className="text-[10px] font-black text-muted-foreground uppercase tracking-widest">New Date & Time</label>
                <div className="flex gap-2">
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button variant="outline" className="flex-1 h-11 justify-start text-left font-normal bg-muted/20 border-transparent">
                        <CalendarIcon className="mr-2 h-4 w-4" />
                        {rescheduleDate ? format(rescheduleDate, "PPP") : <span>Pick a date</span>}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0">
                      <CalendarUI
                        mode="single"
                        selected={rescheduleDate}
                        onSelect={(date) => {
                          if (date) {
                            const newDate = new Date(date);
                            newDate.setHours(rescheduleDate.getHours());
                            newDate.setMinutes(rescheduleDate.getMinutes());
                            setRescheduleDate(newDate);
                          }
                        }}
                      />
                    </PopoverContent>
                  </Popover>
                  <Input
                    type="time"
                    className="w-32 h-11 bg-muted/20 border-transparent"
                    value={format(rescheduleDate, "HH:mm")}
                    onChange={(e) => {
                      const [hours, minutes] = e.target.value.split(':');
                      const newDate = new Date(rescheduleDate);
                      newDate.setHours(parseInt(hours));
                      newDate.setMinutes(parseInt(minutes));
                      setRescheduleDate(newDate);
                    }}
                  />
                </div>
              </div>

              <div className="bg-yellow-50 border border-yellow-100 p-4 rounded-xl flex gap-3">
                <AlertTriangle className="h-5 w-5 text-yellow-600 shrink-0" />
                <div className="space-y-1">
                  <p className="text-xs font-bold text-yellow-700">Are you sure?</p>
                  <p className="text-[11px] text-yellow-600/80 leading-relaxed">
                    This will change the appointment time from <span className="font-bold">{selectedBooking ? formatBookingAppointmentTime(selectedBooking) : '—'}</span> to <span className="font-bold">{format(rescheduleDate, 'hh:mm a')}</span>.
                  </p>
                </div>
              </div>
            </div>
          </div>
          <DialogFooter className="p-6 bg-muted/20 border-t border-border">
            <Button variant="ghost" onClick={() => setIsRescheduleModalOpen(false)}>Cancel</Button>
            <Button
              className="bg-blue-600 hover:bg-blue-700 text-white px-8"
              onClick={() => rescheduleMutation.mutate({ id: selectedBooking.id, date: rescheduleDate })}
              disabled={rescheduleMutation.isPending}
            >
              {rescheduleMutation.isPending ? 'Rescheduling...' : 'Confirm Reschedule'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {/* Booking Success Modal */}
      <Dialog open={!!createdBooking} onOpenChange={(open) => { if (!open) setCreatedBooking(null) }}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-green-700">
              <CheckCircle className="h-5 w-5" />
              Appointment Created
            </DialogTitle>
          </DialogHeader>
          {createdBooking && (
            <div className="space-y-4">
              <div className="rounded-xl bg-muted/30 p-4 text-sm">
                <p>Booking ID: <span className="font-semibold">{createdBooking.bookingNumber || createdBooking.id || '—'}</span></p>
                <p className="mt-2">Customer: <span className="font-semibold">
                  {[createdBooking.customer?.firstName, createdBooking.customer?.lastName].filter(Boolean).join(' ') || 'Customer'}
                </span></p>
                <p className="mt-2">Appointment: <span className="font-semibold">
                  {createdBooking ? formatBookingAppointmentDateTime(createdBooking) : '—'}
                </span></p>
              </div>
              <DialogFooter>
                <Button variant="ghost" onClick={() => setCreatedBooking(null)}>Close</Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>
      {/* Cancellation Dialog */}
      <AlertDialog open={isCancelDialogOpen} onOpenChange={setIsCancelDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-red-600 flex items-center gap-2">
              <AlertTriangle className="h-5 w-5" />
              Cancel Appointment
            </AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to cancel this appointment? This action will notify the customer and cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep Appointment</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 hover:bg-red-700 text-white"
              onClick={() => {
                if (selectedBooking) {
                  cancelBookingMutation.mutate(selectedBooking.id)
                  setIsCancelDialogOpen(false)
                }
              }}
            >
              {cancelBookingMutation.isPending ? 'Cancelling...' : 'Yes, Cancel Appointment'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
