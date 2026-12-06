import { AttendanceStatus, PaymentStatus, Prisma, SubscriptionPaymentStatus } from "@prisma/client";
import { prisma } from "../../infrastructure/database/prisma";
import { isVendorUser } from "../../common/utils/role.util";
import { dashboardService } from "../dashboard/dashboard.service";
import { inventoryService } from "../inventory/inventory.service";
import type { InventoryQuery } from "../inventory/inventory.types";
import { bookingService } from "../booking/booking.service";
import { customerService } from "../customer/customer.service";
import { listOwnedCoupons } from "../customer/customer-commerce.service";
import {
  getAllStaffService,
  getSalonAttendanceService,
  getStaffAttendanceRecordsService,
  getStaffPerformanceService,
} from "../staff/staff.service";
import { getSalonServicesService } from "../service/service.service";
import { expensesService } from "../expenses/expenses.service";
import { expenseListQuerySchema } from "../../validators/expenses";
import { getEffectivePermissions } from "../rbac/rbac.service";
import { visibleReportMenuItems } from "./reports.access";
import {
  billingAnalyticsReport,
  billingProductSalesReport,
  listInvoices,
  type BillingActor,
} from "../billing/billing.service";
import type { ReportQuery } from "./reports.validation";

export type ReportActor = { userId: string; roles: string[]; salonId?: string };

type DateRange = { startDate?: string; endDate?: string; start?: Date; endExclusive?: Date };

const isAdmin = (user: ReportActor) => user.roles.some((role) => role === "ADMIN" || role === "SUPER_ADMIN");
const isVendor = (user: ReportActor) => isVendorUser(user.roles);

function localDateParts(date: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return { year: value("year"), month: value("month"), day: value("day") };
}

function dateKey(year: number, month: number, day: number) {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function shiftDate(value: string, days: number) {
  const [year, month, day] = value.split("-").map(Number);
  const shifted = new Date(Date.UTC(year, month - 1, day + days));
  return dateKey(shifted.getUTCFullYear(), shifted.getUTCMonth() + 1, shifted.getUTCDate());
}

function zonedMidnightUtc(value: string, timezone: string) {
  const [year, month, day] = value.split("-").map(Number);
  const target = Date.UTC(year, month - 1, day);
  let guess = target;
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const parts = formatter.formatToParts(new Date(guess));
    const part = (type: string) => Number(parts.find((item) => item.type === type)?.value);
    const displayed = Date.UTC(part("year"), part("month") - 1, part("day"), part("hour"), part("minute"), part("second"));
    guess += target - displayed;
  }
  return new Date(guess);
}

export function resolveDateRange(query: ReportQuery, defaultToToday = false): DateRange {
  const timezone = query.timezone ?? process.env.APP_TIMEZONE ?? "Asia/Kolkata";
  const todayParts = localDateParts(new Date(), timezone);
  const today = dateKey(todayParts.year, todayParts.month, todayParts.day);
  let startDate = query.startDate;
  let endDate = query.endDate;

  if (query.period && query.period !== "custom") {
    const [year, month] = today.split("-").map(Number);
    switch (query.period) {
      case "today":
        startDate = today;
        endDate = today;
        break;
      case "yesterday":
        startDate = shiftDate(today, -1);
        endDate = startDate;
        break;
      case "last7days":
        startDate = shiftDate(today, -6);
        endDate = today;
        break;
      case "last30days":
        startDate = shiftDate(today, -29);
        endDate = today;
        break;
      case "thisWeek": {
        const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
        startDate = shiftDate(today, -((weekday + 6) % 7));
        endDate = today;
        break;
      }
      case "lastWeek": {
        const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
        const weekStart = shiftDate(today, -((weekday + 6) % 7) - 7);
        startDate = weekStart;
        endDate = shiftDate(weekStart, 6);
        break;
      }
      case "thisMonth":
        startDate = dateKey(year, month, 1);
        endDate = today;
        break;
      case "lastMonth": {
        const previousMonth = new Date(Date.UTC(year, month - 2, 1));
        const lastDay = new Date(Date.UTC(previousMonth.getUTCFullYear(), previousMonth.getUTCMonth() + 1, 0)).getUTCDate();
        startDate = dateKey(previousMonth.getUTCFullYear(), previousMonth.getUTCMonth() + 1, 1);
        endDate = dateKey(previousMonth.getUTCFullYear(), previousMonth.getUTCMonth() + 1, lastDay);
        break;
      }
    }
  } else if (defaultToToday && !startDate && !endDate) {
    startDate = today;
    endDate = today;
  }

  if (!startDate && !endDate) return {};
  const start = zonedMidnightUtc(startDate ?? endDate!, timezone);
  const endDay = endDate ?? startDate!;
  const endExclusive = zonedMidnightUtc(shiftDate(endDay, 1), timezone);
  return { startDate, endDate, start, endExclusive };
}

function withDateRange(query: ReportQuery, defaultToToday = false) {
  const range = resolveDateRange(query, defaultToToday);
  return {
    ...query,
    ...(range.startDate ? { startDate: range.startDate } : {}),
    ...(range.endDate ? { endDate: range.endDate } : {}),
  };
}

function pageResult(items: unknown[], total: number, page: number, limit: number) {
  return {
    items,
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

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export async function assertLocationAccess(query: ReportQuery, user: ReportActor) {
  if (isAdmin(user)) return;
  const allowed = await prisma.salon.findMany({
    where: isVendor(user)
      ? { OR: [{ ownerId: user.userId }, { parent: { ownerId: user.userId } }] }
      : { staff: { some: { userId: user.userId, isActive: true } } },
    select: { id: true, parentId: true },
  });
  const allowedIds = new Set(allowed.map((salon) => salon.id));
  if (!isVendor(user) && query.branchId && !allowedIds.has(query.branchId)) {
    throw Object.assign(new Error("You do not have access to this branch."), { status: 403, code: "BRANCH_ACCESS_DENIED" });
  }
  for (const id of [query.salonId, query.branchId].filter((value): value is string => Boolean(value))) {
    if (!allowedIds.has(id)) {
      const location = await prisma.salon.findUnique({ where: { id }, select: { parentId: true } });
      const assignedBranchUnderSalon = !isVendor(user)
        && id === query.salonId
        && allowed.some((salon) => salon.parentId === id);
      if ((!location?.parentId || !allowedIds.has(location.parentId)) && !assignedBranchUnderSalon) {
        throw Object.assign(new Error("You do not have access to this salon or branch."), { status: 403, code: "SALON_ACCESS_DENIED" });
      }
    }
  }
  if (query.vendorId && query.vendorId !== user.userId) {
    const vendorSalon = await prisma.salon.findFirst({
      where: { id: { in: [...allowedIds] }, ownerId: query.vendorId },
      select: { id: true },
    });
    if (!vendorSalon) {
      throw Object.assign(new Error("You do not have access to this vendor."), { status: 403, code: "VENDOR_ACCESS_DENIED" });
    }
  }
}

function toInventoryQuery(query: ReportQuery, stockStatus?: string): InventoryQuery {
  const dated = withDateRange(query);
  return {
    page: query.page,
    limit: query.limit,
    search: query.search,
    vendorId: query.vendorId,
    salonId: query.salonId,
    branchId: query.branchId,
    categoryId: query.categoryId,
    productId: query.productId,
    staffId: query.staffId,
    serviceId: query.serviceId,
    status: query.status,
    stockStatus,
    startDate: dated.startDate,
    endDate: dated.endDate,
  };
}

async function inventoryReport(type: string, query: ReportQuery, user: ReportActor) {
  const admin = isAdmin(user);
  const vendor = isVendor(user);
  const inventoryQuery = toInventoryQuery(
    query,
    type === "inventory-low-stock" ? "LOW_STOCK" : type === "inventory-out-of-stock" ? "OUT_OF_STOCK" : undefined,
  );
  if (type === "inventory-consumption") {
    inventoryQuery.transactionTypes = ["SERVICE_CONSUMPTION", "DEFAULT_CONSUMPTION", "EXTRA_CONSUMPTION", "WASTAGE"];
  }
  if (type === "inventory-stock-movement" || type === "inventory-consumption") {
    const range = resolveDateRange(query);
    return inventoryService.stockMovementReport(user.userId, {
      ...inventoryQuery,
      startDate: range.start?.toISOString(),
      endDate: range.endExclusive ? new Date(range.endExclusive.getTime() - 1).toISOString() : undefined,
    }, admin, vendor);
  }
  const result = await inventoryService.inventoryReport(user.userId, inventoryQuery, admin, vendor);
  return {
    summary: {
      totalProducts: result.uniqueProducts,
      totalAvailableStock: result.availableStock,
      totalStock: result.totalStock,
      inventoryValue: result.stockValue,
      lowStockProducts: result.lowStock,
      outOfStockProducts: result.outOfStock,
      stockMovement: result.stockMovement,
      transactionCount: result.transactionCount,
    },
    items: result.items.map((item) => ({
      ...item,
      productName: item.variant.product.name,
      sku: item.variant.sku,
      categoryName: item.variant.product.category?.name ?? null,
      unit: item.variant.stockUnit,
      currentStock: item.availableQuantity,
      minimumStock: item.reorderLevel,
      purchasePrice: Number(item.variant.costPrice ?? 0),
      sellingPrice: Number(item.vendorProduct.sellingPrice ?? 0),
      stockValuation: Number((item.availableQuantity * Number(item.variant.costPrice ?? 0)).toFixed(2)),
    })),
    pagination: result.pagination,
  };
}

async function staffReport(type: string, query: ReportQuery, user: ReportActor) {
  const dated = withDateRange(query);
  if (type === "staff") {
    return getAllStaffService(user.userId, user.roles, { ...dated, ...query });
  }
  if (type === "attendance") {
    if (isAdmin(user) || isVendor(user)) {
      const attendance = await getSalonAttendanceService({
        salonId: query.salonId,
        branchId: query.branchId,
        staffId: query.staffId,
        search: query.search,
        status: query.attendanceStatus as AttendanceStatus | undefined,
        page: query.page,
        limit: query.limit,
        startDate: dated.startDate,
        endDate: dated.endDate,
      }, user.userId, user.roles);
      return { items: attendance.attendances, pagination: attendance.pagination };
    }
    const membership = await prisma.salonStaff.findFirst({
      where: { userId: user.userId, isActive: true, ...(query.salonId ? { salonId: query.salonId } : {}) },
      select: { id: true },
    });
    if (!membership || (query.staffId && query.staffId !== membership.id)) {
      throw Object.assign(new Error("You may only view your own attendance."), { status: 403, code: "ATTENDANCE_ACCESS_DENIED" });
    }
    return getStaffAttendanceRecordsService(membership.id, user.userId, user.roles, { ...dated, ...query });
  }

  const staffPage = await getAllStaffService(user.userId, user.roles, { ...query, ...dated });
  const items = Array.isArray(staffPage) ? staffPage : (staffPage as { items?: Array<Record<string, unknown>> }).items ?? [];
  const staffIds = items.map((item) => String(item.id ?? "")).filter(Boolean);
  const groupedBookings = staffIds.length ? await prisma.booking.groupBy({
    by: ["staffId", "status"],
    where: {
      staffId: { in: staffIds },
      ...(dated.startDate ? { bookingDate: { gte: resolveDateRange(dated).start } } : {}),
      ...(dated.endDate ? { bookingDate: { lt: resolveDateRange(dated).endExclusive } } : {}),
    },
    _count: { _all: true },
    _sum: { totalPaid: true },
  }) : [];
  const performance = new Map<string, { bookings: number; completedBookings: number; revenue: number }>();
  for (const row of groupedBookings) {
    if (!row.staffId) continue;
    const current = performance.get(row.staffId) ?? { bookings: 0, completedBookings: 0, revenue: 0 };
    current.bookings += row._count._all;
    if (row.status === "DONE") {
      current.completedBookings += row._count._all;
      current.revenue += row._sum.totalPaid ?? 0;
    }
    performance.set(row.staffId, current);
  }
  const enriched = items.map((item) => ({
    ...item,
    performance: performance.get(String(item.id ?? "")) ?? { bookings: 0, completedBookings: 0, revenue: 0 },
  }));
  if (query.staffId && (isAdmin(user) || isVendor(user))) {
    const selected = await getStaffPerformanceService(query.staffId, user.userId, user.roles);
    return { ...pageResult(enriched, enriched.length, query.page, query.limit), selectedPerformance: selected };
  }
  return Array.isArray(staffPage) ? enriched : { ...(staffPage as Record<string, unknown>), items: enriched };
}

async function customerReport(type: string, query: ReportQuery, user: ReportActor) {
  const dated = withDateRange(query);
  if (!isAdmin(user) && !isVendor(user)) {
    const memberships = await prisma.salonStaff.findMany({
      where: { userId: user.userId, isActive: true },
      select: { id: true, salonId: true, salon: { select: { parentId: true } } },
    });
    const selectedLocation = query.salonId
      ? await prisma.salon.findUnique({ where: { id: query.salonId }, select: { id: true, parentId: true } })
      : undefined;
    const scopedMemberships = memberships.filter((membership) => {
      if (query.branchId) return membership.salonId === query.branchId;
      if (!selectedLocation) return true;
      return selectedLocation.parentId
        ? membership.salonId === selectedLocation.id
        : membership.salonId === selectedLocation.id || membership.salon.parentId === selectedLocation.id;
    });
    if (query.staffId && !scopedMemberships.some(({ id }) => id === query.staffId)) {
      throw Object.assign(new Error("You may only view your own customer report."), { status: 403, code: "STAFF_ACCESS_DENIED" });
    }
    if (!scopedMemberships.length) return pageResult([], 0, query.page, query.limit);
    const bookingScopes = scopedMemberships
      .filter(({ id }) => !query.staffId || id === query.staffId)
      .map(({ id, salonId, salon }) => salon.parentId
        ? { staffId: id, salonId: salon.parentId, branchId: salonId }
        : { staffId: id, salonId, branchId: null });
    const where: Prisma.BookingWhereInput = {
      OR: bookingScopes,
      ...(query.customerId ? { customerId: query.customerId } : {}),
      ...(dated.startDate || dated.endDate ? {
        bookingDate: {
          ...(dated.startDate ? { gte: resolveDateRange(dated).start } : {}),
          ...(dated.endDate ? { lt: resolveDateRange(dated).endExclusive } : {}),
        },
      } : {}),
    };
    const customers = await prisma.booking.findMany({
      where,
      distinct: ["customerId"],
      select: { customer: { select: { id: true, firstName: true, lastName: true, phone: true, email: true, gender: true, isActive: true, createdAt: true } } },
      orderBy: { customerId: "asc" },
    });
    const rows = customers.map(({ customer }) => ({
      id: customer.id,
      name: `${customer.firstName} ${customer.lastName ?? ""}`.trim(),
      mobile: customer.phone,
      email: customer.email,
      gender: customer.gender,
      registrationDate: customer.createdAt,
      status: customer.isActive ? "ACTIVE" : "INACTIVE",
    }));
    return pageResult(rows.slice((query.page - 1) * query.limit, query.page * query.limit), rows.length, query.page, query.limit);
  }
  if (type === "customers-summary") {
    const result = await customerService.getAllCustomers(query.salonId ?? "all", { ...dated, ...query, page: 1, limit: 1 }, isAdmin(user) ? undefined : user.userId);
    return { summary: { totalCustomers: result.meta.total }, pagination: result.meta };
  }
  const result = await customerService.getAllCustomers(query.salonId ?? "all", { ...dated, ...query }, isAdmin(user) ? undefined : user.userId);
  return {
    items: result.customers,
    pagination: {
      ...result.meta,
      totalPages: result.meta.pages,
      hasNextPage: result.meta.page < result.meta.pages,
      hasPreviousPage: result.meta.page > 1,
    },
  };
}

async function serviceReport(query: ReportQuery, user: ReportActor) {
  const selectedLocation = query.branchId ?? query.salonId ?? "all";
  const dated = resolveDateRange(query);
  const result = await getSalonServicesService(selectedLocation, user.userId, user.roles, query);
  const services = result.services;
  const serviceIds = services.map((service) => service.id);
  const bookingWhere: Prisma.BookingServiceWhereInput = {
    serviceId: { in: serviceIds },
    ...(query.staffId ? { staffId: query.staffId } : {}),
    ...(query.branchId ? { booking: { branchId: query.branchId } } : {}),
    ...(dated.start || dated.endExclusive ? {
      booking: {
        ...((query.branchId ? { branchId: query.branchId } : {})),
        bookingDate: {
          ...(dated.start ? { gte: dated.start } : {}),
          ...(dated.endExclusive ? { lt: dated.endExclusive } : {}),
        },
      },
    } : {}),
  };
  const [bookings, invoiceRevenue] = serviceIds.length
    ? await Promise.all([
      prisma.bookingService.groupBy({
        by: ["serviceId", "status"],
        where: bookingWhere,
        _count: { _all: true },
      }),
      prisma.billingInvoiceItem.groupBy({
        by: ["serviceId"],
        where: {
          serviceId: { in: serviceIds },
          status: "ACTIVE",
          invoice: {
            status: "ISSUED",
            ...(query.branchId ? { branchId: query.branchId } : {}),
            ...(dated.start || dated.endExclusive ? {
              invoiceDate: {
                ...(dated.start ? { gte: dated.start } : {}),
                ...(dated.endExclusive ? { lt: dated.endExclusive } : {}),
              },
            } : {}),
          },
        },
        _sum: { amount: true },
      }),
    ])
    : [[], []];
  const bookingStats = new Map<string, { bookings: number; completed: number; cancelled: number }>();
  for (const row of bookings) {
    if (!row.serviceId) continue;
    const current = bookingStats.get(row.serviceId) ?? { bookings: 0, completed: 0, cancelled: 0 };
    current.bookings += row._count._all;
    if (row.status === "COMPLETED") current.completed += row._count._all;
    if (row.status === "CANCELLED") current.cancelled += row._count._all;
    bookingStats.set(row.serviceId, current);
  }
  const revenueByService = new Map(invoiceRevenue.map((row) => [row.serviceId, Number(row._sum.amount ?? 0)]));
  const items = services.map((service) => ({
    ...service,
    totalBookings: bookingStats.get(service.id)?.bookings ?? 0,
    completedServiceCount: bookingStats.get(service.id)?.completed ?? 0,
    cancelledServiceCount: bookingStats.get(service.id)?.cancelled ?? 0,
    revenueGenerated: revenueByService.get(service.id) ?? 0,
  }));
  const allItems = items;
  const total = result.meta.total;
  const active = result.meta.activeCount;
  const inactive = result.meta.inactiveCount;
  const popularity = [...allItems].sort((a, b) => b.totalBookings - a.totalBookings);
  return {
    summary: {
      totalAvailableServices: total,
      activeServices: active,
      inactiveServices: inactive,
      totalBookings: allItems.reduce((sum, service) => sum + service.totalBookings, 0),
      revenueGenerated: allItems.reduce((sum, service) => sum + service.revenueGenerated, 0),
      mostPopularService: popularity[0]?.name ?? null,
      leastPopularService: popularity[popularity.length - 1]?.name ?? null,
    },
    items: allItems,
    pagination: {
      ...result.meta,
      total,
      totalPages: result.meta.pages,
      hasNextPage: result.meta.page < result.meta.pages,
      hasPreviousPage: result.meta.page > 1,
    },
  };
}

async function billingReport(type: string, query: ReportQuery, user: ReportActor) {
  const range = resolveDateRange(query);
  const startDate = range.start?.toISOString();
  const endDate = range.endExclusive ? new Date(range.endExclusive.getTime() - 1).toISOString() : undefined;
  const actor: BillingActor = { userId: user.userId, roles: user.roles, salonId: user.salonId };
  const filters = {
    salonId: query.salonId,
    branchId: query.branchId,
    startDate,
    endDate,
    page: query.page,
    limit: query.limit,
    search: query.search,
    customerId: query.customerId,
    staffId: query.staffId,
    paymentMethod: query.paymentMethod,
    paymentStatus: query.paymentStatus,
  };
  const [invoices, analytics] = await Promise.all([
    listInvoices(actor, { ...filters, page: query.page, limit: query.limit }),
    billingAnalyticsReport(actor, filters),
  ]);
  if (type === "revenue") {
    return { summary: analytics, paymentMethods: analytics.paymentMethods };
  }
  const paymentMethods = invoices.items.length
    ? await prisma.payment.findMany({
      where: { invoiceId: { in: invoices.items.map((invoice) => invoice.id) }, status: "COMPLETED" },
      select: { invoiceId: true, method: true },
    })
    : [];
  const methodsByInvoice = new Map<string, Set<string>>();
  for (const payment of paymentMethods) {
    if (!payment.invoiceId) continue;
    const methods = methodsByInvoice.get(payment.invoiceId) ?? new Set<string>();
    methods.add(payment.method);
    methodsByInvoice.set(payment.invoiceId, methods);
  }
  return {
    summary: analytics,
    items: invoices.items.map((invoice) => ({
      ...invoice,
      services: invoice.items.filter((item) => item.itemType !== "PRODUCT" && item.status === "ACTIVE").map((item) => item.serviceName),
      products: invoice.items.filter((item) => item.itemType === "PRODUCT" && item.status === "ACTIVE").map((item) => item.serviceName),
      totalAmount: Number(invoice.grandTotal),
      paidAmount: Number(invoice.amountPaid),
      pendingAmount: Number(invoice.balanceDue),
      gst: Number(invoice.totalGst),
      paymentMethod: [...(methodsByInvoice.get(invoice.id) ?? new Set<string>())].join(", "),
    })),
    pagination: invoices.pagination,
    paymentMethods: analytics.paymentMethods,
  };
}

async function customerRetentionReport(query: ReportQuery, user: ReportActor) {
  const dated = resolveDateRange(query);
  let staffScope: Prisma.BookingWhereInput = {};
  if (!isAdmin(user) && !isVendor(user)) {
    const memberships = await prisma.salonStaff.findMany({
      where: { userId: user.userId, isActive: true },
      select: { id: true, salonId: true, salon: { select: { parentId: true } } },
    });
    const selectedLocation = query.salonId
      ? await prisma.salon.findUnique({ where: { id: query.salonId }, select: { id: true, parentId: true } })
      : undefined;
    const allowedMemberships = memberships.filter((membership) => {
      if (query.branchId) return membership.salonId === query.branchId;
      if (!selectedLocation) return true;
      return selectedLocation.parentId
        ? membership.salonId === selectedLocation.id
        : membership.salonId === selectedLocation.id || membership.salon.parentId === selectedLocation.id;
    });
    if (query.staffId && !allowedMemberships.some(({ id }) => id === query.staffId)) {
      throw Object.assign(new Error("You may only view your own customer retention data."), { status: 403, code: "STAFF_ACCESS_DENIED" });
    }
    if (!allowedMemberships.length) return { ...pageResult([], 0, query.page, query.limit), summary: { returningCustomers: 0, bookingsByReturningCustomers: 0 } };
    const bookingScopes = allowedMemberships
      .filter(({ id }) => !query.staffId || id === query.staffId)
      .map(({ id, salonId, salon }) => salon.parentId
        ? { salonId: salon.parentId, branchId: salonId, staffId: id }
        : { salonId, branchId: null, staffId: id });
    staffScope = { OR: bookingScopes };
  }
  const bookingWhere: Prisma.BookingWhereInput = {
    ...staffScope,
    ...(isVendor(user) ? { salon: { ownerId: user.userId } } : {}),
    ...(query.salonId ? { salonId: query.salonId } : {}),
    ...(query.branchId ? { branchId: query.branchId } : {}),
    ...(query.staffId ? { staffId: query.staffId } : {}),
    ...(query.customerId ? { customerId: query.customerId } : {}),
    ...(query.bookingStatus ? { status: query.bookingStatus } : {}),
    ...(dated.start || dated.endExclusive ? {
      bookingDate: {
        ...(dated.start ? { gte: dated.start } : {}),
        ...(dated.endExclusive ? { lt: dated.endExclusive } : {}),
      },
    } : {}),
  };
  const grouped = await prisma.booking.groupBy({
    by: ["customerId"],
    where: bookingWhere,
    _count: { _all: true },
    _sum: { totalPaid: true },
    _min: { bookingDate: true },
    _max: { bookingDate: true },
  });
  const returning = grouped
    .filter((row) => row._count._all > 1)
    .sort((left, right) => right._count._all - left._count._all || left.customerId.localeCompare(right.customerId));
  const total = returning.length;
  const pageRows = returning.slice((query.page - 1) * query.limit, query.page * query.limit);
  const customers = await prisma.user.findMany({
    where: { id: { in: pageRows.map((row) => row.customerId) } },
    select: { id: true, firstName: true, lastName: true, phone: true, email: true },
  });
  const customersById = new Map(customers.map((customer) => [customer.id, customer]));
  return {
    summary: {
      returningCustomers: total,
      bookingsByReturningCustomers: returning.reduce((sum, row) => sum + row._count._all, 0),
    },
    items: pageRows.map((row) => {
      const customer = customersById.get(row.customerId);
      return {
        customerId: row.customerId,
        customerName: customer ? `${customer.firstName} ${customer.lastName ?? ""}`.trim() : null,
        mobile: customer?.phone ?? null,
        email: customer?.email ?? null,
        totalVisits: row._count._all,
        lifetimeSpending: Number(row._sum.totalPaid ?? 0),
        firstVisit: row._min.bookingDate,
        lastVisit: row._max.bookingDate,
      };
    }),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
      hasNextPage: query.page * query.limit < total,
      hasPreviousPage: query.page > 1 && total > 0,
    },
  };
}

async function paymentReport(query: ReportQuery, user: ReportActor) {
  const admin = isAdmin(user);
  const vendor = isVendor(user);
  let locations: Array<{ id: string; parentId: string | null }> | undefined;
  if (admin) {
    if (query.vendorId) {
      locations = await prisma.salon.findMany({
        where: { OR: [{ ownerId: query.vendorId, parentId: null }, { parent: { ownerId: query.vendorId } }] },
        select: { id: true, parentId: true },
      });
    } else if (query.salonId || query.branchId) {
      const locationId = query.branchId ?? query.salonId!;
      const selected = await prisma.salon.findUnique({ where: { id: locationId }, select: { id: true, parentId: true } });
      locations = selected
        ? selected.parentId
          ? [selected, { id: selected.parentId, parentId: null }]
          : await prisma.salon.findMany({ where: { OR: [{ id: selected.id }, { parentId: selected.id }] }, select: { id: true, parentId: true } })
        : [];
    }
  } else if (vendor) {
    locations = await prisma.salon.findMany({
      where: { OR: [{ ownerId: user.userId }, { parent: { ownerId: user.userId } }] },
      select: { id: true, parentId: true },
    });
  } else {
    const memberships = await prisma.salonStaff.findMany({
      where: { userId: user.userId, isActive: true },
      select: { salon: { select: { id: true, parentId: true } } },
    });
    locations = memberships.map(({ salon }) => salon);
  }

  if (locations) {
    const allowedIds = new Set(locations.map(({ id }) => id));
    if (query.salonId && !allowedIds.has(query.salonId)) {
      const selected = await prisma.salon.findUnique({ where: { id: query.salonId }, select: { parentId: true } });
      if (!selected?.parentId || !allowedIds.has(selected.parentId)) {
        throw Object.assign(new Error("You do not have access to this salon."), { status: 403, code: "SALON_ACCESS_DENIED" });
      }
    }
    if (query.branchId && !allowedIds.has(query.branchId)) {
      const selected = await prisma.salon.findUnique({ where: { id: query.branchId }, select: { parentId: true } });
      if (!selected?.parentId || !allowedIds.has(selected.parentId)) {
        throw Object.assign(new Error("You do not have access to this branch."), { status: 403, code: "BRANCH_ACCESS_DENIED" });
      }
    }
  }

  let rootIds = locations?.map(({ id, parentId }) => parentId ?? id);
  let branchIds = locations?.filter(({ parentId }) => Boolean(parentId)).map(({ id }) => id);
  let directRootIds = vendor || admin
    ? rootIds
    : locations?.filter(({ parentId }) => !parentId).map(({ id }) => id);
  const selectedBranchId = query.branchId
    ?? (query.salonId && locations?.find(({ id }) => id === query.salonId)?.parentId ? query.salonId : undefined);

  if (query.salonId && !selectedBranchId) {
    rootIds = [query.salonId];
    branchIds = locations?.filter(({ parentId }) => parentId === query.salonId).map(({ id }) => id);
    directRootIds = directRootIds?.filter((id) => id === query.salonId);
  }
  if (selectedBranchId) {
    const branch = await prisma.salon.findUnique({ where: { id: selectedBranchId }, select: { parentId: true } });
    rootIds = branch?.parentId ? [branch.parentId] : [];
    branchIds = branch?.parentId ? [selectedBranchId] : [];
    directRootIds = [];
  }

  const scopedLocations = locations !== undefined;
  const invoiceClauses: Prisma.BillingInvoiceWhereInput[] = [];
  if (!scopedLocations) {
    invoiceClauses.push({});
  } else {
    if (directRootIds?.length) invoiceClauses.push({ salonId: { in: directRootIds }, branchId: null });
    if (branchIds?.length) invoiceClauses.push({ branchId: { in: branchIds } });
    if (!invoiceClauses.length) invoiceClauses.push({ id: "__no_access__" });
  }
  if (rootIds && !selectedBranchId) {
    for (const clause of invoiceClauses) clause.salonId = clause.salonId ?? { in: rootIds };
  }
  const invoiceScope: Prisma.BillingInvoiceWhereInput = { OR: invoiceClauses };

  const bookingClauses: Prisma.BookingWhereInput[] = [];
  if (!scopedLocations) {
    bookingClauses.push({});
  } else {
    if (directRootIds?.length) bookingClauses.push({ salonId: { in: directRootIds }, branchId: null });
    if (branchIds?.length) bookingClauses.push({ branchId: { in: branchIds } });
    if (!bookingClauses.length) bookingClauses.push({ id: "__no_access__" });
  }
  if (rootIds && !selectedBranchId) {
    for (const clause of bookingClauses) clause.salonId = clause.salonId ?? { in: rootIds };
  }
  const invoiceFilters: Prisma.BillingInvoiceWhereInput = {
    AND: [
      invoiceScope,
      ...(query.customerId ? [{ customerId: query.customerId }] : []),
      ...(query.invoiceId ? [{ id: query.invoiceId }] : []),
    ],
  };
  const bookingFilters: Prisma.BookingWhereInput = {
    AND: [
      { OR: bookingClauses },
      ...(query.customerId ? [{ customerId: query.customerId }] : []),
    ],
  };
  const relationFilters: Prisma.PaymentWhereInput[] = [];
  if (!query.invoiceId) relationFilters.push({ booking: { is: bookingFilters } });
  relationFilters.push({ invoice: { is: invoiceFilters } });
  const dated = resolveDateRange(query);
  const where: Prisma.PaymentWhereInput = {
    AND: [
      { OR: relationFilters },
      ...(query.transactionStatus ? [{ status: query.transactionStatus }] : []),
      ...(query.paymentMethod ? [{ method: query.paymentMethod }] : []),
      ...(dated.start || dated.endExclusive ? [{ createdAt: { ...(dated.start ? { gte: dated.start } : {}), ...(dated.endExclusive ? { lt: dated.endExclusive } : {}) } }] : []),
    ],
  };
  const [items, total, collected, refunds] = await Promise.all([
    prisma.payment.findMany({
      where,
      include: {
        invoice: { select: { invoiceNumber: true, customerName: true, customerMobile: true, branchName: true } },
        booking: {
          select: {
            bookingNumber: true,
            bookingDate: true,
            branch: { select: { name: true } },
            customer: { select: { firstName: true, lastName: true, phone: true } },
          },
        },
        refunds: true,
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.payment.count({ where }),
    prisma.payment.aggregate({ where: { AND: [where, { status: PaymentStatus.COMPLETED }] }, _sum: { amount: true } }),
    prisma.paymentRefund.aggregate({ where: { payment: { is: where }, status: "PROCESSED" }, _sum: { amount: true } }),
  ]);
  return {
    ...pageResult(items, total, query.page, query.limit),
    summary: {
      collectedAmount: collected._sum.amount ?? 0,
      refundedAmount: refunds._sum.amount ?? 0,
    },
  };
}

export const reportDataService = {
  async get(type: string, rawQuery: ReportQuery, user: ReportActor) {
    const query = withDateRange(rawQuery);
    await assertLocationAccess(query, user);

    switch (type) {
      case "dashboard": {
        const period = query.period === "yesterday" ? "yesterday"
          : query.period === "thisWeek" ? "thisWeek"
            : query.period === "thisMonth" ? "thisMonth"
              : query.period === "lastMonth" ? "lastMonth"
                : query.period === "last7days" ? "7d"
                  : query.period === "last30days" ? "30d"
                    : query.period === "custom" || query.startDate || query.endDate ? "custom" : "today";
        const stats = await dashboardService.getDashboard({
          salonId: query.salonId,
          branchId: query.branchId,
          vendorId: query.vendorId,
          staffId: query.staffId,
          startDate: query.startDate,
          endDate: query.endDate,
          period,
        }, user);
        const permissions = await getEffectivePermissions(user.userId, query.branchId ?? query.salonId ?? user.salonId);
        const visibleReports = new Set(visibleReportMenuItems(user.roles, permissions).map((item) => item.id));
        const can = (type: string) => visibleReports.has(`reports-${type}`);
        const bookings = can("bookings");
        const customers = can("customers");
        const services = can("services");
        const staff = can("staff");
        const inventory = can("inventory");
        const billing = can("billing");
        const expenses = can("expenses");
        const branches = can("branches");
        const result = asRecord(stats);
        const summary = asRecord(result.summary);
        const kpis = asRecord(result.kpis);
        const dashboardSummary = asRecord(result.dashboardSummary);
        const todaySummary = asRecord(dashboardSummary.today);
        const monthSummary = asRecord(dashboardSummary.month);
        return {
          ...result,
          summary: {
            ...summary,
            revenue: billing ? summary.revenue : undefined,
            totalRevenue: billing ? summary.totalRevenue : undefined,
            todayRevenue: billing ? summary.todayRevenue : undefined,
            monthlyRevenue: billing ? summary.monthlyRevenue : undefined,
            totalBookings: bookings ? summary.totalBookings : undefined,
            bookings: bookings ? summary.bookings : undefined,
            totalCustomers: customers ? summary.totalCustomers : undefined,
            customers: customers ? summary.customers : undefined,
            totalServices: services ? summary.totalServices : undefined,
            services: services ? summary.services : undefined,
            totalStaff: staff ? summary.totalStaff : undefined,
            staff: staff ? summary.staff : undefined,
          },
          kpis: result.kpis ? {
            ...kpis,
            todayRevenue: billing ? kpis.todayRevenue : undefined,
            monthlyRevenue: billing ? kpis.monthlyRevenue : undefined,
            pendingPayments: billing ? kpis.pendingPayments : undefined,
            todayAppointments: bookings ? kpis.todayAppointments : undefined,
            totalBookings: bookings ? kpis.totalBookings : undefined,
            cancelledBookings: bookings ? kpis.cancelledBookings : undefined,
            totalCustomers: customers ? kpis.totalCustomers : undefined,
            newCustomers: customers ? kpis.newCustomers : undefined,
          } : undefined,
          bookingAnalytics: bookings ? result.bookingAnalytics : undefined,
          bookingTrend: bookings ? result.bookingTrend : undefined,
          recentBookings: bookings ? result.recentBookings : undefined,
          upcoming: bookings ? result.upcoming : undefined,
          inventory: inventory ? result.inventory : undefined,
          inventorySummary: inventory ? result.inventorySummary : undefined,
          revenueAnalytics: billing ? result.revenueAnalytics : undefined,
          revenueTrend: billing ? result.revenueTrend : undefined,
          revenueOverview: billing ? result.revenueOverview : undefined,
          topServices: services ? result.topServices : undefined,
          serviceRevenue: services ? result.serviceRevenue : undefined,
          topStaff: staff ? result.topStaff : undefined,
          topPerformers: staff ? result.topPerformers : undefined,
          attendance: staff ? result.attendance : undefined,
          recentCustomers: customers ? result.recentCustomers : undefined,
          branchPerformance: branches ? result.branchPerformance : undefined,
          dashboardSummary: result.dashboardSummary ? {
            ...dashboardSummary,
            today: {
              ...todaySummary,
              salesAmount: billing ? todaySummary.salesAmount : undefined,
              billCount: billing ? todaySummary.billCount : undefined,
              cashCollected: billing ? todaySummary.cashCollected : undefined,
              upiCollected: billing ? todaySummary.upiCollected : undefined,
              appointmentCount: bookings ? todaySummary.appointmentCount : undefined,
              completedAppointmentCount: bookings ? todaySummary.completedAppointmentCount : undefined,
            },
            month: {
              ...monthSummary,
              salesAmount: billing ? monthSummary.salesAmount : undefined,
              expenseAmount: expenses ? monthSummary.expenseAmount : undefined,
              approximateProfit: billing && expenses ? monthSummary.approximateProfit : undefined,
              customerCount: customers ? monthSummary.customerCount : undefined,
              inactiveCustomerCount: customers ? monthSummary.inactiveCustomerCount : undefined,
            },
          } : undefined,
        };
      }
      case "staff":
      case "attendance":
      case "staff-performance":
        return staffReport(type, query, user);
      case "services":
        return serviceReport(query, user);
      case "inventory":
      case "inventory-low-stock":
      case "inventory-out-of-stock":
      case "inventory-stock-movement":
      case "inventory-consumption":
        return inventoryReport(type, query, user);
      case "bookings": {
        const params = {
          ...query,
          startDate: query.startDate,
          endDate: query.endDate,
          page: query.page,
          limit: query.limit,
        };
        let result;
        let staffScopeId: string | undefined;
        if (isAdmin(user) || isVendor(user)) {
          result = await bookingService.getAllBookings(query.salonId, params, isAdmin(user) ? undefined : user.userId, false, isVendor(user));
        } else {
          const memberships = await prisma.salonStaff.findMany({
            where: { userId: user.userId, isActive: true, ...(query.salonId ? { salonId: query.salonId } : {}) },
            select: { id: true, salonId: true },
          });
          if (!memberships.length) return { ...pageResult([], 0, query.page, query.limit), summary: {} };
          if (query.salonId && !memberships.some(({ salonId }) => salonId === query.salonId)) {
            throw Object.assign(new Error("You do not have access to this salon."), { status: 403, code: "SALON_ACCESS_DENIED" });
          }
          if (query.staffId && !memberships.some(({ id }) => id === query.staffId)) {
            throw Object.assign(new Error("You may only view your own bookings."), { status: 403, code: "BOOKING_ACCESS_DENIED" });
          }
          staffScopeId = memberships.find(({ id }) => id === query.staffId)?.id ?? memberships[0].id;
          result = await bookingService.getAllBookings(query.salonId ?? memberships[0].salonId, {
            ...params,
            staffId: staffScopeId,
          });
        }
        const dashboard = await dashboardService.getDashboard({
          salonId: query.salonId,
          branchId: query.branchId,
          vendorId: query.vendorId,
          staffId: staffScopeId ?? query.staffId,
          startDate: query.startDate,
          endDate: query.endDate,
          period: query.period,
        }, user);
        const meta = result.meta;
        return {
          items: result.bookings,
          pagination: {
            ...meta,
            hasNextPage: meta.page * meta.limit < meta.total,
            hasPreviousPage: meta.page > 1 && meta.total > 0,
          },
          summary: {
            ...result.stats,
            ...dashboard.bookingAnalytics,
            todayBookings: result.stats.todayBookings,
            upcomingBookings: dashboard.upcoming?.length ?? 0,
          },
        };
      }
      case "customers":
      case "customers-summary":
        return customerReport(type, query, user);
      case "customer-retention":
        return customerRetentionReport(query, user);
      case "billing":
      case "revenue":
      case "gst":
        return billingReport(type, query, user);
      case "product-sales": {
        const range = resolveDateRange(query);
        const actor: BillingActor = { userId: user.userId, roles: user.roles, salonId: user.salonId };
        return billingProductSalesReport(actor, {
          salonId: query.salonId,
          branchId: query.branchId,
          startDate: range.start?.toISOString(),
          endDate: range.endExclusive ? new Date(range.endExclusive.getTime() - 1).toISOString() : undefined,
          page: query.page,
          limit: query.limit,
          search: query.search,
          customerId: query.customerId,
          staffId: query.staffId,
          paymentMethod: query.paymentMethod,
          paymentStatus: query.paymentStatus,
          productId: query.productId,
          categoryId: query.categoryId,
        });
      }
      case "expenses": {
        const result = await expensesService.list(expenseListQuerySchema.parse({
          page: query.page,
          limit: query.limit,
          search: query.search,
          startDate: query.startDate,
          endDate: query.endDate,
          vendorId: query.vendorId,
          salonId: query.salonId,
          branchId: query.branchId,
          categoryId: query.categoryId,
          paymentMethod: query.paymentMethod,
          status: query.status === "ACTIVE" || query.status === "VOID" ? query.status : undefined,
          sortBy: query.sortBy === "amount" || query.sortBy === "createdAt" || query.sortBy === "category" ? query.sortBy : "expenseDate",
          sortOrder: query.sortOrder,
        }), user);
        return result;
      }
      case "branches": {
        const dashboard = await dashboardService.getDashboard({ salonId: query.salonId, branchId: query.branchId, vendorId: query.vendorId, startDate: query.startDate, endDate: query.endDate, period: query.period }, user);
        const rows = dashboard.branchPerformance ?? [];
        return pageResult(rows.slice((query.page - 1) * query.limit, query.page * query.limit), rows.length, query.page, query.limit);
      }
      case "coupons":
        return listOwnedCoupons(isAdmin(user) ? undefined : user.userId, isAdmin(user) ? "ADMIN" : "VENDOR", query);
      case "payments": {
        return paymentReport(query, user);
      }
      case "subscriptions": {
        const where: Prisma.SubscriptionWhereInput = query.vendorId ? { vendorId: query.vendorId } : {};
        const [items, total, counts, payments] = await Promise.all([
          prisma.subscription.findMany({
            where,
            include: { vendor: { select: { firstName: true, lastName: true, email: true } }, plan: { select: { name: true, code: true } } },
            orderBy: { createdAt: "desc" },
            skip: (query.page - 1) * query.limit,
            take: query.limit,
          }),
          prisma.subscription.count({ where }),
          prisma.subscription.groupBy({ by: ["status"], where, _count: { _all: true } }),
          prisma.subscriptionPayment.aggregate({ where: { ...(query.vendorId ? { vendorId: query.vendorId } : {}), status: SubscriptionPaymentStatus.SUCCESS }, _sum: { amount: true } }),
        ]);
        return {
          ...pageResult(items, total, query.page, query.limit),
          summary: {
            totalVendors: new Set(items.map((item) => item.vendorId)).size,
            byStatus: counts.map((row) => ({ status: row.status, count: row._count._all })),
            paidSubscriptionRevenue: payments._sum.amount ?? 0,
          },
        };
      }
      default:
        throw Object.assign(new Error("Unknown report type."), { status: 404, code: "REPORT_NOT_FOUND" });
    }
  },
};
