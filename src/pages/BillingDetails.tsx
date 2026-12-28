import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Copy, Download, Image as ImageIcon, MessageCircle, Package, Plus, Printer, Search, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { PaginationControls } from '@/components/ui/pagination-controls'
import { usePermissionContext } from '@/components/PermissionGuard'
import { billingErrorMessage, billingService, normalizePaymentMethod } from '@/services/billing.service'
import type { InvoiceCreditNoteRecord, InvoiceRefundRecord, PaymentRecord } from '@/services/billing.service'
import { gstService } from '@/services/gst.service'
import { salonService, type Service as SalonService } from '@/services/service.service'
import { inventoryService } from '@/services/inventory.service'
import type { InventoryStock, ProductCategory } from '@/types/inventory'
import { staffService } from '@/services/staff.service'
import { buildBookingInvoiceHtml } from '@/utils/booking-invoice'
import { featureFlags } from '@/config/feature-flags'

const money = (value: unknown) => new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR', maximumFractionDigits: 2,
}).format(Number(value ?? 0))

const safeError = (error: unknown) => {
  const status = (error as { response?: { status?: number } })?.response?.status
  if (status === 403) return 'You do not have permission to view this invoice.'
  if (status === 404) return 'This invoice could not be found.'
  return 'Unable to load invoice information. Check your connection and try again.'
}

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}

const paymentRefundedAmount = (payment: PaymentRecord) =>
  (payment.refunds || [])
    .filter((refund) => String(refund.status || '').toUpperCase() !== 'FAILED')
    .reduce((total, refund) => total + Number(refund.amount || 0), 0)

const invoiceItemImage = (item: Record<string, unknown>) => {
  const product = record(item.product)
  const service = record(item.service)
  const images = Array.isArray(product.images) ? product.images : Array.isArray(service.images) ? service.images : []
  const firstImage = record(images[0])
  const value = item.imageUrl || item.image || product.imageUrl || service.imageUrl || firstImage.url
  return typeof value === 'string' ? value : undefined
}

const invoiceItemStaff = (item: Record<string, unknown>) => {
  if (typeof item.staffName === 'string' && item.staffName.trim()) return item.staffName
  const staff = record(item.staff)
  const user = record(staff.user)
  const name = [user.firstName, user.lastName].filter((part): part is string => typeof part === 'string' && Boolean(part.trim())).join(' ')
  return name || '—'
}

export default function BillingDetails() {
  const { id = '' } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { hasPermission, hasModuleAccess, isLoading: permissionsLoading } = usePermissionContext()
  const retryState = location.state as {
    paymentRetry?: { amount?: string; method?: string; reference?: string; notes?: string; message?: string; idempotencyKey?: string; uncertain?: boolean }
    paymentRetries?: Array<{ amount?: string; method?: string; reference?: string; notes?: string; message?: string; idempotencyKey?: string; uncertain?: boolean }>
  } | null
  const paymentRetries = retryState?.paymentRetries?.length
    ? retryState.paymentRetries
    : retryState?.paymentRetry ? [retryState.paymentRetry] : []
  const paymentRetry = paymentRetries[0]
  const canCollect = hasPermission('billing.payment.collect')
  const canRefund = hasPermission('billing.payment.refund')
  const canEditInvoice = hasPermission('billing.invoice.edit')
  const canApplyCoupon = hasPermission('billing.coupon.apply') || hasPermission('coupons.manage')
  const canRemoveCoupon = hasPermission('billing.coupon.remove') || hasPermission('coupons.manage')
  const canApplyDiscount = hasPermission('billing.discount.apply')
  const canAddInvoiceServices = canEditInvoice || hasPermission('billing.add_services')
  const canAddInvoiceProducts = canEditInvoice || hasPermission('billing.add_products')
  const canPrint = hasPermission('billing.invoice.print')
  const canDownload = hasPermission('billing.invoice.download')
  const [amount, setAmount] = useState(paymentRetry?.amount || '')
  const [method, setMethod] = useState(paymentRetry?.method || 'CASH')
  const [reference, setReference] = useState(paymentRetry?.reference || '')
  const [paymentNotes, setPaymentNotes] = useState(paymentRetry?.notes || '')
  const [couponInput, setCouponInput] = useState('')
  const [discountType, setDiscountType] = useState<'AMOUNT' | 'PERCENT'>('AMOUNT')
  const [discountInput, setDiscountInput] = useState('')
  const [discountReason, setDiscountReason] = useState('')
  const [onlineAmount, setOnlineAmount] = useState('')
  const [paymentRequestOpen, setPaymentRequestOpen] = useState(false)
  const [availableCouponsOpen, setAvailableCouponsOpen] = useState(false)
  const [paymentError, setPaymentError] = useState(paymentRetry?.message || '')
  const [paymentUncertain, setPaymentUncertain] = useState(Boolean(paymentRetry?.uncertain))
  const paymentKey = useRef(paymentRetry?.idempotencyKey || '')
  const gstRevisionKey = useRef('')
  const [gstChoice, setGstChoice] = useState<{ invoiceId: string; enabled: boolean } | null>(null)
  const [gstRevisionReason, setGstRevisionReason] = useState('')
  const [refundOpen, setRefundOpen] = useState(false)
  const [refundPaymentId, setRefundPaymentId] = useState('')
  const [refundAmount, setRefundAmount] = useState('')
  const [refundReason, setRefundReason] = useState('')
  const [refundResult, setRefundResult] = useState<InvoiceRefundRecord | null>(null)
  const [refundUncertain, setRefundUncertain] = useState(false)
  const [creditNoteOpen, setCreditNoteOpen] = useState(false)
  const [creditNoteReason, setCreditNoteReason] = useState('')
  const [creditNoteAmount, setCreditNoteAmount] = useState('')
  const [creditNoteQuantities, setCreditNoteQuantities] = useState<Record<string, string>>({})
  const [creditNoteResult, setCreditNoteResult] = useState<InvoiceCreditNoteRecord | null>(null)
  const [creditNoteUncertain, setCreditNoteUncertain] = useState(false)
  const refundKey = useRef('')
  const creditNoteKey = useRef('')
  const [upsellSearch, setUpsellSearch] = useState('')
  const [upsellCategory, setUpsellCategory] = useState('')
  const [servicePickerOpen, setServicePickerOpen] = useState(false)
  const [productPickerOpen, setProductPickerOpen] = useState(false)
  const [serviceSearch, setServiceSearch] = useState('')
  const [serviceQuerySearch, setServiceQuerySearch] = useState('')
  const [serviceCategoryId, setServiceCategoryId] = useState('')
  const [servicePage, setServicePage] = useState(1)
  const [selectedServices, setSelectedServices] = useState<Record<string, { quantity: string; staffId: string }>>({})
  const [productSearch, setProductSearch] = useState('')
  const [productQuerySearch, setProductQuerySearch] = useState('')
  const [productCategoryId, setProductCategoryId] = useState('')
  const [productPage, setProductPage] = useState(1)
  const [selectedProducts, setSelectedProducts] = useState<Record<string, { quantity: string; available: number }>>({})
  const serviceAddKey = useRef('')
  const productAddKey = useRef('')
  const query = useQuery({
    queryKey: ['billing-invoice', id],
    queryFn: ({ signal }) => billingService.getInvoice(id, signal),
    enabled: Boolean(id),
    retry: 1,
  })
  const invoice = query.data
  const hasCategoryTaxBreakdown = Boolean(invoice?.items?.some((item) => item.taxCategory === 'SERVICE' || item.taxCategory === 'PRODUCT'))
  const invoicePaymentsQuery = useQuery({
    queryKey: ['billing-invoice-payments', id],
    queryFn: ({ signal }) => billingService.getInvoicePayments(id, signal),
    enabled: Boolean(id && canRefund),
    retry: 1,
  })
  const gstLocationId = invoice?.branchId || invoice?.salonId
  const gstQuery = useQuery({
    queryKey: ['gst-config', gstLocationId],
    queryFn: () => gstService.getSalonGSTConfig(gstLocationId || ''),
    enabled: Boolean(gstLocationId),
    retry: 1,
  })
  const invoiceGstEnabled = invoice?.gstEnabled ?? invoice?.taxMode === 'GST'
  const gstEnabled = gstChoice?.invoiceId === id ? gstChoice.enabled : invoiceGstEnabled
  const gstDataConflict = Boolean(!invoiceGstEnabled && Number(invoice?.gst || 0) > 0)
  const gstConfiguredEnabled = Boolean(gstQuery.data?.isEnabled)
  const editableInvoiceStatus = invoice?.status === 'DRAFT' || invoice?.status === 'ISSUED'
  const canModifyInvoiceItems = Boolean(invoice && editableInvoiceStatus)
  const catalogSalonId = invoice?.salonId || invoice?.branchId
  useEffect(() => {
    const timer = window.setTimeout(() => setServiceQuerySearch(serviceSearch.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [serviceSearch])
  useEffect(() => {
    const timer = window.setTimeout(() => setProductQuerySearch(productSearch.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [productSearch])
  const serviceCatalogQuery = useQuery({
    queryKey: ['billing-invoice-service-catalog', catalogSalonId, invoice?.branchId, serviceQuerySearch, serviceCategoryId, servicePage],
    queryFn: () => salonService.getSalonServices(catalogSalonId || '', {
      page: servicePage,
      limit: 12,
      status: 'ACTIVE',
      search: serviceQuerySearch || undefined,
      categoryId: serviceCategoryId || undefined,
    }),
    enabled: Boolean(servicePickerOpen && catalogSalonId && canAddInvoiceServices),
    retry: 1,
  })
  const serviceCategoriesQuery = useQuery({
    queryKey: ['billing-invoice-service-categories', catalogSalonId],
    queryFn: () => salonService.getCategories(),
    enabled: Boolean(servicePickerOpen && catalogSalonId && canAddInvoiceServices),
    retry: 1,
  })
  const invoiceStaffQuery = useQuery({
    queryKey: ['billing-invoice-staff', catalogSalonId, invoice?.branchId],
    queryFn: ({ signal }) => staffService.getAllStaff(catalogSalonId, {
      branchId: invoice?.branchId,
      status: 'ACTIVE',
      page: 1,
      limit: 100,
    }, signal),
    enabled: Boolean(servicePickerOpen && catalogSalonId && canAddInvoiceServices),
    retry: 1,
  })
  const productCatalogQuery = useQuery({
    queryKey: ['billing-invoice-product-catalog', catalogSalonId, invoice?.branchId, productQuerySearch, productCategoryId, productPage],
    queryFn: ({ signal }) => inventoryService.getSalonStockPage({
      salonId: catalogSalonId || undefined,
      branchId: invoice?.branchId || undefined,
      search: productQuerySearch || undefined,
      categoryId: productCategoryId || undefined,
      page: productPage,
      limit: 12,
    }, signal),
    enabled: Boolean(productPickerOpen && catalogSalonId && canAddInvoiceProducts && hasModuleAccess('inventory')),
    retry: 1,
  })
  const productCategoriesQuery = useQuery({
    queryKey: ['billing-invoice-product-categories', catalogSalonId, invoice?.branchId],
    queryFn: () => inventoryService.getCategories({
      salonId: catalogSalonId || undefined,
      branchId: invoice?.branchId || undefined,
      isActive: true,
    }),
    enabled: Boolean(productPickerOpen && catalogSalonId && canAddInvoiceProducts && hasModuleAccess('inventory')),
    retry: 1,
  })
  const canChangeGstTreatment = Boolean(
    canEditInvoice
    && editableInvoiceStatus
    && !gstDataConflict
    && !gstQuery.isLoading
    && !gstQuery.isError
    && !gstQuery.isLoading
    && !gstQuery.isError,
  )
  const editableBookingInvoice = invoice?.source === 'BOOKING' && invoice.status === 'DRAFT' && Boolean(invoice.bookingId)
  const upsellQuery = useQuery({
    queryKey: ['billing-upsell-services', invoice?.bookingId],
    queryFn: ({ signal }) => billingService.getUpsellServices(invoice!.bookingId!, signal),
    enabled: Boolean(editableBookingInvoice && canEditInvoice),
    retry: 1,
  })
  const addUpsellMutation = useMutation({
    mutationFn: (serviceId: string) => billingService.addUpsellServices(id, serviceId),
    onSuccess: async (updated) => {
      toast.success('Service added to this bill.')
      queryClient.setQueryData(['billing-invoice', id], updated)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['billing-invoice', id] }),
        queryClient.invalidateQueries({ queryKey: ['billing-upsell-services', invoice?.bookingId] }),
        queryClient.invalidateQueries({ queryKey: ['billing-invoices'] }),
        queryClient.invalidateQueries({ queryKey: ['billing-dashboard-recent'] }),
      ])
    },
    onError: (error) => toast.error((error as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Unable to add this service to the bill.'),
  })
  const removeUpsellMutation = useMutation({
    mutationFn: (itemId: string) => billingService.removeUpsellService(id, itemId),
    onSuccess: async (updated) => {
      toast.success('Additional service removed from the bill.')
      queryClient.setQueryData(['billing-invoice', id], updated)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['billing-invoice', id] }),
        queryClient.invalidateQueries({ queryKey: ['billing-upsell-services', invoice?.bookingId] }),
        queryClient.invalidateQueries({ queryKey: ['billing-invoices'] }),
        queryClient.invalidateQueries({ queryKey: ['billing-dashboard-recent'] }),
      ])
    },
    onError: (error) => toast.error((error as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Unable to remove this service.'),
  })
  const addInvoiceServicesMutation = useMutation({
    mutationFn: (items: Array<{ serviceId: string; quantity: number; staffId?: string }>) => {
      if (!serviceAddKey.current) {
        serviceAddKey.current = globalThis.crypto?.randomUUID?.() || `invoice-services-${Date.now()}-${Math.random().toString(36).slice(2)}`
      }
      return billingService.addInvoiceServices(id, items, serviceAddKey.current)
    },
    onSuccess: async (updated) => {
      serviceAddKey.current = ''
      setSelectedServices({})
      setServicePickerOpen(false)
      queryClient.setQueryData(['billing-invoice', id], updated)
      toast.success('Services added to the invoice.')
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['billing-invoice', id] }),
        queryClient.invalidateQueries({ queryKey: ['billing-invoices'] }),
        queryClient.invalidateQueries({ queryKey: ['billing-dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['billing-dashboard-recent'] }),
        queryClient.invalidateQueries({ queryKey: ['billing-dashboard-recent'] }),
      ])
    },
    onError: (error) => toast.error(billingErrorMessage(error, 'Unable to add services to this invoice. Your selections are preserved.')),
  })
  const addInvoiceProductsMutation = useMutation({
    mutationFn: (items: Array<{ variantId: string; quantity: number }>) => {
      if (!productAddKey.current) {
        productAddKey.current = globalThis.crypto?.randomUUID?.() || `invoice-products-${Date.now()}-${Math.random().toString(36).slice(2)}`
      }
      return billingService.addInvoiceProducts(id, items, productAddKey.current)
    },
    onSuccess: async (updated) => {
      productAddKey.current = ''
      setSelectedProducts({})
      setProductPickerOpen(false)
      queryClient.setQueryData(['billing-invoice', id], updated)
      toast.success('Products added to the invoice.')
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['billing-invoice', id] }),
        queryClient.invalidateQueries({ queryKey: ['billing-invoices'] }),
        queryClient.invalidateQueries({ queryKey: ['billing-dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['billing-dashboard-recent'] }),
        queryClient.invalidateQueries({ queryKey: ['inventory-stock'] }),
        queryClient.invalidateQueries({ queryKey: ['inventory-low-stock'] }),
        queryClient.invalidateQueries({ queryKey: ['inventory-salon-stats'] }),
        queryClient.invalidateQueries({ queryKey: ['billing-invoice-product-catalog', catalogSalonId] }),
      ])
    },
    onError: (error) => toast.error(billingErrorMessage(error, 'Unable to add products to this invoice. Your selections are preserved.')),
  })
  const gstRevisionMutation = useMutation({
    mutationFn: () => {
      if (!invoice) throw new Error('Invoice details are not loaded.')
      if (!gstRevisionKey.current) {
        gstRevisionKey.current = globalThis.crypto?.randomUUID?.() || `gst-revision-${Date.now()}-${Math.random().toString(36).slice(2)}`
      }
      const gstinState = gstQuery.data?.gstin?.slice(0, 2)
      const supplyState = gstQuery.data?.placeOfSupplyStateCode || gstinState
      return billingService.updateInvoiceGST(id, {
        reason: gstRevisionReason.trim(),
        applyGst: gstEnabled,
        ...(gstEnabled ? {
          taxType: gstinState && supplyState && gstinState !== supplyState ? 'IGST' : 'CGST_SGST',
        } : {}),
        idempotencyKey: gstRevisionKey.current,
      })
    },
    onSuccess: async () => {
      gstRevisionKey.current = ''
      setGstChoice(null)
      setGstRevisionReason('')
      toast.success('GST configuration updated successfully.')
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['billing-invoice', id] }),
        queryClient.invalidateQueries({ queryKey: ['billing-invoices'] }),
        queryClient.invalidateQueries({ queryKey: ['billing-dashboard'] }),
      ])
    },
    onError: (error) => toast.error(billingErrorMessage(error, 'Unable to update GST for this invoice.')),
  })
  const paymentMutation = useMutation({
    mutationFn: () => {
      const paymentAmount = Number(amount)
      if (!Number.isFinite(paymentAmount) || paymentAmount <= 0 || paymentAmount > due) {
        throw new Error(paymentAmount > due
          ? 'Payment amount exceeds the remaining balance.'
          : 'Please enter a valid payment amount.')
      }
      if (!method.trim()) throw new Error('Please select a payment method.')
      if (!paymentKey.current) {
        paymentKey.current = globalThis.crypto?.randomUUID?.() || `payment-${Date.now()}-${Math.random().toString(36).slice(2)}`
      }
      return billingService.addPayment(id, {
        amount: paymentAmount,
        method: normalizePaymentMethod(method),
        referenceNumber: reference.trim() || undefined,
        notes: paymentNotes.trim() || undefined,
        idempotencyKey: paymentKey.current,
      })
    },
    onSuccess: async (result) => {
      queryClient.setQueryData(['billing-invoice', id], result.invoice)
      toast.success('Payment recorded successfully!')
      await queryClient.invalidateQueries({ queryKey: ['billing-invoice', id] })
      await queryClient.invalidateQueries({ queryKey: ['billing-invoices'] })
      await queryClient.invalidateQueries({ queryKey: ['billing-dashboard'] })
      await queryClient.invalidateQueries({ queryKey: ['billing-dashboard-recent'] })
      if (paymentRetries.length > 1) {
        const nextRetry = paymentRetries[1]
        setAmount(nextRetry.amount || '')
        setMethod(nextRetry.method || 'CASH')
        setReference(nextRetry.reference || '')
        setPaymentNotes(nextRetry.notes || '')
        setPaymentError(nextRetry.message || '')
        setPaymentUncertain(Boolean(nextRetry.uncertain))
        paymentKey.current = nextRetry.idempotencyKey || ''
        navigate(location.pathname, { replace: true, state: { paymentRetries: paymentRetries.slice(1) } })
      } else if (paymentRetries.length) {
        paymentKey.current = ''
        setAmount('')
        setReference('')
        setPaymentNotes('')
        setPaymentError('')
        setPaymentUncertain(false)
        navigate(location.pathname, { replace: true, state: null })
      } else {
        paymentKey.current = ''
        setAmount('')
        setReference('')
        setPaymentNotes('')
        setPaymentError('')
        setPaymentUncertain(false)
      }
    },
    onError: (error) => {
      const status = (error as { response?: { status?: number } })?.response?.status
      const message = billingErrorMessage(error, status === 403
        ? 'You do not have permission to collect payments.'
        : 'Payment could not be recorded. Review the amount and try again.')
      setPaymentError(message)
      setPaymentUncertain(!status || status >= 500)
      toast.error(message)
    },
  })
  const applyCouponMutation = useMutation({
    mutationFn: () => billingService.applyCoupon(id, couponInput, `Applied at billing by ${String(customerName || 'staff')}`),
    onSuccess: async (updatedInvoice) => {
      queryClient.setQueryData(['billing-invoice', id], updatedInvoice)
      setCouponInput('')
      toast.success(`Coupon ${updatedInvoice.couponCode || 'applied'} applied successfully.`)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['billing-invoice', id] }),
        queryClient.invalidateQueries({ queryKey: ['billing-invoices'] }),
        queryClient.invalidateQueries({ queryKey: ['billing-dashboard'] }),
      ])
    },
    onError: (error) => toast.error(billingErrorMessage(error, 'Unable to apply coupon.')),
  })
  const removeCouponMutation = useMutation({
    mutationFn: () => billingService.removeCoupon(id, `Removed at billing by ${String(customerName || 'staff')}`),
    onSuccess: async (updatedInvoice) => {
      queryClient.setQueryData(['billing-invoice', id], updatedInvoice)
      toast.success('Coupon removed.')
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['billing-invoice', id] }),
        queryClient.invalidateQueries({ queryKey: ['billing-invoices'] }),
      ])
    },
    onError: (error) => toast.error(billingErrorMessage(error, 'Unable to remove coupon.')),
  })
  const reviseDiscountMutation = useMutation({
    mutationFn: () => {
      const value = Number(discountInput || 0)
      if (value > 0 && !discountReason.trim()) throw new Error('DISCOUNT_REASON_REQUIRED')
      const key = globalThis.crypto?.randomUUID?.() || `discount-${Date.now()}`
      return billingService.reviseInvoice(id, {
        reason: 'Discount updated',
        discountReason: discountReason.trim() || undefined,
        ...(discountType === 'PERCENT'
          ? { discountPercent: value > 0 ? value : null }
          : { discountAmount: value > 0 ? value : null }),
        idempotencyKey: key,
      })
    },
    onSuccess: async (updatedInvoice) => {
      queryClient.setQueryData(['billing-invoice', id], updatedInvoice)
      toast.success('Discount updated.')
      await queryClient.invalidateQueries({ queryKey: ['billing-invoice', id] })
    },
    onError: (error) => toast.error(error instanceof Error && error.message === 'DISCOUNT_REASON_REQUIRED'
      ? 'Please add a reason for the discount.'
      : billingErrorMessage(error, 'Unable to update discount.')),
  })
  const customer = invoice?.customer
  const customerName = customer?.name || [customer?.firstName, customer?.lastName].filter(Boolean).join(' ') || 'Customer'
  const due = Number(invoice?.balance ?? 0)
  const paymentRequestsQuery = useQuery({
    queryKey: ['invoice-payment-requests', id],
    queryFn: () => billingService.listInvoicePaymentRequests(id),
    enabled: Boolean(id && featureFlags.paymentRequests && due > 0 && canCollect),
  })
  const availableCouponsQuery = useQuery({
    queryKey: ['billing-available-coupons', id, invoice?.customer],
    queryFn: () => billingService.getAvailableCoupons({ billId: id, branchId: invoice?.branchId || undefined }),
    enabled: Boolean(id && availableCouponsOpen && featureFlags.billingBookingCoupon),
  })
  const createPaymentRequestMutation = useMutation({
    mutationFn: (type: 'PAYMENT_LINK' | 'UPI_QR') => {
      const value = Number(onlineAmount || due)
      if (!Number.isFinite(value) || value <= 0 || value > due) throw new Error('AMOUNT_EXCEEDS_BALANCE')
      return billingService.createInvoicePaymentRequest(id, { type, amount: value, sendVia: type === 'PAYMENT_LINK' ? 'WHATSAPP' : 'NONE' })
    },
    onSuccess: async (result) => {
      toast.success(result.request.type === 'PAYMENT_LINK' ? 'Payment link created.' : 'UPI QR created.')
      setPaymentRequestOpen(true)
      await queryClient.invalidateQueries({ queryKey: ['invoice-payment-requests', id] })
    },
    onError: (error) => toast.error(error instanceof Error && error.message === 'AMOUNT_EXCEEDS_BALANCE'
      ? 'Amount is more than the balance due.'
      : billingErrorMessage(error, 'Unable to create the payment request.')),
  })
  const serviceInvoiceItems = (invoice?.items || []).filter((item) => String(item.itemType || item.type || '').toUpperCase() !== 'PRODUCT')
  const productInvoiceItems = (invoice?.items || []).filter((item) => String(item.itemType || item.type || '').toUpperCase() === 'PRODUCT')
  const refundablePayments = (invoicePaymentsQuery.data || []).map((payment) => ({
    payment,
    refundableAmount: Math.max(0, Number(payment.amount || 0) - paymentRefundedAmount(payment)),
  })).filter(({ payment, refundableAmount }) =>
    ['COMPLETED', 'REFUNDED'].includes(String(payment.status || '').toUpperCase()) && refundableAmount > 0,
  )
  const selectedRefundPayment = refundablePayments.find(({ payment }) => payment.id === refundPaymentId)
  const selectedCreditItems = Object.entries(creditNoteQuantities)
    .filter(([, quantity]) => Number(quantity) > 0)
    .map(([invoiceItemId, quantity]) => ({ invoiceItemId, quantity: Number(quantity) }))
  const priorCreditQuantities = (invoice?.creditNotes || []).reduce<Record<string, number>>((totals, note) => {
    for (const item of note.itemSnapshot || []) {
      totals[item.invoiceItemId] = (totals[item.invoiceItemId] || 0) + Number(item.quantity || 0)
    }
    return totals
  }, {})
  const refundMutation = useMutation({
    mutationFn: () => {
      const selected = refundablePayments.find(({ payment }) => payment.id === refundPaymentId)
      const requestedAmount = Number(refundAmount)
      if (!selected) throw new Error('Select a payment with a refundable balance.')
      if (!Number.isFinite(requestedAmount) || requestedAmount <= 0 || requestedAmount > selected.refundableAmount) {
        throw new Error('Refund amount must be positive and cannot exceed the remaining refundable payment.')
      }
      if (refundReason.trim().length < 3) throw new Error('Enter a refund reason (at least 3 characters).')
      if (!refundKey.current) {
        refundKey.current = globalThis.crypto?.randomUUID?.() || `refund-${Date.now()}-${Math.random().toString(36).slice(2)}`
      }
      return billingService.refundInvoicePayment(id, {
        paymentId: refundPaymentId,
        amount: requestedAmount,
        reason: refundReason.trim(),
        idempotencyKey: refundKey.current,
      })
    },
    onSuccess: async (result) => {
      refundKey.current = ''
      setRefundUncertain(false)
      setRefundResult(result)
      setRefundOpen(false)
      toast.success(String(result.status || '').toUpperCase() === 'PROCESSED'
        ? 'Refund processed successfully.'
        : 'Refund request submitted. Check the refund status for completion.')
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['billing-invoice', id] }),
        queryClient.invalidateQueries({ queryKey: ['billing-invoice-payments', id] }),
        queryClient.invalidateQueries({ queryKey: ['billing-invoices'] }),
        queryClient.invalidateQueries({ queryKey: ['billing-dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['billing-dashboard-recent'] }),
      ])
    },
    onError: (error) => {
      const status = (error as { response?: { status?: number } })?.response?.status
      setRefundUncertain(!status || status >= 500)
      toast.error(billingErrorMessage(error, 'Refund could not be processed. Your entries are preserved.'))
    },
  })
  const creditNoteMutation = useMutation({
    mutationFn: () => {
      if (creditNoteReason.trim().length < 3) throw new Error('Enter a credit note reason (at least 3 characters).')
      if (!selectedCreditItems.length && (!Number.isFinite(Number(creditNoteAmount)) || Number(creditNoteAmount) <= 0)) {
        throw new Error('Enter a credit amount or select invoice items and quantities.')
      }
      if (!creditNoteKey.current) {
        creditNoteKey.current = globalThis.crypto?.randomUUID?.() || `credit-note-${Date.now()}-${Math.random().toString(36).slice(2)}`
      }
      return billingService.createInvoiceCreditNote(id, {
        reason: creditNoteReason.trim(),
        ...(selectedCreditItems.length ? { items: selectedCreditItems } : { amount: Number(creditNoteAmount) }),
        idempotencyKey: creditNoteKey.current,
      })
    },
    onSuccess: async (result) => {
      creditNoteKey.current = ''
      setCreditNoteUncertain(false)
      setCreditNoteResult(result)
      setCreditNoteOpen(false)
      toast.success('Credit note issued successfully.')
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['billing-invoice', id] }),
        queryClient.invalidateQueries({ queryKey: ['billing-invoices'] }),
        queryClient.invalidateQueries({ queryKey: ['billing-dashboard-recent'] }),
      ])
    },
    onError: (error) => {
      const status = (error as { response?: { status?: number } })?.response?.status
      setCreditNoteUncertain(!status || status >= 500)
      toast.error(billingErrorMessage(error, 'Credit note could not be issued. Your entries are preserved.'))
    },
  })
  const printInvoice = () => {
    if (!invoice) return
    const printWindow = window.open('', '_blank', 'width=900,height=700')
    if (!printWindow) {
      toast.error('Allow pop-ups to print this invoice.')
      return
    }
    printWindow.document.write(buildBookingInvoiceHtml(invoice))
    printWindow.document.close()
    window.setTimeout(() => printWindow.print(), 250)
  }
  const shareOnWhatsApp = () => {
    if (!invoice) return
    const phone = String(customer?.mobile || customer?.phone || '').replace(/\D/g, '')
    if (!phone) {
      toast.error('Add a customer mobile number before sharing this invoice.')
      return
    }
    const whatsappPhone = phone.length === 10 ? `91${phone}` : phone
    const message = [
      `Hello ${customerName},`,
      '',
      'Thank you for visiting our salon!',
      `Your invoice ${invoice.invoiceNumber || ''} has been generated.`,
      `Total amount: ${money(invoice.grandTotal)}`,
      `Amount paid: ${money(invoice.paidAmount)}`,
      `Outstanding: ${money(invoice.balance)}`,
      '',
      'Please contact the salon if you need a copy of the invoice.',
    ].join('\n')
    const target = `https://wa.me/${whatsappPhone}?text=${encodeURIComponent(message)}`
    const opened = window.open(target, '_blank', 'noopener,noreferrer')
    if (!opened) toast.error('Allow pop-ups to open WhatsApp.')
  }
  const copyInvoiceDetails = async () => {
    if (!invoice) return
    const details = [
      `Invoice: ${invoice.invoiceNumber || invoice.id}`,
      `Customer: ${customerName}`,
      `Date: ${new Date(invoice.invoiceDate).toLocaleString()}`,
      `Total: ${money(invoice.grandTotal)}`,
      `Paid: ${money(invoice.paidAmount)}`,
      `Outstanding: ${money(invoice.balance)}`,
      `Payment status: ${statusLabel(invoice.paymentStatus)}`,
    ].join('\n')
    try {
      await navigator.clipboard.writeText(details)
      toast.success('Invoice details copied.')
    } catch {
      toast.error('Unable to copy invoice details. Check clipboard permissions.')
    }
  }
  const downloadInvoice = async () => {
    if (!invoice) return
    try {
      const blob = await billingService.downloadInvoice(invoice.id)
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `${invoice.invoiceNumber || invoice.id}.pdf`
      link.click()
      URL.revokeObjectURL(url)
    } catch (error) {
      const status = (error as { response?: { status?: number } })?.response?.status
      toast.error(status === 403 ? 'You do not have permission to download invoices.' : 'Unable to download this invoice.')
    }
  }
  const upsellServices = (upsellQuery.data || []).filter((service) => {
    const searchMatches = `${service.name} ${service.category || ''} ${service.description || ''}`.toLowerCase().includes(upsellSearch.trim().toLowerCase())
    if (!searchMatches) return false
    if (!upsellCategory) return true
    const category = (service.category || '').toLowerCase()
    if (upsellCategory === 'Other') return !['hair', 'skin', 'facial', 'massage', 'grooming'].some((known) => category.includes(known))
    return category.includes(upsellCategory.toLowerCase())
  })
  const serviceOptions = serviceCatalogQuery.data?.data || []
  const serviceCategories = serviceCategoriesQuery.data || []
  const serviceStaffOptions = invoiceStaffQuery.data || []
  const productOptions = productCatalogQuery.data?.data || []
  const productCategories = productCategoriesQuery.data || []
  const selectedServiceItems = Object.entries(selectedServices)
    .map(([serviceId, selection]) => ({
      serviceId,
      quantity: Number(selection.quantity),
      ...(selection.staffId ? { staffId: selection.staffId } : {}),
    }))
    .filter((item) => Number.isInteger(item.quantity) && item.quantity > 0 && item.quantity <= 10000)
  const hasInvalidServiceQuantity = Object.values(selectedServices).some((selection) =>
    !Number.isInteger(Number(selection.quantity))
    || Number(selection.quantity) < 1
    || Number(selection.quantity) > 10000,
  )
  const selectedProductItems = Object.entries(selectedProducts)
    .map(([variantId, selection]) => ({ variantId, quantity: Number(selection.quantity), available: selection.available }))
    .filter((item) => Number.isInteger(item.quantity) && item.quantity > 0 && item.quantity <= item.available)
    .map(({ variantId, quantity }) => ({ variantId, quantity }))
  const hasInvalidProductQuantity = Object.values(selectedProducts).some((selection) =>
    !Number.isInteger(Number(selection.quantity))
    || Number(selection.quantity) < 1
    || Number(selection.quantity) > selection.available,
  )
  const productPages = productCatalogQuery.data?.meta.pages || 1

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" className="-ml-3" onClick={() => navigate('/billing/invoices')}><ArrowLeft className="mr-2 h-4 w-4" />Invoices</Button>
        <div className="flex flex-wrap justify-end gap-2">
          {!permissionsLoading && canPrint && <Button variant="outline" onClick={printInvoice}><Printer className="mr-2 h-4 w-4" />Print</Button>}
          {!permissionsLoading && canDownload && <Button variant="outline" onClick={() => void downloadInvoice()}><Download className="mr-2 h-4 w-4" />Download PDF</Button>}
          <Button variant="outline" onClick={shareOnWhatsApp}><MessageCircle className="mr-2 h-4 w-4" />WhatsApp</Button>
          <Button variant="outline" onClick={() => void copyInvoiceDetails()}><Copy className="mr-2 h-4 w-4" />Copy details</Button>
          {!permissionsLoading && canPrint && <Button variant="outline" asChild><Link to={`/billing/invoices/${encodeURIComponent(id)}/print`}>Preview invoice</Link></Button>}
        </div>
      </div>
      {query.isLoading && <div role="status" className="rounded-lg border p-8 text-center text-muted-foreground">Loading invoice…</div>}
      {query.isError && <div role="alert" className="rounded-lg border border-destructive/40 p-6 text-sm text-destructive">{safeError(query.error)} <Button className="ml-3" size="sm" variant="outline" onClick={() => void query.refetch()}>Retry</Button></div>}
      {invoice && (
        <>
          <header>
            <p className="text-sm font-medium text-primary">Invoice {invoice.invoiceNumber}</p>
            <h1 className="mt-1 text-3xl font-bold tracking-tight">Invoice details</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Issued {new Date(invoice.invoiceDate).toLocaleString()}
              {invoice.bookingNumber || invoice.bookingId ? ` · Booking ${invoice.bookingNumber || invoice.bookingId}` : ' · Independent invoice'}
            </p>
            <span className={`mt-3 inline-flex rounded-full px-3 py-1 text-sm font-medium ${gstDataConflict ? 'bg-amber-100 text-amber-900' : invoiceGstEnabled ? 'bg-emerald-100 text-emerald-800' : 'bg-muted text-muted-foreground'}`}>
              {gstDataConflict ? 'GST status needs review' : invoiceGstEnabled ? 'GST Applied' : 'GST Not Applied'}
            </span>
          </header>
          {gstDataConflict && (
            <p role="alert" className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
              This invoice is marked as GST-free but includes a recorded GST amount of {money(invoice.gst)}. GST changes and financial adjustments are locked until the invoice tax data is reconciled.
            </p>
          )}
          <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
            <section className="min-w-0 space-y-6 rounded-xl border bg-card p-5 sm:p-7">
              <div className="flex flex-wrap justify-between gap-4 border-b pb-5">
                <div><h2 className="text-xl font-semibold">{customerName}</h2><p className="text-sm text-muted-foreground">{customer?.mobile || customer?.phone || 'No mobile recorded'}</p></div>
                <span className={`h-fit rounded-full px-3 py-1 text-sm font-medium ${statusClasses(invoice.paymentStatus)}`}>{statusLabel(invoice.paymentStatus)}</span>
              </div>
              {invoice.customerGstin && (
                <section className="rounded-lg border bg-muted/20 p-4">
                  <h3 className="font-semibold">Customer GST Details</h3>
                  <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
                    <div><dt className="text-muted-foreground">GSTIN</dt><dd className="font-mono">{invoice.customerGstin}</dd></div>
                    <div><dt className="text-muted-foreground">Business name</dt><dd>{invoice.customerBusinessName || '—'}</dd></div>
                    <div className="sm:col-span-2"><dt className="text-muted-foreground">Business address</dt><dd>{invoice.customerGstAddress || '—'}</dd></div>
                  </dl>
                </section>
              )}
                {refundResult && (
                  <div role="status" className="space-y-1 rounded-lg border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-900">
                    <p className="font-semibold">{String(refundResult.status || '').toUpperCase() === 'PROCESSED' ? 'Refund processed successfully.' : 'Refund request submitted.'}</p>
                    <p>Refund ID: {refundResult.id} · Amount: {money(refundResult.amount)}</p>
                    <p>Tax adjustment: {money(refundResult.totalTaxAdjustment)} · Invoice status: {statusLabel(invoice.paymentStatus)}</p>
                    {refundResult.refundReference && <p>Refund reference: {refundResult.refundReference}</p>}
                  </div>
                )}
                {creditNoteResult && (
                  <div role="status" className="space-y-1 rounded-lg border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-900">
                    <p className="font-semibold">Credit note issued successfully.</p>
                    <p>{creditNoteResult.creditNoteNumber} · Credit amount: {money(creditNoteResult.amount)}</p>
                    <p>GST adjustment: {money(creditNoteResult.totalGst)}</p>
                  </div>
                )}
              {invoice.salon && (
                <div className="border-b pb-5 text-sm text-muted-foreground">
                  <p className="font-semibold text-foreground">{invoice.salon.name || 'Salon'}</p>
                  {typeof invoice.salon.address === 'string' && <p>{invoice.salon.address}</p>}
                  <p>{[invoice.salon.phone, invoice.salon.email, invoice.salon.gstin].filter(Boolean).join(' · ')}</p>
                </div>
              )}
              <dl className="grid gap-4 sm:grid-cols-3">
                <Metric label="Subtotal" amount={invoice.subtotal} />
                <Metric label="Discount" amount={invoice.discount} />
                <Metric label="Coupon" amount={invoice.couponDiscount} />
                {gstEnabled && hasCategoryTaxBreakdown && <Metric label="Service subtotal" amount={Number(invoice.serviceTaxableAmount || 0)} />}
                {gstEnabled && hasCategoryTaxBreakdown && <Metric label={`Service GST (${Number(invoice.serviceGstRate || 0)}%)`} amount={Number(invoice.serviceGst || 0)} />}
                {gstEnabled && hasCategoryTaxBreakdown && <Metric label="Retail product subtotal" amount={Number(invoice.productTaxableAmount || 0)} />}
                {gstEnabled && hasCategoryTaxBreakdown && <Metric label={`Product GST (${Number(invoice.productGstRate || 0)}%)`} amount={Number(invoice.productGst || 0)} />}
                <Metric label="Taxable amount" amount={invoice.taxableAmount} />
                {Number(invoice.igstAmount) > 0 || String(invoice.taxType || '').toUpperCase() === 'IGST'
                  ? <Metric label="IGST" amount={invoice.igstAmount} />
                  : (Number(invoice.cgstAmount) > 0 || Number(invoice.sgstAmount) > 0 || String(invoice.taxType || '').toUpperCase() === 'CGST_SGST') && (
                    <>
                      <Metric label="CGST" amount={invoice.cgstAmount} />
                      <Metric label="SGST" amount={invoice.sgstAmount} />
                    </>
                  )}
                <Metric label="Total GST" amount={invoice.gst} />
                <Metric label="Grand total" amount={invoice.grandTotal} />
                <Metric label="Paid" amount={invoice.paidAmount} />
                <Metric label="Balance due" amount={invoice.balance} />
              </dl>
              {(Number(invoice.discount) > 0 || invoice.couponCode) && (
                <p className="text-sm text-muted-foreground">
                  {Number(invoice.discount) > 0 && <>Discount{Number(invoice.discountPercent) > 0 ? ` (${invoice.discountPercent}%)` : ''}{invoice.discountReason ? ` · ${invoice.discountReason}` : ''}. </>}
                  {invoice.couponCode && <>Coupon ({invoice.couponCode}){Number(invoice.couponDiscount) > 0 ? ` · −${money(invoice.couponDiscount)}` : ''}. </>}
                  {Number(invoice.discount) + Number(invoice.couponDiscount) > 0 && <>You saved {money(Number(invoice.discount) + Number(invoice.couponDiscount))}.</>}
                </p>
              )}
              {featureFlags.billingBookingCoupon && canApplyDiscount && editableInvoiceStatus && (
                <section className="space-y-3 rounded-lg border p-4">
                  <p className="text-sm font-medium">Discount</p>
                  <div className="flex gap-2">
                    <Button type="button" size="sm" variant={discountType === 'AMOUNT' ? 'secondary' : 'outline'} onClick={() => setDiscountType('AMOUNT')}>₹</Button>
                    <Button type="button" size="sm" variant={discountType === 'PERCENT' ? 'secondary' : 'outline'} onClick={() => setDiscountType('PERCENT')}>%</Button>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
                    <Input type="number" min="0" max={discountType === 'PERCENT' ? 100 : invoice.grandTotal} step="0.01" value={discountInput} onChange={(event) => setDiscountInput(event.target.value)} placeholder={discountType === 'PERCENT' ? 'Percentage' : 'Amount'} />
                    <Input value={discountReason} onChange={(event) => setDiscountReason(event.target.value)} placeholder="Reason" />
                    <Button type="button" disabled={reviseDiscountMutation.isPending} onClick={() => reviseDiscountMutation.mutate()}>{reviseDiscountMutation.isPending ? 'Saving…' : 'Update discount'}</Button>
                  </div>
                </section>
              )}
              {featureFlags.billingBookingCoupon && hasModuleAccess('billing') && (canApplyCoupon || canRemoveCoupon) && (
                <section className="space-y-3 rounded-lg border p-4">
                  {invoice.couponCode ? (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-medium">Coupon ({invoice.couponCode})</p>
                        <p className="text-sm text-muted-foreground">Discount: −{money(invoice.couponDiscount)}</p>
                      </div>
                      {canRemoveCoupon && <Button type="button" size="sm" variant="outline" disabled={removeCouponMutation.isPending} onClick={() => removeCouponMutation.mutate()}>{removeCouponMutation.isPending ? 'Removing…' : 'Remove coupon ×'}</Button>}
                    </div>
                  ) : (
                    canApplyCoupon && (
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <label className="sr-only" htmlFor="invoice-coupon-code">Coupon code</label>
                        <Input id="invoice-coupon-code" value={couponInput} onChange={(event) => setCouponInput(event.target.value.toUpperCase())} placeholder="Apply coupon" disabled={applyCouponMutation.isPending} />
                        <Button type="button" disabled={!couponInput.trim() || applyCouponMutation.isPending} onClick={() => applyCouponMutation.mutate()}>{applyCouponMutation.isPending ? 'Applying…' : 'Apply'}</Button>
                        <Button type="button" variant="link" onClick={() => setAvailableCouponsOpen(true)}>View offers</Button>
                      </div>
                    )
                  )}
                </section>
              )}
              <section className="space-y-3 rounded-xl border bg-muted/10 p-4">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-semibold">GST configuration</h3>
                      <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${gstEnabled ? 'bg-emerald-100 text-emerald-800' : 'bg-muted text-muted-foreground'}`}>
                        {gstDataConflict ? 'GST status needs review' : `${gstEnabled ? 'GST Applied' : 'GST Not Applied'}${gstEnabled !== invoiceGstEnabled ? ' · Unsaved' : ''}`}
                      </span>
                    </div>
                    <p className="text-sm text-muted-foreground">
                      {gstEnabled !== invoiceGstEnabled
                        ? 'The totals above show the saved invoice. Save this revision to request a backend recalculation and view the confirmed totals.'
                        : gstEnabled
                          ? 'Tax breakdown and amounts shown above are from the invoice calculation.'
                            : gstConfiguredEnabled
                              ? 'GST is enabled in the salon configuration for new invoices.'
                              : 'GST is disabled in the salon configuration for new invoices.'}
                    </p>
                  </div>
                  {canEditInvoice && editableInvoiceStatus && (
                    <>
                      <label className="flex items-center justify-between gap-3 text-sm font-medium">
                        <span>Apply GST to this invoice</span>
                        <input
                          type="checkbox"
                          checked={gstEnabled}
                          disabled={!canChangeGstTreatment || gstRevisionMutation.isPending}
                          onChange={(event) => {
                            gstRevisionKey.current = ''
                            setGstChoice({ invoiceId: id, enabled: event.target.checked })
                          }}
                          aria-label="Apply GST to this invoice"
                        />
                      </label>
                      {!canChangeGstTreatment && !gstQuery.isLoading && !gstQuery.isError && (
                        <p className="text-xs text-muted-foreground">
                          {gstDataConflict
                            ? 'The saved GST status and tax amount conflict. Reconcile this invoice before changing the setting.'
                            : 'GST changes are not available for this invoice status or your permissions.'}
                        </p>
                      )}
                      <label className="block space-y-2 text-sm">
                        <span>Revision reason</span>
                        <Input
                          value={gstRevisionReason}
                          disabled={gstRevisionMutation.isPending || !canChangeGstTreatment}
                          onChange={(event) => {
                            gstRevisionKey.current = ''
                            setGstRevisionReason(event.target.value)
                          }}
                          placeholder="Why is the GST setting changing?"
                        />
                      </label>
                      {gstQuery.isError && <p role="alert" className="text-sm text-destructive">GST settings could not be loaded. Retry before changing this invoice.</p>}
                      <Button
                        type="button"
                        variant="outline"
                        disabled={!canChangeGstTreatment || gstRevisionMutation.isPending || gstEnabled === invoiceGstEnabled || gstRevisionReason.trim().length < 3}
                        onClick={() => gstRevisionMutation.mutate()}
                      >
                        {gstRevisionMutation.isPending ? 'Saving GST revision…' : 'Save GST changes'}
                      </Button>
                    </>
                  )}
                  {!editableInvoiceStatus && <p className="text-xs text-muted-foreground">GST treatment is locked because this invoice is finalized. Use the refund or credit note workflow to make an adjustment.</p>}
                  {!permissionsLoading && !canEditInvoice && <p className="text-xs text-muted-foreground">You do not have permission to change this invoice&apos;s GST treatment.</p>}
                  {!!invoice.revisions?.length && (
                    <details className="border-t pt-3">
                      <summary className="cursor-pointer text-sm font-medium">Invoice revision history ({invoice.revisions.length})</summary>
                      <ul className="mt-3 space-y-2 text-xs text-muted-foreground">
                        {invoice.revisions.map((revision, index) => {
                          const revisionRecord = record(revision)
                          return <li key={String(revisionRecord.id || index)} className="rounded-md border bg-background p-3">
                            <span className="font-medium text-foreground">{String(revisionRecord.reason || 'Invoice revision')}</span>
                            {typeof revisionRecord.createdAt === 'string' && <span> · {new Date(revisionRecord.createdAt).toLocaleString()}</span>}
                          </li>
                        })}
                      </ul>
                    </details>
                  )}
              </section>
              <section className="space-y-3">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold">Services</h3>
                  {canModifyInvoiceItems && (
                    <div className="flex flex-wrap gap-2">
                      {!permissionsLoading && canAddInvoiceServices && <Button type="button" size="sm" variant="outline" onClick={() => setServicePickerOpen(true)}><Plus className="mr-1 h-4 w-4" />Add Services</Button>}
                    </div>
                  )}
                </div>
                <div className="max-w-full overflow-x-auto rounded-lg border">
                  <table className="w-full min-w-[740px] text-left text-sm">
                    <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground"><tr>{['Service', 'Category', 'Staff', 'Qty', 'Rate', 'Tax', 'Total', ''].map((cell, index) => <th key={`${cell}-${index}`} className="px-3 py-3">{cell}</th>)}</tr></thead>
                    <tbody className="divide-y">
                      {serviceInvoiceItems.map((item, index) => {
                        const imageUrl = invoiceItemImage(record(item))
                        return <tr key={String(item.id || index)}>
                          <td className="px-3 py-3">
                            <div className="flex items-center gap-2">
                              {imageUrl ? <img src={imageUrl} alt="" className="h-9 w-9 rounded object-cover" loading="lazy" /> : <span className="flex h-9 w-9 items-center justify-center rounded bg-muted text-muted-foreground"><ImageIcon className="h-4 w-4" aria-hidden="true" /></span>}
                              <span className="font-medium">{item.name}{item.source === 'UPSELL' && <span className="ml-2 rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary">Added service</span>}</span>
                            </div>
                          </td>
                          <td className="px-3 py-3">{item.category || '—'}</td>
                          <td className="px-3 py-3">{invoiceItemStaff(record(item))}</td>
                          <td className="px-3 py-3">{item.quantity}</td>
                          <td className="px-3 py-3">{money(item.unitPrice)}</td>
                          <td className="px-3 py-3">{item.taxCategory ? money(item.gst) : '—'}</td>
                          <td className="px-3 py-3 font-semibold">{money(Number(item.finalAmount || 0) > 0 ? item.finalAmount : item.amount)}</td>
                          <td className="px-3 py-3">{editableBookingInvoice && canEditInvoice && item.source === 'UPSELL' && item.id && <Button type="button" size="icon" variant="ghost" aria-label={`Remove ${item.name}`} disabled={removeUpsellMutation.isPending} onClick={() => { if (window.confirm(`Remove ${item.name} from this bill?`)) removeUpsellMutation.mutate(String(item.id)) }}><Trash2 className="h-4 w-4" /></Button>}</td>
                        </tr>
                      })}
                      {!serviceInvoiceItems.length && <tr><td colSpan={8} className="p-6 text-center text-muted-foreground">No services are on this invoice.</td></tr>}
                    </tbody>
                  </table>
                </div>
              </section>
              <section className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold">Inventory products</h3>
                  {canModifyInvoiceItems && !permissionsLoading && canAddInvoiceProducts && hasModuleAccess('inventory') && <Button type="button" size="sm" variant="outline" onClick={() => setProductPickerOpen(true)}><Package className="mr-1 h-4 w-4" />Add Products</Button>}
                </div>
                <div className="max-w-full overflow-x-auto rounded-lg border">
                  <table className="w-full min-w-[680px] text-left text-sm">
                    <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground"><tr>{['Product', 'Category', 'SKU', 'Qty', 'Rate', 'Tax', 'Total'].map((cell) => <th key={cell} className="px-3 py-3">{cell}</th>)}</tr></thead>
                    <tbody className="divide-y">
                      {productInvoiceItems.map((item, index) => {
                        const itemRecord = record(item)
                        const product = record(itemRecord.product)
                        const imageUrl = invoiceItemImage(itemRecord)
                        const sku = typeof itemRecord.sku === 'string' ? itemRecord.sku : typeof product.sku === 'string' ? product.sku : '—'
                        return <tr key={String(item.id || index)}>
                          <td className="px-3 py-3">
                            <div className="flex items-center gap-2">
                              {imageUrl ? <img src={imageUrl} alt="" className="h-9 w-9 rounded object-cover" loading="lazy" /> : <span className="flex h-9 w-9 items-center justify-center rounded bg-muted text-muted-foreground"><Package className="h-4 w-4" aria-hidden="true" /></span>}
                              <span className="font-medium">{item.name}</span>
                            </div>
                          </td>
                          <td className="px-3 py-3">{item.category || '—'}</td>
                          <td className="px-3 py-3">{sku}</td>
                          <td className="px-3 py-3">{item.quantity}</td>
                          <td className="px-3 py-3">{money(item.unitPrice)}</td>
                          <td className="px-3 py-3">{item.taxCategory ? money(item.gst) : '—'}</td>
                          <td className="px-3 py-3 font-semibold">{money(Number(item.finalAmount || 0) > 0 ? item.finalAmount : item.amount)}</td>
                        </tr>
                      })}
                      {!productInvoiceItems.length && <tr><td colSpan={7} className="p-6 text-center text-muted-foreground">No inventory products are on this invoice.</td></tr>}
                    </tbody>
                  </table>
                </div>
              </section>
              {editableBookingInvoice && canEditInvoice && (
                <section className="space-y-4 rounded-xl border bg-muted/10 p-4 sm:p-5">
                  <div>
                    <h3 className="font-semibold">Recommended services</h3>
                    <p className="text-sm text-muted-foreground">Optional additions are added to this draft invoice. Totals and tax are recalculated by the billing service.</p>
                  </div>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <div className="relative flex-1"><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" /><Input className="pl-9" placeholder="Search recommended services" value={upsellSearch} onChange={(event) => setUpsellSearch(event.target.value)} /></div>
                    <select className="h-10 rounded-md border bg-background px-3 text-sm" value={upsellCategory} onChange={(event) => setUpsellCategory(event.target.value)} aria-label="Filter recommendations by category">
                      <option value="">All categories</option>{['Hair', 'Skin', 'Facial', 'Massage', 'Grooming', 'Other'].map((category) => <option key={category}>{category}</option>)}
                    </select>
                  </div>
                  {upsellQuery.isLoading ? <div className="grid gap-3 sm:grid-cols-2"><div className="h-32 animate-pulse rounded-lg bg-muted" /><div className="h-32 animate-pulse rounded-lg bg-muted" /></div> : upsellQuery.isError ? <div role="alert" className="flex items-center justify-between gap-3 rounded-lg border border-destructive/40 p-3 text-sm text-destructive"><span>Unable to load service recommendations.</span><Button variant="outline" size="sm" onClick={() => void upsellQuery.refetch()}>Retry</Button></div> : !upsellServices.length ? <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">No additional services match this booking and filter.</p> : (
                    <div className="grid gap-3 sm:grid-cols-2">
                      {upsellServices.map((service) => <article key={service.id} className="overflow-hidden rounded-lg border bg-background">
                        {service.imageUrl && <img src={service.imageUrl} alt="" className="h-32 w-full object-cover" loading="lazy" />}
                        <div className="space-y-2 p-4">
                          <div className="flex items-start justify-between gap-2"><div><h4 className="font-semibold">{service.name}</h4><p className="text-xs text-muted-foreground">{service.category || 'Other'} · {service.duration} min</p></div><strong>{money(service.price)}</strong></div>
                          {service.description && <p className="line-clamp-2 text-sm text-muted-foreground">{service.description}</p>}
                          {!!service.estimatedConsumption?.length && <p className="text-xs text-muted-foreground">Inventory: {service.estimatedConsumption.map((item) => `${item.productName} ${item.quantity} ${item.unit}`).join(' · ')}</p>}
                          <Button type="button" size="sm" className="w-full" onClick={() => addUpsellMutation.mutate(service.id)} disabled={addUpsellMutation.isPending}>{addUpsellMutation.isPending ? 'Adding…' : 'Add to this bill'}</Button>
                        </div>
                      </article>)}
                    </div>
                  )}
                </section>
              )}
              <div>
                <h3 className="mb-3 font-semibold">Payment history</h3>
                <div className="max-w-full overflow-x-auto rounded-lg border">
                  <table className="w-full min-w-[500px] text-left text-sm">
                    <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground"><tr>{['Date', 'Method', 'Reference', 'Notes', 'Confirmed by', 'Amount'].map((cell) => <th key={cell} className="px-3 py-3">{cell}</th>)}</tr></thead>
                    <tbody className="divide-y">
                      {(invoice.payments || []).map((payment) => {
                        const confirmedBy = typeof payment.confirmedBy === 'string'
                          ? payment.confirmedBy
                          : payment.confirmedBy?.name || [payment.confirmedBy?.firstName, payment.confirmedBy?.lastName].filter(Boolean).join(' ')
                        return <tr key={payment.id}><td className="px-3 py-3">{new Date(payment.paymentDate).toLocaleString()}</td><td className="px-3 py-3">{payment.method}</td><td className="px-3 py-3">{payment.transactionReference || '—'}</td><td className="px-3 py-3">{payment.notes || '—'}</td><td className="px-3 py-3">{confirmedBy || '—'}</td><td className="px-3 py-3 font-semibold">{money(payment.amount)}</td></tr>
                      })}
                      {!invoice.payments?.length && <tr><td colSpan={6} className="p-6 text-center text-muted-foreground">No payments have been recorded.</td></tr>}
                    </tbody>
                  </table>
                </div>
              </div>
              {(invoice.bookingNumber || invoice.bookingId) && <Button variant="outline" asChild><Link to={`/bookings?search=${encodeURIComponent(invoice.bookingNumber || invoice.bookingId || '')}`}>View related booking</Link></Button>}
            </section>

            <aside className="min-w-0 h-fit space-y-4">
              {!permissionsLoading && canRefund && (
                <section className="space-y-3 rounded-xl border bg-card p-5">
                  <h2 className="text-lg font-semibold">Refunds and credit notes</h2>
                  <p className="text-sm text-muted-foreground">
                    Original tax treatment: {invoiceGstEnabled ? 'GST applied' : 'GST not applied'} · GST: {money(invoice.gst)}
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full"
                    disabled={gstDataConflict || invoicePaymentsQuery.isLoading || invoicePaymentsQuery.isError || refundablePayments.length === 0}
                    onClick={() => {
                      const first = refundablePayments[0]
                      setRefundResult(null)
                      setRefundPaymentId(first?.payment.id || '')
                      setRefundAmount(first ? first.refundableAmount.toFixed(2) : '')
                      setRefundReason('')
                      setRefundUncertain(false)
                      refundKey.current = ''
                      setRefundOpen(true)
                    }}
                  >
                    {invoicePaymentsQuery.isLoading ? 'Loading refundable payments…' : 'Process refund'}
                  </Button>
                  {invoicePaymentsQuery.isError && <p role="alert" className="text-xs text-destructive">Payment and refund history could not be loaded. Retry before processing a refund.</p>}
                  {!invoicePaymentsQuery.isLoading && !invoicePaymentsQuery.isError && refundablePayments.length === 0 && <p className="text-xs text-muted-foreground">No completed payment has a refundable balance.</p>}
                  {invoice.status === 'ISSUED' && (
                    <Button type="button" className="w-full" disabled={gstDataConflict} onClick={() => {
                      setCreditNoteResult(null)
                      setCreditNoteReason('')
                      setCreditNoteAmount('')
                      setCreditNoteQuantities({})
                      setCreditNoteUncertain(false)
                      creditNoteKey.current = ''
                      setCreditNoteOpen(true)
                    }}>
                      Create credit note
                    </Button>
                  )}
                  {!!(invoice.creditNotes || []).length && (
                    <div className="space-y-2 border-t pt-3">
                      <h3 className="text-sm font-medium">Credit note history</h3>
                      {(invoice.creditNotes || []).map((note) => (
                        <div key={note.id} className="rounded-md border p-3 text-xs">
                          <p className="font-medium">{note.creditNoteNumber}</p>
                          <p>{money(note.amount)} · GST adjustment {money(note.totalGst)}</p>
                          {note.reason && <p className="text-muted-foreground">{note.reason}</p>}
                        </div>
                      ))}
                    </div>
                  )}
                  {invoicePaymentsQuery.data?.some((payment) => payment.refunds?.length) && (
                    <div className="space-y-2 border-t pt-3">
                      <h3 className="text-sm font-medium">Refund history</h3>
                      {invoicePaymentsQuery.data.flatMap((payment) => (payment.refunds || []).map((refund) => (
                        <div key={refund.id} className="rounded-md border p-3 text-xs">
                          <p className="font-medium">{money(refund.amount)} · {refund.status || 'Processed'}</p>
                          <p>GST adjustment: {money(refund.totalTaxAdjustment)}</p>
                          {refund.reason && <p className="text-muted-foreground">{refund.reason}</p>}
                        </div>
                      )))}
                    </div>
                  )}
                </section>
              )}
              {due > 0 && !permissionsLoading && canCollect && featureFlags.paymentRequests && (
                <section className="space-y-3 rounded-xl border bg-card p-5">
                  <h2 className="text-lg font-semibold">Online payment</h2>
                  <p className="text-sm text-muted-foreground">Outstanding: <strong className="text-foreground">{money(due)}</strong></p>
                  <label className="block space-y-2 text-sm"><span>Amount</span><Input type="number" min="0.01" max={due} step="0.01" value={onlineAmount} onChange={(event) => setOnlineAmount(event.target.value)} placeholder={due.toFixed(2)} /></label>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Button type="button" variant="outline" disabled={createPaymentRequestMutation.isPending} onClick={() => createPaymentRequestMutation.mutate('PAYMENT_LINK')}>Send payment link</Button>
                    <Button type="button" variant="outline" disabled={createPaymentRequestMutation.isPending} onClick={() => createPaymentRequestMutation.mutate('UPI_QR')}>Show UPI QR</Button>
                  </div>
                  {!!paymentRequestsQuery.data?.length && (
                    <div className="space-y-2 border-t pt-3">
                      {paymentRequestsQuery.data.slice(0, 3).map((request) => (
                        <div key={request.id} className="rounded-md border p-3 text-xs">
                          <p className="font-medium">{request.type === 'UPI_QR' ? 'UPI QR' : 'Payment link'} · {request.status}</p>
                          <p>{money(request.amount)}{request.expiresAt ? ` · Expires ${new Date(request.expiresAt).toLocaleString()}` : ''}</p>
                          {request.shortUrl && <a className="text-primary underline" href={request.shortUrl} target="_blank" rel="noreferrer">Open link</a>}
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              )}
              {due > 0 && !permissionsLoading && canCollect && (
                <form id="collect-payment" className="space-y-4 rounded-xl border bg-card p-5" onSubmit={(event) => { event.preventDefault(); paymentMutation.mutate() }}>
                  <h2 className="text-lg font-semibold">Collect payment</h2>
                  <p className="text-sm text-muted-foreground">Outstanding: <strong className="text-foreground">{money(due)}</strong></p>
                  <label className="block space-y-2 text-sm"><span>Amount</span><Input type="number" min="0.01" max={due} step="0.01" required value={amount} disabled={paymentMutation.isPending || paymentUncertain} onChange={(event) => { paymentKey.current = ''; setAmount(event.target.value); setPaymentError(''); setPaymentUncertain(false) }} /></label>
                  <label className="block space-y-2 text-sm"><span>Payment method</span><select className="h-10 w-full rounded-md border border-input bg-background px-3" value={method} disabled={paymentMutation.isPending || paymentUncertain} onChange={(event) => { paymentKey.current = ''; setMethod(event.target.value); setPaymentError(''); setPaymentUncertain(false) }}>{['CASH', 'UPI', 'GOOGLE_PAY', 'PHONEPE', 'PAYTM', 'AMAZON_PAY', 'CARD', 'BANK_TRANSFER', 'OTHER'].map((option) => <option key={option} value={option}>{option.replace(/_/g, ' ')}</option>)}</select></label>
                  <label className="block space-y-2 text-sm"><span>Reference number (optional)</span><Input value={reference} disabled={paymentMutation.isPending || paymentUncertain} onChange={(event) => { paymentKey.current = ''; setReference(event.target.value); setPaymentError(''); setPaymentUncertain(false) }} /></label>
                  <label className="block space-y-2 text-sm"><span>Notes (optional)</span><Input value={paymentNotes} disabled={paymentMutation.isPending || paymentUncertain} onChange={(event) => { paymentKey.current = ''; setPaymentNotes(event.target.value); setPaymentError(''); setPaymentUncertain(false) }} /></label>
                  {paymentError && <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{paymentError} Your entries are preserved; you can retry.</p>}
                  {paymentUncertain && <p className="text-xs text-muted-foreground">Payment status is being protected by the same idempotency key. Retry without changing these details.</p>}
                  <Button className="w-full" type="submit" disabled={paymentMutation.isPending || !amount || !Number.isFinite(Number(amount)) || Number(amount) <= 0 || Number(amount) > due}>
                    {paymentMutation.isPending ? 'Confirming payment…' : paymentError ? 'Retry payment' : 'Confirm payment received'}
                  </Button>
                  <p className="text-xs text-muted-foreground">Previous entries are preserved. The backend validates and computes the resulting balance and status.</p>
                </form>
              )}
            </aside>
          </div>
        </>
      )}
      <Dialog open={availableCouponsOpen} onOpenChange={setAvailableCouponsOpen}>
        <DialogContent className="max-h-[85vh] max-w-lg overflow-y-auto">
          <DialogHeader><DialogTitle>Available offers</DialogTitle><DialogDescription>Offers eligible for this bill are shown first.</DialogDescription></DialogHeader>
          {availableCouponsQuery.isLoading ? <p className="text-sm text-muted-foreground">Loading offers…</p> : availableCouponsQuery.isError ? <p role="alert" className="text-sm text-destructive">Unable to load available coupons.</p> : (
            <div className="space-y-2">
              {(availableCouponsQuery.data || []).map((offer) => {
                const eligible = offer.eligible !== false
                return <button key={String(offer.code || offer.id)} type="button" disabled={!eligible} onClick={async () => {
                  const code = String(offer.code || '')
                  if (!code) return
                  setAvailableCouponsOpen(false)
                  try {
                    const updated = await billingService.applyCoupon(id, code, 'Applied at billing')
                    queryClient.setQueryData(['billing-invoice', id], updated)
                    toast.success(`Coupon ${code} applied successfully.`)
                    await queryClient.invalidateQueries({ queryKey: ['billing-invoice', id] })
                  } catch (error) {
                    toast.error(billingErrorMessage(error, 'Unable to apply coupon.'))
                  }
                }} className={`w-full rounded-lg border p-3 text-left ${eligible ? 'hover:bg-muted/40' : 'opacity-60'}`}>
                  <div className="flex justify-between gap-2"><strong>{String(offer.code || '—')}</strong>{offer.visibility === 'BILLING_ONLY' && <span className="text-xs text-muted-foreground">Billing only</span>}</div>
                  <p className="text-sm">{String(offer.title || '')}</p>
                  {Number(offer.discountAmount || 0) > 0 && <p className="text-sm text-emerald-700">Save {money(offer.discountAmount)}</p>}
                  {!eligible && typeof offer.reason === 'string' && <p className="text-xs text-destructive">{offer.reason}</p>}
                </button>
              })}
              {!availableCouponsQuery.data?.length && <p className="p-6 text-center text-sm text-muted-foreground">No coupons are available.</p>}
            </div>
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={paymentRequestOpen} onOpenChange={setPaymentRequestOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Online payment request</DialogTitle>
            <DialogDescription>The customer can complete payment using the generated request.</DialogDescription>
          </DialogHeader>
          {paymentRequestsQuery.data?.[0]?.imageUrl ? (
            <div className="space-y-3 text-center">
              <img src={paymentRequestsQuery.data[0].imageUrl} alt="UPI QR code" className="mx-auto h-60 w-60 rounded-md border object-contain" />
              <p className="font-semibold">{money(paymentRequestsQuery.data[0].amount)}</p>
              {paymentRequestsQuery.data[0].expiresAt && <p className="text-xs text-muted-foreground">Expires {new Date(paymentRequestsQuery.data[0].expiresAt).toLocaleString()}</p>}
            </div>
          ) : paymentRequestsQuery.data?.[0]?.shortUrl ? (
            <div className="space-y-3">
              <a className="block break-all text-sm text-primary underline" href={paymentRequestsQuery.data[0].shortUrl} target="_blank" rel="noreferrer">{paymentRequestsQuery.data[0].shortUrl}</a>
              <p className="font-semibold">{money(paymentRequestsQuery.data[0].amount)}</p>
            </div>
          ) : <p className="text-sm text-muted-foreground">Loading payment request…</p>}
          <DialogFooter><Button type="button" variant="outline" onClick={() => setPaymentRequestOpen(false)}>Close</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={refundOpen} onOpenChange={(open) => {
        if (!refundMutation.isPending && !refundUncertain) setRefundOpen(open)
      }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Process refund</DialogTitle>
            <DialogDescription>Refunds use the original invoice tax treatment. The backend calculates the GST adjustment.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 rounded-lg border bg-muted/20 p-3 text-sm">
              <div><p className="text-muted-foreground">Invoice</p><p className="font-medium">{invoice?.invoiceNumber}</p></div>
              <div><p className="text-muted-foreground">Customer</p><p className="font-medium">{customerName}</p></div>
              <div><p className="text-muted-foreground">Original amount</p><p className="font-medium">{money(invoice?.grandTotal)}</p></div>
              <div><p className="text-muted-foreground">Tax treatment</p><p className="font-medium">{invoiceGstEnabled ? `GST applied · ${money(invoice?.gst)}` : 'GST not applied · ₹0'}</p></div>
              <div><p className="text-muted-foreground">Refunded or pending</p><p className="font-medium">{money((invoicePaymentsQuery.data || []).reduce((sum, payment) => sum + paymentRefundedAmount(payment), 0))}</p></div>
              <div><p className="text-muted-foreground">Remaining refundable</p><p className="font-medium">{money(selectedRefundPayment?.refundableAmount || 0)} on selected payment</p></div>
            </div>
            {invoiceGstEnabled
              ? <p className="text-sm text-muted-foreground">This invoice includes GST. Refund and applicable tax adjustment will be calculated using the original invoice details.</p>
              : <p className="text-sm text-muted-foreground">This invoice was originally generated without GST. The refund will follow the original invoice tax treatment.</p>}
            <label className="block space-y-2 text-sm">
              <span>Payment to refund</span>
              <select
                className="h-10 w-full rounded-md border border-input bg-background px-3"
                value={refundPaymentId}
                disabled={refundMutation.isPending || refundUncertain}
                onChange={(event) => {
                  refundKey.current = ''
                  setRefundUncertain(false)
                  const next = refundablePayments.find(({ payment }) => payment.id === event.target.value)
                  setRefundPaymentId(event.target.value)
                  setRefundAmount(next ? next.refundableAmount.toFixed(2) : '')
                }}
              >
                {refundablePayments.map(({ payment, refundableAmount }) => (
                  <option key={payment.id} value={payment.id}>{payment.method} · {money(refundableAmount)} available · {new Date(payment.paymentDate).toLocaleDateString()}</option>
                ))}
              </select>
            </label>
            {selectedRefundPayment && (
              <>
                <label className="block space-y-2 text-sm">
                  <span>Refund amount</span>
                  <Input
                    type="number"
                    min="0.01"
                    max={selectedRefundPayment.refundableAmount}
                    step="0.01"
                    value={refundAmount}
                    disabled={refundMutation.isPending || refundUncertain}
                    onChange={(event) => {
                      refundKey.current = ''
                      setRefundUncertain(false)
                      setRefundAmount(event.target.value)
                    }}
                  />
                </label>
                <Button type="button" size="sm" variant="outline" disabled={refundMutation.isPending || refundUncertain} onClick={() => {
                  refundKey.current = ''
                  setRefundUncertain(false)
                  setRefundAmount(selectedRefundPayment.refundableAmount.toFixed(2))
                }}>Refund remaining balance</Button>
              </>
            )}
            <label className="block space-y-2 text-sm">
              <span>Reason</span>
              <Input value={refundReason} disabled={refundMutation.isPending || refundUncertain} onChange={(event) => {
                refundKey.current = ''
                setRefundUncertain(false)
                setRefundReason(event.target.value)
              }} placeholder="Reason for the refund" maxLength={500} />
            </label>
            <div className="rounded-md border p-3 text-sm">
              <p>Refund method: <strong>{selectedRefundPayment?.payment.method || 'Select payment'}</strong></p>
              <p>Current refund: <strong>{money(refundAmount)}</strong></p>
              <p>Reason: <strong>{refundReason.trim() || 'Enter a reason above'}</strong></p>
              <p className="text-muted-foreground">GST adjustment: calculated by the billing service on confirmation.</p>
            </div>
          </div>
          <DialogFooter className="sticky bottom-0 bg-background pt-3">
            <Button type="button" variant="outline" disabled={refundMutation.isPending || refundUncertain} onClick={() => setRefundOpen(false)}>Cancel</Button>
            <Button
              type="button"
              disabled={refundMutation.isPending || !selectedRefundPayment || Number(refundAmount) <= 0 || Number(refundAmount) > (selectedRefundPayment?.refundableAmount || 0) || refundReason.trim().length < 3}
              onClick={() => refundMutation.mutate()}
            >{refundMutation.isPending ? 'Processing refund…' : 'Confirm refund'}</Button>
          </DialogFooter>
          {refundUncertain && <p role="alert" className="text-sm text-destructive">The response is uncertain. Retry with these unchanged details to safely resolve the same refund request.</p>}
        </DialogContent>
      </Dialog>
      <Dialog open={creditNoteOpen} onOpenChange={(open) => {
        if (!creditNoteMutation.isPending && !creditNoteUncertain) setCreditNoteOpen(open)
      }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Create credit note</DialogTitle>
            <DialogDescription>This issues a credit note; it does not automatically return funds. The original invoice tax treatment is retained.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="rounded-lg border bg-muted/20 p-3 text-sm">
              <p>Original invoice: <strong>{invoice?.invoiceNumber} · {money(invoice?.grandTotal)}</strong></p>
              <p>Original tax treatment: <strong>{invoiceGstEnabled ? `GST applied · ${money(invoice?.gst)}` : 'GST not applied · ₹0'}</strong></p>
              {invoiceGstEnabled
                ? <p className="mt-1 text-muted-foreground">GST adjustment is calculated using the original invoice tax breakdown.</p>
                : <p className="mt-1 text-muted-foreground">This invoice had no GST; no GST adjustment will be applied.</p>}
            </div>
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Credit selected items and quantities (optional)</legend>
              <div className="max-h-52 space-y-2 overflow-y-auto rounded-md border p-3">
                {(invoice?.items || []).filter((item) => item.id).map((item) => {
                  const id = String(item.id)
                  const remainingQuantity = Math.max(0, Number(item.quantity || 0) - (priorCreditQuantities[id] || 0))
                  return <div key={id} className="flex items-center justify-between gap-3 text-sm">
                    <div className="min-w-0"><p className="truncate font-medium">{item.name}</p><p className="text-xs text-muted-foreground">{remainingQuantity} of {item.quantity} remaining · {money(item.amount)}</p></div>
                    <Input
                      className="w-24"
                      type="number"
                      min="0"
                      max={remainingQuantity}
                      step="1"
                      aria-label={`Credit quantity for ${item.name}`}
                      value={creditNoteQuantities[id] || ''}
                      disabled={creditNoteMutation.isPending || creditNoteUncertain || remainingQuantity === 0}
                      onChange={(event) => {
                        creditNoteKey.current = ''
                        setCreditNoteUncertain(false)
                        setCreditNoteQuantities((current) => ({ ...current, [id]: event.target.value }))
                      }}
                    />
                  </div>
                })}
                {!invoice?.items?.some((item) => item.id) && <p className="text-sm text-muted-foreground">No invoice line items are available for quantity-based credit.</p>}
              </div>
            </fieldset>
            <label className="block space-y-2 text-sm">
              <span>Credit amount (used when no items are selected)</span>
              <Input type="number" min="0.01" max={invoice?.grandTotal || undefined} step="0.01" value={creditNoteAmount} disabled={creditNoteMutation.isPending || creditNoteUncertain || selectedCreditItems.length > 0} onChange={(event) => {
                creditNoteKey.current = ''
                setCreditNoteUncertain(false)
                setCreditNoteAmount(event.target.value)
              }} />
            </label>
            <label className="block space-y-2 text-sm">
              <span>Reason</span>
              <Input value={creditNoteReason} maxLength={500} disabled={creditNoteMutation.isPending || creditNoteUncertain} onChange={(event) => {
                creditNoteKey.current = ''
                setCreditNoteUncertain(false)
                setCreditNoteReason(event.target.value)
              }} placeholder="Reason for issuing this credit note" />
            </label>
            <p className="text-xs text-muted-foreground">Selected quantities are authoritative: the backend validates remaining quantities and computes the credited amount and tax.</p>
          </div>
          <DialogFooter className="sticky bottom-0 bg-background pt-3">
            <Button type="button" variant="outline" disabled={creditNoteMutation.isPending || creditNoteUncertain} onClick={() => setCreditNoteOpen(false)}>Cancel</Button>
            <Button
              type="button"
              disabled={creditNoteMutation.isPending || creditNoteReason.trim().length < 3 || (!selectedCreditItems.length && (!creditNoteAmount || Number(creditNoteAmount) <= 0))}
              onClick={() => creditNoteMutation.mutate()}
            >{creditNoteMutation.isPending ? 'Issuing credit note…' : 'Issue credit note'}</Button>
          </DialogFooter>
          {creditNoteUncertain && <p role="alert" className="text-sm text-destructive">The response is uncertain. Retry with these unchanged details to safely resolve the same credit note request.</p>}
        </DialogContent>
      </Dialog>
      <Dialog open={servicePickerOpen} onOpenChange={(open) => {
        if (!addInvoiceServicesMutation.isPending) setServicePickerOpen(open)
      }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle>Add services</DialogTitle>
            <DialogDescription>Choose catalogue services and optionally assign staff. Invoice totals and tax are recalculated by the billing service.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative min-w-0 flex-1">
              <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
              <Input className="pl-9" placeholder="Search services" value={serviceSearch} onChange={(event) => {
                setServiceSearch(event.target.value)
                setServicePage(1)
              }} />
            </div>
            <select className="h-10 rounded-md border bg-background px-3 text-sm" value={serviceCategoryId} onChange={(event) => {
              setServiceCategoryId(event.target.value)
              setServicePage(1)
            }} aria-label="Filter services by category">
              <option value="">All categories</option>
              {serviceCategories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
            </select>
          </div>
          {serviceCatalogQuery.isLoading ? <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 6 }, (_, index) => <div key={index} className="h-48 animate-pulse rounded-lg bg-muted" />)}</div>
            : serviceCatalogQuery.isError ? <div role="alert" className="flex items-center justify-between gap-3 rounded-lg border border-destructive/40 p-3 text-sm text-destructive"><span>{billingErrorMessage(serviceCatalogQuery.error, 'Unable to load salon services.')}</span><Button type="button" variant="outline" size="sm" onClick={() => void serviceCatalogQuery.refetch()}>Retry</Button></div>
              : !serviceOptions.length ? <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">No services match this search.</p>
                : <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {serviceOptions.map((service: SalonService) => {
                    const selected = selectedServices[service.id]
                    const imageUrl = service.images?.[0]?.url
                    return <article key={service.id} className={`overflow-hidden rounded-lg border ${selected ? 'border-primary ring-1 ring-primary' : ''}`}>
                      {imageUrl ? <img src={imageUrl} alt="" className="h-32 w-full object-cover" loading="lazy" /> : <div className="flex h-32 items-center justify-center bg-muted text-muted-foreground"><ImageIcon className="h-8 w-8" aria-hidden="true" /></div>}
                      <div className="space-y-3 p-3">
                        <label className="flex cursor-pointer items-start gap-2">
                          <input type="checkbox" className="mt-1" checked={Boolean(selected)} onChange={(event) => {
                            serviceAddKey.current = ''
                            setSelectedServices((current) => {
                              if (!event.target.checked) {
                                const next = { ...current }
                                delete next[service.id]
                                return next
                              }
                              return { ...current, [service.id]: { quantity: '1', staffId: '' } }
                            })
                          }} />
                          <span className="min-w-0 flex-1">
                            <span className="block font-medium">{service.name}</span>
                            <span className="block text-xs text-muted-foreground">{service.category?.name || 'Uncategorized'} · {service.baseDuration} min</span>
                          </span>
                          <strong className="shrink-0 text-sm">{money(service.basePrice)}</strong>
                        </label>
                        {selected && <>
                          <label className="flex items-center justify-between gap-2 text-sm">
                            <span>Quantity</span>
                            <Input className="h-9 w-20" type="number" min="1" max="10000" step="1" value={selected.quantity} onChange={(event) => {
                              serviceAddKey.current = ''
                              setSelectedServices((current) => ({ ...current, [service.id]: { ...current[service.id], quantity: event.target.value } }))
                            }} />
                          </label>
                          <select className="h-9 w-full rounded-md border bg-background px-2 text-sm" value={selected.staffId} onChange={(event) => {
                            serviceAddKey.current = ''
                            setSelectedServices((current) => ({ ...current, [service.id]: { ...current[service.id], staffId: event.target.value } }))
                          }} aria-label={`Assign staff for ${service.name}`}>
                            <option value="">No staff assigned</option>
                            {serviceStaffOptions.filter((staff) => staff.isActive).map((staff) => <option key={staff.id} value={staff.id}>{[staff.user.firstName, staff.user.lastName].filter(Boolean).join(' ') || staff.employeeId || staff.id}</option>)}
                          </select>
                        </>}
                      </div>
                    </article>
                  })}
                </div>}
          {Number(serviceCatalogQuery.data?.meta?.totalPages || serviceCatalogQuery.data?.meta?.pages || 1) > 1 && <PaginationControls page={servicePage} pages={Number(serviceCatalogQuery.data?.meta?.totalPages || serviceCatalogQuery.data?.meta?.pages || 1)} setPage={setServicePage} isFetching={serviceCatalogQuery.isFetching} ariaLabel="Service selection pages" />}
          {serviceCategoriesQuery.isError && <p role="alert" className="text-xs text-destructive">Service categories could not be loaded. You can still select services without a category filter.</p>}
          {invoiceStaffQuery.isError && <p role="alert" className="text-xs text-destructive">Staff could not be loaded. Services can still be added without assigning staff.</p>}
          {hasInvalidServiceQuantity && <p role="alert" className="text-xs text-destructive">Enter a whole-number service quantity between 1 and 10,000.</p>}
          <DialogFooter className="sticky bottom-0 bg-background pt-3">
            <Button type="button" variant="outline" disabled={addInvoiceServicesMutation.isPending} onClick={() => setServicePickerOpen(false)}>Cancel</Button>
            <Button type="button" disabled={!selectedServiceItems.length || hasInvalidServiceQuantity || addInvoiceServicesMutation.isPending || !canModifyInvoiceItems} onClick={() => addInvoiceServicesMutation.mutate(selectedServiceItems)}>
              {addInvoiceServicesMutation.isPending ? 'Adding services…' : `Add ${selectedServiceItems.length || ''} service${selectedServiceItems.length === 1 ? '' : 's'}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={productPickerOpen} onOpenChange={(open) => {
        if (!addInvoiceProductsMutation.isPending) setProductPickerOpen(open)
      }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle>Add inventory products</DialogTitle>
            <DialogDescription>Select salon stock separately from services. Available quantity is shown for each product; the backend validates stock when saving.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative min-w-0 flex-1">
              <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
              <Input className="pl-9" placeholder="Search products, SKU, or barcode" value={productSearch} onChange={(event) => {
                setProductSearch(event.target.value)
                setProductPage(1)
              }} />
            </div>
            <select className="h-10 rounded-md border bg-background px-3 text-sm" value={productCategoryId} onChange={(event) => {
              setProductCategoryId(event.target.value)
              setProductPage(1)
            }} aria-label="Filter products by category">
              <option value="">All categories</option>
              {productCategories.map((category: ProductCategory) => <option key={category.id} value={category.id}>{category.name}</option>)}
            </select>
          </div>
          {productCatalogQuery.isLoading ? <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 6 }, (_, index) => <div key={index} className="h-48 animate-pulse rounded-lg bg-muted" />)}</div>
            : productCatalogQuery.isError ? <div role="alert" className="flex items-center justify-between gap-3 rounded-lg border border-destructive/40 p-3 text-sm text-destructive"><span>{billingErrorMessage(productCatalogQuery.error, 'Unable to load salon inventory.')}</span><Button type="button" variant="outline" size="sm" onClick={() => void productCatalogQuery.refetch()}>Retry</Button></div>
              : !productOptions.length ? <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">No inventory products match this search.</p>
                : <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {productOptions.map((stock: InventoryStock) => {
                    const variantId = stock.variant?.id || ''
                    const available = Math.max(0, Number(stock.available ?? (stock.quantity - (stock.reserved ?? stock.reservedQuantity ?? 0))))
                    const selectedSelection = variantId ? selectedProducts[variantId] : undefined
                    const imageUrl = stock.product?.images?.[0]?.url
                    const lowStock = available > 0 && available <= Number(stock.reorderLevel || 0)
                    return <article key={stock.id} className={`overflow-hidden rounded-lg border ${selectedSelection ? 'border-primary ring-1 ring-primary' : ''}`}>
                      {imageUrl ? <img src={imageUrl} alt="" className="h-32 w-full object-cover" loading="lazy" /> : <div className="flex h-32 items-center justify-center bg-muted text-muted-foreground"><Package className="h-8 w-8" aria-hidden="true" /></div>}
                      <div className="space-y-3 p-3">
                        <label className="flex cursor-pointer items-start gap-2">
                          <input type="checkbox" className="mt-1" disabled={!variantId || available < 1} checked={Boolean(selectedSelection)} onChange={(event) => {
                            if (!variantId) return
                            productAddKey.current = ''
                            setSelectedProducts((current) => {
                              if (!event.target.checked) {
                                const next = { ...current }
                                delete next[variantId]
                                return next
                              }
                              return { ...current, [variantId]: { quantity: '1', available } }
                            })
                          }} />
                          <span className="min-w-0 flex-1">
                            <span className="block font-medium">{stock.product?.name || 'Unnamed product'}</span>
                            <span className="block text-xs text-muted-foreground">{stock.product?.category?.name || 'Uncategorized'} · SKU {stock.variant?.sku || '—'}</span>
                          </span>
                          <strong className="shrink-0 text-sm">{money(stock.variant?.sellingPrice)}</strong>
                        </label>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span>Available: <strong>{available} {stock.variant?.stockUnit || 'units'}</strong></span>
                          {lowStock && <span className="rounded-full bg-amber-100 px-2 py-1 font-medium text-amber-800">Low stock</span>}
                        </div>
                        {selectedSelection && variantId && <label className="flex items-center justify-between gap-2 text-sm">
                          <span>Quantity</span>
                          <Input className="h-9 w-24" type="number" min="1" max={selectedSelection.available} step="1" value={selectedSelection.quantity} onChange={(event) => {
                            productAddKey.current = ''
                            setSelectedProducts((current) => ({ ...current, [variantId]: { ...current[variantId], quantity: event.target.value } }))
                          }} />
                        </label>}
                      </div>
                    </article>
                  })}
                </div>}
          {productPages > 1 && <PaginationControls page={productPage} pages={productPages} setPage={setProductPage} isFetching={productCatalogQuery.isFetching} ariaLabel="Product selection pages" />}
          {productCategoriesQuery.isError && <p role="alert" className="text-xs text-destructive">Product categories could not be loaded. You can still select products without a category filter.</p>}
          {hasInvalidProductQuantity && <p role="alert" className="text-xs text-destructive">Enter a whole-number quantity within the selected product&apos;s available stock.</p>}
          <DialogFooter className="sticky bottom-0 bg-background pt-3">
            <Button type="button" variant="outline" disabled={addInvoiceProductsMutation.isPending} onClick={() => setProductPickerOpen(false)}>Cancel</Button>
            <Button type="button" disabled={!selectedProductItems.length || hasInvalidProductQuantity || addInvoiceProductsMutation.isPending || !canModifyInvoiceItems} onClick={() => addInvoiceProductsMutation.mutate(selectedProductItems)}>
              {addInvoiceProductsMutation.isPending ? 'Adding products…' : `Add ${selectedProductItems.length || ''} product${selectedProductItems.length === 1 ? '' : 's'}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function Metric({ label, amount }: { label: string; amount: number | undefined }) {
  return <div><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 font-semibold tabular-nums">{money(amount)}</dd></div>
}

function statusLabel(status: string) {
  if (status === 'PARTIALLY_PAID' || status === 'PARTIAL') return 'Partially paid'
  if (status === 'UNPAID') return 'Unpaid'
  if (status === 'PAID') return 'Paid'
  if (status === 'REFUNDED') return 'Refunded'
  if (status === 'CANCELLED') return 'Cancelled'
  return status
}

function statusClasses(status: string) {
  if (status === 'PAID') return 'bg-emerald-100 text-emerald-800'
  if (status === 'PARTIALLY_PAID' || status === 'PARTIAL') return 'bg-amber-100 text-amber-800'
  if (status === 'UNPAID') return 'bg-red-100 text-red-800'
  if (status === 'REFUNDED') return 'bg-gray-100 text-gray-700'
  return 'bg-muted text-muted-foreground'
}
