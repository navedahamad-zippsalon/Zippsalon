import {
  BillingInvoiceStatus,
  BillingPaymentMode,
  BillingPaymentStatus,
  PaymentMethod,
  PaymentStatus,
  Prisma,
} from "@prisma/client";
import { createHash } from "crypto";
import { prisma } from "../../infrastructure/database/prisma";
import { assertBookingAccess } from "../booking/booking.service";
import { createRazorpayRefund } from "../booking/payment-refund.service";
import { hasSalonPermission } from "../../common/utils/permission.util";
import { getEffectivePermissions } from "../rbac/rbac.service";
import { inventoryService } from "../inventory/inventory.service";

export type BillingActor = { userId: string; roles: string[]; salonId?: string };
type InvoiceListQuery = {
  page: number;
  limit: number;
  search?: string;
  bookingId?: string;
  customerName?: string;
  mobile?: string;
  paymentMethod?: PaymentMethod;
  salonId?: string;
  branchId?: string;
  status?: BillingInvoiceStatus;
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
type BillingReportQuery = {
  salonId?: string;
  branchId?: string;
  startDate?: string;
  endDate?: string;
  page?: number;
  limit?: number;
};
type BookingSearchQuery = {
  bookingNumber?: string;
  search?: string;
  mobile?: string;
  appointmentDate?: string;
  salonId?: string;
  branchId?: string;
  page?: number;
  limit?: number;
};
type CustomerSearchQuery = {
  search?: string;
  name?: string;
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
type BookingInvoiceInput = {
  source: "BOOKING";
  bookingId: string;
  discountAmount?: number | string;
  couponCode?: string;
  notes?: string;
  taxType: "CGST_SGST" | "IGST";
  applyGst?: boolean;
  additionalProducts: Array<{ variantId: string; quantity: number }>;
};
type IndependentInvoiceInput = {
  source: "INDEPENDENT";
  customer: { name: string; mobile: string; email?: string; address?: string };
  items: Array<{
    name: string;
    category?: string;
    itemType?: "SERVICE" | "PRODUCT";
    productId?: string;
    variantId?: string;
    staffId?: string;
    sku?: string;
    quantity: number;
    unitPrice: number | string;
  }>;
  discountAmount?: number | string;
  notes?: string;
  taxType: "CGST_SGST" | "IGST";
  applyGst?: boolean;
  payment?: {
    amount: number | string;
    method: PaymentMethod;
    paymentMode: "MANUAL";
    transactionId?: string;
    referenceNumber?: string;
    notes?: string;
    receivedAt?: string;
    idempotencyKey?: string;
  };
};
type InvoiceCreateInput = BookingInvoiceInput | IndependentInvoiceInput;

const isAdmin = (roles: string[]) => roles.includes("ADMIN") || roles.includes("SUPER_ADMIN");
const money = (value: number | string | Prisma.Decimal) =>
  new Prisma.Decimal(Number(value).toFixed(2));
const cents = (value: number | string | Prisma.Decimal) =>
  Math.round(Number(value) * 100);
const fromCents = (value: number) => new Prisma.Decimal((value / 100).toFixed(2));

export function calculateInvoiceTotals(input: {
  subtotalCents: number;
  discountCents: number;
  couponDiscountCents: number;
  cgstRate: number;
  sgstRate: number;
  igstRate: number;
  taxType: "CGST_SGST" | "IGST";
}) {
  const { subtotalCents, discountCents, couponDiscountCents, taxType } = input;
  if (discountCents < 0 || couponDiscountCents < 0 || discountCents + couponDiscountCents > subtotalCents) {
    throw { status: 400, code: "INVALID_INVOICE_DISCOUNT", message: "The total discount cannot exceed the invoice subtotal." };
  }
  const cgstRate = taxType === "CGST_SGST" ? input.cgstRate : 0;
  const sgstRate = taxType === "CGST_SGST" ? input.sgstRate : 0;
  const igstRate = taxType === "IGST" ? input.igstRate : 0;
  const taxableCents = subtotalCents - discountCents - couponDiscountCents;
  const cgstCents = Math.round(taxableCents * cgstRate / 100);
  const sgstCents = Math.round(taxableCents * sgstRate / 100);
  const igstCents = Math.round(taxableCents * igstRate / 100);
  const totalGstCents = cgstCents + sgstCents + igstCents;
  return {
    taxableAmount: fromCents(taxableCents),
    cgstRate: new Prisma.Decimal(cgstRate.toFixed(4)),
    sgstRate: new Prisma.Decimal(sgstRate.toFixed(4)),
    igstRate: new Prisma.Decimal(igstRate.toFixed(4)),
    cgst: fromCents(cgstCents),
    sgst: fromCents(sgstCents),
    igst: fromCents(igstCents),
    totalGst: fromCents(totalGstCents),
    grandTotal: fromCents(taxableCents + totalGstCents),
  };
}

export function resolveBillingPaymentStatus(
  amountPaid: number,
  grandTotal: number,
  hasProcessedRefund: boolean,
  cancelled = false,
): BillingPaymentStatus {
  if (cancelled) return BillingPaymentStatus.CANCELLED;
  if (amountPaid <= 0) return hasProcessedRefund ? BillingPaymentStatus.REFUNDED : BillingPaymentStatus.UNPAID;
  if (amountPaid >= grandTotal) return BillingPaymentStatus.PAID;
  return BillingPaymentStatus.PARTIALLY_PAID;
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

async function assertBookingModuleAccess(actor: BillingActor) {
  if (isAdmin(actor.roles)) return;
  const permissions = await getEffectivePermissions(actor.userId, actor.salonId);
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
    : undefined;
  return {
    status: "DONE",
    billingInvoice: null,
    AND: [
      scope,
      ...(query.salonId ? [{ salonId: query.salonId }] : []),
      ...(query.branchId ? [{ branchId: query.branchId }] : []),
      ...(searchConditions.length ? [{ OR: searchConditions }] : []),
      ...(dateRange ? [{ bookingDate: dateRange }] : []),
    ],
  };
}

async function findCompletedBookings(query: BookingSearchQuery, actor: BillingActor) {
  await assertBookingModuleAccess(actor);
  const scope = await baseBookingScope(actor);
  const where = completedBookingSearchWhere(query, scope);
  const bookings = await prisma.booking.findMany({
    where,
    skip: ((query.page ?? 1) - 1) * (query.limit ?? 100),
    take: query.limit ?? 100,
    orderBy: [{ bookingDate: "desc" }, { id: "desc" }],
    include: {
      customer: { select: { id: true, firstName: true, lastName: true, phone: true, countryCode: true, email: true, address: true } },
      staff: { include: { user: { select: { firstName: true, lastName: true } } } },
      branch: { select: { id: true, name: true } },
      services: {
        include: {
          service: { include: { category: true } },
          combo: true,
          staff: { include: { user: { select: { firstName: true, lastName: true } } } },
        },
      },
    },
  });
  return { where, items: bookings.map((booking) => ({
    bookingId: booking.id,
    bookingNumber: booking.bookingNumber,
    customer: {
      id: booking.customer.id,
      firstName: booking.customer.firstName,
      lastName: booking.customer.lastName,
      mobile: `${booking.customer.countryCode}${booking.customer.phone}`,
      email: booking.customer.email,
      address: booking.customer.address,
    },
    services: booking.services.map((item) => ({
      serviceId: item.serviceId,
      serviceName: item.name,
      category: item.service?.category?.name ?? null,
      staffId: item.staffId ?? booking.staffId,
      professionalName: item.staff
        ? `${item.staff.user.firstName} ${item.staff.user.lastName ?? ""}`.trim()
        : booking.staff
          ? `${booking.staff.user.firstName} ${booking.staff.user.lastName ?? ""}`.trim()
          : null,
      duration: item.service?.baseDuration ?? item.combo?.duration ?? null,
      price: item.price,
      quantity: item.quantity,
    })),
    bookingDate: booking.bookingDate,
    appointmentDate: booking.bookingDate,
    appointmentTime: booking.bookingDate,
    branch: booking.branch,
    bookingStatus: booking.status,
    billingStatus: "NOT_BILLED",
  })) };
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

export async function searchBillingCustomers(query: CustomerSearchQuery, actor: BillingActor) {
  const invoiceScope = await baseInvoiceScope(actor);
  const bookingScope = await baseBookingScope(actor);
  const bookingFilters: Prisma.BookingWhereInput[] = [
    bookingScope,
    { status: "DONE" },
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
  if (query.name) terms.push(...customerNameConditions(query.name));
  if (query.mobile) {
    const digits = normalizeMobile(query.mobile);
    terms.push({ phone: { contains: digits.slice(-10) } });
  }
  if (query.search) {
    const digits = normalizeMobile(query.search);
    const mobileSearch = digits.length >= 5
      ? [{ phone: { contains: digits.slice(-10) } }]
      : [];
    terms.push({
      OR: [
        ...customerNameConditions(query.search),
        ...mobileSearch,
      ],
    });
  }
  const where: Prisma.UserWhereInput = {
    AND: [
      { isActive: true },
      {
        OR: [
          { customerBookings: { some: { AND: bookingFilters } } },
          { billingInvoices: { some: { AND: invoiceFilters } } },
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
      },
    }),
  ]);
  const customers = users.map((user) => ({
    id: user.id,
    name: `${user.firstName} ${user.lastName ?? ""}`.trim(),
    firstName: user.firstName,
    lastName: user.lastName,
    mobile: `${user.countryCode}${user.phone}`,
    email: user.email,
  }));
  const bookings = query.mobile
    ? await searchCompletedBookings({ mobile: query.mobile, salonId: query.salonId, branchId: query.branchId }, actor)
    : [];
  return {
    customer: query.mobile
      ? bookings[0]?.customer ?? customers[0] ?? null
      : customers[0] ?? null,
    customers,
    bookings,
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
): Prisma.BillingInvoiceWhereInput {
  const dateRange = rangeWhere(query.startDate, query.endDate);
  return {
    AND: [
      actorScope,
      { status: BillingInvoiceStatus.ISSUED },
      { OR: [{ customerId }, { booking: { customerId } }] },
      ...(query.salonId ? [{ salonId: query.salonId }] : []),
      ...(query.branchId ? [{ branchId: query.branchId }] : []),
      ...(dateRange ? [{ invoiceDate: dateRange }] : []),
    ],
  };
}

async function assertCustomerHistoryAccess(customerId: string, actor: BillingActor) {
  const scope = await baseInvoiceScope(actor);
  const customer = await prisma.user.findFirst({
    where: {
      id: customerId,
      OR: [
        { billingInvoices: { some: { AND: [scope, { status: { not: BillingInvoiceStatus.CANCELLED } }] } } },
        {
          customerBookings: {
            some: { AND: [await baseBookingScope(actor), { status: "DONE" }] },
          },
        },
      ],
    },
    select: { id: true, firstName: true, lastName: true, phone: true, countryCode: true, email: true },
  });
  if (!customer) throw { status: 404, code: "CUSTOMER_NOT_FOUND", message: "Customer history not found." };
  return customer;
}

export async function getCustomerVisits(customerId: string, actor: BillingActor, query: CustomerHistoryQuery) {
  const customer = await assertCustomerHistoryAccess(customerId, actor);
  const scope = await baseInvoiceScope(actor);
  const where = customerInvoiceWhere(customerId, scope, query);
  const [total, invoices] = await Promise.all([
    prisma.billingInvoice.count({ where }),
    prisma.billingInvoice.findMany({
      where,
      orderBy: [{ invoiceDate: "desc" }, { id: "desc" }],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      include: {
        items: { where: { status: "ACTIVE" }, orderBy: { createdAt: "asc" } },
        payments: { where: { status: PaymentStatus.COMPLETED }, orderBy: { createdAt: "asc" } },
        booking: {
          select: {
            id: true,
            bookingNumber: true,
            bookingDate: true,
            staff: { select: { user: { select: { firstName: true, lastName: true } } } },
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
    },
    visits: invoices.map((invoice, index) => ({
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
      staff: invoice.booking?.staff
        ? `${invoice.booking.staff.user.firstName} ${invoice.booking.staff.user.lastName ?? ""}`.trim()
        : invoice.staffName,
      totalAmount: invoice.subtotal,
      discount: invoice.discount,
      gst: invoice.totalGst,
      finalAmount: invoice.grandTotal,
      outstandingAmount: invoice.balanceDue,
      paymentStatus: invoice.paymentStatus,
      paymentMethods: [...new Set(invoice.payments.map((payment) => payment.method))],
    })),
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

export async function getCustomerSummary(customerId: string, actor: BillingActor, query: CustomerHistoryQuery) {
  const customer = await assertCustomerHistoryAccess(customerId, actor);
  const invoiceScope = await baseInvoiceScope(actor);
  const invoiceWhere = customerInvoiceWhere(customerId, invoiceScope, query);
  const bookingScope = await baseBookingScope(actor);
  const bookingWhere: Prisma.BookingWhereInput = {
    AND: [
      bookingScope,
      { customerId, status: "DONE" },
      ...(query.salonId ? [{ salonId: query.salonId }] : []),
      ...(query.branchId ? [{ branchId: query.branchId }] : []),
      ...(rangeWhere(query.startDate, query.endDate) ? [{ bookingDate: rangeWhere(query.startDate, query.endDate)! }] : []),
    ],
  };
  const [invoices, completedBookings, lastBooking] = await Promise.all([
    prisma.billingInvoice.findMany({
      where: invoiceWhere,
      orderBy: [{ invoiceDate: "desc" }, { id: "desc" }],
      select: {
        amountPaid: true,
        balanceDue: true,
        grandTotal: true,
        invoiceDate: true,
        source: true,
        staffName: true,
        items: {
          where: { status: "ACTIVE", itemType: "SERVICE" },
          select: { serviceName: true },
          orderBy: { createdAt: "asc" },
        },
      },
    }),
    prisma.booking.count({ where: bookingWhere }),
    prisma.booking.findFirst({
      where: bookingWhere,
      orderBy: [{ bookingDate: "desc" }, { id: "desc" }],
      select: {
        bookingDate: true,
        staff: { select: { user: { select: { firstName: true, lastName: true } } } },
        services: { select: { name: true } },
      },
    }),
  ]);
  return {
    customer: {
      id: customer.id,
      name: `${customer.firstName} ${customer.lastName ?? ""}`.trim(),
      mobile: `${customer.countryCode}${customer.phone}`,
      email: customer.email,
    },
    totalVisits: completedBookings + invoices.filter((invoice) => invoice.source === "INDEPENDENT").length,
    totalInvoices: invoices.length,
    totalSpent: fromCents(invoices.reduce((sum, invoice) => sum + cents(invoice.amountPaid), 0)),
    outstandingAmount: fromCents(invoices.reduce((sum, invoice) => sum + cents(invoice.balanceDue), 0)),
    lastInvoiceAmount: invoices[0]?.grandTotal ?? null,
    lastVisitDate: lastBooking && (!invoices[0] || lastBooking.bookingDate >= invoices[0].invoiceDate)
      ? lastBooking.bookingDate
      : invoices[0]?.invoiceDate ?? null,
    lastVisit: (() => {
      const lastVisitDate = lastBooking && (!invoices[0] || lastBooking.bookingDate >= invoices[0].invoiceDate)
        ? lastBooking.bookingDate
        : invoices[0]?.invoiceDate ?? null;
      return lastVisitDate
        ? { date: lastVisitDate.toISOString().slice(0, 10), time: lastVisitDate.toISOString().slice(11, 19) }
        : null;
    })(),
    lastPurchasedServices: lastBooking && (!invoices[0] || lastBooking.bookingDate >= invoices[0].invoiceDate)
      ? lastBooking.services.map(({ name }) => name)
      : (invoices[0]?.items ?? []).map(({ serviceName }) => serviceName),
    lastStaff: lastBooking && (!invoices[0] || lastBooking.bookingDate >= invoices[0].invoiceDate)
      ? lastBooking.staff
        ? `${lastBooking.staff.user.firstName} ${lastBooking.staff.user.lastName ?? ""}`.trim()
        : null
      : invoices[0]?.staffName ?? null,
  };
}

function filteredWhere(actorScope: Prisma.BillingInvoiceWhereInput, query: BillingReportQuery): Prisma.BillingInvoiceWhereInput {
  const dateRange = rangeWhere(query.startDate, query.endDate);
  return {
    AND: [
      actorScope,
      ...(query.salonId ? [{ salonId: query.salonId }] : []),
      ...(query.branchId ? [{ branchId: query.branchId }] : []),
      ...(dateRange ? [{ invoiceDate: dateRange }] : []),
    ],
  };
}

async function getInvoiceOrThrow(id: string, actor: BillingActor) {
  const invoice = await prisma.billingInvoice.findUnique({
    where: { id },
    include: {
      items: { where: { status: "ACTIVE" }, orderBy: { createdAt: "asc" } },
      booking: { select: { id: true, bookingNumber: true } },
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
      gstConfig: { select: { gstin: true, cgstRate: true, sgstRate: true, igstRate: true, isActive: true } },
    },
  });
  if (!booking) throw { status: 404, code: "BOOKING_NOT_FOUND", message: "Booking not found." };
  if (booking.status !== "DONE") {
    throw { status: 409, code: "BOOKING_NOT_COMPLETED", message: "An invoice can only be generated for a completed booking." };
  }
  const professionalName = booking.staff
    ? `${booking.staff.user.firstName} ${booking.staff.user.lastName ?? ""}`.trim()
    : null;
  return {
    bookingId: booking.id,
    bookingNumber: booking.bookingNumber,
    bookingDate: booking.bookingDate,
    bookingTime: booking.bookingDate,
    bookingStatus: booking.status,
    bookingSource: booking.bookingSource,
    customer: {
      id: booking.customer.id,
      firstName: booking.customer.firstName,
      lastName: booking.customer.lastName,
      mobile: `${booking.customer.countryCode}${booking.customer.phone}`,
      email: booking.customer.email,
      address: booking.customer.address,
    },
    services: booking.services.map((item) => ({
      serviceId: item.serviceId,
      serviceName: item.name,
      category: item.service?.category?.name ?? null,
      staffId: item.staffId ?? booking.staffId,
      professionalName: item.staff
        ? `${item.staff.user.firstName} ${item.staff.user.lastName ?? ""}`.trim()
        : professionalName,
      duration: item.service?.baseDuration ?? item.combo?.duration ?? null,
      price: item.price,
      quantity: item.quantity,
    })),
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

async function generateIndependentInvoice(
  input: IndependentInvoiceInput,
  actor: BillingActor,
  idempotencyKey?: string,
  idempotencyRequestHash?: string,
) {
  const location = await resolveInvoiceLocation(actor);
  const salonCustomerSalonIds = [location.salonId, location.branchId].filter((id): id is string => Boolean(id));
  const possibleCustomerLinks = await prisma.salonCustomer.findMany({
    where: {
      salonId: { in: salonCustomerSalonIds },
      user: { phone: { contains: normalizeMobile(input.customer.mobile).slice(-10) } },
    },
    select: { user: { select: { id: true, phone: true, countryCode: true } } },
  });
  const matchedCustomers = possibleCustomerLinks.filter(({ user }) => {
    const expected = normalizeMobile(input.customer.mobile);
    const local = normalizeMobile(user.phone);
    const full = normalizeMobile(`${user.countryCode}${user.phone}`);
    return expected === local || expected === full || full.endsWith(expected);
  });
  const customerId = matchedCustomers.length === 1 ? matchedCustomers[0].user.id : null;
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
      select: { gstin: true, cgstRate: true, sgstRate: true, igstRate: true, isActive: true },
    }),
  ]);
  if (!salon) throw { status: 404, code: "SALON_NOT_FOUND", message: "Salon not found." };
  const effectiveGstConfig = gstConfig ?? (location.branchId
    ? await prisma.gSTConfiguration.findUnique({
      where: { salonId: location.salonId },
      select: { gstin: true, cgstRate: true, sgstRate: true, igstRate: true, isActive: true },
    })
    : null);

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
  const invoiceItems = await Promise.all(input.items.map(async (item) => {
    let name = item.name;
    let category = item.category ?? null;
    let productId = item.variantId ?? item.productId ?? null;
    let sku = item.sku ?? null;
    let barcode: string | null = null;
    let imageUrl: string | null = null;
    let itemPrice: number | string = item.unitPrice;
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
      itemPrice = stock.vendorProduct.sellingPrice;
      const image = variant.images.find(({ isPrimary }) => isPrimary)
        ?? variant.images[0]
        ?? variant.product.images.find(({ variantId, isPrimary }) => variantId === null && isPrimary)
        ?? variant.product.images[0];
      imageUrl = image?.url ?? null;
    }
    const unitPrice = money(itemPrice);
    const amount = money(Number(unitPrice) * item.quantity);
    const assigned = item.staffId ? staffById.get(item.staffId) : undefined;
    return {
      itemType: item.itemType ?? "SERVICE",
      productId,
      sku,
      barcode,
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
    };
  }));
  const subtotalCents = invoiceItems.reduce((sum, item) => sum + cents(item.amount), 0);
  if (!Number.isSafeInteger(subtotalCents)) {
    throw { status: 400, code: "INVALID_INVOICE_TOTAL", message: "The invoice total exceeds the supported amount." };
  }
  const manualDiscountCents = cents(input.discountAmount ?? 0);
  if (manualDiscountCents > 0 && !isAdmin(actor.roles)) {
    const permissions = await getEffectivePermissions(actor.userId, location.branchId ?? location.salonId);
    if (!permissions.includes("billing.discount.apply")) {
      throw { status: 403, code: "PERMISSION_DENIED", message: "You do not have permission to apply invoice discounts." };
    }
  }
  const taxEnabled = Boolean(effectiveGstConfig?.isActive && effectiveGstConfig.gstin);
  if (input.applyGst && !taxEnabled) {
    throw { status: 422, code: "GST_NOT_CONFIGURED", message: "GST can only be applied when an active GST registration is configured for this salon." };
  }
  const applyGst = input.applyGst ?? taxEnabled;
  const totals = calculateInvoiceTotals({
    subtotalCents,
    discountCents: manualDiscountCents,
    couponDiscountCents: 0,
    cgstRate: applyGst ? Number(effectiveGstConfig?.cgstRate ?? 0) : 0,
    sgstRate: applyGst ? Number(effectiveGstConfig?.sgstRate ?? 0) : 0,
    igstRate: applyGst ? Number(effectiveGstConfig?.igstRate ?? 0) : 0,
    taxType: input.taxType,
  });
  const grandTotal = totals.grandTotal;
  const initialPayment = input.payment;
  if (initialPayment?.method === PaymentMethod.RAZORPAY) {
    throw { status: 422, code: "USE_BOOKING_GATEWAY_PAYMENT", message: "Record an independent invoice payment using an available manual payment method." };
  }
  const paidCents = initialPayment ? cents(initialPayment.amount) : 0;
  if (initialPayment && (!Number.isSafeInteger(paidCents) || paidCents <= 0)) {
    throw { status: 400, code: "INVALID_PAYMENT_AMOUNT", message: "Initial payment must be a positive amount with at most two decimal places." };
  }
  if (paidCents > cents(grandTotal)) {
    throw { status: 409, code: "PAYMENT_EXCEEDS_BALANCE", message: "Initial payment exceeds the invoice total." };
  }
  const amountPaid = fromCents(paidCents);
  const balanceDue = fromCents(cents(grandTotal) - paidCents);
  const paymentStatus = resolveBillingPaymentStatus(paidCents / 100, Number(grandTotal), false);
  const salonAddress = salon.address
    ? [salon.address.line1, salon.address.line2, salon.address.city, salon.address.state, salon.address.pincode, salon.address.country].filter(Boolean).join(", ")
    : null;
  const salonContact = salon.contacts[0];
  const customerName = input.customer.name;

  return prisma.$transaction(async (tx) => {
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
        customerId,
        idempotencyKey,
        idempotencyRequestHash,
        salonId: location.salonId,
        branchId: location.branchId,
        invoiceNumber,
        status: initialPayment ? BillingInvoiceStatus.ISSUED : BillingInvoiceStatus.DRAFT,
        paymentStatus,
        customerName,
        customerMobile: input.customer.mobile,
        customerEmail: input.customer.email,
        customerAddress: input.customer.address,
        salonName: salon.name,
        salonAddress,
        salonPhone: salonContact ? `${salonContact.countryCode}${salonContact.phone}` : null,
        salonEmail: salonContact?.email ?? null,
        salonLogo: salon.images[0]?.url ?? null,
        salonGstin: effectiveGstConfig?.gstin ?? null,
        branchName: branch?.name ?? null,
        taxMode: applyGst ? "GST" : "NON_GST",
        taxType: applyGst ? input.taxType : null,
        notes: input.notes,
        subtotal: fromCents(subtotalCents),
        discount: fromCents(manualDiscountCents),
        couponDiscount: 0,
        ...totals,
        originalGrandTotal: totals.grandTotal,
        amountPaid,
        balanceDue,
        items: { create: invoiceItems },
      },
      include: { items: { orderBy: { createdAt: "asc" } } },
    });
    if (initialPayment) {
      for (const item of invoice.items) {
        if (item.itemType === "PRODUCT" && item.productId) {
          await adjustInvoiceProductStock(tx, invoice, item.id, item.productId, item.quantity, actor.userId, 0);
        }
      }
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
          gstConfig: { select: { gstin: true, cgstRate: true, sgstRate: true, igstRate: true, isActive: true } },
          payments: { include: { refunds: { where: { status: "PROCESSED" }, select: { amount: true } } } },
          couponRedemptions: { select: { amount: true } },
          coupon: { select: { code: true } },
        },
      });
      if (!booking) throw { status: 404, code: "BOOKING_NOT_FOUND", message: "Booking not found." };
      if (booking.status !== "DONE") {
        throw { status: 409, code: "BOOKING_NOT_COMPLETED", message: "An invoice can only be generated for a completed booking." };
      }
      const staffName = booking.staff
        ? `${booking.staff.user.firstName} ${booking.staff.user.lastName ?? ""}`.trim()
        : null;
      if (await tx.billingInvoice.findUnique({ where: { bookingId }, select: { id: true } })) {
        throw { status: 409, code: "INVOICE_ALREADY_EXISTS", message: "An invoice already exists for this booking." };
      }
      if (input.couponCode && input.couponCode.toLowerCase() !== booking.coupon?.code.toLowerCase()) {
        throw { status: 400, code: "COUPON_NOT_APPLIED_TO_BOOKING", message: "Only a coupon already applied to this booking can be included on its invoice." };
      }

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
          productId: variant.id,
          sku: variant.sku,
          serviceName: variant.product.name,
          serviceCategory: variant.product.category?.name ?? null,
          staffName: null,
          staffId: null,
          quantity: productInput.quantity,
          unitPrice: money(unitPrice),
          amount: money(Number(unitPrice) * productInput.quantity),
        });
      }

      const serviceItems = booking.services.map((item) => ({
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
      }));
      const invoiceItems = [...serviceItems, ...productItems];
      const subtotalCents = invoiceItems.reduce((sum, item) => sum + cents(item.amount), 0);
      const manualDiscountCents = cents(input.discountAmount ?? 0);
      const couponDiscountCents = booking.couponRedemptions.reduce((sum, item) => sum + cents(item.amount), 0);
      if (manualDiscountCents > 0 && !isAdmin(actor.roles)) {
        const permissions = await getEffectivePermissions(actor.userId, booking.salonId);
        if (!permissions.includes("billing.discount.apply")) {
          throw { status: 403, code: "PERMISSION_DENIED", message: "You do not have permission to apply invoice discounts." };
        }
      }
      const taxEnabled = Boolean(booking.gstConfig?.isActive && booking.gstConfig.gstin);
      if (input.applyGst && !taxEnabled) {
        throw { status: 422, code: "GST_NOT_CONFIGURED", message: "GST can only be applied when an active GST registration is configured for this salon." };
      }
      const applyGst = input.applyGst ?? taxEnabled;
      const totals = calculateInvoiceTotals({
        subtotalCents,
        discountCents: manualDiscountCents,
        couponDiscountCents,
        cgstRate: applyGst ? Number(booking.gstConfig?.cgstRate ?? 0) : 0,
        sgstRate: applyGst ? Number(booking.gstConfig?.sgstRate ?? 0) : 0,
        igstRate: applyGst ? Number(booking.gstConfig?.igstRate ?? 0) : 0,
        taxType: input.taxType,
      });
      const grandTotal = totals.grandTotal;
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
          status: BillingInvoiceStatus.DRAFT,
          customerName: `${booking.customer.firstName} ${booking.customer.lastName ?? ""}`.trim(),
          customerMobile: `${booking.customer.countryCode}${booking.customer.phone}`,
          customerEmail: booking.customer.email,
          customerAddress: booking.customer.address,
          salonName: booking.salon.name,
          salonAddress,
          salonPhone: salonContact ? `${salonContact.countryCode}${salonContact.phone}` : null,
          salonEmail: salonContact?.email ?? null,
          salonLogo: booking.salon.images[0]?.url ?? null,
          salonGstin: booking.gstConfig?.gstin ?? null,
          branchName: booking.branch?.name ?? null,
          staffName,
          taxMode: applyGst ? "GST" : "NON_GST",
          taxType: applyGst ? input.taxType : null,
          subtotal: fromCents(subtotalCents),
          discount: fromCents(manualDiscountCents),
          couponDiscount: fromCents(couponDiscountCents),
          ...totals,
          originalGrandTotal: grandTotal,
          balanceDue: grandTotal,
          items: { create: invoiceItems },
        },
        include: { items: true },
      });
      await tx.payment.updateMany({ where: { bookingId, invoiceId: null }, data: { invoiceId: invoice.id } });
      await tx.inventoryTransaction.updateMany({ where: { bookingId, invoiceId: null }, data: { invoiceId: invoice.id } });
      await refreshInvoicePaymentState(tx, invoice.id);
      return tx.billingInvoice.findUniqueOrThrow({
        where: { id: invoice.id },
        include: { items: { orderBy: { createdAt: "asc" } } },
      });
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw { status: 409, code: "INVOICE_ALREADY_EXISTS", message: "An invoice already exists for this booking." };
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
      ...(query.status ? [{ status: query.status }] : []),
      ...(query.paymentStatus ? [{ paymentStatus: query.paymentStatus }] : []),
      ...(query.bookingId ? [{ bookingId: query.bookingId }] : []),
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
  const [total, invoices] = await Promise.all([
    prisma.billingInvoice.count({ where }),
    prisma.billingInvoice.findMany({
      where,
      orderBy: [{ invoiceDate: "desc" }, { id: "desc" }],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      include: { items: true, booking: { select: { bookingNumber: true } } },
    }),
  ]);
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
  const [services, variants, revisions] = await Promise.all([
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
  return { ...invoice, items, revisions };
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
  changes: Array<
    | { action: "ADD_SERVICE"; serviceId: string; quantity: number; staffId?: string; unitPrice?: number | string; discountAmount?: number | string }
    | { action: "ADD_PRODUCT"; variantId: string; quantity: number }
    | { action: "UPDATE"; itemId: string; quantity?: number; staffId?: string | null; unitPrice?: number | string; discountAmount?: number | string }
    | { action: "REMOVE"; itemId: string }
  >;
};

function invoiceRevisionSnapshot(invoice: {
  invoiceNumber: string;
  taxMode: string;
  taxType: string | null;
  cgstRate: Prisma.Decimal;
  sgstRate: Prisma.Decimal;
  igstRate: Prisma.Decimal;
  subtotal: Prisma.Decimal;
  discount: Prisma.Decimal;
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
  quantity: number;
  unitPrice: Prisma.Decimal;
  amount: Prisma.Decimal;
  discountAmount: Prisma.Decimal;
  staffId: string | null;
  staffName: string | null;
  imageUrl: string | null;
  status: string;
}>) {
  return {
    invoiceNumber: invoice.invoiceNumber,
    taxMode: invoice.taxMode,
    taxType: invoice.taxType,
    totals: {
      subtotal: invoice.subtotal.toString(),
      discount: invoice.discount.toString(),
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
  if (invoice.status !== BillingInvoiceStatus.ISSUED) {
    throw { status: 409, code: "INVOICE_NOT_EDITABLE", message: "Only issued invoices can be revised. Draft invoices can be edited before finalization." };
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
      include: { items: { where: { status: "ACTIVE" }, orderBy: { createdAt: "asc" } } },
    });
    if (!current || current.status !== BillingInvoiceStatus.ISSUED) {
      throw { status: 409, code: "INVOICE_NOT_EDITABLE", message: "Only issued invoices can be revised." };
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
        const lineDiscountCents = cents(change.discountAmount ?? 0);
        if ((change.unitPrice !== undefined || lineDiscountCents > 0) && !canChangePrice) {
          throw { status: 403, code: "PERMISSION_DENIED", message: "You do not have permission to change invoice prices or discounts." };
        }
        if (!Number.isSafeInteger(amountCents) || lineDiscountCents > amountCents) {
          throw { status: 400, code: "INVALID_INVOICE_ITEM_AMOUNT", message: "A line discount cannot exceed its line amount." };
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
        const unitPriceCents = cents(stock.vendorProduct.sellingPrice);
        const amountCents = unitPriceCents * change.quantity;
        if (!Number.isSafeInteger(amountCents)) {
          throw { status: 400, code: "INVALID_INVOICE_ITEM_AMOUNT", message: "The product amount exceeds the supported invoice limit." };
        }
        const image = variant.images.find(({ isPrimary }) => isPrimary)
          ?? variant.images[0]
          ?? variant.product.images.find(({ variantId, isPrimary }) => variantId === null && isPrimary)
          ?? variant.product.images[0];
        const item = await tx.billingInvoiceItem.create({
          data: {
            invoiceId,
            itemType: "PRODUCT",
            productId: variant.id,
            sku: variant.sku,
            barcode: variant.barcode,
            source: "REVISION",
            serviceName: variant.product.name,
            serviceCategory: variant.product.category?.name ?? null,
            imageUrl: image?.url ?? null,
            quantity: change.quantity,
            unitPrice: fromCents(unitPriceCents),
            amount: fromCents(amountCents),
          },
        });
        await adjustInvoiceProductStock(tx, current, item.id, variant.id, change.quantity, actor.userId, nextRevisionNumber);
        subtotalCents += amountCents;
        continue;
      }

      const item = current.items.find(({ id }) => id === change.itemId);
      if (!item) throw { status: 404, code: "INVOICE_ITEM_NOT_FOUND", message: "The invoice item was not found or is already removed." };
      if (change.action === "REMOVE") {
        if (item.itemType === "PRODUCT" && item.productId) {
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
      const discountLineCents = change.discountAmount === undefined ? cents(item.discountAmount) : cents(change.discountAmount);
      if ((change.unitPrice !== undefined || change.discountAmount !== undefined) && !canChangePrice) {
        throw { status: 403, code: "PERMISSION_DENIED", message: "You do not have permission to change invoice prices or discounts." };
      }
      if (!Number.isSafeInteger(amountCents) || discountLineCents > amountCents) {
        throw { status: 400, code: "INVALID_INVOICE_ITEM_AMOUNT", message: "A line discount cannot exceed its line amount." };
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
      if (item.itemType === "PRODUCT" && item.productId && change.quantity !== undefined) {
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
    const totals = calculateInvoiceTotals({
      subtotalCents,
      discountCents,
      couponDiscountCents: cents(current.couponDiscount),
      cgstRate: Number(current.cgstRate),
      sgstRate: Number(current.sgstRate),
      igstRate: Number(current.igstRate),
      taxType: Number(current.igstRate) > 0 ? "IGST" : "CGST_SGST",
    });
    if (cents(totals.grandTotal) < cents(current.amountPaid)) {
      throw { status: 409, code: "INVOICE_CREDIT_REQUIRED", message: "The revised total is below the amount already paid. Use the refund or customer-credit workflow before revising this invoice." };
    }
    const revised = await tx.billingInvoice.update({
      where: { id: invoiceId },
      data: { subtotal: fromCents(subtotalCents), discount: fromCents(discountCents), revisionNumber: nextRevisionNumber, ...totals },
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
  input: { items: Array<{ serviceId: string; quantity: number; unitPrice?: number | string; discountAmount?: number | string; staffId?: string }> },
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
    select: { id: true, salonId: true, branchId: true, customerId: true, services: { select: { serviceId: true, comboId: true } } },
  });
  if (!booking || booking.salonId !== invoice.salonId || booking.branchId !== invoice.branchId) {
    throw { status: 409, code: "INVOICE_BOOKING_MISMATCH", message: "The invoice and booking do not belong to the same salon and branch." };
  }
  await assertBillingBookingAccess(booking.id, actor, "view");
  const locationIds = [booking.salonId, ...(booking.branchId ? [booking.branchId] : [])];
  const serviceIds = [...new Set(input.items.map(({ serviceId }) => serviceId))];
  const comboServiceIds = [...new Set(booking.services.map(({ comboId }) => comboId).filter((id): id is string => Boolean(id)))];
  const existingComboItems = comboServiceIds.length
    ? await prisma.comboItem.findMany({ where: { comboId: { in: comboServiceIds } }, select: { serviceId: true } })
    : [];
  const alreadyBookedServiceIds = new Set([
    ...booking.services.map(({ serviceId }) => serviceId).filter((id): id is string => Boolean(id)),
    ...existingComboItems.map(({ serviceId }) => serviceId),
  ]);
  if (serviceIds.length !== input.items.length
    || input.items.some(({ serviceId }) => alreadyBookedServiceIds.has(serviceId))) {
    throw { status: 409, code: "DUPLICATE_UPSELL_SERVICE", message: "A service already on the booking cannot be added again as an upsell." };
  }
  const services = await prisma.service.findMany({
    where: { id: { in: serviceIds }, salonId: { in: locationIds }, isActive: true },
    include: { category: { select: { name: true } } },
  });
  if (services.length !== serviceIds.length) {
    throw { status: 400, code: "INVALID_UPSELL_SERVICE", message: "Every selected service must be active and available at this salon or branch." };
  }
  const permissions = isAdmin(actor.roles) ? [] : await getEffectivePermissions(actor.userId, booking.branchId ?? booking.salonId);
  const serviceById = new Map(services.map((service) => [service.id, service]));
  for (const item of input.items) {
    const service = serviceById.get(item.serviceId)!;
    if (item.unitPrice !== undefined && cents(item.unitPrice) !== cents(service.basePrice)) {
      throw { status: 400, code: "INVALID_UPSELL_PRICE", message: `Use the configured price for ${service.name}; apply an authorized discount separately.` };
    }
    if (Number(item.discountAmount ?? 0) > 0 && !isAdmin(actor.roles) && !permissions.includes("billing.discount.apply")) {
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
      const unitPriceCents = cents(service.basePrice);
      const amountCents = unitPriceCents * item.quantity;
      const discountCents = cents(item.discountAmount ?? 0);
      if (!Number.isSafeInteger(amountCents) || discountCents > amountCents) {
        throw { status: 400, code: "INVALID_UPSELL_DISCOUNT", message: "A service discount cannot exceed its line amount." };
      }
      const staff = item.staffId
        ? await tx.salonStaff.findUnique({ where: { id: item.staffId }, include: { user: { select: { firstName: true, lastName: true } } } })
        : null;
      const bookingService = await tx.bookingService.create({
        data: {
          bookingId: booking.id,
          serviceId: service.id,
          name: service.name,
          price: service.basePrice,
          quantity: item.quantity,
          status: "PENDING",
          staffId: staff?.id,
        },
      });
      const invoiceItem = await tx.billingInvoiceItem.create({
        data: {
          invoiceId,
          itemType: "SERVICE",
          serviceId: service.id,
          bookingServiceId: bookingService.id,
          source: "UPSELL",
          status: "ACTIVE",
          serviceName: service.name,
          serviceCategory: service.category?.name ?? null,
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
  if (invoice.status !== BillingInvoiceStatus.DRAFT) {
    throw { status: 409, code: "INVOICE_FINALIZED", message: "Only draft invoices can be edited." };
  }
  if (input.status === BillingInvoiceStatus.CANCELLED && Number(invoice.amountPaid) > 0) {
    throw { status: 409, code: "INVOICE_HAS_PAYMENTS", message: "An invoice with recorded payments cannot be cancelled." };
  }
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "BillingInvoice" WHERE "id" = ${id} FOR UPDATE`);
    if (input.status === BillingInvoiceStatus.ISSUED && invoice.status === BillingInvoiceStatus.DRAFT) {
      for (const item of invoice.items) {
        if (item.itemType === "PRODUCT" && item.productId) {
          await adjustInvoiceProductStock(tx, invoice, item.id, item.productId, item.quantity, actor.userId, 0);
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
    select: { id: true, method: true, paymentMode: true },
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
      const refund = await tx.paymentRefund.create({
        data: {
          paymentId: currentPayment.id,
          amount: fromCents(refundCents),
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
    ...(input.amount !== undefined ? { amount: Number(input.amount) } : {}),
    reason: input.reason,
    idempotencyKey: input.idempotencyKey,
    actorId: actor.userId,
  });
  await prisma.$transaction((tx) => refreshInvoicePaymentState(tx, id));
  return result;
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
