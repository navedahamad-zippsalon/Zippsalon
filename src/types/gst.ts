export interface GSTConfig {
  id: string
  salonId: string
  cgstRate: number
  sgstRate: number
  igstRate: number
  isActive: boolean
  gstin?: string | null
  placeOfSupplyStateCode?: string | null
  pricingMode?: 'INCLUSIVE' | 'EXCLUSIVE'
  isEnabled?: boolean
  isGstRegistered?: boolean
  businessName?: string | null
  businessAddress?: string | null
  businessState?: string | null
  stateCode?: string | null
  rates?: GSTRate[]
}

export interface GSTRate {
  id: string
  salonId: string
  category: 'SERVICE' | 'PRODUCT'
  gstRate: number
  isActive: boolean
}

export const DEFAULT_INVOICE_GST_RATES = {
  cgstRate: 9,
  sgstRate: 9,
  igstRate: 18,
} as const

export type GSTTaxType = 'INTRA_STATE' | 'INTER_STATE'

export interface GSTBreakdown {
  subtotal: number
  discountPercent: number
  discountAmount: number
  taxableAmount: number
  serviceTaxableAmount: number
  productTaxableAmount: number
  serviceGstRate: number
  productGstRate: number
  serviceGstAmount: number
  productGstAmount: number
  cgstRate: number
  cgstAmount: number
  sgstRate: number
  sgstAmount: number
  igstRate: number
  igstAmount: number
  totalTaxAmount: number
  finalAmount: number
}

export interface PaymentData {
  amount: number
  method: 'CASH' | 'UPI' | 'CARD' | 'OTHER'
  transactionId?: string
}

export interface BookingInvoice {
  id?: string
  invoiceNumber?: string
  salon?: { name?: string; address?: string }
  customer?: { firstName?: string; lastName?: string; phone?: string }
  finalAmount?: number
  totalPaid?: number
  amountDue?: number
  payment?: PaymentData
  [key: string]: unknown
}

export const roundMoney = (value: number) =>
  Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100

export const calculateGSTPreview = (
  subtotal: number,
  discountPercent: number,
  gstConfig: GSTConfig | undefined,
  taxType: GSTTaxType,
  applyGst = true,
  discountAmountOverride?: number,
  items?: Array<{ category: 'SERVICE' | 'PRODUCT'; amount: number; discountAmount?: number }>,
): GSTBreakdown => {
  const safeSubtotal = roundMoney(Math.max(Number(subtotal || 0), 0))
  const safeDiscountPercent = Math.min(Math.max(Number(discountPercent || 0), 0), 100)
  const discountAmount = roundMoney(Math.min(
    Math.max(discountAmountOverride ?? safeSubtotal * safeDiscountPercent / 100, 0),
    safeSubtotal,
  ))
  const lines = items?.length
    ? items
    : [{ category: 'SERVICE' as const, amount: safeSubtotal, discountAmount: 0 }]
  const lineDiscountTotal = lines.reduce((total, item) => total + Math.max(0, Number(item.discountAmount || 0)), 0)
  const discountedLineBases = lines.map((item) => Math.max(0, Number(item.amount || 0) - Number(item.discountAmount || 0)))
  const baseTotal = discountedLineBases.reduce((total, amount) => total + amount, 0)
  const extraDiscount = Math.max(0, discountAmount - lineDiscountTotal)
  let allocatedExtraDiscount = 0
  let serviceTaxableAmount = 0
  let productTaxableAmount = 0
  let serviceGstAmount = 0
  let productGstAmount = 0
  let cgstAmount = 0
  let sgstAmount = 0
  let igstAmount = 0
  const configRate = (category: 'SERVICE' | 'PRODUCT') =>
    Number(gstConfig?.rates?.find((rate) => rate.category === category && rate.isActive)?.gstRate ?? 0)
  const inclusive = gstConfig?.pricingMode === 'INCLUSIVE'
  const finalTotal = lines.reduce((total, item, index) => {
    const discountShare = index === lines.length - 1
      ? extraDiscount - allocatedExtraDiscount
      : baseTotal > 0 ? Math.floor(extraDiscount * discountedLineBases[index] / baseTotal * 100) / 100 : 0
    allocatedExtraDiscount = roundMoney(allocatedExtraDiscount + discountShare)
    const discountedAmount = Math.max(0, discountedLineBases[index] - discountShare)
    const rate = applyGst ? configRate(item.category) : 0
    const taxable = inclusive && rate > 0
      ? roundMoney(discountedAmount * 100 / (100 + rate))
      : roundMoney(discountedAmount)
    const tax = inclusive && rate > 0
      ? roundMoney(discountedAmount - taxable)
      : roundMoney(taxable * rate / 100)
    const cgst = applyGst && taxType === 'INTRA_STATE' ? roundMoney(tax / 2) : 0
    const sgst = applyGst && taxType === 'INTRA_STATE' ? roundMoney(tax - cgst) : 0
    const igst = applyGst && taxType === 'INTER_STATE' ? tax : 0
    if (item.category === 'PRODUCT') {
      productTaxableAmount = roundMoney(productTaxableAmount + taxable)
      productGstAmount = roundMoney(productGstAmount + tax)
    } else {
      serviceTaxableAmount = roundMoney(serviceTaxableAmount + taxable)
      serviceGstAmount = roundMoney(serviceGstAmount + tax)
    }
    cgstAmount = roundMoney(cgstAmount + cgst)
    sgstAmount = roundMoney(sgstAmount + sgst)
    igstAmount = roundMoney(igstAmount + igst)
    return total + (inclusive && rate > 0 ? discountedAmount : taxable + tax)
  }, 0)
  const taxableAmount = roundMoney(serviceTaxableAmount + productTaxableAmount)
  const totalTaxAmount = roundMoney(serviceGstAmount + productGstAmount)
  const cgstRate = taxType === 'INTRA_STATE' ? roundMoney(taxableAmount ? cgstAmount * 100 / taxableAmount : 0) : 0
  const sgstRate = taxType === 'INTRA_STATE' ? roundMoney(taxableAmount ? sgstAmount * 100 / taxableAmount : 0) : 0
  const igstRate = taxType === 'INTER_STATE' ? roundMoney(taxableAmount ? igstAmount * 100 / taxableAmount : 0) : 0

  return {
    subtotal: safeSubtotal,
    discountPercent: safeDiscountPercent,
    discountAmount,
    taxableAmount,
    serviceTaxableAmount,
    productTaxableAmount,
    serviceGstRate: applyGst ? configRate('SERVICE') : 0,
    productGstRate: applyGst ? configRate('PRODUCT') : 0,
    serviceGstAmount,
    productGstAmount,
    cgstRate,
    cgstAmount,
    sgstRate,
    sgstAmount,
    igstRate,
    igstAmount,
    totalTaxAmount,
    finalAmount: roundMoney(finalTotal),
  }
}
