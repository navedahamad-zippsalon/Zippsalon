import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, CheckCircle2, FileText, History, Package, Plus, Search, Trash2, UserRound, X } from 'lucide-react'
import { toast } from 'sonner'
import { usePermissionContext } from '@/components/PermissionGuard'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import IndependentInvoiceForm from '@/components/billing/IndependentInvoiceForm'
import { billingBookingSearchFilters, billingErrorMessage, billingService } from '@/services/billing.service'
import { customerService } from '@/services/customer.service'
import { gstService } from '@/services/gst.service'
import { salonService, type Service } from '@/services/service.service'
import { inventoryService } from '@/services/inventory.service'
import type { InventoryStock } from '@/types/inventory'
import { calculateGSTPreview } from '@/types/gst'
import { useAuthStore } from '@/store/useAuthStore'
import { featureFlags } from '@/config/feature-flags'
import {
  formatBookingAppointmentDate,
  formatBookingAppointmentTime,
} from '@/utils/booking-appointment'

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}

const money = (value: unknown) => new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR', maximumFractionDigits: 2,
}).format(Number(value ?? 0))

const isValidMoneyAmount = (value: number) =>
  Number.isFinite(value) && value >= 0 && Math.abs(value * 100 - Math.round(value * 100)) < 1e-8

const text = (value: unknown) => typeof value === 'string' || typeof value === 'number' ? String(value) : '—'

const bookingRows = (value: unknown): Array<Record<string, unknown>> => {
  if (Array.isArray(value)) return value.map(record).filter((item) => Object.keys(item).length > 0)
  const root = record(value)
  for (const key of ['bookings', 'items', 'results']) {
    if (Array.isArray(root[key])) return (root[key] as unknown[]).map(record)
  }
  if (root.data && root.data !== value) {
    const nested = bookingRows(root.data)
    if (nested.length) return nested
  }
  const single = record(root.booking ?? value)
  return Object.keys(single).length ? [single] : []
}

const valueText = (value: unknown, fallback = '—') => {
  if (value === undefined || value === null || value === '') return fallback
  return String(value)
}

const formatAddress = (value: unknown) => {
  if (typeof value === 'string') return value
  const address = record(value)
  return [address.line1, address.line2, address.city, address.state, address.postalCode].filter(Boolean).join(', ')
}

const ageFromDate = (value: unknown) => {
  if (typeof value !== 'string' || !value) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  const now = new Date()
  let age = now.getFullYear() - date.getFullYear()
  if (now.getMonth() < date.getMonth() || (now.getMonth() === date.getMonth() && now.getDate() < date.getDate())) age -= 1
  return age >= 0 ? age : null
}

interface BillingCustomer {
  id: string
  name: string
  mobile: string
  email?: string
  address?: string
  gender?: string
  age?: number | null
  dob?: string | null
  profileImage?: string | null
  totalVisits?: unknown
  lifetimeSpending?: unknown
  averageBillValue?: unknown
  lastVisit?: unknown
  latestAppointment?: Record<string, unknown>
}

interface AdditionalServiceDraft {
  serviceId: string
  name: string
  category: string
  quantity: number
  unitPrice: number
  discountAmount: number
}

interface AdditionalProductDraft {
  variantId: string
  name: string
  sku: string
  quantity: number
  unitPrice: number
  availableQuantity: number
  unit: string
  discountAmount: number
}

const normalizeCustomer = (value: unknown): BillingCustomer => {
  const row = record(value)
  const user = record(row.user)
  const customer = record(row.customer)
  const addressValue = customer.address || row.address
  const address = formatAddress(addressValue)
  const ageValue = customer.age ?? row.age
  const dobValue = customer.dob || customer.dateOfBirth || row.dob || row.dateOfBirth || user.dob || user.dateOfBirth
  const customerId = String(user.id || customer.id || row.customerId || row.id || '')
  return {
    id: customerId,
    name: String(customer.name || row.name || [user.firstName || customer.firstName || row.firstName, user.lastName || customer.lastName || row.lastName].filter(Boolean).join(' ') || 'Customer'),
    mobile: String(customer.mobile || customer.phone || row.mobile || row.phone || user.phone || ''),
    email: String(customer.email || row.email || user.email || ''),
    address,
    gender: String(customer.gender || row.gender || user.gender || ''),
    age: ageValue !== undefined && ageValue !== null && Number.isFinite(Number(ageValue)) ? Number(ageValue) : ageFromDate(dobValue),
    dob: typeof dobValue === 'string'
      ? dobValue
      : null,
    profileImage: typeof (customer.profileImage || customer.profileImageUrl || row.profileImage || row.profileImageUrl || user.profileImage || user.avatarUrl) === 'string'
      ? String(customer.profileImage || customer.profileImageUrl || row.profileImage || row.profileImageUrl || user.profileImage || user.avatarUrl)
      : null,
    totalVisits: customer.totalVisits ?? row.totalVisits ?? row.visitCount,
    lifetimeSpending: customer.lifetimeSpending ?? row.lifetimeSpending ?? row.totalSpending,
    averageBillValue: customer.averageBillValue ?? row.averageBillValue,
    lastVisit: customer.lastVisit ?? customer.lastVisitDate ?? row.lastVisit ?? row.lastVisitDate,
  }
}

const customerRows = (value: unknown): BillingCustomer[] => {
  const root = record(value)
  const nested = record(root.data)
  const rows = [root.customers, root.items, root.results, Array.isArray(root.data) ? root.data : undefined, nested.customers, nested.items, nested.results, Array.isArray(value) ? value : undefined]
    .find(Array.isArray) as unknown[] | undefined
  const context = record(root.bookingContext || nested.bookingContext)
  const upcoming = Array.isArray(context.upcomingBookings) ? record(context.upcomingBookings[0]) : {}
  const appointment = Object.keys(upcoming).length ? upcoming : record(context.latestBooking)
  const contextualCustomerId = String(record(root.customer || nested.customer).id || '')
  const uniqueCustomers = new Map<string, BillingCustomer>()
  for (const row of rows || []) {
    const customer = normalizeCustomer(row)
    if (!customer.id) continue
    const hasAppointment = Object.keys(appointment).length > 0
      && (contextualCustomerId ? contextualCustomerId === customer.id : (rows?.length ?? 0) === 1)
    uniqueCustomers.set(customer.id, {
      ...customer,
      ...(hasAppointment ? { latestAppointment: appointment } : {}),
    })
  }
  return [...uniqueCustomers.values()]
}

interface BillingCreateProps {
  initialBookingId?: string
  initialCustomer?: Pick<BillingCustomer, 'id' | 'name' | 'mobile' | 'email' | 'address'>
  onExit?: () => void
}

export default function BillingCreate({ initialBookingId, initialCustomer, onExit }: BillingCreateProps) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const salonId = useAuthStore((state) => state.user?.salonId)
  const { hasPermission, hasModuleAccess, salons, isLoading: permissionsLoading } = usePermissionContext()
  const canCreateFromBooking = hasModuleAccess('bookings')
  const canBrowseServices = hasModuleAccess('services')
  const canBrowseInventory = hasModuleAccess('inventory')
  const canAdjustBilling = hasPermission('billing.discount.apply')
  const canApplyCoupon = hasPermission('billing.coupon.apply') || hasPermission('coupons.apply') || hasPermission('coupons.manage')
  const canCreateInvoice = hasPermission('billing.invoice.create')
  const canCreateCustomer = hasPermission('customers.create')
  const targetSalonId = salonId || String(record(salons[0]).id || '')
  const [mode, setMode] = useState<'booking' | 'independent'>(initialBookingId || initialCustomer ? 'booking' : 'independent')
  const [searchValue, setSearchValue] = useState('')
  const [customerSearch, setCustomerSearch] = useState('')
  const [debouncedCustomerSearch, setDebouncedCustomerSearch] = useState('')
  const [selectedCustomer, setSelectedCustomer] = useState<BillingCustomer | null>(initialCustomer ? { ...initialCustomer } : null)
  const [billingStarted, setBillingStarted] = useState(Boolean(initialCustomer))
  const [historyOpen, setHistoryOpen] = useState(false)
  const [createCustomerOpen, setCreateCustomerOpen] = useState(false)
  const [newCustomer, setNewCustomer] = useState({ firstName: '', lastName: '', phone: '', email: '', countryCode: '+91' })
  const [submittedSearch, setSubmittedSearch] = useState('')
  const [selectedId, setSelectedId] = useState('')
  const [discountAmount, setDiscountAmount] = useState('')
  const [couponCode, setCouponCode] = useState('')
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; discount: number; verified: boolean } | null>(null)
  const [couponError, setCouponError] = useState('')
  const [couponPreviewError, setCouponPreviewError] = useState('')
  const [couponPending, setCouponPending] = useState(false)
  const [couponPreviewPending, setCouponPreviewPending] = useState(false)
  const [couponPreview, setCouponPreview] = useState<Record<string, unknown> | null>(null)
  const [additionalServices, setAdditionalServices] = useState<AdditionalServiceDraft[]>([])
  const [additionalProducts, setAdditionalProducts] = useState<AdditionalProductDraft[]>([])
  const [bookingPage, setBookingPage] = useState(1)
  const [serviceSearch, setServiceSearch] = useState('')
  const [serviceQuerySearch, setServiceQuerySearch] = useState('')
  const [serviceCategoryId, setServiceCategoryId] = useState('')
  const [servicePage, setServicePage] = useState(1)
  const [productSearch, setProductSearch] = useState('')
  const [productQuerySearch, setProductQuerySearch] = useState('')
  const [productCategoryId, setProductCategoryId] = useState('')
  const [productPage, setProductPage] = useState(1)
  const [gstChoice, setGstChoice] = useState<{ locationId: string; enabled: boolean } | null>(null)
  const createLock = useRef(false)
  const invoiceKey = useRef('')

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedCustomerSearch(customerSearch.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [customerSearch])
  useEffect(() => {
    const timer = window.setTimeout(() => setServiceQuerySearch(serviceSearch.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [serviceSearch])
  useEffect(() => {
    const timer = window.setTimeout(() => setProductQuerySearch(productSearch.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [productSearch])

  const customersQuery = useQuery({
    queryKey: ['billing-customer-search', targetSalonId, debouncedCustomerSearch],
    queryFn: ({ signal }) => billingService.searchCustomer({
      ...billingBookingSearchFilters(debouncedCustomerSearch),
      salonId: targetSalonId,
      page: 1,
      limit: 8,
    }, signal),
    enabled: Boolean(targetSalonId && debouncedCustomerSearch),
    retry: 1,
  })
  const customerDetailsQuery = useQuery({
    queryKey: ['billing-customer-summary', selectedCustomer?.id, targetSalonId],
    queryFn: ({ signal }) => billingService.searchCustomer({
      customerId: selectedCustomer!.id,
      salonId: targetSalonId,
      page: 1,
      limit: 1,
    }, signal),
    enabled: Boolean(selectedCustomer?.id && targetSalonId),
    retry: 1,
  })
  const customerBookingsQuery = useQuery({
    queryKey: ['billing-customer-bookings', targetSalonId, selectedCustomer?.id, bookingPage],
    queryFn: ({ signal }) => billingService.getRecentBookings({
      customerId: selectedCustomer!.id,
      salonId: targetSalonId,
      page: bookingPage,
      limit: 20,
    }, signal),
    enabled: Boolean(selectedCustomer?.id && mode === 'booking' && targetSalonId),
    retry: 1,
  })
  const customerInvoicesQuery = useQuery({
    queryKey: ['billing-customer-history', selectedCustomer?.id, selectedCustomer?.mobile],
    queryFn: ({ signal }) => billingService.getInvoices({
      page: 1,
      limit: 50,
      ...(selectedCustomer?.mobile ? { mobile: selectedCustomer.mobile } : { customerName: selectedCustomer?.name }),
    }, signal),
    enabled: historyOpen && Boolean(selectedCustomer),
    retry: 1,
  })
  const historyInvoices = customerInvoicesQuery.data?.data || []
  const customerSearchRows = customerRows(customersQuery.data)
  const summaryData = record(customerDetailsQuery.data)
  const summaryCustomers = Array.isArray(summaryData.customers) ? summaryData.customers.map(record) : []
  const summaryCustomer = summaryCustomers.find((item) => String(item.id || '') === selectedCustomer?.id)
    || record(summaryData.customer)
  const summaryStats = record(summaryData.summary || summaryData.analytics)
  const totalVisits = summaryCustomer.totalVisits ?? summaryStats.totalVisits ?? summaryStats.visitCount ?? summaryData.totalVisits ?? summaryData.visitCount ?? selectedCustomer?.totalVisits
  const lifetimeSpending = summaryCustomer.lifetimeSpending ?? summaryStats.lifetimeSpending ?? summaryStats.totalSpending ?? summaryData.lifetimeSpending ?? summaryData.totalSpending ?? selectedCustomer?.lifetimeSpending
  const averageBillValue = summaryCustomer.averageBillValue ?? summaryStats.averageBillValue ?? summaryData.averageBillValue ?? selectedCustomer?.averageBillValue
  const lastVisit = summaryCustomer.lastVisitDate ?? summaryCustomer.lastVisit ?? summaryStats.lastVisit ?? summaryStats.lastVisitDate ?? summaryData.lastVisit ?? summaryData.lastVisitDate ?? selectedCustomer?.lastVisit
  const customerId = selectedCustomer?.id || ''
  const customerGender = valueText(summaryCustomer.gender ?? selectedCustomer?.gender, 'Not provided')
  const customerAge = summaryCustomer.age ?? selectedCustomer?.age ?? ageFromDate(summaryCustomer.dob ?? summaryCustomer.dateOfBirth ?? selectedCustomer?.dob)
  const customerProfileAddress = formatAddress(summaryCustomer.address ?? selectedCustomer?.address) || 'Not provided'

  const resetBookingDraft = () => {
    invoiceKey.current = ''
    setAdditionalServices([])
    setAdditionalProducts([])
    setDiscountAmount('')
    setCouponCode('')
    setAppliedCoupon(null)
    setCouponError('')
  }

  const selectCustomer = (customer: BillingCustomer) => {
    if (selectedCustomer?.id !== customer.id && billingStarted && !window.confirm('Switching customers will clear the current draft bill. Continue?')) return
    resetBookingDraft()
    setSelectedCustomer(customer)
    setBillingStarted(true)
    setSelectedId('')
    setBookingPage(1)
    setCustomerSearch('')
    setSearchValue('')
    setSubmittedSearch('')
    setMode(canCreateFromBooking ? 'booking' : 'independent')
  }

  const createCustomerMutation = useMutation({
    mutationFn: () => customerService.createCustomer(targetSalonId, {
      firstName: newCustomer.firstName.trim(),
      lastName: newCustomer.lastName.trim(),
      phone: newCustomer.phone.trim(),
      countryCode: newCustomer.countryCode,
      email: newCustomer.email.trim() || undefined,
      salonId: targetSalonId,
    }),
    onSuccess: async (created) => {
      const customer = normalizeCustomer(created)
      if (!customer.id) {
        toast.error('Customer was created, but the response did not include a customer ID.')
        return
      }
      await queryClient.invalidateQueries({ queryKey: ['customers'] })
      await queryClient.invalidateQueries({ queryKey: ['billing-customer-search'] })
      setSelectedCustomer(customer)
      setBillingStarted(true)
      setMode(canCreateFromBooking ? 'booking' : 'independent')
      setSelectedId('')
      setBookingPage(1)
      setSubmittedSearch('')
      setCreateCustomerOpen(false)
      setNewCustomer({ firstName: '', lastName: '', phone: '', email: '', countryCode: '+91' })
      toast.success('Customer created and selected for billing.')
    },
    onError: (error) => toast.error(billingErrorMessage(error, 'Unable to create customer. Check the details and try again.')),
  })
  const searchQuery = useQuery({
    queryKey: ['billing-search-booking', targetSalonId, submittedSearch, bookingPage],
    queryFn: ({ signal }) => billingService.getRecentBookings({
      ...billingBookingSearchFilters(submittedSearch),
      salonId: targetSalonId,
      page: bookingPage,
      limit: 20,
    }, signal),
    enabled: canCreateFromBooking && mode === 'booking' && Boolean(submittedSearch),
    retry: 1,
  })

  const bookingSource = selectedCustomer && mode === 'booking' ? customerBookingsQuery.data : searchQuery.data
  const rawBookings = selectedCustomer && mode === 'booking'
    ? bookingRows(customerBookingsQuery.data)
    : bookingRows(searchQuery.data)
  const uniqueBookings = new Map<string, Record<string, unknown>>()
  rawBookings.forEach((booking) => {
    const id = String(booking.id || booking.bookingId || '')
    if (id) uniqueBookings.set(id, booking)
  })
  const bookings = [...uniqueBookings.values()]
  const bookingPagination = record(record(bookingSource).pagination)
  const bookingRecordTotal = Number(bookingPagination.total ?? bookings.length)
  const bookingTotalPages = Number(bookingPagination.totalPages ?? bookingPagination.pages ?? 1)
  const noCustomerBooking = Boolean(selectedCustomer && mode === 'booking' && customerBookingsQuery.isSuccess && bookingRecordTotal === 0)
  const searchBooking = bookings.find((booking) => String(booking.id || booking.bookingId) === selectedId)
    || bookings.find((booking) => String(booking.id || booking.bookingId) === initialBookingId)
    || (bookingRecordTotal === 1 ? bookings[0] : null)
  const selectedBookingId = String(searchBooking?.id || searchBooking?.bookingId || initialBookingId || '')
  const bookingDetailsQuery = useQuery({
    queryKey: ['billing-booking-details', selectedBookingId],
    queryFn: ({ signal }) => billingService.getBookingForBilling(selectedBookingId, signal),
    enabled: canCreateFromBooking && mode === 'booking' && Boolean(selectedBookingId),
    retry: 1,
  })
  const existingInvoiceQuery = useQuery({
    queryKey: ['billing-existing-booking-invoice', selectedBookingId],
    queryFn: ({ signal }) => billingService.getInvoices({ page: 1, limit: 1, bookingId: selectedBookingId }, signal),
    enabled: canCreateFromBooking && mode === 'booking' && Boolean(selectedBookingId),
    retry: 1,
  })
  const selectedBooking = searchBooking
    ? { ...searchBooking, ...(bookingDetailsQuery.data || {}) }
    : initialBookingId && bookingDetailsQuery.data
      ? bookingDetailsQuery.data
      : null
  const selectedBranchId = String(selectedBooking?.branchId || record(selectedBooking?.branch).id || '')
  const serviceCategoriesQuery = useQuery({
    queryKey: ['billing-service-categories', targetSalonId],
    queryFn: () => salonService.getCategories(),
    enabled: Boolean(selectedBooking && targetSalonId && canBrowseServices),
    retry: 1,
  })
  const servicesQuery = useQuery({
    queryKey: ['billing-service-options', targetSalonId, serviceQuerySearch, serviceCategoryId, servicePage],
    queryFn: () => salonService.getSalonServices(targetSalonId, {
      page: servicePage,
      limit: 8,
      status: 'ACTIVE',
      search: serviceQuerySearch || undefined,
      categoryId: serviceCategoryId || undefined,
    }),
    enabled: Boolean(selectedBooking && targetSalonId && canBrowseServices),
    retry: 1,
  })
  const productCategoriesQuery = useQuery({
    queryKey: ['billing-product-categories', targetSalonId],
    queryFn: () => inventoryService.getCategories({ salonId: targetSalonId, isActive: true }),
    enabled: Boolean(selectedBooking && targetSalonId && canBrowseInventory),
    retry: 1,
  })
  const productsQuery = useQuery({
    queryKey: ['billing-product-options', targetSalonId, selectedBranchId, productQuerySearch, productCategoryId, productPage],
    queryFn: ({ signal }) => inventoryService.getSalonStockPage({
      salonId: targetSalonId,
      branchId: selectedBranchId || undefined,
      search: productQuerySearch || undefined,
      categoryId: productCategoryId || undefined,
      page: productPage,
      limit: 8,
    }, signal),
    enabled: Boolean(selectedBooking && targetSalonId && canBrowseInventory),
    retry: 1,
  })
  const existingInvoice = existingInvoiceQuery.data?.data[0]
  const customer = record(selectedBooking?.customer)
  const salon = record(selectedBooking?.salon)
  const staff = record(selectedBooking?.staff)
  const staffUser = record(staff.user)
  const services = Array.isArray(selectedBooking?.services)
    ? selectedBooking.services.map(record)
    : Array.isArray(selectedBooking?.items) ? selectedBooking.items.map(record) : []
  const bookingProducts = Array.isArray(selectedBooking?.products)
    ? selectedBooking.products.map(record)
    : []
  const bookingInvoice = record(selectedBooking?.invoice || selectedBooking?.existingInvoice)
  const invoiceItems = Array.isArray(bookingInvoice.items)
    ? bookingInvoice.items.map(record)
    : existingInvoice?.items?.map(record) || []
  const products = bookingProducts.length
    ? bookingProducts
    : invoiceItems.filter((item) => String(item.itemType || item.type || '').toUpperCase() === 'PRODUCT')
  const inventoryUsage = record(selectedBooking?.inventoryUsage)
  const inventoryUsageItems = [
    ...(Array.isArray(inventoryUsage.items) ? inventoryUsage.items : []),
    ...(Array.isArray(inventoryUsage.extraItems) ? inventoryUsage.extraItems : []),
  ].map(record)
  const serviceRows = servicesQuery.data?.data || []
  const productRows = productsQuery.data?.data || []
  const productTotalPages = Number(productsQuery.data?.meta.pages || 1)
  const bookedServiceIds = new Set(services.map((service) =>
    String(service.serviceId || record(service.service).id || service.id || ''),
  ).filter(Boolean))
  const bookingStatus = String(selectedBooking?.bookingStatus || selectedBooking?.status || '').toUpperCase()
  const eligible = selectedBooking?.canGenerateInvoice === undefined
    ? bookingStatus === 'DONE' || bookingStatus === 'COMPLETED'
    : Boolean(selectedBooking.canGenerateInvoice)
  const invoiceGenerationReason = String(selectedBooking?.invoiceGenerationReason || '')
  const customerName = [customer.firstName, customer.lastName].filter(Boolean).join(' ') || text(customer.name)
  const professionalName = [staffUser.firstName, staffUser.lastName].filter(Boolean).join(' ')
    || text(services.find((service) => service.professionalName)?.professionalName || staff.name)
  const bookingTotal = selectedBooking?.totalAmount ?? selectedBooking?.totalPrice ?? selectedBooking?.amount ?? selectedBooking?.grandTotal
  const bookingAdvance = selectedBooking?.advancePaid ?? selectedBooking?.advanceAmount ?? selectedBooking?.amountPaid ?? selectedBooking?.totalPaid
  const originalBookingSubtotal = services.length
    ? services.reduce((total, service) => total + Number(service.amount ?? (Number(service.price ?? service.unitPrice ?? 0) * Number(service.quantity ?? 1))), 0)
    : Number(bookingTotal || 0)
  const additionalServiceSubtotal = additionalServices.reduce((total, item) => total + item.unitPrice * item.quantity, 0)
  const additionalProductSubtotal = additionalProducts.reduce((total, item) => total + item.unitPrice * item.quantity, 0)
  const additionalLineDiscount = additionalServices.reduce((total, item) => total + item.discountAmount, 0)
    + additionalProducts.reduce((total, item) => total + item.discountAmount, 0)
  const invoiceSubtotal = originalBookingSubtotal + additionalServiceSubtotal + additionalProductSubtotal
  const existingBookingDiscount = Number(selectedBooking?.discountAmount || 0)
  const globalDiscountAmount = canAdjustBilling ? Number(discountAmount || 0) : 0
  const previewDiscount = existingBookingDiscount + globalDiscountAmount + additionalLineDiscount
  const validAdditionalServices = new Set(additionalServices.map((item) => item.serviceId)).size === additionalServices.length
    && additionalServices.every((item) => Number.isInteger(item.quantity) && item.quantity > 0 && item.quantity <= 10000
      && isValidMoneyAmount(item.discountAmount) && item.discountAmount <= item.unitPrice * item.quantity)
  const validAdditionalProducts = new Set(additionalProducts.map((item) => item.variantId)).size === additionalProducts.length
    && additionalProducts.every((item) => Number.isInteger(item.quantity) && item.quantity > 0 && item.quantity <= 10000 && item.quantity <= item.availableQuantity
      && isValidMoneyAmount(item.discountAmount) && item.discountAmount <= item.unitPrice * item.quantity)
  const validBookingDiscount = isValidMoneyAmount(globalDiscountAmount) && Number.isFinite(previewDiscount) && previewDiscount <= invoiceSubtotal
  const gstLocationId = String(selectedBooking?.branchId || record(selectedBooking?.branch).id || targetSalonId)
  const couponBranchId = selectedBranchId || undefined
  const gstQuery = useQuery({
    queryKey: ['gst-config', gstLocationId],
    queryFn: () => gstService.getSalonGSTConfig(gstLocationId),
    enabled: Boolean(gstLocationId && mode === 'booking' && selectedBookingId),
    retry: 1,
  })
  const applyGst = gstChoice && gstChoice.locationId === gstLocationId
    ? gstChoice.enabled
    : Boolean(gstQuery.data?.isEnabled)
  useEffect(() => {
    invoiceKey.current = ''
  }, [selectedBookingId])
  const gstinState = gstQuery.data?.gstin?.slice(0, 2)
  const supplyState = gstQuery.data?.placeOfSupplyStateCode || gstinState
  const previewTaxType = gstinState && supplyState && gstinState !== supplyState ? 'INTER_STATE' : 'INTRA_STATE'
  const bookingTaxPreview = calculateGSTPreview(
    invoiceSubtotal,
    0,
    gstQuery.data,
    previewTaxType,
    applyGst,
    previewDiscount,
    [
      ...(services.length ? services.map((service) => ({
        category: 'SERVICE' as const,
        amount: Number(service.amount ?? (Number(service.price ?? service.unitPrice ?? 0) * Number(service.quantity ?? 1))),
      })) : originalBookingSubtotal > 0 ? [{ category: 'SERVICE' as const, amount: originalBookingSubtotal }] : []),
      ...additionalServices.map((item) => ({
        category: 'SERVICE' as const,
        amount: item.unitPrice * item.quantity,
        discountAmount: item.discountAmount,
      })),
      ...additionalProducts.map((item) => ({
        category: 'PRODUCT' as const,
        amount: item.unitPrice * item.quantity,
        discountAmount: item.discountAmount,
      })),
    ],
  )
  const activeCouponCode = appliedCoupon?.code ?? ''
  const serverPreviewReady = Boolean(couponPreview && Number.isFinite(Number(couponPreview.grandTotal)))
  const displayedGrandTotal = serverPreviewReady ? Number(couponPreview?.grandTotal) : bookingTaxPreview.finalAmount
  useEffect(() => {
    if (!featureFlags.billingBookingCoupon || mode !== 'booking' || !selectedBookingId) return

    let active = true
    const timer = window.setTimeout(async () => {
      setCouponPreviewPending(true)
      setCouponPreview(null)
      try {
        const result = await billingService.previewInvoice({
          bookingId: selectedBookingId,
          customerId: String(selectedBooking?.customerId || record(selectedBooking?.customer).id || ''),
          branchId: couponBranchId,
          subtotal: invoiceSubtotal,
          ...(globalDiscountAmount > 0
            ? { discountAmount: globalDiscountAmount }
            : {}),
          items: [
            ...additionalServices.map((item) => ({
              serviceId: item.serviceId,
              quantity: item.quantity,
              ...(canAdjustBilling && item.discountAmount > 0 ? { discountAmount: item.discountAmount } : {}),
            })),
            ...additionalProducts.map((item) => ({
              variantId: item.variantId,
              quantity: item.quantity,
              ...(canAdjustBilling && item.discountAmount > 0 ? { discountAmount: item.discountAmount } : {}),
            })),
          ],
          ...(activeCouponCode ? { couponCode: activeCouponCode } : {}),
          applyGst,
          taxType: previewTaxType === 'INTER_STATE' ? 'IGST' : 'CGST_SGST',
        })
        if (!active) return
        setCouponPreview(result)
        setCouponPreviewError('')
        if (activeCouponCode && record(result.coupon).code) {
          setAppliedCoupon((current) => current?.code === activeCouponCode
            ? { ...current, discount: Number(result.discount || 0), verified: true }
            : current)
        }
      } catch (error) {
        if (!active) return
        setCouponPreview(null)
        if (activeCouponCode) {
          setCouponPreviewError(billingErrorMessage(error, 'The applied coupon is no longer valid for this bill.'))
          setAppliedCoupon((current) => current?.code === activeCouponCode
            ? { ...current, verified: false }
            : current)
        } else {
          setCouponPreviewError(billingErrorMessage(error, 'Unable to calculate the current invoice totals.'))
        }
      } finally {
        if (active) setCouponPreviewPending(false)
      }
    }, 250)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [
    mode, selectedBookingId, selectedBooking?.customerId, selectedBooking?.customer, couponBranchId,
    invoiceSubtotal, existingBookingDiscount, globalDiscountAmount, additionalServices, additionalProducts,
    canAdjustBilling, activeCouponCode, applyGst, previewTaxType,
  ])

  const createMutation = useMutation({
    mutationFn: () => {
      if (!invoiceKey.current) {
        invoiceKey.current = globalThis.crypto?.randomUUID?.() || `invoice-${Date.now()}-${Math.random().toString(36).slice(2)}`
      }
      const taxType = gstinState && supplyState && gstinState !== supplyState ? 'IGST' : 'CGST_SGST'
      return billingService.createBookingInvoice({
        bookingId: selectedBookingId,
        source: 'BOOKING',
        ...(canAdjustBilling && discountAmount ? { discountAmount: Number(discountAmount) } : {}),
        ...(featureFlags.billingBookingCoupon && canApplyCoupon && appliedCoupon?.verified
          ? { couponCode: appliedCoupon.code }
          : {}),
        applyGst,
        taxType,
        ...(additionalServices.length ? {
          additionalServices: additionalServices.map((item) => ({
            serviceId: item.serviceId,
            quantity: item.quantity,
            ...(canAdjustBilling && item.discountAmount > 0 ? { discountAmount: item.discountAmount } : {}),
          })),
        } : {}),
        ...(additionalProducts.length ? {
          additionalProducts: additionalProducts.map((item) => ({
            variantId: item.variantId,
            quantity: item.quantity,
            ...(canAdjustBilling && item.discountAmount > 0 ? { discountAmount: item.discountAmount } : {}),
          })),
        } : {}),
        idempotencyKey: invoiceKey.current,
      })
    },
    onSuccess: async (invoice) => {
      toast.success('Invoice generated.')
      await queryClient.invalidateQueries({ queryKey: ['billing-invoices'] })
      await queryClient.invalidateQueries({ queryKey: ['billing-dashboard'] })
      await queryClient.invalidateQueries({ queryKey: ['billing-dashboard-recent'] })
      await queryClient.invalidateQueries({ queryKey: ['billing-recent-bookings'] })
      navigate(`/billing/invoices/${encodeURIComponent(invoice.id)}`)
    },
    onError: (error) => {
      const status = (error as { response?: { status?: number } })?.response?.status
      toast.error(billingErrorMessage(error, status === 409
        ? 'An invoice already exists for this booking.'
        : status === 403
          ? 'You do not have permission to generate an invoice.'
          : status === 404
            ? 'The selected booking or invoice resource could not be found.'
          : status === 422
            ? 'The booking, discount, coupon, or payment was rejected. Check the entries and try again.'
            : status === 500
              ? 'The billing service is temporarily unavailable. Please try again.'
                : 'Unable to generate the invoice. Please try again.'))
    },
  })

  const handleSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const value = searchValue.trim()
    if (!value) return
    resetBookingDraft()
    setSelectedId('')
    setBookingPage(1)
    setSubmittedSearch(value)
  }
  const handleGenerate = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (createLock.current || !eligible || !selectedBookingId || !canCreateInvoice || !validAdditionalServices || !validAdditionalProducts) return
    if (!validBookingDiscount) {
      toast.error('Discount cannot exceed the invoice subtotal or an item total.')
      return
    }
    createLock.current = true
    createMutation.mutate(undefined, { onSettled: () => { createLock.current = false } })
  }
  const addAdditionalService = (service: Service) => {
    if (bookedServiceIds.has(service.id) || additionalServices.some((item) => item.serviceId === service.id)) return
    invoiceKey.current = ''
    setAdditionalServices((items) => [...items, {
      serviceId: service.id,
      name: service.name,
      category: service.category?.name || 'Service',
      quantity: 1,
      unitPrice: Number(service.basePrice),
      discountAmount: 0,
    }])
  }
  const addAdditionalProduct = (stock: InventoryStock) => {
    const variant = stock.variant
    const product = stock.product || variant?.product
    const variantId = String(variant?.id || '')
    if (!variant || !product || !variantId || additionalProducts.some((item) => item.variantId === variantId)) return
    const availableUnits = Math.max(Number(stock.available ?? (stock.quantity - (stock.reservedQuantity ?? stock.reserved ?? 0))), 0)
    const packageSize = Math.max(Number(variant.packageSize || 1), 1)
    const availableQuantity = Math.floor(availableUnits / packageSize)
    if (!availableQuantity) {
      toast.error('This product is out of stock.')
      return
    }
    const listing = record(record(stock).vendorProduct)
    invoiceKey.current = ''
    setAdditionalProducts((items) => [...items, {
      variantId,
      name: product.name,
      sku: variant.sku || '',
      quantity: 1,
      unitPrice: Number(listing.sellingPrice ?? variant.sellingPrice ?? 0),
      availableQuantity,
      unit: variant.name || 'units',
      discountAmount: 0,
    }])
  }

  const addressValue = customer.address
  const customerAddress = typeof addressValue === 'string'
    ? addressValue
    : [
      record(addressValue).line1,
      record(addressValue).line2,
      record(addressValue).city,
      record(addressValue).state,
      record(addressValue).postalCode,
    ].filter(Boolean).join(', ')
  const salonAddressValue = salon.address
  const salonAddress = typeof salonAddressValue === 'string'
    ? salonAddressValue
    : [
      record(salonAddressValue).line1,
      record(salonAddressValue).line2,
      record(salonAddressValue).city,
      record(salonAddressValue).state,
      record(salonAddressValue).postalCode,
    ].filter(Boolean).join(', ')
  const selectedAppointmentDate = selectedBooking ? formatBookingAppointmentDate(selectedBooking) : '—'
  const selectedAppointmentTime = selectedBooking ? formatBookingAppointmentTime(selectedBooking) : '—'
  const customerContext = record(record(customerDetailsQuery.data).bookingContext)
  const latestAppointment = record(
    Array.isArray(customerContext.upcomingBookings) && customerContext.upcomingBookings.length
      ? customerContext.upcomingBookings[0]
      : customerContext.latestBooking,
  )

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-8">
      <Button variant="ghost" className="-ml-3" onClick={() => onExit ? onExit() : navigate('/billing/invoices')}>
        <ArrowLeft className="mr-2 h-4 w-4" />{onExit ? 'Back to billing dashboard' : 'Back to invoices'}
      </Button>
      <header>
        <p className="text-sm font-medium text-primary">Billing</p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight">Create bill</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {mode === 'booking' ? 'Find a customer booking, review its services, and create an invoice when it is eligible.' : 'Find a customer to start a bill, or create a walk-in invoice.'}
        </p>
      </header>

      {(mode === 'independent' || noCustomerBooking) && (
        <>
          <Card className="border-primary/15 shadow-sm">
            <CardContent className="p-5 sm:p-6">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
                <div className="w-full space-y-2">
                  <label htmlFor="billing-customer-search" className="text-sm font-semibold">Customer</label>
                  <p className="text-sm text-muted-foreground">Search by customer name, mobile, email, or booking number.</p>
                  <div className="relative max-w-2xl">
                    <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      id="billing-customer-search"
                      className="h-12 pl-10 pr-12"
                      placeholder="Name, mobile, email, or booking number"
                      value={customerSearch}
                      onChange={(event) => setCustomerSearch(event.target.value)}
                      autoComplete="off"
                    />
                    {customerSearch && <Button type="button" size="icon" variant="ghost" aria-label="Clear customer search" className="absolute right-1 top-1/2 -translate-y-1/2" onClick={() => setCustomerSearch('')}><X className="h-4 w-4" /></Button>}
                  </div>
                </div>
                {!permissionsLoading && canCreateFromBooking && <Button type="button" variant="outline" className="shrink-0" onClick={() => setMode('booking')}><FileText className="mr-2 h-4 w-4" />Find booking</Button>}
              </div>
              {customerSearch.trim() && debouncedCustomerSearch !== customerSearch.trim() && <p role="status" className="mt-3 text-sm text-muted-foreground">Searching customers…</p>}
              {customersQuery.isFetching && debouncedCustomerSearch === customerSearch.trim() && <p role="status" className="mt-3 text-sm text-muted-foreground">Loading matching customers…</p>}
              {customersQuery.isError && <p role="alert" className="mt-3 text-sm text-destructive">{billingErrorMessage(customersQuery.error, 'Could not search customers. Check your connection and try again.')} <Button type="button" variant="link" className="h-auto p-0" onClick={() => void customersQuery.refetch()}>Retry</Button></p>}
              {customerSearch.trim() && customersQuery.isSuccess && !customerSearchRows.length && (
                <div className="mt-4 flex flex-col justify-between gap-3 rounded-lg border border-dashed p-4 sm:flex-row sm:items-center">
                  <p className="text-sm text-muted-foreground">No customer found.</p>
                  {!permissionsLoading && canCreateCustomer && <Button type="button" size="sm" onClick={() => { setNewCustomer({ firstName: '', lastName: '', phone: customerSearch.replace(/\D/g, ''), email: '', countryCode: '+91' }); setCreateCustomerOpen(true) }}>Add new customer</Button>}
                </div>
              )}
              {customerSearchRows.length > 0 && debouncedCustomerSearch === customerSearch.trim() && (
                <div className="mt-4 grid max-h-72 gap-2 overflow-y-auto sm:grid-cols-2">
                  {customerSearchRows.map((customer) => (
                    <button
                      type="button"
                      key={customer.id}
                      onClick={() => selectCustomer(customer)}
                      className={`rounded-xl border p-4 text-left transition-colors hover:border-primary hover:bg-primary/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${selectedCustomer?.id === customer.id ? 'border-primary bg-primary/[0.04]' : 'bg-background'}`}
                    >
                      <span className="flex items-center justify-between gap-3">
                        <span className="min-w-0"><span className="block truncate font-semibold">{customer.name}</span><span className="block text-sm text-muted-foreground">{customer.mobile || 'No mobile recorded'}</span>{customer.email && <span className="block truncate text-xs text-muted-foreground">{customer.email}</span>}</span>
                        <span className="text-xs text-muted-foreground">{customer.totalVisits == null ? '' : `${customer.totalVisits} visits`}</span>
                      </span>
                      <span className="mt-2 block text-xs text-muted-foreground">
                        Last visit: {customer.lastVisit ? new Date(String(customer.lastVisit)).toLocaleDateString() : '—'}
                        {customer.lifetimeSpending != null ? ` · Spent ${money(customer.lifetimeSpending)}` : ''}
                      </span>
                      {customer.latestAppointment && <span className="mt-1 block text-xs text-muted-foreground">
                        Latest appointment: {formatBookingAppointmentDate(customer.latestAppointment)} · {formatBookingAppointmentTime(customer.latestAppointment)} · {text(customer.latestAppointment.bookingStatus || customer.latestAppointment.status)}
                      </span>}
                    </button>
                  ))}
                </div>
              )}
              {targetSalonId === '' && <p role="status" className="mt-3 text-sm text-amber-800">A salon location is required to search or create customers.</p>}
              {!billingStarted && <div className="mt-4 flex flex-wrap items-center gap-2 border-t pt-4">
                <Button type="button" variant="ghost" onClick={() => { setSelectedCustomer(null); setBillingStarted(true) }}><UserRound className="mr-2 h-4 w-4" />Continue as a walk-in</Button>
                {!permissionsLoading && canCreateCustomer && !customerSearch && <Button type="button" variant="outline" onClick={() => setCreateCustomerOpen(true)}>Add new customer</Button>}
              </div>}
            </CardContent>
          </Card>

          {selectedCustomer && (
            <section aria-label="Customer analytics" className="space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-primary">Billing customer</p>
                  <h2 className="mt-1 text-xl font-bold">{selectedCustomer.name}</h2>
                  <p className="text-sm text-muted-foreground">{selectedCustomer.mobile}{selectedCustomer.email ? ` · ${selectedCustomer.email}` : ''}</p>
                  <p className="mt-1 text-xs text-muted-foreground">Last visit: {lastVisit ? new Date(String(lastVisit)).toLocaleDateString() : selectedCustomer.lastVisit ? new Date(String(selectedCustomer.lastVisit)).toLocaleDateString() : '—'}</p>
                  {Object.keys(latestAppointment).length > 0 && <p className="mt-1 text-xs text-muted-foreground">
                    Latest appointment: {formatBookingAppointmentDate(latestAppointment)} · {formatBookingAppointmentTime(latestAppointment)} · {text(latestAppointment.bookingStatus || latestAppointment.status)}
                  </p>}
                </div>
                <div className="flex gap-2">
                  <Button type="button" variant="outline" onClick={() => setHistoryOpen(true)}><History className="mr-2 h-4 w-4" />View history</Button>
                  <Button type="button" variant="ghost" onClick={() => {
                    if (!window.confirm('Switching customers will clear the current draft bill. Continue?')) return
                    setSelectedCustomer(null)
                    setBillingStarted(false)
                  }}>Change customer</Button>
                </div>
              </div>
              <CustomerDetailsFields id={customerId} gender={customerGender} age={customerAge} address={customerProfileAddress} />
              <div className="grid gap-3 sm:grid-cols-3">
                {[
                  { label: 'Total visits', value: totalVisits, format: (value: unknown) => `${Number(value ?? 0).toLocaleString('en-IN')} visits` },
                  { label: 'Lifetime spending', value: lifetimeSpending, format: (value: unknown) => money(value) },
                  { label: 'Average bill value', value: averageBillValue, format: (value: unknown) => money(value) },
                ].map((metric) => (
                  <Card key={metric.label} className="shadow-sm">
                    <CardContent className="p-4 sm:p-5">
                      <p className="text-sm text-muted-foreground">{metric.label}</p>
                      {customerDetailsQuery.isLoading
                        ? <div role="status" className="mt-3 h-7 w-2/3 animate-pulse rounded bg-muted" />
                        : <p className="mt-2 text-2xl font-bold tracking-tight tabular-nums">{customerDetailsQuery.isError ? 'Unavailable' : metric.format(metric.value)}</p>}
                    </CardContent>
                  </Card>
                ))}
              </div>
              {customerDetailsQuery.isError && <p role="alert" className="text-sm text-destructive">Unable to load customer analytics. Billing can continue; retry by reopening this customer.</p>}
            </section>
          )}

          {billingStarted && <IndependentInvoiceForm key={selectedCustomer?.id || 'walk-in'} initialCustomer={selectedCustomer} />}
        </>
      )}

      {mode === 'booking' && canCreateFromBooking && (
        <>
      <Button variant="ghost" className="-ml-3" onClick={() => setMode('independent')}>
        <ArrowLeft className="mr-2 h-4 w-4" />Back to customer search
      </Button>
      {selectedCustomer && (
        <section className="space-y-3 rounded-xl border bg-card p-4 sm:p-5" aria-label="Selected customer">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><p className="text-xs font-semibold uppercase tracking-wide text-primary">Selected customer</p><h2 className="mt-1 text-lg font-bold">{selectedCustomer.name}</h2><p className="text-sm text-muted-foreground">{selectedCustomer.mobile}{selectedCustomer.email ? ` · ${selectedCustomer.email}` : ''}</p></div>
            <Button type="button" variant="outline" size="sm" onClick={() => setHistoryOpen(true)}><History className="mr-2 h-4 w-4" />View history</Button>
          </div>
          <CustomerDetailsFields id={customerId} gender={customerGender} age={customerAge} address={customerProfileAddress} />
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              { label: 'Total visits', value: totalVisits, format: (value: unknown) => `${Number(value ?? 0).toLocaleString('en-IN')} visits` },
              { label: 'Lifetime spending', value: lifetimeSpending, format: (value: unknown) => money(value) },
              { label: 'Average bill value', value: averageBillValue, format: (value: unknown) => money(value) },
            ].map((metric) => (
              <Card key={metric.label}><CardContent className="p-3 sm:p-4"><p className="text-xs text-muted-foreground">{metric.label}</p>{customerDetailsQuery.isLoading ? <div role="status" className="mt-2 h-6 w-2/3 animate-pulse rounded bg-muted" /> : <p className="mt-1 font-semibold tabular-nums">{customerDetailsQuery.isError ? 'Unavailable' : metric.format(metric.value)}</p>}</CardContent></Card>
            ))}
          </div>
        </section>
      )}
      {!selectedCustomer && <form className="flex flex-col gap-3 rounded-xl border bg-card p-4 sm:flex-row" onSubmit={handleSearch}>
        <Input
          aria-label="Booking number or customer search"
          placeholder="Enter booking number, customer name, or mobile"
          inputMode="text"
          value={searchValue}
          onChange={(event) => setSearchValue(event.target.value)}
        />
        <Button type="submit" disabled={!searchValue.trim() || searchQuery.isFetching}>
          <Search className="mr-2 h-4 w-4" />{searchQuery.isFetching ? 'Searching…' : 'Search Booking'}
        </Button>
      </form>}

      {searchQuery.isError && (
        <div role="alert" className="rounded-lg border border-destructive/40 p-5 text-sm text-destructive">
          {billingErrorMessage(searchQuery.error, 'Could not search eligible bookings. Check your connection and permissions, then try again.')}
          <Button className="ml-3" size="sm" variant="outline" onClick={() => void searchQuery.refetch()}>Retry</Button>
        </div>
      )}
      {customerBookingsQuery.isLoading && selectedCustomer && mode === 'booking' && <div role="status" className="rounded-lg border p-5 text-sm text-muted-foreground">Finding bookings for {selectedCustomer.name}…</div>}
      {customerBookingsQuery.isError && selectedCustomer && mode === 'booking' && (
        <div role="alert" className="rounded-lg border border-destructive/40 p-5 text-sm text-destructive">
          {billingErrorMessage(customerBookingsQuery.error, 'Could not load this customer’s bookings. Check your connection and try again.')}
          <Button className="ml-3" size="sm" variant="outline" onClick={() => void customerBookingsQuery.refetch()}>Retry</Button>
        </div>
      )}
      {searchQuery.isLoading && submittedSearch && <div role="status" className="rounded-lg border p-5 text-sm text-muted-foreground">Finding bookings…</div>}
      {searchQuery.isSuccess && !selectedCustomer && bookings.length === 0 && (
        <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
          <p>No booking was found. Search for a customer to review their bookings or create an independent bill.</p>
          <Button type="button" className="mt-3" variant="outline" onClick={() => setMode('independent')}>Create independent bill</Button>
        </div>
      )}
      {bookingRecordTotal > 1 && bookings.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-semibold">Select a booking</h2>
          <div className="grid gap-3 md:grid-cols-2">
            {bookings.map((booking) => {
              const bookingCustomer = record(booking.customer)
              const name = [bookingCustomer.firstName, bookingCustomer.lastName].filter(Boolean).join(' ') || text(bookingCustomer.name)
              const id = String(booking.id || booking.bookingId || '')
              const bookingServices = Array.isArray(booking.services) ? booking.services.map(record) : Array.isArray(booking.items) ? booking.items.map(record) : []
              const bookingStaff = record(booking.staff)
              const bookingStaffUser = record(bookingStaff.user)
              const assignedStaff = [bookingStaffUser.firstName, bookingStaffUser.lastName].filter(Boolean).join(' ') || text(bookingStaff.name)
              const status = String(booking.status || booking.bookingStatus || '—').toUpperCase()
              const total = booking.totalAmount ?? booking.totalPrice ?? booking.amount ?? booking.grandTotal
              const advance = booking.advancePaid ?? booking.advanceAmount ?? booking.amountPaid ?? booking.totalPaid
              return (
                <button
                  type="button"
                  key={id}
                  onClick={() => {
                    if (selectedId !== id) resetBookingDraft()
                    setSelectedId(id)
                  }}
                  className={`rounded-xl border p-4 text-left transition-colors ${selectedId === id ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'hover:border-primary/50 hover:bg-muted/50'}`}
                >
                  <span className="flex items-start justify-between gap-3">
                    <span><span className="block font-semibold">{text(booking.bookingNumber || booking.id)}</span><span className="mt-1 block text-sm text-muted-foreground">{name} · {text(bookingCustomer.mobile || bookingCustomer.phone)}</span></span>
                    <span className={`rounded-full px-2 py-1 text-[11px] font-medium ${status === 'DONE' || status === 'COMPLETED' ? 'bg-emerald-100 text-emerald-800' : status === 'CANCELLED' || status === 'NO_SHOW' ? 'bg-red-100 text-red-800' : 'bg-blue-100 text-blue-800'}`}>{status}</span>
                  </span>
                  <span className="mt-2 block text-xs text-muted-foreground">{formatBookingAppointmentDate(booking)} · {formatBookingAppointmentTime(booking)}{booking.branch ? ` · ${text(record(booking.branch).name)}` : ''}</span>
                  <span className="mt-2 block text-sm font-medium">{bookingServices.length ? bookingServices.map((service) => text(service.name || service.serviceName || record(service.service).name)).join(' · ') : 'Booking services'}</span>
                  <span className="mt-1 block text-xs text-muted-foreground">Staff: {assignedStaff}{total != null ? ` · Total ${money(total)}` : ''}{advance != null ? ` · Advance ${money(advance)}` : ''}</span>
                  <span className="mt-1 block text-[11px] text-muted-foreground">{selectedId === id ? 'Checking invoice status…' : 'Select to review this booking'}</span>
                </button>
              )
            })}
          </div>
          {bookingTotalPages > 1 && (
            <div className="flex items-center justify-between gap-3">
              <Button type="button" variant="outline" size="sm" disabled={bookingPage <= 1 || customerBookingsQuery.isFetching || searchQuery.isFetching} onClick={() => { resetBookingDraft(); setSelectedId(''); setBookingPage((page) => page - 1) }}>Previous</Button>
              <span className="text-sm text-muted-foreground">Page {bookingPage} of {bookingTotalPages} · {bookingRecordTotal} bookings</span>
              <Button type="button" variant="outline" size="sm" disabled={bookingPage >= bookingTotalPages || customerBookingsQuery.isFetching || searchQuery.isFetching} onClick={() => { resetBookingDraft(); setSelectedId(''); setBookingPage((page) => page + 1) }}>Next</Button>
            </div>
          )}
        </section>
      )}

      {selectedBooking && selectedBookingId && (
        <form className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)]" onSubmit={handleGenerate}>
          <section className="min-w-0 space-y-6 rounded-xl border bg-card p-5 sm:p-7">
            <div className="flex items-start justify-between gap-4 border-b pb-5">
              <div>
                <h2 className="text-xl font-semibold">{customerName}</h2>
                <p className="text-sm text-muted-foreground">{text(customer.mobile || customer.phone)} · {text(customer.email)}</p>
                <p className="text-sm text-muted-foreground">{customerAddress || 'Address not provided'}</p>
              </div>
              <CheckCircle2 className="h-6 w-6 shrink-0 text-emerald-600" aria-label="Booking found" />
            </div>

            <div>
              <h3 className="mb-3 font-semibold">Booking information</h3>
              <dl className="grid gap-4 sm:grid-cols-2">
                <Info label="Booking number" value={text(selectedBooking.bookingNumber || selectedBooking.id)} />
                <Info label="Booking date" value={selectedAppointmentDate} />
                <Info label="Booking time" value={selectedAppointmentTime} />
                <Info label="Booking status" value={bookingStatus || '—'} />
                <Info label="Booking total" value={bookingTotal == null ? '—' : money(bookingTotal)} />
                <Info label="Advance paid" value={bookingAdvance == null ? '—' : money(bookingAdvance)} />
                <Info label="Billing status" value={existingInvoice ? `Invoiced · ${existingInvoice.paymentStatus}` : 'Not invoiced'} />
                <Info label="Salon" value={text(salon.name)} />
                <Info label="Salon address" value={salonAddress || '—'} />
                <Info label="Salon GSTIN" value={text(salon.gstin || salon.gstNumber)} />
                <Info label="Professional" value={professionalName} />
              </dl>
            </div>

            <div>
              <h3 className="mb-3 font-semibold">Services from Existing Booking</h3>
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full min-w-[640px] text-left text-sm">
                  <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
                    <tr>{['Service', 'Category', 'Professional', 'Duration', 'Qty', 'Price', 'Total'].map((column) => <th key={column} className="px-3 py-3">{column}</th>)}</tr>
                  </thead>
                  <tbody className="divide-y">
                    {services.map((service, index) => {
                      const serviceRecord = record(service.service)
                      const serviceStaff = record(service.staff)
                      const serviceStaffUser = record(serviceStaff.user)
                      const serviceProfessional = [serviceStaffUser.firstName, serviceStaffUser.lastName].filter(Boolean).join(' ') || professionalName
                      const quantity = Number(service.quantity ?? 1)
                      const price = Number(service.price ?? service.unitPrice ?? 0)
                      const image = service.imageUrl || service.image || serviceRecord.imageUrl || serviceRecord.image
                      return (
                        <tr key={String(service.id || index)}>
                          <td className="px-3 py-3 font-medium"><span className="flex items-center gap-2">{typeof image === 'string' && image ? <img src={image} alt="" className="h-9 w-9 rounded object-cover" loading="lazy" onError={(event) => event.currentTarget.remove()} /> : null}{text(service.name || service.serviceName || serviceRecord.name)}</span></td>
                          <td className="px-3 py-3">{text(typeof service.category === 'string' ? service.category : record(service.category).name || service.categoryName || record(serviceRecord.category).name)}</td>
                          <td className="px-3 py-3">{text(service.professionalName || service.staffName || record(service.assignedStaff).name || serviceProfessional)}</td>
                          <td className="px-3 py-3">{valueText(service.duration || service.durationMinutes || serviceRecord.duration, '—')} min</td>
                          <td className="px-3 py-3">{quantity}</td>
                          <td className="px-3 py-3">{money(price)}</td>
                          <td className="px-3 py-3 font-medium">{money(service.amount ?? price * quantity)}</td>
                        </tr>
                      )
                    })}
                    {!services.length && <tr><td colSpan={7} className="p-6 text-center text-muted-foreground">No service details were returned by the booking API.</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>

            <div>
              <h3 className="mb-3 font-semibold">Invoice Products</h3>
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full min-w-[560px] text-left text-sm">
                  <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
                    <tr>{['Product', 'SKU', 'Qty', 'Price', 'Total'].map((column) => <th key={column} className="px-3 py-3">{column}</th>)}</tr>
                  </thead>
                  <tbody className="divide-y">
                    {products.map((product, index) => {
                      const image = product.imageUrl || product.image
                      const quantity = Number(product.quantity ?? 1)
                      const price = Number(product.unitPrice ?? product.price ?? 0)
                      return (
                        <tr key={String(product.invoiceItemId || product.id || product.productId || index)}>
                          <td className="px-3 py-3 font-medium"><span className="flex items-center gap-2">{typeof image === 'string' && image ? <img src={image} alt="" className="h-9 w-9 rounded object-cover" loading="lazy" onError={(event) => event.currentTarget.remove()} /> : null}{text(product.name || product.productName)}</span></td>
                          <td className="px-3 py-3">{text(product.sku)}</td>
                          <td className="px-3 py-3">{quantity}</td>
                          <td className="px-3 py-3">{money(price)}</td>
                          <td className="px-3 py-3 font-medium">{money(product.total ?? product.amount ?? price * quantity)}</td>
                        </tr>
                      )
                    })}
                    {!products.length && <tr><td colSpan={5} className="p-6 text-center text-muted-foreground">No product line items have been billed for this booking.</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>

            <section aria-label="Inventory used for booking" className="space-y-3">
              <h3 className="font-semibold">Inventory Usage</h3>
              {!inventoryUsageItems.length
                ? <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">No inventory usage has been recorded for this booking.</p>
                : <div className="overflow-x-auto rounded-lg border">
                  <table className="w-full min-w-[560px] text-left text-sm">
                    <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
                      <tr>{['Product', 'Variant', 'Service', 'Quantity', 'Stock quantity'].map((column) => <th key={column} className="px-3 py-3">{column}</th>)}</tr>
                    </thead>
                    <tbody className="divide-y">
                      {inventoryUsageItems.map((item, index) => (
                        <tr key={String(item.id || index)}>
                          <td className="px-3 py-3 font-medium">{text(item.productName)}</td>
                          <td className="px-3 py-3">{text(item.variantName || item.sku)}</td>
                          <td className="px-3 py-3">{text(item.serviceName || item.bookingServiceName)}</td>
                          <td className="px-3 py-3">{Number(item.quantity ?? 0)} {text(item.unit)}</td>
                          <td className="px-3 py-3">{Number(item.stockQuantity ?? 0)} {text(item.stockUnit)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>}
            </section>

            {(canBrowseServices || canBrowseInventory) && (
              <div className="space-y-5 border-t pt-5">
                <div>
                  <h3 className="font-semibold">Add services or products</h3>
                  <p className="mt-1 text-sm text-muted-foreground">Original booking services remain unchanged. Added items and stock are validated by the billing service.</p>
                </div>

                {canBrowseServices && (
                  <section className="space-y-3 rounded-lg border p-4">
                    <div>
                      <h4 className="font-medium">Additional services</h4>
                      <p className="mt-1 text-xs text-muted-foreground">Service prices are taken from the active salon catalog.</p>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(10rem,0.65fr)]">
                      <Input
                        aria-label="Search services to add"
                        placeholder="Search services"
                        value={serviceSearch}
                        onChange={(event) => { setServiceSearch(event.target.value); setServicePage(1) }}
                      />
                      <select
                        aria-label="Filter services by category"
                        className="h-10 rounded-md border bg-background px-3 text-sm"
                        value={serviceCategoryId}
                        onChange={(event) => { setServiceCategoryId(event.target.value); setServicePage(1) }}
                      >
                        <option value="">All service categories</option>
                        {(serviceCategoriesQuery.data || []).filter((category) => category.isActive).map((category) => (
                          <option key={category.id} value={category.id}>{category.name}</option>
                        ))}
                      </select>
                    </div>
                    {serviceCategoriesQuery.isError && <p role="status" className="text-xs text-amber-800">Categories could not be loaded; all services remain searchable.</p>}
                    {servicesQuery.isLoading || serviceQuerySearch !== serviceSearch.trim()
                      ? <p role="status" className="text-sm text-muted-foreground">Loading services…</p>
                      : servicesQuery.isError
                        ? <p role="alert" className="text-sm text-destructive">{billingErrorMessage(servicesQuery.error, 'Unable to load salon services.')} <Button type="button" size="sm" variant="link" className="h-auto p-0" onClick={() => void servicesQuery.refetch()}>Retry</Button></p>
                        : !serviceRows.length
                          ? <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">No active services match this search.</p>
                          : <div className="grid gap-2 sm:grid-cols-2">
                            {serviceRows.map((service) => {
                              const alreadyAdded = bookedServiceIds.has(service.id) || additionalServices.some((item) => item.serviceId === service.id)
                              return (
                                <div key={service.id} className="flex items-center justify-between gap-3 rounded-md border p-3">
                                  <div className="min-w-0">
                                    <p className="truncate text-sm font-medium">{service.name}</p>
                                    <p className="text-xs text-muted-foreground">{service.category?.name || 'Service'} · {service.baseDuration} min · {money(service.basePrice)}</p>
                                  </div>
                                  <Button type="button" size="sm" variant={alreadyAdded ? 'secondary' : 'outline'} disabled={alreadyAdded} onClick={() => addAdditionalService(service)}>
                                    <Plus className="mr-1 h-3.5 w-3.5" />{alreadyAdded ? 'Added' : 'Add'}
                                  </Button>
                                </div>
                              )
                            })}
                          </div>}
                    {Number(record(servicesQuery.data?.meta).pages ?? record(servicesQuery.data?.meta).totalPages ?? 1) > 1 && (
                      <div className="flex items-center justify-between">
                        <Button type="button" size="sm" variant="outline" disabled={servicePage <= 1 || servicesQuery.isFetching} onClick={() => setServicePage((page) => page - 1)}>Previous</Button>
                        <span className="text-xs text-muted-foreground">Page {servicePage} of {Number(record(servicesQuery.data?.meta).pages ?? record(servicesQuery.data?.meta).totalPages)}</span>
                        <Button type="button" size="sm" variant="outline" disabled={servicePage >= Number(record(servicesQuery.data?.meta).pages ?? record(servicesQuery.data?.meta).totalPages) || servicesQuery.isFetching} onClick={() => setServicePage((page) => page + 1)}>Next</Button>
                      </div>
                    )}
                    {additionalServices.map((item) => (
                      <div key={item.serviceId} className="grid items-end gap-2 rounded-md bg-muted/30 p-3 sm:grid-cols-[minmax(0,1fr)_5rem_7rem_7rem_auto]">
                        <div className="min-w-0"><p className="truncate text-sm font-medium">{item.name}</p><p className="text-xs text-muted-foreground">{item.category} · {money(item.unitPrice)} each</p></div>
                        <label className="space-y-1 text-xs"><span>Qty</span><Input type="number" min="1" max="10000" step="1" value={item.quantity} onChange={(event) => { invoiceKey.current = ''; setAdditionalServices((items) => items.map((entry) => entry.serviceId === item.serviceId ? { ...entry, quantity: Number(event.target.value) } : entry)) }} /></label>
                        <div className="text-sm font-medium">{money(item.unitPrice * item.quantity)}</div>
                        {canAdjustBilling && <label className="space-y-1 text-xs"><span>Discount</span><Input type="number" min="0" max={item.unitPrice * item.quantity} step="0.01" value={item.discountAmount || ''} onChange={(event) => { invoiceKey.current = ''; setAdditionalServices((items) => items.map((entry) => entry.serviceId === item.serviceId ? { ...entry, discountAmount: Number(event.target.value) } : entry)) }} /></label>}
                        <Button type="button" size="icon" variant="ghost" aria-label={`Remove ${item.name}`} onClick={() => { invoiceKey.current = ''; setAdditionalServices((items) => items.filter((entry) => entry.serviceId !== item.serviceId)) }}><Trash2 className="h-4 w-4" /></Button>
                      </div>
                    ))}
                  </section>
                )}

                {canBrowseInventory && (
                  <section className="space-y-3 rounded-lg border p-4">
                    <div>
                      <h4 className="font-medium">Additional products</h4>
                      <p className="mt-1 text-xs text-muted-foreground">Available stock and final selling prices are revalidated when the invoice is generated.</p>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(10rem,0.65fr)]">
                      <Input
                        aria-label="Search products to add"
                        placeholder="Search product, SKU, or barcode"
                        value={productSearch}
                        onChange={(event) => { setProductSearch(event.target.value); setProductPage(1) }}
                      />
                      <select
                        aria-label="Filter products by category"
                        className="h-10 rounded-md border bg-background px-3 text-sm"
                        value={productCategoryId}
                        onChange={(event) => { setProductCategoryId(event.target.value); setProductPage(1) }}
                      >
                        <option value="">All product categories</option>
                        {(productCategoriesQuery.data || []).filter((category) => category.isActive).map((category) => (
                          <option key={category.id} value={category.id}>{category.name}</option>
                        ))}
                      </select>
                    </div>
                    {productsQuery.isLoading || productQuerySearch !== productSearch.trim()
                      ? <p role="status" className="text-sm text-muted-foreground">Loading inventory…</p>
                      : productsQuery.isError
                        ? <p role="alert" className="text-sm text-destructive">{billingErrorMessage(productsQuery.error, 'Unable to load salon inventory.')} <Button type="button" size="sm" variant="link" className="h-auto p-0" onClick={() => void productsQuery.refetch()}>Retry</Button></p>
                        : !productRows.length
                          ? <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">No in-stock products match this search.</p>
                          : <div className="grid gap-2 sm:grid-cols-2">
                            {productRows.map((stock) => {
                              const product = stock.product || stock.variant?.product
                              const variant = stock.variant
                              if (!product || !variant?.id) return null
                              const availableUnits = Math.max(Number(stock.available ?? (stock.quantity - (stock.reservedQuantity ?? stock.reserved ?? 0))), 0)
                              const availableQuantity = Math.floor(availableUnits / Math.max(Number(variant.packageSize || 1), 1))
                              const listing = record(record(stock).vendorProduct)
                              const price = Number(listing.sellingPrice ?? variant.sellingPrice ?? 0)
                              const alreadyAdded = additionalProducts.some((item) => item.variantId === variant.id)
                              const image = product.images?.find((entry) => entry.isPrimary)?.url || product.images?.[0]?.url
                              return (
                                <div key={variant.id} className="flex items-center justify-between gap-3 rounded-md border p-3">
                                  {image ? <img src={image} alt="" className="h-10 w-10 rounded object-cover" loading="lazy" onError={(event) => event.currentTarget.remove()} /> : <Package className="h-5 w-5 shrink-0 text-muted-foreground" />}
                                  <div className="min-w-0 flex-1">
                                    <p className="truncate text-sm font-medium">{product.name}</p>
                                    <p className="truncate text-xs text-muted-foreground">SKU: {variant.sku || '—'} · Available: {availableQuantity} {variant.stockUnit || variant.baseUnit || 'Units'}</p>
                                    <p className="text-xs text-muted-foreground">{money(price)} each</p>
                                  </div>
                                  <Button type="button" size="sm" variant={alreadyAdded ? 'secondary' : 'outline'} disabled={alreadyAdded || availableQuantity < 1} onClick={() => addAdditionalProduct(stock)}>
                                    <Plus className="mr-1 h-3.5 w-3.5" />{alreadyAdded ? 'Added' : availableQuantity < 1 ? 'Out of stock' : 'Add'}
                                  </Button>
                                </div>
                              )
                            })}
                          </div>}
                    {productTotalPages > 1 && (
                      <div className="flex items-center justify-between">
                        <Button type="button" size="sm" variant="outline" disabled={productPage <= 1 || productsQuery.isFetching} onClick={() => setProductPage((page) => page - 1)}>Previous</Button>
                        <span className="text-xs text-muted-foreground">Page {productPage} of {productTotalPages}</span>
                        <Button type="button" size="sm" variant="outline" disabled={productPage >= productTotalPages || productsQuery.isFetching} onClick={() => setProductPage((page) => page + 1)}>Next</Button>
                      </div>
                    )}
                    {additionalProducts.map((item) => (
                      <div key={item.variantId} className="grid items-end gap-2 rounded-md bg-muted/30 p-3 sm:grid-cols-[minmax(0,1fr)_5rem_7rem_7rem_auto]">
                        <div className="min-w-0"><p className="truncate text-sm font-medium">{item.name}</p><p className="text-xs text-muted-foreground">SKU: {item.sku || '—'} · {money(item.unitPrice)} each · {item.availableQuantity} {item.unit} available</p></div>
                        <label className="space-y-1 text-xs"><span>Qty</span><Input type="number" min="1" max={Math.min(item.availableQuantity, 10000)} step="1" value={item.quantity} onChange={(event) => { invoiceKey.current = ''; setAdditionalProducts((items) => items.map((entry) => entry.variantId === item.variantId ? { ...entry, quantity: Number(event.target.value) } : entry)) }} /></label>
                        <div className="text-sm font-medium">{money(item.unitPrice * item.quantity)}</div>
                        {canAdjustBilling && <label className="space-y-1 text-xs"><span>Discount</span><Input type="number" min="0" max={item.unitPrice * item.quantity} step="0.01" value={item.discountAmount || ''} onChange={(event) => { invoiceKey.current = ''; setAdditionalProducts((items) => items.map((entry) => entry.variantId === item.variantId ? { ...entry, discountAmount: Number(event.target.value) } : entry)) }} /></label>}
                        <Button type="button" size="icon" variant="ghost" aria-label={`Remove ${item.name}`} onClick={() => { invoiceKey.current = ''; setAdditionalProducts((items) => items.filter((entry) => entry.variantId !== item.variantId)) }}><Trash2 className="h-4 w-4" /></Button>
                      </div>
                    ))}
                  </section>
                )}
              </div>
            )}
          </section>

          <aside className="h-fit space-y-4 rounded-xl border bg-card p-5 shadow-sm lg:sticky lg:top-6">
            <h2 className="font-semibold">Billing summary</h2>
            {bookingDetailsQuery.isLoading && <p role="status" className="text-sm text-muted-foreground">Loading booking and customer details…</p>}
            {bookingDetailsQuery.isError && <p role="alert" className="text-sm text-destructive">Unable to load invoice-ready booking details. <Button type="button" size="sm" variant="outline" onClick={() => void bookingDetailsQuery.refetch()}>Retry</Button></p>}
            {existingInvoice && (
              <div role="status" className="rounded-md border border-primary/30 bg-primary/5 p-3 text-sm">
                An invoice already exists for this booking: <strong>{existingInvoice.invoiceNumber}</strong> · {existingInvoice.paymentStatus}
                <Button className="mt-2 w-full" type="button" variant="outline" asChild><Link to={`/billing/invoices/${encodeURIComponent(existingInvoice.id)}`}>View existing invoice</Link></Button>
              </div>
            )}
            {existingInvoiceQuery.isError && <p role="alert" className="text-sm text-destructive">Unable to check whether this booking already has an invoice. <Button type="button" size="sm" variant="outline" onClick={() => void existingInvoiceQuery.refetch()}>Retry</Button></p>}
            <section className="space-y-2 rounded-lg border p-3 text-sm">
            <h3 className="font-semibold">Invoice estimate</h3>
            <div className="flex justify-between gap-3"><span>Original booking services</span><span>{money(originalBookingSubtotal)}</span></div>
            {additionalServices.length > 0 && <div className="flex justify-between gap-3"><span>Additional services</span><span>{money(additionalServiceSubtotal)}</span></div>}
            {additionalProducts.length > 0 && <div className="flex justify-between gap-3"><span>Additional products</span><span>{money(additionalProductSubtotal)}</span></div>}
            <div className="flex justify-between gap-3 border-t pt-2"><span>Subtotal</span><span>{money(invoiceSubtotal)}</span></div>
            {existingBookingDiscount > 0 && <div className="flex justify-between gap-3"><span>Booking discount</span><span>−{money(existingBookingDiscount)}</span></div>}
            {globalDiscountAmount + additionalLineDiscount > 0 && <div className="flex justify-between gap-3"><span>Additional discounts</span><span>−{money(globalDiscountAmount + additionalLineDiscount)}</span></div>}
            {appliedCoupon && serverPreviewReady && <div className="flex justify-between gap-3 text-emerald-700"><span>Coupon ({appliedCoupon.code})</span><span>−{money(Number(couponPreview?.discount || 0))}</span></div>}
            {applyGst && <div className="flex justify-between gap-3"><span>Service GST</span><span>{money(Number(couponPreview?.serviceGst ?? bookingTaxPreview.serviceGstAmount))}</span></div>}
            {applyGst && <div className="flex justify-between gap-3"><span>Product GST</span><span>{money(Number(couponPreview?.productGst ?? bookingTaxPreview.productGstAmount))}</span></div>}
            <div className="flex justify-between gap-3"><span>{serverPreviewReady ? 'GST total' : 'Estimated tax'}</span><span>{money(Number(couponPreview?.totalGst ?? bookingTaxPreview.totalTaxAmount))}</span></div>
            <div className="flex justify-between gap-3 border-t pt-2 font-semibold"><span>{serverPreviewReady ? 'Final total' : 'Estimated total'}</span><span>{money(displayedGrandTotal)}</span></div>
            <div className="flex justify-between gap-3 text-muted-foreground"><span>Booking advance paid</span><span>{money(bookingAdvance)}</span></div>
            <div className="flex justify-between gap-3 font-medium"><span>{serverPreviewReady ? 'Balance due' : 'Estimated balance due'}</span><span>{money(Math.max(0, displayedGrandTotal - Number(bookingAdvance || 0)))}</span></div>
            {couponPreviewPending && <p role="status" className="text-xs text-muted-foreground">Recalculating bill…</p>}
            {couponPreviewError && <p role="alert" className="text-xs text-destructive">{couponPreviewError}</p>}
            <p className="border-t pt-2 text-xs text-muted-foreground">{serverPreviewReady ? 'Totals and tax are calculated by the billing service.' : 'Estimate only. The billing service confirms final prices, discounts, tax, and balance.'}</p>
            </section>
            {canAdjustBilling && (
              <>
              <label className="block space-y-2 text-sm"><span>Additional invoice discount</span><Input type="number" min="0" max={invoiceSubtotal} step="0.01" value={discountAmount} onChange={(event) => { invoiceKey.current = ''; setDiscountAmount(event.target.value) }} /></label>
              </>
            )}
            {featureFlags.billingBookingCoupon && canApplyCoupon && (
              <section className="space-y-3 rounded-lg border p-3" aria-label="Coupon">
                <p className="text-sm font-semibold">Apply coupon</p>
                {appliedCoupon ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-emerald-200 bg-emerald-50 p-3">
                    <div>
                      <p className="text-sm font-semibold text-emerald-900">✓ {appliedCoupon.verified ? 'Applied Coupon' : 'Revalidation required'}: {appliedCoupon.code}</p>
                      <p className="text-xs text-emerald-800">Discount: {money(appliedCoupon.discount)}</p>
                    </div>
                    <Button type="button" size="sm" variant="outline" onClick={() => { invoiceKey.current = ''; setAppliedCoupon(null); setCouponCode(''); setCouponError(''); setCouponPreviewError(''); toast.success('Coupon removed.') }}>Remove coupon</Button>
                  </div>
                ) : null}
                <div className="flex gap-2">
                  <Input value={couponCode} onChange={(event) => { setCouponCode(event.target.value.toUpperCase()); setCouponError('') }} placeholder="Enter coupon code" />
                  <Button type="button" size="sm" variant="outline" disabled={!couponCode.trim() || couponPending || couponPreviewPending} onClick={async () => {
                    if (!couponCode.trim() || !selectedBookingId) return
                    setCouponPending(true)
                    setCouponError('')
                    try {
                      const result = await billingService.previewInvoice({
                        bookingId: selectedBookingId,
                        customerId: String(selectedBooking?.customerId || record(selectedBooking?.customer).id || ''),
                        branchId: couponBranchId,
                        subtotal: invoiceSubtotal,
                        ...(globalDiscountAmount > 0
                          ? { discountAmount: globalDiscountAmount }
                          : {}),
                        items: [
                          ...additionalServices.map((item) => ({
                            serviceId: item.serviceId,
                            quantity: item.quantity,
                            ...(canAdjustBilling && item.discountAmount > 0 ? { discountAmount: item.discountAmount } : {}),
                          })),
                          ...additionalProducts.map((item) => ({
                            variantId: item.variantId,
                            quantity: item.quantity,
                            ...(canAdjustBilling && item.discountAmount > 0 ? { discountAmount: item.discountAmount } : {}),
                          })),
                        ],
                        couponCode: couponCode.trim().toUpperCase(),
                        applyGst,
                        taxType: previewTaxType === 'INTER_STATE' ? 'IGST' : 'CGST_SGST',
                      })
                      const coupon = record(result.coupon)
                      if (typeof coupon.code !== 'string' || !coupon.code) {
                        throw new Error('The billing service did not confirm this coupon.')
                      }
                      setAppliedCoupon({
                        code: coupon.code,
                        discount: Number(result.discount || 0),
                        verified: true,
                      })
                      setCouponPreview(result)
                      setCouponPreviewError('')
                      toast.success(`Coupon applied. You saved ${money(Number(result.discount || 0))}.`)
                    } catch (error) {
                      setCouponError(billingErrorMessage(error, 'Coupon could not be applied.'))
                    } finally {
                      setCouponPending(false)
                    }
                  }}>{couponPending ? 'Applying…' : 'Apply'}</Button>
                </div>
                {couponError && <p role="alert" className="text-xs text-destructive">{couponError}</p>}
                <Button type="button" size="sm" variant="link" className="h-auto p-0" onClick={async () => {
                  try {
                    const offers = await billingService.getAvailableCoupons({
                      customerId: String(selectedBooking?.customerId || record(selectedBooking?.customer).id || '') || undefined,
                      branchId: couponBranchId,
                    })
                    const first = offers.find((offer) => offer.eligible !== false)
                    if (first?.code) {
                      setCouponCode(String(first.code).toUpperCase())
                      toast.success(`${String(first.code)} is available. Click Apply.`)
                    } else {
                      setCouponError('No active coupons available.')
                    }
                  } catch (error) {
                    setCouponError(billingErrorMessage(error, 'Unable to load available coupons.'))
                  }
                }}>View available coupons</Button>
              </section>
            )}
            <section className="space-y-3 rounded-lg border p-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold">GST Configuration</h3>
                  <p className="mt-1 text-xs text-muted-foreground">Final tax and invoice totals are confirmed by the billing service.</p>
                </div>
                <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${applyGst ? 'bg-emerald-100 text-emerald-800' : 'bg-muted text-muted-foreground'}`}>
                  {applyGst ? 'GST Applied' : 'GST Not Applied'}
                </span>
              </div>
              <label className="flex items-center justify-between gap-3 text-sm font-medium">
                <span>Apply GST</span>
                <input
                  type="checkbox"
                  checked={applyGst}
                  disabled={!canCreateInvoice || createMutation.isPending}
                  onChange={(event) => {
                    invoiceKey.current = ''
                    setGstChoice({ locationId: gstLocationId, enabled: event.target.checked })
                  }}
                  aria-label="Apply GST to this invoice"
                />
              </label>
              {applyGst && (
                <dl className="space-y-1 border-t pt-2 text-xs">
                  <div className="flex justify-between"><dt>Service taxable amount</dt><dd>{money(bookingTaxPreview.serviceTaxableAmount)}</dd></div>
                  <div className="flex justify-between"><dt>Product taxable amount</dt><dd>{money(bookingTaxPreview.productTaxableAmount)}</dd></div>
                  <div className="flex justify-between"><dt>Taxable amount (estimate)</dt><dd>{money(bookingTaxPreview.taxableAmount)}</dd></div>
                  <div className="flex justify-between"><dt>Service GST ({bookingTaxPreview.serviceGstRate}%)</dt><dd>{money(bookingTaxPreview.serviceGstAmount)}</dd></div>
                  <div className="flex justify-between"><dt>Product GST ({bookingTaxPreview.productGstRate}%)</dt><dd>{money(bookingTaxPreview.productGstAmount)}</dd></div>
                  {previewTaxType === 'INTRA_STATE' ? (
                    <>
                      <div className="flex justify-between"><dt>CGST ({bookingTaxPreview.cgstRate}%)</dt><dd>{money(bookingTaxPreview.cgstAmount)}</dd></div>
                      <div className="flex justify-between"><dt>SGST ({bookingTaxPreview.sgstRate}%)</dt><dd>{money(bookingTaxPreview.sgstAmount)}</dd></div>
                    </>
                  ) : <div className="flex justify-between"><dt>IGST ({bookingTaxPreview.igstRate}%)</dt><dd>{money(bookingTaxPreview.igstAmount)}</dd></div>}
                  <div className="flex justify-between font-medium"><dt>Estimated GST</dt><dd>{money(bookingTaxPreview.totalTaxAmount)}</dd></div>
                </dl>
              )}
              {!applyGst && <p className="text-xs text-muted-foreground">GST is off. Enable the checkbox to include GST in the bill total.</p>}
              {applyGst && <p className="text-xs text-muted-foreground">Service and product GST rates are loaded from the salon configuration. The backend confirms final invoice totals.</p>}
              {gstQuery.isLoading && <p role="status" className="text-xs text-muted-foreground">Loading salon tax configuration…</p>}
              {gstQuery.isError && <p role="alert" className="text-xs text-destructive">GST settings could not be loaded. The billing service will validate its configuration.</p>}
            </section>
            <p className="border-t pt-3 text-xs text-muted-foreground">The billing service confirms final tax, coupon discount, total, and balance. Collect payments from invoice details after bill generation.</p>
            <Button className="w-full py-6 text-base font-semibold" type="submit" disabled={!canCreateInvoice || permissionsLoading || !eligible || !validBookingDiscount || !validAdditionalServices || !validAdditionalProducts || createMutation.isPending || couponPending || couponPreviewPending || Boolean(couponPreviewError) || Boolean(appliedCoupon && !appliedCoupon.verified) || !services.length || Boolean(existingInvoice) || existingInvoiceQuery.isLoading || existingInvoiceQuery.isError || bookingDetailsQuery.isError || bookingDetailsQuery.isLoading}>
              {existingInvoice ? 'INVOICE ALREADY EXISTS' : createMutation.isPending ? 'Generating…' : 'GENERATE BILL'}
            </Button>
            {!eligible && <p role="alert" className="text-xs text-destructive">
              {invoiceGenerationReason === 'BOOKING_NOT_BILLABLE'
                ? 'Cancelled or no-show bookings cannot be invoiced.'
                : invoiceGenerationReason === 'INVOICE_ALREADY_EXISTS'
                  ? 'An invoice already exists for this booking.'
                  : bookingStatus === 'DONE' || bookingStatus === 'COMPLETED'
                    ? 'This booking is not yet eligible for invoicing.'
                    : 'Only completed bookings can be invoiced.'}
            </p>}
            <p className="text-xs text-muted-foreground">The billing API validates discounts, coupons, GST, and invoice totals.</p>
          </aside>
        </form>
      )}
        </>
      )}

      <Dialog open={createCustomerOpen} onOpenChange={setCreateCustomerOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Add a customer</DialogTitle>
            <DialogDescription>Create a customer profile and continue directly to billing.</DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); createCustomerMutation.mutate() }}>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1.5 text-sm"><span>First name *</span><Input required value={newCustomer.firstName} onChange={(event) => setNewCustomer({ ...newCustomer, firstName: event.target.value })} /></label>
              <label className="space-y-1.5 text-sm"><span>Last name</span><Input value={newCustomer.lastName} onChange={(event) => setNewCustomer({ ...newCustomer, lastName: event.target.value })} /></label>
            </div>
            <label className="block space-y-1.5 text-sm"><span>Mobile number *</span><Input required type="tel" value={newCustomer.phone} onChange={(event) => setNewCustomer({ ...newCustomer, phone: event.target.value })} /></label>
            <label className="block space-y-1.5 text-sm"><span>Email</span><Input type="email" value={newCustomer.email} onChange={(event) => setNewCustomer({ ...newCustomer, email: event.target.value })} /></label>
            <DialogFooter>
              <Button type="button" variant="outline" disabled={createCustomerMutation.isPending} onClick={() => setCreateCustomerOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={!canCreateCustomer || !targetSalonId || createCustomerMutation.isPending}>
                {createCustomerMutation.isPending ? 'Creating customer…' : 'Create and start bill'}
              </Button>
            </DialogFooter>
            {createCustomerMutation.isError && <p role="alert" className="text-sm text-destructive">{billingErrorMessage(createCustomerMutation.error, 'Unable to create customer. Try again.')}</p>}
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={historyOpen} onOpenChange={setHistoryOpen}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>Customer history</DialogTitle>
            <DialogDescription>{selectedCustomer?.name} · {selectedCustomer?.mobile}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              { label: 'Total visits', value: totalVisits, format: (value: unknown) => `${Number(value ?? 0).toLocaleString('en-IN')} visits` },
              { label: 'Lifetime spending', value: lifetimeSpending, format: (value: unknown) => money(value) },
              { label: 'Average bill value', value: averageBillValue, format: (value: unknown) => money(value) },
            ].map((metric) => (
              <Card key={metric.label}><CardContent className="p-4"><p className="text-xs text-muted-foreground">{metric.label}</p><p className="mt-1 font-semibold">{customerDetailsQuery.isLoading ? 'Loading…' : customerDetailsQuery.isError ? 'Unavailable' : metric.format(metric.value)}</p></CardContent></Card>
            ))}
          </div>
          <div className="max-h-[55vh] space-y-3 overflow-y-auto">
            <h3 className="font-semibold">Previous invoices</h3>
            {customerInvoicesQuery.isLoading && <div role="status" className="space-y-3">{Array.from({ length: 3 }, (_, index) => <div key={index} className="h-24 animate-pulse rounded-lg bg-muted" />)}</div>}
            {customerInvoicesQuery.isError && <p role="alert" className="rounded-lg border border-destructive/40 p-4 text-sm text-destructive">{billingErrorMessage(customerInvoicesQuery.error, 'Unable to load previous invoices.')}</p>}
            {customerInvoicesQuery.isSuccess && !historyInvoices.length && <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">No previous invoices. This is the customer’s first bill.</p>}
            {historyInvoices.map((invoice) => {
              const items = invoice.items || []
              const serviceItems = items.filter((item) => String(item.itemType || item.type || '').toUpperCase() !== 'PRODUCT')
              const productItems = items.filter((item) => String(item.itemType || item.type || '').toUpperCase() === 'PRODUCT')
              const staffNames = [...new Set(items.map((item) => {
                const itemStaff = record(item.staff)
                const user = record(itemStaff.user)
                return String(item.professionalName || itemStaff.name || [user.firstName, user.lastName].filter(Boolean).join(' '))
              }).filter(Boolean))]
              return (
                <article key={invoice.id} className="rounded-xl border p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div><p className="font-semibold">{invoice.invoiceNumber || 'Invoice'}</p><p className="text-xs text-muted-foreground">{new Date(invoice.invoiceDate).toLocaleString()}</p></div>
                    <div className="text-right"><p className="font-semibold">{money(invoice.grandTotal)}</p><span className="text-xs text-muted-foreground">{invoice.paymentStatus}</span></div>
                  </div>
                  <p className="mt-2 text-sm text-muted-foreground">
                    {serviceItems.length ? `Services: ${serviceItems.map((item) => item.name).join(', ')}` : 'No service details'}
                    {productItems.length ? ` · Products: ${productItems.map((item) => item.name).join(', ')}` : ''}
                  </p>
                  {!!staffNames.length && <p className="mt-1 text-xs text-muted-foreground">Staff: {staffNames.join(', ')}</p>}
                  <Button className="mt-3" size="sm" variant="outline" asChild><Link to={`/billing/invoices/${encodeURIComponent(invoice.id)}`}>View invoice and payment details</Link></Button>
                </article>
              )
            })}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function Info({ label, value }: { label: string; value: string }) {
  return <div><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 break-words text-sm font-medium">{value}</dd></div>
}

function CustomerDetailsFields({
  id,
  gender,
  age,
  address,
}: {
  id: string
  gender: string
  age: unknown
  address: string
}) {
  return (
    <dl className="grid gap-3 rounded-lg bg-muted/30 p-3 sm:grid-cols-2 lg:grid-cols-4">
      <Info label="Customer ID" value={id || '—'} />
      <Info label="Gender" value={gender} />
      <Info label="Age" value={age == null ? 'Not provided' : `${String(age)} years`} />
      <Info label="Address" value={address} />
    </dl>
  )
}

