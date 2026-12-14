import { Prisma } from "@prisma/client";
import { prisma } from "../../infrastructure/database/prisma";
import { getEffectivePermissions } from "../rbac/rbac.service";
import { inventoryService } from "../inventory/inventory.service";
import type { InventoryQuery } from "../inventory/inventory.types";
import { isVendorUser } from "../../common/utils/role.util";
import { isModuleEnabledForActor } from "../subscription/module-access.middleware";
import { reportDefinitions, visibleReportMenuItems } from "./reports.access";
import { assertLocationAccess, resolveDateRange, type ReportActor } from "./reports.data.service";
import type { ReportQuery } from "./reports.validation";

type ReportLocation = { id: string; parentId: string | null };
type BusinessScope =
  | { OR: Array<{ salonId: string; branchId?: string | null }> }
  | { id: string }
  | Record<string, never>;

const isAdmin = (user: ReportActor) => user.roles.some((role) => role === "ADMIN" || role === "SUPER_ADMIN");
const isVendor = (user: ReportActor) => isVendorUser(user.roles);

function reportCategory(moduleKey: string) {
  switch (moduleKey) {
    case "dashboard": return "Overview";
    case "staff_management": return "Staff";
    case "booking_management": return "Bookings";
    case "billing":
    case "payment_wallet": return "Billing";
    case "customer_management": return "Customers";
    case "inventory_management": return "Inventory";
    case "service_management": return "Services";
    default: return "Additional";
  }
}

async function reportLocations(query: ReportQuery, user: ReportActor): Promise<ReportLocation[] | undefined> {
  if (isAdmin(user) && !query.vendorId && !query.salonId && !query.branchId) return undefined;

  const where: Prisma.SalonWhereInput = isAdmin(user)
    ? query.vendorId
      ? { OR: [{ ownerId: query.vendorId }, { parent: { ownerId: query.vendorId } }] }
      : {}
    : isVendor(user)
      ? { OR: [{ ownerId: user.userId }, { parent: { ownerId: user.userId } }] }
      : { staff: { some: { userId: user.userId, isActive: true } } };
  let locations = await prisma.salon.findMany({ where, select: { id: true, parentId: true } });

  if (query.branchId) return locations.filter(({ id }) => id === query.branchId);
  if (query.salonId) {
    const selected = await prisma.salon.findUnique({
      where: { id: query.salonId },
      select: { id: true, parentId: true },
    });
    locations = selected?.parentId
      ? locations.filter(({ id }) => id === selected.id)
      : locations.filter(({ id, parentId }) => id === query.salonId || parentId === query.salonId);
  }
  return locations;
}

function businessScope(
  locations: ReportLocation[] | undefined,
  user: ReportActor,
): BusinessScope {
  if (!locations) return {};
  const scopes = locations.map((location) => location.parentId
    ? { salonId: location.parentId, branchId: location.id }
    : isAdmin(user) || isVendor(user)
      ? { salonId: location.id }
      : { salonId: location.id, branchId: null });
  return scopes.length ? { OR: scopes } : { id: "__no_access__" };
}

function paginationTotal(value: unknown): number {
  if (!value || typeof value !== "object") return 0;
  const pagination = (value as { pagination?: { total?: number } }).pagination;
  return typeof pagination?.total === "number" ? pagination.total : 0;
}

export const reportsDiscoveryService = {
  async list(query: ReportQuery, user: ReportActor) {
    await assertLocationAccess(query, user);
    const locations = await reportLocations(query, user);
    const locationIds = locations?.map(({ id }) => id);
    const scope = businessScope(locations, user);
    const dateRange = resolveDateRange(query);
    const dateWhere = dateRange.start || dateRange.endExclusive
      ? { ...(dateRange.start ? { gte: dateRange.start } : {}), ...(dateRange.endExclusive ? { lt: dateRange.endExclusive } : {}) }
      : undefined;
    const bookingWhere: Prisma.BookingWhereInput = {
      AND: [
        scope,
        ...(query.staffId ? [{ staffId: query.staffId }] : []),
        ...(query.customerId ? [{ customerId: query.customerId }] : []),
        ...(query.bookingStatus ? [{ status: query.bookingStatus }] : []),
        ...(query.bookingSource && ["APP", "WEB", "DIRECT_LINK", "WHATSAPP"].includes(query.bookingSource)
          ? [{ bookingSource: query.bookingSource as "APP" | "WEB" | "DIRECT_LINK" | "WHATSAPP" }]
          : []),
        ...(dateWhere ? [{ bookingDate: dateWhere }] : []),
      ],
    };
    const invoiceWhere: Prisma.BillingInvoiceWhereInput = {
      AND: [
        scope,
        ...(query.status && ["DRAFT", "ISSUED", "CANCELLED"].includes(query.status)
          ? [{ status: query.status as "DRAFT" | "ISSUED" | "CANCELLED" }]
          : []),
        ...(query.customerId ? [{ customerId: query.customerId }] : []),
        ...(query.staffId ? [{ items: { some: { staffId: query.staffId, status: "ACTIVE" } } }] : []),
        ...(query.paymentStatus ? [{ paymentStatus: query.paymentStatus }] : []),
        ...(query.paymentMethod ? [{ payments: { some: { method: query.paymentMethod } } }] : []),
        ...(dateWhere ? [{ invoiceDate: dateWhere }] : []),
      ],
    };
    const issuedInvoiceWhere: Prisma.BillingInvoiceWhereInput = { AND: [invoiceWhere, { status: "ISSUED" }] };
    const productVariantIds = query.productId || query.categoryId
      ? (await prisma.productVariant.findMany({
        where: {
          ...(query.productId ? { id: query.productId } : {}),
          ...(query.categoryId ? { product: { categoryId: query.categoryId } } : {}),
        },
        select: { id: true },
      })).map(({ id }) => id)
      : undefined;
    const directSalonWhere: Prisma.SalonStaffWhereInput = locationIds
      ? { salonId: { in: locationIds }, ...(query.staffId ? { id: query.staffId } : {}) }
      : query.staffId ? { id: query.staffId } : {};
    const dateFilter = dateWhere ? { gte: dateWhere.gte, lt: dateWhere.lt } : undefined;
    const inventoryQuery: InventoryQuery = {
      page: 1,
      limit: 1,
      vendorId: isAdmin(user) ? query.vendorId : undefined,
      salonId: query.salonId,
      branchId: query.branchId,
      productId: query.productId,
      categoryId: query.categoryId,
      staffId: query.staffId,
      serviceId: query.serviceId,
      startDate: dateRange.start?.toISOString(),
      endDate: dateRange.endExclusive ? new Date(dateRange.endExclusive.getTime() - 1).toISOString() : undefined,
    };
    const admin = isAdmin(user);
    const vendor = isVendor(user);
    const [staffCount, attendanceCount, serviceCount, bookingCount, returningCustomerGroups, customerCount, invoiceCount, revenueCount, expenseCount, branchCount, couponCount, paymentCount, gstCount, productSalesCount, inventory, stockMovements, effectivePermissions] = await Promise.all([
      prisma.salonStaff.count({ where: directSalonWhere }),
      prisma.attendance.count({
        where: {
          staff: locationIds ? { salonId: { in: locationIds } } : {},
          ...(query.staffId ? { staffId: query.staffId } : {}),
          ...(query.attendanceStatus ? { status: query.attendanceStatus } : {}),
          ...(dateFilter ? { date: dateFilter } : {}),
        },
      }),
      prisma.service.count({
        where: {
          ...(locationIds ? { salonId: { in: locationIds } } : {}),
          ...(query.serviceId ? { id: query.serviceId } : {}),
          ...(query.categoryId ? { categoryId: query.categoryId } : {}),
          ...(query.status === "ACTIVE" ? { isActive: true } : query.status === "INACTIVE" ? { isActive: false } : {}),
        },
      }),
      prisma.booking.count({
        where: {
          ...bookingWhere,
          ...(query.status && ["PENDING", "CONFIRMED", "CHECKED_IN", "IN_PROGRESS", "DONE", "CANCELLED", "NO_SHOW"].includes(query.status)
            ? { status: query.status as "PENDING" | "CONFIRMED" | "CHECKED_IN" | "IN_PROGRESS" | "DONE" | "CANCELLED" | "NO_SHOW" }
            : {}),
        },
      }),
      prisma.booking.groupBy({
        by: ["customerId"],
        where: bookingWhere,
        _count: { _all: true },
      }),
      prisma.salonCustomer.count({
        where: {
          ...(locationIds ? { salonId: { in: locationIds } } : {}),
          ...(query.customerId ? { userId: query.customerId } : {}),
          ...(dateFilter ? { createdAt: dateFilter } : {}),
        },
      }),
      prisma.billingInvoice.count({ where: invoiceWhere }),
      prisma.payment.count({
        where: {
          status: "COMPLETED",
          invoice: { is: issuedInvoiceWhere },
          ...(dateFilter ? { createdAt: dateFilter } : {}),
        },
      }),
      prisma.expense.count({
        where: {
          ...scope,
          status: query.status === "VOID" ? "VOID" : "ACTIVE",
          deletedAt: null,
          ...(query.branchId ? { branchId: query.branchId } : {}),
          ...(query.categoryId ? { categoryId: query.categoryId } : {}),
          ...(dateFilter ? { expenseDate: dateFilter } : {}),
        },
      }),
      prisma.salon.count({
        where: {
          parentId: query.salonId ?? (locations ? { in: locations.filter(({ parentId }) => !parentId).map(({ id }) => id) } : { not: null }),
          ...(query.branchId ? { id: query.branchId } : {}),
        },
      }),
      prisma.coupon.count({
        where: {
          ...(admin
            ? query.vendorId ? { ownerId: query.vendorId } : {}
            : vendor ? { ownerId: user.userId }
              : { salonId: { in: locationIds ?? [] } }),
          ...(query.branchId ? { branchId: query.branchId } : {}),
          ...(query.status === "ACTIVE" ? { isActive: true } : query.status === "INACTIVE" ? { isActive: false } : {}),
          ...(dateFilter ? { startAt: { lt: dateFilter.lt }, endAt: { gte: dateFilter.gte } } : {}),
        },
      }),
      prisma.payment.count({
        where: {
          OR: [{ invoice: { is: invoiceWhere } }, { booking: { is: bookingWhere } }],
          ...(query.transactionStatus ? { status: query.transactionStatus } : {}),
          ...(query.paymentMethod ? { method: query.paymentMethod } : {}),
          ...(dateFilter ? { createdAt: dateFilter } : {}),
        },
      }),
      prisma.billingInvoice.count({ where: { AND: [issuedInvoiceWhere, { totalGst: { gt: 0 } }] } }),
      prisma.billingInvoiceItem.count({
        where: {
          itemType: "PRODUCT",
          status: "ACTIVE",
          invoice: { is: issuedInvoiceWhere },
          ...(productVariantIds ? { productId: { in: productVariantIds } } : {}),
        },
      }),
      inventoryService.inventoryReport(user.userId, inventoryQuery, admin, vendor),
      inventoryService.stockMovementReport(user.userId, inventoryQuery, admin, vendor),
      getEffectivePermissions(user.userId, query.branchId ?? query.salonId ?? user.salonId),
    ]);

    const consumptionTypes = new Set(["SERVICE_CONSUMPTION", "DEFAULT_CONSUMPTION", "EXTRA_CONSUMPTION", "WASTAGE"]);
    const consumptionCount = stockMovements.summary.byType
      .filter(({ type }) => consumptionTypes.has(type))
      .reduce((sum, movement) => sum + movement.transactions, 0);
    const counts: Record<string, number> = {
      dashboard: staffCount + attendanceCount + serviceCount + bookingCount + customerCount + invoiceCount + expenseCount,
      staff: staffCount,
      attendance: attendanceCount,
      "staff-performance": staffCount,
      services: serviceCount,
      inventory: inventory.uniqueProducts,
      "inventory-low-stock": inventory.lowStock,
      "inventory-out-of-stock": inventory.outOfStock,
      "inventory-stock-movement": paginationTotal(stockMovements),
      "inventory-consumption": consumptionCount,
      bookings: bookingCount,
      customers: customerCount,
      "customers-summary": customerCount,
      "customer-retention": returningCustomerGroups.filter((row) => row._count._all > 1).length,
      billing: invoiceCount,
      revenue: revenueCount,
      gst: gstCount,
      "product-sales": productSalesCount,
      expenses: expenseCount,
      branches: branchCount,
      coupons: couponCount,
      payments: paymentCount,
      subscriptions: admin ? await prisma.subscription.count({ where: query.vendorId ? { vendorId: query.vendorId } : {} }) : 0,
    };
    const visible = new Set(visibleReportMenuItems(user.roles, effectivePermissions).map(({ id }) => id));
    const moduleKeys = [...new Set(reportDefinitions.map(({ moduleKey }) => moduleKey))];
    const moduleAvailability = await Promise.all(moduleKeys.map(async (moduleKey) => [
      moduleKey,
      await isModuleEnabledForActor(moduleKey, user, query.branchId ?? query.salonId ?? user.salonId),
    ] as const));
    const enabledModules = new Set(moduleAvailability.filter(([, enabled]) => enabled).map(([moduleKey]) => moduleKey));
    const canExport = admin || effectivePermissions.includes("reports.export");
    const exportFormats = canExport ? ["csv", "xlsx", "pdf", "html"] : [];
    return {
      reports: reportDefinitions
        .filter((definition) =>
          enabledModules.has(definition.moduleKey) && visible.has(`reports-${definition.type}`),
        )
        .map((definition) => {
          const recordCount = counts[definition.type] ?? 0;
          return {
            key: definition.type,
            title: `${definition.label} Report`,
            category: reportCategory(definition.moduleKey),
            path: `/reports${definition.path}`,
            available: true,
            dataAvailable: recordCount > 0,
            recordCount,
            source: "existing_database",
            exportFormats,
          };
        }),
    };
  },
};
