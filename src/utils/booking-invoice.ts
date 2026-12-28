import { jsPDF } from 'jspdf'

type InvoiceRecord = Record<string, unknown>

const record = (value: unknown): InvoiceRecord =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as InvoiceRecord : {}

const valueAt = (source: InvoiceRecord, ...keys: string[]) => {
  for (const key of keys) {
    const value = source[key]
    if (value !== undefined && value !== null && value !== '') return value
  }
  return undefined
}

const getBookingReference = (invoice: InvoiceRecord) =>
  valueAt(invoice, 'bookingReference', 'bookingNumber', 'bookingId')
    ?? (String(invoice.source || '').toUpperCase() !== 'INDEPENDENT' && !invoice.invoiceNumber ? invoice.id : undefined)

const text = (value: unknown, fallback = '—') =>
  value === undefined || value === null || value === '' ? fallback : String(value)

const escapeHtml = (value: unknown) => text(value).replace(/[&<>"']/g, (character) => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}[character] || character))

const safeImageUrl = (value: unknown) => {
  if (!value) return ''
  try {
    const url = new URL(String(value), window.location.origin)
    return ['https:', 'http:'].includes(url.protocol)
      || (url.origin === window.location.origin && url.pathname.startsWith('/uploads/'))
      ? url.href
      : ''
  } catch {
    return ''
  }
}

const number = (value: unknown) => {
  const parsed = Number(value ?? 0)
  return Number.isFinite(parsed) ? parsed : 0
}

const currency = (value: unknown) =>
  `₹${number(value).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

const dateTime = (value: unknown, options: Intl.DateTimeFormatOptions = { dateStyle: 'medium', timeStyle: 'short' }) => {
  if (!value) return '—'
  const date = new Date(String(value))
  return Number.isNaN(date.getTime())
    ? '—'
    : new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', ...options }).format(date)
}

const fullName = (source: InvoiceRecord) =>
  [source.firstName, source.lastName].filter(Boolean).map(String).join(' ').trim()

const address = (source: InvoiceRecord) => {
  const structured = record(source.address)
  return [structured.line1 ?? source.address, structured.line2, structured.city ?? source.city,
    structured.state ?? source.state, structured.country, structured.pincode ?? source.postalCode ?? source.zipCode]
    .filter(Boolean).map(String).join(', ')
}

const getServices = (booking: InvoiceRecord) => {
  const rows = valueAt(booking, 'services', 'items')
  return Array.isArray(rows) ? rows.map(record) : []
}

const serviceName = (item: InvoiceRecord) => {
  const service = record(item.service)
  return text(valueAt(item, 'name', 'serviceName') ?? valueAt(service, 'name'), 'Service')
}

const bookingAmounts = (booking: InvoiceRecord) => {
  const summary = record(booking.summary)
  const payment = record(booking.payment)
  const cgstSummary = record(summary.cgst)
  const sgstSummary = record(summary.sgst)
  const igstSummary = record(summary.igst)
  const items = getServices(booking)
  const subtotal = number(valueAt(summary, 'subtotal') ?? valueAt(booking, 'totalAmount', 'subtotal') ??
    items.reduce((sum, item) => sum + number(item.price) * number(item.quantity || 1), 0))
  const discountPercent = number(valueAt(summary, 'manualDiscountPercent', 'discountPercent') ?? valueAt(booking, 'discount', 'discountPercent'))
  const discountValues = [summary.manualDiscount, summary.discount, booking.discountAmount, booking.discount]
    .map((value) => value === undefined || value === null ? undefined : number(value))
    .filter((value): value is number => value !== undefined)
  const discount = discountValues.find((value) => value > 0) ?? discountValues[0] ?? subtotal * discountPercent / 100
  const couponDiscount = number(summary.couponDiscount ?? booking.couponDiscount)
  const taxable = number(valueAt(summary, 'taxableAmount') ?? valueAt(booking, 'taxableAmount') ?? Math.max(subtotal - discount - couponDiscount, 0))
  const cgst = number(valueAt(cgstSummary, 'amount') ?? valueAt(booking, 'cgstAmount', 'cgst'))
  const sgst = number(valueAt(sgstSummary, 'amount') ?? valueAt(booking, 'sgstAmount', 'sgst'))
  const igst = number(valueAt(igstSummary, 'amount') ?? valueAt(booking, 'igstAmount', 'igst'))
  const taxValues = [summary.totalTax, booking.totalTaxAmount, booking.totalTax, booking.gst]
    .map((value) => value === undefined || value === null ? undefined : number(value))
    .filter((value): value is number => value !== undefined)
  const tax = Math.max(...taxValues, cgst + sgst + igst)
  const total = number(valueAt(summary, 'finalAmount') ?? valueAt(booking, 'finalAmount', 'grandTotal') ?? taxable + tax)
  const paymentDetails = Array.isArray(payment.paymentDetails) ? payment.paymentDetails.map(record) : []
  const payments = paymentDetails.length
    ? paymentDetails
    : Array.isArray(booking.payments) ? booking.payments.map(record) : []
  const paid = number(valueAt(summary, 'amountPaid') ?? valueAt(booking, 'totalPaid', 'paidAmount') ??
    (payments.length ? payments.reduce((sum, paymentItem) => sum + number(paymentItem.amount), 0) : payment.amount))
  const due = number(valueAt(summary, 'amountDue') ?? valueAt(booking, 'balance', 'amountDue') ?? Math.max(total - paid, 0))
  return {
    items, subtotal, discountPercent, discount, couponDiscount, taxable, cgst, sgst, igst, tax, total, paid, due,
    payments, summary, payment, cgstRate: cgstSummary.rate, sgstRate: sgstSummary.rate, igstRate: igstSummary.rate,
    serviceTaxable: number(booking.serviceTaxableAmount),
    productTaxable: number(booking.productTaxableAmount),
    serviceGst: number(booking.serviceGst),
    productGst: number(booking.productGst),
    serviceGstRate: number(booking.serviceGstRate),
    productGstRate: number(booking.productGstRate),
  }
}

const getInvoiceLineItems = (gst: ReturnType<typeof bookingAmounts>) => {
  const lines = gst.items.map((item) => {
    const quantity = number(item.quantity || 1)
    const unitPrice = number(item.unitPrice ?? item.price)
    const gross = number(valueAt(item, 'lineSubtotal', 'subtotal', 'grossAmount') ?? unitPrice * quantity)
    const discountValue = valueAt(item, 'discountAmount', 'discount_amount', 'discountValue', 'discount')
    const discountPercent = number(valueAt(item, 'discountPercent', 'discountRate'))
    const lineDiscount = discountValue !== undefined
      ? number(discountValue)
      : discountPercent ? gross * discountPercent / 100 : 0
    const taxRecord = record(item.tax)
    const rawTax = item.tax
    const scalarTax = typeof rawTax === 'number' || typeof rawTax === 'string' ? rawTax : undefined
    const componentTax = number(valueAt(item, 'cgstAmount', 'cgst')) +
      number(valueAt(item, 'sgstAmount', 'sgst')) +
      number(valueAt(item, 'igstAmount', 'igst'))
    const lineTaxValue = valueAt(item, 'totalTaxAmount', 'taxAmount', 'tax_amount', 'gstAmount', 'gst_amount', 'totalTax') ??
      (scalarTax !== undefined ? scalarTax : undefined) ??
      valueAt(taxRecord, 'amount', 'total', 'value')
      ?? (componentTax > 0 ? componentTax : undefined)
    const taxPercent = number(valueAt(item, 'taxPercent', 'taxRate') ?? valueAt(taxRecord, 'rate', 'percent'))
    return {
      item,
      quantity,
      unitPrice,
      gross,
      discount: lineDiscount,
      tax: lineTaxValue !== undefined
        ? number(lineTaxValue)
        : taxPercent ? Math.max(gross - lineDiscount, 0) * taxPercent / 100 : 0,
    }
  })
  const totalDiscount = gst.discount + gst.couponDiscount
  const lineDiscounts = lines.reduce((sum, line) => sum + line.discount, 0)
  const unallocatedDiscount = Math.max(totalDiscount - lineDiscounts, 0)
  const discountWeight = lines.reduce((sum, line) => sum + line.gross, 0)
  const discountedLines = lines.map((line) => {
    const allocatedDiscount = unallocatedDiscount && discountWeight
      ? unallocatedDiscount * line.gross / discountWeight
      : 0
    const discount = line.discount + allocatedDiscount
    return { ...line, discount, taxable: Math.max(line.gross - discount, 0) }
  })
  const lineTaxes = lines.reduce((sum, line) => sum + line.tax, 0)
  const unallocatedTax = Math.max(gst.tax - lineTaxes, 0)
  const taxWeight = discountedLines.reduce((sum, line) => sum + line.taxable, 0)

  return discountedLines.map((line) => {
    const allocatedTax = unallocatedTax && taxWeight
      ? unallocatedTax * line.taxable / taxWeight
      : 0
    return { ...line, tax: line.tax + allocatedTax }
  })
}

export const buildBookingInvoiceHtml = (input: unknown) => {
  const booking = record(input)
  const customer = record(booking.customer)
  const salon = record(booking.salon)
  const branch = record(booking.branch)
  const staff = record(booking.staff)
  const staffUser = record(staff.user)
  const gst = bookingAmounts(booking)
  const customerName = text(customer.name, fullName(customer) || text(booking.customerName, 'Customer'))
  const customerGstin = text(customer.gstin ?? booking.customerGstin, '')
  const customerBusinessName = text(customer.businessName ?? booking.customerBusinessName, '')
  const customerGstAddress = text(customer.billingAddress ?? customer.gstAddress ?? booking.customerGstAddress, '')
  const staffName = fullName(staffUser) || text(staff.name ?? booking.staffName)
  const salonName = text(salon.name ?? booking.salonName, 'Zippsalon')
  const salonGstin = text(salon.gstin ?? salon.gstNumber, '')
  const invoiceNumber = text(booking.invoiceNumber ?? booking.id, '—')
  const bookingReference = getBookingReference(booking)
  const hasBookingDetails = Boolean(bookingReference)
  const invoiceLogo = safeImageUrl(salon.logo)
  const bookingDate = valueAt(booking, 'bookingDate', 'startTime', 'date')
  const bookingDateText = dateTime(bookingDate)
  const invoiceDate = dateTime(valueAt(booking, 'invoiceDate', 'issuedAt', 'createdAt'), { dateStyle: 'medium' })
  const customerAddress = address(customer)
  const salonAddress = address(salon)
  const payments = gst.payments.length ? gst.payments : [record(booking.payment)]
  const paymentMethods = [...new Set(payments.map((payment) => text(payment.method, '')).filter(Boolean))].join(', ')
  const paymentReferences = [...new Set(payments.map((payment) => text(payment.transactionId ?? payment.reference, '')).filter(Boolean))].join(', ')
  const paymentDate = payments.map((payment) => payment.date ?? payment.completedAt ?? payment.createdAt ?? payment.paidAt).filter(Boolean).at(-1)
  const paymentStatus = text(booking.paymentStatus ?? gst.payment.status,
    gst.due <= 0 ? 'Paid' : gst.paid > 0 ? 'Partially Paid' : 'Unpaid')
  const invoiceItems = getInvoiceLineItems(gst)
  const hasCategoryTaxBreakdown = gst.items.some((item) => item.taxCategory === 'SERVICE' || item.taxCategory === 'PRODUCT')
  const itemRows = invoiceItems.map(({ item, quantity, unitPrice, discount, tax }, index) => {
    const storedFinalAmount = number(item.finalAmount)
    const itemAmount = storedFinalAmount > 0
      ? storedFinalAmount
      : number(valueAt(item, 'amount', 'total') ?? unitPrice * quantity - discount + tax)
    const itemStaff = record(item.staff)
    const itemStaffUser = record(itemStaff.user)
    const assignedStaff = fullName(itemStaffUser) || text(item.staffName ?? itemStaff.name, '—')
    return `<tr>
      <td class="index">${index + 1}</td>
      <td><strong>${escapeHtml(serviceName(item))}</strong>${item.category ? `<div class="muted">${escapeHtml(item.category)}</div>` : ''}</td>
      <td>${escapeHtml(assignedStaff)}</td>
      <td class="number">${quantity}</td>
      <td class="number">${currency(unitPrice)}</td>
      <td class="number">${discount === 0 ? '—' : currency(discount)}</td>
      <td class="number">${tax === 0 ? '—' : currency(tax)}</td>
      <td class="number amount">${currency(itemAmount)}</td>
    </tr>`
  }).join('') || '<tr><td colspan="8" class="empty">No services recorded</td></tr>'

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Invoice ${escapeHtml(invoiceNumber)}</title>
  <style>
    :root { color-scheme: light; font-family: Inter, "Segoe UI", Arial, sans-serif; color: #182230; background: #f1f4f8; }
    * { box-sizing: border-box; }
    body { margin: 0; padding: 28px; background: #f1f4f8; font-size: 13px; line-height: 1.5; }
    .invoice { max-width: 1040px; min-height: 900px; margin: 0 auto; padding: 48px 54px; background: #fff; box-shadow: 0 12px 40px #15223814; }
    .topline { display: flex; justify-content: space-between; align-items: flex-start; gap: 32px; padding-bottom: 28px; border-bottom: 2px solid #182230; }
    .brand { display: flex; gap: 14px; align-items: flex-start; min-width: 0; }
    .logo { width: 48px; height: 48px; flex: 0 0 48px; object-fit: contain; }
    .mark { display: grid; width: 48px; height: 48px; flex: 0 0 48px; place-items: center; border-radius: 12px; background: #142d4e; color: #fff; font-weight: 800; font-size: 18px; }
    .salon-name { margin: 0 0 5px; font-size: 19px; font-weight: 750; color: #142d4e; }
    .muted { color: #657285; }
    .invoice-title { margin: -7px 0 14px; color: #142d4e; font-size: 30px; line-height: 1.1; letter-spacing: .06em; text-align: right; }
    .invoice-meta { display: grid; grid-template-columns: auto auto; gap: 5px 18px; text-align: right; }
    .invoice-meta span:nth-child(odd) { color: #657285; }
    .invoice-meta span:nth-child(even) { font-weight: 650; }
    .details { display: grid; grid-template-columns: 1fr 1fr; gap: 36px; padding: 28px 0; border-bottom: 1px solid #dce2e9; }
    .section-label { margin: 0 0 12px; color: #657285; font-size: 10px; font-weight: 800; letter-spacing: .13em; text-transform: uppercase; }
    .primary-value { margin: 0 0 5px; font-size: 15px; font-weight: 700; }
    .detail-lines { display: grid; grid-template-columns: minmax(105px, auto) 1fr; gap: 5px 12px; }
    .detail-lines span:nth-child(odd) { color: #657285; }
    .items { margin-top: 28px; }
    table { width: 100%; border-collapse: collapse; table-layout: fixed; }
    th { padding: 11px 8px; color: #526176; background: #f3f6f9; font-size: 9px; text-align: left; letter-spacing: .06em; text-transform: uppercase; }
    td { padding: 13px 8px; border-bottom: 1px solid #e7ebf0; overflow-wrap: anywhere; vertical-align: top; }
    th:first-child, td:first-child { width: 34px; }
    th:nth-child(2) { width: 23%; }
    th:nth-child(3) { width: 14%; }
    th:nth-child(4) { width: 6%; }
    th:nth-child(n+5) { width: 13%; }
    .number { text-align: right; white-space: nowrap; }
    .index, .empty { color: #657285; }
    .amount { font-weight: 700; }
    .summary { display: flex; justify-content: flex-end; margin: 24px 0 28px; }
    .totals { width: min(100%, 360px); }
    .total-row { display: flex; justify-content: space-between; gap: 20px; padding: 6px 0; }
    .total-row .label { color: #526176; }
    .total-row.grand { margin-top: 7px; padding: 14px 0; border-top: 2px solid #142d4e; border-bottom: 1px solid #dce2e9; color: #142d4e; font-size: 18px; font-weight: 800; }
    .total-row.balance { font-weight: 750; }
    .payment { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; padding: 20px; border: 1px solid #dce2e9; border-radius: 8px; background: #fafbfd; }
    .payment-item .section-label { margin-bottom: 5px; }
    .payment-item strong { overflow-wrap: anywhere; }
    .footer { margin-top: 38px; padding-top: 18px; border-top: 1px solid #dce2e9; color: #657285; text-align: center; }
    @media (max-width: 700px) {
      body { padding: 0; }
      .invoice { min-height: 0; padding: 24px 18px; box-shadow: none; }
      .topline { gap: 12px; }
      .mark { width: 38px; height: 38px; flex-basis: 38px; }
      .salon-name { font-size: 16px; }
      .invoice-title { font-size: 22px; }
      .invoice-meta { grid-template-columns: 1fr; gap: 2px; font-size: 11px; }
      .details { gap: 18px; }
      .detail-lines { grid-template-columns: 1fr; gap: 2px; }
      .detail-lines span:nth-child(even) { margin-bottom: 6px; }
      .items { overflow-x: auto; }
      table { min-width: 730px; }
      .payment { grid-template-columns: repeat(2, 1fr); }
    }
    @page { size: A4 portrait; margin: 12mm; }
    @media print {
      :root, body { background: #fff; }
      body { padding: 0; font-size: 10pt; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      .invoice { max-width: none; min-height: 0; padding: 0; box-shadow: none; }
      .topline, .details, .summary, .payment, .footer { break-inside: avoid; }
      thead { display: table-header-group; }
      tr { break-inside: avoid; }
      th, td { padding: 8px 6px; }
      .items { overflow: visible; }
      table { min-width: 0; }
    }
  </style>
</head>
<body>
  <article class="invoice">
    <header class="topline">
      <div class="brand">
        ${invoiceLogo ? `<img class="logo" src="${escapeHtml(invoiceLogo)}" alt="">` : '<div class="mark" aria-hidden="true">Z</div>'}
        <div>
          <p class="salon-name">${escapeHtml(salonName)}</p>
          <div class="muted">${escapeHtml(salonAddress)}</div>
          <div class="muted">${escapeHtml(text(salon.phone ?? salon.contactNumber, ''))}${salon.email ? ` · ${escapeHtml(salon.email)}` : ''}</div>
          ${salonGstin ? `<div class="muted">GSTIN: ${escapeHtml(salonGstin)}</div>` : ''}
        </div>
      </div>
      <div>
        <h1 class="invoice-title">INVOICE</h1>
        <div class="invoice-meta">
          <span>Invoice No.</span><span>${escapeHtml(invoiceNumber)}</span>
          <span>Invoice Date</span><span>${escapeHtml(invoiceDate)}</span>
          ${hasBookingDetails ? `<span>Booking Ref.</span><span>${escapeHtml(bookingReference)}</span>` : ''}
        </div>
      </div>
    </header>
    <section class="details">
      <div>
        <h2 class="section-label">Bill To</h2>
        <p class="primary-value">${escapeHtml(customerName)}</p>
        <div class="muted">${escapeHtml(text(customer.phone ?? customer.mobile, ''))}</div>
        <div class="muted">${escapeHtml(text(customer.email, ''))}</div>
        <div class="muted">${escapeHtml(customerAddress)}</div>
        ${customerGstin ? `<div class="muted">GSTIN: ${escapeHtml(customerGstin)}</div>` : ''}
        ${customerBusinessName ? `<div class="muted">Business: ${escapeHtml(customerBusinessName)}</div>` : ''}
        ${customerGstAddress ? `<div class="muted">Business address: ${escapeHtml(customerGstAddress)}</div>` : ''}
      </div>
      ${hasBookingDetails ? `<div>
        <h2 class="section-label">Booking Details</h2>
        <div class="detail-lines">
          <span>Booking Date</span><span>${escapeHtml(bookingDateText)}</span>
          <span>Branch</span><span>${escapeHtml(typeof booking.branch === 'string' ? booking.branch : branch.name ?? booking.branchName ?? salon.name)}</span>
          <span>Staff</span><span>${escapeHtml(staffName)}</span>
          <span>Booking Source</span><span>${escapeHtml(booking.bookingSource ?? booking.source)}</span>
          <span>Booking Status</span><span>${escapeHtml(booking.invoiceStatus ?? booking.status)}</span>
          ${gst.summary.coupon ? `<span>Coupon</span><span>${escapeHtml(record(gst.summary.coupon).code ?? record(gst.summary.coupon).title)}</span>` : ''}
        </div>
      </div>` : ''}
    </section>
    <section class="items">
      <h2 class="section-label">Services and products</h2>
      <table>
        <thead><tr><th>#</th><th>Item</th><th>Professional</th><th class="number">Qty</th><th class="number">Unit Price</th><th class="number">Discount</th><th class="number">Tax</th><th class="number">Amount</th></tr></thead>
        <tbody>${itemRows}</tbody>
      </table>
    </section>
    <section class="summary">
      <div class="totals">
        <div class="total-row"><span class="label">Subtotal</span><strong>${currency(gst.subtotal)}</strong></div>
        ${gst.discount ? `<div class="total-row"><span class="label">Discount${gst.discountPercent ? ` (${gst.discountPercent}%)` : ''}</span><strong>−${currency(gst.discount)}</strong></div>` : ''}
        ${gst.couponDiscount ? `<div class="total-row"><span class="label">Coupon Discount</span><strong>−${currency(gst.couponDiscount)}</strong></div>` : ''}
        ${booking.taxMode === 'GST' && hasCategoryTaxBreakdown ? `<div class="total-row"><span class="label">Service subtotal</span><strong>${currency(gst.serviceTaxable)}</strong></div>
        <div class="total-row"><span class="label">Service GST (${gst.serviceGstRate}%)</span><strong>${currency(gst.serviceGst)}</strong></div>
        <div class="total-row"><span class="label">Retail product subtotal</span><strong>${currency(gst.productTaxable)}</strong></div>
        <div class="total-row"><span class="label">Product GST (${gst.productGstRate}%)</span><strong>${currency(gst.productGst)}</strong></div>` : ''}
        <div class="total-row"><span class="label">Taxable Amount</span><strong>${currency(gst.taxable)}</strong></div>
        ${gst.cgst || gst.sgst ? `<div class="total-row"><span class="label">CGST</span><strong>${currency(gst.cgst)}</strong></div><div class="total-row"><span class="label">SGST</span><strong>${currency(gst.sgst)}</strong></div>` : ''}
        ${gst.igst ? `<div class="total-row"><span class="label">IGST</span><strong>${currency(gst.igst)}</strong></div>` : ''}
        ${number(gst.summary.otherCharges) ? `<div class="total-row"><span class="label">Other Charges</span><strong>${currency(gst.summary.otherCharges)}</strong></div>` : ''}
        <div class="total-row"><span class="label">Total Tax</span><strong>${currency(gst.tax)}</strong></div>
        <div class="total-row grand"><span>Grand Total</span><span>${currency(gst.total)}</span></div>
        <div class="total-row"><span class="label">Paid</span><strong>${currency(gst.paid)}</strong></div>
        <div class="total-row balance"><span>Due</span><span>${currency(gst.due)}</span></div>
        ${number(gst.summary.refundAmount) ? `<div class="total-row"><span class="label">Refunded</span><strong>${currency(gst.summary.refundAmount)}</strong></div>` : ''}
      </div>
    </section>
    <section>
      <h2 class="section-label">Payment Information</h2>
      <div class="payment">
        <div class="payment-item"><div class="section-label">Payment Status</div><strong>${escapeHtml(paymentStatus)}</strong></div>
        <div class="payment-item"><div class="section-label">Payment Method</div><strong>${escapeHtml(paymentMethods || '—')}</strong></div>
        <div class="payment-item"><div class="section-label">Transaction Reference</div><strong>${escapeHtml(paymentReferences || '—')}</strong></div>
        <div class="payment-item"><div class="section-label">Payment Date</div><strong>${escapeHtml(dateTime(paymentDate, { dateStyle: 'medium' }))}</strong></div>
      </div>
    </section>
    <footer class="footer">Thank you for choosing Zippsalon.<br>Generated by Zippsalon</footer>
  </article>
</body>
</html>`
}

export const buildBookingInvoicePdf = (input: unknown, fallbackId: string) => {
  const booking = record(input)
  const salon = record(booking.salon)
  const customer = record(booking.customer)
  const gst = bookingAmounts(booking)
  const invoiceNumber = text(booking.invoiceNumber ?? booking.id, fallbackId)
  const bookingReference = getBookingReference(booking)
  const hasBookingDetails = Boolean(bookingReference)
  const salonName = text(salon.name ?? booking.salonName, 'Zippsalon')
  const customerName = text(customer.name, fullName(customer) || text(booking.customerName, 'Customer'))
  const customerGstin = text(customer.gstin ?? booking.customerGstin, '')
  const customerBusinessName = text(customer.businessName ?? booking.customerBusinessName, '')
  const customerGstAddress = text(customer.billingAddress ?? customer.gstAddress ?? booking.customerGstAddress, '')
  const salonAddress = address(salon)
  const salonContact = [
    salon.phone ?? salon.contactNumber,
    salon.email,
    (salon.gstin ?? salon.gstNumber) ? `GSTIN: ${salon.gstin ?? salon.gstNumber}` : '',
  ].filter(Boolean).map(String).join(' · ')
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const pageWidth = pdf.internal.pageSize.getWidth()
  const right = pageWidth - 18
  let y = 20
  let itemTableActive = false

  const addPageIfNeeded = (space = 12) => {
    if (y + space <= pdf.internal.pageSize.getHeight() - 18) return
    pdf.addPage()
    y = 19
    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(10)
    pdf.setTextColor(20, 45, 78)
    pdf.text(pdf.splitTextToSize(salonName, 90), 18, y)
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(8)
    pdf.text(`INVOICE  ·  ${invoiceNumber}`, right, y, { align: 'right' })
    pdf.text(`Invoice Date: ${dateTime(valueAt(booking, 'invoiceDate', 'issuedAt', 'createdAt'), { dateStyle: 'medium' })}`, right, y + 5, { align: 'right' })
    line(18, y + 9, right, y + 9)
    y += 17
    if (itemTableActive) itemTableHeader()
  }
  const line = (x1: number, y1: number, x2: number, y2: number, color = [218, 225, 233]) => {
    pdf.setDrawColor(color[0], color[1], color[2])
    pdf.line(x1, y1, x2, y2)
  }
  const labelValue = (label: string, value: unknown, x: number, rowY: number) => {
    pdf.setFont('helvetica', 'normal')
    pdf.setTextColor(93, 107, 125)
    pdf.text(label, x, rowY)
    pdf.setFont('helvetica', 'bold')
    pdf.setTextColor(30, 41, 59)
    pdf.text(text(value), x + 34, rowY)
  }

  pdf.setFillColor(20, 45, 78)
  pdf.roundedRect(18, y - 7, 12, 12, 2, 2, 'F')
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(12)
  pdf.setTextColor(255, 255, 255)
  pdf.text('Z', 22.2, y + 1)
  pdf.setTextColor(20, 45, 78)
  pdf.setFontSize(17)
  pdf.text(pdf.splitTextToSize(salonName, 105), 35, y)
  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(7)
  pdf.setTextColor(93, 107, 125)
  if (salonAddress) pdf.text(pdf.splitTextToSize(salonAddress, 105), 35, y + 5)
  if (salonContact) pdf.text(pdf.splitTextToSize(salonContact, 105), 35, y + (salonAddress ? 12 : 5))
  pdf.setTextColor(93, 107, 125)
  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(9)
  pdf.text('INVOICE', right, y, { align: 'right' })
  y += 8
  pdf.setTextColor(30, 41, 59)
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(10)
  pdf.text(`Invoice No. ${invoiceNumber}`, right, y, { align: 'right' })
  y += 6
  pdf.setFont('helvetica', 'normal')
  pdf.text(`Invoice Date: ${dateTime(valueAt(booking, 'invoiceDate', 'issuedAt', 'createdAt'), { dateStyle: 'medium' })}`, right, y, { align: 'right' })
  y += 13
  line(18, y, right, y, [20, 45, 78])
  y += 12

  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(9)
  pdf.setTextColor(93, 107, 125)
  pdf.text('BILL TO', 18, y)
  if (hasBookingDetails) pdf.text('BOOKING DETAILS', pageWidth / 2 + 5, y)
  y += 7
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(11)
  pdf.setTextColor(30, 41, 59)
  const customerNameLines = pdf.splitTextToSize(customerName, 75)
  pdf.text(customerNameLines, 18, y)
  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(9)
  if (hasBookingDetails) pdf.text(`Booking Ref: ${text(bookingReference)}`, pageWidth / 2 + 5, y)
  y += Math.max(6, customerNameLines.length * 4.5)
  labelValue('Phone', customer.phone ?? customer.mobile, 18, y)
  if (hasBookingDetails) labelValue('Date', dateTime(valueAt(booking, 'bookingDate', 'startTime', 'date')), pageWidth / 2 + 5, y)
  y += 6
  labelValue('Email', customer.email, 18, y)
  if (hasBookingDetails) labelValue('Branch', typeof booking.branch === 'string' ? booking.branch : record(booking.branch).name ?? booking.branchName ?? salonName, pageWidth / 2 + 5, y)
  y += 6
  labelValue('Staff', fullName(record(record(booking.staff).user)) || record(booking.staff).name, 18, y)
  if (hasBookingDetails) labelValue('Source', booking.bookingSource ?? booking.source, pageWidth / 2 + 5, y)
  y += 6
  labelValue('Address', address(customer), 18, y)
  if (hasBookingDetails) labelValue('Status', booking.invoiceStatus ?? booking.status, pageWidth / 2 + 5, y)
  y += 6
  if (customerGstin) {
    labelValue('GSTIN', customerGstin, 18, y)
    y += 6
  }
  if (customerBusinessName) {
    labelValue('Business', customerBusinessName, 18, y)
    y += 6
  }
  if (customerGstAddress) {
    labelValue('GST Address', customerGstAddress, 18, y)
    y += 6
  }
  line(18, y, right, y)
  y += 11

  const columns = [18, 27, 95, 116, 133, 151, 169, right]
  const headers = ['#', 'SERVICE', 'STAFF', 'QTY', 'UNIT PRICE', 'DISCOUNT', 'TAX', 'AMOUNT']
  function itemTableHeader() {
    pdf.setFillColor(243, 246, 249)
    pdf.rect(18, y - 5, pageWidth - 36, 9, 'F')
    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(7)
    pdf.setTextColor(82, 97, 118)
    headers.forEach((header, index) => pdf.text(header, columns[index] + (index > 2 ? 0 : 1), y, index > 2 ? { align: 'right' } : undefined))
    y += 10
  }
  itemTableHeader()

  const items = getInvoiceLineItems(gst)
  const hasCategoryTaxBreakdown = gst.items.some((item) => item.taxCategory === 'SERVICE' || item.taxCategory === 'PRODUCT')
  itemTableActive = true
  items.forEach(({ item, quantity, unitPrice: price, discount, tax }, index) => {
    const storedFinalAmount = number(item.finalAmount)
    const total = storedFinalAmount > 0
      ? storedFinalAmount
      : price * quantity - number(discount) + number(tax)
    const staff = record(item.staff)
    const staffName = fullName(record(staff.user)) || text(item.staffName ?? staff.name, '—')
    const service = serviceName(item)
    const itemLabel = item.category ? `${service}\n${text(item.category)}` : service
    const rowHeight = Math.max(8, Math.max(pdf.splitTextToSize(itemLabel, 62).length, pdf.splitTextToSize(staffName, 17).length) * 4.2)
    addPageIfNeeded(rowHeight + 2)
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(8)
    pdf.setTextColor(30, 41, 59)
    pdf.text(String(index + 1), columns[0] + 1, y)
    pdf.text(pdf.splitTextToSize(itemLabel, 62), columns[1], y)
    pdf.text(pdf.splitTextToSize(staffName, 17), columns[2], y)
    pdf.text(String(quantity), columns[3], y, { align: 'right' })
    pdf.text(`INR ${number(price).toFixed(2)}`, columns[4], y, { align: 'right' })
    pdf.text(discount === undefined || number(discount) === 0 ? '—' : `INR ${number(discount).toFixed(2)}`, columns[5], y, { align: 'right' })
    pdf.text(tax === undefined || number(tax) === 0 ? '—' : `INR ${number(tax).toFixed(2)}`, columns[6], y, { align: 'right' })
    pdf.setFont('helvetica', 'bold')
    pdf.text(`INR ${total.toFixed(2)}`, columns[7], y, { align: 'right' })
    y += rowHeight
    line(18, y - 3, right, y - 3)
    y += 4
  })
  if (!items.length) {
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(9)
    pdf.setTextColor(93, 107, 125)
    pdf.text('No services recorded', 28, y)
    y += 12
  }
  itemTableActive = false

  const totals: [string, number][] = [['Subtotal', gst.subtotal]]
  if (gst.discount) totals.push([`Discount${gst.discountPercent ? ` (${gst.discountPercent}%)` : ''}`, -gst.discount])
  if (gst.couponDiscount) totals.push(['Coupon Discount', -gst.couponDiscount])
  if (booking.taxMode === 'GST' && hasCategoryTaxBreakdown) {
    totals.push(['Service subtotal', gst.serviceTaxable])
    totals.push([`Service GST (${gst.serviceGstRate}%)`, gst.serviceGst])
    totals.push(['Retail product subtotal', gst.productTaxable])
    totals.push([`Product GST (${gst.productGstRate}%)`, gst.productGst])
  }
  totals.push(['Taxable Amount', gst.taxable])
  if (gst.cgst || gst.sgst) {
    totals.push(['CGST', gst.cgst])
    totals.push(['SGST', gst.sgst])
  }
  if (gst.igst) totals.push(['IGST', gst.igst])
  if (number(gst.summary.otherCharges)) totals.push(['Other Charges', number(gst.summary.otherCharges)])
  totals.push(['Total Tax', gst.tax])
  const summaryX = pageWidth - 92
  totals.forEach(([label, amount]) => {
    addPageIfNeeded(8)
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(9)
    pdf.setTextColor(82, 97, 118)
    pdf.text(label, summaryX, y)
    pdf.setTextColor(30, 41, 59)
    pdf.text(`INR ${amount.toFixed(2)}`, right, y, { align: 'right' })
    y += 6
  })
  addPageIfNeeded(34)
  line(summaryX, y - 2, right, y - 2, [20, 45, 78])
  y += 7
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(12)
  pdf.setTextColor(20, 45, 78)
  pdf.text('GRAND TOTAL', summaryX, y)
  pdf.text(`INR ${gst.total.toFixed(2)}`, right, y, { align: 'right' })
  y += 9
  pdf.setFontSize(9)
  pdf.setTextColor(30, 41, 59)
  pdf.text('Paid', summaryX, y)
  pdf.text(`INR ${gst.paid.toFixed(2)}`, right, y, { align: 'right' })
  y += 6
  pdf.text('Due', summaryX, y)
  pdf.text(`INR ${gst.due.toFixed(2)}`, right, y, { align: 'right' })
  if (number(gst.summary.refundAmount)) {
    y += 6
    pdf.text('Refunded', summaryX, y)
    pdf.text(`INR ${number(gst.summary.refundAmount).toFixed(2)}`, right, y, { align: 'right' })
  }
  y += 15
  addPageIfNeeded(28)
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(9)
  pdf.setTextColor(93, 107, 125)
  pdf.text('PAYMENT INFORMATION', 18, y)
  y += 7
  const payment = gst.payments.at(-1) ?? gst.payment
  const paymentInfo = gst.payments.length
    ? gst.payments.map((entry) => [
      text(entry.method),
      `INR ${number(entry.amount).toFixed(2)}`,
      text(entry.status),
      entry.transactionId ? `Ref: ${text(entry.transactionId)}` : '',
      dateTime(entry.date ?? entry.completedAt ?? entry.createdAt ?? entry.paidAt, { dateStyle: 'medium' }),
    ].filter(Boolean).join('  ·  '))
    : [`Status: ${text(booking.paymentStatus ?? gst.payment.status, gst.due <= 0 ? 'Paid' : gst.paid > 0 ? 'Partially Paid' : 'Unpaid')}`,
      `Method: ${text(gst.payment.method ?? payment.method)}`,
      `Reference: ${text(payment.transactionId ?? payment.reference)}`]
  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(8)
  pdf.setTextColor(30, 41, 59)
  paymentInfo.forEach((entry) => {
    const lines = pdf.splitTextToSize(entry, pageWidth - 36)
    addPageIfNeeded(lines.length * 4.5 + 3)
    pdf.text(lines, 18, y)
    y += lines.length * 4.5 + 2
  })
  y += 6
  for (let page = 1; page <= pdf.getNumberOfPages(); page += 1) {
    pdf.setPage(page)
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(7)
    pdf.setTextColor(120, 130, 145)
    pdf.text('Thank you for choosing Zippsalon.  ·  Generated by Zippsalon', pageWidth / 2, 287, { align: 'center' })
  }

  return pdf.output('blob')
}
