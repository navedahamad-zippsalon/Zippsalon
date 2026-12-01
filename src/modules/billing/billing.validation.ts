import { BillingInvoiceStatus, BillingPaymentStatus, PaymentMethod } from "@prisma/client";
import { z } from "zod";

const dateValue = z.string().datetime({ offset: true });
const invoiceDateFilter = z.string().refine((value) => {
  const parsed = new Date(value);
  return !Number.isNaN(parsed.getTime())
    && (!/^\d{4}-\d{2}-\d{2}$/.test(value) || parsed.toISOString().slice(0, 10) === value);
}, "Enter a valid invoice date.");
const maxMoney = 9_999_999_999.99;
const monetaryAmount = z.union([
  z.number().finite().min(0).max(maxMoney).multipleOf(0.01),
  z.string().max(13).regex(/^\d+(\.\d{1,2})?$/),
]).refine((value) => Number(value) <= maxMoney, "Amount exceeds the supported invoice limit.");
const positiveMonetaryAmount = z.union([
  z.number().finite().positive().max(maxMoney).multipleOf(0.01),
  z.string().max(13).regex(/^\d+(\.\d{1,2})?$/),
]).refine((value) => Number(value) > 0 && Number(value) <= maxMoney, "Payment must be positive and within the supported invoice limit.");
const invoicePayment = z.object({
  amount: positiveMonetaryAmount,
  method: z.nativeEnum(PaymentMethod),
  transactionId: z.string().trim().max(200).optional(),
  referenceNumber: z.string().trim().max(200).optional(),
  paymentMode: z.literal("MANUAL").default("MANUAL"),
  notes: z.string().trim().max(500).optional(),
  receivedAt: dateValue.optional(),
  idempotencyKey: z.string().trim().min(8).max(120).optional(),
});

export const invoiceIdParamsSchema = z.object({ id: z.string().uuid() });
export const bookingIdParamsSchema = z.object({ bookingId: z.string().uuid() });
export const bookingSearchQuerySchema = z.preprocess((value) => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return value;
  const input = value as Record<string, unknown>;
  return input.search === undefined && typeof input.q === "string"
    ? { ...input, search: input.q }
    : input;
}, z.object({
  bookingNumber: z.string().trim().min(1).max(100).optional(),
  search: z.string().trim().min(1).max(160).optional(),
  mobile: z.string().trim().min(5).max(30)
    .refine((value) => value.replace(/\D/g, "").length >= 5, "Enter at least five digits for a mobile number.")
    .optional(),
  appointmentDate: invoiceDateFilter.optional(),
  salonId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
}).refine((value) => Boolean(value.bookingNumber || value.search || value.mobile || value.appointmentDate), {
  message: "bookingNumber, search, mobile, or appointmentDate is required",
}));
export const customerSearchQuerySchema = z.object({
  search: z.string().trim().min(1).max(160).optional(),
  name: z.string().trim().min(1).max(160).optional(),
  mobile: z.string().trim().min(5).max(30)
    .refine((value) => value.replace(/\D/g, "").length >= 5, "Enter at least five digits for a mobile number.")
    .optional(),
  salonId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
}).refine((value) => Boolean(value.search || value.name || value.mobile), {
  message: "search, name, or mobile is required",
});

export const customerHistoryQuerySchema = z.object({
  salonId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  startDate: invoiceDateFilter.optional(),
  endDate: invoiceDateFilter.optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
}).refine((value) => !value.startDate || !value.endDate || new Date(value.startDate) <= new Date(value.endDate), {
  message: "startDate must not be after endDate.",
});

export const customerIdParamsSchema = z.object({ customerId: z.string().uuid() });

const bookingInvoiceSchema = z.object({
  source: z.literal("BOOKING"),
  bookingId: z.string().uuid(),
  discountAmount: monetaryAmount.optional(),
  couponCode: z.string().trim().min(1).max(100).optional(),
  notes: z.string().trim().max(1000).optional(),
  taxType: z.enum(["CGST_SGST", "IGST"]).default("CGST_SGST"),
  applyGst: z.boolean().optional(),
  additionalProducts: z.array(z.object({
    variantId: z.string().uuid(),
    quantity: z.number().int().positive().max(10000),
  })).max(100).default([]),
});

const independentInvoiceSchema = z.object({
  source: z.literal("INDEPENDENT"),
  customer: z.object({
    name: z.string().trim().min(1).max(160),
    mobile: z.string().trim().min(5).max(30),
    email: z.string().trim().email().max(254).optional(),
    address: z.string().trim().max(500).optional(),
  }),
  items: z.array(z.object({
    name: z.string().trim().min(1).max(200),
    category: z.string().trim().max(120).optional(),
    itemType: z.enum(["SERVICE", "PRODUCT"]).optional().default("SERVICE"),
    productId: z.string().uuid().optional(),
    variantId: z.string().uuid().optional(),
    staffId: z.string().uuid().optional(),
    sku: z.string().trim().max(100).optional(),
    quantity: z.number().int().positive().max(10000).default(1),
    unitPrice: monetaryAmount,
  })).min(1).max(100),
  discountAmount: monetaryAmount.optional(),
  notes: z.string().trim().max(1000).optional(),
  taxType: z.enum(["CGST_SGST", "IGST"]).default("CGST_SGST"),
  applyGst: z.boolean().optional(),
  payment: invoicePayment.optional(),
});

export const createInvoiceSchema = z.preprocess((value) => {
  if (typeof value === "object" && value !== null && "source" in value === false && "bookingId" in value) {
    return { ...value, source: "BOOKING" };
  }
  return value;
}, z.discriminatedUnion("source", [bookingInvoiceSchema, independentInvoiceSchema]));

export const invoiceListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(160).optional(),
  salonId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  status: z.nativeEnum(BillingInvoiceStatus).optional(),
  paymentStatus: z.preprocess(
    (value) => value === "PARTIAL" ? BillingPaymentStatus.PARTIALLY_PAID : value,
    z.nativeEnum(BillingPaymentStatus).optional(),
  ),
  bookingId: z.string().trim().max(100).optional(),
  customerName: z.string().trim().max(160).optional(),
  mobile: z.string().trim().max(30).optional(),
  paymentMethod: z.preprocess(
    (value) => value === "ONLINE" ? PaymentMethod.RAZORPAY : value,
    z.nativeEnum(PaymentMethod).optional(),
  ),
  startDate: invoiceDateFilter.optional(),
  endDate: invoiceDateFilter.optional(),
});

export const billingDashboardQuerySchema = z.object({
  period: z.enum(["today", "yesterday", "week", "month", "custom"]).default("today"),
  startDate: invoiceDateFilter.optional(),
  endDate: invoiceDateFilter.optional(),
  salonId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
}).refine((value) => value.period !== "custom" || Boolean(value.startDate && value.endDate), {
  message: "startDate and endDate are required for a custom billing period.",
}).refine((value) => value.period !== "custom"
  || !value.startDate || !value.endDate
  || new Date(value.startDate) <= new Date(value.endDate), {
  message: "startDate must not be after endDate.",
});

export const updateInvoiceSchema = z.object({
  customerAddress: z.string().trim().max(500).nullable().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
  status: z.nativeEnum(BillingInvoiceStatus).optional(),
}).refine((value) => Object.keys(value).length > 0, "At least one invoice field is required");

export const billingCatalogQuerySchema = z.object({
  search: z.string().trim().max(160).optional(),
  categoryId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const invoiceRevisionChangeSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("ADD_SERVICE"),
    serviceId: z.string().uuid(),
    quantity: z.number().int().positive().max(10000).default(1),
    staffId: z.string().uuid().optional(),
    unitPrice: monetaryAmount.optional(),
    discountAmount: monetaryAmount.optional(),
  }),
  z.object({
    action: z.literal("ADD_PRODUCT"),
    variantId: z.string().uuid(),
    quantity: z.number().int().positive().max(10000).default(1),
  }),
  z.object({
    action: z.literal("UPDATE"),
    itemId: z.string().uuid(),
    quantity: z.number().int().positive().max(10000).optional(),
    staffId: z.string().uuid().nullable().optional(),
    unitPrice: monetaryAmount.optional(),
    discountAmount: monetaryAmount.optional(),
  }).refine((value) => Object.keys(value).some((key) => key !== "action" && key !== "itemId"), "Provide at least one invoice item field to update."),
  z.object({ action: z.literal("REMOVE"), itemId: z.string().uuid() }),
]);

export const invoiceRevisionSchema = z.object({
  reason: z.string().trim().min(3).max(500),
  changes: z.array(invoiceRevisionChangeSchema).min(1).max(100),
}).refine((value) => {
  const itemIds = value.changes
    .filter((change) => change.action === "UPDATE" || change.action === "REMOVE")
    .map((change) => change.itemId);
  return new Set(itemIds).size === itemIds.length;
}, "Each existing invoice item may only be changed once per revision.");

export const createInvoicePaymentSchema = z.object({
  amount: positiveMonetaryAmount,
  method: z.nativeEnum(PaymentMethod),
  transactionId: z.string().trim().max(200).optional(),
  referenceNumber: z.string().trim().max(200).optional(),
  paymentMode: z.literal("MANUAL").default("MANUAL"),
  notes: z.string().trim().max(500).optional(),
  receivedAt: dateValue.optional(),
  idempotencyKey: z.string().trim().min(8).max(120).optional(),
});

export const invoicePaymentQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const invoiceRefundSchema = z.object({
  paymentId: z.string().uuid(),
  amount: z.number().positive().or(z.string().regex(/^\d+(\.\d{1,2})?$/)).optional(),
  reason: z.string().trim().min(3).max(500),
  idempotencyKey: z.string().trim().min(8).max(120),
});

export const upsellServicesQuerySchema = z.object({ bookingId: z.string().uuid() });
export const upsellRecommendationsQuerySchema = z.object({ salonId: z.string().uuid() });
const upsellServiceItems = z.array(z.object({
  serviceId: z.string().uuid(),
  quantity: z.number().int().positive().max(100).default(1),
  unitPrice: monetaryAmount.optional(),
  discountAmount: monetaryAmount.optional(),
  staffId: z.string().uuid().optional(),
})).min(1).max(50);

export const addUpsellServicesSchema = z.preprocess((value) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const input = value as Record<string, unknown>;
  return input.items === undefined && Array.isArray(input.services)
    ? { ...input, items: input.services }
    : input;
}, z.object({
  items: upsellServiceItems,
}));
export const upsellInvoiceItemParamsSchema = z.object({ id: z.string().uuid(), itemId: z.string().uuid() });
export const upsellRecommendationsSchema = z.object({
  salonId: z.string().uuid(),
  items: z.array(z.object({
    sourceServiceId: z.string().uuid(),
    recommendedServiceId: z.string().uuid(),
    priority: z.number().int().min(0).max(1000).default(0),
    isActive: z.boolean().default(true),
  })).max(500),
});
export const upsellHistoryQuerySchema = z.object({
  invoiceId: z.string().uuid(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const billingReportQuerySchema = z.object({
  salonId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  startDate: dateValue.optional(),
  endDate: dateValue.optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
