import { Prisma } from "@prisma/client";

const fromCents = (value: number) => new Prisma.Decimal((value / 100).toFixed(2));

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
