import { Prisma } from "@prisma/client";

const cents = (value: number | string | Prisma.Decimal) => Math.round(Number(value) * 100);
const fromCents = (value: number) => new Prisma.Decimal((value / 100).toFixed(2));

export const DEFAULT_INVOICE_GST_RATES = Object.freeze({
  cgst: 0,
  sgst: 0,
  igst: 0,
});

export function resolveConfiguredCategoryGstRates(
  config: {
    gstPercentage?: number | string | Prisma.Decimal | null;
    applyToServices?: boolean;
    applyToProducts?: boolean;
    rates?: Array<{ category: string; gstRate: number | string | Prisma.Decimal; isActive: boolean }>;
  } | null,
  applyGst: boolean,
) {
  if (!applyGst || !config) return { serviceGstRate: 0, productGstRate: 0 };
  if (config.gstPercentage !== undefined && config.gstPercentage !== null) {
    const percentage = Number(config.gstPercentage);
    if (!Number.isFinite(percentage) || percentage < 0 || percentage > 100) {
      throw { status: 400, code: "INVALID_GST_RATE", message: "GST rate must be between 0 and 100." };
    }
    return {
      serviceGstRate: config.applyToServices === false ? 0 : percentage,
      productGstRate: config.applyToProducts === false ? 0 : percentage,
    };
  }
  const rates = new Map((config.rates ?? []).map((rate) => [rate.category, rate]));
  return {
    serviceGstRate: config.applyToServices !== false && rates.get("SERVICE")?.isActive
      ? Number(rates.get("SERVICE")?.gstRate)
      : 0,
    productGstRate: config.applyToProducts !== false && rates.get("PRODUCT")?.isActive
      ? Number(rates.get("PRODUCT")?.gstRate)
      : 0,
  };
}

export function resolveInvoiceGstRates(
  config: { cgstRate?: number | null; sgstRate?: number | null; igstRate?: number | null } | null,
  applyGst: boolean,
) {
  if (!applyGst) return { cgstRate: 0, sgstRate: 0, igstRate: 0 };
  return {
    cgstRate: Number(config?.cgstRate ?? DEFAULT_INVOICE_GST_RATES.cgst),
    sgstRate: Number(config?.sgstRate ?? DEFAULT_INVOICE_GST_RATES.sgst),
    igstRate: Number(config?.igstRate ?? DEFAULT_INVOICE_GST_RATES.igst),
  };
}

export function calculateBillPreview(input: {
  subtotalCents: number;
  lineDiscountCents: number;
  billDiscountCents: number;
  billDiscountType?: "AMOUNT" | "PERCENT";
  billDiscountValue?: number;
  billDiscountReason?: string;
  couponDiscountCents: number;
  eligibleSubtotalCents: number;
  couponCode?: string | null;
  couponTitle?: string | null;
  cgstRate: number;
  sgstRate: number;
  igstRate: number;
  taxType: "CGST_SGST" | "IGST";
  pricingMode?: "INCLUSIVE" | "EXCLUSIVE";
}) {
  const subtotalCents = input.subtotalCents;
  const lineDiscountCents = input.lineDiscountCents;
  let billDiscountCents = input.billDiscountCents;
  if (input.billDiscountType === "PERCENT") {
    billDiscountCents = Math.round((subtotalCents - lineDiscountCents) * (input.billDiscountValue ?? 0) / 100);
  }
  const couponDiscountCents = input.couponDiscountCents;
  if (lineDiscountCents < 0 || billDiscountCents < 0 || couponDiscountCents < 0
    || lineDiscountCents + billDiscountCents + couponDiscountCents > subtotalCents) {
    throw { status: 400, code: "DISCOUNT_EXCEEDS_TOTAL", message: "The discounts cannot exceed the invoice subtotal." };
  }
  const discountedCents = subtotalCents - lineDiscountCents - billDiscountCents - couponDiscountCents;
  const taxType = input.taxType;
  const cgstRate = taxType === "CGST_SGST" ? input.cgstRate : 0;
  const sgstRate = taxType === "CGST_SGST" ? input.sgstRate : 0;
  const igstRate = taxType === "IGST" ? input.igstRate : 0;
  let taxableCents = discountedCents;
  let cgstCents = 0;
  let sgstCents = 0;
  let igstCents = 0;
  if (input.pricingMode === "INCLUSIVE") {
    const totalRate = cgstRate + sgstRate + igstRate;
    taxableCents = totalRate > 0 ? Math.round(discountedCents * 100 / (100 + totalRate)) : discountedCents;
  } else {
    cgstCents = Math.round(taxableCents * cgstRate / 100);
    sgstCents = Math.round(taxableCents * sgstRate / 100);
    igstCents = Math.round(taxableCents * igstRate / 100);
  }
  if (input.pricingMode === "INCLUSIVE") {
    cgstCents = taxType === "CGST_SGST" ? Math.round(taxableCents * cgstRate / 100) : 0;
    sgstCents = taxType === "CGST_SGST" ? discountedCents - taxableCents - cgstCents : 0;
    igstCents = taxType === "IGST" ? discountedCents - taxableCents : 0;
  }
  const gstCents = cgstCents + sgstCents + igstCents;
  const grandTotalCents = input.pricingMode === "INCLUSIVE" ? discountedCents : taxableCents + gstCents;
  const payableCents = grandTotalCents;
  const roundOffCents = payableCents % 100;
  const roundOff = roundOffCents === 0 ? 0 : Number(((100 - roundOffCents) / 100).toFixed(2));
  return {
    subtotal: subtotalCents / 100,
    lineDiscount: lineDiscountCents / 100,
    billDiscount: {
      type: input.billDiscountType ?? "AMOUNT",
      value: input.billDiscountValue ?? 0,
      amount: billDiscountCents / 100,
      reason: input.billDiscountReason ?? null,
    },
    coupon: input.couponCode
      ? { code: input.couponCode, title: input.couponTitle ?? null, amount: couponDiscountCents / 100, eligibleSubtotal: input.eligibleSubtotalCents / 100 }
      : null,
    totalDiscount: (lineDiscountCents + billDiscountCents + couponDiscountCents) / 100,
    taxableAmount: taxableCents / 100,
    gst: {
      cgst: cgstCents / 100,
      sgst: sgstCents / 100,
      igst: igstCents / 100,
      total: gstCents / 100,
    },
    grandTotal: grandTotalCents / 100,
    roundOff,
    payable: Number(((grandTotalCents + (roundOffCents === 0 ? 0 : 100 - roundOffCents)) / 100).toFixed(2)),
    youSaved: (lineDiscountCents + billDiscountCents + couponDiscountCents) / 100,
    warnings: [] as string[],
  };
}

export function calculateInvoiceTotals(input: {
  subtotalCents: number;
  discountCents: number;
  couponDiscountCents: number;
  cgstRate: number;
  sgstRate: number;
  igstRate: number;
  taxType: "CGST_SGST" | "IGST";
  pricingMode?: "INCLUSIVE" | "EXCLUSIVE";
}) {
  const { subtotalCents, discountCents, couponDiscountCents, taxType } = input;
  if (discountCents < 0 || couponDiscountCents < 0 || discountCents + couponDiscountCents > subtotalCents) {
    throw { status: 400, code: "INVALID_INVOICE_DISCOUNT", message: "The total discount cannot exceed the invoice subtotal." };
  }
  if (!Number.isSafeInteger(subtotalCents) || subtotalCents < 0) {
    throw { status: 400, code: "INVALID_INVOICE_TOTAL", message: "The invoice subtotal is outside the supported amount." };
  }
  const cgstRate = taxType === "CGST_SGST" ? input.cgstRate : 0;
  const sgstRate = taxType === "CGST_SGST" ? input.sgstRate : 0;
  const igstRate = taxType === "IGST" ? input.igstRate : 0;
  const discountedAmountCents = subtotalCents - discountCents - couponDiscountCents;
  const totalRate = cgstRate + sgstRate + igstRate;
  let taxableCents: number;
  let cgstCents: number;
  let sgstCents: number;
  let igstCents: number;
  let totalGstCents: number;
  let grandTotalCents: number;
  if (input.pricingMode === "INCLUSIVE" && totalRate > 0) {
    taxableCents = Math.round(discountedAmountCents * 100 / (100 + totalRate));
    totalGstCents = discountedAmountCents - taxableCents;
    cgstCents = taxType === "CGST_SGST" ? Math.round(taxableCents * cgstRate / 100) : 0;
    sgstCents = taxType === "CGST_SGST" ? totalGstCents - cgstCents : 0;
    igstCents = taxType === "IGST" ? totalGstCents : 0;
    grandTotalCents = discountedAmountCents;
  } else {
    taxableCents = discountedAmountCents;
    cgstCents = Math.round(taxableCents * cgstRate / 100);
    sgstCents = Math.round(taxableCents * sgstRate / 100);
    igstCents = Math.round(taxableCents * igstRate / 100);
    totalGstCents = cgstCents + sgstCents + igstCents;
    grandTotalCents = taxableCents + totalGstCents;
  }
  return {
    taxableAmount: fromCents(taxableCents),
    cgstRate: new Prisma.Decimal(cgstRate.toFixed(4)),
    sgstRate: new Prisma.Decimal(sgstRate.toFixed(4)),
    igstRate: new Prisma.Decimal(igstRate.toFixed(4)),
    cgst: fromCents(cgstCents),
    sgst: fromCents(sgstCents),
    igst: fromCents(igstCents),
    totalGst: fromCents(totalGstCents),
    grandTotal: fromCents(grandTotalCents),
  };
}

export function calculateItemizedInvoiceTotals(input: {
  items: Array<{
    itemType: "SERVICE" | "PRODUCT" | string;
    amountCents: number;
    lineDiscountCents: number;
  }>;
  discountCents: number;
  couponDiscountCents: number;
  couponDiscountByItemCents?: number[];
  couponEligibleByItem?: boolean[];
  serviceGstRate: number;
  productGstRate: number;
  taxType: "CGST_SGST" | "IGST";
  pricingMode: "INCLUSIVE" | "EXCLUSIVE";
}) {
  const { items, discountCents, couponDiscountCents, taxType, pricingMode } = input;
  const subtotalCents = items.reduce((sum, item) => sum + item.amountCents, 0);
  const lineDiscountCents = items.reduce((sum, item) => sum + item.lineDiscountCents, 0);
  if (!Number.isSafeInteger(subtotalCents) || subtotalCents < 0
    || items.some((item) => !Number.isSafeInteger(item.amountCents)
      || !Number.isSafeInteger(item.lineDiscountCents)
      || item.amountCents < 0
      || item.lineDiscountCents < 0
      || item.lineDiscountCents > item.amountCents)) {
    throw { status: 400, code: "INVALID_INVOICE_TOTAL", message: "The invoice contains an invalid line amount." };
  }
  if (![input.serviceGstRate, input.productGstRate].every((rate) => Number.isFinite(rate) && rate >= 0 && rate <= 100)) {
    throw { status: 400, code: "INVALID_GST_RATE", message: "GST rates must be between 0 and 100." };
  }
  if (discountCents < lineDiscountCents || couponDiscountCents < 0
    || discountCents + couponDiscountCents > subtotalCents) {
    throw { status: 400, code: "INVALID_INVOICE_DISCOUNT", message: "The total discount cannot exceed the invoice subtotal." };
  }

  const bases = items.map((item) => item.amountCents - item.lineDiscountCents);
  const baseTotalCents = bases.reduce((sum, amount) => sum + amount, 0);
  const allocate = (amountCents: number, weights: number[]) => {
    const totalWeight = weights.reduce((sum, amount) => sum + amount, 0);
    if (amountCents === 0) return weights.map(() => 0);
    if (!Number.isSafeInteger(amountCents) || amountCents < 0 || amountCents > totalWeight) {
      throw { status: 400, code: "INVALID_INVOICE_DISCOUNT", message: "The discount cannot exceed the eligible item amount." };
    }
    let lastEligibleIndex = -1;
    for (let index = weights.length - 1; index >= 0; index -= 1) {
      if (weights[index] > 0) {
        lastEligibleIndex = index;
        break;
      }
    }
    let allocated = 0;
    return weights.map((weight, index) => {
      const share = index === lastEligibleIndex
        ? amountCents - allocated
        : totalWeight > 0 ? Math.floor(amountCents * weight / totalWeight) : 0;
      allocated += share;
      return share;
    });
  };
  const couponDiscountByItemCents = input.couponDiscountByItemCents;
  const couponAllocations = couponDiscountByItemCents === undefined
    ? allocate(couponDiscountCents, bases)
    : [...couponDiscountByItemCents];
  const couponEligibility = input.couponEligibleByItem;
  if (couponAllocations.length !== items.length
    || (couponEligibility !== undefined && couponEligibility.length !== items.length)
    || couponAllocations.some((amount, index) => !Number.isSafeInteger(amount) || amount < 0 || amount > bases[index])
    || (couponEligibility !== undefined
      && couponAllocations.some((amount, index) => amount > 0 && !couponEligibility[index]))
    || couponAllocations.reduce((sum, amount) => sum + amount, 0) !== couponDiscountCents) {
    throw { status: 400, code: "INVALID_INVOICE_DISCOUNT", message: "Coupon discount must be allocated to eligible invoice items." };
  }
  const remainingBases = bases.map((amount, index) => amount - couponAllocations[index]);
  const manualInvoiceDiscountCents = discountCents - lineDiscountCents;
  const manualAllocations = allocate(manualInvoiceDiscountCents, remainingBases);
  const invoiceDiscountByItem = couponAllocations.map((amount, index) => amount + manualAllocations[index]);

  let serviceTaxableCents = 0;
  let productTaxableCents = 0;
  let serviceGstCents = 0;
  let productGstCents = 0;
  let cgstCents = 0;
  let sgstCents = 0;
  let igstCents = 0;
  const lines = items.map((item, index) => {
    const taxCategory: "PRODUCT" | "SERVICE" = item.itemType === "PRODUCT" ? "PRODUCT" : "SERVICE";
    const configuredRate = taxCategory === "PRODUCT" ? input.productGstRate : input.serviceGstRate;
    const rate = configuredRate;
    const discountedAmountCents = Math.max(0, bases[index] - invoiceDiscountByItem[index]);
    const taxableCents = pricingMode === "INCLUSIVE" && rate > 0
      ? Math.round(discountedAmountCents * 100 / (100 + rate))
      : discountedAmountCents;
    const gstCents = pricingMode === "INCLUSIVE" && rate > 0
      ? discountedAmountCents - taxableCents
      : Math.round(taxableCents * rate / 100);
    const lineCgstCents = taxType === "CGST_SGST" ? Math.round(gstCents / 2) : 0;
    const lineSgstCents = taxType === "CGST_SGST" ? gstCents - lineCgstCents : 0;
    const lineIgstCents = taxType === "IGST" ? gstCents : 0;
    const finalCents = pricingMode === "INCLUSIVE" && rate > 0
      ? discountedAmountCents
      : taxableCents + gstCents;

    if (taxCategory === "PRODUCT") {
      productTaxableCents += taxableCents;
      productGstCents += gstCents;
    } else {
      serviceTaxableCents += taxableCents;
      serviceGstCents += gstCents;
    }
    cgstCents += lineCgstCents;
    sgstCents += lineSgstCents;
    igstCents += lineIgstCents;

    return {
      taxCategory,
      gstRate: new Prisma.Decimal(rate.toFixed(4)),
      taxableAmount: fromCents(taxableCents),
      gstAmount: fromCents(gstCents),
      cgstAmount: fromCents(lineCgstCents),
      sgstAmount: fromCents(lineSgstCents),
      igstAmount: fromCents(lineIgstCents),
      finalAmount: fromCents(finalCents),
    };
  });
  const taxableCents = serviceTaxableCents + productTaxableCents;
  const totalGstCents = serviceGstCents + productGstCents;
  const totalRate = (taxableCents > 0 ? totalGstCents * 100 / taxableCents : 0);
  const componentRate = (amount: number) => new Prisma.Decimal(
    (taxableCents > 0 ? amount * 100 / taxableCents : 0).toFixed(4),
  );
  const grandTotalCents = lines.reduce((sum, line) => sum + cents(line.finalAmount), 0);

  return {
    taxableAmount: fromCents(taxableCents),
    cgstRate: componentRate(cgstCents),
    sgstRate: componentRate(sgstCents),
    igstRate: componentRate(igstCents),
    totalRate: new Prisma.Decimal(totalRate.toFixed(4)),
    cgst: fromCents(cgstCents),
    sgst: fromCents(sgstCents),
    igst: fromCents(igstCents),
    totalGst: fromCents(totalGstCents),
    grandTotal: fromCents(grandTotalCents),
    serviceTaxableAmount: fromCents(serviceTaxableCents),
    productTaxableAmount: fromCents(productTaxableCents),
    serviceGstRate: new Prisma.Decimal(input.serviceGstRate.toFixed(4)),
    productGstRate: new Prisma.Decimal(input.productGstRate.toFixed(4)),
    serviceGst: fromCents(serviceGstCents),
    productGst: fromCents(productGstCents),
    items: lines,
  };
}
