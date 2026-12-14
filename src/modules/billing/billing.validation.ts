import { BillingInvoiceStatus, BillingPaymentStatus, BookingStatus, PaymentMethod } from "@prisma/client";
import { z } from "zod";

const dateValue = z.string().datetime({ offset: true });
const billingBookingStatus = z.enum(["PENDING", "CONFIRMED", "CHECKED_IN", "IN_PROGRESS", "DONE", "COMPLETED", "CANCELLED", "NO_SHOW"])
  .transform((status) => status === "COMPLETED" ? BookingStatus.DONE : status);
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

export const invoiceWhatsAppShareSchema = z.object({
  templateId: z.string().uuid().optional(),
  variables: z.any().optional(),
  idempotencyKey: z.string().trim().min(8).max(120).optional(),
});

export const invoiceIdParamsSchema = z.object({ id: z.string().uuid() });
export const invoiceShareTokenParamsSchema = z.object({ token: z.string().min(100).max(200) });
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
export const billingBookingsQuerySchema = z.object({
  search: z.string().trim().min(1).max(160).optional(),
  customerId: z.string().uuid().optional(),
  bookingId: z.string().trim().min(1).max(100).optional(),
  bookingNumber: z.string().trim().min(1).max(100).optional(),
  phone: z.string().trim().min(5).max(30)
    .refine((value) => value.replace(/\D/g, "").length >= 5, "Enter at least five digits for a mobile number.")
    .optional(),
  mobile: z.string().trim().min(5).max(30)
    .refine((value) => value.replace(/\D/g, "").length >= 5, "Enter at least five digits for a mobile number.")
    .optional(),
  name: z.string().trim().min(1).max(160).optional(),
  customerName: z.string().trim().min(1).max(160).optional(),
  email: z.string().trim().email().max(254).optional(),
  bookingDate: invoiceDateFilter.optional(),
  startDate: invoiceDateFilter.optional(),
  endDate: invoiceDateFilter.optional(),
  staffId: z.string().uuid().optional(),
  status: billingBookingStatus.optional(),
  bookingStatus: billingBookingStatus.optional(),
  billingStatus: z.enum(["NOT_BILLED", "DRAFT", "UNPAID", "PARTIALLY_PAID", "PAID", "CANCELLED"]).optional(),
  paymentStatus: z.enum(["UNPAID", "PARTIALLY_PAID", "PAID", "REFUNDED", "PARTIALLY_REFUNDED"]).optional(),
  invoiceStatus: z.nativeEnum(BillingInvoiceStatus).optional(),
  unbilledOnly: z.coerce.boolean().optional(),
  period: z.enum(["TODAY", "YESTERDAY", "THIS_WEEK"]).optional(),
  sortBy: z.enum(["appointmentDate", "createdAt"]).optional(),
  sortOrder: z.enum(["asc", "desc"]).optional(),
  salonId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
}).refine((value) => !value.status || !value.bookingStatus || value.status === value.bookingStatus, {
  message: "status and bookingStatus must match when both are supplied.",
}).refine((value) => !value.period || !(value.bookingDate || value.startDate || value.endDate), {
  message: "period cannot be combined with bookingDate, startDate, or endDate.",
}).refine((value) => !value.startDate || !value.endDate || new Date(value.startDate) <= new Date(value.endDate), {
  message: "startDate must not be after endDate.",
});
export const bookingBillingSearchQuerySchema = billingBookingsQuerySchema.refine((value) =>
  Boolean(value.search || value.phone || value.mobile || value.name || value.customerName || value.email || value.bookingId || value.bookingNumber || value.customerId), {
  message: "Provide a customer name, mobile number, booking number, or customer ID to search.",
});
export const pendingBookingsQuerySchema = z.object({
  search: z.string().trim().min(1).max(160).optional(),
  mobile: z.string().trim().min(5).max(30).optional(),
  appointmentDate: invoiceDateFilter.optional(),
  startDate: invoiceDateFilter.optional(),
  endDate: invoiceDateFilter.optional(),
  salonId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
}).refine((value) => !value.startDate || !value.endDate || new Date(value.startDate) <= new Date(value.endDate), {
  message: "startDate must not be after endDate.",
});
export const customerSearchQuerySchema = z.preprocess((value) => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return value;
  const input = value as Record<string, unknown>;
  return input.search === undefined && typeof input.q === "string"
    ? { ...input, search: input.q }
    : input;
}, z.object({
  customerId: z.string().uuid().optional(),
  search: z.string().trim().min(1).max(160).optional(),
  name: z.string().trim().min(1).max(160).optional(),
  email: z.string().trim().email().max(254).optional(),
  bookingNumber: z.string().trim().min(1).max(100).optional(),
  mobile: z.string().trim().min(5).max(30)
    .refine((value) => value.replace(/\D/g, "").length >= 5, "Enter at least five digits for a mobile number.")
    .optional(),
  salonId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
}).refine((value) => Boolean(value.customerId || value.search || value.name || value.email || value.bookingNumber || value.mobile), {
  message: "customerId, search, name, email, bookingNumber, or mobile is required",
}));
const couponValidationItemSchema = z.object({
  serviceId: z.string().uuid().optional(),
  variantId: z.string().uuid().optional(),
  quantity: z.number().int().positive().max(10000).default(1),
  discountAmount: monetaryAmount.optional(),
  discountPercent: z.number().min(0).max(100).optional(),
}).refine((item) => Boolean(item.serviceId || item.variantId) && !(item.serviceId && item.variantId), {
  message: "Each coupon item must reference one service or product variant.",
}).refine((item) => item.discountAmount === undefined || item.discountPercent === undefined, {
  message: "Specify either a flat line discount or a percentage discount, not both.",
});

export const couponValidationSchema = z.preprocess((value) => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return value;
  const input = value as Record<string, unknown>;
  const services = Array.isArray(input.services) ? input.services : [];
  const products = Array.isArray(input.products) ? input.products : [];
  const toItem = (item: unknown, type: "SERVICE" | "PRODUCT") => {
    if (typeof item === "string") {
      return type === "SERVICE" ? { serviceId: item, quantity: 1 } : { variantId: item, quantity: 1 };
    }
    if (typeof item !== "object" || item === null || Array.isArray(item)) return item;
    const row = item as Record<string, unknown>;
    return {
      ...(type === "SERVICE"
        ? { serviceId: row.serviceId ?? row.id }
        : { variantId: row.variantId ?? row.productVariantId ?? row.id }),
      quantity: row.quantity ?? 1,
      ...(row.discountAmount !== undefined ? { discountAmount: row.discountAmount } : {}),
      ...(row.discountPercent !== undefined ? { discountPercent: row.discountPercent } : {}),
    };
  };
  return {
    ...input,
    code: input.code ?? input.couponCode,
    items: input.items ?? [
      ...services.map((item) => toItem(item, "SERVICE")),
      ...products.map((item) => toItem(item, "PRODUCT")),
    ],
  };
}, z.object({
  code: z.string().trim().min(1).max(100),
  customerId: z.string().uuid().optional(),
  billId: z.string().uuid().optional(),
  bookingId: z.string().uuid().optional(),
  items: z.array(couponValidationItemSchema).max(100).optional(),
  subtotal: monetaryAmount.optional(),
  branchId: z.string().uuid().optional(),
  discountAmount: monetaryAmount.optional(),
  discountPercent: z.number().min(0).max(100).optional(),
  discountReason: z.string().trim().min(3).max(200).optional(),
  applyGst: z.boolean().optional(),
  taxType: z.enum(["CGST_SGST", "IGST"]).optional(),
}).refine((value) => Boolean(value.customerId || value.billId || value.bookingId), {
  path: ["customerId"],
  message: "Provide customerId, billId, or bookingId.",
}).refine((value) => !(value.billId && value.bookingId), {
  path: ["bookingId"],
  message: "Provide either billId or bookingId, not both.",
}).refine((value) => Boolean(value.billId || value.bookingId || value.items?.length), {
  path: ["items"],
  message: "Provide billId or at least one service or product.",
}).refine((value) => value.discountAmount === undefined || value.discountPercent === undefined, {
  message: "Specify either a flat invoice discount or a percentage discount, not both.",
}));
export const couponScopeQuerySchema = z.object({
  salonId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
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

export const customerBookingsQuerySchema = z.object({
  salonId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  startDate: invoiceDateFilter.optional(),
  endDate: invoiceDateFilter.optional(),
  status: z.nativeEnum(BookingStatus).optional(),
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
  discountPercent: z.number().min(0).max(100).optional(),
  couponCode: z.string().trim().min(1).max(100).optional(),
  notes: z.string().trim().max(1000).optional(),
  taxType: z.enum(["CGST_SGST", "IGST"]).optional(),
  applyGst: z.boolean().optional(),
  finalize: z.boolean().optional(),
  payment: invoicePayment.optional(),
  additionalServices: z.array(z.object({
    serviceId: z.string().uuid(),
    quantity: z.number().int().positive().max(10000),
    staffId: z.string().uuid().optional(),
    discountAmount: monetaryAmount.optional(),
    discountPercent: z.number().min(0).max(100).optional(),
  }).refine((value) => value.discountAmount === undefined || value.discountPercent === undefined, {
    message: "Specify either a flat line discount or a percentage discount, not both.",
  })).max(100).default([]),
  additionalProducts: z.array(z.object({
    variantId: z.string().uuid(),
    quantity: z.number().int().positive().max(10000),
    staffId: z.string().uuid().optional(),
    discountAmount: monetaryAmount.optional(),
    discountPercent: z.number().min(0).max(100).optional(),
  }).refine((value) => value.discountAmount === undefined || value.discountPercent === undefined, {
    message: "Specify either a flat line discount or a percentage discount, not both.",
  })).max(100).default([]),
}).refine((value) => value.discountAmount === undefined || value.discountPercent === undefined, {
  message: "Specify either a flat invoice discount or a percentage discount, not both.",
}).superRefine((value, context) => {
  const serviceIds = value.additionalServices.map(({ serviceId }) => serviceId);
  if (new Set(serviceIds).size !== serviceIds.length) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["additionalServices"],
      message: "Each additional service may only appear once; use quantity for multiple units.",
    });
  }
});

const independentInvoiceSchema = z.object({
  source: z.literal("INDEPENDENT"),
  customer: z.object({
    customerId: z.string().uuid().optional(),
    name: z.string().trim().min(1).max(160).optional(),
    mobile: z.string().trim().min(5).max(30).optional(),
    email: z.string().trim().email().max(254).optional(),
    address: z.string().trim().max(500).optional(),
  }).refine((value) => Boolean(value.customerId || (value.name && value.mobile)), {
    message: "Select an existing customer or provide their name and mobile number.",
  }),
  items: z.array(z.object({
    name: z.string().trim().min(1).max(200).optional(),
    category: z.string().trim().max(120).optional(),
    itemType: z.enum(["SERVICE", "PRODUCT"]).optional().default("SERVICE"),
    serviceId: z.string().uuid().optional(),
    productId: z.string().uuid().optional(),
    variantId: z.string().uuid().optional(),
    staffId: z.string().uuid().optional(),
    sku: z.string().trim().max(100).optional(),
    quantity: z.number().int().positive().max(10000).default(1),
    unitPrice: monetaryAmount.optional(),
    discountAmount: monetaryAmount.optional(),
    discountPercent: z.number().min(0).max(100).optional(),
  }).refine((value) => Boolean(value.name || value.serviceId || value.variantId)
    && (value.unitPrice !== undefined || value.serviceId !== undefined || value.variantId !== undefined)
    && !(value.discountAmount !== undefined && value.discountPercent !== undefined)
    && !(value.serviceId && value.variantId)
    && (!value.serviceId || value.itemType !== "PRODUCT")
    && (!value.variantId || value.itemType === "PRODUCT"), {
    message: "Each line needs a name or catalogue item and either a unit price or a catalogue reference; specify only one discount type.",
  })).min(1).max(100),
  discountAmount: monetaryAmount.optional(),
  discountPercent: z.number().min(0).max(100).optional(),
  couponCode: z.string().trim().min(1).max(100).optional(),
  notes: z.string().trim().max(1000).optional(),
  taxType: z.enum(["CGST_SGST", "IGST"]).optional(),
  applyGst: z.boolean().optional(),
  finalize: z.boolean().optional(),
  payment: invoicePayment.optional(),
}).refine((value) => value.discountAmount === undefined || value.discountPercent === undefined, {
  message: "Specify either a flat invoice discount or a percentage discount, not both.",
}).superRefine((value, context) => {
  for (const reference of ["serviceId", "variantId"] as const) {
    const seen = new Set<string>();
    value.items.forEach((item, index) => {
      const id = item[reference];
      if (!id) return;
      if (seen.has(id)) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["items", index, reference],
          message: "A catalogue item may only appear once; use quantity for multiple units.",
        });
      }
      seen.add(id);
    });
  }
});

export const createInvoiceSchema = z.preprocess((value) => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return value;
  const input = value as Record<string, unknown>;
  const normalized = { ...input };
  if (input.gstEnabled !== undefined) {
    normalized.applyGst = input.applyGst === undefined || input.applyGst === input.gstEnabled
      ? input.gstEnabled
      : "__conflicting_gst_toggle__";
  }
  if (input.source === undefined && "bookingId" in input) normalized.source = "BOOKING";
  return normalized;
}, z.discriminatedUnion("source", [bookingInvoiceSchema, independentInvoiceSchema]));

export const invoiceListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(160).optional(),
  salonId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  status: z.nativeEnum(BillingInvoiceStatus).optional(),
  invoiceStatus: z.nativeEnum(BillingInvoiceStatus).optional(),
  paymentStatus: z.preprocess(
    (value) => value === "PARTIAL" ? BillingPaymentStatus.PARTIALLY_PAID : value,
    z.nativeEnum(BillingPaymentStatus).optional(),
  ),
  bookingId: z.string().trim().max(100).optional(),
  customerId: z.string().uuid().optional(),
  customerName: z.string().trim().max(160).optional(),
  mobile: z.string().trim().max(30).optional(),
  paymentMethod: z.preprocess(
    (value) => value === "ONLINE" ? PaymentMethod.RAZORPAY : value,
    z.nativeEnum(PaymentMethod).optional(),
  ),
  startDate: invoiceDateFilter.optional(),
  endDate: invoiceDateFilter.optional(),
}).refine((value) => !value.status || !value.invoiceStatus || value.status === value.invoiceStatus, {
  message: "status and invoiceStatus must match when both are supplied.",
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
    discountPercent: z.number().min(0).max(100).optional(),
  }).refine((value) => value.discountAmount === undefined || value.discountPercent === undefined, {
    message: "Specify either a flat line discount or a percentage discount, not both.",
  }),
  z.object({
    action: z.literal("ADD_PRODUCT"),
    variantId: z.string().uuid(),
    quantity: z.number().int().positive().max(10000).default(1),
    staffId: z.string().uuid().optional(),
    discountAmount: monetaryAmount.optional(),
    discountPercent: z.number().min(0).max(100).optional(),
  }).refine((value) => value.discountAmount === undefined || value.discountPercent === undefined, {
    message: "Specify either a flat line discount or a percentage discount, not both.",
  }),
  z.object({
    action: z.literal("UPDATE"),
    itemId: z.string().uuid(),
    quantity: z.number().int().positive().max(10000).optional(),
    staffId: z.string().uuid().nullable().optional(),
    unitPrice: monetaryAmount.optional(),
    discountAmount: monetaryAmount.optional(),
    discountPercent: z.number().min(0).max(100).optional(),
  }).refine((value) => Object.keys(value).some((key) => key !== "action" && key !== "itemId")
    && (value.discountAmount === undefined || value.discountPercent === undefined), "Provide valid item changes and only one discount type."),
  z.object({ action: z.literal("REMOVE"), itemId: z.string().uuid() }),
]);

export const invoiceRevisionSchema = z.preprocess((value) => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return value;
  const input = value as Record<string, unknown>;
  if (input.gstEnabled === undefined) return value;
  return {
    ...input,
    applyGst: input.applyGst === undefined || input.applyGst === input.gstEnabled
      ? input.gstEnabled
      : "__conflicting_gst_toggle__",
  };
}, z.object({
  reason: z.string().trim().min(3).max(500),
  changes: z.array(invoiceRevisionChangeSchema).max(100).default([]),
  discountAmount: monetaryAmount.nullable().optional(),
  discountPercent: z.number().min(0).max(100).nullable().optional(),
  discountReason: z.string().trim().min(3).max(200).optional(),
  applyGst: z.boolean().optional(),
  taxType: z.enum(["CGST_SGST", "IGST"]).optional(),
  couponCode: z.string().trim().min(1).max(100).nullable().optional(),
}).refine((value) => value.changes.length > 0
  || value.applyGst !== undefined
  || value.couponCode !== undefined
  || value.discountAmount !== undefined
  || value.discountPercent !== undefined, {
  message: "Add at least one invoice item change or update the GST or coupon setting.",
}).refine((value) => value.discountAmount === undefined || value.discountPercent === undefined, {
  message: "Provide either discountAmount or discountPercent, not both.",
}).refine((value) => {
  const amountActive = value.discountAmount !== null && value.discountAmount !== undefined && Number(value.discountAmount) > 0;
  const percentActive = value.discountPercent !== null && value.discountPercent !== undefined && Number(value.discountPercent) > 0;
  return (!amountActive && !percentActive) || (value.discountReason !== undefined);
}, {
  message: "A discount reason is required when discountAmount or discountPercent is above zero.",
}).refine((value) => {
  const itemIds = value.changes
    .filter((change) => change.action === "UPDATE" || change.action === "REMOVE")
    .map((change) => change.itemId);
  return new Set(itemIds).size === itemIds.length;
}, "Each existing invoice item may only be changed once per revision."));

export const invoiceApplyCouponSchema = z.object({
  code: z.string().trim().min(1).max(100),
  reason: z.string().trim().min(3).max(500),
});

export const invoiceRemoveCouponSchema = z.object({
  reason: z.string().trim().min(3).max(500),
});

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
  amount: positiveMonetaryAmount.optional(),
  reason: z.string().trim().min(3).max(500),
  idempotencyKey: z.string().trim().min(8).max(120),
});

export const invoiceCreditNoteSchema = z.object({
  amount: positiveMonetaryAmount.optional(),
  reason: z.string().trim().min(3).max(500),
  items: z.array(z.object({
    invoiceItemId: z.string().uuid(),
    quantity: z.number().int().positive().max(10000),
  })).max(100).optional(),
  idempotencyKey: z.string().trim().min(8).max(120),
}).refine((value) => !value.items || new Set(value.items.map((item) => item.invoiceItemId)).size === value.items.length, {
  message: "Each invoice item may only appear once in a credit note.",
}).refine((value) => value.amount !== undefined || Boolean(value.items?.length), {
  message: "Provide a credit amount or credited invoice items.",
});

export const upsellServicesQuerySchema = z.object({ bookingId: z.string().uuid() });
export const upsellRecommendationsQuerySchema = z.object({ salonId: z.string().uuid() });
const upsellServiceItems = z.array(z.object({
  serviceId: z.string().uuid(),
  quantity: z.number().int().positive().max(100).default(1),
  unitPrice: monetaryAmount.optional(),
  discountAmount: monetaryAmount.optional(),
  discountPercent: z.number().min(0).max(100).optional(),
  staffId: z.string().uuid().optional(),
}).refine((value) => value.discountAmount === undefined || value.discountPercent === undefined, {
  message: "Specify either a flat line discount or a percentage discount, not both.",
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
const invoiceServiceAdditionItems = z.array(z.object({
  serviceId: z.string().uuid(),
  quantity: z.number().int().positive().max(10000).default(1),
  staffId: z.string().uuid().optional(),
})).min(1).max(100);
const invoiceProductAdditionItems = z.array(z.object({
  variantId: z.string().uuid(),
  quantity: z.number().int().positive().max(10000).default(1),
  staffId: z.string().uuid().optional(),
})).min(1).max(100);
function rejectDuplicateInvoiceAdditions<T extends { serviceId?: string; variantId?: string }>(
  value: { items: T[] },
  context: z.RefinementCtx,
) {
  for (const reference of ["serviceId", "variantId"] as const) {
    const seen = new Set<string>();
    value.items.forEach((item, index) => {
      const id = item[reference];
      if (!id) return;
      if (seen.has(id)) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["items", index, reference],
          message: "A catalogue item may only appear once; use quantity for multiple units.",
        });
      }
      seen.add(id);
    });
  }
}
export const addInvoiceServicesSchema = z.object({
  items: invoiceServiceAdditionItems,
}).superRefine(rejectDuplicateInvoiceAdditions);
export const addInvoiceProductsSchema = z.object({
  items: invoiceProductAdditionItems,
}).superRefine(rejectDuplicateInvoiceAdditions);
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
