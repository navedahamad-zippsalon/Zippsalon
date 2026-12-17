import {
  BookingStatus,
  BookingServiceStatus,
  BillingInvoiceStatus,
  BillingPaymentMode,
  BillingPaymentStatus,
  CouponDiscountType,
  PaymentMethod,
  PaymentStatus,
  Prisma,
} from "@prisma/client";
import { createHash, createHmac, timingSafeEqual } from "crypto";
import { prisma } from "../../infrastructure/database/prisma";
import { env } from "../../config/env";
import { assertBookingAccess } from "../booking/booking.service";
import { createRazorpayRefund } from "../booking/payment-refund.service";
import { hasSalonPermission } from "../../common/utils/permission.util";
import { getEffectivePermissions } from "../rbac/rbac.service";
import { inventoryService } from "../inventory/inventory.service";
import { resolveSalonCustomer } from "../customer/customer.service";
import { whatsappService } from "../whatsapp/whatsapp.service";
import { normalizePhone } from "../whatsapp/utils/phone";
import {
  calculateInvoiceTotals,
  calculateItemizedInvoiceTotals,
  resolveConfiguredCategoryGstRates,
  resolveInvoiceGstRates,
} from "./billing-calculation";
import {
  deleteCoupon as deleteManagedCoupon,
  getOwnedCoupon,
  listOwnedCoupons,
  saveCoupon,
  setCouponStatus,
  validateCoupon as validateCustomerCoupon,
  findApplicableCouponByCode,
} from "../customer/customer-commerce.service";
import { getBookingAppointmentTimeFields } from "../booking/booking-time";
import { bookingCustomerView } from "../booking/booking-customer";
import { customerDiscoveryConfig } from "../../config/customer-discovery";
import { getLocalDateBounds, getLocalDateTimeParts } from "../salon/branch-working-hours";
export { calculateInvoiceTotals, resolveInvoiceGstRates } from "./billing-calculation";

export type BillingActor = { userId: string; roles: string[]; salonId?: string };
type InvoiceListQuery = {
  page: number;
  limit: number;
  search?: string;
  bookingId?: string;
  customerId?: string;
  customerName?: string;
  mobile?: string;
  paymentMethod?: PaymentMethod;
  salonId?: string;
  branchId?: string;
  status?: BillingInvoiceStatus;
  invoiceStatus?: BillingInvoiceStatus;
  paymentStatus?: BillingPaymentStatus;
  startDate?: string;
  endDate?: string;
};
type BillingDashboardQuery = {
  period: "today" | "yesterday" | "week" | "month" | "custom";
  startDate?: string;
  endDate?: string;
  salonId?: string;
  branchId?: string;
};
export type BillingReportQuery = {
  salonId?: string;
  branchId?: string;
  startDate?: string;
  endDate?: string;
  page?: number;
  limit?: number;
  customerId?: string;
  staffId?: string;
  invoiceNumber?: string;
  search?: string;
  paymentMethod?: PaymentMethod;
  paymentStatus?: BillingPaymentStatus;
  productId?: string;
  categoryId?: string;
};
type BookingSearchQuery = {
  bookingNumber?: string;
  customerId?: string;
  search?: string;
  mobile?: string;
  appointmentDate?: string;
  startDate?: string;
  endDate?: string;
  status?: BookingStatus;
  salonId?: string;
  branchId?: string;
  page?: number;
  limit?: number;
};
type BillingBookingsQuery = {
  search?: string;
  customerId?: string;
  bookingId?: string;
  bookingNumber?: string;
  phone?: string;
  mobile?: string;
  name?: string;
  customerName?: string;
  email?: string;
  bookingDate?: string;
  startDate?: string;
  endDate?: string;
  staffId?: string;
  status?: BookingStatus;
  bookingStatus?: BookingStatus;
  billingStatus?: "NOT_BILLED" | "DRAFT" | "UNPAID" | "PARTIALLY_PAID" | "PAID" | "CANCELLED";
  paymentStatus?: Exclude<BillingPaymentStatus, "CANCELLED">;
  invoiceStatus?: BillingInvoiceStatus;
  unbilledOnly?: boolean;
  period?: "TODAY" | "YESTERDAY" | "THIS_WEEK";
  sortBy?: "appointmentDate" | "createdAt";
  sortOrder?: "asc" | "desc";
  salonId?: string;
  branchId?: string;
  page: number;
  limit: number;
};
type CouponValidationQuery = {
  code: string;
  customerId?: string;
  billId?: string;
  bookingId?: string;
  subtotal?: number | string;
  branchId?: string;
  items?: Array<{
    serviceId?: string;
    variantId?: string;
    quantity: number;
    discountAmount?: number | string;
    discountPercent?: number;
  }>;
  discountAmount?: number | string;
  discountPercent?: number;
  discountReason?: string;
  applyGst?: boolean;
  taxType?: "CGST_SGST" | "IGST";
};
type CustomerSearchQuery = {
  customerId?: string;
  search?: string;
  name?: string;
  email?: string;
  bookingNumber?: string;
  mobile?: string;
  salonId?: string;
  branchId?: string;
  page: number;
  limit: number;
};
type CustomerHistoryQuery = {
  salonId?: string;
  branchId?: string;
  startDate?: string;
  endDate?: string;
  page: number;
  limit: number;
};
type CustomerBookingsQuery = CustomerHistoryQuery & { status?: BookingStatus };
type InitialInvoicePaymentInput = {
  amount: number | string;
  method: PaymentMethod;
  paymentMode: "MANUAL";
  transactionId?: string;
  referenceNumber?: string;
  notes?: string;
  receivedAt?: string;
  idempotencyKey?: string;
};
type BookingInvoiceInput = {
  source: "BOOKING";
  bookingId: string;
  discountAmount?: number | string;
  discountPercent?: number;
  couponCode?: string;
  notes?: string;
  taxType?: "CGST_SGST" | "IGST";
  applyGst?: boolean;
  finalize?: boolean;
  payment?: InitialInvoicePaymentInput;
  additionalServices?: Array<{
    serviceId: string;
    quantity: number;
    staffId?: string;
    discountAmount?: number | string;
    discountPercent?: number;
  }>;
  additionalProducts: Array<{
    variantId: string;
    quantity: number;
    staffId?: string;
    discountAmount?: number | string;
    discountPercent?: number;
  }>;
};
type IndependentInvoiceInput = {
  source: "INDEPENDENT";
  customer: { customerId?: string; name?: string; mobile?: string; email?: string; address?: string };
  items: Array<{
    name?: string;
    category?: string;
    itemType?: "SERVICE" | "PRODUCT";
    serviceId?: string;
    productId?: string;
    variantId?: string;
    staffId?: string;
    sku?: string;
    quantity: number;
    unitPrice?: number | string;
    discountAmount?: number | string;
    discountPercent?: number;
  }>;
  discountAmount?: number | string;
  discountPercent?: number;
  couponCode?: string;
  notes?: string;
  taxType?: "CGST_SGST" | "IGST";
  applyGst?: boolean;
  finalize?: boolean;
  payment?: InitialInvoicePaymentInput;
};
type InvoiceCreateInput = BookingInvoiceInput | IndependentInvoiceInput;

const isAdmin = (roles: string[]) => roles.includes("ADMIN") || roles.includes("SUPER_ADMIN");
async function resolveBillingCouponOwner(actor: BillingActor, scopeId?: string) {
  if (isAdmin(actor.roles)) return { ownerId: actor.userId, ownerType: "ADMIN" as const };
  if (actor.roles.includes("VENDOR")) return { ownerId: actor.userId, ownerType: "VENDOR" as const };

  const selectedScopeId = scopeId ?? actor.salonId;
  let salonIds: string[] | undefined;
  if (selectedScopeId) {
    const selectedSalon = await prisma.salon.findUnique({
      where: { id: selectedScopeId },
      select: { id: true, parentId: true },
    });
    if (!selectedSalon) {
      throw { status: 403, code: "SALON_ACCESS_DENIED", message: "The selected salon is outside your coupon access." };
    }
    salonIds = selectedSalon.parentId
      ? [selectedSalon.id, selectedSalon.parentId]
      : [selectedSalon.id, ...(await prisma.salon.findMany({
        where: { parentId: selectedSalon.id },
        select: { id: true },
      })).map(({ id }) => id)];
  }
  const membership = await prisma.salonStaff.findFirst({
    where: {
      userId: actor.userId,
      isActive: true,
      ...(salonIds ? { salonId: { in: salonIds } } : {}),
    },
    orderBy: { createdAt: "asc" },
    select: { salon: { select: { ownerId: true, parent: { select: { ownerId: true } } } } },
  });
  const ownerId = membership?.salon.parent?.ownerId ?? membership?.salon.ownerId;
  if (!ownerId) {
    throw { status: 403, code: "SALON_ACCESS_DENIED", message: "You do not have access to manage coupons for this salon." };
  }
  return { ownerId, ownerType: "VENDOR" as const };
}
const money = (value: number | string | Prisma.Decimal) =>
  new Prisma.Decimal(Number(value).toFixed(2));
const cents = (value: number | string | Prisma.Decimal) =>
  Math.round(Number(value) * 100);
const fromCents = (value: number) => new Prisma.Decimal((value / 100).toFixed(2));

function allocateAmountByWeights(amountCents: number, weights: number[]) {
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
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
}

function discountCentsForLine(amountCents: number, discountAmount?: number | string, discountPercent?: number) {
  const discountCents = discountPercent !== undefined
    ? Math.round(amountCents * discountPercent / 100)
    : cents(discountAmount ?? 0);
  if (!Number.isSafeInteger(discountCents) || discountCents < 0 || discountCents > amountCents) {
    throw { status: 400, code: "INVALID_INVOICE_DISCOUNT", message: "A line discount cannot exceed its line amount." };
  }
  return discountCents;
}

function invoiceDiscountCents(subtotalCents: number, discountAmount?: number | string, discountPercent?: number) {
  return discountPercent !== undefined
    ? Math.round(subtotalCents * discountPercent / 100)
    : cents(discountAmount ?? 0);
}

function resolveInvoiceTaxSettings(
  config: {
    gstin: string | null;
    placeOfSupplyStateCode?: string | null;
    pricingMode?: string;
  } | null,
  applyGst: boolean,
  requestedTaxType?: "CGST_SGST" | "IGST",
): {
  taxType: "CGST_SGST" | "IGST";
  pricingMode: "INCLUSIVE" | "EXCLUSIVE";
  placeOfSupplyStateCode: string | null;
} {
  if (!applyGst || !config) {
    return {
      taxType: requestedTaxType ?? "CGST_SGST",
      pricingMode: "EXCLUSIVE",
      placeOfSupplyStateCode: config?.placeOfSupplyStateCode ?? null,
    };
  }

  const registrationStateCode = config.gstin?.match(/^\d{2}/)?.[0];
  const placeOfSupplyStateCode = config.placeOfSupplyStateCode ?? registrationStateCode ?? null;
  const taxType: "CGST_SGST" | "IGST" = registrationStateCode && placeOfSupplyStateCode
    ? registrationStateCode === placeOfSupplyStateCode ? "CGST_SGST" : "IGST"
    : requestedTaxType ?? "CGST_SGST";
  if (requestedTaxType && requestedTaxType !== taxType) {
    throw {
      status: 422,
      code: "GST_TAX_TYPE_MISMATCH",
      message: "The requested GST type does not match the configured place of supply.",
    };
  }
  return {
    taxType,
    pricingMode: config.pricingMode === "INCLUSIVE" ? "INCLUSIVE" : "EXCLUSIVE",
    placeOfSupplyStateCode,
  };
}

export function calculateCustomerAverageBillValue(netSpendingCents: number, eligibleBillCount: number) {
  return fromCents(eligibleBillCount > 0
    ? Math.round(netSpendingCents / eligibleBillCount)
    : 0);
}

export function resolveBillingPaymentStatus(
  amountPaid: number,
  grandTotal: number,
  hasProcessedRefund: boolean,
  cancelled = false,
): BillingPaymentStatus {
  if (cancelled) return BillingPaymentStatus.CANCELLED;
  if (amountPaid <= 0) return hasProcessedRefund ? BillingPaymentStatus.REFUNDED : BillingPaymentStatus.UNPAID;
  if (hasProcessedRefund) return BillingPaymentStatus.PARTIALLY_REFUNDED;
  if (amountPaid >= grandTotal) return BillingPaymentStatus.PAID;
  return BillingPaymentStatus.PARTIALLY_PAID;
}

async function assertGstOverridePermission(
  actor: BillingActor,
  salonId: string,
  requestedGst: boolean | undefined,
  configuredGst: boolean,
  permission: "billing.invoice.create" | "billing.invoice.edit" = "billing.invoice.edit",
) {
  if (requestedGst === undefined || requestedGst === configuredGst || isAdmin(actor.roles)) return;
  const permissions = await getEffectivePermissions(actor.userId, salonId);
  if (!permissions.includes(permission)) {
    throw {
      status: 403,
      code: "GST_CONFIGURATION_FORBIDDEN",
      message: "You do not have permission to override the configured GST setting.",
    };
  }
}

function assertGstTreatmentAllowed(applyGst: boolean, config: { gstin: string | null; isActive: boolean } | null) {
  if (!applyGst && config?.isActive && config.gstin) {
    throw {
      status: 422,
      code: "GST_REQUIRED_FOR_REGISTERED_SALON",
      message: "GST cannot be disabled for a registered salon because invoice-item tax exemptions are not configured.",
    };
  }
}

function createTaxCalculationSnapshot(input: {
  applyGst: boolean;
  config: { gstin: string | null; gstName?: string | null; gstPercentage?: number | string | Prisma.Decimal | null } | null;
  taxType: "CGST_SGST" | "IGST";
  pricingMode: "INCLUSIVE" | "EXCLUSIVE";
  placeOfSupplyStateCode: string | null;
  cgstRate: number;
  sgstRate: number;
  igstRate: number;
  items: Array<{
    id?: string;
    itemType: string;
    serviceName: string;
    serviceId?: string | null;
    productId?: string | null;
    sku?: string | null;
    quantity: number;
    unitPrice: number | string | Prisma.Decimal;
    amount: number | string | Prisma.Decimal;
    discountAmount: number | string | Prisma.Decimal;
  }>;
  totals: ReturnType<typeof calculateItemizedInvoiceTotals>;
}) {
  return {
    gstEnabled: input.applyGst,
    registrationType: input.config?.gstin ? "REGISTERED" : "UNREGISTERED",
    gstin: input.config?.gstin ?? null,
    gstName: input.config?.gstName ?? null,
    gstPercentage: input.config?.gstPercentage?.toString() ?? null,
    taxType: input.applyGst ? input.taxType : null,
    pricingMode: input.pricingMode,
    placeOfSupplyStateCode: input.applyGst ? input.placeOfSupplyStateCode : null,
    rates: {
      cgst: input.totals.cgstRate.toString(),
      sgst: input.totals.sgstRate.toString(),
      igst: input.totals.igstRate.toString(),
    },
    amounts: {
      taxable: input.totals.taxableAmount.toString(),
      cgst: input.totals.cgst.toString(),
      sgst: input.totals.sgst.toString(),
      igst: input.totals.igst.toString(),
      totalTax: input.totals.totalGst.toString(),
      grandTotal: input.totals.grandTotal.toString(),
    },
    items: input.items.map((item, index) => {
      const taxLine = input.totals.items[index];
      return {
        ...(item.id ? { invoiceItemId: item.id } : {}),
        itemType: item.itemType,
        serviceName: item.serviceName,
        serviceId: item.serviceId ?? null,
        productId: item.productId ?? null,
        sku: item.sku ?? null,
        quantity: item.quantity,
        unitPrice: money(item.unitPrice).toString(),
        amount: money(item.amount).toString(),
        discountAmount: money(item.discountAmount).toString(),
        taxableAmount: taxLine.taxableAmount.toString(),
        cgst: taxLine.cgstAmount.toString(),
        sgst: taxLine.sgstAmount.toString(),
        igst: taxLine.igstAmount.toString(),
      };
    }),
  };
}

function createItemizedTaxCalculationSnapshot(input: {
  applyGst: boolean;
  config: { gstin: string | null; gstName?: string | null; gstPercentage?: number | string | Prisma.Decimal | null } | null;
  taxType: "CGST_SGST" | "IGST";
  pricingMode: "INCLUSIVE" | "EXCLUSIVE";
  placeOfSupplyStateCode: string | null;
  totals: ReturnType<typeof calculateItemizedInvoiceTotals>;
  items: Array<{
    id?: string;
    itemType: string;
    serviceName: string;
    serviceId?: string | null;
    productId?: string | null;
    sku?: string | null;
    quantity: number;
    unitPrice: number | string | Prisma.Decimal;
    amount: number | string | Prisma.Decimal;
    discountAmount: number | string | Prisma.Decimal;
  }>;
}) {
  return {
    gstEnabled: input.applyGst,
    registrationType: input.config?.gstin ? "REGISTERED" : "UNREGISTERED",
    gstin: input.config?.gstin ?? null,
    gstName: input.config?.gstName ?? null,
    gstPercentage: input.config?.gstPercentage?.toString() ?? null,
    taxType: input.applyGst ? input.taxType : null,
    pricingMode: input.pricingMode,
    placeOfSupplyStateCode: input.applyGst ? input.placeOfSupplyStateCode : null,
    rates: {
      service: input.totals.serviceGstRate.toString(),
      product: input.totals.productGstRate.toString(),
      cgst: input.totals.cgstRate.toString(),
      sgst: input.totals.sgstRate.toString(),
      igst: input.totals.igstRate.toString(),
    },
    amounts: {
      taxable: input.totals.taxableAmount.toString(),
      serviceTaxable: input.totals.serviceTaxableAmount.toString(),
      productTaxable: input.totals.productTaxableAmount.toString(),
      serviceGst: input.totals.serviceGst.toString(),
      productGst: input.totals.productGst.toString(),
      cgst: input.totals.cgst.toString(),
      sgst: input.totals.sgst.toString(),
      igst: input.totals.igst.toString(),
      totalTax: input.totals.totalGst.toString(),
      grandTotal: input.totals.grandTotal.toString(),
    },
    items: input.items.map((item, index) => {
      const taxLine = input.totals.items[index];
      return {
        ...(item.id ? { invoiceItemId: item.id } : {}),
        itemType: item.itemType,
        taxCategory: taxLine.taxCategory,
        gstRate: taxLine.gstRate.toString(),
        serviceName: item.serviceName,
        serviceId: item.serviceId ?? null,
        productId: item.productId ?? null,
        sku: item.sku ?? null,
        quantity: item.quantity,
        unitPrice: money(item.unitPrice).toString(),
        amount: money(item.amount).toString(),
        discountAmount: money(item.discountAmount).toString(),
        taxableAmount: taxLine.taxableAmount.toString(),
        cgst: taxLine.cgstAmount.toString(),
        sgst: taxLine.sgstAmount.toString(),
        igst: taxLine.igstAmount.toString(),
        totalTax: taxLine.gstAmount.toString(),
        finalAmount: taxLine.finalAmount.toString(),
      };
    }),
  };
}

export function calculateRefundTaxBreakdown(
  invoice: {
    taxMode: string;
    grandTotal: Prisma.Decimal;
    taxableAmount: Prisma.Decimal;
    cgst: Prisma.Decimal;
    sgst: Prisma.Decimal;
    igst: Prisma.Decimal;
  },
  refundCents: number,
) {
  const grandTotalCents = cents(invoice.grandTotal);
  if (refundCents <= 0 || refundCents > grandTotalCents) {
    throw { status: 409, code: "INVALID_REFUND_AMOUNT", message: "Refund amount must be positive and cannot exceed the remaining invoice amount." };
  }
  if (invoice.taxMode !== "GST" || grandTotalCents === 0) {
    return {
      taxableAmount: fromCents(refundCents),
      cgstAdjustment: fromCents(0),
      sgstAdjustment: fromCents(0),
      igstAdjustment: fromCents(0),
      totalTaxAdjustment: fromCents(0),
    };
  }
  const prorate = (value: Prisma.Decimal) => Math.round(cents(value) * refundCents / grandTotalCents);
  const cgstAdjustmentCents = prorate(invoice.cgst);
  const sgstAdjustmentCents = prorate(invoice.sgst);
  const igstAdjustmentCents = prorate(invoice.igst);
  const totalTaxAdjustmentCents = cgstAdjustmentCents + sgstAdjustmentCents + igstAdjustmentCents;
  return {
    taxableAmount: fromCents(Math.max(0, refundCents - totalTaxAdjustmentCents)),
    cgstAdjustment: fromCents(cgstAdjustmentCents),
    sgstAdjustment: fromCents(sgstAdjustmentCents),
    igstAdjustment: fromCents(igstAdjustmentCents),
    totalTaxAdjustment: fromCents(totalTaxAdjustmentCents),
  };
}

function rangeWhere(startDate?: string, endDate?: string): Prisma.DateTimeFilter | undefined {
  if (!startDate && !endDate) return undefined;
  const end = endDate ? new Date(endDate) : undefined;
  const endDateOnly = Boolean(endDate && /^\d{4}-\d{2}-\d{2}$/.test(endDate));
  if (end && endDateOnly) end.setUTCDate(end.getUTCDate() + 1);
  return {
    ...(startDate ? { gte: new Date(startDate) } : {}),
    ...(end ? endDateOnly ? { lt: end } : { lte: end } : {}),
  };
}

function shiftDateOnly(date: string, days: number) {
  const shifted = new Date(`${date}T00:00:00.000Z`);
  shifted.setUTCDate(shifted.getUTCDate() + days);
  return shifted.toISOString().slice(0, 10);
}

function getBillingBookingDateRange(query: BillingBookingsQuery): Prisma.DateTimeFilter | undefined {
  if (query.period) {
    const timeZone = customerDiscoveryConfig.timeZone;
    const today = getLocalDateTimeParts(new Date(), timeZone).date;
    const weekday = new Date(`${today}T00:00:00.000Z`).getUTCDay();
    const weekStart = shiftDateOnly(today, -(weekday === 0 ? 6 : weekday - 1));
    const startDate = query.period === "TODAY"
      ? today
      : query.period === "YESTERDAY"
        ? shiftDateOnly(today, -1)
        : weekStart;
    const endDate = query.period === "TODAY"
      ? shiftDateOnly(today, 1)
      : query.period === "YESTERDAY"
        ? today
        : shiftDateOnly(weekStart, 7);
    return {
      gte: getLocalDateBounds(startDate, timeZone).start,
      lt: getLocalDateBounds(endDate, timeZone).start,
    };
  }

  const startDate = query.bookingDate ?? query.startDate;
  const endDate = query.bookingDate ?? query.endDate;
  if (!startDate && !endDate) return undefined;

  const dateOnly = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);
  const start = startDate
    ? dateOnly(startDate)
      ? getLocalDateBounds(startDate, customerDiscoveryConfig.timeZone).start
      : new Date(startDate)
    : undefined;
  const end = endDate
    ? dateOnly(endDate)
      ? getLocalDateBounds(endDate, customerDiscoveryConfig.timeZone).end
      : new Date(endDate)
    : undefined;
  const endIsDateOnly = Boolean(endDate && dateOnly(endDate));

  return {
    ...(start ? { gte: start } : {}),
    ...(end ? endIsDateOnly ? { lt: end } : { lte: end } : {}),
  };
}

function billingStatusWhere(status: BillingBookingsQuery["billingStatus"]): Prisma.BookingWhereInput | undefined {
  if (!status) return undefined;
  switch (status) {
    case "NOT_BILLED":
      return { billingInvoice: { is: null } };
    case "DRAFT":
      return { billingInvoice: { is: { status: BillingInvoiceStatus.DRAFT } } };
    case "UNPAID":
      return { billingInvoice: { is: { status: BillingInvoiceStatus.ISSUED, paymentStatus: BillingPaymentStatus.UNPAID } } };
    case "PARTIALLY_PAID":
      return { billingInvoice: { is: { paymentStatus: BillingPaymentStatus.PARTIALLY_PAID } } };
    case "PAID":
      return { billingInvoice: { is: { paymentStatus: BillingPaymentStatus.PAID } } };
    case "CANCELLED":
      return { billingInvoice: { is: { status: BillingInvoiceStatus.CANCELLED } } };
  }
}

function billingBookingOrderBy(query: BillingBookingsQuery): Prisma.BookingOrderByWithRelationInput[] {
  const direction: Prisma.SortOrder = query.sortOrder ?? "desc";
  const orderBy: Prisma.BookingOrderByWithRelationInput[] = [];
  if (query.sortBy === "createdAt") orderBy.push({ createdAt: direction }, { bookingDate: "desc" });
  else orderBy.push({ bookingDate: direction }, { createdAt: "desc" });
  orderBy.push({ id: "desc" });
  return orderBy;
}

const ALL_BOOKING_STATUSES = Object.values(BookingStatus);

async function baseInvoiceScope(actor: BillingActor): Promise<Prisma.BillingInvoiceWhereInput> {
  if (isAdmin(actor.roles)) return {};
  if (actor.roles.includes("VENDOR")) return { salon: { ownerId: actor.userId } };

  const memberships = await prisma.salonStaff.findMany({
    where: { userId: actor.userId, isActive: true },
    select: { salonId: true, salon: { select: { parentId: true } } },
  });
  const scopes = memberships.map(({ salonId, salon }) => salon.parentId
    ? { salonId: salon.parentId, branchId: salonId }
    : { salonId, branchId: null });
  return scopes.length ? { OR: scopes } : { id: "__no_access__" };
}

async function assertBillingBookingAccess(bookingId: string, actor: BillingActor, action: string) {
  await assertBookingAccess(bookingId, actor, action);
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: { salonId: true, branchId: true, salon: { select: { ownerId: true, parent: { select: { ownerId: true } } } } },
  });
  if (!booking) throw { status: 404, code: "BOOKING_NOT_FOUND", message: "Booking not found." };
  if (isAdmin(actor.roles)) return;
  const permissions = await getEffectivePermissions(actor.userId, booking.branchId ?? booking.salonId);
  if (!permissions.includes("bookings.view")) {
    throw { status: 403, code: "BOOKING_MODULE_DISABLED", message: "Booking-based billing is unavailable without Booking access." };
  }
  if (!actor.roles.includes("VENDOR") && booking.branchId && !await hasSalonPermission(booking.branchId, actor.userId, actor.roles)) {
    throw { status: 403, code: "BRANCH_ACCESS_DENIED", message: "You do not have access to this branch." };
  }
}

async function assertBookingModuleAccess(actor: BillingActor, salonId = actor.salonId) {
  if (isAdmin(actor.roles)) return;
  const permissions = await getEffectivePermissions(actor.userId, salonId);
  if (!permissions.includes("bookings.view")) {
    throw { status: 403, code: "BOOKING_MODULE_DISABLED", message: "Booking-based billing is unavailable without Booking access." };
  }
}

async function baseBookingScope(actor: BillingActor): Promise<Prisma.BookingWhereInput> {
  if (isAdmin(actor.roles)) return {};
  if (actor.roles.includes("VENDOR")) return { salon: { ownerId: actor.userId } };
  const memberships = await prisma.salonStaff.findMany({
    where: { userId: actor.userId, isActive: true },
    select: { salonId: true, salon: { select: { parentId: true } } },
  });
  const scopes = memberships.map(({ salonId, salon }) => salon.parentId
    ? { salonId: salon.parentId, branchId: salonId }
    : { salonId, branchId: null });
  return scopes.length ? { OR: scopes } : { id: "__no_access__" };
}

const normalizeMobile = (value: string) => value.replace(/\D/g, "").replace(/^0+/, "");

function completedBookingSearchWhere(
  query: BookingSearchQuery,
  scope: Prisma.BookingWhereInput,
): Prisma.BookingWhereInput {
  const searchDigits = normalizeMobile(query.search ?? "");
  const searchConditions: Prisma.BookingWhereInput[] = [];
  if (query.bookingNumber) searchConditions.push({ bookingNumber: query.bookingNumber });
  if (query.mobile) {
    searchConditions.push({ customer: { phone: { contains: normalizeMobile(query.mobile).slice(-10) } } });
  }
  if (query.search) {
    searchConditions.push({
      OR: [
        { bookingNumber: { contains: query.search, mode: "insensitive" } },
        { id: { contains: query.search, mode: "insensitive" } },
        ...(customerNameConditions(query.search).length
          ? [{ customer: { AND: customerNameConditions(query.search) } }]
          : []),
        ...(searchDigits.length >= 3
          ? [{ customer: { phone: { contains: searchDigits.slice(-10) } } }]
          : []),
      ],
    });
  }
  const dateRange = query.appointmentDate
    ? rangeWhere(query.appointmentDate, query.appointmentDate)
    : rangeWhere(query.startDate, query.endDate);
  return {
    status: BookingStatus.DONE,
    billingInvoice: null,
    AND: [
      scope,
      ...(query.customerId ? [{ customerId: query.customerId }] : []),
      ...(query.salonId ? [{ salonId: query.salonId }] : []),
      ...(query.branchId ? [{ branchId: query.branchId }] : []),
      ...(query.status ? [{ status: query.status }] : []),
      ...(searchConditions.length ? [{ OR: searchConditions }] : []),
      ...(dateRange ? [{ bookingDate: dateRange }] : []),
    ],
  };
}

function bookingPaymentSummary(booking: {
  finalAmount: number;
  payments: Array<{
    amount: number | string | Prisma.Decimal;
    status?: PaymentStatus;
    refunds: Array<{ amount: number | string | Prisma.Decimal }>;
  }>;
}) {
  const completedPayments = booking.payments.filter((payment) =>
    !payment.status || payment.status === PaymentStatus.COMPLETED || payment.status === PaymentStatus.REFUNDED);
  const grossPaidCents = completedPayments.reduce((sum, payment) => sum + cents(payment.amount), 0);
  const refundCents = completedPayments.reduce(
    (sum, payment) => sum + payment.refunds.reduce((refundSum, refund) => refundSum + cents(refund.amount), 0),
    0,
  );
  const amountPaidCents = Math.max(0, grossPaidCents - refundCents);
  const hasProcessedRefund = refundCents > 0;
  const grandTotalCents = cents(booking.finalAmount);
  return {
    advancePayment: fromCents(amountPaidCents),
    amountPaid: fromCents(amountPaidCents),
    refundAmount: fromCents(refundCents),
    outstandingAmount: fromCents(Math.max(0, grandTotalCents - amountPaidCents)),
    paymentStatus: resolveBillingPaymentStatus(amountPaidCents, grandTotalCents, hasProcessedRefund),
  };
}

export async function listBillingBookings(query: BillingBookingsQuery, actor: BillingActor) {
  if (query.salonId || query.branchId) {
    query = await scopeCustomerQueryToSalon(query, actor);
  }
  await assertBookingModuleAccess(actor, query.branchId ?? query.salonId);
  const scope = await baseBookingScope(actor);
  const dateRange = getBillingBookingDateRange(query);
  const requestedStatus = query.bookingStatus ?? query.status;
  const billingStatusFilter = billingStatusWhere(query.billingStatus);
  const searchConditions: Prisma.BookingWhereInput[] = [];
  if (query.bookingId || query.bookingNumber) {
    const bookingReference = query.bookingNumber ?? query.bookingId ?? "";
    searchConditions.push({
      OR: [
        { id: bookingReference },
        { bookingNumber: bookingReference },
        { id: { contains: bookingReference, mode: "insensitive" } },
      ],
    });
  }
  const phone = query.phone ?? query.mobile;
  if (phone) {
    searchConditions.push({
      customer: { phone: { contains: normalizeMobile(phone).slice(-10) } },
    });
  }
  for (const name of [query.name, query.customerName]) {
    if (name) searchConditions.push({ customer: { AND: customerNameConditions(name) } });
  }
  if (query.email) searchConditions.push({ customer: { email: { contains: query.email, mode: "insensitive" } } });
  if (query.search) {
    const searchDigits = normalizeMobile(query.search);
    searchConditions.push({
      OR: [
        { bookingNumber: { contains: query.search, mode: "insensitive" } },
        { id: { contains: query.search, mode: "insensitive" } },
        { customer: { AND: customerNameConditions(query.search) } },
        { customer: { email: { contains: query.search, mode: "insensitive" } } },
        ...(searchDigits.length >= 5
          ? [{ customer: { phone: { contains: searchDigits.slice(-10) } } }]
          : []),
      ],
    });
  }
  const whereConditions: Prisma.BookingWhereInput[] = [
      scope,
      ...(query.customerId ? [{ customerId: query.customerId }] : []),
      ...(query.salonId ? [{ salonId: query.salonId }] : []),
      ...(query.branchId ? [{ branchId: query.branchId }] : []),
      { status: { in: requestedStatus ? [requestedStatus] : ALL_BOOKING_STATUSES } },
      ...(query.staffId ? [{
        OR: [
          { staffId: query.staffId },
          { services: { some: { staffId: query.staffId, status: { not: BookingServiceStatus.CANCELLED } } } },
        ],
      }] : []),
      ...(dateRange ? [{ bookingDate: dateRange }] : []),
      ...(billingStatusFilter ? [billingStatusFilter] : []),
      ...(query.invoiceStatus ? [{ billingInvoice: { is: { status: query.invoiceStatus } } }] : []),
      ...(query.unbilledOnly ? [{ billingInvoice: { is: null } }] : []),
      ...searchConditions,
  ];
  const where: Prisma.BookingWhereInput = {
    AND: whereConditions,
  };
  const paginationIds = query.paymentStatus
    ? await findBookingsByPaymentStatus(query, actor)
    : null;
  const [total, bookings] = paginationIds
    ? [
      paginationIds.total,
      await prisma.booking.findMany({
        where: { AND: [where, { id: { in: paginationIds.ids } }] },
        orderBy: billingBookingOrderBy(query),
        include: {
          customer: { select: { id: true, firstName: true, lastName: true, phone: true, countryCode: true, email: true, gender: true } },
          services: {
            where: { status: { not: "CANCELLED" } },
            include: {
              service: {
                select: {
                  id: true,
                  name: true,
                  basePrice: true,
                  baseDuration: true,
                  images: { take: 1, select: { url: true } },
                },
              },
              combo: { select: { duration: true } },
              staff: { include: { user: { select: { firstName: true, lastName: true } } } },
            },
          },
          inventoryConsumption: { select: { consumedAt: true } },
          bookingInventoryConsumptionItems: {
            include: {
              service: { select: { id: true, name: true } },
              bookingService: { select: { id: true, name: true } },
              stock: {
                include: {
                  variant: {
                    include: {
                      product: { include: { images: { take: 1, select: { url: true } } } },
                    },
                  },
                },
              },
            },
          },
          extraInventoryConsumptions: {
            include: {
              service: { select: { id: true, name: true } },
              bookingService: { select: { id: true, name: true } },
              stock: {
                include: {
                  variant: {
                    include: {
                      product: { include: { images: { take: 1, select: { url: true } } } },
                    },
                  },
                },
              },
            },
          },
          salon: { select: { id: true, name: true } },
          staff: { include: { user: { select: { firstName: true, lastName: true } } } },
          branch: { select: { id: true, name: true } },
          billingInvoice: {
            select: {
              id: true,
              invoiceNumber: true,
              status: true,
              paymentStatus: true,
              subtotal: true,
              discount: true,
              couponDiscount: true,
              taxableAmount: true,
              cgst: true,
              sgst: true,
              igst: true,
              totalGst: true,
              grandTotal: true,
              amountPaid: true,
              balanceDue: true,
              items: {
                where: { status: "ACTIVE" },
                select: {
                  id: true,
                  itemType: true,
                  productId: true,
                  sku: true,
                  imageUrl: true,
                  serviceName: true,
                  serviceId: true,
                  bookingServiceId: true,
                  source: true,
                  discountAmount: true,
                  quantity: true,
                  unitPrice: true,
                  amount: true,
                },
              },
              payments: { select: { amount: true, method: true, status: true, completedAt: true } },
            },
          },
          payments: {
            select: {
              amount: true,
              method: true,
              status: true,
              transactionId: true,
              referenceNumber: true,
              completedAt: true,
              refunds: { where: { status: "PROCESSED" }, select: { amount: true } },
            },
          },
        },
      }),
    ]
    : await Promise.all([
      prisma.booking.count({ where }),
      prisma.booking.findMany({
        where,
        orderBy: billingBookingOrderBy(query),
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        include: {
          customer: { select: { id: true, firstName: true, lastName: true, phone: true, countryCode: true, email: true, gender: true } },
          services: {
            where: { status: { not: "CANCELLED" } },
            include: {
              service: {
                select: {
                  id: true,
                  name: true,
                  basePrice: true,
                  baseDuration: true,
                  images: { take: 1, select: { url: true } },
                },
              },
              combo: { select: { duration: true } },
              staff: { include: { user: { select: { firstName: true, lastName: true } } } },
            },
          },
          inventoryConsumption: { select: { consumedAt: true } },
          bookingInventoryConsumptionItems: {
            include: {
              service: { select: { id: true, name: true } },
              bookingService: { select: { id: true, name: true } },
              stock: {
                include: {
                  variant: {
                    include: {
                      product: { include: { images: { take: 1, select: { url: true } } } },
                    },
                  },
                },
              },
            },
          },
          extraInventoryConsumptions: {
            include: {
              service: { select: { id: true, name: true } },
              bookingService: { select: { id: true, name: true } },
              stock: {
                include: {
                  variant: {
                    include: {
                      product: { include: { images: { take: 1, select: { url: true } } } },
                    },
                  },
                },
              },
            },
          },
          salon: { select: { id: true, name: true } },
          staff: { include: { user: { select: { firstName: true, lastName: true } } } },
          branch: { select: { id: true, name: true } },
          billingInvoice: {
            select: {
              id: true,
              invoiceNumber: true,
              status: true,
              paymentStatus: true,
              subtotal: true,
              discount: true,
              couponDiscount: true,
              taxableAmount: true,
              cgst: true,
              sgst: true,
              igst: true,
              totalGst: true,
              grandTotal: true,
              amountPaid: true,
              balanceDue: true,
              items: {
                where: { status: "ACTIVE" },
                select: {
                  id: true,
                  itemType: true,
                  productId: true,
                  sku: true,
                  imageUrl: true,
                  serviceName: true,
                  serviceId: true,
                  bookingServiceId: true,
                  source: true,
                  discountAmount: true,
                  quantity: true,
                  unitPrice: true,
                  amount: true,
                },
              },
              payments: { select: { amount: true, method: true, status: true, completedAt: true } },
            },
          },
          payments: {
            select: {
              amount: true,
              method: true,
              status: true,
              transactionId: true,
              referenceNumber: true,
              completedAt: true,
              refunds: { where: { status: "PROCESSED" }, select: { amount: true } },
            },
          },
        },
      }),
    ]);
  return {
    items: bookings.map((booking) => {
      const payment = bookingPaymentSummary(booking);
      const invoice = booking.billingInvoice;
      const invoiceItems = invoice?.items ?? [];
      const billingStatus = !invoice
        ? "NOT_BILLED"
        : invoice.status === BillingInvoiceStatus.CANCELLED
          ? "CANCELLED"
          : invoice.status === BillingInvoiceStatus.DRAFT
            ? "DRAFT"
            : invoice.paymentStatus === BillingPaymentStatus.PAID
              ? "PAID"
              : invoice.paymentStatus === BillingPaymentStatus.PARTIALLY_PAID
                ? "PARTIALLY_PAID"
                : "UNPAID";
      const amountSummary = {
        originalSubtotal: booking.totalAmount,
        subtotal: invoice?.subtotal ?? booking.totalAmount,
        discount: invoice ? Number(invoice.discount) + Number(invoice.couponDiscount) : booking.discountAmount,
        taxableAmount: invoice?.taxableAmount ?? booking.taxableAmount,
        cgst: invoice?.cgst ?? booking.cgstAmount,
        sgst: invoice?.sgst ?? booking.sgstAmount,
        igst: invoice?.igst ?? booking.igstAmount,
        tax: invoice?.totalGst ?? booking.totalTaxAmount,
        grandTotal: invoice?.grandTotal ?? booking.finalAmount,
        amountPaid: invoice?.amountPaid ?? payment.amountPaid,
        amountDue: invoice?.balanceDue ?? payment.outstandingAmount,
      };
      const canGenerateInvoice = booking.status === BookingStatus.DONE
        && !invoice;
      const paymentMethod = invoice?.payments.find((entry) =>
        entry.status === PaymentStatus.COMPLETED || entry.status === PaymentStatus.REFUNDED)?.method
        ?? booking.payments.find((entry) =>
          entry.status === PaymentStatus.COMPLETED || entry.status === PaymentStatus.REFUNDED)?.method
        ?? null;
      const inventoryUsage = {
        finalized: Boolean(booking.inventoryConsumption?.consumedAt),
        items: booking.bookingInventoryConsumptionItems.map((item) => ({
          id: item.id,
          productId: item.stock.variant.product.id,
          productName: item.stock.variant.product.name,
          imageUrl: item.stock.variant.product.images[0]?.url ?? null,
          variantId: item.stock.variant.id,
          variantName: item.stock.variant.name,
          sku: item.stock.variant.sku,
          stockId: item.stockId,
          serviceId: item.serviceId,
          serviceName: item.service.name,
          bookingServiceId: item.bookingServiceId,
          bookingServiceName: item.bookingService.name,
          quantity: Number(item.quantity),
          unit: item.unit,
          stockQuantity: Number(item.stockQuantity),
          stockUnit: item.stock.variant.stockUnit,
          staffId: item.staffId,
        })),
        extraItems: booking.extraInventoryConsumptions.map((item) => ({
          id: item.id,
          productId: item.stock.variant.product.id,
          productName: item.stock.variant.product.name,
          imageUrl: item.stock.variant.product.images[0]?.url ?? null,
          variantId: item.stock.variant.id,
          variantName: item.stock.variant.name,
          sku: item.stock.variant.sku,
          stockId: item.stockId,
          serviceId: item.serviceId,
          serviceName: item.service?.name ?? null,
          bookingServiceId: item.bookingServiceId,
          bookingServiceName: item.bookingService?.name ?? null,
          quantity: Number(item.quantity),
          unit: item.unit,
          stockQuantity: Number(item.stockQuantity),
          stockUnit: item.stock.variant.stockUnit,
          staffId: item.staffId,
          reason: item.reason,
        })),
      };
      return {
      id: booking.id,
      bookingId: booking.id,
      salonId: booking.salonId,
      bookingNumber: booking.bookingNumber,
      bookingDate: booking.bookingDate,
      bookingTime: booking.bookingDate,
      ...getBookingAppointmentTimeFields(booking),
      createdAt: booking.createdAt,
      status: booking.status,
      bookingStatus: booking.status,
      bookingSource: booking.bookingSource,
      salon: booking.salon,
      customer: {
        id: booking.customer.id,
        name: `${booking.customer.firstName} ${booking.customer.lastName ?? ""}`.trim(),
        firstName: booking.customer.firstName,
        lastName: booking.customer.lastName,
        phone: `${booking.customer.countryCode}${booking.customer.phone}`,
        mobile: `${booking.customer.countryCode}${booking.customer.phone}`,
        email: booking.customer.email,
        gender: booking.customer.gender,
      },
      services: booking.services.map((item) => {
        const invoiceItem = invoiceItems.find(({ bookingServiceId }) => bookingServiceId === item.id);
        const staffName = item.staff
          ? `${item.staff.user.firstName} ${item.staff.user.lastName ?? ""}`.trim()
          : booking.staff
            ? `${booking.staff.user.firstName} ${booking.staff.user.lastName ?? ""}`.trim()
            : null;
        const total = Number(item.price) * item.quantity;
        return {
          id: item.serviceId,
          serviceId: item.serviceId,
          bookingServiceId: item.id,
          name: item.name,
          serviceName: item.name,
          imageUrl: item.service?.images[0]?.url ?? null,
          duration: item.service?.baseDuration ?? item.combo?.duration ?? null,
          status: item.status,
          price: item.price,
          unitPrice: item.price,
          originalUnitPrice: item.price,
          quantity: item.quantity,
          discountAmount: invoiceItem?.discountAmount ?? null,
          total,
          totalAmount: invoiceItem?.amount ?? total,
          staffId: item.staffId ?? booking.staffId,
          staffName,
          assignedStaff: staffName ? { id: item.staffId ?? booking.staffId, name: staffName } : null,
        };
      }),
      products: invoiceItems
        .filter((item) => item.itemType === "PRODUCT")
        .map((item) => ({
          invoiceItemId: item.id,
          productId: item.productId,
          name: item.serviceName,
          imageUrl: item.imageUrl,
          sku: item.sku,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          discountAmount: item.discountAmount,
          total: item.amount,
          source: item.source,
        })),
      inventoryUsage,
      branch: booking.branch,
      staff: booking.staff
        ? { id: booking.staff.id, name: `${booking.staff.user.firstName} ${booking.staff.user.lastName ?? ""}`.trim() }
        : null,
      totalAmount: booking.totalAmount,
      discount: booking.discount,
      discountAmount: booking.discountAmount,
      taxableAmount: booking.taxableAmount,
      totalTaxAmount: booking.totalTaxAmount,
      finalAmount: booking.finalAmount,
      amountSummary,
      amountPaid: amountSummary.amountPaid,
      amountDue: amountSummary.amountDue,
      billingStatus,
      payment,
      paymentStatus: invoice?.paymentStatus ?? payment.paymentStatus,
      paymentMethod,
      bookingPaymentStatus: payment.paymentStatus,
      paymentDetails: booking.payments.map((payment) => ({
        amount: payment.amount,
        method: payment.method,
        status: payment.status,
        transactionId: payment.transactionId,
        referenceNumber: payment.referenceNumber,
        completedAt: payment.completedAt,
        refundedAmount: payment.refunds.reduce((sum, refund) => sum + Number(refund.amount), 0),
      })),
      invoice: booking.billingInvoice,
      invoiceExists: Boolean(booking.billingInvoice),
      existingInvoiceId: booking.billingInvoice?.id ?? null,
      invoiceStatus: booking.billingInvoice?.status ?? null,
      canGenerateInvoice,
      invoiceGenerationReason: invoice
        ? "INVOICE_ALREADY_EXISTS"
        : booking.status === BookingStatus.CANCELLED || booking.status === BookingStatus.NO_SHOW
          ? "BOOKING_NOT_BILLABLE"
          : canGenerateInvoice ? null : "BOOKING_NOT_COMPLETED",
      };
    }),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
      hasNextPage: query.page * query.limit < total,
      hasPreviousPage: query.page > 1,
    },
  };
}

export async function searchBillingBookings(query: BillingBookingsQuery, actor: BillingActor) {
  const result = await listBillingBookings(query, actor);
  const customers = new Map<string, {
    customer: typeof result.items[number]["customer"];
    bookings: typeof result.items;
  }>();
  for (const booking of result.items) {
    const group = customers.get(booking.customer.id);
    if (group) group.bookings.push(booking);
    else customers.set(booking.customer.id, { customer: booking.customer, bookings: [booking] });
  }
  return {
    customers: [...customers.values()].map(({ customer, bookings }) => ({
      customer,
      latestBooking: bookings[0],
      previousBookings: bookings.slice(1),
      bookings,
    })),
    bookings: result.items,
    pagination: result.pagination,
  };
}

async function findBookingsByPaymentStatus(
  query: BillingBookingsQuery,
  actor: BillingActor,
): Promise<{ ids: string[]; total: number }> {
  const conditions: Prisma.Sql[] = [];
  if (isAdmin(actor.roles)) {
    conditions.push(Prisma.sql`TRUE`);
  } else if (actor.roles.includes("VENDOR")) {
    conditions.push(Prisma.sql`EXISTS (
      SELECT 1 FROM "Salon" AS scoped_salon
      WHERE scoped_salon."id" = b."salonId" AND scoped_salon."ownerId" = ${actor.userId}
    )`);
  } else {
    const memberships = await prisma.salonStaff.findMany({
      where: { userId: actor.userId, isActive: true },
      select: { salonId: true, salon: { select: { parentId: true } } },
    });
    const scopes = memberships.map(({ salonId, salon }) => salon.parentId
      ? { salonId: salon.parentId, branchId: salonId }
      : { salonId, branchId: null });
    conditions.push(scopes.length
      ? Prisma.sql`(${Prisma.join(scopes.map(({ salonId, branchId }) => Prisma.sql`(
          b."salonId" = ${salonId} AND ${
            branchId ? Prisma.sql`b."branchId" = ${branchId}` : Prisma.sql`b."branchId" IS NULL`
          }
        )`), " OR ")})`
      : Prisma.sql`FALSE`);
  }
  if (query.salonId) conditions.push(Prisma.sql`b."salonId" = ${query.salonId}`);
  if (query.branchId) conditions.push(Prisma.sql`b."branchId" = ${query.branchId}`);
  if (query.customerId) conditions.push(Prisma.sql`b."customerId" = ${query.customerId}`);
  const bookingStatus = query.bookingStatus ?? query.status;
  if (bookingStatus) {
    conditions.push(Prisma.sql`b."status" = CAST(${bookingStatus} AS "BookingStatus")`);
  } else {
    conditions.push(Prisma.sql`b."status" IN (${Prisma.join(
      ALL_BOOKING_STATUSES.map((status) => Prisma.sql`CAST(${status} AS "BookingStatus")`),
    )})`);
  }
  if (query.staffId) {
    conditions.push(Prisma.sql`(
      b."staffId" = ${query.staffId}
      OR EXISTS (
        SELECT 1 FROM "BookingService" scoped_service
        WHERE scoped_service."bookingId" = b."id"
          AND scoped_service."staffId" = ${query.staffId}
          AND scoped_service."status" <> 'CANCELLED'
      )
    )`);
  }
  if (query.invoiceStatus) conditions.push(Prisma.sql`i."status" = ${query.invoiceStatus}`);
  if (query.unbilledOnly) conditions.push(Prisma.sql`i."id" IS NULL`);
  if (query.billingStatus) {
    const billingStatusConditions: Record<NonNullable<BillingBookingsQuery["billingStatus"]>, Prisma.Sql> = {
      NOT_BILLED: Prisma.sql`i."id" IS NULL`,
      DRAFT: Prisma.sql`i."status" = 'DRAFT'`,
      UNPAID: Prisma.sql`i."status" = 'ISSUED' AND i."paymentStatus" = 'UNPAID'`,
      PARTIALLY_PAID: Prisma.sql`i."paymentStatus" = 'PARTIALLY_PAID'`,
      PAID: Prisma.sql`i."paymentStatus" = 'PAID'`,
      CANCELLED: Prisma.sql`i."status" = 'CANCELLED'`,
    };
    conditions.push(billingStatusConditions[query.billingStatus]);
  }
  if (query.bookingId || query.bookingNumber) {
    const bookingReference = query.bookingNumber ?? query.bookingId ?? "";
    const pattern = `%${bookingReference}%`;
    conditions.push(Prisma.sql`(
      b."id" = ${bookingReference} OR b."bookingNumber" = ${bookingReference}
      OR b."id" ILIKE ${pattern}
    )`);
  }
  const addCustomerNameCondition = (value: string) => {
    const tokens = value.trim().split(/\s+/).filter(Boolean);
    if (!tokens.length) return;
    conditions.push(Prisma.sql`(${Prisma.join(tokens.map((token) => {
      const pattern = `%${token}%`;
      return Prisma.sql`(c."firstName" ILIKE ${pattern} OR c."lastName" ILIKE ${pattern})`;
    }), " AND ")})`);
  };
  if (query.name) addCustomerNameCondition(query.name);
  if (query.customerName) addCustomerNameCondition(query.customerName);
  if (query.email) conditions.push(Prisma.sql`c."email" ILIKE ${`%${query.email}%`}`);
  const phone = query.phone ?? query.mobile;
  if (phone) {
    const pattern = `%${normalizeMobile(phone).slice(-10)}%`;
    conditions.push(Prisma.sql`(c."phone" ILIKE ${pattern} OR CONCAT(c."countryCode", c."phone") ILIKE ${pattern})`);
  }
  if (query.search) {
    const pattern = `%${query.search}%`;
    const searchDigits = normalizeMobile(query.search);
    const matches: Prisma.Sql[] = [
      Prisma.sql`b."bookingNumber" ILIKE ${pattern}`,
      Prisma.sql`b."id" ILIKE ${pattern}`,
      Prisma.sql`c."email" ILIKE ${pattern}`,
      Prisma.sql`(${Prisma.join(query.search.trim().split(/\s+/).filter(Boolean).map((token) => {
        const namePattern = `%${token}%`;
        return Prisma.sql`(c."firstName" ILIKE ${namePattern} OR c."lastName" ILIKE ${namePattern})`;
      }), " AND ")})`,
    ];
    if (searchDigits.length >= 5) {
      const phonePattern = `%${searchDigits.slice(-10)}%`;
      matches.push(Prisma.sql`(c."phone" ILIKE ${phonePattern} OR CONCAT(c."countryCode", c."phone") ILIKE ${phonePattern})`);
    }
    conditions.push(Prisma.sql`(${Prisma.join(matches, " OR ")})`);
  }
  const dateRange = getBillingBookingDateRange(query);
  if (dateRange?.gte) conditions.push(Prisma.sql`b."bookingDate" >= ${dateRange.gte}`);
  if (dateRange?.gt) conditions.push(Prisma.sql`b."bookingDate" > ${dateRange.gt}`);
  if (dateRange?.lt) conditions.push(Prisma.sql`b."bookingDate" < ${dateRange.lt}`);
  if (dateRange?.lte) conditions.push(Prisma.sql`b."bookingDate" <= ${dateRange.lte}`);
  const whereSql = Prisma.join(conditions, " AND ");
  const paymentStatusSql = Prisma.sql`CASE
    WHEN GREATEST(COALESCE(bt."amountPaid", 0), 0) <= 0 AND COALESCE(bt."hasRefund", FALSE) THEN 'REFUNDED'
    WHEN GREATEST(COALESCE(bt."amountPaid", 0), 0) <= 0 THEN 'UNPAID'
    WHEN COALESCE(bt."hasRefund", FALSE) THEN 'PARTIALLY_REFUNDED'
    WHEN GREATEST(COALESCE(bt."amountPaid", 0), 0) >= b."finalAmount" THEN 'PAID'
    ELSE 'PARTIALLY_PAID'
  END = ${query.paymentStatus}`;
  const ctes = Prisma.sql`
    WITH payment_totals AS (
      SELECT p."id", p."bookingId", p."amount",
        COALESCE(SUM(pr."amount") FILTER (WHERE pr."status" = 'PROCESSED'), 0) AS "refundAmount",
        COALESCE(BOOL_OR(pr."status" = 'PROCESSED'), FALSE) AS "hasRefund"
      FROM "Payment" p
      LEFT JOIN "PaymentRefund" pr ON pr."paymentId" = p."id"
      WHERE p."status" IN ('COMPLETED', 'REFUNDED') AND p."bookingId" IS NOT NULL
      GROUP BY p."id", p."bookingId", p."amount"
    ), booking_totals AS (
      SELECT pt."bookingId",
        SUM(pt."amount" - pt."refundAmount") AS "amountPaid",
        BOOL_OR(pt."hasRefund") AS "hasRefund"
      FROM payment_totals pt
      GROUP BY pt."bookingId"
    ), filtered AS (
      SELECT b."id", b."bookingDate", b."createdAt",
        CASE WHEN i."id" IS NULL THEN 0 ELSE 1 END AS "invoicePriority"
      FROM "Booking" b
      JOIN "User" c ON c."id" = b."customerId"
      LEFT JOIN "BillingInvoice" i ON i."bookingId" = b."id"
      LEFT JOIN booking_totals bt ON bt."bookingId" = b."id"
      WHERE ${whereSql} AND ${paymentStatusSql}
    )
  `;
  const [countRows, rows] = await Promise.all([
    prisma.$queryRaw<Array<{ total: bigint }>>(Prisma.sql`${ctes} SELECT COUNT(*) AS total FROM filtered`),
    prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
      ${ctes}
      SELECT "id" FROM filtered
      ORDER BY "invoicePriority" ASC,
        ${Prisma.raw(query.sortBy === "createdAt" ? '"createdAt"' : '"bookingDate"')} ${Prisma.raw(query.sortOrder === "asc" ? "ASC" : "DESC")},
        ${Prisma.raw(query.sortBy === "createdAt" ? '"bookingDate" DESC' : '"createdAt" DESC')},
        "id" DESC
      LIMIT ${query.limit} OFFSET ${(query.page - 1) * query.limit}
    `),
  ]);
  return { ids: rows.map(({ id }) => id), total: Number(countRows[0]?.total ?? 0) };
}

async function findCompletedBookings(query: BookingSearchQuery, actor: BillingActor) {
  await assertBookingModuleAccess(actor, query.branchId ?? query.salonId);
  const scope = await baseBookingScope(actor);
  const where = completedBookingSearchWhere(query, scope);
  const bookings = await prisma.booking.findMany({
    where,
    skip: ((query.page ?? 1) - 1) * (query.limit ?? 100),
    take: query.limit ?? 100,
    orderBy: [{ bookingDate: "desc" }, { id: "desc" }],
    include: {
      customer: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          phone: true,
          countryCode: true,
          email: true,
          gender: true,
          dob: true,
          address: true,
        },
      },
      staff: { include: { user: { select: { firstName: true, lastName: true } } } },
      branch: { select: { id: true, name: true } },
      services: {
        include: {
          service: { include: { category: true, images: { take: 1 } } },
          combo: true,
          staff: { include: { user: { select: { firstName: true, lastName: true } } } },
        },
      },
      payments: {
        select: {
          amount: true,
          refunds: { where: { status: "PROCESSED" }, select: { amount: true } },
        },
      },
    },
  });
  return { where, items: bookings.map((booking) => {
    const customer = bookingCustomerView(booking.customer, booking.guestBooking);
    return {
    bookingId: booking.id,
    salonId: booking.salonId,
    bookingNumber: booking.bookingNumber,
    customer: {
      id: booking.customer.id,
      name: customer?.name ?? null,
      firstName: booking.customer.firstName,
      lastName: booking.customer.lastName,
      mobile: `${booking.customer.countryCode}${booking.customer.phone}`,
      email: booking.customer.email,
      gender: booking.customer.gender,
      dob: booking.customer.dob,
      age: ageFromDateOfBirth(booking.customer.dob),
      address: booking.customer.address,
    },
    services: booking.services
      .filter((item) => item.status !== "CANCELLED")
      .map((item) => ({
        bookingServiceId: item.id,
        serviceId: item.serviceId,
        serviceName: item.name,
        category: item.service?.category?.name ?? null,
        description: item.service?.description ?? item.combo?.description ?? null,
        image: item.service?.images[0]?.url ?? null,
        staffId: item.staffId ?? booking.staffId,
        professionalName: item.staff
          ? `${item.staff.user.firstName} ${item.staff.user.lastName ?? ""}`.trim()
          : booking.staff
            ? `${booking.staff.user.firstName} ${booking.staff.user.lastName ?? ""}`.trim()
            : null,
        duration: item.service?.baseDuration ?? item.combo?.duration ?? null,
        price: item.price,
        quantity: item.quantity,
        amount: Number(item.price) * item.quantity,
      })),
    bookingDate: booking.bookingDate,
    ...getBookingAppointmentTimeFields(booking),
    branch: booking.branch,
    bookingStatus: booking.status,
    bookingSource: booking.bookingSource,
    bookingNotes: booking.notes,
    totalAmount: booking.totalAmount,
    discount: booking.discount,
    discountAmount: booking.discountAmount,
    totalTaxAmount: booking.totalTaxAmount,
    finalAmount: booking.finalAmount,
    ...bookingPaymentSummary(booking),
    billingStatus: "NOT_BILLED",
  };
  }) };
}

export async function getCustomerBookings(customerId: string, actor: BillingActor, query: CustomerBookingsQuery) {
  query = await scopeCustomerQueryToSalon(query, actor);
  const customer = await assertCustomerHistoryAccess(customerId, actor, query);
  const result = await listBillingBookings({
    customerId,
    salonId: query.salonId,
    branchId: query.branchId,
    startDate: query.startDate,
    endDate: query.endDate,
    status: query.status,
    page: query.page,
    limit: query.limit,
  }, actor);
  return {
    customer: {
      id: customer.id,
      name: `${customer.firstName} ${customer.lastName ?? ""}`.trim(),
      mobile: `${customer.countryCode}${customer.phone}`,
      email: customer.email,
      gender: customer.gender,
      dob: customer.dob,
      age: ageFromDateOfBirth(customer.dob),
      address: customer.address,
      source: customer.salonCustomers[0]?.source ?? null,
    },
    bookings: result.items,
    pagination: result.pagination,
  };
}

export async function searchCompletedBookings(query: BookingSearchQuery, actor: BillingActor) {
  const { items } = await findCompletedBookings(query, actor);
  return items;
}

export async function searchCompletedBookingsPage(query: BookingSearchQuery, actor: BillingActor) {
  const { where, items } = await findCompletedBookings(query, actor);
  const total = await prisma.booking.count({ where });
  return {
    items,
    pagination: {
      page: query.page ?? 1,
      limit: query.limit ?? 20,
      total,
      totalPages: Math.ceil(total / (query.limit ?? 20)),
      hasNextPage: (query.page ?? 1) * (query.limit ?? 20) < total,
      hasPreviousPage: (query.page ?? 1) > 1,
    },
  };
}

export async function getPendingBookingsForBilling(query: BookingSearchQuery, actor: BillingActor) {
  const result = await searchCompletedBookingsPage(query, actor);
  return {
    ...result,
    items: result.items.map((booking) => ({
      ...booking,
      billingStatus: "READY_FOR_BILLING",
      notification: {
        type: "BOOKING_READY_FOR_BILLING",
        title: "Booking ready for billing",
        message: `${booking.customer.firstName} ${booking.customer.lastName ?? ""} has a completed booking ready for an invoice.`,
      },
    })),
  };
}

export async function searchCompletedBookingsByCustomerMobile(mobile: string, actor: BillingActor) {
  const bookings = await searchCompletedBookings({ mobile }, actor);
  const first = bookings[0];
  return {
    customer: first?.customer ?? null,
    bookings,
    message: bookings.length ? undefined : "No completed bookings found for this mobile number.",
  };
}

function customerNameConditions(value: string): Prisma.UserWhereInput[] {
  return value.trim().split(/\s+/).filter(Boolean).map((token) => ({
    OR: [
      { firstName: { contains: token, mode: "insensitive" } },
      { lastName: { contains: token, mode: "insensitive" } },
    ],
  }));
}

function ageFromDateOfBirth(dob: Date | null | undefined) {
  if (!dob) return null;
  const today = new Date();
  let age = today.getUTCFullYear() - dob.getUTCFullYear();
  if (today.getUTCMonth() < dob.getUTCMonth()
    || (today.getUTCMonth() === dob.getUTCMonth() && today.getUTCDate() < dob.getUTCDate())) {
    age -= 1;
  }
  return age;
}

type CustomerStatistics = {
  totalVisits: number;
  totalCompletedBills: number;
  totalInvoices: number;
  lifetimeSpending: Prisma.Decimal;
  totalSpent: Prisma.Decimal;
  totalDiscountReceived: Prisma.Decimal;
  averageBillValue: Prisma.Decimal;
  totalServicesPurchased: number;
  totalProductsPurchased: number;
  outstandingAmount: Prisma.Decimal;
  lastVisitDate: Date | null;
  lastInvoiceAmount: Prisma.Decimal | null;
};

const emptyCustomerStatistics = (): CustomerStatistics => ({
  totalVisits: 0,
  totalCompletedBills: 0,
  totalInvoices: 0,
  lifetimeSpending: fromCents(0),
  totalSpent: fromCents(0),
  totalDiscountReceived: fromCents(0),
  averageBillValue: fromCents(0),
  totalServicesPurchased: 0,
  totalProductsPurchased: 0,
  outstandingAmount: fromCents(0),
  lastVisitDate: null,
  lastInvoiceAmount: null,
});

async function getAccessibleCustomerSalons(actor: BillingActor) {
  if (isAdmin(actor.roles)) {
    return prisma.salon.findMany({
      where: { isActive: true },
      select: { id: true, parentId: true },
    });
  }
  if (actor.roles.includes("VENDOR")) {
    return prisma.salon.findMany({
      where: {
        isActive: true,
        OR: [{ ownerId: actor.userId }, { parent: { ownerId: actor.userId } }],
      },
      select: { id: true, parentId: true },
    });
  }
  const memberships = await prisma.salonStaff.findMany({
    where: { userId: actor.userId, isActive: true },
    select: { salonId: true, salon: { select: { id: true, parentId: true } } },
  });
  return memberships.flatMap(({ salonId, salon }) => salon.parentId
    ? [{ id: salon.parentId, parentId: null }, { id: salonId, parentId: salon.parentId }]
    : [{ id: salonId, parentId: null }]);
}

async function scopeCustomerQueryToSalon<T extends { salonId?: string; branchId?: string }>(
  query: T,
  actor: BillingActor,
  accessibleSalons?: Array<{ id: string; parentId: string | null }>,
): Promise<T> {
  const salons = accessibleSalons ?? await getAccessibleCustomerSalons(actor);
  if (query.salonId || query.branchId) {
    const selected = query.branchId
      ? salons.find(({ id }) => id === query.branchId)
      : salons.find(({ id }) => id === query.salonId);
    if (!selected) {
      throw { status: 403, code: "SALON_ACCESS_DENIED", message: "The selected salon or branch is outside your billing access." };
    }
    const rootSalonId = selected.parentId ?? selected.id;
    if (query.salonId) {
      const requestedSalon = salons.find(({ id }) => id === query.salonId);
      if (!requestedSalon || (requestedSalon.parentId ?? requestedSalon.id) !== rootSalonId) {
        throw { status: 403, code: "SALON_ACCESS_DENIED", message: "The selected branch does not belong to the requested salon." };
      }
    }
    return {
      ...query,
      salonId: rootSalonId,
      branchId: selected.parentId ? selected.id : undefined,
    };
  }
  const selected = actor.salonId ? salons.find(({ id }) => id === actor.salonId) : undefined;
  if (actor.salonId && !selected) {
    throw { status: 403, code: "SALON_ACCESS_DENIED", message: "The selected salon is outside your billing access." };
  }
  if (selected?.parentId) {
    return { ...query, salonId: selected.parentId, branchId: selected.id };
  }
  if (selected) return { ...query, salonId: selected.id };
  const rootIds = [...new Set(salons.map(({ parentId, id }) => parentId ?? id))];
  if (rootIds.length !== 1) {
    throw { status: 400, code: "SALON_CONTEXT_REQUIRED", message: "Select a salon before loading customer billing history." };
  }
  return { ...query, salonId: rootIds[0] };
}

function accessibleCustomerSalonIds(
  salons: Array<{ id: string; parentId: string | null }>,
  query: { salonId?: string; branchId?: string },
) {
  const requestedIds = query.branchId
    ? [query.branchId, salons.find(({ id }) => id === query.branchId)?.parentId]
    : query.salonId
      ? [query.salonId, ...salons.filter(({ parentId }) => parentId === query.salonId).map(({ id }) => id)]
      : undefined;
  return [...new Set(salons
    .filter(({ id }) => !requestedIds || requestedIds.includes(id))
    .map(({ id }) => id))];
}

const successfulCustomerPaymentStatuses = [PaymentStatus.COMPLETED, PaymentStatus.REFUNDED];
const eligibleCustomerBillingInvoice: Prisma.BillingInvoiceWhereInput = {
  OR: [
    { payments: { some: { status: { in: successfulCustomerPaymentStatuses } } } },
    { booking: { is: { payments: { some: { status: { in: successfulCustomerPaymentStatuses } } } } } },
    {
      AND: [
        { payments: { none: {} } },
        {
          OR: [
            { bookingId: null },
            { booking: { is: { payments: { none: {} } } } },
          ],
        },
      ],
    },
  ],
};

async function getBillingCustomerStatistics(
  customerIds: string[],
  scope: Prisma.BillingInvoiceWhereInput,
  bookingScope: Prisma.BookingWhereInput,
  salonId?: string,
  branchId?: string,
) {
  const statistics = new Map<string, CustomerStatistics>();
  if (!customerIds.length) return statistics;
  const [invoices, completedBookings] = await Promise.all([
    prisma.billingInvoice.findMany({
    where: {
      AND: [
        scope,
        { status: BillingInvoiceStatus.ISSUED },
        eligibleCustomerBillingInvoice,
        { OR: [{ customerId: { in: customerIds } }, { booking: { customerId: { in: customerIds } } }] },
        ...(salonId ? [{ salonId }] : []),
        ...(branchId ? [{ branchId }] : []),
      ],
    },
    orderBy: [{ invoiceDate: "desc" }, { id: "desc" }],
    select: {
      id: true,
      customerId: true,
      bookingId: true,
      invoiceDate: true,
      grandTotal: true,
      amountPaid: true,
      balanceDue: true,
      discount: true,
      couponDiscount: true,
      booking: { select: { customerId: true, bookingDate: true } },
      items: {
        where: { status: "ACTIVE" },
        select: { itemType: true, quantity: true },
      },
    },
    }),
    prisma.booking.groupBy({
      by: ["customerId"],
      where: {
        AND: [
          bookingScope,
          { customerId: { in: customerIds }, status: BookingStatus.DONE, bookingDate: { lte: new Date() } },
          ...(salonId ? [{ salonId }] : []),
          ...(branchId ? [{ branchId }] : []),
        ],
      },
      _count: { _all: true },
      _max: { bookingDate: true },
    }),
  ]);
  for (const customerId of customerIds) statistics.set(customerId, emptyCustomerStatistics());
  for (const bookingGroup of completedBookings) {
    const summary = statistics.get(bookingGroup.customerId);
    if (!summary) continue;
    summary.totalVisits = bookingGroup._count._all;
    summary.lastVisitDate = bookingGroup._max.bookingDate;
  }
  for (const invoice of invoices) {
    const customerId = invoice.customerId ?? invoice.booking?.customerId;
    if (!customerId) continue;
    let summary = statistics.get(customerId);
    if (!summary) {
      summary = emptyCustomerStatistics();
      statistics.set(customerId, summary);
    }
    if (!invoice.bookingId) summary.totalVisits += 1;
    summary.totalCompletedBills += 1;
    summary.totalInvoices += 1;
    const spentCents = cents(summary.totalSpent) + cents(invoice.amountPaid);
    summary.totalSpent = fromCents(spentCents);
    summary.lifetimeSpending = summary.totalSpent;
    summary.outstandingAmount = fromCents(cents(summary.outstandingAmount) + cents(invoice.balanceDue));
    summary.totalDiscountReceived = fromCents(
      cents(summary.totalDiscountReceived) + cents(invoice.discount) + cents(invoice.couponDiscount),
    );
    summary.totalServicesPurchased += invoice.items
      .filter(({ itemType }) => itemType === "SERVICE" || itemType === "COMBO")
      .reduce((sum, item) => sum + item.quantity, 0);
    summary.totalProductsPurchased += invoice.items
      .filter(({ itemType }) => itemType === "PRODUCT")
      .reduce((sum, item) => sum + item.quantity, 0);
    const visitDate = invoice.booking?.bookingDate ?? invoice.invoiceDate;
    if (!summary.lastVisitDate || visitDate > summary.lastVisitDate) {
      summary.lastVisitDate = visitDate;
      summary.lastInvoiceAmount = invoice.grandTotal;
    }
  }
  for (const [customerId, summary] of statistics) {
    summary.averageBillValue = calculateCustomerAverageBillValue(
      cents(summary.lifetimeSpending),
      summary.totalCompletedBills,
    );
  }
  return statistics;
}

export async function searchBillingCustomers(query: CustomerSearchQuery, actor: BillingActor) {
  const accessibleSalons = await getAccessibleCustomerSalons(actor);
  query = await scopeCustomerQueryToSalon(query, actor, accessibleSalons);
  const invoiceScope = await baseInvoiceScope(actor);
  const bookingScope = await baseBookingScope(actor);
  const customerSalonIds = accessibleCustomerSalonIds(accessibleSalons, query);
  const bookingFilters: Prisma.BookingWhereInput[] = [
    bookingScope,
    ...(query.salonId ? [{ salonId: query.salonId }] : []),
    ...(query.branchId ? [{ branchId: query.branchId }] : []),
  ];
  const customerBookingSearchFilters: Prisma.BookingWhereInput[] = [
    bookingScope,
    ...(query.salonId ? [{ salonId: query.salonId }] : []),
    ...(query.branchId ? [{ branchId: query.branchId }] : []),
  ];
  const invoiceFilters: Prisma.BillingInvoiceWhereInput[] = [
    invoiceScope,
    { status: { not: BillingInvoiceStatus.CANCELLED } },
    ...(query.salonId ? [{ salonId: query.salonId }] : []),
    ...(query.branchId ? [{ branchId: query.branchId }] : []),
  ];
  const terms: Prisma.UserWhereInput[] = [];
  if (query.customerId) terms.push({ id: query.customerId });
  if (query.name) terms.push(...customerNameConditions(query.name));
  if (query.email) terms.push({ email: { contains: query.email, mode: "insensitive" } });
  if (query.mobile) {
    const digits = normalizeMobile(query.mobile);
    terms.push({ phone: { contains: digits.slice(-10) } });
  }
  if (query.search) {
    const digits = normalizeMobile(query.search);
    const mobileSearch = digits.length >= 5
      ? [{ phone: { contains: digits.slice(-10) } }]
      : [];
    const bookingSearch: Prisma.UserWhereInput[] = [
      {
        customerBookings: {
          some: {
            AND: [
              ...customerBookingSearchFilters,
              {
                OR: [
                  { id: { contains: query.search, mode: "insensitive" } },
                  { bookingNumber: { contains: query.search, mode: "insensitive" } },
                ],
              },
            ],
          },
        },
      },
    ];
    const invoiceSearch: Prisma.UserWhereInput[] = [{
      billingInvoices: {
        some: {
          AND: [
            ...invoiceFilters,
            { invoiceNumber: { contains: query.search, mode: "insensitive" } },
          ],
        },
      },
    }];
    terms.push({
      OR: [
        ...( /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(query.search)
          ? [{ id: query.search }]
          : []),
        ...customerNameConditions(query.search),
        { email: { contains: query.search, mode: "insensitive" } },
        ...mobileSearch,
        ...bookingSearch,
        ...invoiceSearch,
      ],
    });
  }
  if (query.bookingNumber) {
    terms.push({
      customerBookings: {
        some: {
          AND: [
            ...customerBookingSearchFilters,
            { bookingNumber: { contains: query.bookingNumber, mode: "insensitive" } },
          ],
        },
      },
    });
  }
  const where: Prisma.UserWhereInput = {
    AND: [
      { isActive: true },
      {
        OR: [
          { customerBookings: { some: { AND: bookingFilters } } },
          { billingInvoices: { some: { AND: invoiceFilters } } },
          { salonCustomers: { some: { salonId: { in: customerSalonIds } } } },
        ],
      },
      ...terms,
    ],
  };
  const [total, users] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      orderBy: [{ firstName: "asc" }, { lastName: "asc" }, { id: "asc" }],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      select: {
        id: true,
        firstName: true,
        lastName: true,
        phone: true,
        countryCode: true,
        email: true,
        gender: true,
        dob: true,
        address: true,
        salonCustomers: {
          where: { salonId: { in: customerSalonIds } },
          select: { source: true },
          take: 1,
        },
      },
    }),
  ]);
  const statistics = await getBillingCustomerStatistics(
    users.map(({ id }) => id),
    invoiceScope,
    bookingScope,
    query.salonId,
    query.branchId,
  );
  const customers = users.map((user) => ({
    id: user.id,
    name: `${user.firstName} ${user.lastName ?? ""}`.trim(),
    firstName: user.firstName,
    lastName: user.lastName,
    mobile: `${user.countryCode}${user.phone}`,
    email: user.email,
    gender: user.gender,
    dob: user.dob,
    age: ageFromDateOfBirth(user.dob),
    address: user.address,
    source: user.salonCustomers[0]?.source ?? null,
    ...(statistics.get(user.id) ?? emptyCustomerStatistics()),
  }));
  const selectedCustomerId = query.customerId ?? (customers.length === 1 ? customers[0].id : undefined);
  const bookingAccess = isAdmin(actor.roles)
    || (await getEffectivePermissions(actor.userId, query.branchId ?? query.salonId)).includes("bookings.view");
  const [bookings, bookingContext] = await Promise.all([
    listBillingBookings({
      ...(selectedCustomerId ? { customerId: selectedCustomerId } : {}),
      ...(query.bookingNumber ? { bookingNumber: query.bookingNumber } : {}),
      ...(query.search ? { search: query.search } : {}),
      ...(query.name ? { name: query.name } : {}),
      ...(query.email ? { email: query.email } : {}),
      ...(query.mobile ? { mobile: query.mobile } : {}),
      salonId: query.salonId,
      branchId: query.branchId,
      page: query.page,
      limit: query.limit,
    }, actor).then((result) => result.items),
    selectedCustomerId && bookingAccess
      ? getCustomerBookingContext(selectedCustomerId, actor, {
        salonId: query.salonId,
        branchId: query.branchId,
        page: 1,
        limit: 20,
      })
      : Promise.resolve(null),
  ]);
  return {
    customer: customers[0] ?? bookings[0]?.customer ?? null,
    customers,
    bookings,
    bookingContext,
    defaultBookingId: bookings[0]?.bookingId ?? null,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
      hasNextPage: query.page * query.limit < total,
      hasPreviousPage: query.page > 1,
    },
    message: customers.length || bookings.length ? undefined : "No customers found for this search.",
  };
}

function customerInvoiceWhere(
  customerId: string,
  actorScope: Prisma.BillingInvoiceWhereInput,
  query: CustomerHistoryQuery,
  requireEligiblePayment = false,
): Prisma.BillingInvoiceWhereInput {
  const dateRange = rangeWhere(query.startDate, query.endDate);
  return {
    AND: [
      actorScope,
      { status: BillingInvoiceStatus.ISSUED },
      ...(requireEligiblePayment ? [eligibleCustomerBillingInvoice] : []),
      { OR: [{ customerId }, { booking: { customerId } }] },
      ...(query.salonId ? [{ salonId: query.salonId }] : []),
      ...(query.branchId ? [{ branchId: query.branchId }] : []),
      ...(dateRange ? [{ invoiceDate: dateRange }] : []),
    ],
  };
}

async function assertCustomerHistoryAccess(customerId: string, actor: BillingActor, query: CustomerHistoryQuery) {
  const scope = await baseInvoiceScope(actor);
  const bookingScope = await baseBookingScope(actor);
  const salonIds = accessibleCustomerSalonIds(await getAccessibleCustomerSalons(actor), query);
  const customer = await prisma.user.findFirst({
    where: {
      id: customerId,
      OR: [
        { billingInvoices: { some: { AND: [
          scope,
          { status: { not: BillingInvoiceStatus.CANCELLED } },
          ...(query.salonId ? [{ salonId: query.salonId }] : []),
          ...(query.branchId ? [{ branchId: query.branchId }] : []),
        ] } } },
        {
          customerBookings: {
            some: { AND: [
              bookingScope,
              ...(query.salonId ? [{ salonId: query.salonId }] : []),
              ...(query.branchId ? [{ branchId: query.branchId }] : []),
            ] },
          },
        },
        { salonCustomers: { some: { salonId: { in: salonIds } } } },
      ],
    },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      phone: true,
      countryCode: true,
      email: true,
      gender: true,
      dob: true,
      address: true,
      salonCustomers: {
        where: { salonId: { in: salonIds } },
        select: { source: true },
        take: 1,
      },
    },
  });
  if (!customer) throw { status: 404, code: "CUSTOMER_NOT_FOUND", message: "Customer history not found." };
  return customer;
}

export async function getCustomerVisits(
  customerId: string,
  actor: BillingActor,
  query: CustomerHistoryQuery,
  requireEligiblePayment = true,
) {
  query = await scopeCustomerQueryToSalon(query, actor);
  const customer = await assertCustomerHistoryAccess(customerId, actor, query);
  const scope = await baseInvoiceScope(actor);
  const where = customerInvoiceWhere(customerId, scope, query, requireEligiblePayment);
  const [total, invoices] = await Promise.all([
    prisma.billingInvoice.count({ where }),
    prisma.billingInvoice.findMany({
      where,
      orderBy: [{ invoiceDate: "desc" }, { id: "desc" }],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      include: {
        items: { where: { status: "ACTIVE" }, orderBy: { createdAt: "asc" } },
        payments: {
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            method: true,
            amount: true,
            status: true,
            completedAt: true,
            createdAt: true,
            refunds: {
              where: { status: "PROCESSED" },
              select: { amount: true, processedAt: true },
            },
          },
        },
        booking: {
          select: {
            id: true,
            bookingNumber: true,
            bookingDate: true,
            staff: { select: { user: { select: { firstName: true, lastName: true } } } },
            payments: {
              orderBy: { createdAt: "asc" },
              select: {
                id: true,
                method: true,
                amount: true,
                status: true,
                completedAt: true,
                createdAt: true,
                refunds: {
                  where: { status: "PROCESSED" },
                  select: { amount: true, processedAt: true },
                },
              },
            },
          },
        },
      },
    }),
  ]);
  return {
    customer: {
      id: customer.id,
      name: `${customer.firstName} ${customer.lastName ?? ""}`.trim(),
      mobile: `${customer.countryCode}${customer.phone}`,
      email: customer.email,
      gender: customer.gender,
      dob: customer.dob,
      age: ageFromDateOfBirth(customer.dob),
      address: customer.address,
      source: customer.salonCustomers[0]?.source ?? null,
    },
    visits: invoices.map((invoice, index) => {
      const paymentById = new Map([
        ...invoice.payments,
        ...(invoice.booking?.payments ?? []),
      ].map((payment) => [payment.id, payment]));
      const payments = [...paymentById.values()];
      const successfulPayments = payments.filter((payment) =>
        payment.status === PaymentStatus.COMPLETED || payment.status === PaymentStatus.REFUNDED);
      const grossPaidCents = successfulPayments.reduce((sum, payment) => sum + cents(payment.amount), 0);
      const refundedCents = successfulPayments.reduce((sum, payment) => sum
        + payment.refunds.reduce((refundSum, refund) => refundSum + cents(refund.amount), 0), 0);
      return {
        visitNumber: total - (query.page - 1) * query.limit - index,
        invoiceId: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        bookingId: invoice.bookingId,
        bookingNumber: invoice.booking?.bookingNumber ?? null,
        bookingDate: invoice.booking?.bookingDate ?? null,
        bookingTime: invoice.booking?.bookingDate ?? null,
        billingDate: invoice.invoiceDate,
        services: invoice.items.filter((item) => item.itemType === "SERVICE"),
        products: invoice.items.filter((item) => item.itemType === "PRODUCT"),
        combos: invoice.items.filter((item) => item.itemType === "COMBO"),
        staff: [...new Set(invoice.items
          .filter((item) => item.itemType === "SERVICE" || item.itemType === "COMBO")
          .map((item) => item.staffName)
          .filter((name): name is string => Boolean(name)))],
        staffAssignments: invoice.items
          .filter((item) => item.itemType === "SERVICE" || item.itemType === "COMBO")
          .map((item) => ({ service: item.serviceName, staffId: item.staffId, staffName: item.staffName })),
        totalAmount: invoice.subtotal,
        subtotal: invoice.subtotal,
        discount: invoice.discount,
        gst: invoice.totalGst,
        finalAmount: invoice.grandTotal,
        grandTotal: invoice.grandTotal,
        paidAmount: fromCents(grossPaidCents),
        amountPaid: invoice.amountPaid,
        refundAmount: fromCents(refundedCents),
        outstandingAmount: invoice.balanceDue,
        paymentStatus: invoice.paymentStatus,
        invoiceStatus: invoice.status,
        paymentMethods: [...new Set(successfulPayments.map((payment) => payment.method))],
        payments: payments.map((payment) => ({
          method: payment.method,
          amount: payment.amount,
          status: payment.status,
          paymentDate: payment.completedAt ?? payment.createdAt,
          refunds: payment.refunds,
        })),
      };
    }),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
      hasNextPage: query.page * query.limit < total,
      hasPreviousPage: query.page > 1,
    },
  };
}

async function getCustomerBookingContext(customerId: string, actor: BillingActor, query: CustomerHistoryQuery) {
  const bookingScope = await baseBookingScope(actor);
  const dateRange = rangeWhere(query.startDate, query.endDate);
  const where: Prisma.BookingWhereInput = {
    AND: [
      bookingScope,
      { customerId },
      ...(query.salonId ? [{ salonId: query.salonId }] : []),
      ...(query.branchId ? [{ branchId: query.branchId }] : []),
      ...(dateRange ? [{ bookingDate: dateRange }] : []),
    ],
  };
  const bookingInclude = {
    staff: { select: { user: { select: { firstName: true, lastName: true } } } },
    branch: { select: { id: true, name: true } },
    gstConfig: {
      select: {
        pricingMode: true,
        cgstRate: true,
        sgstRate: true,
        igstRate: true,
        isActive: true,
      },
    },
    billingInvoice: {
      select: { id: true, invoiceNumber: true, status: true, paymentStatus: true, grandTotal: true, balanceDue: true },
    },
    services: {
      where: { status: { not: "CANCELLED" } },
      include: {
        service: {
          select: {
            id: true,
            name: true,
            description: true,
            baseDuration: true,
            images: { take: 1, select: { url: true } },
          },
        },
        combo: { select: { id: true, name: true, description: true, price: true, duration: true } },
        staff: { select: { user: { select: { firstName: true, lastName: true } } } },
      },
    },
  } satisfies Prisma.BookingInclude;
  const [totalBookings, previousVisits, latestBooking, upcomingBookings] = await Promise.all([
    prisma.booking.count({ where }),
    prisma.booking.count({
      where: { AND: [where, { status: BookingStatus.DONE, bookingDate: { lte: new Date() } }] },
    }),
    prisma.booking.findFirst({
      where: { AND: [where, { bookingDate: { lte: new Date() }, status: { notIn: [BookingStatus.CANCELLED, BookingStatus.NO_SHOW] } }] },
      orderBy: [{ bookingDate: "desc" }, { id: "desc" }],
      include: bookingInclude,
    }),
    prisma.booking.findMany({
      where: {
        AND: [
          where,
          { bookingDate: { gt: new Date() }, status: { in: [BookingStatus.PENDING, BookingStatus.CONFIRMED, BookingStatus.CHECKED_IN, BookingStatus.IN_PROGRESS] } },
        ],
      },
      orderBy: [{ bookingDate: "asc" }, { id: "asc" }],
      take: 20,
      include: bookingInclude,
    }),
  ]);
  const serializeBooking = (booking: NonNullable<typeof latestBooking>) => ({
    bookingId: booking.id,
    bookingNumber: booking.bookingNumber,
    bookingDate: booking.bookingDate,
    bookingTime: booking.bookingDate,
    ...getBookingAppointmentTimeFields(booking),
    bookingStatus: booking.status,
    branch: booking.branch,
    totalAmount: booking.totalAmount,
    discountAmount: booking.discountAmount,
    taxAmount: booking.totalTaxAmount,
    finalAmount: booking.finalAmount,
    assignedStaff: booking.staff
      ? `${booking.staff.user.firstName} ${booking.staff.user.lastName ?? ""}`.trim()
      : null,
    gst: booking.gstConfig,
    existingInvoice: booking.billingInvoice,
    services: booking.services.map((item) => ({
      serviceId: item.serviceId,
      serviceName: item.name,
      description: item.service?.description ?? item.combo?.description ?? null,
      image: item.service?.images[0]?.url ?? null,
      price: item.price,
      quantity: item.quantity,
      amount: Number(item.price) * item.quantity,
      staffId: item.staffId ?? booking.staffId,
      assignedStaff: item.staff
        ? `${item.staff.user.firstName} ${item.staff.user.lastName ?? ""}`.trim()
        : null,
    })),
  });
  return {
    totalBookings,
    previousVisits,
    latestBooking: latestBooking ? serializeBooking(latestBooking) : null,
    upcomingBookings: upcomingBookings.map(serializeBooking),
  };
}

export async function getCustomerSummary(customerId: string, actor: BillingActor, query: CustomerHistoryQuery) {
  query = await scopeCustomerQueryToSalon(query, actor);
  const customer = await assertCustomerHistoryAccess(customerId, actor, query);
  const invoiceScope = await baseInvoiceScope(actor);
  const invoiceWhere = customerInvoiceWhere(customerId, invoiceScope, query);
  const bookingScope = await baseBookingScope(actor);
  const dateRange = rangeWhere(query.startDate, query.endDate);
  const bookingWhere: Prisma.BookingWhereInput = {
    AND: [
      bookingScope,
      { customerId, status: BookingStatus.DONE, bookingDate: { lte: new Date() } },
      ...(query.salonId ? [{ salonId: query.salonId }] : []),
      ...(query.branchId ? [{ branchId: query.branchId }] : []),
      ...(dateRange ? [{ bookingDate: dateRange }] : []),
    ],
  };
  const [totals, itemGroups, totalInvoices, completedVisits, walkInVisits, lastCompletedBooking, lastInvoice] = await Promise.all([
    prisma.billingInvoice.aggregate({
      where: invoiceWhere,
      _sum: { amountPaid: true, balanceDue: true, discount: true, couponDiscount: true },
    }),
    prisma.billingInvoiceItem.groupBy({
      by: ["itemType"],
      where: { status: "ACTIVE", invoice: { is: invoiceWhere } },
      _sum: { quantity: true },
    }),
    prisma.billingInvoice.count({ where: invoiceWhere }),
    prisma.booking.count({ where: bookingWhere }),
    prisma.billingInvoice.count({ where: { AND: [invoiceWhere, { bookingId: null }] } }),
    prisma.booking.findFirst({
      where: bookingWhere,
      orderBy: [{ bookingDate: "desc" }, { id: "desc" }],
      select: { bookingDate: true },
    }),
    prisma.billingInvoice.findFirst({
      where: invoiceWhere,
      orderBy: [{ invoiceDate: "desc" }, { id: "desc" }],
      select: {
        invoiceNumber: true,
        grandTotal: true,
        invoiceDate: true,
        staffName: true,
        items: {
          where: { status: "ACTIVE" },
          select: { serviceName: true, itemType: true, staffName: true },
          orderBy: { createdAt: "asc" },
        },
        booking: { select: { bookingDate: true } },
      },
    }),
  ]);
  const totalVisits = completedVisits + walkInVisits;
  const totalSpentCents = cents(totals._sum.amountPaid ?? 0);
  const totalDiscountCents = cents(totals._sum.discount ?? 0) + cents(totals._sum.couponDiscount ?? 0);
  const averageBillValue = calculateCustomerAverageBillValue(totalSpentCents, totalInvoices);
  const invoiceVisitDate = lastInvoice?.booking?.bookingDate ?? lastInvoice?.invoiceDate ?? null;
  const lastVisitDate = lastCompletedBooking?.bookingDate && (!invoiceVisitDate || lastCompletedBooking.bookingDate > invoiceVisitDate)
    ? lastCompletedBooking.bookingDate
    : invoiceVisitDate;
  const lastServices = lastInvoice?.items.filter(({ itemType }) => itemType === "SERVICE" || itemType === "COMBO") ?? [];
  const serviceCount = itemGroups
    .filter(({ itemType }) => itemType === "SERVICE" || itemType === "COMBO")
    .reduce((sum, group) => sum + (group._sum.quantity ?? 0), 0);
  const productCount = itemGroups
    .filter(({ itemType }) => itemType === "PRODUCT")
    .reduce((sum, group) => sum + (group._sum.quantity ?? 0), 0);
  return {
    customer: {
      id: customer.id,
      name: `${customer.firstName} ${customer.lastName ?? ""}`.trim(),
      mobile: `${customer.countryCode}${customer.phone}`,
      email: customer.email,
      gender: customer.gender,
      dob: customer.dob,
      age: ageFromDateOfBirth(customer.dob),
      address: customer.address,
      source: customer.salonCustomers[0]?.source ?? null,
    },
    totalVisits,
    totalCompletedBills: totalInvoices,
    totalInvoices,
    totalBills: totalInvoices,
    totalSpent: fromCents(totalSpentCents),
    lifetimeSpending: fromCents(totalSpentCents),
    totalDiscountReceived: fromCents(totalDiscountCents),
    totalDiscount: fromCents(totalDiscountCents),
    averageBillValue,
    totalServicesPurchased: serviceCount,
    totalProductsPurchased: productCount,
    outstandingAmount: fromCents(cents(totals._sum.balanceDue ?? 0)),
    lastInvoiceAmount: lastInvoice?.grandTotal ?? null,
    lastInvoiceNumber: lastInvoice?.invoiceNumber ?? null,
    lastVisitDate,
    lastVisit: lastVisitDate
      ? { date: lastVisitDate.toISOString().slice(0, 10), time: lastVisitDate.toISOString().slice(11, 19) }
      : null,
    lastPurchasedServices: lastServices.map(({ serviceName }) => serviceName),
    lastStaff: lastServices.find(({ staffName }) => staffName)?.staffName ?? lastInvoice?.staffName ?? null,
  };
}

export async function initializeCustomerBilling(customerId: string, actor: BillingActor, query: CustomerHistoryQuery) {
  query = await scopeCustomerQueryToSalon(query, actor);
  const bookingAccess = isAdmin(actor.roles)
    || (await getEffectivePermissions(actor.userId, query.branchId ?? query.salonId)).includes("bookings.view");
  const [summary, history, bookingData, bookingContext] = await Promise.all([
    getCustomerSummary(customerId, actor, query),
    getCustomerVisits(customerId, actor, query, false),
    bookingAccess
      ? getCustomerBookings(customerId, actor, query)
      : Promise.resolve(null),
    bookingAccess
      ? getCustomerBookingContext(customerId, actor, query)
      : Promise.resolve(null),
  ]);
  const eligibleBookings = bookingData?.bookings.filter((booking) => booking.canGenerateInvoice) ?? [];
  return {
    customer: summary.customer,
    statistics: {
      totalVisits: summary.totalVisits,
      totalBookings: bookingContext?.totalBookings ?? 0,
      previousVisits: bookingContext?.previousVisits ?? 0,
      lifetimeSpending: summary.lifetimeSpending,
      averageBillValue: summary.averageBillValue,
      lastVisitDate: summary.lastVisitDate?.toISOString().slice(0, 10) ?? null,
      totalBills: summary.totalBills,
      totalDiscount: summary.totalDiscount,
      totalServicesPurchased: summary.totalServicesPurchased,
      totalProductsPurchased: summary.totalProductsPurchased,
    },
    billingHistory: history.visits,
    historyPagination: history.pagination,
    eligibleBookings,
    defaultBookingId: eligibleBookings[0]?.bookingId ?? null,
    latestBooking: bookingContext?.latestBooking ?? null,
    upcomingBookings: bookingContext?.upcomingBookings ?? [],
    bookingPagination: bookingData?.pagination ?? null,
    bookingAccess,
    billingReady: true,
  };
}

function filteredWhere(actorScope: Prisma.BillingInvoiceWhereInput, query: BillingReportQuery): Prisma.BillingInvoiceWhereInput {
  const dateRange = rangeWhere(query.startDate, query.endDate);
  return {
    AND: [
      actorScope,
      ...(query.salonId ? [{ salonId: query.salonId }] : []),
      ...(query.branchId ? [{ branchId: query.branchId }] : []),
      ...(query.customerId ? [{ customerId: query.customerId }] : []),
      ...(query.staffId ? [{ items: { some: { staffId: query.staffId, status: "ACTIVE" } } }] : []),
      ...(query.invoiceNumber ? [{ invoiceNumber: { contains: query.invoiceNumber, mode: "insensitive" as const } }] : []),
      ...(query.search ? [{
        OR: [
          { invoiceNumber: { contains: query.search, mode: "insensitive" as const } },
          { customerName: { contains: query.search, mode: "insensitive" as const } },
          { customerMobile: { contains: query.search } },
          { booking: { bookingNumber: { contains: query.search, mode: "insensitive" as const } } },
        ],
      }] : []),
      ...(query.paymentMethod ? [{ payments: { some: { method: query.paymentMethod } } }] : []),
      ...(query.paymentStatus ? [{ paymentStatus: query.paymentStatus }] : []),
      ...(dateRange ? [{ invoiceDate: dateRange }] : []),
    ],
  };
}

async function getInvoiceOrThrow(id: string, actor: BillingActor) {
  const invoice = await prisma.billingInvoice.findUnique({
    where: { id },
    include: {
      items: { where: { status: "ACTIVE" }, orderBy: { createdAt: "asc" } },
      booking: {
        select: {
          id: true,
          bookingNumber: true,
          bookingDate: true,
          status: true,
          branchId: true,
          branch: { select: { id: true, name: true } },
        },
      },
      payments: {
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        include: { confirmedBy: { select: { id: true, firstName: true, lastName: true } } },
      },
    },
  });
  if (!invoice) throw { status: 404, code: "INVOICE_NOT_FOUND", message: "Invoice not found." };
  if (!isAdmin(actor.roles)) {
    const scope = await baseInvoiceScope(actor);
    const accessible = await prisma.billingInvoice.findFirst({
      where: { AND: [{ id }, scope] },
      select: { id: true },
    });
    if (!accessible) throw { status: 404, code: "INVOICE_NOT_FOUND", message: "Invoice not found." };
    if (invoice.branchId && !actor.roles.includes("VENDOR")
      && !await hasSalonPermission(invoice.branchId, actor.userId, actor.roles)) {
      throw { status: 403, code: "BRANCH_ACCESS_DENIED", message: "You do not have access to this branch." };
    }
  }
  return invoice;
}

async function completedPayments(tx: Prisma.TransactionClient, invoiceId: string, bookingId: string | null) {
  return tx.payment.findMany({
    where: {
      OR: [{ invoiceId }, ...(bookingId ? [{ bookingId }] : [])],
      status: { in: [PaymentStatus.COMPLETED, PaymentStatus.REFUNDED] },
    },
    include: { refunds: { where: { status: "PROCESSED" }, select: { amount: true } } },
  });
}

async function refreshInvoicePaymentState(tx: Prisma.TransactionClient, invoiceId: string) {
  const invoice = await tx.billingInvoice.findUnique({ where: { id: invoiceId } });
  if (!invoice) throw { status: 404, code: "INVOICE_NOT_FOUND", message: "Invoice not found." };
  const payments = await completedPayments(tx, invoiceId, invoice.bookingId);
  let paidCents = 0;
  let hasProcessedRefund = false;
  for (const payment of payments) {
    paidCents += cents(payment.amount);
    for (const refund of payment.refunds) {
      paidCents -= cents(refund.amount);
      hasProcessedRefund = true;
    }
  }
  paidCents = Math.max(0, paidCents);
  const grandTotalCents = cents(invoice.grandTotal);
  const amountPaid = fromCents(paidCents);
  const balanceDue = fromCents(Math.max(0, grandTotalCents - paidCents));
  const paymentStatus = resolveBillingPaymentStatus(
    paidCents / 100,
    grandTotalCents / 100,
    hasProcessedRefund,
    invoice.status === BillingInvoiceStatus.CANCELLED,
  );
  return tx.billingInvoice.update({
    where: { id: invoiceId },
    data: { amountPaid, balanceDue, paymentStatus },
  });
}

export async function getCompletedBookingForBilling(bookingId: string, actor: BillingActor) {
  await assertBillingBookingAccess(bookingId, actor, "view billing for");
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    include: {
      customer: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          phone: true,
          countryCode: true,
          gender: true,
          dob: true,
          address: true,
        },
      },
      staff: { include: { user: { select: { firstName: true, lastName: true } } } },
      services: {
        include: {
          service: { include: { category: true, images: { take: 1 } } },
          combo: true,
          staff: { include: { user: { select: { firstName: true, lastName: true } } } },
        },
      },
      inventoryConsumption: { select: { consumedAt: true } },
      bookingInventoryConsumptionItems: {
        include: {
          service: { select: { id: true, name: true } },
          bookingService: { select: { id: true, name: true } },
          stock: {
            include: {
              variant: {
                include: {
                  product: { include: { images: { take: 1, select: { url: true } } } },
                },
              },
            },
          },
        },
      },
      extraInventoryConsumptions: {
        include: {
          service: { select: { id: true, name: true } },
          bookingService: { select: { id: true, name: true } },
          stock: {
            include: {
              variant: {
                include: {
                  product: { include: { images: { take: 1, select: { url: true } } } },
                },
              },
            },
          },
        },
      },
      salon: { include: { address: true, contacts: { orderBy: { isPrimary: "desc" }, take: 1 }, images: { take: 1 } } },
      branch: { select: { id: true, name: true } },
      gstConfig: {
        select: {
          salonId: true,
          gstin: true,
          placeOfSupplyStateCode: true,
          pricingMode: true,
          gstName: true,
          gstPercentage: true,
          applyToServices: true,
          applyToProducts: true,
          cgstRate: true,
          sgstRate: true,
          igstRate: true,
          isActive: true,
          isEnabled: true,
        },
      },
      payments: {
        where: { status: { in: [PaymentStatus.COMPLETED, PaymentStatus.REFUNDED] } },
        select: {
          amount: true,
          method: true,
          status: true,
          transactionId: true,
          referenceNumber: true,
          completedAt: true,
          refunds: { where: { status: "PROCESSED" }, select: { amount: true } },
        },
      },
      billingInvoice: {
        include: {
          items: { where: { status: "ACTIVE" }, orderBy: { createdAt: "asc" } },
          payments: {
            orderBy: [{ createdAt: "asc" }, { id: "asc" }],
            include: { refunds: { where: { status: "PROCESSED" } } },
          },
        },
      },
    },
  });
  if (!booking) throw { status: 404, code: "BOOKING_NOT_FOUND", message: "Booking not found." };
  const canGenerateInvoice = booking.status === BookingStatus.DONE
    && !booking.billingInvoice;
  const customerBillingStatistics = booking.status === BookingStatus.DONE || booking.billingInvoice
    ? await getCustomerSummary(booking.customer.id, actor, {
      salonId: booking.salonId,
      ...(booking.branchId ? { branchId: booking.branchId } : {}),
      page: 1,
      limit: 1,
    })
    : null;
  const professionalName = booking.staff
    ? `${booking.staff.user.firstName} ${booking.staff.user.lastName ?? ""}`.trim()
    : null;
  const inventoryUsage = {
    finalized: Boolean(booking.inventoryConsumption?.consumedAt),
    items: booking.bookingInventoryConsumptionItems.map((item) => ({
      id: item.id,
      productId: item.stock.variant.product.id,
      productName: item.stock.variant.product.name,
      imageUrl: item.stock.variant.product.images[0]?.url ?? null,
      variantId: item.stock.variant.id,
      variantName: item.stock.variant.name,
      sku: item.stock.variant.sku,
      stockId: item.stockId,
      serviceId: item.serviceId,
      serviceName: item.service.name,
      bookingServiceId: item.bookingServiceId,
      bookingServiceName: item.bookingService.name,
      quantity: Number(item.quantity),
      unit: item.unit,
      stockQuantity: Number(item.stockQuantity),
      stockUnit: item.stock.variant.stockUnit,
      staffId: item.staffId,
    })),
    extraItems: booking.extraInventoryConsumptions.map((item) => ({
      id: item.id,
      productId: item.stock.variant.product.id,
      productName: item.stock.variant.product.name,
      imageUrl: item.stock.variant.product.images[0]?.url ?? null,
      variantId: item.stock.variant.id,
      variantName: item.stock.variant.name,
      sku: item.stock.variant.sku,
      stockId: item.stockId,
      serviceId: item.serviceId,
      serviceName: item.service?.name ?? null,
      bookingServiceId: item.bookingServiceId,
      bookingServiceName: item.bookingService?.name ?? null,
      quantity: Number(item.quantity),
      unit: item.unit,
      stockQuantity: Number(item.stockQuantity),
      stockUnit: item.stock.variant.stockUnit,
      staffId: item.staffId,
      reason: item.reason,
    })),
  };
  return {
    bookingId: booking.id,
    bookingNumber: booking.bookingNumber,
    bookingDate: booking.bookingDate,
    bookingTime: booking.bookingDate,
    ...getBookingAppointmentTimeFields(booking),
    bookingStatus: booking.status,
    createdAt: booking.createdAt,
    bookingSource: booking.bookingSource,
    customer: {
      id: booking.customer.id,
      name: bookingCustomerView(booking.customer, booking.guestBooking)?.name ?? null,
      firstName: booking.customer.firstName,
      lastName: booking.customer.lastName,
      mobile: `${booking.customer.countryCode}${booking.customer.phone}`,
      email: booking.customer.email,
      gender: booking.customer.gender,
      dob: booking.customer.dob,
      age: ageFromDateOfBirth(booking.customer.dob),
      address: booking.customer.address,
    },
    services: booking.services.filter((item) => item.status !== "CANCELLED").map((item) => ({
      bookingServiceId: item.id,
      serviceId: item.serviceId,
      serviceName: item.name,
      category: item.service?.category?.name ?? null,
      description: item.service?.description ?? item.combo?.description ?? null,
      image: item.service?.images[0]?.url ?? null,
      staffId: item.staffId ?? booking.staffId,
      professionalName: item.staff
        ? `${item.staff.user.firstName} ${item.staff.user.lastName ?? ""}`.trim()
        : professionalName,
      duration: item.service?.baseDuration ?? item.combo?.duration ?? null,
      price: item.price,
      quantity: item.quantity,
      amount: Number(item.price) * item.quantity,
    })),
    inventoryUsage,
    bookingNotes: booking.notes,
    totalAmount: booking.totalAmount,
    discount: booking.discount,
    discountAmount: booking.discountAmount,
    totalTaxAmount: booking.totalTaxAmount,
    finalAmount: booking.finalAmount,
    ...bookingPaymentSummary(booking),
    paymentDetails: booking.payments.map((payment) => ({
      amount: payment.amount,
      method: payment.method,
      status: payment.status,
      transactionId: payment.transactionId,
      referenceNumber: payment.referenceNumber,
      completedAt: payment.completedAt,
      refundedAmount: payment.refunds.reduce((sum, refund) => sum + Number(refund.amount), 0),
    })),
    billingStatus: booking.billingInvoice
      ? "ALREADY_BILLED"
      : canGenerateInvoice ? "READY_FOR_BILLING" : "NOT_READY_FOR_BILLING",
    canGenerateInvoice,
    invoiceGenerationReason: booking.billingInvoice
      ? "INVOICE_ALREADY_EXISTS"
      : booking.status === BookingStatus.CANCELLED || booking.status === BookingStatus.NO_SHOW
        ? "BOOKING_NOT_BILLABLE"
        : canGenerateInvoice ? null : "BOOKING_NOT_COMPLETED",
    existingInvoice: booking.billingInvoice,
    invoice: booking.billingInvoice,
    customerBillingStatistics: customerBillingStatistics ? {
      totalCompletedVisits: customerBillingStatistics.totalVisits,
      lifetimeSpending: customerBillingStatistics.lifetimeSpending,
      averageInvoiceValue: customerBillingStatistics.averageBillValue,
      pendingBalance: customerBillingStatistics.outstandingAmount,
      lastCompletedVisit: customerBillingStatistics.lastVisitDate,
      lastInvoiceNumber: customerBillingStatistics.lastInvoiceNumber,
    } : null,
    salon: {
      id: booking.salonId,
      name: booking.salon.name,
      address: booking.salon.address,
      contacts: booking.salon.contacts,
      gstin: booking.gstConfig?.gstin ?? null,
      logo: booking.salon.images[0]?.url ?? null,
    },
    branch: booking.branch,
  };
}

export async function generateInvoice(input: InvoiceCreateInput, actor: BillingActor, rawIdempotencyKey?: string) {
  const key = rawIdempotencyKey?.trim();
  if (key && (key.length < 8 || key.length > 120)) {
    throw { status: 400, code: "INVALID_IDEMPOTENCY_KEY", message: "Idempotency-Key must be between 8 and 120 characters." };
  }
  const idempotencyKey = key
    ? createHash("sha256").update(`${actor.userId}:${key}`).digest("hex")
    : undefined;
  const idempotencyRequestHash = idempotencyKey
    ? createHash("sha256").update(JSON.stringify(input)).digest("hex")
    : undefined;
  if (idempotencyKey) {
    const previous = await prisma.billingInvoice.findUnique({
      where: { idempotencyKey },
      select: { id: true, idempotencyRequestHash: true },
    });
    if (previous) {
      if (previous.idempotencyRequestHash !== idempotencyRequestHash) {
        throw { status: 409, code: "IDEMPOTENCY_KEY_REUSED", message: "This idempotency key was already used to create a different invoice." };
      }
      return getInvoiceOrThrow(previous.id, actor);
    }
  }
  try {
    return input.source === "INDEPENDENT"
      ? await generateIndependentInvoice(input, actor, idempotencyKey, idempotencyRequestHash)
      : await generateBookingInvoice(input, actor, idempotencyKey, idempotencyRequestHash);
  } catch (error) {
    if (!idempotencyKey) throw error;
    const existing = await prisma.billingInvoice.findUnique({
      where: { idempotencyKey },
      select: { id: true, idempotencyRequestHash: true },
    });
    if (!existing) throw error;
    if (existing.idempotencyRequestHash !== idempotencyRequestHash) {
      throw { status: 409, code: "IDEMPOTENCY_KEY_REUSED", message: "This idempotency key was already used to create a different invoice." };
    }
    return getInvoiceOrThrow(existing.id, actor);
  }
}

async function resolveInvoiceLocation(actor: BillingActor) {
  if (isAdmin(actor.roles)) {
    if (!actor.salonId) {
      throw { status: 400, code: "SALON_CONTEXT_REQUIRED", message: "An authenticated salon context is required to create an invoice." };
    }
    const salon = await prisma.salon.findFirst({
      where: { id: actor.salonId, isActive: true },
      select: { id: true, parentId: true },
    });
    if (!salon) throw { status: 404, code: "SALON_NOT_FOUND", message: "Salon not found." };
    return { salonId: salon.parentId ?? salon.id, branchId: salon.parentId ? salon.id : null };
  }

  if (actor.roles.includes("VENDOR")) {
    const salon = await prisma.salon.findFirst({
      where: actor.salonId
        ? { id: actor.salonId, OR: [{ ownerId: actor.userId }, { parent: { ownerId: actor.userId } }] }
        : { ownerId: actor.userId, parentId: null, isActive: true },
      select: { id: true, parentId: true, isActive: true },
    });
    if (!salon || !salon.isActive) {
      throw { status: 404, code: "SALON_NOT_FOUND", message: "No active salon is available in the authenticated context." };
    }
    return { salonId: salon.parentId ?? salon.id, branchId: salon.parentId ? salon.id : null };
  }

  const memberships = await prisma.salonStaff.findMany({
    where: { userId: actor.userId, isActive: true, ...(actor.salonId ? { salonId: actor.salonId } : {}) },
    take: 2,
    select: { salonId: true, salon: { select: { parentId: true, isActive: true } } },
  });
  if (memberships.length > 1) {
    throw { status: 400, code: "SALON_CONTEXT_REQUIRED", message: "Select an authenticated salon context before creating an invoice." };
  }
  const membership = memberships[0];
  if (!membership || !membership.salon.isActive) {
    throw { status: 403, code: "SALON_ACCESS_DENIED", message: "No active salon is available in the authenticated context." };
  }
  return {
    salonId: membership.salon.parentId ?? membership.salonId,
    branchId: membership.salon.parentId ? membership.salonId : null,
  };
}

async function validateInvoiceCoupon(
  tx: Prisma.TransactionClient,
  input: {
    code: string;
    customerId?: string;
    salonId: string;
    branchId: string | null;
    vendorId: string;
    excludeInvoiceId?: string;
    excludeBookingId?: string;
    items: Array<{
      serviceId: string | null;
      productId: string | null;
      amount: number | string | Prisma.Decimal;
      discountAmount: number | string | Prisma.Decimal;
    }>;
  },
) {
  const coupon = await findApplicableCouponByCode(
    input.code,
    { salonId: input.salonId, branchId: input.branchId ?? undefined },
    true,
    tx,
  );
  if (!coupon) {
    throw { status: 400, code: "COUPON_NOT_APPLICABLE", message: "Coupon is not applicable." };
  }
  await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "Coupon" WHERE "id" = ${coupon.id} FOR UPDATE`);
  const restrictedServiceIds = new Set([
    ...(coupon.serviceId ? [coupon.serviceId] : []),
    ...coupon.serviceAssignments.map(({ serviceId }) => serviceId),
  ]);
  const restrictedProductIds = new Set(coupon.productAssignments.map(({ productId }) => productId));
  const variants = await tx.productVariant.findMany({
    where: { id: { in: input.items.map(({ productId }) => productId).filter((id): id is string => Boolean(id)) } },
    select: { id: true, productId: true, product: { select: { categoryId: true } } },
  });
  const productByVariantId = new Map(variants.map(({ id, productId }) => [id, productId]));
  const serviceRows = await tx.service.findMany({
    where: { id: { in: input.items.map(({ serviceId }) => serviceId).filter((id): id is string => Boolean(id)) } },
    select: { id: true, categoryId: true },
  });
  const serviceCategoryById = new Map(serviceRows.map(({ id, categoryId }) => [id, categoryId]));
  const productCategoryById = new Map(variants.map(({ id, product }) => [id, product.categoryId]));
  const restrictedServiceCategories = new Set(coupon.serviceCategoryAssignments.map(({ categoryId }) => categoryId));
  const restrictedProductCategories = new Set(coupon.productCategoryAssignments.map(({ categoryId }) => categoryId));
  const hasItemRestrictions = restrictedServiceIds.size > 0 || restrictedProductIds.size > 0
    || restrictedServiceCategories.size > 0 || restrictedProductCategories.size > 0;
  const eligibleItems = input.items
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => !hasItemRestrictions
      || Boolean(item.serviceId && (
        restrictedServiceIds.has(item.serviceId)
        || restrictedServiceCategories.has(serviceCategoryById.get(item.serviceId) ?? "")
      ))
      || Boolean(item.productId && (
        restrictedProductIds.has(productByVariantId.get(item.productId) ?? "")
        || restrictedProductCategories.has(productCategoryById.get(item.productId) ?? "")
      )));
  const eligibleSubtotalCents = eligibleItems.reduce(
    (sum, { item }) => sum + cents(item.amount) - cents(item.discountAmount),
    0,
  );
  if (!eligibleItems.length || !Number.isSafeInteger(eligibleSubtotalCents) || eligibleSubtotalCents < 0) {
    throw { status: 400, code: "COUPON_NOT_APPLICABLE", message: "Coupon is not applicable to the selected invoice items." };
  }
  const salonId = input.branchId ?? input.salonId;
  if (!input.customerId) {
    throw { status: 409, code: "INVOICE_CUSTOMER_REQUIRED", message: "A customer is required to apply a coupon." };
  }
  const validated = await validateCustomerCoupon(input.customerId, {
    code: input.code,
    salonId,
    branchId: input.branchId ?? undefined,
    serviceIds: [...new Set(input.items.map(({ serviceId }) => serviceId).filter((id): id is string => Boolean(id)))],
    productIds: [...new Set(variants.map(({ productId }) => productId))],
    amount: eligibleSubtotalCents / 100,
    vendorId: input.vendorId,
    excludeInvoiceId: input.excludeInvoiceId,
    excludeBookingId: input.excludeBookingId,
    allowInactiveServices: true,
    allowBillingOnly: true,
  });
  const [redemptions, customerRedemptions, priorInvoices, customerInvoices] = await Promise.all([
    tx.couponRedemption.count({
      where: {
        couponId: coupon.id,
        ...(input.excludeBookingId ? { bookingId: { not: input.excludeBookingId } } : {}),
        OR: [
          { bookingId: null },
          { booking: { is: { status: { notIn: [BookingStatus.CANCELLED, BookingStatus.NO_SHOW] } } } },
        ],
      },
    }),
    tx.couponRedemption.count({
      where: {
        couponId: coupon.id,
        customerId: input.customerId,
        ...(input.excludeBookingId ? { bookingId: { not: input.excludeBookingId } } : {}),
        OR: [
          { bookingId: null },
          { booking: { is: { status: { notIn: [BookingStatus.CANCELLED, BookingStatus.NO_SHOW] } } } },
        ],
      },
    }),
    tx.billingInvoice.count({
      where: {
        couponId: coupon.id,
        source: "INDEPENDENT",
        status: BillingInvoiceStatus.ISSUED,
        ...(input.excludeInvoiceId ? { id: { not: input.excludeInvoiceId } } : {}),
      },
    }),
    tx.billingInvoice.count({
      where: {
        couponId: coupon.id,
        customerId: input.customerId,
        source: "INDEPENDENT",
        status: BillingInvoiceStatus.ISSUED,
        ...(input.excludeInvoiceId ? { id: { not: input.excludeInvoiceId } } : {}),
      },
    }),
  ]);
  if (coupon.usageLimit !== null && redemptions + priorInvoices >= coupon.usageLimit) {
    throw { status: 400, code: "COUPON_USAGE_LIMIT", message: "Coupon usage limit reached." };
  }
  if (coupon.usagePerCustomer !== null && customerRedemptions + customerInvoices >= coupon.usagePerCustomer) {
    throw { status: 400, code: "COUPON_CUSTOMER_LIMIT", message: "Coupon usage limit reached for this customer." };
  }
  const discountCents = cents(validated.discount);
  const eligibleWeights = eligibleItems.map(({ item }) => Math.max(0, cents(item.amount) - cents(item.discountAmount)));
  const eligibleWeight = eligibleWeights.reduce((sum, amount) => sum + amount, 0);
  let allocated = 0;
  let lastEligible = -1;
  for (let index = eligibleWeights.length - 1; index >= 0; index -= 1) {
    if (eligibleWeights[index] > 0) {
      lastEligible = index;
      break;
    }
  }
  const eligibleAllocations = eligibleWeights.map((weight, index) => {
    const amount = index === lastEligible
      ? discountCents - allocated
      : eligibleWeight > 0 ? Math.floor(discountCents * weight / eligibleWeight) : 0;
    allocated += amount;
    return amount;
  });
  const discountByItemCents = input.items.map(() => 0);
  const eligibleByItem = input.items.map(() => false);
  eligibleItems.forEach(({ index }, allocationIndex) => {
    discountByItemCents[index] = eligibleAllocations[allocationIndex];
    eligibleByItem[index] = true;
  });
  return {
    id: coupon.id,
    code: coupon.code,
    discountType: coupon.discountType,
    discountValue: coupon.discountValue,
    discountCents,
    eligibleSubtotalCents,
    discountByItemCents,
    eligibleByItem,
  };
}

async function assertInvoiceCouponUsageAvailable(
  tx: Prisma.TransactionClient,
  invoiceId: string,
  couponId: string | null,
  customerId: string | null,
) {
  if (!couponId) return;
  await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "Coupon" WHERE "id" = ${couponId} FOR UPDATE`);
  const coupon = await tx.coupon.findUnique({
    where: { id: couponId },
    select: { isActive: true, startAt: true, endAt: true, usageLimit: true, usagePerCustomer: true },
  });
  const now = new Date();
  if (!coupon || !coupon.isActive || coupon.startAt > now || coupon.endAt < now) {
    throw { status: 409, code: "COUPON_NOT_APPLICABLE", message: "The applied coupon is no longer active or valid." };
  }
  const [redemptions, customerRedemptions, issuedInvoices, customerInvoices] = await Promise.all([
    tx.couponRedemption.count({
      where: {
        couponId,
        OR: [
          { bookingId: null },
          { booking: { is: { status: { notIn: [BookingStatus.CANCELLED, BookingStatus.NO_SHOW] } } } },
        ],
      },
    }),
    customerId ? tx.couponRedemption.count({
      where: {
        couponId,
        customerId,
        OR: [
          { bookingId: null },
          { booking: { is: { status: { notIn: [BookingStatus.CANCELLED, BookingStatus.NO_SHOW] } } } },
        ],
      },
    }) : Promise.resolve(0),
    tx.billingInvoice.count({
      where: {
        couponId,
        source: "INDEPENDENT",
        status: BillingInvoiceStatus.ISSUED,
        id: { not: invoiceId },
      },
    }),
    customerId ? tx.billingInvoice.count({
      where: {
        couponId,
        customerId,
        source: "INDEPENDENT",
        status: BillingInvoiceStatus.ISSUED,
        id: { not: invoiceId },
      },
    }) : Promise.resolve(0),
  ]);
  if (coupon.usageLimit !== null && redemptions + issuedInvoices >= coupon.usageLimit) {
    throw { status: 409, code: "COUPON_USAGE_LIMIT", message: "Coupon usage limit reached." };
  }
  if (coupon.usagePerCustomer !== null
    && customerId
    && customerRedemptions + customerInvoices >= coupon.usagePerCustomer) {
    throw { status: 409, code: "COUPON_CUSTOMER_LIMIT", message: "Coupon usage limit reached for this customer." };
  }
}

async function generateIndependentInvoice(
  input: IndependentInvoiceInput,
  actor: BillingActor,
  idempotencyKey?: string,
  idempotencyRequestHash?: string,
) {
  const location = await resolveInvoiceLocation(actor);
  const salonCustomerSalonIds = [location.salonId, location.branchId].filter((id): id is string => Boolean(id));
  const selectedCustomerLink = input.customer.customerId
    ? await prisma.salonCustomer.findFirst({
      where: {
        salonId: { in: salonCustomerSalonIds },
        userId: input.customer.customerId,
      },
      select: {
        user: { select: { id: true, firstName: true, lastName: true, phone: true, countryCode: true, email: true, address: true } },
      },
    })
    : null;
  if (input.customer.customerId && !selectedCustomerLink) {
    throw { status: 404, code: "CUSTOMER_NOT_FOUND", message: "The selected customer is outside this salon." };
  }
  const selectedCustomer = selectedCustomerLink?.user;
  const requestedMobile = input.customer.mobile
    ?? (selectedCustomer ? `${selectedCustomer.countryCode}${selectedCustomer.phone}` : undefined);
  if (input.customer.mobile && selectedCustomer) {
    const requested = normalizeMobile(input.customer.mobile);
    const saved = normalizeMobile(`${selectedCustomer.countryCode}${selectedCustomer.phone}`);
    if (requested !== saved && !saved.endsWith(requested)) {
      throw { status: 409, code: "CUSTOMER_MOBILE_MISMATCH", message: "The supplied mobile number does not match the selected customer." };
    }
  }
  const possibleCustomerLinks = requestedMobile ? await prisma.salonCustomer.findMany({
    where: {
      salonId: { in: salonCustomerSalonIds },
      user: { phone: { contains: normalizeMobile(requestedMobile).slice(-10) } },
    },
    select: { user: { select: { id: true, phone: true, countryCode: true } } },
  }) : [];
  const matchedCustomers = possibleCustomerLinks.filter(({ user }) => {
    const expected = normalizeMobile(requestedMobile!);
    const local = normalizeMobile(user.phone);
    const full = normalizeMobile(`${user.countryCode}${user.phone}`);
    return expected === local || expected === full || full.endsWith(expected);
  });
  const distinctMatchedCustomers = [...new Map(matchedCustomers.map(({ user }) => [user.id, user])).values()];
  if (!input.customer.customerId && distinctMatchedCustomers.length > 1) {
    throw { status: 409, code: "CUSTOMER_MOBILE_AMBIGUOUS", message: "More than one salon customer matches this mobile number. Select the customer by ID." };
  }
  const existingCustomerId = input.customer.customerId ?? distinctMatchedCustomers[0]?.id;
  const customerNameInput = input.customer.name
    ?? (selectedCustomer ? `${selectedCustomer.firstName} ${selectedCustomer.lastName ?? ""}`.trim() : undefined);
  const customerMobileInput = requestedMobile;
  if (!customerNameInput || !customerMobileInput) {
    throw { status: 400, code: "CUSTOMER_DETAILS_REQUIRED", message: "Customer details are required to create this invoice." };
  }
  const [salon, branch, gstConfig] = await Promise.all([
    prisma.salon.findUnique({
      where: { id: location.salonId },
      include: {
        address: true,
        contacts: { orderBy: { isPrimary: "desc" }, take: 1 },
        images: { take: 1 },
      },
    }),
    location.branchId
      ? prisma.salon.findUnique({ where: { id: location.branchId }, select: { name: true } })
      : Promise.resolve(null),
    prisma.gSTConfiguration.findFirst({
      where: { salonId: location.branchId ?? location.salonId },
      select: {
        salonId: true,
        gstin: true,
        placeOfSupplyStateCode: true,
        pricingMode: true,
        gstName: true,
        gstPercentage: true,
        applyToServices: true,
        applyToProducts: true,
        cgstRate: true,
        sgstRate: true,
        igstRate: true,
        isActive: true,
        isEnabled: true,
      },
    }),
  ]);
  if (!salon) throw { status: 404, code: "SALON_NOT_FOUND", message: "Salon not found." };
  const configWithoutRates = gstConfig ?? (location.branchId
    ? await prisma.gSTConfiguration.findUnique({
      where: { salonId: location.salonId },
      select: {
        salonId: true,
        gstin: true,
        placeOfSupplyStateCode: true,
        pricingMode: true,
        cgstRate: true,
        sgstRate: true,
        igstRate: true,
        isActive: true,
        isEnabled: true,
      },
    })
    : null);
  const effectiveGstConfig = configWithoutRates
    ? {
      ...configWithoutRates,
      rates: await prisma.salonGSTRate.findMany({
        where: { salonId: configWithoutRates.salonId },
        select: { category: true, gstRate: true, isActive: true },
      }),
    }
    : null;

  const requestedStaffIds = [...new Set(input.items.map((item) => item.staffId).filter((id): id is string => Boolean(id)))];
  const assignedStaff = requestedStaffIds.length
    ? await prisma.salonStaff.findMany({
      where: {
        id: { in: requestedStaffIds },
        salonId: location.branchId ?? location.salonId,
        isActive: true,
      },
      include: { user: { select: { firstName: true, lastName: true } } },
    })
    : [];
  if (assignedStaff.length !== requestedStaffIds.length) {
    throw { status: 400, code: "INVALID_INVOICE_STAFF", message: "One or more assigned staff members are inactive or outside the selected branch." };
  }
  const staffById = new Map(assignedStaff.map((staff) => [staff.id, staff]));
  const permissions = isAdmin(actor.roles)
    ? []
    : await getEffectivePermissions(actor.userId, location.branchId ?? location.salonId);
  let hasPriceOrDiscountChange = false;
  const invoiceItems = await Promise.all(input.items.map(async (item) => {
    let name = item.name ?? "";
    let category = item.category ?? null;
    let productId = item.variantId ?? item.productId ?? null;
    let serviceId = item.serviceId ?? null;
    let sku = item.sku ?? null;
    let barcode: string | null = null;
    let imageUrl: string | null = null;
    let unit: string | null = null;
    let itemPrice: number | string = item.unitPrice ?? 0;
    if (item.serviceId) {
      if (item.itemType === "PRODUCT") {
        throw { status: 400, code: "INVALID_INVOICE_SERVICE", message: "A service reference can only be used for a service invoice line." };
      }
      const service = await prisma.service.findFirst({
        where: { id: item.serviceId, salonId: { in: salonCustomerSalonIds }, isActive: true },
        include: { category: { select: { name: true } }, images: true },
      });
      if (!service) {
        throw { status: 400, code: "INVALID_INVOICE_SERVICE", message: "The selected service is inactive or outside this salon." };
      }
      if (item.unitPrice !== undefined && cents(item.unitPrice) !== cents(service.basePrice)) {
        hasPriceOrDiscountChange = true;
      }
      name = service.name;
      category = service.category?.name ?? null;
      imageUrl = service.images[0]?.url ?? null;
      productId = null;
      itemPrice = item.unitPrice ?? service.basePrice;
    }
    if (item.variantId) {
      if (item.itemType !== "PRODUCT") {
        throw { status: 400, code: "INVALID_INVOICE_PRODUCT", message: "A product variant can only be used for a product invoice line." };
      }
      const variant = await prisma.productVariant.findUnique({
        where: { id: item.variantId },
        include: { product: { include: { category: { select: { name: true } }, images: true } }, images: true },
      });
      if (!variant || variant.status !== "ACTIVE" || variant.product.status !== "ACTIVE") {
        throw { status: 400, code: "INVALID_INVOICE_PRODUCT", message: "The selected product is inactive or unavailable." };
      }
      const stock = await prisma.inventoryStock.findFirst({
        where: { variantId: variant.id, salonId: location.salonId, branchId: location.branchId },
        include: { vendorProduct: true },
      }) ?? (location.branchId
        ? await prisma.inventoryStock.findFirst({
          where: { variantId: variant.id, salonId: location.salonId, branchId: null },
          include: { vendorProduct: true },
        })
        : null);
      if (!stock?.vendorProduct.isListed || stock.vendorProduct.listingStatus !== "ACTIVE") {
        throw { status: 400, code: "INVALID_INVOICE_PRODUCT", message: "The selected product is not listed for this salon branch." };
      }
      name = variant.product.name;
      category = variant.product.category?.name ?? null;
      productId = variant.id;
      sku = variant.sku;
      barcode = variant.barcode;
      unit = variant.stockUnit ?? variant.customUnitName ?? null;
      if (item.unitPrice !== undefined && cents(item.unitPrice) !== cents(stock.vendorProduct.sellingPrice)) {
        hasPriceOrDiscountChange = true;
      }
      itemPrice = item.unitPrice ?? stock.vendorProduct.sellingPrice;
      const image = variant.images.find(({ isPrimary }) => isPrimary)
        ?? variant.images[0]
        ?? variant.product.images.find(({ variantId, isPrimary }) => variantId === null && isPrimary)
        ?? variant.product.images[0];
      imageUrl = image?.url ?? null;
    }
    const unitPrice = money(itemPrice);
    const amount = money(Number(unitPrice) * item.quantity);
    const lineDiscountCents = discountCentsForLine(cents(amount), item.discountAmount, item.discountPercent);
    if (lineDiscountCents > 0) hasPriceOrDiscountChange = true;
    const assigned = item.staffId ? staffById.get(item.staffId) : undefined;
    return {
      itemType: item.itemType ?? "SERVICE",
      productId,
      serviceId,
      sku,
      barcode,
      unit,
      imageUrl,
      serviceName: name,
      serviceCategory: category,
      staffName: assigned
        ? `${assigned.user.firstName} ${assigned.user.lastName ?? ""}`.trim()
        : null,
      staffId: item.staffId ?? null,
      quantity: item.quantity,
      unitPrice,
      amount,
      discountAmount: fromCents(lineDiscountCents),
    };
  }));
  const subtotalCents = invoiceItems.reduce((sum, item) => sum + cents(item.amount), 0);
  if (!Number.isSafeInteger(subtotalCents)) {
    throw { status: 400, code: "INVALID_INVOICE_TOTAL", message: "The invoice total exceeds the supported amount." };
  }
  const lineDiscountCents = invoiceItems.reduce((sum, item) => sum + cents(item.discountAmount), 0);
  const globalDiscountBaseCents = subtotalCents - lineDiscountCents;
  const manualDiscountRequested = Number(input.discountAmount ?? 0) > 0 || Number(input.discountPercent ?? 0) > 0;
  if ((hasPriceOrDiscountChange || manualDiscountRequested)
    && !isAdmin(actor.roles)
    && !permissions.includes("billing.discount.apply")) {
    throw { status: 403, code: "PERMISSION_DENIED", message: "You do not have permission to change invoice prices or discounts." };
  }
  const taxEnabled = Boolean(effectiveGstConfig?.isEnabled);
  await assertGstOverridePermission(actor, location.branchId ?? location.salonId, input.applyGst, taxEnabled, "billing.invoice.create");
  const applyGst = input.applyGst ?? taxEnabled;
  const taxSettings = resolveInvoiceTaxSettings(effectiveGstConfig, applyGst, input.taxType);
  const { serviceGstRate, productGstRate } = resolveConfiguredCategoryGstRates(effectiveGstConfig, applyGst);
  const initialPayment = input.payment;
  if (initialPayment?.method === PaymentMethod.RAZORPAY) {
    throw { status: 422, code: "USE_BOOKING_GATEWAY_PAYMENT", message: "Record an independent invoice payment using an available manual payment method." };
  }
  const issueInvoice = Boolean(input.finalize || initialPayment);
  const salonAddress = salon.address
    ? [salon.address.line1, salon.address.line2, salon.address.city, salon.address.state, salon.address.pincode, salon.address.country].filter(Boolean).join(", ")
    : null;
  const salonContact = salon.contacts[0];

  return prisma.$transaction(async (tx) => {
    const nameParts = customerNameInput.trim().split(/\s+/);
    const resolved = await resolveSalonCustomer(tx, location.salonId, {
      firstName: nameParts[0],
      lastName: nameParts.slice(1).join(" "),
      mobile: customerMobileInput,
      email: input.customer.email ?? selectedCustomer?.email ?? undefined,
      address: input.customer.address ?? selectedCustomer?.address ?? undefined,
    }, existingCustomerId, {
      source: input.source === "INDEPENDENT" ? "WALK_IN" : "BOOKING",
    });
    const customer = resolved.customer;
    const customerName = `${customer.firstName} ${customer.lastName ?? ""}`.trim();
    const customerMobile = `${customer.countryCode}${customer.phone}`;
    const customerEmail: string | null = input.customer.email ?? selectedCustomer?.email
      ?? (customer.email.endsWith("@guest.zippsalon.local") ? null : customer.email)
      ?? null;
    const coupon = input.couponCode
      ? await validateInvoiceCoupon(tx, {
        code: input.couponCode,
        customerId: customer.id,
        salonId: location.salonId,
        branchId: location.branchId,
        vendorId: salon.ownerId,
        items: invoiceItems,
      })
      : null;
    const couponDiscountCents = coupon?.discountCents ?? 0;
    const manualDiscountCents = invoiceDiscountCents(
      Math.max(0, globalDiscountBaseCents - couponDiscountCents),
      input.discountAmount,
      input.discountPercent,
    );
    const totalDiscountCents = lineDiscountCents + manualDiscountCents;
    const itemizedTotals = calculateItemizedInvoiceTotals({
      items: invoiceItems.map((item) => ({
        itemType: item.itemType,
        amountCents: cents(item.amount),
        lineDiscountCents: cents(item.discountAmount),
      })),
      discountCents: totalDiscountCents,
      couponDiscountCents,
      couponDiscountByItemCents: coupon?.discountByItemCents,
      couponEligibleByItem: coupon?.eligibleByItem,
      serviceGstRate,
      productGstRate,
      taxType: taxSettings.taxType,
      pricingMode: taxSettings.pricingMode,
    });
    const totals = {
      taxableAmount: itemizedTotals.taxableAmount,
      cgstRate: itemizedTotals.cgstRate,
      sgstRate: itemizedTotals.sgstRate,
      igstRate: itemizedTotals.igstRate,
      cgst: itemizedTotals.cgst,
      sgst: itemizedTotals.sgst,
      igst: itemizedTotals.igst,
      totalGst: itemizedTotals.totalGst,
      grandTotal: itemizedTotals.grandTotal,
      serviceTaxableAmount: itemizedTotals.serviceTaxableAmount,
      productTaxableAmount: itemizedTotals.productTaxableAmount,
      serviceGstRate: itemizedTotals.serviceGstRate,
      productGstRate: itemizedTotals.productGstRate,
      serviceGst: itemizedTotals.serviceGst,
      productGst: itemizedTotals.productGst,
    };
    const calculatedInvoiceItems = invoiceItems.map((item, index) => ({
      ...item,
      couponDiscountAmount: fromCents(coupon?.discountByItemCents[index] ?? 0),
      couponEligible: Boolean(coupon?.eligibleByItem[index]),
      taxCategory: itemizedTotals.items[index].taxCategory,
      gstRate: itemizedTotals.items[index].gstRate,
      taxableAmount: itemizedTotals.items[index].taxableAmount,
      gstAmount: itemizedTotals.items[index].gstAmount,
      cgstAmount: itemizedTotals.items[index].cgstAmount,
      sgstAmount: itemizedTotals.items[index].sgstAmount,
      igstAmount: itemizedTotals.items[index].igstAmount,
      finalAmount: itemizedTotals.items[index].finalAmount,
    }));
    const paidCents = initialPayment ? cents(initialPayment.amount) : 0;
    if (initialPayment && (!Number.isSafeInteger(paidCents) || paidCents <= 0)) {
      throw { status: 400, code: "INVALID_PAYMENT_AMOUNT", message: "Initial payment must be a positive amount with at most two decimal places." };
    }
    if (paidCents > cents(totals.grandTotal)) {
      throw { status: 409, code: "PAYMENT_EXCEEDS_BALANCE", message: "Initial payment exceeds the invoice total." };
    }
    const amountPaid = fromCents(paidCents);
    const balanceDue = fromCents(cents(totals.grandTotal) - paidCents);
    const paymentStatus = resolveBillingPaymentStatus(paidCents / 100, Number(totals.grandTotal), false);
    const year = new Date().getUTCFullYear();
    const counter = await tx.$queryRaw<Array<{ nextNumber: number }>>(Prisma.sql`
      INSERT INTO "BillingInvoiceCounter" ("year", "nextNumber")
      VALUES (${year}, 1)
      ON CONFLICT ("year") DO UPDATE
      SET "nextNumber" = "BillingInvoiceCounter"."nextNumber" + 1
      RETURNING "nextNumber"
    `);
    const invoiceNumber = `ZP-INV-${year}-${String(counter[0].nextNumber).padStart(6, "0")}`;
    const invoice = await tx.billingInvoice.create({
      data: {
        source: "INDEPENDENT",
        customerId: customer.id,
        idempotencyKey,
        idempotencyRequestHash,
        salonId: location.salonId,
        branchId: location.branchId,
        invoiceNumber,
        status: issueInvoice ? BillingInvoiceStatus.ISSUED : BillingInvoiceStatus.DRAFT,
        paymentStatus,
        customerName,
        customerMobile,
        customerEmail,
        customerAddress: input.customer.address ?? customer.address,
        salonName: salon.name,
        salonAddress,
        salonPhone: salonContact ? `${salonContact.countryCode}${salonContact.phone}` : null,
        salonEmail: salonContact?.email ?? null,
        salonLogo: salon.images[0]?.url ?? null,
        salonGstin: effectiveGstConfig?.gstin ?? null,
        branchName: branch?.name ?? null,
        taxMode: applyGst ? "GST" : "NON_GST",
        taxType: applyGst ? taxSettings.taxType : null,
        taxPricingMode: taxSettings.pricingMode,
        placeOfSupplyStateCode: applyGst ? taxSettings.placeOfSupplyStateCode : null,
        taxCalculationSnapshot: createItemizedTaxCalculationSnapshot({
          applyGst,
          config: effectiveGstConfig,
          taxType: taxSettings.taxType,
          pricingMode: taxSettings.pricingMode,
          placeOfSupplyStateCode: taxSettings.placeOfSupplyStateCode,
          items: calculatedInvoiceItems,
          totals: itemizedTotals,
        }),
        couponId: coupon?.id ?? null,
        couponCode: coupon?.code ?? null,
        couponDiscountType: coupon?.discountType ?? null,
        couponDiscountValue: coupon ? money(coupon.discountValue) : null,
        couponEligibleSubtotal: fromCents(coupon?.eligibleSubtotalCents ?? 0),
        notes: input.notes,
        subtotal: fromCents(subtotalCents),
        discount: fromCents(totalDiscountCents),
        couponDiscount: fromCents(couponDiscountCents),
        ...totals,
        originalGrandTotal: totals.grandTotal,
        amountPaid,
        balanceDue,
        items: { create: calculatedInvoiceItems },
      },
      include: { items: { orderBy: { createdAt: "asc" } } },
    });
    if (issueInvoice) {
      for (const item of invoice.items) {
        if (item.itemType === "PRODUCT" && item.productId) {
          await adjustInvoiceProductStock(tx, invoice, item.id, item.productId, item.quantity, actor.userId, 0);
        }
      }
    }
    if (initialPayment) {
      await tx.payment.create({
        data: {
          bookingId: null,
          invoiceId: invoice.id,
          amount: Number(amountPaid),
          method: initialPayment.method,
          paymentMode: BillingPaymentMode.MANUAL,
          status: PaymentStatus.COMPLETED,
          completedAt: initialPayment.receivedAt ? new Date(initialPayment.receivedAt) : new Date(),
          transactionId: initialPayment.referenceNumber ?? initialPayment.transactionId,
          referenceNumber: initialPayment.referenceNumber ?? initialPayment.transactionId,
          notes: initialPayment.notes,
          confirmedById: actor.userId,
          ...(initialPayment.idempotencyKey
            ? { idempotencyKey: createHash("sha256").update(`${actor.userId}:${invoice.id}:${initialPayment.idempotencyKey}`).digest("hex") }
            : {}),
        },
      });
    }
    return invoice;
  });
}

async function generateBookingInvoice(
  input: BookingInvoiceInput,
  actor: BillingActor,
  idempotencyKey?: string,
  idempotencyRequestHash?: string,
) {
  const { bookingId } = input;
  await assertBillingBookingAccess(bookingId, actor, "generate billing for");
  try {
    return await prisma.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "Booking" WHERE "id" = ${bookingId} FOR UPDATE`);
      const booking = await tx.booking.findUnique({
        where: { id: bookingId },
        include: {
          customer: { select: { id: true, firstName: true, lastName: true, email: true, phone: true, countryCode: true, address: true } },
          staff: { include: { user: { select: { firstName: true, lastName: true } } } },
          services: {
            include: {
              service: { include: { category: true } },
              combo: true,
              staff: { include: { user: { select: { firstName: true, lastName: true } } } },
            },
          },
          salon: { include: { address: true, contacts: { orderBy: { isPrimary: "desc" }, take: 1 }, images: { take: 1 } } },
          branch: { select: { id: true, name: true } },
          gstConfig: {
            select: {
              salonId: true,
              gstin: true,
              placeOfSupplyStateCode: true,
              pricingMode: true,
              gstName: true,
              gstPercentage: true,
              applyToServices: true,
              applyToProducts: true,
              cgstRate: true,
              sgstRate: true,
              igstRate: true,
              isActive: true,
              isEnabled: true,
            },
          },
          payments: {
            where: { status: { in: [PaymentStatus.COMPLETED, PaymentStatus.REFUNDED] } },
            include: { refunds: { where: { status: "PROCESSED" }, select: { amount: true } } },
          },
          couponRedemptions: { select: { amount: true, discountType: true, discountValue: true, eligibleSubtotal: true } },
          coupon: { select: { id: true, code: true, discountType: true, discountValue: true } },
        },
      });
      if (!booking) throw { status: 404, code: "BOOKING_NOT_FOUND", message: "Booking not found." };
      const gstConfigWithoutRates = booking.gstConfig
        ?? await tx.gSTConfiguration.findUnique({
          where: { salonId: booking.branchId ?? booking.salonId },
        })
        ?? (booking.branchId
          ? await tx.gSTConfiguration.findUnique({ where: { salonId: booking.salonId } })
          : null);
      const invoiceGstConfig = gstConfigWithoutRates
        ? {
          ...gstConfigWithoutRates,
          rates: await tx.salonGSTRate.findMany({
            where: { salonId: gstConfigWithoutRates.salonId },
            select: { category: true, gstRate: true, isActive: true },
          }),
        }
        : null;
      const existingInvoice = await tx.billingInvoice.findUnique({
        where: { bookingId },
        select: { id: true },
      });
      if (existingInvoice) {
        throw {
          status: 409,
          code: "INVOICE_ALREADY_EXISTS",
          message: "An invoice already exists for this booking.",
          existingInvoiceId: existingInvoice.id,
        };
      }
      if (booking.status !== "DONE") {
        throw { status: 409, code: "BOOKING_NOT_COMPLETED", message: "An invoice can only be generated for a completed booking." };
      }
      const staffName = booking.staff
        ? `${booking.staff.user.firstName} ${booking.staff.user.lastName ?? ""}`.trim()
        : null;
      const variantIds = input.additionalProducts.map(({ variantId }) => variantId);
      if (new Set(variantIds).size !== variantIds.length) {
        throw { status: 400, code: "DUPLICATE_INVOICE_PRODUCT", message: "Each additional product can be added only once." };
      }
      const variants = variantIds.length
        ? await tx.productVariant.findMany({
          where: { id: { in: variantIds }, status: "ACTIVE", product: { status: "ACTIVE" } },
          include: { product: { include: { category: { select: { name: true } } } } },
        })
        : [];
      if (variants.length !== variantIds.length) {
        throw { status: 400, code: "INVALID_INVOICE_PRODUCT", message: "One or more additional products are inactive or unavailable." };
      }
      const productsById = new Map(variants.map((variant) => [variant.id, variant]));
      const productItems = [];
      for (const productInput of input.additionalProducts) {
        const variant = productsById.get(productInput.variantId);
        if (!variant) throw { status: 400, code: "INVALID_INVOICE_PRODUCT", message: "An additional product could not be resolved." };
        const assignedStaff = productInput.staffId
          ? await tx.salonStaff.findFirst({
            where: { id: productInput.staffId, salonId: booking.branchId ?? booking.salonId, isActive: true },
            include: { user: { select: { firstName: true, lastName: true } } },
          })
          : null;
        if (productInput.staffId && !assignedStaff) {
          throw { status: 400, code: "INVALID_INVOICE_STAFF", message: "The selected staff member is inactive or outside this branch." };
        }
        const stockCandidates = await tx.inventoryStock.findMany({
          where: {
            variantId: variant.id,
            salonId: booking.salonId,
            ...(booking.branchId
              ? { OR: [{ branchId: booking.branchId }, { branchId: null }] }
              : { branchId: null }),
            vendorProduct: { listingStatus: "ACTIVE" },
          },
          include: { vendorProduct: { select: { sellingPrice: true } } },
        });
        const stock = booking.branchId
          ? stockCandidates.find(({ branchId }) => branchId === booking.branchId)
            ?? stockCandidates.find(({ branchId }) => branchId === null)
          : stockCandidates.find(({ branchId }) => branchId === null);
        if (!stock) {
          throw { status: 400, code: "INVOICE_PRODUCT_OUT_OF_SCOPE", message: "An additional product is not listed for this salon or branch." };
        }
        const unitPrice = stock.vendorProduct.sellingPrice;
        productItems.push({
          itemType: "PRODUCT",
          serviceId: null,
          productId: variant.id,
          sku: variant.sku,
          unit: variant.stockUnit ?? variant.customUnitName ?? null,
          serviceName: variant.product.name,
          serviceCategory: variant.product.category?.name ?? null,
          staffName: assignedStaff
            ? `${assignedStaff.user.firstName} ${assignedStaff.user.lastName ?? ""}`.trim()
            : null,
          staffId: assignedStaff?.id ?? null,
          quantity: productInput.quantity,
          unitPrice: money(unitPrice),
          amount: money(Number(unitPrice) * productInput.quantity),
          discountAmount: fromCents(discountCentsForLine(
            cents(money(Number(unitPrice) * productInput.quantity)),
            productInput.discountAmount,
            productInput.discountPercent,
          )),
        });
      }

      const additionalServiceInputs = input.additionalServices ?? [];
      const additionalServiceIds = additionalServiceInputs.map(({ serviceId }) => serviceId);
      const additionalServices = additionalServiceIds.length
        ? await tx.service.findMany({
          where: {
            id: { in: additionalServiceIds },
            salonId: { in: [booking.salonId, ...(booking.branchId ? [booking.branchId] : [])] },
            isActive: true,
          },
          include: { category: { select: { name: true } } },
        })
        : [];
      if (additionalServices.length !== additionalServiceIds.length) {
        throw { status: 400, code: "INVALID_INVOICE_SERVICE", message: "One or more additional services are inactive or outside this salon or branch." };
      }
      const additionalServicesById = new Map(additionalServices.map((service) => [service.id, service]));
      const additionalServiceItems = [];
      for (const serviceInput of additionalServiceInputs) {
        const service = additionalServicesById.get(serviceInput.serviceId);
        if (!service) throw { status: 400, code: "INVALID_INVOICE_SERVICE", message: "An additional service could not be resolved." };
        const assignedStaff = serviceInput.staffId
          ? await tx.salonStaff.findFirst({
            where: { id: serviceInput.staffId, salonId: booking.branchId ?? booking.salonId, isActive: true },
            include: { user: { select: { firstName: true, lastName: true } } },
          })
          : null;
        if (serviceInput.staffId && !assignedStaff) {
          throw { status: 400, code: "INVALID_INVOICE_STAFF", message: "The selected staff member is inactive or outside this branch." };
        }
        const amount = money(Number(service.basePrice) * serviceInput.quantity);
        additionalServiceItems.push({
          itemType: "SERVICE",
          productId: null,
          sku: null,
          serviceName: service.name,
          serviceCategory: service.category?.name ?? null,
          serviceId: service.id,
          bookingServiceId: null,
          source: "UPSELL",
          staffName: assignedStaff
            ? `${assignedStaff.user.firstName} ${assignedStaff.user.lastName ?? ""}`.trim()
            : null,
          staffId: assignedStaff?.id ?? null,
          quantity: serviceInput.quantity,
          unitPrice: money(service.basePrice),
          amount,
          discountAmount: fromCents(discountCentsForLine(
            cents(amount),
            serviceInput.discountAmount,
            serviceInput.discountPercent,
          )),
        });
      }

      const serviceItems = booking.services.filter((item) => item.status !== "CANCELLED").map((item) => ({
        itemType: "SERVICE",
        productId: null,
        sku: null,
        serviceName: item.name,
        serviceCategory: item.service?.category?.name ?? null,
        serviceId: item.serviceId,
        bookingServiceId: item.id,
        source: "BASE",
        staffName: item.staff
          ? `${item.staff.user.firstName} ${item.staff.user.lastName ?? ""}`.trim()
          : staffName,
        staffId: item.staffId ?? booking.staffId,
        quantity: item.quantity,
        unitPrice: money(item.price),
        amount: money(Number(item.price) * item.quantity),
        discountAmount: fromCents(0),
      }));
      const invoiceItems = [...serviceItems, ...additionalServiceItems, ...productItems];
      const selectedCoupon = input.couponCode
        ? await validateInvoiceCoupon(tx, {
          code: input.couponCode,
          customerId: booking.customerId,
          salonId: booking.salonId,
          branchId: booking.branchId,
          vendorId: booking.salon.ownerId,
          excludeBookingId: booking.id,
          items: invoiceItems,
        })
        : null;
      const previousCouponDiscountCents = booking.couponRedemptions.reduce((sum, item) => sum + cents(item.amount), 0);
      const couponDiscountCents = selectedCoupon?.discountCents ?? previousCouponDiscountCents;
      const couponEligibleItemIndexes = invoiceItems
        .map((item, index) => ({ item, index }))
        .filter(({ item }) => item.source === "BASE" && item.itemType === "SERVICE");
      const couponEligibleWeights = couponEligibleItemIndexes.map(({ item }) =>
        Math.max(0, cents(item.amount) - cents(item.discountAmount)));
      const couponEligibleWeight = couponEligibleWeights.reduce((sum, amount) => sum + amount, 0);
      let couponAllocatedCents = 0;
      const lastCouponEligibleIndex = couponEligibleWeights.reduce(
        (last, weight, index) => weight > 0 ? index : last,
        -1,
      );
      const couponDiscountByItemCents = selectedCoupon
        ? selectedCoupon.discountByItemCents
        : invoiceItems.map(() => 0);
      const couponEligibleByItem = selectedCoupon
        ? selectedCoupon.eligibleByItem
        : invoiceItems.map(() => false);
      if (!selectedCoupon) {
        couponEligibleItemIndexes.forEach(({ index }, allocationIndex) => {
          const weight = couponEligibleWeights[allocationIndex];
          const amount = allocationIndex === lastCouponEligibleIndex
            ? couponDiscountCents - couponAllocatedCents
            : couponEligibleWeight > 0 ? Math.floor(couponDiscountCents * weight / couponEligibleWeight) : 0;
          couponAllocatedCents += amount;
          couponDiscountByItemCents[index] = amount;
          couponEligibleByItem[index] = true;
        });
      }
      const subtotalCents = invoiceItems.reduce((sum, item) => sum + cents(item.amount), 0);
      const additionalServiceDiscountCents = additionalServiceItems.reduce((sum, item) => sum + cents(item.discountAmount), 0);
      const additionalProductDiscountCents = productItems.reduce((sum, item) => sum + cents(item.discountAmount), 0);
      const bookedManualDiscountCents = Math.max(0, cents(booking.discountAmount) - previousCouponDiscountCents);
      const invoiceDiscountBaseCents = Math.max(
        0,
        subtotalCents - couponDiscountCents - bookedManualDiscountCents - additionalServiceDiscountCents - additionalProductDiscountCents,
      );
      const requestedDiscountCents = invoiceDiscountCents(
        invoiceDiscountBaseCents,
        input.discountAmount,
        input.discountPercent,
      );
      const manualDiscountCents = bookedManualDiscountCents + additionalServiceDiscountCents + additionalProductDiscountCents + requestedDiscountCents;
      if ((requestedDiscountCents > 0 || additionalServiceDiscountCents > 0 || additionalProductDiscountCents > 0) && !isAdmin(actor.roles)) {
        const permissions = await getEffectivePermissions(actor.userId, booking.salonId);
        if (!permissions.includes("billing.discount.apply")) {
          throw { status: 403, code: "PERMISSION_DENIED", message: "You do not have permission to change invoice prices or discounts." };
        }
      }
      const taxEnabled = Boolean(invoiceGstConfig?.isEnabled);
      await assertGstOverridePermission(actor, booking.branchId ?? booking.salonId, input.applyGst, taxEnabled, "billing.invoice.create");
      const applyGst = input.applyGst ?? taxEnabled;
      const taxSettings = resolveInvoiceTaxSettings(invoiceGstConfig, applyGst, input.taxType);
      const { serviceGstRate, productGstRate } = resolveConfiguredCategoryGstRates(invoiceGstConfig, applyGst);
      const itemizedTotals = calculateItemizedInvoiceTotals({
        items: invoiceItems.map((item) => ({
          itemType: item.itemType,
          amountCents: cents(item.amount),
          lineDiscountCents: cents(item.discountAmount),
        })),
        discountCents: manualDiscountCents,
        couponDiscountCents,
        couponDiscountByItemCents,
        couponEligibleByItem,
        serviceGstRate,
        productGstRate,
        taxType: taxSettings.taxType,
        pricingMode: taxSettings.pricingMode,
      });
      const totals = {
        taxableAmount: itemizedTotals.taxableAmount,
        cgstRate: itemizedTotals.cgstRate,
        sgstRate: itemizedTotals.sgstRate,
        igstRate: itemizedTotals.igstRate,
        cgst: itemizedTotals.cgst,
        sgst: itemizedTotals.sgst,
        igst: itemizedTotals.igst,
        totalGst: itemizedTotals.totalGst,
        grandTotal: itemizedTotals.grandTotal,
        serviceTaxableAmount: itemizedTotals.serviceTaxableAmount,
        productTaxableAmount: itemizedTotals.productTaxableAmount,
        serviceGstRate: itemizedTotals.serviceGstRate,
        productGstRate: itemizedTotals.productGstRate,
        serviceGst: itemizedTotals.serviceGst,
        productGst: itemizedTotals.productGst,
      };
      const calculatedInvoiceItems = invoiceItems.map((item, index) => ({
        ...item,
        couponDiscountAmount: fromCents(couponDiscountByItemCents[index]),
        couponEligible: couponEligibleByItem[index],
        taxCategory: itemizedTotals.items[index].taxCategory,
        gstRate: itemizedTotals.items[index].gstRate,
        taxableAmount: itemizedTotals.items[index].taxableAmount,
        gstAmount: itemizedTotals.items[index].gstAmount,
        cgstAmount: itemizedTotals.items[index].cgstAmount,
        sgstAmount: itemizedTotals.items[index].sgstAmount,
        igstAmount: itemizedTotals.items[index].igstAmount,
        finalAmount: itemizedTotals.items[index].finalAmount,
      }));
      const grandTotal = totals.grandTotal;
      const initialPayment = input.payment;
      if (initialPayment?.method === PaymentMethod.RAZORPAY) {
        throw { status: 422, code: "USE_BOOKING_GATEWAY_PAYMENT", message: "Record online payments through the verified booking payment flow." };
      }
      const initialPaymentCents = initialPayment ? cents(initialPayment.amount) : 0;
      if (initialPayment && (!Number.isSafeInteger(initialPaymentCents) || initialPaymentCents <= 0)) {
        throw { status: 400, code: "INVALID_PAYMENT_AMOUNT", message: "Initial payment must be positive and have at most two decimal places." };
      }
      const bookingPaidCents = cents(bookingPaymentSummary(booking).advancePayment);
      const availableBalanceCents = Math.max(0, cents(grandTotal) - bookingPaidCents);
      if (initialPaymentCents > availableBalanceCents) {
        throw { status: 409, code: "PAYMENT_EXCEEDS_BALANCE", message: "Initial payment exceeds the outstanding invoice balance after booking advances." };
      }
      const issueInvoice = Boolean(input.finalize || initialPayment);
      if (selectedCoupon) {
        await tx.couponRedemption.updateMany({
          where: { bookingId: booking.id, status: { in: ["APPLIED", "REDEEMED"] } },
          data: { status: "CANCELLED" },
        });
        await tx.couponRedemption.create({
          data: {
            couponId: selectedCoupon.id,
            customerId: booking.customerId,
            bookingId: booking.id,
            amount: selectedCoupon.discountCents / 100,
            discountType: selectedCoupon.discountType,
            discountValue: money(selectedCoupon.discountValue),
            eligibleSubtotal: fromCents(selectedCoupon.eligibleSubtotalCents),
            status: issueInvoice ? "REDEEMED" : "APPLIED",
            ...(issueInvoice ? { redeemedAt: new Date() } : { redeemedAt: null }),
          },
        });
        await tx.booking.update({
          where: { id: booking.id },
          data: {
            couponId: selectedCoupon.id,
            discountAmount: (bookedManualDiscountCents + selectedCoupon.discountCents) / 100,
          },
        });
      }
      const year = new Date().getUTCFullYear();
      const counter = await tx.$queryRaw<Array<{ nextNumber: number }>>(Prisma.sql`
        INSERT INTO "BillingInvoiceCounter" ("year", "nextNumber")
        VALUES (${year}, 1)
        ON CONFLICT ("year") DO UPDATE
        SET "nextNumber" = "BillingInvoiceCounter"."nextNumber" + 1
        RETURNING "nextNumber"
      `);
      const invoiceNumber = `ZP-INV-${year}-${String(counter[0].nextNumber).padStart(6, "0")}`;
      const salonAddress = booking.salon.address
        ? [booking.salon.address.line1, booking.salon.address.line2, booking.salon.address.city, booking.salon.address.state, booking.salon.address.pincode, booking.salon.address.country].filter(Boolean).join(", ")
        : null;
      const salonContact = booking.salon.contacts[0];
      const invoice = await tx.billingInvoice.create({
        data: {
          bookingId,
          idempotencyKey,
          idempotencyRequestHash,
          customerId: booking.customer.id,
          salonId: booking.salonId,
          branchId: booking.branchId,
          invoiceNumber,
          notes: input.notes,
          status: issueInvoice ? BillingInvoiceStatus.ISSUED : BillingInvoiceStatus.DRAFT,
          customerName: `${booking.customer.firstName} ${booking.customer.lastName ?? ""}`.trim(),
          customerMobile: `${booking.customer.countryCode}${booking.customer.phone}`,
          customerEmail: booking.customer.email,
          customerAddress: booking.customer.address,
          salonName: booking.salon.name,
          salonAddress,
          salonPhone: salonContact ? `${salonContact.countryCode}${salonContact.phone}` : null,
          salonEmail: salonContact?.email ?? null,
          salonLogo: booking.salon.images[0]?.url ?? null,
          salonGstin: invoiceGstConfig?.gstin ?? null,
          branchName: booking.branch?.name ?? null,
          staffName,
          taxMode: applyGst ? "GST" : "NON_GST",
          taxType: applyGst ? taxSettings.taxType : null,
          taxPricingMode: taxSettings.pricingMode,
          placeOfSupplyStateCode: applyGst ? taxSettings.placeOfSupplyStateCode : null,
          taxCalculationSnapshot: createItemizedTaxCalculationSnapshot({
            applyGst,
            config: invoiceGstConfig,
            taxType: taxSettings.taxType,
            pricingMode: taxSettings.pricingMode,
            placeOfSupplyStateCode: taxSettings.placeOfSupplyStateCode,
            items: calculatedInvoiceItems,
            totals: itemizedTotals,
          }),
          couponId: selectedCoupon?.id ?? booking.coupon?.id ?? null,
          couponCode: selectedCoupon?.code ?? booking.coupon?.code ?? null,
          couponDiscountType: selectedCoupon?.discountType ?? booking.coupon?.discountType ?? booking.couponRedemptions[0]?.discountType ?? null,
          couponDiscountValue: selectedCoupon
            ? money(selectedCoupon.discountValue)
            : booking.coupon?.discountValue != null
              ? money(booking.coupon.discountValue)
              : booking.couponRedemptions[0]?.discountValue ?? null,
          couponEligibleSubtotal: selectedCoupon
            ? fromCents(selectedCoupon.eligibleSubtotalCents)
            : booking.couponRedemptions[0]?.eligibleSubtotal ?? fromCents(couponEligibleWeight),
          subtotal: fromCents(subtotalCents),
          discount: fromCents(manualDiscountCents),
          couponDiscount: fromCents(couponDiscountCents),
          ...totals,
          originalGrandTotal: grandTotal,
          balanceDue: grandTotal,
          items: { create: calculatedInvoiceItems },
        },
        include: { items: true },
      });
      if (issueInvoice) {
        await tx.couponRedemption.updateMany({
          where: { bookingId: booking.id, status: "APPLIED" },
          data: { status: "REDEEMED", redeemedAt: new Date() },
        });
      }
      await tx.payment.updateMany({ where: { bookingId, invoiceId: null }, data: { invoiceId: invoice.id } });
      await tx.inventoryTransaction.updateMany({ where: { bookingId, invoiceId: null }, data: { invoiceId: invoice.id } });
      if (initialPayment) {
        const referenceNumber = initialPayment.referenceNumber ?? initialPayment.transactionId;
        if (referenceNumber) {
          const duplicateReference = await tx.payment.findFirst({
            where: {
              bookingId,
              method: initialPayment.method,
              status: PaymentStatus.COMPLETED,
              OR: [{ transactionId: referenceNumber }, { referenceNumber }],
            },
            select: { id: true },
          });
          if (duplicateReference) {
            throw { status: 409, code: "PAYMENT_REFERENCE_ALREADY_RECORDED", message: "This payment reference is already recorded against the booking." };
          }
        }
        await tx.payment.create({
          data: {
            bookingId,
            invoiceId: invoice.id,
            amount: Number(fromCents(initialPaymentCents)),
            method: initialPayment.method,
            paymentMode: BillingPaymentMode.MANUAL,
            status: PaymentStatus.COMPLETED,
            completedAt: initialPayment.receivedAt ? new Date(initialPayment.receivedAt) : new Date(),
            transactionId: referenceNumber,
            referenceNumber,
            notes: initialPayment.notes,
            confirmedById: actor.userId,
            ...(initialPayment.idempotencyKey
              ? { idempotencyKey: createHash("sha256").update(`${actor.userId}:${invoice.id}:${initialPayment.idempotencyKey}`).digest("hex") }
              : {}),
          },
        });
      }
      if (issueInvoice) {
        for (const item of invoice.items) {
          if (item.itemType === "PRODUCT" && item.productId) {
            await adjustInvoiceProductStock(tx, invoice, item.id, item.productId, item.quantity, actor.userId, 0);
          }
        }
      }
      await refreshInvoicePaymentState(tx, invoice.id);
      return tx.billingInvoice.findUniqueOrThrow({
        where: { id: invoice.id },
        include: { items: { orderBy: { createdAt: "asc" } } },
      });
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const existingInvoice = await prisma.billingInvoice.findUnique({
        where: { bookingId },
        select: { id: true },
      });
      if (existingInvoice) {
        throw {
          status: 409,
          code: "INVOICE_ALREADY_EXISTS",
          message: "An invoice already exists for this booking.",
          existingInvoiceId: existingInvoice.id,
        };
      }
    }
    throw error;
  }
}

export async function listInvoices(actor: BillingActor, query: InvoiceListQuery) {
  const scope = await baseInvoiceScope(actor);
  const dateRange = rangeWhere(query.startDate, query.endDate);
  const where: Prisma.BillingInvoiceWhereInput = {
    AND: [
      scope,
      ...(query.salonId ? [{ salonId: query.salonId }] : []),
      ...(query.branchId ? [{ branchId: query.branchId }] : []),
      ...((query.invoiceStatus ?? query.status) ? [{ status: query.invoiceStatus ?? query.status }] : []),
      ...(query.paymentStatus ? [{ paymentStatus: query.paymentStatus }] : []),
      ...(query.bookingId ? [{ bookingId: query.bookingId }] : []),
      ...(query.customerId ? [{ customerId: query.customerId }] : []),
      ...(query.customerName ? [{ customerName: { contains: query.customerName, mode: "insensitive" as const } }] : []),
      ...(query.mobile ? [{ customerMobile: { contains: normalizeMobile(query.mobile).slice(-10) } }] : []),
      ...(query.paymentMethod ? [{ payments: { some: { method: query.paymentMethod } } }] : []),
      ...(dateRange ? [{ invoiceDate: dateRange }] : []),
      ...(query.search ? [{
        OR: [
          { invoiceNumber: { contains: query.search, mode: "insensitive" as const } },
          { customerName: { contains: query.search, mode: "insensitive" as const } },
          { customerMobile: { contains: query.search } },
          { booking: { bookingNumber: { contains: query.search, mode: "insensitive" as const } } },
        ],
      }] : []),
    ],
  };
  const candidateLimit = query.page * query.limit;
  const [total, bookingInvoices, independentInvoices] = await Promise.all([
    prisma.billingInvoice.count({ where }),
    prisma.billingInvoice.findMany({
      where: { AND: [where, { source: "BOOKING" }] },
      orderBy: [
        { booking: { bookingDate: "desc" } },
        { invoiceDate: "desc" },
        { id: "desc" },
      ],
      take: candidateLimit,
      include: {
        items: true,
        booking: { select: { id: true, bookingNumber: true, bookingDate: true, status: true, branchId: true } },
      },
    }),
    prisma.billingInvoice.findMany({
      where: { AND: [where, { source: "INDEPENDENT" }] },
      orderBy: [{ invoiceDate: "desc" }, { id: "desc" }],
      take: candidateLimit,
      include: {
        items: true,
        booking: { select: { id: true, bookingNumber: true, bookingDate: true, status: true, branchId: true } },
      },
    }),
  ]);
  const invoices = [...bookingInvoices, ...independentInvoices]
    .sort((left, right) => {
      const leftDate = (left.booking?.bookingDate ?? left.invoiceDate).getTime();
      const rightDate = (right.booking?.bookingDate ?? right.invoiceDate).getTime();
      return rightDate - leftDate || right.id.localeCompare(left.id);
    })
    .slice((query.page - 1) * query.limit, query.page * query.limit);
  return {
    items: invoices,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
      hasNextPage: query.page * query.limit < total,
      hasPreviousPage: query.page > 1,
    },
  };
}

function billingDashboardRange(query: BillingDashboardQuery, now = new Date()) {
  const startOfDay = (date: Date) => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  let start: Date;
  let end: Date;
  if (query.period === "custom") {
    start = /^\d{4}-\d{2}-\d{2}$/.test(query.startDate!)
      ? new Date(`${query.startDate}T00:00:00.000Z`)
      : new Date(query.startDate!);
    end = /^\d{4}-\d{2}-\d{2}$/.test(query.endDate!)
      ? new Date(`${query.endDate}T00:00:00.000Z`)
      : new Date(query.endDate!);
    if (/^\d{4}-\d{2}-\d{2}$/.test(query.endDate!)) end.setUTCDate(end.getUTCDate() + 1);
    else end.setUTCMilliseconds(end.getUTCMilliseconds() + 1);
  } else if (query.period === "yesterday") {
    end = startOfDay(now);
    start = new Date(end);
    start.setUTCDate(start.getUTCDate() - 1);
  } else if (query.period === "week") {
    end = startOfDay(now);
    end.setUTCDate(end.getUTCDate() + 1);
    start = startOfDay(now);
    const weekday = (start.getUTCDay() + 6) % 7;
    start.setUTCDate(start.getUTCDate() - weekday);
  } else if (query.period === "month") {
    start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  } else {
    start = startOfDay(now);
    end = new Date(start);
    end.setUTCDate(end.getUTCDate() + 1);
  }
  return { start, end };
}

export async function billingDashboard(actor: BillingActor, query: BillingDashboardQuery) {
  const { start, end } = billingDashboardRange(query);
  const scope = await baseInvoiceScope(actor);
  const invoiceWhere: Prisma.BillingInvoiceWhereInput = {
    AND: [
      scope,
      ...(query.salonId ? [{ salonId: query.salonId }] : []),
      ...(query.branchId ? [{ branchId: query.branchId }] : []),
      { invoiceDate: { gte: start, lt: end } },
      { status: { not: BillingInvoiceStatus.CANCELLED } },
    ],
  };
  const [invoices, methods] = await Promise.all([
    prisma.billingInvoice.findMany({
      where: invoiceWhere,
      select: {
        invoiceDate: true,
        paymentStatus: true,
        amountPaid: true,
        balanceDue: true,
      },
      orderBy: { invoiceDate: "asc" },
    }),
    prisma.payment.groupBy({
      by: ["method"],
      where: {
        status: PaymentStatus.COMPLETED,
        invoice: { is: invoiceWhere },
      },
      _sum: { amount: true },
    }),
  ]);
  const bucketByHour = query.period === "today" || query.period === "yesterday";
  const bucketByMonth = query.period === "custom" && (end.getTime() - start.getTime()) > 62 * 86_400_000;
  const bucketStarts: Date[] = [];
  const firstBucket = bucketByHour
    ? new Date(start)
    : bucketByMonth
      ? new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1))
      : new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate()));
  if (bucketByHour) firstBucket.setUTCMinutes(0, 0, 0);
  for (let cursor = firstBucket; cursor < end; ) {
    bucketStarts.push(new Date(cursor));
    const next = new Date(cursor);
    if (bucketByHour) next.setUTCHours(next.getUTCHours() + 1);
    else if (bucketByMonth) next.setUTCMonth(next.getUTCMonth() + 1, 1);
    else next.setUTCDate(next.getUTCDate() + 1);
    cursor = next;
  }
  const bucketAmounts = new Map<number, number>();
  for (const invoice of invoices) {
    const bucket = new Date(invoice.invoiceDate);
    if (bucketByHour) bucket.setUTCMinutes(0, 0, 0);
    else if (bucketByMonth) {
      bucket.setUTCDate(1);
      bucket.setUTCHours(0, 0, 0, 0);
    } else bucket.setUTCHours(0, 0, 0, 0);
    const key = bucket.getTime();
    bucketAmounts.set(key, (bucketAmounts.get(key) ?? 0) + Number(invoice.amountPaid));
  }
  const revenueSeries = bucketStarts.map((bucket) => ({
    label: bucketByHour
      ? bucket.toLocaleTimeString("en-IN", { hour: "numeric", hour12: true, timeZone: "UTC" })
      : bucket.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }),
    revenue: Number((bucketAmounts.get(bucket.getTime()) ?? 0).toFixed(2)),
  }));
  const totalPaid = invoices.reduce((sum, invoice) => sum + Number(invoice.amountPaid), 0);
  return {
    todayRevenue: Number(totalPaid.toFixed(2)),
    totalInvoices: invoices.length,
    paidInvoices: invoices.filter(({ paymentStatus }) => paymentStatus === BillingPaymentStatus.PAID).length,
    partiallyPaidInvoices: invoices.filter(({ paymentStatus }) => paymentStatus === BillingPaymentStatus.PARTIALLY_PAID).length,
    unpaidInvoices: invoices.filter(({ paymentStatus }) => paymentStatus === BillingPaymentStatus.UNPAID).length,
    outstandingAmount: Number(invoices.reduce((sum, invoice) => sum + Number(invoice.balanceDue), 0).toFixed(2)),
    revenueSeries,
    paymentMethods: methods.map(({ method, _sum }) => ({ method, amount: Number((_sum.amount ?? 0).toFixed(2)) })),
  };
}

export async function getInvoice(id: string, actor: BillingActor) {
  const invoice = await getInvoiceOrThrow(id, actor);
  const serviceIds = [...new Set(invoice.items.map(({ serviceId }) => serviceId).filter((value): value is string => Boolean(value)))];
  const variantIds = [...new Set(invoice.items
    .filter(({ itemType }) => itemType === "PRODUCT")
    .map(({ productId }) => productId)
    .filter((value): value is string => Boolean(value)))];
  const [services, variants, revisions, creditNotes] = await Promise.all([
    serviceIds.length
      ? prisma.service.findMany({ where: { id: { in: serviceIds } }, include: { images: true }, })
      : Promise.resolve([]),
    variantIds.length
      ? prisma.productVariant.findMany({
        where: { id: { in: variantIds } },
        include: { images: true, product: { include: { images: true } } },
      })
      : Promise.resolve([]),
    prisma.billingInvoiceRevision.findMany({
      where: { invoiceId: id },
      orderBy: { revisionNumber: "desc" },
      include: { actor: { select: { id: true, firstName: true, lastName: true } } },
    }),
    prisma.billingCreditNote.findMany({ where: { invoiceId: id }, orderBy: { createdAt: "desc" } }),
  ]);
  const serviceImageById = new Map(services.map((service) => [service.id, service.images[0]?.url ?? null]));
  const variantById = new Map(variants.map((variant) => [variant.id, variant]));
  const items = invoice.items.map((item) => {
    const variant = item.productId ? variantById.get(item.productId) : undefined;
    const image = variant?.images.find(({ isPrimary }) => isPrimary)
      ?? variant?.images[0]
      ?? variant?.product.images.find(({ variantId, isPrimary }) => variantId === null && isPrimary)
      ?? variant?.product.images[0];
    return {
      ...item,
      imageUrl: item.imageUrl ?? (item.serviceId ? serviceImageById.get(item.serviceId) : null) ?? image?.url ?? null,
      barcode: item.barcode ?? variant?.barcode ?? null,
    };
  });
  return { ...invoice, gstEnabled: invoice.taxMode === "GST", items, revisions, creditNotes };
}

export async function getBillingGSTConfiguration(actor: BillingActor, branchId?: string) {
  const location = branchId
    ? await resolveCatalogLocation(actor, branchId)
    : await resolveInvoiceLocation(actor);
  const branchConfig = location.branchId
    ? await prisma.gSTConfiguration.findUnique({ where: { salonId: location.branchId } })
    : null;
  const config = branchConfig ?? await prisma.gSTConfiguration.findUnique({ where: { salonId: location.salonId } });
  const rates = config
    ? await prisma.salonGSTRate.findMany({ where: { salonId: config.salonId }, orderBy: { category: "asc" } })
    : [];
  return {
    salonId: location.salonId,
    branchId: location.branchId,
    configured: Boolean(config?.isEnabled),
    registrationType: config?.gstin ? "REGISTERED" : "UNREGISTERED",
    config: config ? {
      ...config,
      gstEnabled: config.isEnabled,
      gstName: config.gstName,
      gstNumber: config.gstin,
      gstPercentage: config.gstPercentage === null ? null : Number(config.gstPercentage),
      gstType: config.pricingMode,
      applyToServices: config.applyToServices,
      applyToProducts: config.applyToProducts,
      rates: rates.map((rate) => ({ ...rate, gstRate: Number(rate.gstRate) })),
    } : null,
  };
}

const invoiceShareTokenLifetimeMs = 24 * 60 * 60 * 1000;

function invoiceShareSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw { status: 503, code: "INVOICE_SHARING_UNAVAILABLE", message: "Secure invoice sharing is not configured." };
  return secret;
}

function invoiceShareSignature(invoiceId: string, expiresAt: number) {
  return createHmac("sha256", invoiceShareSecret()).update(`${invoiceId}.${expiresAt}`).digest("hex");
}

export async function createInvoiceShareToken(invoiceId: string, actor: BillingActor) {
  const invoice = await getInvoiceOrThrow(invoiceId, actor);
  if (invoice.status !== BillingInvoiceStatus.ISSUED) {
    throw { status: 409, code: "INVOICE_NOT_ISSUED", message: "Only finalized invoices can be shared." };
  }
  const expiresAt = Date.now() + invoiceShareTokenLifetimeMs;
  return {
    token: `${invoice.id}.${expiresAt}.${invoiceShareSignature(invoice.id, expiresAt)}`,
    expiresAt: new Date(expiresAt),
  };
}

export async function getSharedInvoice(token: string) {
  const [invoiceId, expiresText, signature] = token.split(".");
  const expiresAt = Number(expiresText);
  if (!invoiceId || !/^\d+$/.test(expiresText ?? "") || !/^[a-f0-9]{64}$/i.test(signature ?? "")
    || !/^[0-9a-f-]{36}$/i.test(invoiceId) || !Number.isSafeInteger(expiresAt) || expiresAt <= Date.now()) {
    throw { status: 404, code: "INVOICE_SHARE_NOT_FOUND", message: "The invoice share link is invalid or expired." };
  }
  const expected = Buffer.from(invoiceShareSignature(invoiceId, expiresAt), "hex");
  const supplied = Buffer.from(signature, "hex");
  if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) {
    throw { status: 404, code: "INVOICE_SHARE_NOT_FOUND", message: "The invoice share link is invalid or expired." };
  }
  const invoice = await prisma.billingInvoice.findFirst({
    where: { id: invoiceId, status: BillingInvoiceStatus.ISSUED },
    include: {
      items: { where: { status: "ACTIVE" }, orderBy: { createdAt: "asc" } },
      payments: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
    },
  });
  if (!invoice) throw { status: 404, code: "INVOICE_SHARE_NOT_FOUND", message: "The invoice share link is invalid or expired." };
  return invoice;
}

export async function shareInvoiceWhatsApp(
  invoiceId: string,
  actor: BillingActor,
  input: { templateId?: string; variables?: unknown; idempotencyKey?: string },
) {
  const invoice = await getInvoiceOrThrow(invoiceId, actor);
  if (invoice.status !== BillingInvoiceStatus.ISSUED) {
    throw { status: 409, code: "INVOICE_NOT_ISSUED", message: "Only finalized invoices can be shared." };
  }
  const { token, expiresAt } = await createInvoiceShareToken(invoiceId, actor);
  const publicBase = process.env.APP_PUBLIC_URL;
  if (!publicBase) {
    throw { status: 503, code: "INVOICE_SHARING_UNAVAILABLE", message: "A public application URL is required for invoice sharing." };
  }
  let baseUrl: URL;
  try {
    baseUrl = new URL(publicBase);
  } catch {
    throw { status: 503, code: "INVOICE_SHARING_UNAVAILABLE", message: "The configured public application URL is invalid." };
  }
  if (!["http:", "https:"].includes(baseUrl.protocol) || baseUrl.username || baseUrl.password
    || (process.env.NODE_ENV === "production" && baseUrl.protocol !== "https:")) {
    throw { status: 503, code: "INVOICE_SHARING_UNAVAILABLE", message: "The configured public application URL is invalid." };
  }
  const invoiceUrl = `${baseUrl.toString().replace(/\/$/, "")}/api/v1/billing/invoices/shared/${token}/pdf`;
  const phone = normalizePhone(invoice.customerMobile);
  const messageText = `Hello ${invoice.customerName}, invoice ${invoice.invoiceNumber} from ${invoice.salonName} is ready: ${invoiceUrl}`;
  const webShareUrl = `https://wa.me/${phone.replace(/\D/g, "")}?text=${encodeURIComponent(messageText)}`;

  const maySendMeta = isAdmin(actor.roles) || actor.roles.includes("VENDOR");
  const connectionCandidates = maySendMeta
    ? await prisma.whatsAppConnection.findMany({
      where: {
        salonId: invoice.salonId,
        status: "CONNECTED",
        ...(isAdmin(actor.roles) ? {} : { vendorId: actor.userId }),
        OR: [{ branchId: invoice.branchId }, { branchId: null }],
      },
      orderBy: { createdAt: "desc" },
      take: 10,
    })
    : [];
  const connection = connectionCandidates.find(({ branchId }) => branchId === invoice.branchId)
    ?? connectionCandidates.find(({ branchId }) => branchId === null);
  const contact = connection
    ? await prisma.whatsAppContact.findFirst({
      where: {
        vendorId: connection.vendorId,
        salonId: invoice.salonId,
        normalizedPhoneNumber: phone,
        status: "ACTIVE",
        optInStatus: "OPTED_IN",
        OR: [{ branchId: invoice.branchId }, { branchId: null }],
      },
      orderBy: { createdAt: "desc" },
    })
    : null;
  if (!connection || !contact) {
    return { deliveryMode: "WHATSAPP_WEB" as const, invoiceUrl, webShareUrl, expiresAt };
  }

  let sendPayload: Record<string, unknown>;
  if (input.templateId) {
    const template = await prisma.whatsAppTemplate.findFirst({
      where: {
        id: input.templateId,
        status: "APPROVED",
        providerStatus: "APPROVED",
        headerType: "DOCUMENT",
        ...(isAdmin(actor.roles) ? {} : { OR: [{ vendorId: actor.userId }, { vendorId: null }] }),
      },
    });
    if (!template) {
      throw { status: 400, code: "WHATSAPP_DOCUMENT_TEMPLATE_INVALID", message: "Choose an approved WhatsApp template with a document header." };
    }
    const supplied = input.variables;
    const bodyParameters = Array.isArray(supplied)
      ? supplied
      : supplied && typeof supplied === "object" && Array.isArray((supplied as { body?: unknown }).body)
        ? (supplied as { body: unknown[] }).body
        : [];
    const filename = `${invoice.invoiceNumber}.pdf`;
    sendPayload = {
      connectionId: connection.id,
      contactId: contact.id,
      templateId: template.id,
      messageType: "TEMPLATE",
      messageBody: messageText,
      variables: {
        body: bodyParameters,
        components: [
          { type: "header", parameters: [{ type: "document", document: { link: invoiceUrl, filename } }] },
          ...(bodyParameters.length ? [{ type: "body", parameters: bodyParameters }] : []),
        ],
      },
      invoiceId,
    };
  } else {
    sendPayload = {
      connectionId: connection.id,
      contactId: contact.id,
      messageType: "DOCUMENT",
      messageBody: `Invoice ${invoice.invoiceNumber}`,
      media: { link: invoiceUrl, filename: `${invoice.invoiceNumber}.pdf` },
      invoiceId,
    };
  }
  if (!input.idempotencyKey) {
    throw { status: 400, code: "IDEMPOTENCY_KEY_REQUIRED", message: "Provide an Idempotency-Key header to send an invoice through WhatsApp." };
  }
  const message = await whatsappService.sendMessage(
    actor.userId,
    actor.roles,
    sendPayload,
    `billing-invoice:${invoiceId}:${input.idempotencyKey}`,
    invoiceId,
    createHash("sha256").update(JSON.stringify({
      invoiceId,
      userId: actor.userId,
      connectionId: connection.id,
      contactId: contact.id,
      templateId: input.templateId ?? null,
      variables: input.variables ?? null,
    })).digest("hex"),
  );
  return {
    deliveryMode: "META" as const,
    invoiceUrl,
    webShareUrl,
    expiresAt,
    message: {
      id: message?.id,
      providerMessageId: message?.providerMessageId,
      status: message?.status,
      phoneNumber: message?.phoneNumber,
      queuedAt: message?.queuedAt,
    },
  };
}

export async function invoiceWhatsAppStatus(invoiceId: string, actor: BillingActor) {
  await getInvoiceOrThrow(invoiceId, actor);
  return prisma.whatsAppMessage.findMany({
    where: { invoiceId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      providerMessageId: true,
      phoneNumber: true,
      status: true,
      failureCode: true,
      failureReason: true,
      queuedAt: true,
      submittedAt: true,
      sentAt: true,
      deliveredAt: true,
      readAt: true,
      failedAt: true,
    },
  });
}

async function resolveCatalogLocation(actor: BillingActor, branchId?: string) {
  const location = await resolveInvoiceLocation(actor);
  if (!branchId || branchId === location.branchId) return location;
  const branch = await prisma.salon.findFirst({
    where: { id: branchId, parentId: location.salonId, isActive: true },
    select: { id: true },
  });
  const authorized = isAdmin(actor.roles)
    || actor.roles.includes("VENDOR")
    || await hasSalonPermission(branchId, actor.userId, actor.roles);
  if (!branch || !authorized) {
    throw { status: 403, code: "BRANCH_ACCESS_DENIED", message: "You do not have access to the selected branch." };
  }
  return { salonId: location.salonId, branchId };
}

type BillingCatalogQuery = {
  search?: string;
  categoryId?: string;
  branchId?: string;
  page: number;
  limit: number;
};

export async function listBillingCoupons(query: any, actor: BillingActor) {
  const owner = await resolveBillingCouponOwner(actor, query.branchId ?? query.salonId);
  return listOwnedCoupons(owner.ownerId, owner.ownerType, query);
}

export async function getBillingCoupon(id: string, scopeId: string | undefined, actor: BillingActor) {
  const owner = await resolveBillingCouponOwner(actor, scopeId);
  return getOwnedCoupon(owner.ownerType === "ADMIN" ? undefined : owner.ownerId, id, owner.ownerType);
}

export async function saveBillingCoupon(input: any, id: string | undefined, actor: BillingActor, scopeId?: string) {
  const owner = await resolveBillingCouponOwner(actor, scopeId ?? input.branchId ?? input.salonId);
  return saveCoupon(owner.ownerId, owner.ownerType, input, id);
}

export async function updateBillingCouponStatus(id: string, isActive: boolean, scopeId: string | undefined, actor: BillingActor) {
  const owner = await resolveBillingCouponOwner(actor, scopeId);
  return setCouponStatus(owner.ownerId, id, isActive, owner.ownerType);
}

export async function archiveBillingCoupon(id: string, scopeId: string | undefined, actor: BillingActor) {
  const owner = await resolveBillingCouponOwner(actor, scopeId);
  return deleteManagedCoupon(owner.ownerId, id, owner.ownerType, actor.userId);
}

export async function getAvailableBillingCoupons(
  input: { customerId?: string; branchId?: string; billId?: string; items?: Array<{ serviceId?: string; variantId?: string; quantity?: number }> },
  actor: BillingActor,
) {
  const scopeId = input.branchId;
  const owner = await resolveBillingCouponOwner(actor, scopeId);
  const location = await resolveCatalogLocation(actor, scopeId);
  let billItems: Array<{ serviceId: string | null; productId: string | null; amount: Prisma.Decimal | number; discountAmount: Prisma.Decimal | number }> = [];
  let customerId = input.customerId ?? null;
  let bookingId: string | null = null;
  if (input.billId) {
    const invoice = await prisma.billingInvoice.findUnique({
      where: { id: input.billId },
      include: { items: { where: { status: "ACTIVE" } } },
    });
    if (!invoice) throw { status: 404, code: "INVOICE_NOT_FOUND", message: "Invoice not found." };
    customerId = invoice.customerId;
    bookingId = invoice.bookingId;
    billItems = invoice.items.map((item) => ({
      serviceId: item.serviceId,
      productId: item.productId,
      amount: item.amount,
      discountAmount: item.discountAmount,
    }));
  } else if (input.items?.length) {
    const serviceIds = input.items.map((item) => item.serviceId).filter((id): id is string => Boolean(id));
    const variantIds = input.items.map((item) => item.variantId).filter((id): id is string => Boolean(id));
    const [services, variants, stocks] = await Promise.all([
      prisma.service.findMany({ where: { id: { in: serviceIds } }, select: { id: true, basePrice: true } }),
      prisma.productVariant.findMany({ where: { id: { in: variantIds } }, select: { id: true } }),
      prisma.inventoryStock.findMany({
        where: { variantId: { in: variantIds }, salonId: location.salonId, ...(location.branchId ? { branchId: location.branchId } : {}) },
        select: { variantId: true, vendorProduct: { select: { sellingPrice: true } } },
      }),
    ]);
    billItems = input.items.map((item) => {
      if (item.serviceId) {
        const service = services.find((row) => row.id === item.serviceId);
        return { serviceId: item.serviceId, productId: null, amount: Number(service?.basePrice ?? 0) * (item.quantity ?? 1), discountAmount: 0 };
      }
      const variant = variants.find((row) => row.id === item.variantId);
      const price = stocks.find((row) => row.variantId === variant?.id)?.vendorProduct.sellingPrice ?? 0;
      return { serviceId: null, productId: item.variantId ?? null, amount: Number(price) * (item.quantity ?? 1), discountAmount: 0 };
    });
  }
  const coupons = await listOwnedCoupons(owner.ownerId, owner.ownerType, { page: 1, limit: 50, ...(input.branchId ? { branchId: input.branchId } : {}) });
  const items = Array.isArray(coupons) ? coupons : coupons.items ?? [];
  const results = await prisma.$transaction(async (tx) => {
    const output = [];
    for (const coupon of items) {
      if (coupon.deletedAt) continue;
      const remainingUses = coupon.remainingUses;
      const remainingUsesForCustomer = coupon.usagePerCustomer == null || !customerId
        ? coupon.usagePerCustomer
        : coupon.usagePerCustomer;
      let eligible = coupon.isActive && coupon.startAt <= new Date() && coupon.endAt >= new Date();
      let discountAmount = 0;
      let ineligibleReason: string | null = eligible ? null : "COUPON_EXPIRED";
      if (eligible && remainingUses === 0) {
        eligible = false;
        ineligibleReason = "COUPON_USAGE_LIMIT";
      }
      if (eligible && billItems.length) {
        try {
          const result = await validateInvoiceCoupon(tx, {
            code: coupon.code,
            customerId: customerId ?? undefined,
            salonId: location.salonId,
            branchId: location.branchId,
            vendorId: owner.ownerId,
            excludeInvoiceId: input.billId,
            excludeBookingId: bookingId ?? undefined,
            items: billItems,
          });
          discountAmount = result.discountCents / 100;
        } catch (error: any) {
          eligible = false;
          ineligibleReason = typeof error?.code === "string" ? error.code : "COUPON_NOT_APPLICABLE";
        }
      }
      output.push({
        id: coupon.id,
        code: coupon.code,
        title: coupon.title,
        visibility: coupon.visibility,
        discountType: coupon.discountType,
        discountValue: coupon.discountValue,
        maximumDiscount: coupon.maximumDiscount,
        minimumOrderAmount: coupon.minimumOrderAmount,
        endAt: coupon.endAt,
        eligible,
        discountAmount,
        ineligibleReason,
        remainingUses,
        remainingUsesForCustomer,
      });
    }
    return output;
  });
  return results
    .sort((a, b) => Number(b.eligible) - Number(a.eligible) || b.discountAmount - a.discountAmount)
    .slice(0, 50);
}

export async function getBillingCouponUsage(
  id: string,
  scopeId: string | undefined,
  query: { from?: string; to?: string; page: number; limit: number },
  actor: BillingActor,
) {
  const owner = await resolveBillingCouponOwner(actor, scopeId);
  const coupon = await getOwnedCoupon(owner.ownerType === "ADMIN" ? undefined : owner.ownerId, id, owner.ownerType);
  const from = query.from ? new Date(query.from) : undefined;
  const to = query.to ? new Date(query.to) : undefined;
  const dateRange = {
    ...(from ? { gte: from } : {}),
    ...(to ? { lte: to } : {}),
  };
  const [redemptions, invoices] = await Promise.all([
    prisma.couponRedemption.findMany({
      where: {
        couponId: id,
        ...(from || to ? { redeemedAt: dateRange } : {}),
      },
      include: {
        customer: { select: { id: true, firstName: true, lastName: true, phone: true, countryCode: true } },
        booking: { select: { id: true, bookingNumber: true } },
      },
      orderBy: { redeemedAt: "desc" },
    }),
    prisma.billingInvoice.findMany({
      where: {
        couponId: id,
        source: "INDEPENDENT",
        status: BillingInvoiceStatus.ISSUED,
        ...(from || to ? { invoiceDate: dateRange } : {}),
      },
      select: {
        id: true,
        invoiceNumber: true,
        invoiceDate: true,
        customerId: true,
        customerName: true,
        customerMobile: true,
        couponDiscount: true,
        subtotal: true,
        grandTotal: true,
        bookingId: true,
        booking: { select: { bookingNumber: true } },
        revisions: {
          orderBy: { revisionNumber: "desc" },
          take: 1,
          select: { actorId: true, actor: { select: { id: true, firstName: true, lastName: true } } },
        },
      },
      orderBy: { invoiceDate: "desc" },
    }),
  ]);
  const masked = (phone?: string | null) => {
    if (!phone) return null;
    const digits = phone.replace(/\D/g, "");
    return digits.length <= 4 ? digits : `${digits.slice(0, 2)}****${digits.slice(-4)}`;
  };
  const rows = [
    ...redemptions.map((row: any) => ({
      date: row.redeemedAt,
      invoiceId: null,
      invoiceNumber: null,
      bookingId: row.booking?.id ?? null,
      bookingNumber: row.booking?.bookingNumber ?? null,
      customer: {
        id: row.customer.id,
        name: `${row.customer.firstName} ${row.customer.lastName ?? ""}`.trim(),
        phoneMasked: masked(row.customer.countryCode ? `${row.customer.countryCode}${row.customer.phone}` : row.customer.phone),
      },
      billAmount: 0,
      discount: Number(row.amount),
      appliedBy: null,
    })),
    ...invoices.map((row: any) => ({
      date: row.invoiceDate,
      invoiceId: row.id,
      invoiceNumber: row.invoiceNumber,
      bookingId: row.bookingId,
      bookingNumber: row.booking?.bookingNumber ?? null,
      customer: { id: row.customerId, name: row.customerName, phoneMasked: masked(row.customerMobile) },
      billAmount: Number(row.subtotal),
      discount: Number(row.couponDiscount),
      appliedBy: row.revisions[0]?.actor ? {
        id: row.revisions[0].actor.id,
        name: `${row.revisions[0].actor.firstName} ${row.revisions[0].actor.lastName ?? ""}`.trim(),
      } : null,
    })),
  ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  const total = rows.length;
  const data = rows.slice((query.page - 1) * query.limit, query.page * query.limit);
  const uniqueCustomers = new Set(rows.map((row) => row.customer.id).filter(Boolean)).size;
  return {
    summary: {
      uses: total,
      totalDiscount: rows.reduce((sum, row) => sum + row.discount, 0),
      uniqueCustomers,
      revenueWithCoupon: rows.reduce((sum, row) => sum + row.billAmount, 0),
    },
    data,
    meta: { page: query.page, limit: query.limit, total, totalPages: total ? Math.ceil(total / query.limit) : 0 },
  };
}

async function buildBillingCouponPreview(
  query: CouponValidationQuery,
  actor: BillingActor,
  applyCoupon: boolean,
) {
  const invoice = query.billId ? await getInvoiceOrThrow(query.billId, actor) : null;
  if (query.bookingId) await assertBillingBookingAccess(query.bookingId, actor, "validate a coupon for");
  const booking = query.bookingId
    ? await prisma.booking.findUnique({
      where: { id: query.bookingId },
      select: {
        id: true,
        customerId: true,
        salonId: true,
        branchId: true,
        status: true,
        discountAmount: true,
        couponRedemptions: { select: { amount: true } },
        services: {
          where: { status: { not: "CANCELLED" } },
          select: { serviceId: true, price: true, quantity: true },
        },
      },
    })
    : null;
  if (query.bookingId && !booking) throw { status: 404, code: "BOOKING_NOT_FOUND", message: "Booking not found." };
  if (invoice && query.customerId && query.customerId !== invoice.customerId) {
    throw { status: 400, code: "INVOICE_CUSTOMER_MISMATCH", message: "The selected customer does not match this bill." };
  }
  if (booking && query.customerId && query.customerId !== booking.customerId) {
    throw { status: 400, code: "BOOKING_CUSTOMER_MISMATCH", message: "The selected customer does not match this booking." };
  }
  const customerId = invoice?.customerId ?? booking?.customerId ?? query.customerId;
  if (!customerId) {
    throw { status: 400, code: "INVOICE_CUSTOMER_REQUIRED", message: "A customer is required to validate this coupon." };
  }
  if (invoice?.branchId && query.branchId && invoice.branchId !== query.branchId) {
    throw { status: 400, code: "INVOICE_BRANCH_MISMATCH", message: "The selected branch does not match this bill." };
  }
  if (booking && query.branchId && booking.branchId !== query.branchId) {
    throw { status: 400, code: "BOOKING_BRANCH_MISMATCH", message: "The selected branch does not match this booking." };
  }
  const location = await resolveCatalogLocation(actor, query.branchId ?? invoice?.branchId ?? booking?.branchId ?? undefined);
  if (invoice && (invoice.salonId !== location.salonId || invoice.branchId !== location.branchId)) {
    throw { status: 403, code: "SALON_ACCESS_DENIED", message: "The bill is outside the selected salon or branch." };
  }
  if (booking && (booking.salonId !== location.salonId || booking.branchId !== location.branchId)) {
    throw { status: 403, code: "SALON_ACCESS_DENIED", message: "The booking is outside the selected salon or branch." };
  }
  const salonIds = [location.salonId, ...(location.branchId ? [location.branchId] : [])];
  const customerLink = await prisma.salonCustomer.findFirst({
    where: { userId: customerId, salonId: { in: salonIds } },
    select: { userId: true },
  });
  if (!customerLink) {
    throw { status: 404, code: "CUSTOMER_NOT_FOUND", message: "The selected customer is outside this salon." };
  }
  const bookingItems = booking?.services.map((item) => ({
    itemType: "SERVICE",
    serviceId: item.serviceId,
    productId: null,
    amount: money(Number(item.price) * item.quantity),
    discountAmount: fromCents(0),
  })) ?? [];
  const draftItems = invoice
    ? []
    : await Promise.all((query.items ?? []).map(async (item) => {
    if (item.serviceId) {
      const service = await prisma.service.findFirst({
        where: { id: item.serviceId, salonId: { in: salonIds }, isActive: true },
        select: { id: true, basePrice: true },
      });
      if (!service) {
        throw { status: 400, code: "INVALID_INVOICE_SERVICE", message: "A selected service is inactive or outside this salon." };
      }
      return {
        itemType: "SERVICE",
        serviceId: service.id,
        productId: null,
        amount: money(Number(service.basePrice) * item.quantity),
        discountAmount: fromCents(discountCentsForLine(
          cents(money(Number(service.basePrice) * item.quantity)),
          item.discountAmount,
          item.discountPercent,
        )),
      };
    }
    const variant = await prisma.productVariant.findFirst({
      where: { id: item.variantId, status: "ACTIVE", product: { status: "ACTIVE" } },
      select: { id: true },
    });
    if (!variant) {
      throw { status: 400, code: "INVALID_INVOICE_PRODUCT", message: "A selected product is inactive or unavailable." };
    }
    const stock = await prisma.inventoryStock.findFirst({
      where: {
        variantId: variant.id,
        salonId: location.salonId,
        branchId: location.branchId,
        vendorProduct: { isListed: true, listingStatus: "ACTIVE" },
      },
      include: { vendorProduct: { select: { sellingPrice: true } } },
    }) ?? (location.branchId
      ? await prisma.inventoryStock.findFirst({
        where: {
          variantId: variant.id,
          salonId: location.salonId,
          branchId: null,
          vendorProduct: { isListed: true, listingStatus: "ACTIVE" },
        },
        include: { vendorProduct: { select: { sellingPrice: true } } },
      })
      : null);
    if (!stock) {
      throw { status: 400, code: "INVALID_INVOICE_PRODUCT", message: "A selected product is not listed for this salon branch." };
    }
    return {
      itemType: "PRODUCT",
      serviceId: null,
      productId: variant.id,
      amount: money(Number(stock.vendorProduct.sellingPrice) * item.quantity),
      discountAmount: fromCents(discountCentsForLine(
        cents(money(Number(stock.vendorProduct.sellingPrice) * item.quantity)),
        item.discountAmount,
        item.discountPercent,
      )),
    };
  }));
  const invoiceItems = invoice
    ? invoice.items.map((item) => ({
      itemType: item.itemType,
      serviceId: item.itemType === "SERVICE" ? item.serviceId : null,
      productId: item.itemType === "PRODUCT" ? item.productId : null,
      amount: item.amount,
      discountAmount: item.discountAmount,
    }))
    : [...bookingItems, ...draftItems];
  if (!invoiceItems.length) {
    throw { status: 400, code: "COUPON_ITEMS_REQUIRED", message: "The bill must contain at least one active item." };
  }
  const subtotalCents = invoiceItems.reduce((sum, item) => sum + cents(item.amount), 0);
  if (query.subtotal !== undefined && cents(query.subtotal) !== subtotalCents) {
    throw { status: 400, code: "BILL_SUBTOTAL_MISMATCH", message: "The submitted subtotal does not match the current bill or catalogue prices." };
  }
  const lineDiscountCents = invoiceItems.reduce((sum, item) => sum + cents(item.discountAmount), 0);
  const bookedCouponDiscountCents = booking?.couponRedemptions.reduce((sum, item) => sum + cents(item.amount), 0) ?? 0;
  const bookedManualDiscountCents = booking
    ? Math.max(0, cents(booking.discountAmount) - bookedCouponDiscountCents)
    : 0;
  if (!invoice && !booking && (
    cents(query.discountAmount ?? 0) > 0 || (query.discountPercent ?? 0) > 0
  ) && !query.discountReason) {
    throw { status: 400, code: "DISCOUNT_REASON_REQUIRED", message: "A discount reason is required." };
  }
  const hasDraftManualDiscount = !invoice && (
    cents(query.discountAmount ?? 0) > 0
    || (query.discountPercent ?? 0) > 0
    || query.items?.some((item) => cents(item.discountAmount ?? 0) > 0 || (item.discountPercent ?? 0) > 0)
  );
  if (hasDraftManualDiscount && !isAdmin(actor.roles)) {
    const permissions = await getEffectivePermissions(actor.userId, location.branchId ?? location.salonId);
    if (!permissions.includes("billing.discount.apply")) {
      throw { status: 403, code: "DISCOUNT_FORBIDDEN", message: "You do not have permission to apply invoice discounts." };
    }
  }
  const salon = await prisma.salon.findUnique({
    where: { id: location.salonId },
    select: { ownerId: true },
  });
  if (!salon) throw { status: 404, code: "SALON_NOT_FOUND", message: "Salon not found." };
  const result = applyCoupon
    ? await prisma.$transaction((tx) => validateInvoiceCoupon(tx, {
      code: query.code,
      customerId,
      salonId: location.salonId,
      branchId: location.branchId,
      vendorId: salon.ownerId,
      excludeBookingId: invoice?.bookingId ?? undefined,
      items: invoiceItems,
    }))
    : {
      id: "",
      code: "",
      discountType: "FIXED" as const,
      discountValue: 0,
      discountCents: 0,
      eligibleSubtotalCents: Math.max(0, subtotalCents - lineDiscountCents - bookedManualDiscountCents),
      discountByItemCents: invoiceItems.map(() => 0),
      eligibleByItem: invoiceItems.map(() => false),
    };
  const requestedManualDiscountCents = invoice
    ? cents(invoice.discount)
    : lineDiscountCents + bookedManualDiscountCents + invoiceDiscountCents(
      Math.max(0, subtotalCents - lineDiscountCents - bookedManualDiscountCents - result.discountCents),
      query.discountAmount,
      query.discountPercent,
    );
  const gstConfigWithoutRates = await prisma.gSTConfiguration.findFirst({
    where: { salonId: location.branchId ?? location.salonId },
    select: {
      salonId: true,
      gstin: true,
      placeOfSupplyStateCode: true,
      pricingMode: true,
      cgstRate: true,
      sgstRate: true,
      igstRate: true,
      isActive: true,
      isEnabled: true,
    },
  }) ?? (location.branchId
    ? await prisma.gSTConfiguration.findUnique({
      where: { salonId: location.salonId },
      select: {
        salonId: true,
        gstin: true,
        placeOfSupplyStateCode: true,
        pricingMode: true,
        cgstRate: true,
        sgstRate: true,
        igstRate: true,
        isActive: true,
        isEnabled: true,
      },
    })
    : null);
  const gstConfig = gstConfigWithoutRates
    ? {
      ...gstConfigWithoutRates,
      rates: await prisma.salonGSTRate.findMany({
        where: { salonId: gstConfigWithoutRates.salonId },
        select: { category: true, gstRate: true, isActive: true },
      }),
    }
    : null;
  const configuredGst = Boolean(gstConfig?.isEnabled);
  const applyGst = invoice
    ? invoice.taxMode === "GST" && configuredGst
    : query.applyGst ?? configuredGst;
  if (!invoice) {
    await assertGstOverridePermission(
      actor,
      location.branchId ?? location.salonId,
      query.applyGst,
      configuredGst,
      "billing.invoice.create",
    );
  }
  assertGstTreatmentAllowed(applyGst, gstConfig);
  const taxSettings = resolveInvoiceTaxSettings(gstConfig, applyGst, query.taxType);
  const { serviceGstRate, productGstRate } = resolveConfiguredCategoryGstRates(gstConfig, applyGst);
  const previewTotals = calculateItemizedInvoiceTotals({
    items: invoiceItems.map((item) => ({
      itemType: item.itemType,
      amountCents: cents(item.amount),
      lineDiscountCents: cents(item.discountAmount),
    })),
    discountCents: requestedManualDiscountCents,
    couponDiscountCents: result.discountCents,
    couponDiscountByItemCents: result.discountByItemCents,
    couponEligibleByItem: result.eligibleByItem,
    serviceGstRate,
    productGstRate,
    taxType: taxSettings.taxType,
    pricingMode: taxSettings.pricingMode,
  });
  const billDiscountCents = Math.max(
    0,
    requestedManualDiscountCents - lineDiscountCents - bookedManualDiscountCents,
  );
  return {
    valid: true,
    coupon: applyCoupon ? {
      id: result.id,
      code: result.code,
      discountType: result.discountType,
      discountValue: result.discountValue,
      amount: fromCents(result.discountCents),
    } : null,
    subtotal: fromCents(subtotalCents),
    eligibleSubtotal: fromCents(result.eligibleSubtotalCents),
    discount: fromCents(result.discountCents),
    lineDiscount: fromCents(lineDiscountCents),
    billDiscount: {
      type: query.discountPercent !== undefined ? "PERCENT" : "AMOUNT",
      value: query.discountPercent ?? Number(query.discountAmount ?? 0),
      amount: fromCents(billDiscountCents),
      reason: query.discountReason ?? null,
    },
    totalDiscount: fromCents(requestedManualDiscountCents + result.discountCents),
    total: fromCents(subtotalCents - requestedManualDiscountCents - result.discountCents),
    taxableAmount: previewTotals.taxableAmount,
    serviceTaxableAmount: previewTotals.serviceTaxableAmount,
    productTaxableAmount: previewTotals.productTaxableAmount,
    serviceGst: previewTotals.serviceGst,
    productGst: previewTotals.productGst,
    cgstRate: previewTotals.cgstRate,
    sgstRate: previewTotals.sgstRate,
    igstRate: previewTotals.igstRate,
    cgst: previewTotals.cgst,
    sgst: previewTotals.sgst,
    igst: previewTotals.igst,
    totalGst: previewTotals.totalGst,
    grandTotal: previewTotals.grandTotal,
    finalAmount: previewTotals.grandTotal,
    gstEnabled: applyGst,
    taxType: applyGst ? taxSettings.taxType : null,
    pricingMode: taxSettings.pricingMode,
  };
}

export async function validateBillingCoupon(query: CouponValidationQuery, actor: BillingActor) {
  return buildBillingCouponPreview(query, actor, true);
}

export async function previewBookingInvoice(query: Omit<CouponValidationQuery, "code">, actor: BillingActor) {
  return buildBillingCouponPreview({ ...query, code: "" }, actor, false);
}

export async function previewBillingTotals(input: {
  branchId?: string;
  items: Array<{
    itemType: "SERVICE" | "PRODUCT";
    amount: number | string;
    quantity: number;
    discountAmount?: number | string;
    discountPercent?: number;
  }>;
  discountAmount?: number | string;
  discountPercent?: number;
  discountReason?: string;
  applyGst?: boolean;
  taxType?: "CGST_SGST" | "IGST";
}, actor: BillingActor) {
  const subtotalItems = input.items.map((item) => {
    const unitAmount = Number(item.amount);
    if (!Number.isFinite(unitAmount) || unitAmount < 0
      || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 10000) {
      throw { status: 400, code: "INVALID_INVOICE_ITEM", message: "Invoice items must have a valid price and quantity." };
    }
    const amountCents = cents(money(unitAmount * item.quantity));
    return {
      itemType: item.itemType,
      amountCents,
      lineDiscountCents: discountCentsForLine(amountCents, item.discountAmount, item.discountPercent),
    };
  });
  const subtotalCents = subtotalItems.reduce((sum, item) => sum + item.amountCents, 0);
  const lineDiscountCents = subtotalItems.reduce((sum, item) => sum + item.lineDiscountCents, 0);
  const billDiscountCents = invoiceDiscountCents(
    Math.max(0, subtotalCents - lineDiscountCents),
    input.discountAmount,
    input.discountPercent,
  );
  if (billDiscountCents > 0 && !input.discountReason) {
    throw { status: 400, code: "DISCOUNT_REASON_REQUIRED", message: "A discount reason is required." };
  }
  if ((lineDiscountCents > 0 || billDiscountCents > 0) && !isAdmin(actor.roles)) {
    const location = await resolveCatalogLocation(actor, input.branchId);
    const permissions = await getEffectivePermissions(actor.userId, location.branchId ?? location.salonId);
    if (!permissions.includes("billing.discount.apply")) {
      throw { status: 403, code: "DISCOUNT_FORBIDDEN", message: "You do not have permission to apply invoice discounts." };
    }
  }

  const gstConfiguration = await getBillingGSTConfiguration(actor, input.branchId);
  const configuredGst = Boolean(gstConfiguration.configured);
  const applyGst = input.applyGst ?? configuredGst;
  const locationId = gstConfiguration.branchId ?? gstConfiguration.salonId;
  await assertGstOverridePermission(actor, locationId, input.applyGst, configuredGst, "billing.invoice.create");
  assertGstTreatmentAllowed(applyGst, gstConfiguration.config
    ? { gstin: gstConfiguration.config.gstin, isActive: gstConfiguration.config.isActive }
    : null);
  const taxSettings = resolveInvoiceTaxSettings(gstConfiguration.config, applyGst, input.taxType);
  const { serviceGstRate, productGstRate } =
    resolveConfiguredCategoryGstRates(gstConfiguration.config, applyGst);
  const totals = calculateItemizedInvoiceTotals({
    items: subtotalItems,
    discountCents: lineDiscountCents + billDiscountCents,
    couponDiscountCents: 0,
    couponDiscountByItemCents: subtotalItems.map(() => 0),
    couponEligibleByItem: subtotalItems.map(() => false),
    serviceGstRate,
    productGstRate,
    taxType: taxSettings.taxType,
    pricingMode: taxSettings.pricingMode,
  });
  return {
    subtotal: fromCents(subtotalCents),
    lineDiscount: fromCents(lineDiscountCents),
    billDiscount: {
      type: input.discountPercent !== undefined ? "PERCENT" : "AMOUNT",
      value: input.discountPercent ?? Number(input.discountAmount ?? 0),
      amount: fromCents(billDiscountCents),
      reason: input.discountReason ?? null,
    },
    coupon: null,
    discount: fromCents(0),
    totalDiscount: fromCents(lineDiscountCents + billDiscountCents),
    taxableAmount: totals.taxableAmount,
    serviceTaxableAmount: totals.serviceTaxableAmount,
    productTaxableAmount: totals.productTaxableAmount,
    serviceGst: totals.serviceGst,
    productGst: totals.productGst,
    cgstRate: totals.cgstRate,
    sgstRate: totals.sgstRate,
    igstRate: totals.igstRate,
    cgst: totals.cgst,
    sgst: totals.sgst,
    igst: totals.igst,
    totalGst: totals.totalGst,
    grandTotal: totals.grandTotal,
    finalAmount: totals.grandTotal,
    gstEnabled: applyGst,
    taxType: applyGst ? taxSettings.taxType : null,
    pricingMode: taxSettings.pricingMode,
    serviceGstRate: totals.serviceGstRate,
    productGstRate: totals.productGstRate,
    youSaved: fromCents(lineDiscountCents + billDiscountCents),
  };
}

export async function searchBillingServices(query: BillingCatalogQuery, actor: BillingActor) {
  const location = await resolveCatalogLocation(actor, query.branchId);
  const salonIds = [location.salonId, ...(location.branchId ? [location.branchId] : [])];
  const where: Prisma.ServiceWhereInput = {
    salonId: { in: salonIds },
    isActive: true,
    OR: [{ categoryId: null }, { category: { isActive: true } }],
    ...(query.categoryId ? { categoryId: query.categoryId } : {}),
    ...(query.search ? {
      AND: [{
        OR: [
          { name: { contains: query.search, mode: "insensitive" } },
          { description: { contains: query.search, mode: "insensitive" } },
        ],
      }],
    } : {}),
  };
  const [total, services] = await Promise.all([
    prisma.service.count({ where }),
    prisma.service.findMany({
      where,
      include: { images: true, category: { select: { id: true, name: true } } },
      orderBy: [{ name: "asc" }, { id: "asc" }],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
  ]);
  return {
    items: services.map((service) => ({
      id: service.id,
      name: service.name,
      imageUrl: service.images[0]?.url ?? null,
      images: service.images.map(({ url }) => url),
      category: service.category,
      description: service.description,
      duration: service.baseDuration,
      price: service.basePrice,
      active: service.isActive,
    })),
    pagination: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) },
  };
}

export async function searchBillingProducts(query: BillingCatalogQuery, actor: BillingActor) {
  const location = await resolveCatalogLocation(actor, query.branchId);
  const inventoryQuery = {
    page: query.page,
    limit: query.limit,
    search: query.search,
    categoryId: query.categoryId,
    status: "ACTIVE",
    listingStatus: "ACTIVE",
    salonId: location.salonId,
    ...(location.branchId ? { branchId: location.branchId } : {}),
  };
  const result = isAdmin(actor.roles)
    ? await inventoryService.listAdminProducts(inventoryQuery)
    : await inventoryService.listSalonProducts(actor.userId, inventoryQuery);
  const items = result.items.flatMap((product) => {
    const listing = product.listings.find((candidate) =>
      candidate.salonId === location.salonId
      && candidate.branchId === location.branchId
      && candidate.isListed
      && candidate.listingStatus === "ACTIVE");
    if (!listing) return [];
    return product.variants
      .filter((variant) => variant.status === "ACTIVE")
      .map((variant) => {
        const stock = listing.stocks.find((candidate) => candidate.variantId === variant.id);
        const variantImages = product.images.filter((candidate) => candidate.variantId === variant.id);
        const image = variantImages.find((candidate) => candidate.isPrimary)
          ?? variantImages[0]
          ?? product.images.find((candidate) => candidate.variantId === null && candidate.isPrimary)
          ?? product.images[0];
        return {
          id: product.id,
          variantId: variant.id,
          name: product.name,
          variantName: variant.name,
          imageUrl: image?.url ?? null,
          sku: variant.sku,
          barcode: variant.barcode,
          category: product.category,
          price: listing.sellingPrice,
          availableStock: stock ? Number(stock.quantity) - Number(stock.reservedQuantity) : 0,
          unit: variant.stockUnit ?? variant.customUnitName ?? null,
          gstRate: product.gstRate,
          active: variant.status === "ACTIVE" && product.status === "ACTIVE",
        };
      });
  });
  return { items, pagination: result.pagination };
}

export async function searchBillingStaff(query: BillingCatalogQuery, actor: BillingActor) {
  const location = await resolveCatalogLocation(actor, query.branchId);
  const salonId = location.branchId ?? location.salonId;
  const where: Prisma.SalonStaffWhereInput = {
    salonId,
    isActive: true,
    ...(query.search ? {
      user: {
        OR: [
          { firstName: { contains: query.search, mode: "insensitive" } },
          { lastName: { contains: query.search, mode: "insensitive" } },
          { phone: { contains: query.search } },
        ],
      },
    } : {}),
  };
  const [total, staff] = await Promise.all([
    prisma.salonStaff.count({ where }),
    prisma.salonStaff.findMany({
      where,
      include: { user: { select: { id: true, firstName: true, lastName: true, phone: true } } },
      orderBy: [{ user: { firstName: "asc" } }, { id: "asc" }],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
  ]);
  return {
    items: staff.map(({ id, user }) => ({
      id,
      userId: user.id,
      name: `${user.firstName} ${user.lastName ?? ""}`.trim(),
      mobile: user.phone,
      active: true,
    })),
    pagination: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) },
  };
}

type InvoiceRevisionInput = {
  reason: string;
  applyGst?: boolean;
  taxType?: "CGST_SGST" | "IGST";
  couponCode?: string | null;
  discountAmount?: number | string | null;
  discountPercent?: number | null;
  discountReason?: string;
  changes: Array<
    | { action: "ADD_SERVICE"; serviceId: string; quantity: number; staffId?: string; unitPrice?: number | string; discountAmount?: number | string; discountPercent?: number }
    | { action: "ADD_PRODUCT"; variantId: string; quantity: number; staffId?: string; discountAmount?: number | string; discountPercent?: number }
    | { action: "UPDATE"; itemId: string; quantity?: number; staffId?: string | null; unitPrice?: number | string; discountAmount?: number | string; discountPercent?: number }
    | { action: "REMOVE"; itemId: string }
  >;
};

function invoiceRevisionSnapshot(invoice: {
  invoiceNumber: string;
  customerGstProfileId: string | null;
  customerGstin: string | null;
  customerBusinessName: string | null;
  customerGstAddress: string | null;
  customerGstSnapshot: Prisma.JsonValue | null;
  taxMode: string;
  taxType: string | null;
  taxPricingMode: string;
  placeOfSupplyStateCode: string | null;
  taxCalculationSnapshot: Prisma.JsonValue | null;
  cgstRate: Prisma.Decimal;
  sgstRate: Prisma.Decimal;
  igstRate: Prisma.Decimal;
  subtotal: Prisma.Decimal;
  discount: Prisma.Decimal;
  discountReason: string | null;
  discountType: string | null;
  discountValue: Prisma.Decimal | null;
  couponId: string | null;
  couponCode: string | null;
  couponDiscountType: CouponDiscountType | null;
  couponDiscountValue: Prisma.Decimal | null;
  couponEligibleSubtotal: Prisma.Decimal;
  couponDiscount: Prisma.Decimal;
  taxableAmount: Prisma.Decimal;
  cgst: Prisma.Decimal;
  sgst: Prisma.Decimal;
  igst: Prisma.Decimal;
  totalGst: Prisma.Decimal;
  grandTotal: Prisma.Decimal;
  amountPaid: Prisma.Decimal;
  balanceDue: Prisma.Decimal;
}, items: Array<{
  id: string;
  itemType: string;
  serviceName: string;
  serviceCategory: string | null;
  serviceId: string | null;
  productId: string | null;
  sku: string | null;
  unit: string | null;
  quantity: number;
  unitPrice: Prisma.Decimal;
  amount: Prisma.Decimal;
  discountAmount: Prisma.Decimal;
  couponDiscountAmount: Prisma.Decimal;
  couponEligible: boolean;
  staffId: string | null;
  staffName: string | null;
  imageUrl: string | null;
  status: string;
}>) {
  return {
    invoiceNumber: invoice.invoiceNumber,
    customerGstProfileId: invoice.customerGstProfileId,
    customerGstin: invoice.customerGstin,
    customerBusinessName: invoice.customerBusinessName,
    customerGstAddress: invoice.customerGstAddress,
    customerGstSnapshot: invoice.customerGstSnapshot,
    taxMode: invoice.taxMode,
    taxType: invoice.taxType,
    taxPricingMode: invoice.taxPricingMode,
    placeOfSupplyStateCode: invoice.placeOfSupplyStateCode,
    taxCalculationSnapshot: invoice.taxCalculationSnapshot,
    totals: {
      subtotal: invoice.subtotal.toString(),
      discount: invoice.discount.toString(),
      discountReason: (invoice as any).discountReason ?? null,
      discountType: (invoice as any).discountType ?? null,
      discountValue: (invoice as any).discountValue?.toString() ?? null,
      couponId: invoice.couponId,
      couponCode: invoice.couponCode,
      couponDiscountType: invoice.couponDiscountType,
      couponDiscountValue: invoice.couponDiscountValue?.toString() ?? null,
      couponEligibleSubtotal: invoice.couponEligibleSubtotal.toString(),
      couponDiscount: invoice.couponDiscount.toString(),
      taxableAmount: invoice.taxableAmount.toString(),
      cgstRate: invoice.cgstRate.toString(),
      sgstRate: invoice.sgstRate.toString(),
      igstRate: invoice.igstRate.toString(),
      cgst: invoice.cgst.toString(),
      sgst: invoice.sgst.toString(),
      igst: invoice.igst.toString(),
      totalGst: invoice.totalGst.toString(),
      grandTotal: invoice.grandTotal.toString(),
      amountPaid: invoice.amountPaid.toString(),
      balanceDue: invoice.balanceDue.toString(),
    },
    items: items.map((item) => ({
      ...item,
      unitPrice: item.unitPrice.toString(),
      amount: item.amount.toString(),
      discountAmount: item.discountAmount.toString(),
      couponDiscountAmount: item.couponDiscountAmount.toString(),
      couponEligible: item.couponEligible,
    })),
  };
}

async function adjustInvoiceProductStock(
  tx: Prisma.TransactionClient,
  invoice: { id: string; salonId: string; branchId: string | null; customerId: string | null },
  itemId: string,
  variantId: string,
  targetQuantity: number,
  actorId: string,
  revisionNumber: number,
) {
  const movements = await tx.inventoryTransaction.findMany({
    where: { invoiceId: invoice.id, referenceType: "BILLING_INVOICE_ITEM", referenceId: itemId, type: { in: ["OUT", "REVERSAL"] } },
    select: { type: true, quantity: true, stockId: true },
    orderBy: { createdAt: "asc" },
  });
  const currentStockQuantity = movements.reduce((sum, movement) =>
    movement.type === "OUT" ? sum.add(movement.quantity) : sum.sub(movement.quantity), new Prisma.Decimal(0));
  const variant = await tx.productVariant.findUnique({
    where: { id: variantId },
    select: { id: true, productId: true, packageSize: true, stockUnit: true },
  });
  if (!variant) {
    if (movements.length === 0) return;
    throw { status: 409, code: "INVOICE_PRODUCT_UNAVAILABLE", message: "The invoiced product variant is no longer available." };
  }
  const unitFactor = new Prisma.Decimal(variant.packageSize ?? 1);
  const targetStockQuantity = unitFactor.mul(targetQuantity);
  const difference = targetStockQuantity.sub(currentStockQuantity);
  if (difference.isZero()) return;

  const stockId = movements[movements.length - 1]?.stockId;
  const stock = stockId
    ? await tx.inventoryStock.findUnique({ where: { id: stockId }, include: { variant: { select: { stockUnit: true } } } })
    : await tx.inventoryStock.findFirst({
      where: { variantId, salonId: invoice.salonId, branchId: invoice.branchId },
      include: { variant: { select: { stockUnit: true } } },
      orderBy: { updatedAt: "asc" },
    }) ?? (invoice.branchId
      ? await tx.inventoryStock.findFirst({
        where: { variantId, salonId: invoice.salonId, branchId: null },
        include: { variant: { select: { stockUnit: true } } },
        orderBy: { updatedAt: "asc" },
      })
      : null);
  if (!stock) throw { status: 409, code: "INVOICE_PRODUCT_OUT_OF_STOCK", message: "No branch inventory record exists for this product." };
  await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "InventoryStock" WHERE "id" = ${stock.id} FOR UPDATE`);
  const currentStock = await tx.inventoryStock.findUniqueOrThrow({ where: { id: stock.id } });
  const previousQuantity = currentStock.quantity;
  let updatedQuantity: Prisma.Decimal;
  let transactionType: "OUT" | "REVERSAL";
  const absoluteDifference = difference.abs();
  if (difference.greaterThan(0)) {
    const available = currentStock.quantity.sub(currentStock.reservedQuantity);
    if (available.lessThan(absoluteDifference)) {
      throw { status: 409, code: "INVOICE_PRODUCT_OUT_OF_STOCK", message: "There is not enough available stock to add this product." };
    }
    updatedQuantity = currentStock.quantity.sub(absoluteDifference);
    transactionType = "OUT";
  } else {
    updatedQuantity = currentStock.quantity.add(absoluteDifference);
    transactionType = "REVERSAL";
  }
  await tx.inventoryStock.update({ where: { id: stock.id }, data: { quantity: updatedQuantity } });
  await tx.inventoryTransaction.create({
    data: {
      stockId: stock.id,
      productId: variant.productId,
      type: transactionType,
      quantity: absoluteDifference,
      unit: stock.variant.stockUnit,
      referenceType: "BILLING_INVOICE_ITEM",
      referenceId: itemId,
      invoiceId: invoice.id,
      customerId: invoice.customerId,
      createdById: actorId,
      previousQuantity,
      updatedQuantity,
      note: revisionNumber ? `Invoice revision ${revisionNumber}` : "Invoice finalized",
    },
  });
}

export async function reviseInvoice(
  invoiceId: string,
  actor: BillingActor,
  input: InvoiceRevisionInput,
  requestIdempotencyKey: string,
) {
  if (!/^[\w.-]{8,120}$/.test(requestIdempotencyKey)) {
    throw { status: 400, code: "IDEMPOTENCY_KEY_REQUIRED", message: "Provide an Idempotency-Key header between 8 and 120 characters." };
  }
  const invoice = await getInvoiceOrThrow(invoiceId, actor);
  if (invoice.status !== BillingInvoiceStatus.DRAFT && invoice.status !== BillingInvoiceStatus.ISSUED) {
    throw { status: 409, code: "INVOICE_NOT_EDITABLE", message: "Only draft or issued invoices can be revised." };
  }
  const idempotencyKey = createHash("sha256").update(`${actor.userId}:${invoiceId}:${requestIdempotencyKey}`).digest("hex");
  const requestHash = createHash("sha256").update(JSON.stringify(input)).digest("hex");
  const salonIds = [invoice.salonId, ...(invoice.branchId ? [invoice.branchId] : [])];
  const permissions = isAdmin(actor.roles) ? [] : await getEffectivePermissions(actor.userId, invoice.branchId ?? invoice.salonId);
  const canChangePrice = isAdmin(actor.roles) || permissions.includes("billing.discount.apply");

  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "BillingInvoice" WHERE "id" = ${invoiceId} FOR UPDATE`);
    const prior = await tx.billingInvoiceRevision.findUnique({ where: { idempotencyKey } });
    if (prior) {
      if (prior.requestHash !== requestHash) {
        throw { status: 409, code: "IDEMPOTENCY_KEY_REUSED", message: "This idempotency key was already used for a different invoice revision." };
      }
      return tx.billingInvoice.findUniqueOrThrow({
        where: { id: invoiceId },
        include: { items: { where: { status: "ACTIVE" }, orderBy: { createdAt: "asc" } } },
      });
    }
    const current = await tx.billingInvoice.findUnique({
      where: { id: invoiceId },
      include: {
        items: { where: { status: "ACTIVE" }, orderBy: { createdAt: "asc" } },
        booking: { select: { id: true, couponId: true, discountAmount: true, totalAmount: true, coupon: { select: { id: true, code: true } } } },
      },
    });
    if (!current || (current.status !== BillingInvoiceStatus.DRAFT && current.status !== BillingInvoiceStatus.ISSUED)) {
      throw { status: 409, code: "INVOICE_NOT_EDITABLE", message: "Only draft or issued invoices can be revised." };
    }
    const previousSnapshot = invoiceRevisionSnapshot(current, current.items);
    let subtotalCents = cents(current.subtotal);
    let discountCents = cents(current.discount);
    const nextRevisionNumber = current.revisionNumber + 1;

    for (const change of input.changes) {
      if (change.action === "ADD_SERVICE") {
        const service = await tx.service.findFirst({
          where: { id: change.serviceId, salonId: { in: salonIds }, isActive: true },
          include: { category: { select: { name: true } }, images: true },
        });
        if (!service) throw { status: 400, code: "INVALID_INVOICE_SERVICE", message: "The selected service is inactive or outside this salon." };
        const unitPriceCents = cents(change.unitPrice ?? service.basePrice);
        const amountCents = unitPriceCents * change.quantity;
        const lineDiscountCents = discountCentsForLine(amountCents, change.discountAmount, change.discountPercent);
        if ((change.unitPrice !== undefined || lineDiscountCents > 0) && !canChangePrice) {
          throw { status: 403, code: "PERMISSION_DENIED", message: "You do not have permission to change invoice prices or discounts." };
        }
        if (!Number.isSafeInteger(amountCents)) {
          throw { status: 400, code: "INVALID_INVOICE_ITEM_AMOUNT", message: "The service amount exceeds the supported invoice limit." };
        }
        const staff = change.staffId
          ? await tx.salonStaff.findFirst({
            where: { id: change.staffId, salonId: invoice.branchId ?? invoice.salonId, isActive: true },
            include: { user: { select: { firstName: true, lastName: true } } },
          })
          : null;
        if (change.staffId && !staff) {
          throw { status: 400, code: "INVALID_INVOICE_STAFF", message: "The selected staff member is inactive or outside this branch." };
        }
        await tx.billingInvoiceItem.create({
          data: {
            invoiceId,
            itemType: "SERVICE",
            serviceId: service.id,
            source: "REVISION",
            serviceName: service.name,
            serviceCategory: service.category?.name ?? null,
            imageUrl: service.images[0]?.url ?? null,
            staffId: staff?.id ?? null,
            staffName: staff ? `${staff.user.firstName} ${staff.user.lastName ?? ""}`.trim() : null,
            quantity: change.quantity,
            unitPrice: fromCents(unitPriceCents),
            amount: fromCents(amountCents),
            discountAmount: fromCents(lineDiscountCents),
          },
        });
        subtotalCents += amountCents;
        discountCents += lineDiscountCents;
        continue;
      }

      if (change.action === "ADD_PRODUCT") {
        const variant = await tx.productVariant.findUnique({
          where: { id: change.variantId },
          include: { product: { include: { category: { select: { name: true } }, images: true } }, images: true },
        });
        if (!variant || variant.status !== "ACTIVE" || variant.product.status !== "ACTIVE") {
          throw { status: 400, code: "INVALID_INVOICE_PRODUCT", message: "The selected product is inactive or unavailable." };
        }
        const stock = await tx.inventoryStock.findFirst({
          where: { variantId: variant.id, salonId: invoice.salonId, branchId: invoice.branchId },
          include: { vendorProduct: true },
        }) ?? (invoice.branchId
          ? await tx.inventoryStock.findFirst({
            where: { variantId: variant.id, salonId: invoice.salonId, branchId: null },
            include: { vendorProduct: true },
          })
          : null);
        if (!stock?.vendorProduct.isListed || stock.vendorProduct.listingStatus !== "ACTIVE") {
          throw { status: 400, code: "INVALID_INVOICE_PRODUCT", message: "The selected product is not listed for this salon branch." };
        }
        await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "InventoryStock" WHERE "id" = ${stock.id} FOR UPDATE`);
        const lockedStock = await tx.inventoryStock.findUniqueOrThrow({
          where: { id: stock.id },
          select: { quantity: true, reservedQuantity: true },
        });
        const requiredStock = new Prisma.Decimal(variant.packageSize ?? 1).mul(change.quantity);
        if (lockedStock.quantity.sub(lockedStock.reservedQuantity).lessThan(requiredStock)) {
          throw { status: 409, code: "INVOICE_PRODUCT_OUT_OF_STOCK", message: "There is not enough available stock to add this product." };
        }
        const unitPriceCents = cents(stock.vendorProduct.sellingPrice);
        const amountCents = unitPriceCents * change.quantity;
        if (!Number.isSafeInteger(amountCents)) {
          throw { status: 400, code: "INVALID_INVOICE_ITEM_AMOUNT", message: "The product amount exceeds the supported invoice limit." };
        }
        const lineDiscountCents = discountCentsForLine(amountCents, change.discountAmount, change.discountPercent);
        if (lineDiscountCents > 0 && !canChangePrice) {
          throw { status: 403, code: "PERMISSION_DENIED", message: "You do not have permission to apply invoice discounts." };
        }
        const image = variant.images.find(({ isPrimary }) => isPrimary)
          ?? variant.images[0]
          ?? variant.product.images.find(({ variantId, isPrimary }) => variantId === null && isPrimary)
          ?? variant.product.images[0];
        const staff = change.staffId
          ? await tx.salonStaff.findFirst({
            where: { id: change.staffId, salonId: invoice.branchId ?? invoice.salonId, isActive: true },
            include: { user: { select: { firstName: true, lastName: true } } },
          })
          : null;
        if (change.staffId && !staff) {
          throw { status: 400, code: "INVALID_INVOICE_STAFF", message: "The selected staff member is inactive or outside this branch." };
        }
        const item = await tx.billingInvoiceItem.create({
          data: {
            invoiceId,
            itemType: "PRODUCT",
            productId: variant.id,
            sku: variant.sku,
            unit: variant.stockUnit ?? variant.customUnitName ?? null,
            barcode: variant.barcode,
            source: "REVISION",
            serviceName: variant.product.name,
            serviceCategory: variant.product.category?.name ?? null,
            imageUrl: image?.url ?? null,
            staffId: staff?.id ?? null,
            staffName: staff ? `${staff.user.firstName} ${staff.user.lastName ?? ""}`.trim() : null,
            quantity: change.quantity,
            unitPrice: fromCents(unitPriceCents),
            amount: fromCents(amountCents),
            discountAmount: fromCents(lineDiscountCents),
          },
        });
        if (current.status === BillingInvoiceStatus.ISSUED) {
          await adjustInvoiceProductStock(tx, current, item.id, variant.id, change.quantity, actor.userId, nextRevisionNumber);
        }
        subtotalCents += amountCents;
        discountCents += lineDiscountCents;
        continue;
      }

      const item = current.items.find(({ id }) => id === change.itemId);
      if (!item) throw { status: 404, code: "INVOICE_ITEM_NOT_FOUND", message: "The invoice item was not found or is already removed." };
      if (change.action === "REMOVE") {
        if (current.status === BillingInvoiceStatus.ISSUED && item.itemType === "PRODUCT" && item.productId) {
          await adjustInvoiceProductStock(tx, current, item.id, item.productId, 0, actor.userId, nextRevisionNumber);
        }
        await tx.billingInvoiceItem.update({ where: { id: item.id }, data: { status: "REMOVED" } });
        subtotalCents -= cents(item.amount);
        discountCents -= cents(item.discountAmount);
        continue;
      }

      const unitPriceCents = change.unitPrice === undefined ? cents(item.unitPrice) : cents(change.unitPrice);
      const quantity = change.quantity ?? item.quantity;
      const amountCents = unitPriceCents * quantity;
      const discountLineCents = change.discountAmount !== undefined || change.discountPercent !== undefined
        ? discountCentsForLine(amountCents, change.discountAmount, change.discountPercent)
        : cents(item.discountAmount);
      if ((change.unitPrice !== undefined || change.discountAmount !== undefined || change.discountPercent !== undefined) && !canChangePrice) {
        throw { status: 403, code: "PERMISSION_DENIED", message: "You do not have permission to change invoice prices or discounts." };
      }
      if (!Number.isSafeInteger(amountCents)) {
        throw { status: 400, code: "INVALID_INVOICE_ITEM_AMOUNT", message: "The invoice item amount exceeds the supported invoice limit." };
      }
      let staffId = item.staffId;
      let staffName = item.staffName;
      if (change.staffId !== undefined) {
        staffId = change.staffId;
        const staff = staffId
          ? await tx.salonStaff.findFirst({
            where: { id: staffId, salonId: invoice.branchId ?? invoice.salonId, isActive: true },
            include: { user: { select: { firstName: true, lastName: true } } },
          })
          : null;
        if (staffId && !staff) {
          throw { status: 400, code: "INVALID_INVOICE_STAFF", message: "The selected staff member is inactive or outside this branch." };
        }
        staffName = staff ? `${staff.user.firstName} ${staff.user.lastName ?? ""}`.trim() : null;
      }
      if (current.status === BillingInvoiceStatus.ISSUED && item.itemType === "PRODUCT" && item.productId && change.quantity !== undefined) {
        await adjustInvoiceProductStock(tx, current, item.id, item.productId, quantity, actor.userId, nextRevisionNumber);
      }
      await tx.billingInvoiceItem.update({
        where: { id: item.id },
        data: {
          quantity,
          unitPrice: fromCents(unitPriceCents),
          amount: fromCents(amountCents),
          discountAmount: fromCents(discountLineCents),
          staffId,
          staffName,
        },
      });
      subtotalCents += amountCents - cents(item.amount);
      discountCents += discountLineCents - cents(item.discountAmount);
    }

    if (subtotalCents < 0 || discountCents < 0 || discountCents > subtotalCents) {
      throw { status: 409, code: "INVALID_INVOICE_TOTAL", message: "The invoice revision would result in invalid totals." };
    }
    let billDiscountType: "AMOUNT" | "PERCENT" | null = null;
    let billDiscountValue: Prisma.Decimal | null = null;
    let billDiscountReason = current.discountReason;
    if (input.discountAmount !== undefined || input.discountPercent !== undefined) {
      if (!canChangePrice) {
        throw { status: 403, code: "PERMISSION_DENIED", message: "You do not have permission to apply invoice discounts." };
      }
      if (input.discountAmount !== undefined) {
        if (input.discountAmount === null) {
          billDiscountType = null;
          billDiscountValue = null;
          billDiscountReason = null;
        } else {
          const amountCents = cents(input.discountAmount);
          if (amountCents > 0 && !input.discountReason) {
            throw { status: 400, code: "DISCOUNT_REASON_REQUIRED", message: "A discount reason is required." };
          }
          billDiscountType = "AMOUNT";
          billDiscountValue = fromCents(amountCents);
          billDiscountReason = input.discountReason ?? null;
          const lineDiscountCents = discountCents;
          discountCents = lineDiscountCents + amountCents;
        }
      } else if (input.discountPercent !== undefined) {
        if (input.discountPercent === null) {
          billDiscountType = null;
          billDiscountValue = null;
          billDiscountReason = null;
        } else {
          if (input.discountPercent > 0 && !input.discountReason) {
            throw { status: 400, code: "DISCOUNT_REASON_REQUIRED", message: "A discount reason is required." };
          }
          const salon = await tx.salon.findUnique({ where: { id: current.salonId }, select: { maxBillDiscountPercent: true } });
          if (salon?.maxBillDiscountPercent != null && input.discountPercent > salon.maxBillDiscountPercent) {
            throw { status: 400, code: "DISCOUNT_EXCEEDS_LIMIT", message: "The discount exceeds the salon's bill discount limit." };
          }
          billDiscountType = "PERCENT";
          billDiscountValue = new Prisma.Decimal(input.discountPercent);
          billDiscountReason = input.discountReason ?? null;
          const lineDiscountCents = discountCents;
          const billDiscountCents = Math.round((subtotalCents - lineDiscountCents) * input.discountPercent / 100);
          discountCents = lineDiscountCents + billDiscountCents;
        }
      }
      if (discountCents > subtotalCents) {
        throw { status: 400, code: "DISCOUNT_EXCEEDS_TOTAL", message: "The discount cannot exceed the invoice subtotal." };
      }
    }
    const activeItems = await tx.billingInvoiceItem.findMany({
      where: { invoiceId, status: "ACTIVE" },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    let couponId = current.couponId;
    let couponCode = current.couponCode;
    let couponDiscountCents = cents(current.couponDiscount);
    let couponDiscountType = current.couponDiscountType;
    let couponDiscountValue = current.couponDiscountValue;
    let couponEligibleSubtotalCents = cents(current.couponEligibleSubtotal);
    let couponDiscountByItemCents = activeItems.map((item) => cents(item.couponDiscountAmount));
    let couponEligibleByItem = activeItems.map((item) => item.couponEligible);
    if (input.couponCode !== undefined) {
      if (current.bookingId) {
        if (!env.BILLING_BOOKING_COUPON_ENABLED && input.couponCode !== null) {
          throw { status: 409, code: "BOOKING_COUPON_LOCKED", message: "Booking coupons are linked to the booking and cannot be changed on its invoice." };
        }
        if (current.booking?.couponId
          && input.couponCode !== current.booking.coupon?.code
          && !actor.roles.includes("VENDOR")
          && !actor.roles.includes("ADMIN")
          && !actor.roles.includes("SUPER_ADMIN")) {
          throw { status: 403, code: "FORBIDDEN", message: "You do not have permission to override a booking coupon." };
        }
      }
      if (input.couponCode === null) {
        couponId = null;
        couponCode = null;
        couponDiscountType = null;
        couponDiscountValue = null;
        couponDiscountCents = 0;
        couponEligibleSubtotalCents = 0;
        couponDiscountByItemCents = activeItems.map(() => 0);
        couponEligibleByItem = activeItems.map(() => false);
        if (current.bookingId) {
          const previousRedemption = await tx.couponRedemption.findFirst({
            where: { bookingId: current.bookingId, status: { in: ["APPLIED", "REDEEMED"] } },
            orderBy: { appliedAt: "desc" },
          });
          const manualDiscount = Math.max(0, Number(current.booking?.discountAmount ?? 0) - Number(previousRedemption?.amount ?? 0));
          await tx.couponRedemption.updateMany({
            where: { bookingId: current.bookingId, status: { in: ["APPLIED", "REDEEMED"] } },
            data: { status: "CANCELLED" },
          });
          await tx.booking.update({
            where: { id: current.bookingId },
            data: {
              couponId: null,
              discountAmount: manualDiscount,
              discount: Number(current.booking?.totalAmount ?? 0) > 0
                ? manualDiscount / Number(current.booking?.totalAmount) * 100
                : 0,
            },
          });
        }
      } else {
        if (!current.customerId) {
          throw { status: 409, code: "INVOICE_CUSTOMER_REQUIRED", message: "A customer is required to apply a coupon." };
        }
        const salon = await tx.salon.findUnique({ where: { id: current.salonId }, select: { ownerId: true } });
        if (!salon) throw { status: 404, code: "SALON_NOT_FOUND", message: "Salon not found." };
        const coupon = await validateInvoiceCoupon(tx, {
          code: input.couponCode,
          customerId: current.customerId,
          salonId: current.salonId,
          branchId: current.branchId,
          vendorId: salon.ownerId,
          excludeInvoiceId: invoiceId,
          excludeBookingId: current.bookingId ?? undefined,
          items: activeItems,
        });
        couponId = coupon.id;
        couponCode = coupon.code;
        couponDiscountType = coupon.discountType;
        couponDiscountValue = money(coupon.discountValue);
        couponDiscountCents = coupon.discountCents;
        couponEligibleSubtotalCents = coupon.eligibleSubtotalCents;
        couponDiscountByItemCents = coupon.discountByItemCents;
        couponEligibleByItem = coupon.eligibleByItem;
        if (current.bookingId) {
          const previousRedemption = await tx.couponRedemption.findFirst({
            where: { bookingId: current.bookingId, status: { in: ["APPLIED", "REDEEMED"] } },
            orderBy: { appliedAt: "desc" },
          });
          const manualDiscount = Math.max(0, Number(current.booking?.discountAmount ?? 0) - Number(previousRedemption?.amount ?? 0));
          await tx.couponRedemption.updateMany({
            where: { bookingId: current.bookingId, status: { in: ["APPLIED", "REDEEMED"] } },
            data: { status: "CANCELLED" },
          });
          await tx.couponRedemption.create({
            data: {
              couponId: coupon.id,
              customerId: current.customerId!,
              bookingId: current.bookingId,
              amount: coupon.discountCents / 100,
              discountType: coupon.discountType,
              discountValue: money(coupon.discountValue),
              eligibleSubtotal: fromCents(coupon.eligibleSubtotalCents),
              status: current.status === BillingInvoiceStatus.ISSUED ? "REDEEMED" : "APPLIED",
              ...(current.status === BillingInvoiceStatus.ISSUED ? { redeemedAt: new Date() } : { redeemedAt: null }),
            },
          });
          await tx.booking.update({
            where: { id: current.bookingId },
            data: {
              couponId: coupon.id,
              discountAmount: (manualDiscount * 100 + coupon.discountCents) / 100,
              discount: Number(current.booking?.totalAmount ?? 0) > 0
                ? (manualDiscount * 100 + coupon.discountCents) / Number(current.booking?.totalAmount) : 0,
            },
          });
        }
      }
    } else if (couponId) {
      const weights = activeItems.map((item) =>
        Math.max(0, cents(item.amount) - cents(item.discountAmount)));
      const hasStoredAllocation = couponDiscountByItemCents.some((amount) => amount > 0);
      if (!hasStoredAllocation && couponDiscountCents > 0) {
        couponDiscountByItemCents = allocateAmountByWeights(couponDiscountCents, weights);
        couponEligibleByItem = activeItems.map(() => true);
      } else {
        couponDiscountByItemCents = couponDiscountByItemCents.map((amount, index) =>
          Math.min(amount, weights[index]));
        couponDiscountCents = couponDiscountByItemCents.reduce((sum, amount) => sum + amount, 0);
      }
      couponEligibleSubtotalCents = activeItems.reduce((sum, item, index) =>
        sum + (couponEligibleByItem[index] ? weights[index] : 0), 0);
    } else {
      couponDiscountCents = 0;
      couponDiscountType = null;
      couponDiscountValue = null;
      couponEligibleSubtotalCents = 0;
      couponDiscountByItemCents = activeItems.map(() => 0);
      couponEligibleByItem = activeItems.map(() => false);
    }
    for (const [index, item] of activeItems.entries()) {
      if (cents(item.couponDiscountAmount) !== couponDiscountByItemCents[index]
        || item.couponEligible !== couponEligibleByItem[index]) {
        await tx.billingInvoiceItem.update({
          where: { id: item.id },
          data: {
            couponDiscountAmount: fromCents(couponDiscountByItemCents[index]),
            couponEligible: couponEligibleByItem[index],
          },
        });
      }
    }
    const locationId = current.branchId ?? current.salonId;
    const localConfig = await tx.gSTConfiguration.findUnique({ where: { salonId: locationId } });
    const gstConfigWithoutRates = localConfig ?? (current.branchId
      ? await tx.gSTConfiguration.findUnique({ where: { salonId: current.salonId } })
      : null);
    const gstConfig = gstConfigWithoutRates
      ? {
        ...gstConfigWithoutRates,
        rates: await tx.salonGSTRate.findMany({
          where: { salonId: gstConfigWithoutRates.salonId },
          select: { category: true, gstRate: true, isActive: true },
        }),
      }
      : null;
    const configuredGst = Boolean(gstConfig?.isEnabled);
    const applyGst = input.applyGst ?? (current.taxMode === "GST" && configuredGst);
    await assertGstOverridePermission(actor, locationId, input.applyGst, configuredGst);
    const taxSettings = resolveInvoiceTaxSettings(gstConfig, applyGst, input.taxType);
    const { serviceGstRate, productGstRate } = resolveConfiguredCategoryGstRates(gstConfig, applyGst);
    const itemizedTotals = calculateItemizedInvoiceTotals({
      items: activeItems.map((item) => ({
        itemType: item.itemType,
        amountCents: cents(item.amount),
        lineDiscountCents: cents(item.discountAmount),
      })),
      discountCents,
      couponDiscountCents,
      couponDiscountByItemCents,
      couponEligibleByItem,
      serviceGstRate,
      productGstRate,
      taxType: taxSettings.taxType,
      pricingMode: taxSettings.pricingMode,
    });
    const totals = {
      taxableAmount: itemizedTotals.taxableAmount,
      cgstRate: itemizedTotals.cgstRate,
      sgstRate: itemizedTotals.sgstRate,
      igstRate: itemizedTotals.igstRate,
      cgst: itemizedTotals.cgst,
      sgst: itemizedTotals.sgst,
      igst: itemizedTotals.igst,
      totalGst: itemizedTotals.totalGst,
      grandTotal: itemizedTotals.grandTotal,
      serviceTaxableAmount: itemizedTotals.serviceTaxableAmount,
      productTaxableAmount: itemizedTotals.productTaxableAmount,
      serviceGstRate: itemizedTotals.serviceGstRate,
      productGstRate: itemizedTotals.productGstRate,
      serviceGst: itemizedTotals.serviceGst,
      productGst: itemizedTotals.productGst,
    };
    const taxCalculationSnapshot = createItemizedTaxCalculationSnapshot({
      applyGst,
      config: gstConfig,
      taxType: taxSettings.taxType,
      pricingMode: taxSettings.pricingMode,
      placeOfSupplyStateCode: taxSettings.placeOfSupplyStateCode,
      items: activeItems,
      totals: itemizedTotals,
    });
    for (const [index, item] of activeItems.entries()) {
      const lineTax = itemizedTotals.items[index];
      await tx.billingInvoiceItem.update({
        where: { id: item.id },
        data: {
          taxCategory: lineTax.taxCategory,
          gstRate: lineTax.gstRate,
          taxableAmount: lineTax.taxableAmount,
          gstAmount: lineTax.gstAmount,
          cgstAmount: lineTax.cgstAmount,
          sgstAmount: lineTax.sgstAmount,
          igstAmount: lineTax.igstAmount,
          finalAmount: lineTax.finalAmount,
        },
      });
    }
    if (cents(totals.grandTotal) < cents(current.amountPaid)) {
      throw { status: 409, code: "INVOICE_CREDIT_REQUIRED", message: "The revised total is below the amount already paid. Use the refund or customer-credit workflow before revising this invoice." };
    }
    const revised = await tx.billingInvoice.update({
      where: { id: invoiceId },
      data: {
        subtotal: fromCents(subtotalCents),
        discount: fromCents(discountCents),
        discountReason: billDiscountReason,
        discountType: billDiscountType,
        discountValue: billDiscountValue,
        couponId,
        couponCode,
        couponDiscountType,
        couponDiscountValue,
        couponEligibleSubtotal: fromCents(couponEligibleSubtotalCents),
        couponDiscount: fromCents(couponDiscountCents),
        revisionNumber: nextRevisionNumber,
        taxMode: applyGst ? "GST" : "NON_GST",
        taxType: applyGst ? taxSettings.taxType : null,
        taxPricingMode: taxSettings.pricingMode,
        placeOfSupplyStateCode: applyGst ? taxSettings.placeOfSupplyStateCode : null,
        taxCalculationSnapshot,
        ...totals,
      },
    });
    await refreshInvoicePaymentState(tx, invoiceId);
    const revisedWithItems = await tx.billingInvoice.findUniqueOrThrow({
      where: { id: invoiceId },
      include: { items: { where: { status: "ACTIVE" }, orderBy: { createdAt: "asc" } } },
    });
    const revisedSnapshot = invoiceRevisionSnapshot(revisedWithItems, revisedWithItems.items);
    await tx.billingInvoiceRevision.create({
      data: {
        invoiceId,
        revisionNumber: nextRevisionNumber,
        actorId: actor.userId,
        reason: input.reason,
        idempotencyKey,
        requestHash,
        previousTotal: current.grandTotal,
        revisedTotal: revised.grandTotal,
        previousSnapshot,
        revisedSnapshot,
      },
    });
    return revisedWithItems;
  });
  return result;
}

export async function listInvoiceRevisions(invoiceId: string, actor: BillingActor) {
  await getInvoiceOrThrow(invoiceId, actor);
  return prisma.billingInvoiceRevision.findMany({
    where: { invoiceId },
    orderBy: { revisionNumber: "desc" },
    include: { actor: { select: { id: true, firstName: true, lastName: true } } },
  });
}

export async function recommendUpsellServices(bookingId: string, actor: BillingActor) {
  await assertBillingBookingAccess(bookingId, actor, "view");
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    include: { services: { select: { id: true, serviceId: true, comboId: true } } },
  });
  if (!booking) throw { status: 404, code: "BOOKING_NOT_FOUND", message: "Booking not found." };
  const comboIds = [...new Set(booking.services.map(({ comboId }) => comboId).filter((id): id is string => Boolean(id)))];
  const comboItems = comboIds.length
    ? await prisma.comboItem.findMany({ where: { comboId: { in: comboIds } }, select: { serviceId: true } })
    : [];
  const sourceIds = [...new Set([
    ...booking.services.map(({ serviceId }) => serviceId).filter((id): id is string => Boolean(id)),
    ...comboItems.map(({ serviceId }) => serviceId),
  ])];
  if (!sourceIds.length) return [];
  const salonIds = [booking.salonId, ...(booking.branchId ? [booking.branchId] : [])];
  const alreadySelected = new Set(sourceIds);
  const scores = new Map<string, number>();
  const recommendationRows = await prisma.serviceUpsellRecommendation.findMany({
    where: { salonId: { in: salonIds }, sourceServiceId: { in: sourceIds }, isActive: true },
    select: { recommendedServiceId: true, priority: true },
  });
  for (const row of recommendationRows) {
    scores.set(row.recommendedServiceId, Math.max(scores.get(row.recommendedServiceId) ?? 0, 1000 + row.priority));
  }
  const sourceServices = await prisma.service.findMany({
    where: { id: { in: sourceIds } },
    select: { categoryId: true },
  });
  const categoryIds = [...new Set(sourceServices.map(({ categoryId }) => categoryId).filter((id): id is string => Boolean(id)))];
  const purchaseHistory = await prisma.bookingService.findMany({
    where: {
      serviceId: { notIn: [...alreadySelected] },
      booking: { customerId: booking.customerId, status: "DONE", salonId: booking.salonId },
    },
    select: { serviceId: true },
    take: 500,
    orderBy: { booking: { bookingDate: "desc" } },
  });
  const previousPurchases = new Map<string, number>();
  for (const purchase of purchaseHistory) {
    if (purchase.serviceId) previousPurchases.set(purchase.serviceId, (previousPurchases.get(purchase.serviceId) ?? 0) + 1);
  }
  for (const [serviceId, count] of previousPurchases) {
    scores.set(serviceId, (scores.get(serviceId) ?? 0) + count * 10);
  }
  const candidates = await prisma.service.findMany({
    where: {
      salonId: { in: salonIds },
      isActive: true,
      OR: [
        { id: { in: [...scores.keys()] } },
        ...(categoryIds.length ? [{ categoryId: { in: categoryIds } }] : []),
      ],
      id: { notIn: [...alreadySelected] },
    },
    include: { category: { select: { name: true } }, images: { take: 1, select: { url: true } } },
  });
  for (const candidate of candidates) scores.set(candidate.id, Math.max(scores.get(candidate.id) ?? 0, 100));
  const available = await prisma.service.findMany({
    where: { id: { in: [...scores.keys()] }, salonId: { in: salonIds }, isActive: true },
    include: { category: { select: { name: true } }, images: { take: 1, select: { url: true } } },
  });
  const mappings = await prisma.serviceInventory.findMany({
    where: {
      serviceId: { in: available.map(({ id }) => id) },
      isActive: true,
      stock: {
        salonId: booking.salonId,
        ...(booking.branchId ? { OR: [{ branchId: booking.branchId }, { branchId: null }] } : { branchId: null }),
      },
    },
    include: {
      stock: {
        include: { variant: { include: { product: { select: { name: true } } } } },
      },
    },
  });
  const sorted = available
    .map((service) => ({ service, score: scores.get(service.id) ?? 0 }))
    .filter(({ service }) => !alreadySelected.has(service.id))
    .sort((a, b) => b.score - a.score || a.service.name.localeCompare(b.service.name))
    .slice(0, 20);
  return sorted.map(({ service, score }) => {
    const applicable = new Map<string, typeof mappings[number]>();
    for (const mapping of mappings.filter(({ serviceId }) => serviceId === service.id)) {
      const productId = mapping.stock.variant.productId;
      const current = applicable.get(productId);
      if (!current || mapping.stock.branchId === booking.branchId) applicable.set(productId, mapping);
    }
    return {
      id: service.id,
      name: service.name,
      description: service.description,
      imageUrl: service.images[0]?.url ?? null,
      category: service.category?.name ?? null,
      price: service.basePrice,
      duration: service.baseDuration,
      score,
      estimatedConsumption: [...applicable.values()].map((mapping) => ({
        productName: mapping.stock.variant.product.name,
        quantity: mapping.quantityPerService.toString(),
        unit: mapping.unit,
        branchId: mapping.stock.branchId,
      })),
    };
  });
}

export async function setUpsellRecommendations(input: {
  salonId: string;
  items: Array<{ sourceServiceId: string; recommendedServiceId: string; priority: number; isActive: boolean }>;
}, actor: BillingActor) {
  const salon = await prisma.salon.findUnique({
    where: { id: input.salonId },
    select: { id: true, ownerId: true, parentId: true, parent: { select: { ownerId: true } } },
  });
  if (!salon) throw { status: 404, code: "SALON_NOT_FOUND", message: "Salon not found." };
  if (!isAdmin(actor.roles)) {
    const ownerId = salon.parent?.ownerId ?? salon.ownerId;
    const allowed = actor.roles.includes("VENDOR")
      ? ownerId === actor.userId
      : await hasSalonPermission(salon.id, actor.userId, actor.roles);
    if (!allowed) throw { status: 403, code: "SALON_ACCESS_DENIED", message: "You cannot manage recommendations for this salon." };
  }
  const serviceIds = [...new Set(input.items.flatMap((item) => [item.sourceServiceId, item.recommendedServiceId]))];
  const allowedSalonIds = salon.parentId
    ? [salon.id, salon.parentId]
    : [salon.id, ...(await prisma.salon.findMany({ where: { parentId: salon.id }, select: { id: true } })).map(({ id }) => id)];
  const validServices = await prisma.service.findMany({
    where: { id: { in: serviceIds }, salonId: { in: allowedSalonIds }, isActive: true },
    select: { id: true },
  });
  if (validServices.length !== serviceIds.length || input.items.some(({ sourceServiceId, recommendedServiceId }) => sourceServiceId === recommendedServiceId)) {
    throw { status: 400, code: "INVALID_UPSELL_SERVICE", message: "Recommendations must reference distinct services belonging to this salon or its branches." };
  }
  if (new Set(input.items.map(({ sourceServiceId, recommendedServiceId }) => `${sourceServiceId}:${recommendedServiceId}`)).size !== input.items.length) {
    throw { status: 400, code: "DUPLICATE_UPSELL_RECOMMENDATION", message: "A service pair can only be configured once." };
  }
  return prisma.$transaction(async (tx) => {
    await tx.serviceUpsellRecommendation.deleteMany({ where: { salonId: salon.id } });
    if (input.items.length) {
      await tx.serviceUpsellRecommendation.createMany({
        data: input.items.map((item) => ({ ...item, salonId: salon.id, createdById: actor.userId })),
      });
    }
    return tx.serviceUpsellRecommendation.findMany({
      where: { salonId: salon.id },
      include: { sourceService: { select: { id: true, name: true } }, recommendedService: { select: { id: true, name: true } } },
      orderBy: [{ sourceServiceId: "asc" }, { priority: "desc" }],
    });
  });
}

export async function getUpsellRecommendations(salonId: string, actor: BillingActor) {
  const salon = await prisma.salon.findUnique({
    where: { id: salonId },
    select: { id: true, ownerId: true, parentId: true, parent: { select: { ownerId: true } } },
  });
  if (!salon) throw { status: 404, code: "SALON_NOT_FOUND", message: "Salon not found." };
  if (!isAdmin(actor.roles)) {
    const ownerId = salon.parent?.ownerId ?? salon.ownerId;
    const allowed = actor.roles.includes("VENDOR")
      ? ownerId === actor.userId
      : await hasSalonPermission(salon.id, actor.userId, actor.roles);
    if (!allowed) throw { status: 403, code: "SALON_ACCESS_DENIED", message: "You cannot view recommendations for this salon." };
  }
  return prisma.serviceUpsellRecommendation.findMany({
    where: { salonId: salon.id },
    include: {
      sourceService: { select: { id: true, name: true } },
      recommendedService: { select: { id: true, name: true } },
    },
    orderBy: [{ sourceServiceId: "asc" }, { priority: "desc" }],
  });
}

export async function addUpsellServices(
  invoiceId: string,
  actor: BillingActor,
  input: { items: Array<{ serviceId: string; quantity: number; unitPrice?: number | string; discountAmount?: number | string; discountPercent?: number; staffId?: string }> },
  idempotencyKey: string,
) {
  if (!/^[\w.-]{8,120}$/.test(idempotencyKey)) {
    throw { status: 400, code: "IDEMPOTENCY_KEY_REQUIRED", message: "Provide an Idempotency-Key header between 8 and 120 characters." };
  }
  const requestHash = createHash("sha256").update(JSON.stringify(input)).digest("hex");
  const invoice = await getInvoiceOrThrow(invoiceId, actor);
  if (invoice.status !== BillingInvoiceStatus.DRAFT || invoice.source !== "BOOKING" || !invoice.bookingId) {
    throw { status: 409, code: "INVOICE_NOT_EDITABLE", message: "Upsell services can only be added to a draft booking invoice." };
  }
  const operationKeys = input.items.map((_, index) =>
    createHash("sha256").update(`${actor.userId}:${invoiceId}:${idempotencyKey}:${index}`).digest("hex"));
  const existing = await prisma.billingUpsellHistory.findMany({ where: { idempotencyKey: { in: operationKeys } } });
  if (existing.length) {
    if (existing.length !== input.items.length || existing.some((entry) => entry.requestHash !== requestHash)) {
      throw { status: 409, code: "IDEMPOTENCY_KEY_REUSED", message: "The Idempotency-Key was already used for a different request." };
    }
    return getInvoiceOrThrow(invoiceId, actor);
  }
  if (!input.items.length) return invoice;
  const booking = await prisma.booking.findUnique({
    where: { id: invoice.bookingId },
    select: {
      id: true,
      salonId: true,
      branchId: true,
      customerId: true,
      services: { select: { serviceId: true, comboId: true, status: true } },
    },
  });
  if (!booking || booking.salonId !== invoice.salonId || booking.branchId !== invoice.branchId) {
    throw { status: 409, code: "INVOICE_BOOKING_MISMATCH", message: "The invoice and booking do not belong to the same salon and branch." };
  }
  await assertBillingBookingAccess(booking.id, actor, "view");
  const locationIds = [booking.salonId, ...(booking.branchId ? [booking.branchId] : [])];
  const serviceIds = [...new Set(input.items.map(({ serviceId }) => serviceId))];
  const activeInvoiceServiceIds = new Set(invoice.items.flatMap((item) =>
    item.itemType === "SERVICE" && item.serviceId ? [item.serviceId] : []));
  const activeBookingServices = booking.services.filter(({ status }) => status !== "CANCELLED");
  const comboServiceIds = [...new Set(activeBookingServices.map(({ comboId }) => comboId).filter((id): id is string => Boolean(id)))];
  const existingComboItems = comboServiceIds.length
    ? await prisma.comboItem.findMany({ where: { comboId: { in: comboServiceIds } }, select: { serviceId: true } })
    : [];
  const alreadyBookedServiceIds = new Set([
    ...activeBookingServices.map(({ serviceId }) => serviceId).filter((id): id is string => Boolean(id)),
    ...existingComboItems.map(({ serviceId }) => serviceId),
  ]);
  if (serviceIds.length !== input.items.length
    || input.items.some(({ serviceId }) =>
      alreadyBookedServiceIds.has(serviceId) || activeInvoiceServiceIds.has(serviceId))) {
    throw { status: 409, code: "DUPLICATE_UPSELL_SERVICE", message: "A service already on the booking cannot be added again as an upsell." };
  }
  const services = await prisma.service.findMany({
    where: { id: { in: serviceIds }, salonId: { in: locationIds }, isActive: true },
    include: { category: { select: { name: true } }, images: true },
  });
  if (services.length !== serviceIds.length) {
    throw { status: 400, code: "INVALID_UPSELL_SERVICE", message: "Every selected service must be active and available at this salon or branch." };
  }
  const permissions = isAdmin(actor.roles) ? [] : await getEffectivePermissions(actor.userId, booking.branchId ?? booking.salonId);
  const serviceById = new Map(services.map((service) => [service.id, service]));
  for (const item of input.items) {
    const service = serviceById.get(item.serviceId)!;
    if (item.unitPrice !== undefined && cents(item.unitPrice) !== cents(service.basePrice)
      && !isAdmin(actor.roles) && !permissions.includes("billing.discount.apply")) {
      throw { status: 403, code: "PERMISSION_DENIED", message: "You do not have permission to change service prices." };
    }
    if ((Number(item.discountAmount ?? 0) > 0 || Number(item.discountPercent ?? 0) > 0)
      && !isAdmin(actor.roles) && !permissions.includes("billing.discount.apply")) {
      throw { status: 403, code: "PERMISSION_DENIED", message: "You do not have permission to discount upsell services." };
    }
    if (item.staffId) {
      const staff = await prisma.salonStaff.findUnique({ where: { id: item.staffId }, select: { id: true, salonId: true, isActive: true, user: { select: { firstName: true, lastName: true } } } });
      if (!staff?.isActive || !locationIds.includes(staff.salonId)) {
        throw { status: 400, code: "INVALID_UPSELL_STAFF", message: "The selected staff member is not active at this salon or branch." };
      }
    }
  }
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "BillingInvoice" WHERE "id" = ${invoiceId} FOR UPDATE`);
    const committed = await tx.billingUpsellHistory.findMany({ where: { idempotencyKey: { in: operationKeys } } });
    if (committed.length) {
      if (committed.length !== input.items.length || committed.some((entry) => entry.requestHash !== requestHash)) {
        throw { status: 409, code: "IDEMPOTENCY_KEY_REUSED", message: "The Idempotency-Key was already used for a different request." };
      }
      return tx.billingInvoice.findUniqueOrThrow({
        where: { id: invoiceId },
        include: { items: { where: { status: "ACTIVE" }, orderBy: { createdAt: "asc" } } },
      });
    }
    const current = await tx.billingInvoice.findUnique({
      where: { id: invoiceId },
      include: { items: { where: { status: "ACTIVE" } } },
    });
    if (!current || current.status !== BillingInvoiceStatus.DRAFT) {
      throw { status: 409, code: "INVOICE_FINALIZED", message: "Only draft invoices can be changed." };
    }
    let addedSubtotalCents = 0;
    let addedDiscountCents = 0;
    for (const [index, item] of input.items.entries()) {
      const service = serviceById.get(item.serviceId)!;
      const unitPriceCents = cents(item.unitPrice ?? service.basePrice);
      const amountCents = unitPriceCents * item.quantity;
      if (!Number.isSafeInteger(amountCents)) {
        throw { status: 400, code: "INVALID_UPSELL_AMOUNT", message: "The service amount exceeds the supported invoice limit." };
      }
      const discountCents = discountCentsForLine(amountCents, item.discountAmount, item.discountPercent);
      const staff = item.staffId
        ? await tx.salonStaff.findUnique({ where: { id: item.staffId }, include: { user: { select: { firstName: true, lastName: true } } } })
        : null;
      const invoiceItem = await tx.billingInvoiceItem.create({
        data: {
          invoiceId,
          itemType: "SERVICE",
          serviceId: service.id,
          source: "UPSELL",
          status: "ACTIVE",
          serviceName: service.name,
          serviceCategory: service.category?.name ?? null,
          imageUrl: service.images[0]?.url ?? null,
          staffName: staff ? `${staff.user.firstName} ${staff.user.lastName ?? ""}`.trim() : null,
          quantity: item.quantity,
          unitPrice: fromCents(unitPriceCents),
          amount: fromCents(amountCents),
          discountAmount: fromCents(discountCents),
        },
      });
      await tx.billingUpsellHistory.create({
        data: {
          salonId: current.salonId,
          invoiceId,
          itemId: invoiceItem.id,
          serviceId: service.id,
          action: "ADD",
          quantity: item.quantity,
          unitPrice: fromCents(unitPriceCents),
          discountAmount: fromCents(discountCents),
          idempotencyKey: operationKeys[index],
          requestHash,
          actorId: actor.userId,
        },
      });
      addedSubtotalCents += amountCents;
      addedDiscountCents += discountCents;
    }
    const totals = calculateInvoiceTotals({
      subtotalCents: cents(current.subtotal) + addedSubtotalCents,
      discountCents: cents(current.discount) + addedDiscountCents,
      couponDiscountCents: cents(current.couponDiscount),
      cgstRate: Number(current.cgstRate),
      sgstRate: Number(current.sgstRate),
      igstRate: Number(current.igstRate),
      taxType: Number(current.igstRate) > 0 ? "IGST" : "CGST_SGST",
      pricingMode: current.taxPricingMode === "INCLUSIVE" ? "INCLUSIVE" : "EXCLUSIVE",
    });
    await tx.billingInvoice.update({
      where: { id: invoiceId },
      data: { subtotal: fromCents(cents(current.subtotal) + addedSubtotalCents), discount: fromCents(cents(current.discount) + addedDiscountCents), ...totals },
    });
    await refreshInvoicePaymentState(tx, invoiceId);
    return tx.billingInvoice.findUniqueOrThrow({
      where: { id: invoiceId },
      include: { items: { where: { status: "ACTIVE" }, orderBy: { createdAt: "asc" } } },
    });
  });
}

export async function removeUpsellService(
  invoiceId: string,
  itemId: string,
  actor: BillingActor,
  idempotencyKey: string,
) {
  if (!/^[\w.-]{8,120}$/.test(idempotencyKey)) {
    throw { status: 400, code: "IDEMPOTENCY_KEY_REQUIRED", message: "Provide an Idempotency-Key header between 8 and 120 characters." };
  }
  const invoice = await getInvoiceOrThrow(invoiceId, actor);
  if (invoice.status !== BillingInvoiceStatus.DRAFT || !invoice.bookingId) {
    throw { status: 409, code: "INVOICE_NOT_EDITABLE", message: "Upsell services can only be removed from a draft booking invoice." };
  }
  const requestHash = createHash("sha256").update(`${invoiceId}:${itemId}:REMOVE`).digest("hex");
  const operationKey = createHash("sha256").update(`${actor.userId}:${invoiceId}:${idempotencyKey}:${itemId}:REMOVE`).digest("hex");
  const previous = await prisma.billingUpsellHistory.findUnique({ where: { idempotencyKey: operationKey } });
  if (previous) {
    if (previous.requestHash !== requestHash) throw { status: 409, code: "IDEMPOTENCY_KEY_REUSED", message: "The Idempotency-Key was already used for another request." };
    return getInvoiceOrThrow(invoiceId, actor);
  }
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "BillingInvoice" WHERE "id" = ${invoiceId} FOR UPDATE`);
    const committed = await tx.billingUpsellHistory.findUnique({ where: { idempotencyKey: operationKey } });
    if (committed) {
      if (committed.requestHash !== requestHash) throw { status: 409, code: "IDEMPOTENCY_KEY_REUSED", message: "The Idempotency-Key was already used for another request." };
      return tx.billingInvoice.findUniqueOrThrow({
        where: { id: invoiceId },
        include: { items: { where: { status: "ACTIVE" }, orderBy: { createdAt: "asc" } } },
      });
    }
    const current = await tx.billingInvoice.findUnique({ where: { id: invoiceId } });
    const item = await tx.billingInvoiceItem.findFirst({
      where: { id: itemId, invoiceId, source: "UPSELL", status: "ACTIVE" },
    });
    if (!current || current.status !== BillingInvoiceStatus.DRAFT) {
      throw { status: 409, code: "INVOICE_FINALIZED", message: "Only draft invoices can be changed." };
    }
    if (!item || !item.serviceId) throw { status: 404, code: "UPSELL_ITEM_NOT_FOUND", message: "Active upsell service not found on this invoice." };
    const subtotalCents = cents(current.subtotal) - cents(item.amount);
    const discountCents = cents(current.discount) - cents(item.discountAmount);
    const totals = calculateInvoiceTotals({
      subtotalCents,
      discountCents,
      couponDiscountCents: cents(current.couponDiscount),
      cgstRate: Number(current.cgstRate),
      sgstRate: Number(current.sgstRate),
      igstRate: Number(current.igstRate),
      taxType: Number(current.igstRate) > 0 ? "IGST" : "CGST_SGST",
      pricingMode: current.taxPricingMode === "INCLUSIVE" ? "INCLUSIVE" : "EXCLUSIVE",
    });
    await tx.billingInvoiceItem.update({ where: { id: item.id }, data: { status: "REMOVED" } });
    if (item.bookingServiceId) {
      await tx.bookingService.updateMany({
        where: { id: item.bookingServiceId, status: { not: "COMPLETED" } },
        data: { status: "CANCELLED" },
      });
    }
    await tx.billingUpsellHistory.create({
      data: {
        salonId: current.salonId,
        invoiceId,
        itemId: item.id,
        serviceId: item.serviceId,
        action: "REMOVE",
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        discountAmount: item.discountAmount,
        idempotencyKey: operationKey,
        requestHash,
        actorId: actor.userId,
      },
    });
    await tx.billingInvoice.update({
      where: { id: invoiceId },
      data: { subtotal: fromCents(subtotalCents), discount: fromCents(discountCents), ...totals },
    });
    await refreshInvoicePaymentState(tx, invoiceId);
    return tx.billingInvoice.findUniqueOrThrow({
      where: { id: invoiceId },
      include: { items: { where: { status: "ACTIVE" }, orderBy: { createdAt: "asc" } } },
    });
  });
}

export async function getUpsellHistory(invoiceId: string, actor: BillingActor, limit: number) {
  await getInvoiceOrThrow(invoiceId, actor);
  return prisma.billingUpsellHistory.findMany({
    where: { invoiceId },
    orderBy: { createdAt: "desc" },
    take: limit,
    include: {
      service: { select: { id: true, name: true } },
      item: { select: { serviceName: true, status: true } },
      actor: { select: { id: true, firstName: true, lastName: true } },
    },
  });
}

export async function updateInvoice(id: string, actor: BillingActor, input: {
  customerAddress?: string | null;
  notes?: string | null;
  status?: BillingInvoiceStatus;
}) {
  const invoice = await getInvoiceOrThrow(id, actor);
  if (input.status === BillingInvoiceStatus.CANCELLED && Number(invoice.amountPaid) > 0) {
    throw { status: 409, code: "INVOICE_HAS_PAYMENTS", message: "An invoice with recorded payments cannot be cancelled." };
  }
  const canCancelIssuedInvoice = input.status === BillingInvoiceStatus.CANCELLED
    && invoice.status === BillingInvoiceStatus.ISSUED;
  if (invoice.status !== BillingInvoiceStatus.DRAFT && !canCancelIssuedInvoice) {
    throw { status: 409, code: "INVOICE_FINALIZED", message: "Only draft invoices can be edited." };
  }
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "BillingInvoice" WHERE "id" = ${id} FOR UPDATE`);
    const currentInvoice = await tx.billingInvoice.findUnique({
      where: { id },
      include: { items: { where: { status: "ACTIVE" } } },
    });
    if (!currentInvoice || currentInvoice.status === BillingInvoiceStatus.CANCELLED) {
      throw { status: 409, code: "INVOICE_NOT_EDITABLE", message: "The invoice is no longer editable." };
    }
    if (input.status === BillingInvoiceStatus.ISSUED && currentInvoice.status === BillingInvoiceStatus.DRAFT) {
      await assertInvoiceCouponUsageAvailable(
        tx,
        id,
        currentInvoice.couponId,
        currentInvoice.customerId,
      );
      for (const item of currentInvoice.items) {
        if (item.itemType === "PRODUCT" && item.productId) {
          await adjustInvoiceProductStock(tx, currentInvoice, item.id, item.productId, item.quantity, actor.userId, 0);
        }
      }
    }
    if (input.status === BillingInvoiceStatus.CANCELLED) {
      for (const item of currentInvoice.items) {
        if (item.itemType === "PRODUCT" && item.productId) {
          await adjustInvoiceProductStock(tx, currentInvoice, item.id, item.productId, 0, actor.userId, currentInvoice.revisionNumber + 1);
        }
      }
    }
    const updated = await tx.billingInvoice.update({
      where: { id },
      data: {
        ...(input.customerAddress !== undefined ? { customerAddress: input.customerAddress } : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
      },
    });
    if (input.status === BillingInvoiceStatus.CANCELLED) await refreshInvoicePaymentState(tx, id);
    return updated;
  });
}

export async function recordInvoicePayment(id: string, actor: BillingActor, input: {
  amount: number | string;
  method: PaymentMethod;
  paymentMode?: "MANUAL";
  transactionId?: string;
  referenceNumber?: string;
  notes?: string;
  receivedAt?: string;
  idempotencyKey?: string;
}) {
  const invoice = await getInvoiceOrThrow(id, actor);
  if (input.method === PaymentMethod.RAZORPAY) {
    throw { status: 422, code: "USE_BOOKING_GATEWAY_PAYMENT", message: "Create Razorpay payments through the existing booking payment flow." };
  }
  const amountText = String(input.amount);
  if (!/^\d+(\.\d{1,2})?$/.test(amountText)) {
    throw { status: 400, code: "INVALID_PAYMENT_AMOUNT", message: "Payment amount must have at most two decimal places." };
  }
  const amount = money(amountText);
  const amountCents = cents(amount);
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) {
    throw { status: 400, code: "INVALID_PAYMENT_AMOUNT", message: "Payment amount must be positive and have at most two decimal places." };
  }
  const referenceNumber = input.referenceNumber ?? input.transactionId;
  const idempotencyKey = input.idempotencyKey
    ? createHash("sha256").update(`${actor.userId}:${id}:${input.idempotencyKey}`).digest("hex")
    : undefined;

  const payment = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "BillingInvoice" WHERE "id" = ${id} FOR UPDATE`);
    if (idempotencyKey) {
      const previous = await tx.payment.findUnique({ where: { idempotencyKey } });
      if (previous) {
        const sameRequest = previous.invoiceId === id
          && cents(previous.amount) === amountCents
          && previous.method === input.method
          && previous.referenceNumber === (referenceNumber ?? null)
          && previous.notes === (input.notes ?? null);
        if (!sameRequest) {
          throw { status: 409, code: "IDEMPOTENCY_KEY_REUSED", message: "This idempotency key was already used for a different payment." };
        }
        return tx.payment.findUniqueOrThrow({
          where: { id: previous.id },
          include: { confirmedBy: { select: { id: true, firstName: true, lastName: true } } },
        });
      }
    }
    const currentInvoice = await tx.billingInvoice.findUnique({
      where: { id },
      select: {
        id: true,
        bookingId: true,
        salonId: true,
        branchId: true,
        customerId: true,
        couponId: true,
        grandTotal: true,
        balanceDue: true,
        status: true,
        items: { where: { status: "ACTIVE", itemType: "PRODUCT" }, select: { id: true, productId: true, quantity: true } },
      },
    });
    if (!currentInvoice || currentInvoice.status === BillingInvoiceStatus.CANCELLED) {
      throw { status: 409, code: "INVOICE_NOT_PAYABLE", message: "A cancelled invoice cannot receive payment." };
    }
    const amountValue = Number(amount.toFixed(2));
    if (amountValue > Number(currentInvoice.balanceDue)) {
      throw { status: 409, code: "PAYMENT_EXCEEDS_BALANCE", message: "Payment exceeds the outstanding invoice balance." };
    }
    if (currentInvoice.status === BillingInvoiceStatus.DRAFT) {
      await assertInvoiceCouponUsageAvailable(
        tx,
        id,
        currentInvoice.couponId,
        currentInvoice.customerId,
      );
    }
    if (referenceNumber) {
      const duplicateReference = await tx.payment.findFirst({
        where: {
          method: input.method,
          status: PaymentStatus.COMPLETED,
          AND: [
            { OR: [{ transactionId: referenceNumber }, { referenceNumber }] },
            { OR: [{ invoiceId: id }, ...(currentInvoice.bookingId ? [{ bookingId: currentInvoice.bookingId }] : [])] },
          ],
        },
        select: { id: true },
      });
      if (duplicateReference) {
        throw { status: 409, code: "PAYMENT_REFERENCE_ALREADY_RECORDED", message: "This payment reference is already recorded against the invoice." };
      }
    }
    const created = await tx.payment.create({
      data: {
        bookingId: currentInvoice.bookingId,
        invoiceId: id,
        amount: amountValue,
        method: input.method,
        paymentMode: BillingPaymentMode.MANUAL,
        status: PaymentStatus.COMPLETED,
        completedAt: input.receivedAt ? new Date(input.receivedAt) : new Date(),
        transactionId: referenceNumber,
        referenceNumber,
        notes: input.notes,
        confirmedById: actor.userId,
        ...(idempotencyKey ? { idempotencyKey } : {}),
      },
    });
    if (currentInvoice.status === BillingInvoiceStatus.DRAFT) {
      for (const item of currentInvoice.items) {
        if (item.productId) {
          await adjustInvoiceProductStock(tx, currentInvoice, item.id, item.productId, item.quantity, actor.userId, 0);
        }
      }
      await tx.billingInvoice.update({ where: { id }, data: { status: BillingInvoiceStatus.ISSUED } });
    }
    await refreshInvoicePaymentState(tx, id);
    return tx.payment.findUniqueOrThrow({
      where: { id: created.id },
      include: { confirmedBy: { select: { id: true, firstName: true, lastName: true } } },
    });
  });
  return payment;
}

export async function listInvoicePayments(id: string, actor: BillingActor, page: number, limit: number) {
  const invoice = await getInvoiceOrThrow(id, actor);
  const where: Prisma.PaymentWhereInput = {
    OR: [{ invoiceId: id }, ...(invoice.bookingId ? [{ bookingId: invoice.bookingId }] : [])],
  };
  const [total, items] = await Promise.all([
    prisma.payment.count({ where }),
    prisma.payment.findMany({
      where,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      skip: (page - 1) * limit,
      take: limit,
      include: {
        refunds: { orderBy: { createdAt: "asc" } },
        confirmedBy: { select: { id: true, firstName: true, lastName: true } },
      },
    }),
  ]);
  return { items, pagination: { page, limit, total, totalPages: Math.ceil(total / limit), hasNextPage: page * limit < total } };
}

export async function refundInvoicePayment(id: string, actor: BillingActor, input: {
  paymentId: string;
  amount?: number | string;
  reason: string;
  idempotencyKey: string;
}) {
  const invoice = await getInvoiceOrThrow(id, actor);
  const payment = await prisma.payment.findFirst({
    where: {
      id: input.paymentId,
      OR: [{ invoiceId: id }, ...(invoice.bookingId ? [{ bookingId: invoice.bookingId }] : [])],
    },
    select: {
      id: true,
      method: true,
      paymentMode: true,
      amount: true,
      refunds: { select: { amount: true, status: true } },
    },
  });
  if (!payment) throw { status: 404, code: "PAYMENT_NOT_FOUND", message: "Payment not found for this invoice." };
  if (payment.paymentMode === BillingPaymentMode.ONLINE && payment.method !== PaymentMethod.RAZORPAY) {
    throw { status: 422, code: "ONLINE_REFUND_UNSUPPORTED", message: "Use the configured online gateway to reverse this payment." };
  }
  if (payment.method !== PaymentMethod.RAZORPAY) {
    const idempotencyKey = createHash("sha256")
      .update(`${actor.userId}:${id}:${input.paymentId}:${input.idempotencyKey}`)
      .digest("hex");
    return prisma.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "BillingInvoice" WHERE "id" = ${id} FOR UPDATE`);
      const previous = await tx.paymentRefund.findUnique({ where: { idempotencyKey } });
      if (previous) {
        const sameRequest = previous.paymentId === input.paymentId
          && previous.reason === input.reason
          && (input.amount === undefined || cents(previous.amount) === cents(input.amount));
        if (!sameRequest) {
          throw { status: 409, code: "IDEMPOTENCY_KEY_REUSED", message: "This idempotency key was already used for a different reversal." };
        }
        return previous;
      }
      const currentPayment = await tx.payment.findFirst({
        where: {
          id: input.paymentId,
          OR: [{ invoiceId: id }, ...(invoice.bookingId ? [{ bookingId: invoice.bookingId }] : [])],
        },
        include: { refunds: { where: { status: "PROCESSED" }, select: { amount: true } } },
      });
      if (!currentPayment || (currentPayment.status !== PaymentStatus.COMPLETED && currentPayment.status !== PaymentStatus.REFUNDED)) {
        throw { status: 409, code: "PAYMENT_NOT_REFUNDABLE", message: "Only completed manual payments can be reversed." };
      }
      const alreadyRefundedCents = currentPayment.refunds.reduce((sum, refund) => sum + cents(refund.amount), 0);
      const refundableCents = Math.max(0, cents(currentPayment.amount) - alreadyRefundedCents);
      const refundCents = input.amount === undefined ? refundableCents : cents(input.amount);
      if (!Number.isSafeInteger(refundCents) || refundCents <= 0 || refundCents > refundableCents) {
        throw { status: 409, code: "INVALID_REFUND_AMOUNT", message: "Refund amount must be positive and cannot exceed the remaining refundable payment." };
      }
      const invoicePayments = await tx.payment.findMany({
        where: { OR: [{ invoiceId: id }, ...(invoice.bookingId ? [{ bookingId: invoice.bookingId }] : [])] },
        select: { id: true },
      });
      const invoiceRefunds = await tx.paymentRefund.aggregate({
        where: { paymentId: { in: invoicePayments.map(({ id: paymentId }) => paymentId) }, status: { not: "FAILED" } },
        _sum: { amount: true },
      });
      if (cents(invoiceRefunds._sum.amount ?? 0) + refundCents > cents(invoice.grandTotal)) {
        throw { status: 409, code: "REFUND_EXCEEDS_INVOICE", message: "Total refunds cannot exceed the original invoice amount." };
      }
      const taxBreakdown = calculateRefundTaxBreakdown(invoice, refundCents);
      const refund = await tx.paymentRefund.create({
        data: {
          paymentId: currentPayment.id,
          amount: fromCents(refundCents),
          ...taxBreakdown,
          reason: input.reason,
          status: "PROCESSED",
          idempotencyKey,
          createdById: actor.userId,
          processedAt: new Date(),
        },
      });
      if (refundCents === refundableCents) {
        await tx.payment.update({ where: { id: currentPayment.id }, data: { status: PaymentStatus.REFUNDED } });
      }
      await refreshInvoicePaymentState(tx, id);
      return refund;
    });
  }
  const result = await createRazorpayRefund({
    paymentReference: payment.id,
    invoiceId: id,
    invoiceTotal: Number(invoice.grandTotal),
    ...(input.amount !== undefined ? { amount: Number(input.amount) } : {}),
    reason: input.reason,
    idempotencyKey: input.idempotencyKey,
    actorId: actor.userId,
    taxBreakdown: calculateRefundTaxBreakdown(
      invoice,
      cents(input.amount ?? Math.max(0, Number(payment.amount) - payment.refunds
        .filter((refund) => refund.status !== "FAILED")
        .reduce((sum, refund) => sum + Number(refund.amount), 0))),
    ),
  });
  await prisma.$transaction((tx) => refreshInvoicePaymentState(tx, id));
  return result;
}

export async function createInvoiceCreditNote(id: string, actor: BillingActor, input: {
  amount?: number | string;
  reason: string;
  items?: Array<{ invoiceItemId: string; quantity: number }>;
  idempotencyKey: string;
}) {
  const invoice = await getInvoiceOrThrow(id, actor);
  if (invoice.status !== BillingInvoiceStatus.ISSUED) {
    throw { status: 409, code: "INVOICE_NOT_ISSUED", message: "Credit notes can only be issued against finalized invoices." };
  }
  const idempotencyKey = createHash("sha256")
    .update(`${actor.userId}:${id}:credit-note:${input.idempotencyKey}`)
    .digest("hex");
  const requestHash = createHash("sha256").update(JSON.stringify(input)).digest("hex");

  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "BillingInvoice" WHERE "id" = ${id} FOR UPDATE`);
    const previous = await tx.billingCreditNote.findUnique({ where: { idempotencyKey } });
    if (previous) {
      if (previous.requestHash !== requestHash) {
        throw { status: 409, code: "IDEMPOTENCY_KEY_REUSED", message: "This idempotency key was already used for a different credit note." };
      }
      return previous;
    }

    const current = await tx.billingInvoice.findUnique({
      where: { id },
      include: { items: { where: { status: "ACTIVE" }, orderBy: { createdAt: "asc" } } },
    });
    if (!current || current.status !== BillingInvoiceStatus.ISSUED) {
      throw { status: 409, code: "INVOICE_NOT_ISSUED", message: "Credit notes can only be issued against finalized invoices." };
    }
    const priorNotes = await tx.billingCreditNote.findMany({
      where: { invoiceId: id },
      select: { amount: true, itemSnapshot: true },
    });
    const priorItemQuantities = new Map<string, number>();
    for (const note of priorNotes) {
      if (!Array.isArray(note.itemSnapshot)) continue;
      for (const entry of note.itemSnapshot) {
        if (typeof entry !== "object" || entry === null || !("invoiceItemId" in entry) || !("quantity" in entry)) continue;
        const invoiceItemId = entry.invoiceItemId;
        const quantity = entry.quantity;
        if (typeof invoiceItemId === "string" && typeof quantity === "number") {
          priorItemQuantities.set(invoiceItemId, (priorItemQuantities.get(invoiceItemId) ?? 0) + quantity);
        }
      }
    }

    let derivedAmountCents: number | undefined;
    let itemSnapshot: Array<Record<string, string | number>> | undefined;
    if (input.items?.length) {
      const byId = new Map(current.items.map((item) => [item.id, item]));
      let selectedNetCents = 0;
      itemSnapshot = input.items.map(({ invoiceItemId, quantity }) => {
        const item = byId.get(invoiceItemId);
        if (!item) {
          throw { status: 400, code: "INVALID_CREDIT_NOTE_ITEM", message: "Each credited item must be an active item on this invoice." };
        }
        const previouslyCredited = priorItemQuantities.get(item.id) ?? 0;
        if (previouslyCredited + quantity > item.quantity) {
          throw { status: 409, code: "CREDIT_NOTE_QUANTITY_EXCEEDED", message: "Credited item quantity cannot exceed the original invoice quantity." };
        }
        const itemNetCents = cents(item.amount) - cents(item.discountAmount);
        selectedNetCents += Math.round(itemNetCents * quantity / item.quantity);
        return {
          invoiceItemId: item.id,
          serviceName: item.serviceName,
          itemType: item.itemType,
          sku: item.sku ?? "",
          quantity,
          originalQuantity: item.quantity,
          unitPrice: item.unitPrice.toString(),
          amount: item.amount.toString(),
          discountAmount: item.discountAmount.toString(),
        };
      });
      const lineNetCents = current.items.reduce((sum, item) => sum + cents(item.amount) - cents(item.discountAmount), 0);
      const discountedSubtotalCents = cents(current.subtotal) - cents(current.discount) - cents(current.couponDiscount);
      if (lineNetCents <= 0 || discountedSubtotalCents < 0) {
        throw { status: 409, code: "INVALID_CREDIT_NOTE_TOTAL", message: "The invoice has no remaining taxable line value to credit." };
      }
      const selectedDiscountedBaseCents = Math.round(selectedNetCents * discountedSubtotalCents / lineNetCents);
      derivedAmountCents = Math.round(selectedDiscountedBaseCents * cents(current.grandTotal) / Math.max(1, discountedSubtotalCents));
    }

    const requestedAmountCents = input.amount === undefined ? derivedAmountCents : cents(input.amount);
    if (requestedAmountCents === undefined || !Number.isSafeInteger(requestedAmountCents) || requestedAmountCents <= 0) {
      throw { status: 400, code: "CREDIT_NOTE_AMOUNT_REQUIRED", message: "Provide a credit amount or credited invoice items." };
    }
    if (derivedAmountCents !== undefined && requestedAmountCents !== derivedAmountCents) {
      throw { status: 409, code: "CREDIT_NOTE_AMOUNT_MISMATCH", message: "The credit amount must match the selected invoice items and quantities." };
    }
    const alreadyCreditedCents = priorNotes.reduce((sum, note) => sum + cents(note.amount), 0);
    if (requestedAmountCents > cents(current.grandTotal) - alreadyCreditedCents) {
      throw { status: 409, code: "CREDIT_NOTE_EXCEEDS_BALANCE", message: "Credit notes cannot exceed the remaining invoice amount." };
    }
    const tax = calculateRefundTaxBreakdown(current, requestedAmountCents);
    const noteCount = await tx.billingCreditNote.count({ where: { invoiceId: id } });
    const creditNoteNumber = `${current.invoiceNumber}-CN-${String(noteCount + 1).padStart(3, "0")}`;
    return tx.billingCreditNote.create({
      data: {
        invoiceId: id,
        creditNoteNumber,
        originalInvoiceNumber: current.invoiceNumber,
        reason: input.reason,
        taxMode: current.taxMode,
        amount: fromCents(requestedAmountCents),
        taxableAmount: tax.taxableAmount,
        cgst: tax.cgstAdjustment,
        sgst: tax.sgstAdjustment,
        igst: tax.igstAdjustment,
        totalGst: tax.totalTaxAdjustment,
        ...(itemSnapshot ? { itemSnapshot } : {}),
        idempotencyKey,
        requestHash,
        createdById: actor.userId,
      },
    });
  });
}

export async function billingSummary(actor: BillingActor, query: BillingReportQuery) {
  const where = filteredWhere(await baseInvoiceScope(actor), query);
  const [count, totals, outstandingCount] = await Promise.all([
    prisma.billingInvoice.count({ where }),
    prisma.billingInvoice.aggregate({
      where,
      _sum: { subtotal: true, discount: true, totalGst: true, grandTotal: true, amountPaid: true, balanceDue: true },
    }),
    prisma.billingInvoice.count({ where: { AND: [where, { balanceDue: { gt: 0 } }, { status: { not: "CANCELLED" } }] } }),
  ]);
  return { count, outstandingCount, totals: totals._sum };
}

export async function billingRevenue(actor: BillingActor, query: BillingReportQuery) {
  const where = filteredWhere(await baseInvoiceScope(actor), query);
  const result = await prisma.billingInvoice.aggregate({
    where: { AND: [where, { status: "ISSUED" }] },
    _sum: { grandTotal: true, amountPaid: true, balanceDue: true, totalGst: true },
    _count: { _all: true },
  });
  return { invoices: result._count._all, revenue: result._sum.grandTotal, collected: result._sum.amountPaid, outstanding: result._sum.balanceDue, tax: result._sum.totalGst };
}

export async function billingAnalyticsReport(actor: BillingActor, query: BillingReportQuery) {
  const where = filteredWhere(await baseInvoiceScope(actor), query);
  const issuedWhere: Prisma.BillingInvoiceWhereInput = { AND: [where, { status: BillingInvoiceStatus.ISSUED }] };
  const [invoices, payments, refunds, itemTotals] = await Promise.all([
    prisma.billingInvoice.aggregate({
      where: issuedWhere,
      _sum: { subtotal: true, discount: true, totalGst: true, grandTotal: true, balanceDue: true },
      _count: { _all: true },
    }),
    prisma.payment.groupBy({
      by: ["method"],
      where: { invoice: { is: issuedWhere }, status: PaymentStatus.COMPLETED },
      _sum: { amount: true },
      _count: { _all: true },
    }),
    prisma.paymentRefund.aggregate({
      where: { payment: { invoice: { is: issuedWhere } }, status: "PROCESSED" },
      _sum: { amount: true },
    }),
    prisma.billingInvoiceItem.groupBy({
      by: ["itemType"],
      where: { invoice: { is: issuedWhere }, status: "ACTIVE" },
      _sum: { amount: true },
    }),
  ]);
  const collected = payments.reduce((total, payment) => total + Number(payment._sum.amount ?? 0), 0);
  const refunded = Number(refunds._sum.amount ?? 0);
  const itemRevenue = Object.fromEntries(itemTotals.map((item) => [item.itemType, Number(item._sum.amount ?? 0)]));
  const total = Number(invoices._sum.grandTotal ?? 0);
  return {
    invoiceCount: invoices._count._all,
    totalBillingAmount: total,
    subtotal: Number(invoices._sum.subtotal ?? 0),
    discount: Number(invoices._sum.discount ?? 0),
    gst: Number(invoices._sum.totalGst ?? 0),
    collectedAmount: collected,
    refundedAmount: refunded,
    netCollectedAmount: Math.max(0, collected - refunded),
    pendingAmount: Number(invoices._sum.balanceDue ?? 0),
    averageBillValue: invoices._count._all ? total / invoices._count._all : 0,
    paymentMethods: payments.map((payment) => ({
      method: payment.method,
      amount: Number(payment._sum.amount ?? 0),
      transactions: payment._count._all,
    })),
    itemRevenue,
  };
}

export async function billingProductSalesReport(actor: BillingActor, query: BillingReportQuery) {
  const invoiceWhere = filteredWhere(await baseInvoiceScope(actor), query);
  const productIds = query.productId || query.categoryId
    ? (await prisma.productVariant.findMany({
      where: {
        ...(query.productId ? { id: query.productId } : {}),
        ...(query.categoryId ? { product: { categoryId: query.categoryId } } : {}),
      },
      select: { id: true },
    })).map(({ id }) => id)
    : undefined;
  const where: Prisma.BillingInvoiceItemWhereInput = {
    status: "ACTIVE",
    itemType: "PRODUCT",
    ...(productIds ? { productId: { in: productIds } } : {}),
    ...(query.staffId ? { staffId: query.staffId } : {}),
    invoice: {
      is: {
        AND: [invoiceWhere, { status: BillingInvoiceStatus.ISSUED }],
      },
    },
  };
  const page = query.page ?? 1;
  const limit = query.limit ?? 20;
  const [total, items, aggregates] = await Promise.all([
    prisma.billingInvoiceItem.count({ where }),
    prisma.billingInvoiceItem.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * limit,
      take: limit,
      include: {
        invoice: {
          select: {
            invoiceNumber: true,
            invoiceDate: true,
            customerName: true,
            customerMobile: true,
            branchName: true,
            salonName: true,
          },
        },
      },
    }),
    prisma.billingInvoiceItem.aggregate({ where, _sum: { quantity: true, amount: true, discountAmount: true } }),
  ]);
  return {
    items,
    summary: {
      soldLines: total,
      unitsSold: aggregates._sum.quantity ?? 0,
      grossSales: Number(aggregates._sum.amount ?? 0),
      discounts: Number(aggregates._sum.discountAmount ?? 0),
    },
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
      hasNextPage: page * limit < total,
      hasPreviousPage: page > 1 && total > 0,
    },
  };
}

export async function billingPaymentMethods(actor: BillingActor, query: BillingReportQuery) {
  const scope = await baseInvoiceScope(actor);
  const where = filteredWhere(scope, query);
  const grouped = await prisma.payment.groupBy({
    by: ["method"],
    where: { invoice: { is: where }, status: PaymentStatus.COMPLETED },
    _sum: { amount: true },
    _count: { _all: true },
  });
  return grouped.map((item) => ({ method: item.method, amount: item._sum.amount ?? 0, payments: item._count._all }));
}

export async function billingOutstanding(actor: BillingActor, query: BillingReportQuery) {
  const where = filteredWhere(await baseInvoiceScope(actor), query);
  const filtered = { AND: [where, { balanceDue: { gt: 0 } }, { status: { not: BillingInvoiceStatus.CANCELLED } }] } satisfies Prisma.BillingInvoiceWhereInput;
  const page = query.page ?? 1;
  const limit = query.limit ?? 20;
  const [total, items] = await Promise.all([
    prisma.billingInvoice.count({ where: filtered }),
    prisma.billingInvoice.findMany({
      where: filtered,
      orderBy: [{ invoiceDate: "asc" }, { id: "asc" }],
      skip: (page - 1) * limit,
      take: limit,
      include: { booking: { select: { bookingNumber: true } } },
    }),
  ]);
  return { items, pagination: { page, limit, total, totalPages: Math.ceil(total / limit), hasNextPage: page * limit < total } };
}
