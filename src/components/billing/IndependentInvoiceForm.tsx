import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Image as ImageIcon, Package, Plus, Search, Trash2 } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { usePermissionContext } from '@/components/PermissionGuard'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { PaginationControls } from '@/components/ui/pagination-controls'
import { gstService } from '@/services/gst.service'
import { billingErrorMessage, billingService, normalizePaymentMethod } from '@/services/billing.service'
import { salonService, type Service } from '@/services/service.service'
import { inventoryService } from '@/services/inventory.service'
import type { InventoryStock } from '@/types/inventory'
import { calculateGSTPreview } from '@/types/gst'
import { useAuthStore } from '@/store/useAuthStore'
import { featureFlags } from '@/config/feature-flags'

interface DraftItem {
  type: 'SERVICE' | 'PRODUCT'
  name: string
  category: string
  quantity: string
  unitPrice: string
  catalogId?: string
  imageUrl?: string
  stockAvailable?: number
  sku?: string
  unit?: string
}

interface DraftPayment {
  id: string
  method: string
  amount: string
  reference: string
  idempotencyKey: string
}

const createIdempotencyKey = (prefix: string) =>
  globalThis.crypto?.randomUUID?.() || `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}`

const createPaymentDraft = (): DraftPayment => ({
  id: createIdempotencyKey('payment-line'),
  method: 'CASH',
  amount: '',
  reference: '',
  idempotencyKey: createIdempotencyKey('payment'),
})

const emptyItem = (type: DraftItem['type'] = 'SERVICE'): DraftItem => ({
  type,
  name: '',
  category: '',
  quantity: '1',
  unitPrice: '',
})

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}

const money = (value: unknown) => new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR', maximumFractionDigits: 2,
}).format(Number(value || 0))

interface InitialBillingCustomer {
  id: string
  name: string
  mobile: string
  email?: string
  address?: string
}

export default function IndependentInvoiceForm({ initialCustomer }: { initialCustomer?: InitialBillingCustomer | null }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const salonId = useAuthStore((state) => state.user?.salonId)
  const { hasPermission, hasModuleAccess, isLoading: permissionsLoading } = usePermissionContext()
  const servicesEnabled = hasModuleAccess('services')
  const canAdjustBilling = hasPermission('billing.discount.apply')
  const canApplyCoupon = hasPermission('billing.coupon.apply') || hasPermission('coupons.apply') || hasPermission('coupons.manage')
  const canCollectPayment = hasPermission('billing.payment.collect')
  const canCreateInvoice = hasPermission('billing.invoice.create')
  const [customer, setCustomer] = useState(() => ({
    name: initialCustomer?.name || '',
    mobile: initialCustomer?.mobile || '',
    email: initialCustomer?.email || '',
    address: initialCustomer?.address || '',
  }))
  const [items, setItems] = useState<DraftItem[]>([])
  const [discountAmount, setDiscountAmount] = useState('')
  const [discountType, setDiscountType] = useState<'AMOUNT' | 'PERCENT'>('AMOUNT')
  const [discountReason, setDiscountReason] = useState('')
  const [preview, setPreview] = useState<Record<string, unknown> | null>(null)
  const [previewPending, setPreviewPending] = useState(false)
  const [couponCode, setCouponCode] = useState('')
  const [couponPending, setCouponPending] = useState(false)
  const [couponError, setCouponError] = useState('')
  const [couponPreviewError, setCouponPreviewError] = useState('')
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; discount: number; discountType?: string; discountValue?: number; verified: boolean } | null>(null)
  const [paymentParts, setPaymentParts] = useState<DraftPayment[]>(() => [createPaymentDraft()])
  const [collectNow, setCollectNow] = useState(false)
  const [gstChoice, setGstChoice] = useState<{ locationId: string; enabled: boolean } | null>(null)
  const [serviceSearch, setServiceSearch] = useState('')
  const [serviceQuerySearch, setServiceQuerySearch] = useState('')
  const [serviceCategoryId, setServiceCategoryId] = useState('')
  const [servicePage, setServicePage] = useState(1)
  const [productSearch, setProductSearch] = useState('')
  const [productQuerySearch, setProductQuerySearch] = useState('')
  const [productCategoryId, setProductCategoryId] = useState('')
  const [productPage, setProductPage] = useState(1)
  const [servicePickerOpen, setServicePickerOpen] = useState(false)
  const [productPickerOpen, setProductPickerOpen] = useState(false)
  const createLock = useRef(false)
  const invoiceKey = useRef('')

  const servicesQuery = useQuery({
    queryKey: ['billing-service-options', salonId, serviceQuerySearch, serviceCategoryId, servicePage],
    queryFn: () => salonService.getSalonServices(salonId || '', {
      page: servicePage,
      limit: 12,
      status: 'ACTIVE',
      search: serviceQuerySearch || undefined,
      categoryId: serviceCategoryId || undefined,
    }),
    enabled: Boolean(salonId) && servicesEnabled && servicePickerOpen,
    retry: 1,
  })
  const serviceCategoriesQuery = useQuery({
    queryKey: ['billing-service-categories', salonId],
    queryFn: () => salonService.getCategories(),
    enabled: Boolean(salonId) && servicesEnabled && servicePickerOpen,
    retry: 1,
  })
  const productQuery = useQuery({
    queryKey: ['billing-product-options', salonId, productQuerySearch, productCategoryId, productPage],
    queryFn: ({ signal }) => inventoryService.getSalonStockPage({
      salonId: salonId || undefined,
      search: productQuerySearch || undefined,
      categoryId: productCategoryId || undefined,
      page: productPage,
      limit: 12,
    }, signal),
    enabled: Boolean(salonId) && productPickerOpen && hasModuleAccess('inventory'),
    retry: 1,
  })
  const productCategoriesQuery = useQuery({
    queryKey: ['billing-product-categories', salonId],
    queryFn: () => inventoryService.getCategories({ salonId: salonId || undefined, isActive: true }),
    enabled: Boolean(salonId) && productPickerOpen && hasModuleAccess('inventory'),
    retry: 1,
  })

  useEffect(() => {
    const timer = window.setTimeout(() => setServiceQuerySearch(serviceSearch.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [serviceSearch])
  useEffect(() => {
    const timer = window.setTimeout(() => setProductQuerySearch(productSearch.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [productSearch])

  const gstQuery = useQuery({
    queryKey: ['gst-config', salonId],
    queryFn: () => gstService.getSalonGSTConfig(salonId || ''),
    enabled: Boolean(salonId),
    retry: 1,
  })

  const applyGst = gstChoice && gstChoice.locationId === salonId
    ? gstChoice.enabled
    : Boolean(gstQuery.data?.isEnabled)
  const gstinState = gstQuery.data?.gstin?.slice(0, 2)
  const supplyState = gstQuery.data?.placeOfSupplyStateCode || gstinState
  const previewTaxType = gstinState && supplyState && gstinState !== supplyState ? 'INTER_STATE' : 'INTRA_STATE'

  const invalidateSubmissionKeys = () => {
    invoiceKey.current = ''
  }

  const validItems = items.length > 0 && items.every((item) =>
    item.name.trim() && Number.isInteger(Number(item.quantity)) && Number(item.quantity) > 0
    && Number(item.unitPrice) >= 0 && Number.isFinite(Number(item.unitPrice))
    && (item.stockAvailable === undefined || Number(item.quantity) <= item.stockAvailable),
  )

  const createMutation = useMutation({
    mutationFn: () => {
      if (!invoiceKey.current) {
        invoiceKey.current = globalThis.crypto?.randomUUID?.() || `invoice-${Date.now()}-${Math.random().toString(36).slice(2)}`
      }
      const taxType = gstinState && supplyState && gstinState !== supplyState ? 'IGST' : 'CGST_SGST'
      return billingService.createIndependentInvoice({
        source: 'INDEPENDENT',
        customer: {
          ...(initialCustomer?.id ? { customerId: initialCustomer.id } : {}),
          name: customer.name.trim(),
          mobile: customer.mobile.trim(),
          ...(customer.email.trim() ? { email: customer.email.trim() } : {}),
          ...(customer.address.trim() ? { address: customer.address.trim() } : {}),
        },
        items: items.map((item) => ({
          itemType: item.type,
          name: item.name.trim(),
          ...(item.category.trim() ? { category: item.category.trim() } : {}),
          quantity: Number(item.quantity),
          unitPrice: Number(item.unitPrice),
        })),
        ...(canAdjustBilling && discountAmount && discountType === 'AMOUNT' ? { discountAmount: Number(discountAmount), ...(discountReason.trim() ? { discountReason: discountReason.trim() } : {}) } : {}),
        ...(canAdjustBilling && discountAmount && discountType === 'PERCENT' ? { discountPercent: Number(discountAmount), ...(discountReason.trim() ? { discountReason: discountReason.trim() } : {}) } : {}),
        ...(featureFlags.billingBookingCoupon && canApplyCoupon && appliedCoupon?.verified
          ? { couponCode: appliedCoupon.code }
          : {}),
        applyGst,
        taxType,
        ...(canCollectPayment && collectNow && paymentParts[0]?.amount ? {
          payment: {
            amount: Number(paymentParts[0].amount),
            method: normalizePaymentMethod(paymentParts[0].method),
            paymentMode: 'MANUAL',
            ...(paymentParts[0].reference.trim() ? { referenceNumber: paymentParts[0].reference.trim() } : {}),
            idempotencyKey: paymentParts[0].idempotencyKey,
          },
        } : {}),
        idempotencyKey: invoiceKey.current,
      })
    },
    onSuccess: async (invoice) => {
      if (canCollectPayment && collectNow) {
        const remainingPayments = paymentParts.slice(1)
        for (let index = 0; index < remainingPayments.length; index += 1) {
          const payment = remainingPayments[index]
          try {
            await billingService.addPayment(invoice.id, {
              amount: Number(payment.amount),
              method: normalizePaymentMethod(payment.method),
              referenceNumber: payment.reference.trim() || undefined,
              idempotencyKey: payment.idempotencyKey,
            })
          } catch (error) {
            const failedAndPendingPayments = remainingPayments.slice(index).map((part) => ({
              amount: part.amount,
              method: part.method,
              reference: part.reference,
              idempotencyKey: part.idempotencyKey,
            }))
            const message = billingErrorMessage(error, 'The next split payment could not be confirmed.')
            const status = (error as { response?: { status?: number } })?.response?.status
            const uncertain = !status || status >= 500
            toast.error(message)
            await queryClient.invalidateQueries({ queryKey: ['billing-invoices'] })
            await queryClient.invalidateQueries({ queryKey: ['billing-dashboard'] })
            navigate(`/billing/invoices/${encodeURIComponent(invoice.id)}`, {
              state: {
                paymentRetries: failedAndPendingPayments.map((part, pendingIndex) => ({
                  ...part,
                  ...(pendingIndex === 0 ? { message, uncertain } : {}),
                })),
              },
            })
            return
          }
        }
      }
      await queryClient.invalidateQueries({ queryKey: ['billing-invoices'] })
      await queryClient.invalidateQueries({ queryKey: ['billing-dashboard'] })
      toast.success(collectNow ? 'Payment recorded successfully!' : 'Independent invoice generated.')
      navigate(`/billing/invoices/${encodeURIComponent(invoice.id)}`)
    },
    onError: (error) => {
      const status = (error as { response?: { status?: number } })?.response?.status
      toast.error(billingErrorMessage(error, status === 403
        ? 'You do not have permission to generate an invoice.'
        : status === 404
          ? 'The billing service could not find a required invoice resource.'
          : status === 409
            ? 'An invoice could not be created because the billing record conflicts with an existing record.'
            : status === 422
              ? 'The customer, items, discount, coupon, or payment was rejected. Check the entries and try again.'
              : status === 500
                ? 'The billing service is temporarily unavailable. Please try again.'
                : 'Unable to generate the invoice. Please try again.'))
    },
  })

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (createLock.current || !canCreateInvoice || !validItems || couponPending || previewPending
      || Boolean(appliedCoupon && (!appliedCoupon.verified || couponPreviewError))) return
    if (!validDiscount) {
      toast.error('Discount cannot exceed the invoice subtotal.')
      return
    }
    if (canCollectPayment && collectNow) {
      if (!validPaymentParts) {
        toast.error('Enter a valid amount for each payment.')
        return
      }
      if (paymentTotal > serverFinalAmount) {
        toast.error('Payment amount exceeds the invoice total.')
        return
      }
      if (paymentParts.some((payment) => !payment.method.trim())) {
        toast.error('Please select a payment method.')
        return
      }
    }
    createLock.current = true
    createMutation.mutate(undefined, { onSettled: () => { createLock.current = false } })
  }

  const updateItem = (index: number, patch: Partial<DraftItem>) => {
    invalidateSubmissionKeys()
    setItems((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, ...patch } : item))
  }
  const addCatalogItem = (item: DraftItem) => {
    invalidateSubmissionKeys()
    setItems((current) => {
      const existing = current.findIndex((entry) => entry.type === item.type && entry.catalogId === item.catalogId && item.catalogId)
      if (existing < 0) return [...current, item]
      return current.map((entry, index) => {
        if (index !== existing) return entry
        const nextQuantity = Number(entry.quantity) + 1
        if (entry.stockAvailable !== undefined && nextQuantity > entry.stockAvailable) return entry
        return { ...entry, quantity: String(nextQuantity) }
      })
    })
  }
  const addService = (service: Service) => {
    addCatalogItem({
      ...emptyItem('SERVICE'),
      catalogId: service.id,
      imageUrl: service.images?.find((image) => image.url)?.url,
      name: service.name,
      category: service.category?.name || '',
      unitPrice: String(service.basePrice),
    })
  }
  const addProduct = (stock: InventoryStock) => {
    const product = stock.product || stock.variant?.product
    const variant = stock.variant
    if (!product || !variant) return
    const available = Math.max(Number(stock.available ?? (stock.quantity - (stock.reservedQuantity ?? stock.reserved ?? 0))), 0)
    if (available < 1) return
    addCatalogItem({
      ...emptyItem('PRODUCT'),
      catalogId: String(variant.id || stock.id),
      imageUrl: product.images?.find((image) => image.isPrimary)?.url || product.images?.[0]?.url,
      name: product.name,
      category: product.category?.name || '',
      quantity: '1',
      unitPrice: String(variant.sellingPrice),
      stockAvailable: available,
      sku: variant.sku,
      unit: String(variant.stockUnit || variant.baseUnit || 'Units'),
    })
  }
  const serviceRows = (servicesQuery.data?.data || []).filter((service) => service.isActive)
  const productRows = (productQuery.data?.data || []).filter((stock) =>
    Boolean((stock.product || stock.variant?.product) && stock.variant),
  )
  const serviceSubtotal = items.filter((item) => item.type === 'SERVICE')
    .reduce((total, item) => total + Number(item.quantity || 0) * Number(item.unitPrice || 0), 0)
  const productSubtotal = items.filter((item) => item.type === 'PRODUCT')
    .reduce((total, item) => total + Number(item.quantity || 0) * Number(item.unitPrice || 0), 0)
  const subtotal = serviceSubtotal + productSubtotal
  const discountValue = canAdjustBilling ? Number(discountAmount || 0) : 0
  const validDiscount = Number.isFinite(discountValue) && discountValue >= 0 && discountValue <= subtotal
  const paymentTotal = Math.round(paymentParts.reduce((total, payment) => total + Number(payment.amount || 0), 0) * 100) / 100
  const validPaymentParts = paymentParts.length > 0 && paymentParts.every((payment) =>
    /^[0-9]+(?:\.[0-9]{1,2})?$/.test(payment.amount)
    && Number.isFinite(Number(payment.amount))
    && Number(payment.amount) > 0
    && Boolean(payment.method.trim()),
  )
  const updatePayment = (id: string, patch: Partial<DraftPayment>) => {
    invalidateSubmissionKeys()
    setPaymentParts((current) => current.map((payment) => payment.id === id
      ? { ...payment, ...patch, idempotencyKey: createIdempotencyKey('payment') }
      : payment))
  }
  const taxPreview = calculateGSTPreview(
    subtotal,
    0,
    gstQuery.data,
    previewTaxType,
    applyGst,
    canAdjustBilling && discountAmount ? Number(discountAmount) : 0,
    items.map((item) => ({
      category: item.type,
      amount: Number(item.quantity || 0) * Number(item.unitPrice || 0),
    })),
  )
  const serverPreviewReady = Boolean(preview && Number.isFinite(Number(preview.grandTotal)))
  const serverFinalAmount = serverPreviewReady
    ? Number(preview?.grandTotal)
    : taxPreview.finalAmount
  const activeCouponCode = appliedCoupon?.code ?? ''
  const buildPreviewInput = useCallback((code?: string) => ({
    ...(initialCustomer?.id ? { customerId: initialCustomer.id } : {}),
    ...(salonId ? { branchId: salonId } : {}),
    subtotal,
    items: items.map((item) => ({
      itemType: item.type,
      ...(item.catalogId
        ? item.type === 'SERVICE' ? { serviceId: item.catalogId } : { variantId: item.catalogId }
        : {}),
      name: item.name,
      category: item.category,
      quantity: Number(item.quantity),
      amount: Number(item.unitPrice),
    })),
    ...(discountType === 'PERCENT' && discountAmount
      ? { discountPercent: Number(discountAmount), discountReason }
      : {}),
    ...(discountType === 'AMOUNT' && discountAmount
      ? { discountAmount: Number(discountAmount), discountReason }
      : {}),
    ...(code ? { couponCode: code } : {}),
    applyGst,
    taxType: previewTaxType === 'INTER_STATE' ? 'IGST' : 'CGST_SGST',
  }), [
    initialCustomer, salonId, subtotal, items, discountType, discountAmount, discountReason,
    applyGst, previewTaxType,
  ])
  useEffect(() => {
    if (!featureFlags.billingBookingCoupon || !items.length) return
    let active = true
    const timer = window.setTimeout(async () => {
      setPreviewPending(true)
      setPreview(null)
      try {
        if (activeCouponCode && (!initialCustomer?.id || items.some((item) => !item.catalogId))) {
          throw new Error('Coupons require an existing salon customer and catalogue-priced items.')
        }
        const next = await billingService.previewInvoice(buildPreviewInput(activeCouponCode || undefined))
        if (!active) return
        setPreview(next)
        setCouponPreviewError('')
        if (activeCouponCode && record(next.coupon).code) {
          setAppliedCoupon((current) => current?.code === activeCouponCode
            ? {
              ...current,
              discount: Number(next.discount ?? 0),
              verified: true,
              discountType: typeof record(next.coupon).discountType === 'string'
                ? String(record(next.coupon).discountType)
                : current.discountType,
              discountValue: Number(record(next.coupon).discountValue ?? 0) || current.discountValue,
            }
            : current)
        }
      } catch (error) {
        if (!active) return
        if (activeCouponCode) {
          setCouponPreviewError(billingErrorMessage(error, 'The applied coupon could not be recalculated.'))
          setAppliedCoupon((current) => current?.code === activeCouponCode ? { ...current, verified: false } : current)
        } else {
          setCouponPreviewError(billingErrorMessage(error, 'Unable to preview invoice totals.'))
        }
      } finally {
        if (active) setPreviewPending(false)
      }
    }, 300)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [buildPreviewInput, activeCouponCode, initialCustomer, items])

  return (
    <div className="space-y-6">
      <header>
        <p className="text-sm font-medium text-primary">{initialCustomer ? 'Customer bill' : 'Walk-in bill'}</p>
        <h2 className="mt-1 text-2xl font-bold tracking-tight">Invoice items</h2>
        <p className="mt-2 text-sm text-muted-foreground">Add services and retail products. Tax and final totals are validated by the billing service.</p>
      </header>

      <form className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)]" onSubmit={submit}>
        <div className="min-w-0 space-y-6">
          <section className="space-y-4 rounded-xl border bg-card p-5">
            <h3 className="font-semibold">Customer information</h3>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="space-y-2 text-sm"><span>Customer name *</span><Input required value={customer.name} onChange={(event) => { invalidateSubmissionKeys(); setCustomer({ ...customer, name: event.target.value }) }} /></label>
              <label className="space-y-2 text-sm"><span>Mobile number *</span><Input required type="tel" value={customer.mobile} onChange={(event) => { invalidateSubmissionKeys(); setCustomer({ ...customer, mobile: event.target.value }) }} /></label>
              <label className="space-y-2 text-sm"><span>Email</span><Input type="email" value={customer.email} onChange={(event) => { invalidateSubmissionKeys(); setCustomer({ ...customer, email: event.target.value }) }} /></label>
              <label className="space-y-2 text-sm sm:col-span-2"><span>Address</span><Input value={customer.address} onChange={(event) => { invalidateSubmissionKeys(); setCustomer({ ...customer, address: event.target.value }) }} /></label>
            </div>
          </section>

          <section className="space-y-4 rounded-xl border bg-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-semibold">Invoice items</h3>
              <div className="flex flex-wrap gap-2">
                {servicesEnabled && <Button type="button" size="sm" variant="outline" onClick={() => setServicePickerOpen(true)}><Plus className="mr-1 h-4 w-4" />Add Services</Button>}
                {hasModuleAccess('inventory') && <Button type="button" size="sm" variant="outline" onClick={() => setProductPickerOpen(true)}><Plus className="mr-1 h-4 w-4" />Add Products</Button>}
                <Button type="button" size="sm" variant="ghost" onClick={() => { invalidateSubmissionKeys(); setItems((current) => [...current, emptyItem()]) }}><Plus className="mr-1 h-4 w-4" />Manual item</Button>
              </div>
            </div>
            {!items.length && <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">Add a service, retail product, or manual invoice item to get started.</p>}
            <div className="space-y-3">
              {items.map((item, index) => (
                <div key={`${item.catalogId || 'manual'}-${index}`} className="grid gap-3 rounded-lg border p-4 sm:grid-cols-[auto_1fr_110px_130px_auto] sm:items-center">
                  <div className="flex h-14 w-14 items-center justify-center overflow-hidden rounded-md bg-muted">
                    {item.imageUrl ? <img src={item.imageUrl} alt="" className="h-full w-full object-cover" loading="lazy" /> : <ImageIcon className="h-5 w-5 text-muted-foreground" />}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2"><span className="font-medium">{item.name || 'New manual item'}</span><span className="rounded-full bg-muted px-2 py-0.5 text-xs">{item.type}</span></div>
                    <p className="text-xs text-muted-foreground">{item.category || (item.type === 'PRODUCT' ? item.sku : '') || 'Edit item details below'}</p>
                    {item.stockAvailable !== undefined && <p className="text-xs text-muted-foreground">Available: {item.stockAvailable} {item.unit}</p>}
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      <Input aria-label={`Name for item ${index + 1}`} placeholder="Item name" required value={item.name} onChange={(event) => updateItem(index, { name: event.target.value })} />
                      <Input aria-label={`Category for item ${index + 1}`} placeholder="Category" value={item.category} onChange={(event) => updateItem(index, { category: event.target.value })} />
                    </div>
                  </div>
                  <label className="space-y-1 text-sm"><span>Quantity</span><Input required type="number" min="1" max={item.stockAvailable} step="1" value={item.quantity} onChange={(event) => updateItem(index, { quantity: event.target.value })} /></label>
                  <label className="space-y-1 text-sm"><span>Unit price</span><Input required type="number" min="0" step="0.01" value={item.unitPrice} onChange={(event) => updateItem(index, { unitPrice: event.target.value })} /></label>
                  <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-end">
                    <strong className="tabular-nums">{money(Number(item.quantity || 0) * Number(item.unitPrice || 0))}</strong>
                    <Button type="button" size="icon" variant="ghost" aria-label={`Remove item ${index + 1}`} onClick={() => { invalidateSubmissionKeys(); setItems((current) => current.filter((_, itemIndex) => itemIndex !== index)) }}><Trash2 className="h-4 w-4" /></Button>
                  </div>
                  {item.stockAvailable !== undefined && Number(item.quantity) > item.stockAvailable && <p role="alert" className="text-xs text-destructive sm:col-span-5">Requested quantity exceeds available stock.</p>}
                </div>
              ))}
            </div>
          </section>
        </div>

        <aside className="h-fit space-y-4 rounded-xl border bg-card p-5 shadow-sm lg:sticky lg:top-6">
          <h3 className="font-semibold">Billing summary</h3>
          <dl className="space-y-2 border-b pb-4 text-sm">
            <div className="flex justify-between gap-3"><dt>Services</dt><dd className="font-medium tabular-nums">{money(serviceSubtotal)}</dd></div>
            <div className="flex justify-between gap-3"><dt>Products</dt><dd className="font-medium tabular-nums">{money(productSubtotal)}</dd></div>
            <div className="flex justify-between gap-3 text-base"><dt>Subtotal preview</dt><dd className="font-semibold tabular-nums">{money(subtotal)}</dd></div>
            {discountValue > 0 && <div className="flex justify-between gap-3"><dt>Discount</dt><dd className="font-medium tabular-nums">−{money(discountValue)}</dd></div>}
            {previewPending && <p role="status" className="text-xs text-muted-foreground">Updating totals…</p>}
            {featureFlags.billingBookingCoupon && preview && serverPreviewReady && (
              <>
                {Number(record(preview.billDiscount).amount || 0) > 0 && <div className="flex justify-between gap-3"><dt>Discount{discountType === 'PERCENT' ? ` (${discountAmount}%)` : ''}</dt><dd>−{money(Number(record(preview.billDiscount).amount))}</dd></div>}
                {record(preview.coupon).code && <div className="flex justify-between gap-3"><dt>Coupon ({String(record(preview.coupon).code)})</dt><dd>−{money(Number(preview.discount || 0))}</dd></div>}
                <div className="flex justify-between gap-3 font-semibold"><dt>Grand total</dt><dd>{money(Number(preview.grandTotal))}</dd></div>
                {Number(preview.youSaved || 0) > 0 && <p className="text-xs font-medium text-emerald-700">You saved {money(Number(preview.youSaved))}</p>}
              </>
            )}
          </dl>
          {canAdjustBilling && (
            <>
              <div className="space-y-2 text-sm">
                <span className="block">Discount</span>
                <div className="flex gap-1 rounded-md border p-1">
                  <Button type="button" size="sm" variant={discountType === 'AMOUNT' ? 'secondary' : 'ghost'} onClick={() => setDiscountType('AMOUNT')}>₹</Button>
                  <Button type="button" size="sm" variant={discountType === 'PERCENT' ? 'secondary' : 'ghost'} onClick={() => setDiscountType('PERCENT')}>%</Button>
                </div>
                <Input type="number" min="0" max={discountType === 'PERCENT' ? 100 : subtotal} step="0.01" value={discountAmount} onChange={(event) => { invalidateSubmissionKeys(); setDiscountAmount(event.target.value) }} />
                {Number(discountAmount) > 0 && <Input value={discountReason} onChange={(event) => { invalidateSubmissionKeys(); setDiscountReason(event.target.value) }} placeholder="Discount reason" />}
              </div>
            </>
          )}
          <section className="space-y-3 rounded-lg border p-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h4 className="text-sm font-semibold">GST Configuration</h4>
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
                  invalidateSubmissionKeys()
                  setGstChoice({ locationId: salonId || '', enabled: event.target.checked })
                }}
                aria-label="Apply GST to this invoice"
              />
            </label>
            {applyGst && (
              <dl className="space-y-1 border-t pt-2 text-xs">
                <div className="flex justify-between"><dt>Service subtotal</dt><dd>{money(serviceSubtotal)}</dd></div>
                <div className="flex justify-between"><dt>Service GST ({taxPreview.serviceGstRate}%)</dt><dd>{money(taxPreview.serviceGstAmount)}</dd></div>
                <div className="flex justify-between"><dt>Product subtotal</dt><dd>{money(productSubtotal)}</dd></div>
                <div className="flex justify-between"><dt>Product GST ({taxPreview.productGstRate}%)</dt><dd>{money(taxPreview.productGstAmount)}</dd></div>
                {previewTaxType === 'INTRA_STATE' ? (
                  <>
                    <div className="flex justify-between"><dt>CGST ({taxPreview.cgstRate}%)</dt><dd>{money(taxPreview.cgstAmount)}</dd></div>
                    <div className="flex justify-between"><dt>SGST ({taxPreview.sgstRate}%)</dt><dd>{money(taxPreview.sgstAmount)}</dd></div>
                  </>
                ) : <div className="flex justify-between"><dt>IGST ({taxPreview.igstRate}%)</dt><dd>{money(taxPreview.igstAmount)}</dd></div>}
                <div className="flex justify-between font-medium"><dt>Total GST</dt><dd>{money(taxPreview.totalTaxAmount)}</dd></div>
              </dl>
            )}
            {!applyGst && <p className="text-xs text-muted-foreground">GST is off. Enable the checkbox to include GST in the bill total.</p>}
            {applyGst && <p className="text-xs text-muted-foreground">Service and product GST rates are loaded from the salon configuration. The backend confirms final invoice totals.</p>}
            {gstQuery.isLoading && <p role="status" className="text-xs text-muted-foreground">Loading salon tax configuration…</p>}
            {gstQuery.isError && <p role="alert" className="text-xs text-destructive">GST settings could not be loaded. Retry before generating an invoice.</p>}
          </section>
          <div className="flex justify-between gap-3 border-b pb-3 text-base font-semibold"><span>Grand total</span><span>{money(serverFinalAmount)}</span></div>
          {canCollectPayment && (
            <>
              <fieldset className="space-y-3">
                <legend className="text-sm font-semibold">Payment</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  <button type="button" aria-pressed={collectNow} onClick={() => { invalidateSubmissionKeys(); setCollectNow(true) }} className={`rounded-lg border p-3 text-left text-sm transition-colors ${collectNow ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'hover:bg-muted/50'}`}>
                    <span className="block font-medium">Collect payment now</span><span className="mt-1 block text-xs text-muted-foreground">Paid in full or partial payment</span>
                  </button>
                  <button type="button" aria-pressed={!collectNow} onClick={() => { invalidateSubmissionKeys(); setCollectNow(false) }} className={`rounded-lg border p-3 text-left text-sm transition-colors ${!collectNow ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'hover:bg-muted/50'}`}>
                    <span className="block font-medium">Pay later</span><span className="mt-1 block text-xs text-muted-foreground">Generate an unpaid invoice</span>
                  </button>
                </div>
              </fieldset>
              {collectNow && (
                <div className="space-y-3">
                  {paymentParts.map((payment, index) => (
                    <fieldset key={payment.id} className="space-y-2 rounded-lg border p-3">
                      <div className="flex items-center justify-between">
                        <legend className="text-sm font-medium">Payment {index + 1}</legend>
                        {paymentParts.length > 1 && <Button type="button" size="sm" variant="ghost" onClick={() => { invalidateSubmissionKeys(); setPaymentParts((current) => current.filter((part) => part.id !== payment.id)) }}>Remove</Button>}
                      </div>
                      <label className="block space-y-1 text-sm">
                        <span>Amount</span>
                        <Input type="number" min="0.01" max={serverFinalAmount} step="0.01" required value={payment.amount} onChange={(event) => updatePayment(payment.id, { amount: event.target.value })} placeholder="Enter amount" />
                      </label>
                      <div className="grid grid-cols-3 gap-2">
                        {[
                          ['CASH', 'Cash'], ['UPI', 'UPI'], ['GOOGLE_PAY', 'Google Pay'],
                          ['PHONEPE', 'PhonePe'], ['PAYTM', 'Paytm'], ['AMAZON_PAY', 'Amazon Pay'],
                          ['CARD', 'Card'], ['BANK_TRANSFER', 'Bank transfer'], ['OTHER', 'Other'],
                        ].map(([value, label]) => (
                          <button key={value} type="button" aria-pressed={payment.method === value} onClick={() => updatePayment(payment.id, { method: value })} className={`min-h-10 rounded-md border px-2 py-2 text-xs font-medium transition-colors ${payment.method === value ? 'border-primary bg-primary/5 text-primary' : 'hover:bg-muted/50'}`}>{label}</button>
                        ))}
                      </div>
                      <label className="block space-y-1 text-sm"><span>Reference number (optional)</span><Input value={payment.reference} onChange={(event) => updatePayment(payment.id, { reference: event.target.value })} /></label>
                    </fieldset>
                  ))}
                  <Button type="button" size="sm" variant="outline" onClick={() => {
                    invalidateSubmissionKeys()
                    setPaymentParts((current) => [...current, createPaymentDraft()])
                  }}>
                    <Plus className="mr-1 h-4 w-4" />Add split payment
                  </Button>
                  <div className="flex justify-between border-t pt-2 text-sm">
                    <span>Total paid now</span>
                    <strong>{money(paymentTotal)}</strong>
                  </div>
                  {!validPaymentParts && <p role="alert" className="text-xs text-destructive">Enter a positive amount with no more than two decimal places for each payment.</p>}
                  {paymentTotal > serverFinalAmount && (
                    <p role="alert" className="text-xs text-destructive">Combined payments exceed the invoice total.</p>
                  )}
                </div>
              )}
            </>
          )}
          {featureFlags.billingBookingCoupon && canApplyCoupon && (
            <section className="space-y-3 rounded-lg border p-3" aria-label="Coupon">
              <p className="text-sm font-semibold">Coupon / discount</p>
              {appliedCoupon ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-emerald-200 bg-emerald-50 p-3">
                  <div>
                    <p className="text-sm font-semibold text-emerald-900">✓ {appliedCoupon.verified ? 'Applied Coupon' : 'Revalidation required'}: {appliedCoupon.code}</p>
                    <p className="text-xs text-emerald-800">{appliedCoupon.verified ? `Discount: ${money(appliedCoupon.discount)}` : 'Update the bill or reapply this coupon.'}</p>
                  </div>
                  <Button type="button" size="sm" variant="outline" onClick={() => {
                    invalidateSubmissionKeys()
                    setCouponCode('')
                    setAppliedCoupon(null)
                    setCouponError('')
                    setCouponPreviewError('')
                    toast.success('Coupon removed.')
                  }}>Remove coupon</Button>
                </div>
              ) : null}
              <div className="flex gap-2">
                <Input value={couponCode} onChange={(event) => {
                  setCouponCode(event.target.value.toUpperCase())
                  setCouponError('')
                }} placeholder="Enter coupon code" aria-label="Coupon code" />
                <Button type="button" variant="outline" disabled={!couponCode.trim() || couponPending || previewPending} onClick={async () => {
                  if (!couponCode.trim()) return
                  setCouponPending(true)
                  setCouponError('')
                  if (!initialCustomer?.id || items.some((item) => !item.catalogId)) {
                    setCouponError('Coupons require an existing salon customer and catalogue-priced items.')
                    setCouponPending(false)
                    return
                  }
                  try {
                    const code = couponCode.trim().toUpperCase()
                    const result = await billingService.previewInvoice(buildPreviewInput(code))
                    const coupon = record(result.coupon)
                    if (typeof coupon.code !== 'string' || !coupon.code) {
                      throw new Error('The billing service did not confirm this coupon.')
                    }
                    const discount = Number(result.discount ?? 0)
                    setAppliedCoupon({
                      code,
                      discount,
                      verified: true,
                      discountType: typeof coupon.discountType === 'string' ? coupon.discountType : undefined,
                      discountValue: Number(coupon.discountValue ?? 0) || undefined,
                    })
                    setPreview(result)
                    setCouponPreviewError('')
                    toast.success(discount > 0 ? `Coupon applied. You saved ${money(discount)}.` : 'Coupon is valid.')
                  } catch (error) {
                    setCouponError(billingErrorMessage(error, 'Coupon could not be applied.'))
                  } finally {
                    setCouponPending(false)
                  }
                }}>{couponPending ? 'Applying…' : 'Apply coupon'}</Button>
              </div>
              {couponError && <p role="alert" className="text-xs text-destructive">{couponError}</p>}
              {couponPreviewError && <p role="alert" className="text-xs text-destructive">{couponPreviewError}</p>}
              <Button type="button" size="sm" variant="link" className="h-auto p-0" onClick={async () => {
                try {
                  const offers = await billingService.getAvailableCouponsForCart({
                    customerId: initialCustomer?.id,
                    items: items.map((item) => ({
                      itemType: item.type,
                      ...(item.catalogId ? item.type === 'SERVICE' ? { serviceId: item.catalogId } : { variantId: item.catalogId } : {}),
                      quantity: Number(item.quantity),
                      amount: Number(item.unitPrice),
                    })),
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
          {gstQuery.data && (
            <p className="rounded-md bg-muted/50 p-3 text-xs text-muted-foreground">
              Salon GST configuration loaded ({gstQuery.data.isActive ? 'active' : 'inactive'}). The server calculates the invoice tax.
            </p>
          )}
          {gstQuery.isError && <p role="status" className="rounded-md bg-amber-50 p-3 text-xs text-amber-900">Could not load the GST configuration preview. The billing service will validate tax when the invoice is generated.</p>}
          {!salonId && <p role="status" className="rounded-md bg-amber-50 p-3 text-xs text-amber-900">Salon GST configuration is not available in this session. The billing service remains responsible for tax calculation.</p>}
          <p className="border-t pt-3 text-xs text-muted-foreground">{collectNow ? 'Your manual payment is included with invoice generation and recorded using the selected payment option.' : 'Generate the invoice now and collect payment later from invoice details.'}</p>
          <Button className="w-full py-6 text-base font-semibold" type="submit" disabled={!canCreateInvoice || permissionsLoading || !customer.name.trim() || !customer.mobile.trim() || !validItems || !validDiscount || createMutation.isPending || couponPending || previewPending || Boolean(couponPreviewError) || Boolean(appliedCoupon && !appliedCoupon.verified) || (collectNow && (!validPaymentParts || paymentTotal > serverFinalAmount))}>
            {createMutation.isPending ? 'Generating…' : 'GENERATE INVOICE'}
          </Button>
        </aside>
      </form>

      <Dialog open={servicePickerOpen} onOpenChange={setServicePickerOpen}>
        <DialogContent className="max-w-5xl">
          <DialogHeader>
            <DialogTitle>Select Services</DialogTitle>
            <DialogDescription>Search the active salon service catalog. Adding a service keeps this selector open.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input className="pl-9 pr-20" placeholder="Search service or category" value={serviceSearch} onChange={(event) => { setServiceSearch(event.target.value); setServicePage(1) }} />
              {serviceSearch && <Button type="button" variant="ghost" size="sm" className="absolute right-1 top-1/2 -translate-y-1/2" onClick={() => { setServiceSearch(''); setServicePage(1) }}>Clear</Button>}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant={!serviceCategoryId ? 'default' : 'outline'} onClick={() => { setServiceCategoryId(''); setServicePage(1) }}>All Services</Button>
              {(serviceCategoriesQuery.data || []).filter((category) => category.isActive).map((category) => (
                <Button key={category.id} type="button" size="sm" variant={serviceCategoryId === category.id ? 'default' : 'outline'} onClick={() => { setServiceCategoryId(category.id); setServicePage(1) }}>{category.name}</Button>
              ))}
            </div>
            {serviceCategoriesQuery.isError && <p role="status" className="text-sm text-amber-800">Categories could not be loaded. You can still browse all services.</p>}
            {servicesQuery.isLoading || serviceQuerySearch !== serviceSearch.trim()
              ? <div role="status" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 6 }, (_, index) => <div key={index} className="h-56 animate-pulse rounded-lg bg-muted" />)}</div>
              : servicesQuery.isError
                ? <div role="alert" className="flex items-center justify-between gap-3 rounded-lg border border-destructive/40 p-4 text-sm text-destructive"><span>{billingErrorMessage(servicesQuery.error, 'Unable to load salon services.')}</span><Button type="button" size="sm" variant="outline" onClick={() => void servicesQuery.refetch()}>Retry</Button></div>
                : !serviceRows.length
                  ? <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">No active services match this search.</p>
                  : <div className="grid max-h-[55vh] gap-3 overflow-y-auto p-1 sm:grid-cols-2 lg:grid-cols-3">
                    {serviceRows.map((service) => {
                      const count = items.filter((item) => item.catalogId === service.id).reduce((total, item) => total + Number(item.quantity), 0)
                      const image = service.images?.[0]?.url
                      return <article key={service.id} className="overflow-hidden rounded-xl border bg-card">
                        <div className="relative flex h-36 items-center justify-center bg-muted">
                          <ImageIcon className="h-8 w-8 text-muted-foreground" />
                          {image && <img src={image} alt="" className="absolute inset-0 h-full w-full object-cover" loading="lazy" onError={(event) => event.currentTarget.remove()} />}
                        </div>
                        <div className="space-y-2 p-4">
                          <div className="flex items-start justify-between gap-2"><div className="min-w-0"><h3 className="truncate font-semibold">{service.name}</h3><p className="text-xs text-muted-foreground">{service.category?.name || 'Service'} · {service.baseDuration} min</p></div><strong className="shrink-0">{money(service.basePrice)}</strong></div>
                          <Button type="button" className="w-full" variant={count ? 'secondary' : 'default'} onClick={() => addService(service)}><Plus className="mr-1 h-4 w-4" />{count ? `Add another · ${count} selected` : 'Add service'}</Button>
                        </div>
                      </article>
                    })}
                  </div>}
            {Number(record(servicesQuery.data?.meta).pages ?? record(servicesQuery.data?.meta).totalPages ?? 1) > 1 && <PaginationControls page={servicePage} pages={Number(record(servicesQuery.data?.meta).pages ?? record(servicesQuery.data?.meta).totalPages ?? 1)} setPage={setServicePage} isFetching={servicesQuery.isFetching} ariaLabel="Service catalog pagination" />}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={productPickerOpen} onOpenChange={setProductPickerOpen}>
        <DialogContent className="max-w-5xl">
          <DialogHeader>
            <DialogTitle>Select Retail Products</DialogTitle>
            <DialogDescription>Products and available stock are loaded from this salon’s inventory.</DialogDescription>
          </DialogHeader>
          {!hasModuleAccess('inventory')
            ? <p role="alert" className="rounded-lg border border-destructive/40 p-4 text-sm text-destructive">You do not have access to salon inventory.</p>
            : <div className="space-y-4">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input className="pl-9 pr-20" placeholder="Search product, SKU, or barcode" value={productSearch} onChange={(event) => { setProductSearch(event.target.value); setProductPage(1) }} />
                {productSearch && <Button type="button" variant="ghost" size="sm" className="absolute right-1 top-1/2 -translate-y-1/2" onClick={() => { setProductSearch(''); setProductPage(1) }}>Clear</Button>}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" variant={!productCategoryId ? 'default' : 'outline'} onClick={() => { setProductCategoryId(''); setProductPage(1) }}>All Products</Button>
                {(productCategoriesQuery.data || []).filter((category) => category.isActive).map((category) => (
                  <Button key={category.id} type="button" size="sm" variant={productCategoryId === category.id ? 'default' : 'outline'} onClick={() => { setProductCategoryId(category.id); setProductPage(1) }}>{category.name}</Button>
                ))}
              </div>
              {productQuery.isLoading || productQuerySearch !== productSearch.trim()
                ? <div role="status" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 6 }, (_, index) => <div key={index} className="h-56 animate-pulse rounded-lg bg-muted" />)}</div>
                : productQuery.isError
                  ? <div role="alert" className="flex items-center justify-between gap-3 rounded-lg border border-destructive/40 p-4 text-sm text-destructive"><span>{billingErrorMessage(productQuery.error, 'Unable to load salon inventory.')}</span><Button type="button" size="sm" variant="outline" onClick={() => void productQuery.refetch()}>Retry</Button></div>
                  : !productRows.length
                    ? <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">No in-stock products match this search.</p>
                    : <div className="grid max-h-[55vh] gap-3 overflow-y-auto p-1 sm:grid-cols-2 lg:grid-cols-3">
                      {productRows.map((stock) => {
                        const product = stock.product || stock.variant?.product
                        const variant = stock.variant
                        if (!product || !variant) return null
                        const available = Math.max(Number(stock.available ?? (stock.quantity - (stock.reservedQuantity ?? stock.reserved ?? 0))), 0)
                        const image = product.images?.find((entry) => entry.isPrimary)?.url || product.images?.[0]?.url
                        const selected = items.find((item) => item.catalogId === String(variant.id || stock.id))
                        return <article key={String(variant.id || stock.id)} className="overflow-hidden rounded-xl border bg-card">
                          <div className="relative flex h-36 items-center justify-center bg-muted">
                            <Package className="h-8 w-8 text-muted-foreground" />
                            {image && <img src={image} alt="" className="absolute inset-0 h-full w-full object-cover" loading="lazy" onError={(event) => event.currentTarget.remove()} />}
                          </div>
                          <div className="space-y-2 p-4">
                            <div className="flex items-start justify-between gap-2"><div className="min-w-0"><h3 className="truncate font-semibold">{product.name}</h3><p className="truncate text-xs text-muted-foreground">SKU: {variant.sku || '—'} · {product.category?.name || 'Product'}</p><p className="text-xs text-muted-foreground">Available: {available} {variant.stockUnit || variant.baseUnit || 'Units'}</p></div><strong className="shrink-0">{money(variant.sellingPrice)}</strong></div>
                            <Button type="button" className="w-full" variant={selected ? 'secondary' : 'default'} disabled={available < 1 || Boolean(selected && Number(selected.quantity) >= available)} onClick={() => addProduct(stock)}><Plus className="mr-1 h-4 w-4" />{available < 1 ? 'Out of stock' : selected ? `Add another · ${selected.quantity} selected` : 'Add product'}</Button>
                          </div>
                        </article>
                      })}
                    </div>}
              {productQuery.data?.meta.pages && productQuery.data.meta.pages > 1 && <PaginationControls page={productPage} pages={productQuery.data.meta.pages} setPage={setProductPage} isFetching={productQuery.isFetching} ariaLabel="Product catalog pagination" />}
            </div>}
        </DialogContent>
      </Dialog>
    </div>
  )
}
