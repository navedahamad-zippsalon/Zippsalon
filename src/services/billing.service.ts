import apiClient from '@/lib/api-client'

export type InvoiceStatus = 'PAID' | 'PARTIAL' | 'UNPAID' | string

export interface InvoiceRecord {
  id: string
  invoiceNumber: string
  salonId?: string
  branchId?: string
  gstEnabled?: boolean
  taxMode?: string
  taxType?: string | null
  taxPricingMode?: string
  bookingId?: string
  bookingNumber?: string
  customerGstin?: string | null
  customerBusinessName?: string | null
  customerGstAddress?: string | null
  customerGstSnapshot?: Record<string, unknown> | null
  source?: 'BOOKING' | 'INDEPENDENT' | string
  invoiceDate: string
  customer: {
    name?: string
    firstName?: string
    lastName?: string
    mobile?: string
    phone?: string
    email?: string
    address?: string | Record<string, unknown>
  }
  subtotal: number
  discount: number
  couponDiscount: number
  couponCode?: string | null
  discountPercent?: number
  discountReason?: string | null
  discountBreakdown?: Record<string, unknown>
  gst: number
  grandTotal: number
  paidAmount: number
  balance: number
  paymentStatus: InvoiceStatus
  payments?: PaymentRecord[]
  revisions?: Array<Record<string, unknown>>
  creditNotes?: InvoiceCreditNoteRecord[]
  items?: Array<{
    id?: string
    name: string
    category?: string
    quantity: number
    unitPrice: number
    price: number
    amount: number
    gst?: number
    [key: string]: unknown
  }>
  salon?: {
    name?: string
    address?: string | Record<string, unknown>
    phone?: string
    email?: string
    gstin?: string
    logo?: string
  }
  cgstAmount?: number
  sgstAmount?: number
  igstAmount?: number
  taxableAmount?: number
  serviceTaxableAmount?: number
  productTaxableAmount?: number
  serviceGstRate?: number
  productGstRate?: number
  serviceGst?: number
  productGst?: number
  [key: string]: unknown
}

export interface PaymentRecord {
  id: string
  amount: number
  method: string
  status?: string
  transactionReference?: string
  paymentDate: string
  notes?: string
  confirmedBy?: { firstName?: string; lastName?: string; name?: string } | string
  refunds?: InvoiceRefundRecord[]
}

export interface PaymentRequestRecord {
  id: string
  type: 'PAYMENT_LINK' | 'UPI_QR'
  status: 'ACTIVE' | 'COMPLETED' | 'CANCELLED' | 'EXPIRED' | string
  amount: number
  shortUrl?: string | null
  imageUrl?: string | null
  expiresAt?: string | null
  sentVia?: string | null
  gatewayEntityId?: string | null
  paymentId?: string | null
}

export interface InvoiceRefundRecord {
  id: string
  amount: number
  status?: string
  reason?: string
  taxableAmount?: number
  cgstAdjustment?: number
  sgstAdjustment?: number
  igstAdjustment?: number
  totalTaxAdjustment?: number
  refundReference?: string
  processedAt?: string
  [key: string]: unknown
}

export interface InvoiceCreditNoteRecord {
  id: string
  creditNoteNumber: string
  amount: number
  taxableAmount?: number
  totalGst?: number
  cgst?: number
  sgst?: number
  igst?: number
  taxMode?: string
  reason?: string
  createdAt?: string
  itemSnapshot?: Array<{ invoiceItemId: string; quantity: number; [key: string]: unknown }>
  [key: string]: unknown
}

export interface InvoicePaymentResult {
  payment: PaymentRecord
  invoice: InvoiceRecord
  billId: string
  paymentStatus: string
  totalAmount: number
  paidAmount: number
  remainingAmount: number
}

export interface InvoicePage {
  data: InvoiceRecord[]
  pagination: { page: number; limit: number; total: number; totalPages: number }
}

export interface BillingDashboardData {
  todayRevenue: number
  totalInvoices: number
  paidInvoices: number
  partiallyPaidInvoices: number
  unpaidInvoices: number
  outstandingAmount: number
  revenueSeries: Array<{ label: string; revenue: number }>
  paymentMethods: Array<{ method: string; amount: number }>
}

export interface UpsellService {
  id: string
  name: string
  description?: string | null
  imageUrl?: string | null
  category?: string | null
  price: number
  duration: number
  estimatedConsumption?: Array<{ productName: string; quantity: number | string; unit: string }>
}

export interface UpsellRecommendation {
  id?: string
  sourceServiceId: string
  recommendedServiceId: string
  priority: number
  isActive: boolean
  sourceService?: { id: string; name: string }
  recommendedService?: { id: string; name: string }
}

export interface InvoiceFilters {
  page: number
  limit: number
  search?: string
  invoiceNumber?: string
  bookingId?: string
  customerName?: string
  mobile?: string
  paymentStatus?: string
  paymentMethod?: string
  startDate?: string
  endDate?: string
}

export interface BookingSearchFilters {
  bookingNumber?: string
  mobile?: string
}

export interface BillingBookingFilters {
  search?: string
  customerId?: string
  bookingId?: string
  phone?: string
  mobile?: string
  customerName?: string
  email?: string
  bookingDate?: string
  startDate?: string
  endDate?: string
  period?: 'TODAY' | 'YESTERDAY' | 'THIS_WEEK'
  staffId?: string
  bookingStatus?: string
  billingStatus?: 'NOT_BILLED' | 'DRAFT' | 'UNPAID' | 'PARTIALLY_PAID' | 'PAID' | 'CANCELLED'
  paymentStatus?: string
  invoiceStatus?: string
  unbilledOnly?: boolean
  sortBy?: 'appointmentDate' | 'createdAt'
  sortOrder?: 'asc' | 'desc'
  salonId?: string
  branchId?: string
  page?: number
  limit?: number
}

export const billingBookingSearchFilters = (value: string): Pick<BillingBookingFilters, 'search' | 'mobile'> => {
  const search = value.trim()
  const digits = search.replace(/\D/g, '')
  return digits.length >= 10 && digits.length <= 15 && search.length <= 30 && !/[a-z]/i.test(search)
    ? { mobile: search }
    : { search }
}

export const normalizePaymentMethod = (method: string) => {
  return method.trim().toUpperCase()
}

export const billingErrorMessage = (error: unknown, fallback: string) => {
  const failure = error as {
    response?: {
      status?: number
      headers?: Record<string, unknown>
      data?: { code?: unknown; message?: unknown; error?: unknown; errors?: unknown }
    }
    isAxiosError?: boolean
    code?: string
    message?: string
  }
  const responseData = failure?.response?.data
  const code = typeof responseData?.code === 'string' ? responseData.code : ''
  const requestId = String(failure?.response?.headers?.['x-request-id'] || '')
  const knownCodeMessages: Record<string, string> = {
    PAYMENT_EXCEEDS_BALANCE: 'Payment amount exceeds the remaining balance.',
    PAYMENT_REFERENCE_ALREADY_RECORDED: 'This payment reference has already been recorded.',
    INVOICE_NOT_PAYABLE: 'This invoice cannot accept another payment.',
    IDEMPOTENCY_KEY_REUSED: 'This payment request was already submitted with different details. Refresh the invoice before retrying.',
    DATABASE_SCHEMA_OUT_OF_SYNC: 'The billing database needs an update before payments can be recorded. Contact your administrator.',
    PAYMENT_PROCESSING_FAILED: `The payment could not be confirmed. Check the invoice payment history before retrying.${requestId ? ` Reference: ${requestId}.` : ''}`,
    PAYMENT_GATEWAY_UNAVAILABLE: 'Online payment is unavailable right now. Please collect by another method.',
    ORDER_CREATE_FAILED: "Couldn't start the payment. Please try again.",
    PAYMENT_VERIFICATION_FAILED: "We couldn't verify this payment. If money was deducted it will be confirmed or refunded automatically.",
    PAYMENT_AMOUNT_MISMATCH: "Payment amount didn't match. Our team has been alerted.",
    AMOUNT_EXCEEDS_BALANCE: 'Amount is more than the balance due.',
    REFUND_EXCEEDS_CAPTURED: 'Refund is more than the amount paid.',
    COUPON_NOT_FOUND: 'Coupon code not found.',
    COUPON_EXPIRED: 'This coupon has expired.',
    COUPON_MINIMUM_NOT_MET: "Bill amount is below this coupon's minimum.",
    COUPON_USAGE_LIMIT: 'This coupon has reached its usage limit.',
    COUPON_CUSTOMER_LIMIT: 'This customer has already used this coupon.',
    COUPON_CUSTOMER_INELIGIBLE: "This coupon isn't valid for this customer.",
    COUPON_NOT_APPLICABLE: "This coupon doesn't apply to these services/products.",
    BOOKING_COUPON_LOCKED: 'This booking already has a coupon. Only the owner can replace it.',
    DISCOUNT_EXCEEDS_LIMIT: "Discount is above the salon's allowed limit.",
    DISCOUNT_EXCEEDS_TOTAL: "Discount can't be more than the bill amount.",
    DISCOUNT_REASON_REQUIRED: 'Please add a reason for the discount.',
    COUPON_CODE_EXISTS: 'You already have a coupon with this code.',
    INVALID_COUPON_CODE: 'Use 3–30 letters, numbers, - or _.',
    COUPON_CODE_LOCKED: "Used coupons can't be renamed. Create a new coupon instead.",
    COUPON_DELETED: 'This coupon was deleted.',
    USAGE_LIMIT_BELOW_USED: "Limit can't be lower than times already used.",
    INVALID_STATUS_TRANSITION: "This booking can't move to that status. Refresh and try again.",
  }
  if (knownCodeMessages[code]) return knownCodeMessages[code]
  const candidates = [responseData?.errors, responseData?.message, responseData?.error]
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim()) return candidate
    if (Array.isArray(candidate)) {
      const messages = candidate
        .map((item) => typeof item === 'string' ? item : record(item).message)
        .filter((message): message is string => typeof message === 'string' && Boolean(message.trim()))
      if (messages.length) return messages.join(' ')
    }
  }
  if (failure?.isAxiosError && !failure.response) {
    return failure.code === 'ECONNABORTED'
      ? 'The billing request timed out. Check your connection and retry.'
      : `Network error: ${failure.message || 'Unable to reach the billing service.'}`
  }
  const status = failure?.response?.status
  if (status === 400) return 'The billing service rejected the request. Review the entered details and try again.'
  if (status === 401) return 'Your session has expired. Sign in again before retrying.'
  if (status === 403) return 'You do not have permission to complete this billing action.'
  if (status === 404) return 'The requested invoice or billing resource could not be found.'
  if (status === 409) return 'This billing action conflicts with the current invoice state.'
  if (status === 422) return 'The billing service rejected one or more entered values.'
  if (status === 500) return 'The billing service encountered an error. Please retry.'
  if (error instanceof Error && !(error as Error & { isAxiosError?: boolean }).isAxiosError) {
    return error.message || fallback
  }
  return fallback
}

const payload = <T>(response: { data?: unknown }): T => {
  const body = response.data
  const result = body && typeof body === 'object' && 'data' in body
    ? (body as { data?: unknown }).data
    : body
  if (result === undefined || result === null) throw new Error('The billing service returned an empty response.')
  return result as T
}

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}

const numberValue = (value: unknown) => Number(value ?? 0)
const paymentIdempotencyKey = () =>
  globalThis.crypto?.randomUUID?.() || `payment-${Date.now()}-${Math.random().toString(36).slice(2)}`
const invoiceIdempotencyKey = () =>
  globalThis.crypto?.randomUUID?.() || `invoice-${Date.now()}-${Math.random().toString(36).slice(2)}`

const normalizeInvoice = (value: unknown): InvoiceRecord => {
  const invoice = record(value)
  const customer = record(invoice.customer)
  const payments = Array.isArray(invoice.payments) ? invoice.payments.map((entry) => {
    const payment = record(entry)
    const refunds = Array.isArray(payment.refunds) ? payment.refunds.map((entry) => {
      const refund = record(entry)
      return {
        ...refund,
        id: String(refund.id || ''),
        amount: numberValue(refund.amount),
        status: typeof refund.status === 'string' ? refund.status : undefined,
        taxableAmount: numberValue(refund.taxableAmount),
        cgstAdjustment: numberValue(refund.cgstAdjustment),
        sgstAdjustment: numberValue(refund.sgstAdjustment),
        igstAdjustment: numberValue(refund.igstAdjustment),
        totalTaxAdjustment: numberValue(refund.totalTaxAdjustment),
      }
    }) : []
    return {
      ...payment,
      id: String(payment.id || ''),
      amount: numberValue(payment.amount),
      method: String(payment.method || ''),
      status: typeof payment.status === 'string' ? payment.status : undefined,
      transactionReference: typeof (payment.transactionReference ?? payment.transactionId) === 'string'
        ? String(payment.transactionReference ?? payment.transactionId)
        : undefined,
      paymentDate: String(payment.paymentDate || payment.completedAt || payment.createdAt || ''),
      notes: typeof (payment.notes ?? payment.failureReason) === 'string'
        ? String(payment.notes ?? payment.failureReason)
        : undefined,
      refunds,
    }
  }) : []
  const items = Array.isArray(invoice.items) ? invoice.items.map((entry) => {
    const item = record(entry)
    return {
      ...item,
      name: String(item.name || item.serviceName || item.productName || 'Item'),
      category: item.category ?? item.serviceCategory,
      quantity: numberValue(item.quantity),
      unitPrice: numberValue(item.unitPrice ?? item.price),
      price: numberValue(item.price ?? item.unitPrice),
      amount: numberValue(item.amount),
      gst: numberValue(item.gst ?? item.taxAmount),
    }
  }) : []
  return {
    ...invoice,
    id: String(invoice.id || ''),
    invoiceNumber: String(invoice.invoiceNumber || ''),
    bookingId: typeof invoice.bookingId === 'string' ? invoice.bookingId : undefined,
    bookingNumber: typeof invoice.bookingNumber === 'string' ? invoice.bookingNumber : undefined,
    source: typeof invoice.source === 'string' ? invoice.source : undefined,
    salonId: typeof invoice.salonId === 'string' ? invoice.salonId : undefined,
    branchId: typeof invoice.branchId === 'string' ? invoice.branchId : undefined,
    gstEnabled: typeof invoice.gstEnabled === 'boolean' ? invoice.gstEnabled : invoice.taxMode === 'GST',
    taxMode: typeof invoice.taxMode === 'string' ? invoice.taxMode : undefined,
    taxType: typeof invoice.taxType === 'string' ? invoice.taxType : null,
    taxPricingMode: typeof invoice.taxPricingMode === 'string' ? invoice.taxPricingMode : undefined,
    invoiceDate: String(invoice.invoiceDate || invoice.createdAt || ''),
    customer: {
      ...customer,
      name: typeof (customer.name || invoice.customerName) === 'string'
        ? String(customer.name || invoice.customerName)
        : undefined,
      firstName: typeof customer.firstName === 'string' ? customer.firstName : undefined,
      lastName: typeof customer.lastName === 'string' ? customer.lastName : undefined,
      mobile: typeof (customer.mobile || customer.phone || invoice.customerMobile) === 'string'
        ? String(customer.mobile || customer.phone || invoice.customerMobile)
        : undefined,
      email: typeof (customer.email || invoice.customerEmail) === 'string'
        ? String(customer.email || invoice.customerEmail)
        : undefined,
      address: typeof (customer.address || invoice.customerAddress) === 'string'
        ? String(customer.address || invoice.customerAddress)
        : customer.address as Record<string, unknown> | undefined,
    },
    subtotal: numberValue(invoice.subtotal),
    discount: numberValue(invoice.discount ?? invoice.discountAmount),
    couponDiscount: numberValue(invoice.couponDiscount),
    couponCode: typeof (invoice.couponCode ?? record(invoice.coupon).code) === 'string'
      ? String(invoice.couponCode ?? record(invoice.coupon).code)
      : null,
    discountPercent: Number(invoice.discountPercent ?? invoice.billDiscountPercent ?? 0),
    discountReason: typeof (invoice.discountReason ?? invoice.billDiscountReason) === 'string'
      ? String(invoice.discountReason ?? invoice.billDiscountReason)
      : null,
    discountBreakdown: record(invoice.discountBreakdown),
    gst: numberValue(invoice.gst ?? invoice.totalGst),
    cgstAmount: numberValue(invoice.cgstAmount ?? invoice.cgst),
    sgstAmount: numberValue(invoice.sgstAmount ?? invoice.sgst),
    igstAmount: numberValue(invoice.igstAmount ?? invoice.igst),
    taxableAmount: numberValue(invoice.taxableAmount),
    grandTotal: numberValue(invoice.grandTotal),
    paidAmount: numberValue(invoice.paidAmount ?? invoice.amountPaid),
    balance: numberValue(invoice.balance ?? invoice.balanceDue),
    paymentStatus: String(invoice.paymentStatus || invoice.status || 'UNPAID'),
    payments,
    items,
    revisions: Array.isArray(invoice.revisions) ? invoice.revisions.map(record) : [],
    creditNotes: Array.isArray(invoice.creditNotes) ? invoice.creditNotes.map((entry) => {
      const note = record(entry)
      return {
        ...note,
        id: String(note.id || ''),
        creditNoteNumber: String(note.creditNoteNumber || ''),
        amount: numberValue(note.amount),
        taxableAmount: numberValue(note.taxableAmount),
        totalGst: numberValue(note.totalGst),
        cgst: numberValue(note.cgst),
        sgst: numberValue(note.sgst),
        igst: numberValue(note.igst),
      }
    }) : [],
  } as InvoiceRecord
}

const normalizePaymentResult = (value: unknown): InvoicePaymentResult => {
  const response = record(value)
  const nestedInvoice = record(response.invoice)
  const invoice = normalizeInvoice(Object.keys(nestedInvoice).length ? nestedInvoice : response)
  if (!invoice.id) throw new Error('The billing service did not confirm which invoice received the payment.')
  const rawPayment = record(response.payment)
  const payment: PaymentRecord = {
    ...rawPayment,
    id: String(rawPayment.id || ''),
    amount: numberValue(rawPayment.amount),
    method: String(rawPayment.method || ''),
    transactionReference: typeof (rawPayment.referenceNumber ?? rawPayment.transactionReference ?? rawPayment.transactionId) === 'string'
      ? String(rawPayment.referenceNumber ?? rawPayment.transactionReference ?? rawPayment.transactionId)
      : undefined,
    paymentDate: String(rawPayment.paymentDate || rawPayment.completedAt || rawPayment.createdAt || ''),
    notes: typeof rawPayment.notes === 'string' ? rawPayment.notes : undefined,
  }
  return {
    payment,
    invoice,
    billId: String(response.billId || invoice.id),
    paymentStatus: String(response.paymentStatus || invoice.paymentStatus),
    totalAmount: numberValue(response.totalAmount ?? invoice.grandTotal),
    paidAmount: numberValue(response.paidAmount ?? invoice.paidAmount),
    remainingAmount: numberValue(response.remainingAmount ?? invoice.balance),
  }
}

const normalizeInvoicePage = (value: unknown): InvoicePage => {
  const root = value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined
  const rows = Array.isArray(value)
    ? value
    : Array.isArray(root?.data)
      ? root.data
      : Array.isArray(root?.invoices)
        ? root.invoices
        : Array.isArray(root?.items)
          ? root.items
          : Array.isArray(root?.results)
            ? root.results
            : undefined
  if (!rows) throw new Error('The billing service returned an invalid invoice list.')
  const pagination = (root?.pagination || root?.meta || {}) as Record<string, unknown>
  const page = Number(pagination.page ?? 1)
  const limit = Number(pagination.limit ?? 20)
  const total = Number(pagination.total ?? pagination.totalCount ?? rows.length)
  const totalPages = Number(pagination.totalPages ?? pagination.pages ?? Math.max(1, Math.ceil(total / Math.max(limit, 1))))
  return {
    data: rows.map(normalizeInvoice),
    pagination: { page, limit, total, totalPages },
  }
}

const normalizeDashboard = (value: unknown): BillingDashboardData => {
  const outer = value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined
  const source = outer?.dashboard && typeof outer.dashboard === 'object'
    ? outer.dashboard as Record<string, unknown>
    : outer
  if (!source || !('todayRevenue' in source || 'totalInvoices' in source || 'outstandingAmount' in source)) {
    throw new Error('The billing dashboard response did not contain billing summary data.')
  }
  const list = <T,>(entry: unknown): T[] => Array.isArray(entry) ? entry as T[] : []
  return {
    todayRevenue: Number(source.todayRevenue ?? 0),
    totalInvoices: Number(source.totalInvoices ?? 0),
    paidInvoices: Number(source.paidInvoices ?? 0),
    partiallyPaidInvoices: Number(source.partiallyPaidInvoices ?? 0),
    unpaidInvoices: Number(source.unpaidInvoices ?? 0),
    outstandingAmount: Number(source.outstandingAmount ?? 0),
    revenueSeries: list(source.revenueSeries),
    paymentMethods: list(source.paymentMethods),
  }
}

export const billingService = {
  getDashboard: async (period: string, startDate?: string, endDate?: string, signal?: AbortSignal) =>
    normalizeDashboard(payload<unknown>(await apiClient.get('/billing/dashboard', {
      params: { period, startDate, endDate },
      signal,
    }))),

  getInvoices: async (filters: InvoiceFilters, signal?: AbortSignal): Promise<InvoicePage> =>
    normalizeInvoicePage(payload<unknown>(await apiClient.get('/billing/invoices', { params: filters, signal }))),

  getInvoice: async (id: string, signal?: AbortSignal) =>
    normalizeInvoice(payload<unknown>(await apiClient.get(`/billing/invoices/${encodeURIComponent(id)}`, { signal }))),

  getInvoiceDetails: async (id: string, signal?: AbortSignal) =>
    normalizeInvoice(payload<unknown>(await apiClient.get(`/billing/invoices/${encodeURIComponent(id)}`, { signal }))),

  getInvoicePayments: async (id: string, signal?: AbortSignal): Promise<PaymentRecord[]> => {
    const response = payload<unknown>(await apiClient.get(`/billing/invoices/${encodeURIComponent(id)}/payments`, {
      params: { page: 1, limit: 100 },
      signal,
    }))
    const root = record(response)
    const rows = Array.isArray(response) ? response : Array.isArray(root.items) ? root.items : []
    return rows.map((entry) => {
      const payment = record(entry)
      const refunds = Array.isArray(payment.refunds) ? payment.refunds.map((entry) => {
        const refund = record(entry)
        return {
          ...refund,
          id: String(refund.id || ''),
          amount: numberValue(refund.amount),
          status: typeof refund.status === 'string' ? refund.status : undefined,
          taxableAmount: numberValue(refund.taxableAmount),
          cgstAdjustment: numberValue(refund.cgstAdjustment),
          sgstAdjustment: numberValue(refund.sgstAdjustment),
          igstAdjustment: numberValue(refund.igstAdjustment),
          totalTaxAdjustment: numberValue(refund.totalTaxAdjustment),
        }
      }) : []
      return {
        ...payment,
        id: String(payment.id || ''),
        amount: numberValue(payment.amount),
        method: String(payment.method || ''),
        status: typeof payment.status === 'string' ? payment.status : undefined,
        paymentDate: String(payment.paymentDate || payment.completedAt || payment.createdAt || ''),
        transactionReference: typeof (payment.transactionReference ?? payment.transactionId) === 'string'
          ? String(payment.transactionReference ?? payment.transactionId)
          : undefined,
        refunds,
      }
    })
  },

  searchCompletedBookings: async (filters: BookingSearchFilters, signal?: AbortSignal) =>
    payload<unknown>(await apiClient.get('/billing/search-booking', { params: filters, signal })),

  searchBooking: async (filters: BookingSearchFilters, signal?: AbortSignal) =>
    payload<unknown>(await apiClient.get('/billing/search-booking', { params: filters, signal })),

  getRecentBookings: async (filters: BillingBookingFilters, signal?: AbortSignal) => {
    const response = await apiClient.get('/billing/bookings', { params: filters, signal })
    const body = record(response.data)
    const data = body.data
    const nestedData = record(data)
    const bookings = Array.isArray(data)
      ? data
      : Array.isArray(nestedData.bookings)
        ? nestedData.bookings
        : Array.isArray(nestedData.items)
          ? nestedData.items
          : Array.isArray(body.bookings)
            ? body.bookings
            : null
    if (!bookings) throw new Error('The billing bookings endpoint returned an unexpected response.')
    return {
      bookings,
      pagination: Object.keys(record(body.pagination)).length
        ? record(body.pagination)
        : record(nestedData.pagination),
    }
  },

  getCustomerBillingSummary: async (
    customerId: string,
    filters: Pick<BillingBookingFilters, 'salonId' | 'branchId'> = {},
    signal?: AbortSignal,
  ) => payload<unknown>(await apiClient.get(
    `/billing/customers/${encodeURIComponent(customerId)}/summary`,
    { params: filters, signal },
  )),

  searchCustomer: async (filters: {
    search?: string
    customerId?: string
    mobile?: string
    salonId?: string
    branchId?: string
    page?: number
    limit?: number
  }, signal?: AbortSignal) =>
    payload<unknown>(await apiClient.get('/billing/search-customer', { params: filters, signal })),

  getBookingForBilling: async (bookingId: string, signal?: AbortSignal) =>
    payload<Record<string, unknown>>(await apiClient.get(`/billing/bookings/${encodeURIComponent(bookingId)}`, { signal })),

  getUpsellServices: async (bookingId: string, signal?: AbortSignal) =>
    payload<UpsellService[]>(await apiClient.get('/billing/upsell-services', { params: { bookingId }, signal })),

  getUpsellRecommendations: async (salonId: string, signal?: AbortSignal) =>
    payload<UpsellRecommendation[]>(await apiClient.get('/billing/upsell-recommendations', { params: { salonId }, signal })),

  saveUpsellRecommendations: async (salonId: string, items: Array<Omit<UpsellRecommendation, 'id' | 'sourceService' | 'recommendedService'>>) =>
    payload<UpsellRecommendation[]>(await apiClient.put('/billing/upsell-recommendations', { salonId, items })),

  addUpsellServices: async (invoiceId: string, serviceId: string) => {
    const key = globalThis.crypto?.randomUUID?.() || `upsell-${Date.now()}-${Math.random().toString(36).slice(2)}`
    return normalizeInvoice(payload<unknown>(await apiClient.post(
      `/billing/invoices/${encodeURIComponent(invoiceId)}/add-services`,
      { items: [{ serviceId, quantity: 1 }] },
      { headers: { 'Idempotency-Key': key } },
    )))
  },

  addInvoiceServices: async (
    invoiceId: string,
    items: Array<{ serviceId: string; quantity: number; staffId?: string }>,
    idempotencyKey?: string,
  ) => {
    const key = idempotencyKey || globalThis.crypto?.randomUUID?.() || `invoice-services-${Date.now()}-${Math.random().toString(36).slice(2)}`
    return normalizeInvoice(payload<unknown>(await apiClient.post(
      `/billing/invoices/${encodeURIComponent(invoiceId)}/services`,
      { items },
      { headers: { 'Idempotency-Key': key } },
    )))
  },

  addInvoiceProducts: async (
    invoiceId: string,
    items: Array<{ variantId: string; quantity: number }>,
    idempotencyKey?: string,
  ) => {
    const key = idempotencyKey || globalThis.crypto?.randomUUID?.() || `invoice-products-${Date.now()}-${Math.random().toString(36).slice(2)}`
    return normalizeInvoice(payload<unknown>(await apiClient.post(
      `/billing/invoices/${encodeURIComponent(invoiceId)}/products`,
      { items },
      { headers: { 'Idempotency-Key': key } },
    )))
  },

  removeUpsellService: async (invoiceId: string, itemId: string) => {
    const key = globalThis.crypto?.randomUUID?.() || `upsell-remove-${Date.now()}-${Math.random().toString(36).slice(2)}`
    return normalizeInvoice(payload<unknown>(await apiClient.delete(
      `/billing/invoices/${encodeURIComponent(invoiceId)}/upsell-services/${encodeURIComponent(itemId)}`,
      { headers: { 'Idempotency-Key': key } },
    )))
  },

  getBillingDashboard: async (period: string, startDate?: string, endDate?: string, signal?: AbortSignal) =>
    normalizeDashboard(payload<unknown>(await apiClient.get('/billing/dashboard', {
      params: { period, startDate, endDate },
      signal,
    }))),

  createInvoice: async (input: {
    source: 'BOOKING'
    bookingId: string
    discountAmount?: number
    discountPercent?: number
    discountReason?: string
    couponCode?: string
    taxType?: 'CGST_SGST' | 'IGST'
    applyGst?: boolean
    idempotencyKey?: string
  }) => {
    const { idempotencyKey, ...body } = input
    return normalizeInvoice(payload<unknown>(await apiClient.post('/billing/invoices', body, {
      headers: { 'Idempotency-Key': idempotencyKey || invoiceIdempotencyKey() },
    })))
  },

  createBookingInvoice: async (input: {
    source?: 'BOOKING'
    bookingId: string
    discountAmount?: number
    couponCode?: string
    taxType?: 'CGST_SGST' | 'IGST'
    applyGst?: boolean
    additionalServices?: Array<{
      serviceId: string
      quantity: number
      staffId?: string
      discountAmount?: number
      discountPercent?: number
    }>
    additionalProducts?: Array<{
      variantId: string
      quantity: number
      staffId?: string
      discountAmount?: number
      discountPercent?: number
    }>
    idempotencyKey?: string
  }) => {
    const { idempotencyKey, ...body } = input
    return normalizeInvoice(payload<unknown>(await apiClient.post('/billing/invoices', {
      ...body,
      source: 'BOOKING',
    }, {
      headers: { 'Idempotency-Key': idempotencyKey || invoiceIdempotencyKey() },
    })))
  },

  createIndependentInvoice: async (input: {
    source: 'INDEPENDENT'
    customer: { customerId?: string; name: string; mobile: string; email?: string; address?: string }
    items: Array<{
      itemType: 'SERVICE' | 'PRODUCT'
      name: string
      category?: string
      quantity: number
      unitPrice: number
    }>
    discountAmount?: number
    discountPercent?: number
    discountReason?: string
    couponCode?: string
    taxType?: 'CGST_SGST' | 'IGST'
    applyGst?: boolean
    payment?: {
      amount: number
      method: string
      paymentMode: 'MANUAL'
      referenceNumber?: string
      notes?: string
      idempotencyKey: string
    }
    idempotencyKey?: string
  }) => {
    const { idempotencyKey, ...body } = input
    return normalizeInvoice(payload<unknown>(await apiClient.post('/billing/invoices', body, {
      headers: { 'Idempotency-Key': idempotencyKey || invoiceIdempotencyKey() },
    })))
  },

  addPayment: async (invoiceId: string, payment: {
    amount: number
    method: string
    transactionId?: string
    referenceNumber?: string
    notes?: string
    idempotencyKey?: string
  }): Promise<InvoicePaymentResult> => {
    const { idempotencyKey, transactionId, ...body } = payment
    const requestKey = idempotencyKey || paymentIdempotencyKey()
    return normalizePaymentResult(payload<unknown>(await apiClient.post(
      `/billing/invoices/${encodeURIComponent(invoiceId)}/payments`,
      {
        ...body,
        paymentMode: 'MANUAL',
        ...(body.referenceNumber || transactionId ? { referenceNumber: body.referenceNumber || transactionId } : {}),
        idempotencyKey: requestKey,
      },
      { headers: { 'Idempotency-Key': requestKey } },
    )))
  },

  collectPayment: async (invoiceId: string, payment: {
    amount: number
    method: string
    transactionId?: string
    referenceNumber?: string
    notes?: string
    idempotencyKey?: string
  }): Promise<InvoicePaymentResult> => {
    const { idempotencyKey, transactionId, ...body } = payment
    const requestKey = idempotencyKey || paymentIdempotencyKey()
    return normalizePaymentResult(payload<unknown>(await apiClient.post(
      `/billing/invoices/${encodeURIComponent(invoiceId)}/payments`,
      {
        ...body,
        paymentMode: 'MANUAL',
        ...(body.referenceNumber || transactionId ? { referenceNumber: body.referenceNumber || transactionId } : {}),
        idempotencyKey: requestKey,
      },
      { headers: { 'Idempotency-Key': requestKey } },
    )))
  },

  refundInvoicePayment: async (invoiceId: string, input: {
    paymentId: string
    amount?: number
    reason: string
    idempotencyKey: string
  }) => payload<InvoiceRefundRecord>(await apiClient.post(
    `/billing/${encodeURIComponent(invoiceId)}/refund`,
    input,
    { headers: { 'Idempotency-Key': input.idempotencyKey } },
  )),

  createInvoiceCreditNote: async (invoiceId: string, input: {
    amount?: number
    reason: string
    items?: Array<{ invoiceItemId: string; quantity: number }>
    idempotencyKey: string
  }) => payload<InvoiceCreditNoteRecord>(await apiClient.post(
    `/billing/${encodeURIComponent(invoiceId)}/credit-notes`,
    input,
    { headers: { 'Idempotency-Key': input.idempotencyKey } },
  )),

  updateInvoiceGST: async (invoiceId: string, input: {
    reason: string
    applyGst: boolean
    taxType?: 'CGST_SGST' | 'IGST'
    idempotencyKey: string
  }) => payload<Record<string, unknown>>(await apiClient.put(
    `/billing/${encodeURIComponent(invoiceId)}/gst`,
    { reason: input.reason, applyGst: input.applyGst, taxType: input.taxType },
    { headers: { 'Idempotency-Key': input.idempotencyKey } },
  )),

  reviseInvoice: async (invoiceId: string, input: {
    reason: string
    changes?: Array<Record<string, unknown>>
    discountAmount?: number | null
    discountPercent?: number | null
    discountReason?: string
    applyGst?: boolean
    taxType?: 'CGST_SGST' | 'IGST'
    idempotencyKey: string
  }) => {
    const { idempotencyKey, ...body } = input
    return normalizeInvoice(payload<unknown>(await apiClient.patch(
      `/billing/invoices/${encodeURIComponent(invoiceId)}`,
      body,
      { headers: { 'Idempotency-Key': idempotencyKey } },
    )))
  },

  applyCoupon: async (invoiceId: string, code: string, reason: string) => {
    const key = globalThis.crypto?.randomUUID?.() || `coupon-${Date.now()}-${Math.random().toString(36).slice(2)}`
    return normalizeInvoice(payload<unknown>(await apiClient.post(
      `/billing/${encodeURIComponent(invoiceId)}/apply-coupon`,
      { code: code.trim().toUpperCase(), reason },
      { headers: { 'Idempotency-Key': key } },
    )))
  },

  removeCoupon: async (invoiceId: string, reason: string) => {
    const key = globalThis.crypto?.randomUUID?.() || `coupon-remove-${Date.now()}-${Math.random().toString(36).slice(2)}`
    return normalizeInvoice(payload<unknown>(await apiClient.delete(
      `/billing/${encodeURIComponent(invoiceId)}/remove-coupon`,
      { data: { reason }, headers: { 'Idempotency-Key': key } },
    )))
  },

  validateCoupon: async (input: Record<string, unknown>) =>
    payload<unknown>(await apiClient.post('/billing/coupons/validate', input)),

  previewInvoice: async (input: Record<string, unknown>) =>
    payload<Record<string, unknown>>(await apiClient.post('/billing/invoices/preview', input)),

  getAvailableCoupons: async (params: { customerId?: string; branchId?: string; billId?: string }) =>
    payload<Array<Record<string, unknown>>>(await apiClient.get('/billing/coupons/available', { params })),

  getAvailableCouponsForCart: async (input: Record<string, unknown>) =>
    payload<Array<Record<string, unknown>>>(await apiClient.post('/billing/coupons/available', input)),

  listInvoicePaymentRequests: async (invoiceId: string) =>
    payload<PaymentRequestRecord[]>(await apiClient.get(`/billing/invoices/${encodeURIComponent(invoiceId)}/payment-requests`)),

  createInvoicePaymentRequest: async (invoiceId: string, input: { type: 'PAYMENT_LINK' | 'UPI_QR'; amount: number; sendVia?: 'WHATSAPP' | 'SMS' | 'NONE'; expiresInMinutes?: number }) => {
    const key = globalThis.crypto?.randomUUID?.() || `payment-request-${Date.now()}-${Math.random().toString(36).slice(2)}`
    return payload<{ request: PaymentRequestRecord; payment: { id: string; status: string } }>(await apiClient.post(
      `/billing/invoices/${encodeURIComponent(invoiceId)}/payment-requests`,
      input,
      { headers: { 'Idempotency-Key': key } },
    ))
  },

  cancelInvoicePaymentRequest: async (invoiceId: string, requestId: string) =>
    payload<PaymentRequestRecord>(await apiClient.post(
      `/billing/invoices/${encodeURIComponent(invoiceId)}/payment-requests/${encodeURIComponent(requestId)}/cancel`,
    )),

  listBookingPaymentRequests: async (bookingId: string) =>
    payload<PaymentRequestRecord[]>(await apiClient.get(`/bookings/${encodeURIComponent(bookingId)}/payment-requests`)),

  createBookingPaymentRequest: async (bookingId: string, input: { type: 'PAYMENT_LINK' | 'UPI_QR'; amount: number; sendVia?: 'WHATSAPP' | 'SMS' | 'NONE'; expiresInMinutes?: number }) => {
    const key = globalThis.crypto?.randomUUID?.() || `booking-payment-request-${Date.now()}-${Math.random().toString(36).slice(2)}`
    return payload<{ request: PaymentRequestRecord; payment: { id: string; status: string } }>(await apiClient.post(
      `/bookings/${encodeURIComponent(bookingId)}/payment-requests`,
      input,
      { headers: { 'Idempotency-Key': key } },
    ))
  },

  getPaymentStatus: async (paymentId: string, refresh = true) =>
    payload<Record<string, unknown>>(await apiClient.get(`/payments/${encodeURIComponent(paymentId)}/status`, {
      params: refresh ? { refresh: 'true' } : undefined,
    })),

  downloadInvoice: async (invoiceId: string) => {
    const response = await apiClient.get(`/billing/invoices/${encodeURIComponent(invoiceId)}/pdf`, {
      responseType: 'blob',
    })
    return new Blob([response.data], { type: String(response.headers['content-type'] || 'application/pdf') })
  },
}
