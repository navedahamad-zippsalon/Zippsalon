import { AdvertisementActionType, AdvertisementDurationUnit, AdvertisementMediaType, AdvertisementStatus, AdvertisementTargetAudience, AdvertisementTargetingMode, BookingMedium, BookingStatus, CouponCustomerEligibility, CouponDiscountType, CouponOwnerType, CouponVisibility, PaymentMethod, Prisma, ReviewStatus, WalletTransactionStatus, WalletTransactionType } from "@prisma/client";
import { prisma } from "../../infrastructure/database/prisma";
import { subscriptionMenuIds } from "../subscription/subscription.service";
import { isBranchModuleEnabledForSalon } from "../salon/branch-access.service";
import * as referralService from "./referral.service";

const activeCouponWhere = (now = new Date()) => ({ isActive: true, deletedAt: null, startAt: { lte: now }, endAt: { gte: now } });
const couponInclude = {
  vendorAssignments: { include: { vendor: { select: { id: true, firstName: true, lastName: true, email: true } } } },
  salonAssignments: { include: { salon: { select: { id: true, name: true, ownerId: true } } } },
  branchAssignments: { include: { branch: { select: { id: true, name: true, parentId: true, ownerId: true } } } },
  serviceAssignments: { include: { service: { select: { id: true, name: true, salonId: true } } } },
  productAssignments: { include: { product: { select: { id: true, name: true } } } },
  serviceCategoryAssignments: { include: { category: { select: { id: true, name: true } } } },
  productCategoryAssignments: { include: { category: { select: { id: true, name: true } } } },
  customerAssignments: { include: { customer: { select: { id: true, firstName: true, lastName: true } } } },
};

const ids = (value: unknown) => Array.isArray(value) ? [...new Set(value.map(String).filter(Boolean))] : [];
const couponAssignments = (coupon: any) => ({
  vendors: coupon.vendorAssignments?.map((item: any) => item.vendor) ?? [],
  salons: coupon.salonAssignments?.map((item: any) => item.salon) ?? [],
  branches: coupon.branchAssignments?.map((item: any) => item.branch) ?? [],
  services: coupon.serviceAssignments?.map((item: any) => item.service) ?? [],
  products: coupon.productAssignments?.map((item: any) => item.product) ?? [],
  serviceCategories: coupon.serviceCategoryAssignments?.map((item: any) => item.category) ?? [],
  productCategories: coupon.productCategoryAssignments?.map((item: any) => item.category) ?? [],
  customers: coupon.customerAssignments?.map((item: any) => item.customer) ?? [],
});

export async function findApplicableCouponByCode(
  code: string,
  context: { salonId: string; branchId?: string },
  allowBillingOnly = false,
  db: typeof prisma | Prisma.TransactionClient = prisma,
) {
  const normalized = code.trim().toUpperCase();
  const location = await db.salon.findUnique({
    where: { id: context.branchId ?? context.salonId },
    select: {
      id: true,
      parentId: true,
      ownerId: true,
      parent: { select: { ownerId: true } },
      owner: { select: { id: true } },
    },
  });
  if (!location) return null;
  const rootOwnerId = location.parent?.ownerId ?? location.ownerId;
  const baseWhere: any = {
    code: normalized,
    deletedAt: null,
    isActive: true,
    startAt: { lte: new Date() },
    endAt: { gte: new Date() },
    ...(allowBillingOnly ? {} : { visibility: CouponVisibility.PUBLIC }),
  };
  const scopeWhere = {
    OR: [
      { salonId: location.id },
      { salonId: location.parentId },
      { branchAssignments: { some: { branchId: location.id } } },
      { salonAssignments: { some: { salonId: location.id } } },
      { salonId: null, branchId: null, branchAssignments: { none: {} }, salonAssignments: { none: {} } },
    ],
  };
  const vendorCoupon = await db.coupon.findFirst({
    where: {
      ...baseWhere,
      ownerType: CouponOwnerType.VENDOR,
      ownerId: rootOwnerId,
      ...scopeWhere,
    },
    include: couponInclude,
  });
  if (vendorCoupon) return vendorCoupon;
  return db.coupon.findFirst({
    where: {
      ...baseWhere,
      ownerType: CouponOwnerType.ADMIN,
      ...scopeWhere,
    },
    include: couponInclude,
  });
}
const activeCouponRedemptionWhere: Prisma.CouponRedemptionWhereInput = {
  status: { in: ["APPLIED", "REDEEMED"] },
  OR: [
    { bookingId: null },
    { booking: { is: { status: { notIn: [BookingStatus.CANCELLED, BookingStatus.NO_SHOW] } } } },
  ],
};

export function calculateCouponDiscount(
  amount: number,
  discountType: CouponDiscountType,
  discountValue: number,
  maximumDiscount: number | null,
) {
  const raw = discountType === CouponDiscountType.PERCENTAGE
    ? amount * discountValue / 100
    : discountValue;
  return Math.round(Math.min(raw, maximumDiscount ?? raw, amount) * 100) / 100;
}

async function couponUsageCounts(couponIds: string[]) {
  if (!couponIds.length) return new Map<string, number>();
  const [redemptions, invoices] = await Promise.all([
    prisma.couponRedemption.groupBy({
      by: ["couponId"],
      where: { couponId: { in: couponIds }, ...activeCouponRedemptionWhere },
      _count: { _all: true },
    }),
    prisma.billingInvoice.groupBy({
      by: ["couponId"],
      where: {
        couponId: { in: couponIds },
        source: "INDEPENDENT",
        status: "ISSUED",
      },
      _count: { _all: true },
    }),
  ]);
  const counts = new Map<string, number>();
  for (const item of redemptions) counts.set(item.couponId, (counts.get(item.couponId) ?? 0) + item._count._all);
  for (const item of invoices) if (item.couponId) counts.set(item.couponId, (counts.get(item.couponId) ?? 0) + item._count._all);
  return counts;
}

async function couponsEnabledForSalon(salonId: string) {
  const salon = await prisma.salon.findUnique({
    where: { id: salonId },
    select: { id: true, ownerId: true, parentId: true, parent: { select: { ownerId: true } } },
  });
  if (!salon) return false;
  const ownerId = salon.parent?.ownerId ?? salon.ownerId;
  const enabledMenuIds = await subscriptionMenuIds(ownerId, "VENDOR");
  if (!Array.isArray(enabledMenuIds)) return true;
  const menu = await prisma.menu.findFirst({
    where: { path: "/coupons" },
    select: { id: true },
  });
  return !menu || enabledMenuIds.includes(menu.id);
}

const couponsModuleDisabled = () => ({
  status: 403,
  code: "MODULE_DISABLED",
  message: "This module is not enabled for your salon.",
  module: "coupons",
});

async function validateCouponScope(ownerId: string, ownerType: "ADMIN" | "VENDOR", input: any) {
  const vendorIds = ids(input.vendorIds);
  const customerIds = ids(input.customerIds);
  const salonIds = ids(input.salonIds ?? (input.salonId ? [input.salonId] : []));
  const branchIds = ids(input.branchIds ?? (input.branchId ? [input.branchId] : []));
  const serviceIds = ids(input.serviceIds ?? (input.serviceId ? [input.serviceId] : []));
  const productIds = ids(input.productIds);
  const serviceCategoryIds = ids(input.serviceCategoryIds);
  const productCategoryIds = ids(input.productCategoryIds);
  if (ownerType === "VENDOR" && vendorIds.some((id) => id !== ownerId)) throw { status: 403, message: "A vendor may only assign its own coupons" };
  const effectiveVendorIds = ownerType === "VENDOR" ? [ownerId] : vendorIds;
  const [vendors, customers, salons, branches, services, products, serviceCategories, productCategories] = await Promise.all([
    effectiveVendorIds.length ? prisma.user.findMany({ where: { id: { in: effectiveVendorIds }, roles: { some: { role: { name: "VENDOR" } } } }, select: { id: true } }) : Promise.resolve([]),
    customerIds.length ? prisma.user.findMany({ where: { id: { in: customerIds }, roles: { some: { role: { name: "CUSTOMER" } } } }, select: { id: true } }) : Promise.resolve([]),
    salonIds.length ? prisma.salon.findMany({ where: { id: { in: salonIds } }, select: { id: true, ownerId: true, parentId: true } }) : Promise.resolve([]),
    branchIds.length ? prisma.salon.findMany({ where: { id: { in: branchIds } }, select: { id: true, ownerId: true, parentId: true } }) : Promise.resolve([]),
    serviceIds.length ? prisma.service.findMany({ where: { id: { in: serviceIds } }, select: { id: true, salonId: true, salon: { select: { ownerId: true } } } }) : Promise.resolve([]),
    productIds.length ? prisma.product.findMany({
      where: { id: { in: productIds } },
      select: { id: true, listings: { select: { vendorId: true, salonId: true, branchId: true } } },
    }) : Promise.resolve([]),
    serviceCategoryIds.length ? prisma.serviceCategory.findMany({ where: { id: { in: serviceCategoryIds } }, select: { id: true } }) : Promise.resolve([]),
    productCategoryIds.length ? prisma.productCategory.findMany({
      where: { id: { in: productCategoryIds } },
      select: { id: true, vendorId: true, salonId: true, branchId: true },
    }) : Promise.resolve([]),
  ]);
  if (vendors.length !== effectiveVendorIds.length || customers.length !== customerIds.length || salons.length !== salonIds.length || branches.length !== branchIds.length || services.length !== serviceIds.length || products.length !== productIds.length || serviceCategories.length !== serviceCategoryIds.length || productCategories.length !== productCategoryIds.length) throw { status: 400, message: "One or more coupon assignments do not exist" };
  const allowedVendors = new Set(effectiveVendorIds);
  if (effectiveVendorIds.length && salons.some((salon: any) => !allowedVendors.has(salon.ownerId))) throw { status: 400, message: "Selected salon does not belong to a selected vendor" };
  if (effectiveVendorIds.length && branches.some((branch: any) => !allowedVendors.has(branch.ownerId))) throw { status: 400, message: "Selected branch does not belong to a selected vendor" };
  if (effectiveVendorIds.length && services.some((service: any) => !allowedVendors.has(service.salon.ownerId))) throw { status: 400, message: "Selected service does not belong to a selected vendor" };
  if (ownerType === "VENDOR" && salons.some((salon: any) => salon.ownerId !== ownerId && !allowedVendors.has(salon.ownerId))) throw { status: 403, message: "Salon is outside your vendor scope" };
  if (ownerType === "VENDOR" && branches.some((branch: any) => branch.ownerId !== ownerId)) throw { status: 403, message: "Branch is outside your vendor scope" };
  if (effectiveVendorIds.length && products.some((product: any) => !product.listings.some((listing: any) => effectiveVendorIds.includes(listing.vendorId)))) throw { status: 403, message: "Product is outside your vendor scope" };
  if (ownerType === "VENDOR" && productCategories.some((category: any) =>
    (category.vendorId && category.vendorId !== ownerId)
    || (category.salonId && !salons.some((salon: any) => salon.id === category.salonId && salon.ownerId === ownerId))
    || (category.branchId && !branches.some((branch: any) => branch.id === category.branchId && branch.ownerId === ownerId)))) {
    throw { status: 403, message: "Product category is outside your vendor scope" };
  }
  if (salonIds.length && products.some((product: any) => !product.listings.some((listing: any) => salonIds.includes(listing.salonId)))) throw { status: 400, message: "Product is not listed for a selected salon" };
  if (branchIds.length && products.some((product: any) => !product.listings.some((listing: any) => branchIds.includes(listing.branchId)))) throw { status: 400, message: "Product is not listed for a selected branch" };
  const salonSet = new Set(salonIds);
  if (branches.some((branch: any) => !branch.parentId || (salonIds.length > 0 && !salonSet.has(branch.parentId)))) throw { status: 400, message: "Every branch must belong to a selected salon" };
  if (services.some((service: any) => salonIds.length > 0 && !salonSet.has(service.salonId))) throw { status: 400, message: "Every service must belong to a selected salon" };
  if (ownerType === "VENDOR" && services.some((service: any) => !salons.some((salon: any) => salon.id === service.salonId && salon.ownerId === ownerId))) throw { status: 403, message: "Service is outside your vendor scope" };
  return { vendorIds: effectiveVendorIds, customerIds, salonIds, branchIds, serviceIds, productIds, serviceCategoryIds, productCategoryIds };
}

export async function listCoupons(customerId: string, query: {
  salonId?: string;
  branchId?: string;
  serviceId?: string;
  serviceIds?: string[];
  bookingAmount?: number;
  vendorId?: string;
  search?: string;
  page?: number;
  limit?: number;
  bookingType?: BookingMedium;
  paymentMethod?: PaymentMethod;
} = {}) {
  const now = new Date();
  let effectiveSalonId = query.salonId;
  let effectiveBranchId = query.branchId;
  let vendorId = query.vendorId;
  let locationIds: string[] = [];
  if (query.salonId) {
    const salon = await prisma.salon.findUnique({ where: { id: query.salonId }, select: { id: true, ownerId: true, parentId: true, parent: { select: { ownerId: true } } } });
    if (!salon) return { items: [], pagination: { page: query.page ?? 1, limit: query.limit ?? 20, total: 0, totalPages: 0 } };
    const rootSalonId = salon.parentId ?? salon.id;
    if (!(await couponsEnabledForSalon(rootSalonId))) return { items: [], pagination: { page: query.page ?? 1, limit: query.limit ?? 20, total: 0, totalPages: 0 } };
    if (!(await isBranchModuleEnabledForSalon(rootSalonId))) {
      effectiveSalonId = rootSalonId;
      effectiveBranchId = undefined;
    }
    vendorId = vendorId ?? salon.parent?.ownerId ?? salon.ownerId;
    locationIds = [rootSalonId, ...(effectiveBranchId ? [effectiveBranchId] : [])];
  } else if (vendorId) {
    const rootSalon = await prisma.salon.findFirst({ where: { ownerId: vendorId, parentId: null }, select: { id: true } });
    if (rootSalon && !(await couponsEnabledForSalon(rootSalon.id))) return { items: [], pagination: { page: query.page ?? 1, limit: query.limit ?? 20, total: 0, totalPages: 0 } };
  }
  const serviceIds = [...new Set([...(query.serviceIds ?? []), ...(query.serviceId ? [query.serviceId] : [])])];
  const services = serviceIds.length
    ? await prisma.service.findMany({ where: { id: { in: serviceIds } }, select: { id: true, categoryId: true } })
    : [];
  const serviceCategoryIds = services.map((service) => service.categoryId).filter((id): id is string => Boolean(id));
  const and: Prisma.CouponWhereInput[] = [];
  if (vendorId) and.push({ OR: [
    { ownerType: CouponOwnerType.ADMIN },
    { ownerId: vendorId, ownerType: CouponOwnerType.VENDOR },
    { vendorAssignments: { some: { vendorId } } },
  ] });
  if (query.search) and.push({ OR: [
    { code: { contains: query.search.trim(), mode: "insensitive" } },
    { title: { contains: query.search.trim(), mode: "insensitive" } },
    { description: { contains: query.search.trim(), mode: "insensitive" } },
  ] });
  if (locationIds.length) and.push({ OR: [
    { salonId: { in: locationIds } },
    ...(effectiveBranchId ? [{ branchId: effectiveBranchId }] : []),
    { salonAssignments: { some: { salonId: { in: locationIds } } } },
    ...(effectiveBranchId ? [{ branchAssignments: { some: { branchId: effectiveBranchId } } }] : []),
    { salonId: null, branchId: null, salonAssignments: { none: {} }, branchAssignments: { none: {} } },
  ] });
  else and.push({ salonId: null, branchId: null, salonAssignments: { none: {} }, branchAssignments: { none: {} } });
  if (serviceIds.length) {
    and.push({ OR: [
      { serviceId: { in: serviceIds } },
      { serviceAssignments: { some: { serviceId: { in: serviceIds } } } },
      ...(serviceCategoryIds.length ? [{ serviceCategoryAssignments: { some: { categoryId: { in: serviceCategoryIds } } } }] : []),
      { serviceId: null, serviceAssignments: { none: {} }, serviceCategoryAssignments: { none: {} } },
    ] });
  } else {
    and.push({ serviceId: null, serviceAssignments: { none: {} }, serviceCategoryAssignments: { none: {} } });
  }
  and.push({ OR: [
    { customerEligibility: { not: CouponCustomerEligibility.SELECTED_CUSTOMERS } },
    { customerAssignments: { some: { customerId } } },
  ] });
  const where: Prisma.CouponWhereInput = { ...activeCouponWhere(now), AND: and };
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
  const [coupons, total] = await Promise.all([
    prisma.coupon.findMany({
      where,
      include: couponInclude,
      orderBy: { endAt: "asc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.coupon.count({ where }),
  ]);
  const applicableCoupons = coupons.filter((coupon: any) => isCouponApplicable(coupon, {
    salonId: effectiveSalonId,
    branchId: effectiveBranchId,
    serviceIds,
    serviceCategoryIds,
    amount: query.bookingAmount,
    vendorId,
    customerId,
  }));
  const usageCounts = await couponUsageCounts(applicableCoupons.map((coupon) => coupon.id));
  const customerRedemptions = applicableCoupons.length
    ? await prisma.couponRedemption.groupBy({
      by: ["couponId"],
      where: { couponId: { in: applicableCoupons.map(({ id }) => id) }, customerId, ...activeCouponRedemptionWhere },
      _count: { _all: true },
    })
    : [];
  const customerInvoices = applicableCoupons.length
    ? await prisma.billingInvoice.groupBy({
      by: ["couponId"],
      where: { couponId: { in: applicableCoupons.map(({ id }) => id) }, customerId, source: "INDEPENDENT", status: "ISSUED" },
      _count: { _all: true },
    })
    : [];
  const [salonBookings, salonInvoices, firstBookings, firstInvoices] = await Promise.all([
    applicableCoupons.some((coupon) => coupon.customerEligibility !== CouponCustomerEligibility.ALL) && locationIds.length
      ? prisma.booking.count({
        where: {
          customerId,
          salonId: locationIds[0],
          status: { notIn: [BookingStatus.CANCELLED, BookingStatus.NO_SHOW] },
        },
      })
      : Promise.resolve(0),
    applicableCoupons.some((coupon) => coupon.customerEligibility !== CouponCustomerEligibility.ALL) && locationIds.length
      ? prisma.billingInvoice.count({
        where: { customerId, salonId: locationIds[0], status: "ISSUED" },
      })
      : Promise.resolve(0),
    applicableCoupons.some((coupon) => coupon.firstBookingOnly)
      ? prisma.booking.count({
        where: { customerId, status: { notIn: [BookingStatus.CANCELLED, BookingStatus.NO_SHOW] } },
      })
      : Promise.resolve(0),
    applicableCoupons.some((coupon) => coupon.firstBookingOnly)
      ? prisma.billingInvoice.count({ where: { customerId, status: "ISSUED" } })
      : Promise.resolve(0),
  ]);
  const [salonRedemptions, salonCouponInvoices] = locationIds.length && applicableCoupons.some((coupon) => coupon.usagePerSalon !== null)
    ? await Promise.all([
      prisma.couponRedemption.groupBy({
        by: ["couponId"],
        where: {
          couponId: { in: applicableCoupons.map(({ id }) => id) },
          ...activeCouponRedemptionWhere,
          booking: { is: { salonId: locationIds[0] } },
        },
        _count: { _all: true },
      }),
      prisma.billingInvoice.groupBy({
        by: ["couponId"],
        where: {
          couponId: { in: applicableCoupons.map(({ id }) => id) },
          salonId: locationIds[0],
          source: "INDEPENDENT",
          status: "ISSUED",
        },
        _count: { _all: true },
      }),
    ])
    : [[], []];
  const perCustomerUses = new Map<string, number>();
  for (const row of customerRedemptions) perCustomerUses.set(row.couponId, (perCustomerUses.get(row.couponId) ?? 0) + row._count._all);
  for (const row of customerInvoices) if (row.couponId) {
    perCustomerUses.set(row.couponId, (perCustomerUses.get(row.couponId) ?? 0) + row._count._all);
  }
  const perSalonUses = new Map<string, number>();
  for (const row of salonRedemptions) perSalonUses.set(row.couponId, (perSalonUses.get(row.couponId) ?? 0) + row._count._all);
  for (const row of salonCouponInvoices) if (row.couponId) {
    perSalonUses.set(row.couponId, (perSalonUses.get(row.couponId) ?? 0) + row._count._all);
  }
  const hasSalonHistory = salonBookings + salonInvoices > 0;
  const hasBookingHistory = firstBookings + firstInvoices > 0;
  const items = applicableCoupons.map((coupon: any) => {
    const usageCount = usageCounts.get(coupon.id) ?? 0;
    const customerUsageCount = perCustomerUses.get(coupon.id) ?? 0;
    let ineligibilityReason: string | null = null;
    if (query.bookingAmount !== undefined && query.bookingAmount < coupon.minimumOrderAmount) ineligibilityReason = "COUPON_MINIMUM_NOT_MET";
    else if (coupon.usageLimit != null && usageCount >= coupon.usageLimit) ineligibilityReason = "COUPON_USAGE_LIMIT";
    else if (coupon.usagePerCustomer != null && customerUsageCount >= coupon.usagePerCustomer) ineligibilityReason = "COUPON_CUSTOMER_LIMIT";
    else if (coupon.usagePerSalon != null && (perSalonUses.get(coupon.id) ?? 0) >= coupon.usagePerSalon) ineligibilityReason = "COUPON_SALON_LIMIT";
    else if (coupon.bookingTypes.length && (!query.bookingType || !coupon.bookingTypes.includes(query.bookingType))) ineligibilityReason = "COUPON_BOOKING_TYPE_INELIGIBLE";
    else if (coupon.paymentMethods.length && !query.paymentMethod) ineligibilityReason = "COUPON_PAYMENT_METHOD_REQUIRED";
    else if (coupon.paymentMethods.length && !coupon.paymentMethods.includes(query.paymentMethod!)) ineligibilityReason = "COUPON_PAYMENT_METHOD_INELIGIBLE";
    else if (coupon.firstBookingOnly && hasBookingHistory) ineligibilityReason = "COUPON_CUSTOMER_INELIGIBLE";
    else if (coupon.customerEligibility === CouponCustomerEligibility.NEW_CUSTOMERS && hasSalonHistory) ineligibilityReason = "COUPON_CUSTOMER_INELIGIBLE";
    else if (coupon.customerEligibility === CouponCustomerEligibility.EXISTING_CUSTOMERS && !hasSalonHistory) ineligibilityReason = "COUPON_CUSTOMER_INELIGIBLE";
    return {
      id: coupon.id,
      code: coupon.code,
      title: coupon.title,
      description: coupon.description,
      imageUrl: coupon.imageUrl,
      discountType: coupon.discountType,
      discountValue: coupon.discountValue,
      maximumDiscount: coupon.maximumDiscount,
      minimumOrderAmount: coupon.minimumOrderAmount,
      endAt: coupon.endAt,
      eligible: ineligibilityReason === null,
      ineligibilityReason,
      applicableServices: coupon.serviceAssignments.map(({ service }: any) => ({ id: service.id, name: service.name })),
      applicableCategories: coupon.serviceCategoryAssignments.map(({ category }: any) => ({ id: category.id, name: category.name })),
    };
  });
  return { items, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
}

export async function validateCoupon(
  customerId: string,
  input: {
    code: string;
    salonId: string;
    branchId?: string;
    serviceIds?: string[];
    productIds?: string[];
    amount: number;
    bookingAmount?: number;
    vendorId?: string;
    excludeInvoiceId?: string;
    excludeBookingId?: string;
    allowInactiveServices?: boolean;
    allowBillingOnly?: boolean;
    bookingType?: BookingMedium;
    paymentMethod?: PaymentMethod;
  },
  db: typeof prisma | Prisma.TransactionClient = prisma,
) {
  const amount = Number(input.amount ?? input.bookingAmount);
  if (!Number.isFinite(amount) || amount < 0) throw { status: 400, message: "A valid booking amount is required" };
  const contextSalon = await db.salon.findUnique({ where: { id: input.salonId }, select: { id: true, ownerId: true, parentId: true } });
  if (!contextSalon) throw { status: 400, code: "COUPON_NOT_APPLICABLE", message: "Salon is not valid" };
  const rootSalonId = contextSalon.parentId ?? contextSalon.id;
  if (!(await couponsEnabledForSalon(rootSalonId))) throw couponsModuleDisabled();
  const branchModuleEnabled = await isBranchModuleEnabledForSalon(rootSalonId);
  const effectiveSalonId = branchModuleEnabled ? input.salonId : rootSalonId;
  const effectiveBranchId = branchModuleEnabled ? input.branchId : undefined;
  const vendorId = input.vendorId ?? contextSalon.ownerId;
  if (effectiveBranchId) { const branch = await prisma.salon.findUnique({ where: { id: effectiveBranchId }, select: { parentId: true } }); if (!branch || branch.parentId !== rootSalonId) throw { status: 400, code: "COUPON_NOT_APPLICABLE", message: "Branch does not belong to this salon" }; }
  if (input.serviceIds?.length) {
    const serviceCount = await db.service.count({
      where: {
        id: { in: input.serviceIds },
        salonId: branchModuleEnabled ? input.salonId : { in: [rootSalonId, ...(await db.salon.findMany({ where: { parentId: rootSalonId }, select: { id: true } })).map((branch) => branch.id)] },
        ...(!input.allowInactiveServices ? { isActive: true } : {}),
      },
    });
    if (serviceCount !== input.serviceIds.length) throw { status: 400, code: "COUPON_NOT_APPLICABLE", message: "Service does not belong to this salon" };
  }
  const [serviceCategories, productCategories] = await Promise.all([
    input.serviceIds?.length
      ? db.service.findMany({
        where: { id: { in: input.serviceIds } },
        select: { categoryId: true },
      })
      : Promise.resolve([]),
    input.productIds?.length
      ? db.product.findMany({
        where: { id: { in: input.productIds } },
        select: { categoryId: true },
      })
      : Promise.resolve([]),
  ]);
  const serviceCategoryIds = serviceCategories.map(({ categoryId }) => categoryId).filter((id): id is string => Boolean(id));
  const productCategoryIds = productCategories.map(({ categoryId }) => categoryId).filter((id): id is string => Boolean(id));
  const coupon = await findApplicableCouponByCode(
    String(input.code),
    { salonId: effectiveSalonId, branchId: effectiveBranchId },
    input.allowBillingOnly ?? false,
    db,
  );
  if (coupon?.visibility === CouponVisibility.BILLING_ONLY && !input.allowBillingOnly) {
    throw { status: 400, code: "COUPON_NOT_APPLICABLE", message: "This coupon is available only for owner billing." };
  }
  if (!coupon || !isCouponApplicable(coupon, { ...input, salonId: effectiveSalonId, branchId: effectiveBranchId, amount, vendorId, serviceCategoryIds, productCategoryIds, customerId })) throw { status: 400, code: "COUPON_NOT_APPLICABLE", message: "Coupon is not applicable" };
  if (amount < coupon.minimumOrderAmount) throw { status: 400, code: "COUPON_MINIMUM_NOT_MET", message: "Booking amount is below the coupon minimum" };
  if (coupon.bookingTypes.length && (!input.bookingType || !coupon.bookingTypes.includes(input.bookingType))) {
    throw { status: 400, code: "COUPON_BOOKING_TYPE_INELIGIBLE", message: "This coupon is not valid for this booking type." };
  }
  if (coupon.paymentMethods.length && input.paymentMethod && !coupon.paymentMethods.includes(input.paymentMethod)) {
    throw { status: 400, code: "COUPON_PAYMENT_METHOD_INELIGIBLE", message: "This coupon is not valid for this payment method." };
  }
  if (coupon.customerEligibility === CouponCustomerEligibility.SELECTED_CUSTOMERS
    && !coupon.customerAssignments.some(({ customerId: assignedCustomerId }) => assignedCustomerId === customerId)) {
    throw { status: 400, code: "COUPON_CUSTOMER_INELIGIBLE", message: "This coupon is not assigned to this customer." };
  }
  if (coupon.customerEligibility !== CouponCustomerEligibility.ALL || coupon.firstBookingOnly) {
    const [priorBookings, priorInvoices] = await Promise.all([
      db.booking.count({
        where: {
          customerId,
          ...(coupon.firstBookingOnly ? {} : { salonId: rootSalonId }),
          ...(input.excludeBookingId ? { id: { not: input.excludeBookingId } } : {}),
          status: { notIn: [BookingStatus.CANCELLED, BookingStatus.NO_SHOW] },
        },
      }),
      db.billingInvoice.count({
        where: {
          customerId,
          ...(coupon.firstBookingOnly ? {} : { salonId: rootSalonId }),
          status: "ISSUED",
          ...(input.excludeInvoiceId ? { id: { not: input.excludeInvoiceId } } : {}),
        },
      }),
    ]);
    const isExistingCustomer = priorBookings + priorInvoices > 0;
    if ((coupon.customerEligibility === CouponCustomerEligibility.NEW_CUSTOMERS || coupon.firstBookingOnly) && isExistingCustomer) {
      throw { status: 400, code: "COUPON_CUSTOMER_INELIGIBLE", message: "This coupon is available to new customers only." };
    }
    if (coupon.customerEligibility === CouponCustomerEligibility.EXISTING_CUSTOMERS && !isExistingCustomer) {
      throw { status: 400, code: "COUPON_CUSTOMER_INELIGIBLE", message: "This coupon is available to existing customers only." };
    }
  }
  const [redemptions, customerRedemptions, invoices, customerInvoices] = await Promise.all([
    db.couponRedemption.count({ where: { couponId: coupon.id, ...(input.excludeBookingId ? { bookingId: { not: input.excludeBookingId } } : {}), ...activeCouponRedemptionWhere } }),
    db.couponRedemption.count({ where: { couponId: coupon.id, customerId, ...(input.excludeBookingId ? { bookingId: { not: input.excludeBookingId } } : {}), ...activeCouponRedemptionWhere } }),
    db.billingInvoice.count({ where: { couponId: coupon.id, source: "INDEPENDENT", status: "ISSUED" } }),
    db.billingInvoice.count({ where: { couponId: coupon.id, customerId, source: "INDEPENDENT", status: "ISSUED" } }),
  ]);
  if (coupon.usageLimit !== null && redemptions + invoices >= coupon.usageLimit) throw { status: 400, code: "COUPON_USAGE_LIMIT", message: "Coupon usage limit reached" };
  if (coupon.usagePerCustomer !== null && customerRedemptions + customerInvoices >= coupon.usagePerCustomer) throw { status: 400, code: "COUPON_CUSTOMER_LIMIT", message: "Coupon usage limit reached for this customer" };
  if (coupon.usagePerSalon !== null) {
    const [salonRedemptions, salonInvoices] = await Promise.all([
      db.couponRedemption.count({
        where: {
          couponId: coupon.id,
          ...activeCouponRedemptionWhere,
          booking: { is: { salonId: rootSalonId } },
          ...(input.excludeBookingId ? { bookingId: { not: input.excludeBookingId } } : {}),
        },
      }),
      db.billingInvoice.count({
        where: { couponId: coupon.id, salonId: rootSalonId, source: "INDEPENDENT", status: "ISSUED" },
      }),
    ]);
    if (salonRedemptions + salonInvoices >= coupon.usagePerSalon) {
      throw { status: 400, code: "COUPON_SALON_LIMIT", message: "This salon has reached the coupon usage limit." };
    }
  }
  const discount = calculateCouponDiscount(amount, coupon.discountType, coupon.discountValue, coupon.maximumDiscount);
  return {
    coupon: {
      id: coupon.id,
      code: coupon.code,
      title: coupon.title,
      discountType: coupon.discountType,
      discountValue: coupon.discountValue,
      stackable: coupon.stackable,
      paymentMethods: coupon.paymentMethods,
    },
    subtotal: amount,
    originalAmount: amount,
    discount,
    discountAmount: discount,
    total: amount - discount,
    finalAmount: amount - discount,
  };
}

export async function applyCouponToCustomerBooking(customerId: string, bookingId: string, code: string) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "Booking" WHERE "id" = ${bookingId} FOR UPDATE`);
    const booking = await tx.booking.findFirst({
      where: { id: bookingId, customerId },
      include: { services: { select: { serviceId: true, comboId: true } }, salon: { select: { ownerId: true } } },
    });
    if (!booking) throw { status: 404, code: "BOOKING_NOT_FOUND", message: "Booking not found." };
    if (booking.status === BookingStatus.CANCELLED || booking.status === BookingStatus.NO_SHOW || booking.status === BookingStatus.DONE) {
      throw { status: 409, code: "BOOKING_COUPON_LOCKED", message: "A completed or cancelled booking cannot be changed." };
    }
    if (Number(booking.totalPaid) > 0) throw { status: 409, code: "BOOKING_COUPON_PAID", message: "A coupon cannot be changed after payment has been received." };
    if (await tx.billingInvoice.findFirst({ where: { bookingId }, select: { id: true } })) {
      throw { status: 409, code: "BOOKING_COUPON_INVOICED", message: "A coupon cannot be changed after an invoice has been created." };
    }
    const previousRedemption = await tx.couponRedemption.findFirst({
      where: { bookingId, status: { in: ["APPLIED", "REDEEMED"] } },
      orderBy: { appliedAt: "desc" },
    });
    const manualDiscount = Math.max(0, Number(booking.discountAmount) - Number(previousRedemption?.amount ?? 0));
    const eligibleSubtotal = Math.max(0, Number(booking.totalAmount) - manualDiscount);
    const coupon = await findApplicableCouponByCode(
      code,
      { salonId: booking.salonId, branchId: booking.branchId ?? undefined },
      false,
      tx,
    );
    if (!coupon) throw { status: 400, code: "COUPON_NOT_APPLICABLE", message: "Coupon is not applicable." };
    await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "Coupon" WHERE "id" = ${coupon.id} FOR UPDATE`);
    if (manualDiscount > 0 && !coupon.stackable) {
      throw { status: 400, code: "COUPON_NOT_STACKABLE", message: "This coupon cannot be combined with another discount." };
    }
    const validated = await validateCoupon(customerId, {
      code,
      salonId: booking.salonId,
      branchId: booking.branchId ?? undefined,
      serviceIds: [...new Set(booking.services.map(({ serviceId }) => serviceId).filter((id): id is string => Boolean(id)))],
      amount: eligibleSubtotal,
      vendorId: booking.salon.ownerId,
      excludeBookingId: bookingId,
      bookingType: booking.medium,
    }, tx);
    const totalDiscount = Math.min(Number(booking.totalAmount), manualDiscount + validated.discountAmount);
    const finalAmount = Math.max(0, Math.round((Number(booking.totalAmount) - totalDiscount) * 100) / 100);
    const savedBooking = await tx.booking.update({
      where: { id: bookingId },
      data: {
        couponId: validated.coupon.id,
        discountAmount: totalDiscount,
        discount: Number(booking.totalAmount) > 0 ? totalDiscount / Number(booking.totalAmount) * 100 : 0,
        taxableAmount: finalAmount,
        finalAmount,
      },
    });
    if (previousRedemption && previousRedemption.couponId !== validated.coupon.id) {
      await tx.couponRedemption.update({
        where: { id: previousRedemption.id },
        data: { status: "CANCELLED" },
      });
    }
    const redemptionData = {
      couponId: validated.coupon.id,
      customerId,
      bookingId,
      amount: validated.discountAmount,
      discountType: validated.coupon.discountType,
      discountValue: validated.coupon.discountValue,
      eligibleSubtotal: eligibleSubtotal,
      status: "APPLIED" as const,
      redeemedAt: null,
    };
    if (previousRedemption?.couponId === validated.coupon.id) {
      await tx.couponRedemption.update({ where: { id: previousRedemption.id }, data: redemptionData });
    } else {
      await tx.couponRedemption.create({ data: redemptionData });
    }
    return {
      booking: savedBooking,
      coupon: validated.coupon,
      originalAmount: Number(booking.totalAmount),
      discountAmount: validated.discountAmount,
      finalAmount,
    };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function removeCouponFromCustomerBooking(customerId: string, bookingId: string) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "Booking" WHERE "id" = ${bookingId} FOR UPDATE`);
    const booking = await tx.booking.findFirst({
      where: { id: bookingId, customerId },
      select: { id: true, salonId: true, status: true, totalAmount: true, discount: true, discountAmount: true, finalAmount: true, totalPaid: true, couponId: true },
    });
    if (!booking) throw { status: 404, code: "BOOKING_NOT_FOUND", message: "Booking not found." };
    if (booking.status === BookingStatus.CANCELLED || booking.status === BookingStatus.NO_SHOW || booking.status === BookingStatus.DONE) {
      throw { status: 409, code: "BOOKING_COUPON_LOCKED", message: "A completed or cancelled booking cannot be changed." };
    }
    if (Number(booking.totalPaid) > 0) throw { status: 409, code: "BOOKING_COUPON_PAID", message: "A coupon cannot be changed after payment has been received." };
    if (await tx.billingInvoice.findFirst({ where: { bookingId }, select: { id: true } })) {
      throw { status: 409, code: "BOOKING_COUPON_INVOICED", message: "A coupon cannot be changed after an invoice has been created." };
    }
    const redemption = await tx.couponRedemption.findFirst({
      where: { bookingId, status: { in: ["APPLIED", "REDEEMED"] } },
      orderBy: { appliedAt: "desc" },
    });
    if (!booking.couponId || !redemption) {
      return { removed: false, booking, originalAmount: Number(booking.totalAmount), finalAmount: Number(booking.finalAmount) };
    }
    const manualDiscount = Math.max(0, Number(booking.discountAmount) - Number(redemption.amount));
    const finalAmount = Math.max(0, Math.round((Number(booking.totalAmount) - manualDiscount) * 100) / 100);
    await tx.couponRedemption.update({ where: { id: redemption.id }, data: { status: "CANCELLED" } });
    const updated = await tx.booking.update({
      where: { id: bookingId },
      data: {
        couponId: null,
        discountAmount: manualDiscount,
        discount: Number(booking.totalAmount) > 0 ? manualDiscount / Number(booking.totalAmount) * 100 : 0,
        taxableAmount: finalAmount,
        finalAmount,
      },
    });
    return { removed: true, booking: updated, originalAmount: Number(booking.totalAmount), discountAmount: 0, finalAmount };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

function isCouponApplicable(coupon: any, context: { salonId?: string; branchId?: string; serviceIds?: string[]; productIds?: string[]; serviceCategoryIds?: string[]; productCategoryIds?: string[]; amount?: number; vendorId?: string; customerId?: string }) {
  const vendors = coupon.vendorAssignments?.map((item: any) => item.vendorId) ?? [];
  const salons = coupon.salonAssignments?.map((item: any) => item.salonId) ?? [];
  const branches = coupon.branchAssignments?.map((item: any) => item.branchId) ?? [];
  const services = coupon.serviceAssignments?.map((item: any) => item.serviceId) ?? [];
  const products = coupon.productAssignments?.map((item: any) => item.productId) ?? [];
  const serviceCategories = coupon.serviceCategoryAssignments?.map((item: any) => item.categoryId) ?? [];
  const productCategories = coupon.productCategoryAssignments?.map((item: any) => item.categoryId) ?? [];
  const customers = coupon.customerAssignments?.map((item: any) => item.customerId) ?? [];
  if (vendors.length && context.vendorId && !vendors.includes(context.vendorId)) return false;
  if (coupon.ownerType === "VENDOR" && (!context.vendorId || (coupon.ownerId !== context.vendorId && !vendors.includes(context.vendorId)))) return false;
  if (salons.length && (!context.salonId || !salons.includes(context.salonId))) return false;
  if (coupon.salonId && coupon.salonId !== context.salonId) return false;
  if (branches.length && (!context.branchId || !branches.includes(context.branchId))) return false;
  if (coupon.branchId && coupon.branchId !== context.branchId) return false;
  const requestedServices = context.serviceIds ?? [];
  const requestedProducts = context.productIds ?? [];
  const requestedServiceCategories = context.serviceCategoryIds ?? [];
  const requestedProductCategories = context.productCategoryIds ?? [];
  if ((services.length || products.length || serviceCategories.length || productCategories.length)
    && !services.some((id: string) => requestedServices.includes(id))
    && !products.some((id: string) => requestedProducts.includes(id))
    && !serviceCategories.some((id: string) => requestedServiceCategories.includes(id))
    && !productCategories.some((id: string) => requestedProductCategories.includes(id))) return false;
  if (coupon.serviceId && !requestedServices.includes(coupon.serviceId)) return false;
  if (coupon.customerEligibility === CouponCustomerEligibility.SELECTED_CUSTOMERS
    && (!context.customerId || !customers.includes(context.customerId))) return false;
  return true;
}

const publicReviewWhere = {
  status: { in: [ReviewStatus.APPROVED, ReviewStatus.PUBLISHED] },
  visibility: "PUBLIC" as const,
};

export async function reviewsForSalon(salonId: string) {
  const reviews = await prisma.review.findMany({
    where: { salonId, reviewType: "SALON", ...publicReviewWhere },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      rating: true,
      comment: true,
      createdAt: true,
      staff: { select: { id: true, user: { select: { firstName: true, lastName: true } } } },
    },
  });
  return reviews.map(({ staff, ...review }) => ({
    ...review,
    reviewText: review.comment,
    staff: staff ? { id: staff.id, name: `${staff.user.firstName} ${staff.user.lastName ?? ""}`.trim() } : null,
  }));
}

export async function reviewsForStaff(staffId: string) {
  const reviews = await prisma.review.findMany({
    where: { staffId, ...publicReviewWhere },
    orderBy: { createdAt: "desc" },
    select: { id: true, rating: true, comment: true, createdAt: true },
  });
  return reviews.map((review) => ({ ...review, reviewText: review.comment }));
}

export async function wallet(customerId: string) {
  const record = await prisma.$transaction(async (tx) => {
    const wallet = await tx.customerWallet.upsert({
      where: { customerId },
      update: {},
      create: { customerId, balance: 0, currency: "INR" },
    });
    const transactions = await tx.walletTransaction.findMany({
      where: { walletId: wallet.id },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    const sums = await tx.walletTransaction.groupBy({
      by: ["type", "status"],
      where: { walletId: wallet.id },
      _sum: { amount: true },
    });
    return { wallet, transactions, sums };
  });
  const { wallet: recordWallet, transactions, sums } = record;
  let totalCredit = 0;
  let totalDebit = 0;
  let pendingAmount = 0;
  let cashback = 0;
  for (const row of sums) {
    const amount = Number(row._sum.amount ?? 0);
    if (row.status === "PENDING") pendingAmount += amount;
    if (row.status !== "COMPLETED") continue;
    if (["CREDIT", "REFUND", "REFERRAL_REWARD", "PROMOTIONAL_REWARD"].includes(row.type)) totalCredit += amount;
    else totalDebit += amount;
    if (row.type === "PROMOTIONAL_REWARD") cashback += amount;
  }
  const balance = Number(recordWallet.balance ?? 0);
  return {
    id: recordWallet.id,
    customerId: recordWallet.customerId,
    balance,
    availableBalance: Math.max(0, balance),
    totalCredit,
    totalDebit,
    pendingAmount,
    cashback,
    currency: recordWallet.currency,
    transactions: transactions.map((transaction) => ({
      id: transaction.id,
      transactionId: transaction.id,
      walletId: transaction.walletId,
      customerId: transaction.customerId,
      type: transaction.type,
      amount: Number(transaction.amount ?? 0),
      previousBalance: Number(transaction.previousBalance ?? 0),
      updatedBalance: Number(transaction.updatedBalance ?? 0),
      paymentMethod: transaction.paymentMethod ?? "WALLET",
      referenceType: transaction.referenceType ?? null,
      referenceId: transaction.referenceId ?? null,
      description: transaction.description ?? null,
      status: transaction.status,
      createdAt: transaction.createdAt,
    })),
  };
}
export async function walletTransactions(customerId: string) {
  const transactions = await prisma.walletTransaction.findMany({
    where: { customerId },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  return transactions.map((transaction) => ({
    id: transaction.id,
    transactionId: transaction.id,
    walletId: transaction.walletId,
    customerId: transaction.customerId,
    type: transaction.type,
    amount: Number(transaction.amount ?? 0),
    previousBalance: Number(transaction.previousBalance ?? 0),
    updatedBalance: Number(transaction.updatedBalance ?? 0),
    paymentMethod: transaction.paymentMethod ?? "WALLET",
    referenceType: transaction.referenceType ?? null,
    referenceId: transaction.referenceId ?? null,
    description: transaction.description ?? null,
    status: transaction.status,
    createdAt: transaction.createdAt,
  }));
}

export async function walletRedemptions(customerId: string, page = 1, limit = 20) {
  const where = {
    customerId,
    type: WalletTransactionType.DEBIT,
    referenceType: "BOOKING_PAYMENT",
  };
  const [transactions, total] = await Promise.all([
    prisma.walletTransaction.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * limit,
      take: limit,
      select: {
        id: true,
        walletId: true,
        customerId: true,
        amount: true,
        previousBalance: true,
        updatedBalance: true,
        referenceId: true,
        status: true,
        description: true,
        createdAt: true,
      },
    }),
    prisma.walletTransaction.count({ where }),
  ]);
  return {
    items: transactions.map((transaction) => ({
      ...transaction,
      transactionId: transaction.id,
      amount: Number(transaction.amount ?? 0),
      originalWalletBalance: Number(transaction.previousBalance ?? 0),
      remainingWalletBalance: Number(transaction.updatedBalance ?? 0),
      bookingId: transaction.referenceId,
    })),
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
}

export async function referral(customerId: string) { return prisma.customerReferral.findMany({ where: { OR: [{ referrerCustomerId: customerId }, { referredCustomerId: customerId }] }, orderBy: { createdAt: "desc" } }); }
export async function createReferral(customerId: string) { return referralService.createCustomerReferralCode(customerId); }
export async function validateReferral(code: string, customerId?: string) { return referralService.validateCustomerReferral(code, customerId); }
export async function applyReferral(customerId: string, code: string) { return referralService.applyCustomerReferral(customerId, code); }

const advertisementInclude = { salon: { select: { id: true, name: true } }, branch: { select: { id: true, name: true } }, service: { select: { id: true, name: true, basePrice: true } }, createdBy: { select: { id: true, firstName: true, lastName: true } } };
const advertisementAdminInclude = { ...advertisementInclude, pincodes: { select: { pincode: true }, orderBy: { pincode: "asc" as const } } };
const advertisementHasExpired = (status: AdvertisementStatus, endAt: Date | null, now: Date) =>
  (status === AdvertisementStatus.ACTIVE || status === AdvertisementStatus.SCHEDULED) && endAt !== null && endAt <= now;
const advertisementHasStarted = (startAt: Date | null, now: Date) => startAt === null || startAt <= now;
const advertisementStatusAt = (status: AdvertisementStatus, startAt: Date | null, endAt: Date | null, now: Date) => {
  if (status !== AdvertisementStatus.ACTIVE && status !== AdvertisementStatus.SCHEDULED) return status;
  if (advertisementHasExpired(status, endAt, now)) return AdvertisementStatus.EXPIRED;
  return advertisementHasStarted(startAt, now) ? AdvertisementStatus.ACTIVE : AdvertisementStatus.SCHEDULED;
};

const advertisementAdminView = <T extends { status: AdvertisementStatus; startAt: Date | null; endAt: Date | null; targetingMode: AdvertisementTargetingMode }>(advertisement: T, now = new Date()) => ({
  ...advertisement,
  status: advertisementStatusAt(advertisement.status, advertisement.startAt, advertisement.endAt, now),
  targetType: advertisement.targetingMode,
  targetPincodes: "pincodes" in advertisement && Array.isArray(advertisement.pincodes)
    ? advertisement.pincodes.map((item: { pincode: string }) => item.pincode)
    : [],
});

export function calculateAdvertisementEndAt(startAt: Date, durationValue: number, durationUnit: AdvertisementDurationUnit): Date {
  if (!Number.isInteger(durationValue) || durationValue <= 0 || Number.isNaN(startAt.getTime())) {
    throw { status: 400, message: "A valid start date and positive integer duration are required" };
  }
  const endAt = new Date(startAt);
  if (durationUnit === AdvertisementDurationUnit.DAYS) {
    endAt.setUTCDate(endAt.getUTCDate() + durationValue);
    return endAt;
  }

  const dayOfMonth = endAt.getUTCDate();
  endAt.setUTCDate(1);
  if (durationUnit === AdvertisementDurationUnit.MONTHS) endAt.setUTCMonth(endAt.getUTCMonth() + durationValue);
  else endAt.setUTCFullYear(endAt.getUTCFullYear() + durationValue);
  const lastDayOfTargetMonth = new Date(Date.UTC(endAt.getUTCFullYear(), endAt.getUTCMonth() + 1, 0)).getUTCDate();
  endAt.setUTCDate(Math.min(dayOfMonth, lastDayOfTargetMonth));
  return endAt;
}

const audienceFromLegacy = (targetType?: string | null): AdvertisementTargetAudience => {
  if (targetType?.toUpperCase().includes("CUSTOMER")) return AdvertisementTargetAudience.CUSTOMER;
  if (targetType?.toUpperCase().includes("VENDOR")) return AdvertisementTargetAudience.VENDOR;
  return AdvertisementTargetAudience.BOTH;
};

const advertisementData = (input: any, ownerId: string, existing?: any) => {
  const mediaUrl = input.mediaUrl !== undefined ? input.mediaUrl : (input.mediaUrl ?? input.media ?? input.image ?? existing?.mediaUrl ?? existing?.media ?? existing?.image ?? null);
  const mediaType = input.mediaType ?? existing?.mediaType ?? (mediaUrl ? AdvertisementMediaType.IMAGE : AdvertisementMediaType.TEXT);
  const actionEnabled = input.actionEnabled ?? existing?.actionEnabled ?? Boolean(input.actionUrl ?? input.ctaText ?? existing?.actionUrl ?? existing?.ctaText);
  const actionButtonName = input.actionButtonName !== undefined ? input.actionButtonName : (input.ctaText ?? existing?.actionButtonName ?? existing?.ctaText ?? null);
  const actionUrl = input.actionUrl !== undefined ? input.actionUrl : (input.targetId ?? existing?.actionUrl ?? existing?.targetId ?? null);
  const actionType = input.actionType ?? existing?.actionType ?? (actionUrl ? AdvertisementActionType.URL : AdvertisementActionType.NONE);
  const legacyAudience = input.targetType === "ALL" || input.targetType === "PINCODE" ? existing?.targetAudience : input.targetType;
  const targetAudience = input.targetAudience ?? existing?.targetAudience ?? audienceFromLegacy(legacyAudience ?? existing?.targetType);
  const displayOrder = input.displayOrder ?? input.priority ?? existing?.displayOrder ?? existing?.priority ?? 0;
  const targetingMode = input.targetingMode ?? (input.targetType === "ALL" || input.targetType === "PINCODE" ? input.targetType : existing?.targetingMode ?? AdvertisementTargetingMode.ALL);
  const durationValue = input.durationValue ?? existing?.durationValue ?? null;
  const durationUnit = input.durationUnit ?? existing?.durationUnit ?? null;
  let startAt = input.startAt !== undefined ? (input.startAt ? new Date(input.startAt) : null) : existing?.startAt ?? null;
  let endAt: Date | null;
  if (durationValue !== null && durationUnit) {
    if (!startAt) startAt = new Date();
    endAt = calculateAdvertisementEndAt(startAt, Number(durationValue), durationUnit);
  } else {
    endAt = input.endAt !== undefined ? (input.endAt ? new Date(input.endAt) : null) : existing?.endAt ?? null;
  }
  return {
    title: input.title ?? existing?.title,
    description: input.description !== undefined ? input.description : existing?.description,
    mediaType,
    mediaUrl,
    thumbnailUrl: input.thumbnailUrl !== undefined ? input.thumbnailUrl : existing?.thumbnailUrl ?? null,
    actionEnabled: Boolean(actionEnabled),
    actionButtonName,
    actionType,
    actionUrl,
    targetAudience,
    status: input.status ?? existing?.status ?? AdvertisementStatus.DRAFT,
    startAt,
    endAt,
    targetingMode,
    durationValue,
    durationUnit,
    displayOrder: Number(displayOrder),
    image: input.image ?? existing?.image ?? mediaUrl,
    media: input.media ?? existing?.media ?? mediaUrl,
    targetType: targetingMode === AdvertisementTargetingMode.PINCODE || targetingMode === AdvertisementTargetingMode.ALL
      ? targetingMode
      : input.targetType ?? existing?.targetType ?? targetAudience,
    targetId: input.targetId ?? existing?.targetId ?? null,
    salonId: input.salonId !== undefined ? input.salonId : existing?.salonId ?? null,
    branchId: input.branchId !== undefined ? input.branchId : existing?.branchId ?? null,
    serviceId: input.serviceId !== undefined ? input.serviceId : existing?.serviceId ?? null,
    ctaText: actionButtonName,
    priority: Number(displayOrder),
    ...(existing ? { updatedById: ownerId } : { createdById: ownerId }),
  };
};

const validateAdvertisementBusinessRules = (data: any) => {
  if ((data.durationValue == null) !== (data.durationUnit == null)) throw { status: 400, message: "durationValue and durationUnit must be provided together" };
  if (data.durationValue != null && (!Number.isInteger(data.durationValue) || data.durationValue <= 0)) throw { status: 400, message: "durationValue must be a positive integer" };
  if ([AdvertisementMediaType.IMAGE, AdvertisementMediaType.VIDEO].includes(data.mediaType) && !data.mediaUrl) throw { status: 400, message: "mediaUrl is required for image and video advertisements" };
  if (data.actionEnabled && (!data.actionButtonName || data.actionType === AdvertisementActionType.NONE || !data.actionUrl)) throw { status: 400, message: "Action button name, action type, and action URL are required when actionEnabled is true" };
  if (data.startAt && data.endAt && data.startAt >= data.endAt) throw { status: 400, message: "endAt must be after startAt" };
};

export async function advertisements(audience: "CUSTOMER" | "VENDOR" = "CUSTOMER", userId?: string) {
  const now = new Date();
  const [customerAddress, vendorLocations] = userId ? await Promise.all([
    audience === "CUSTOMER"
      ? prisma.customerAddress.findFirst({ where: { customerId: userId, isDefault: true }, select: { postalCode: true }, orderBy: { updatedAt: "desc" } })
      : Promise.resolve(null),
    audience === "VENDOR"
      ? prisma.salon.findMany({ where: { ownerId: userId }, select: { address: { select: { pincode: true } } } })
      : Promise.resolve([]),
  ]) : [null, []];
  const postalCodes = [...new Set([
    ...(customerAddress?.postalCode ? [customerAddress.postalCode.trim()] : []),
    ...vendorLocations.map((salon: any) => salon.address?.pincode?.trim()).filter(Boolean),
  ])];
  return prisma.advertisement.findMany({
    where: {
      deletedAt: null,
      status: { in: [AdvertisementStatus.ACTIVE, AdvertisementStatus.SCHEDULED] },
      targetAudience: { in: [audience as AdvertisementTargetAudience, AdvertisementTargetAudience.BOTH] },
      OR: [{ startAt: null }, { startAt: { lte: now } }],
      AND: [
        { OR: [{ endAt: null }, { endAt: { gt: now } }] },
        { OR: [{ targetingMode: AdvertisementTargetingMode.ALL }, ...(postalCodes.length ? [{ targetingMode: AdvertisementTargetingMode.PINCODE, pincodes: { some: { pincode: { in: postalCodes } } } }] : [])] },
      ],
    },
    orderBy: [{ displayOrder: "asc" }, { priority: "desc" }, { createdAt: "desc" }],
    include: advertisementInclude,
  });
}

export async function listAddresses(customerId: string) { return prisma.customerAddress.findMany({ where: { customerId }, orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }] }); }
export async function createAddress(customerId: string, input: any) {
  return prisma.$transaction(async (tx) => {
    if (input.isDefault) {
      const currentDefault = await tx.customerAddress.findFirst({ where: { customerId, isDefault: true } });
      if (currentDefault
        && currentDefault.label === input.label
        && currentDefault.addressLine1 === input.addressLine1
        && currentDefault.addressLine2 === (input.addressLine2 ?? null)
        && currentDefault.city === input.city
        && currentDefault.state === input.state
        && currentDefault.country === input.country
        && currentDefault.postalCode === input.postalCode) {
        return currentDefault;
      }
      await tx.customerAddress.updateMany({ where: { customerId }, data: { isDefault: false } });
    }
    return tx.customerAddress.create({ data: { ...input, customerId } });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}
export async function updateAddress(customerId: string, id: string, input: any) {
  return prisma.$transaction(async (tx) => {
    const ownedAddress = await tx.customerAddress.findFirst({ where: { id, customerId }, select: { id: true } });
    if (!ownedAddress) throw { status: 404, message: "Address not found" };
    if (input.isDefault) await tx.customerAddress.updateMany({ where: { customerId }, data: { isDefault: false } });
    await tx.customerAddress.update({ where: { id }, data: input });
    return tx.customerAddress.findUnique({ where: { id } });
  });
}
export async function deleteAddress(customerId: string, id: string) { const result = await prisma.customerAddress.deleteMany({ where: { id, customerId } }); if (!result.count) throw { status: 404, message: "Address not found" }; return { deleted: true }; }
export async function setDefaultAddress(customerId: string, id: string) { return prisma.$transaction(async (tx) => { const ownedAddress = await tx.customerAddress.findFirst({ where: { id, customerId }, select: { id: true } }); if (!ownedAddress) throw { status: 404, message: "Address not found" }; await tx.customerAddress.updateMany({ where: { customerId }, data: { isDefault: false } }); await tx.customerAddress.update({ where: { id }, data: { isDefault: true } }); return tx.customerAddress.findUnique({ where: { id } }); }); }

export async function creditWallet(customerId: string, amount: number, type: WalletTransactionType, description: string, referenceId?: string) {
  const creditAmount = Math.round((Number.isFinite(amount) ? amount : 0) * 100) / 100;
  if (!(creditAmount > 0)) throw { status: 400, code: "INVALID_WALLET_AMOUNT", message: "Amount must be positive" };
  return prisma.$transaction(async (tx) => {
    if (referenceId) {
      const existing = await tx.walletTransaction.findFirst({
        where: { customerId, referenceId, type, status: WalletTransactionStatus.COMPLETED },
      });
      if (existing) return existing;
    }
    const wallet = await tx.customerWallet.upsert({
      where: { customerId },
      update: {},
      create: { customerId, balance: 0, currency: "INR" },
    });
    const previousBalance = Number(wallet.balance ?? 0);
    const updatedBalance = Math.round((previousBalance + creditAmount) * 100) / 100;
    await tx.customerWallet.update({ where: { id: wallet.id }, data: { balance: updatedBalance } });
    return tx.walletTransaction.create({
      data: {
        walletId: wallet.id,
        customerId,
        amount: creditAmount,
        previousBalance,
        updatedBalance,
        paymentMethod: "WALLET",
        type,
        description,
        referenceId,
        status: WalletTransactionStatus.COMPLETED,
      },
    });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function listOwnedCoupons(ownerId?: string, ownerType?: "ADMIN" | "VENDOR", query: any = {}) {
  const page = Math.max(1, Number(query.page) || 1); const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
  const and: any[] = [];
  const where: any = ownerType === "ADMIN" ? {} : { ownerId, ownerType: "VENDOR" };
  if (query.search) and.push({ OR: [{ code: { contains: String(query.search).trim().toUpperCase(), mode: "insensitive" } }, { title: { contains: String(query.search), mode: "insensitive" } }] });
  const now = new Date();
  const requestedStatus = String(query.status ?? "").toUpperCase();
  if (requestedStatus === "DELETED" || requestedStatus === "ARCHIVED") where.deletedAt = { not: null };
  else if (requestedStatus === "INACTIVE") where.deletedAt = null, where.isActive = false;
  else if (requestedStatus === "SCHEDULED") where.deletedAt = null, where.isActive = true, where.startAt = { gt: now };
  else if (requestedStatus === "ACTIVE") where.deletedAt = null, where.isActive = true, where.startAt = { lte: now }, where.endAt = { gte: now };
  else if (requestedStatus === "EXPIRED") where.deletedAt = null, where.endAt = { lt: now };
  else if (query.status) where.deletedAt = null;
  if (query.discountType) where.discountType = query.discountType;
  if (query.vendorId) and.push({ OR: [{ ownerId: query.vendorId }, { vendorAssignments: { some: { vendorId: query.vendorId } } }] });
  if (query.salonId) and.push({ OR: [{ salonId: query.salonId }, { salonAssignments: { some: { salonId: query.salonId } } }] });
  if (query.branchId) and.push({ OR: [{ branchId: query.branchId }, { branchAssignments: { some: { branchId: query.branchId } } }] });
  if (query.startDate) where.startAt = { gte: new Date(query.startDate) };
  if (query.endDate || query.expiryDate) where.endAt = { lte: new Date(query.endDate ?? query.expiryDate) };
  if (query.expired === "true" || query.expired === true) where.endAt = { lt: new Date() };
  if (and.length) where.AND = and;
  if (requestedStatus !== "DELETED" && requestedStatus !== "ARCHIVED") where.deletedAt = requestedStatus ? where.deletedAt : null;
  const sortBy = query.sortBy === "endAt"
    ? ({ endAt: query.sortOrder === "asc" ? "asc" : "desc" } as const)
    : ({ createdAt: query.sortOrder === "asc" ? "asc" : "desc" } as const);
  const [items, total] = await Promise.all([prisma.coupon.findMany({ where, include: couponInclude, orderBy: sortBy, skip: (page - 1) * limit, take: limit }), prisma.coupon.count({ where })]);
  const usageCounts = await couponUsageCounts(items.map(({ id }) => id));
  const [redemptions, independentInvoices] = await Promise.all([
    prisma.couponRedemption.findMany({
      where: { couponId: { in: items.map(({ id }) => id) }, status: { in: ["APPLIED", "REDEEMED"] } },
      select: { couponId: true, amount: true, redeemedAt: true, appliedAt: true },
    }),
    prisma.billingInvoice.findMany({
      where: { couponId: { in: items.map(({ id }) => id) }, source: "INDEPENDENT", status: "ISSUED" },
      select: { couponId: true, couponDiscount: true, invoiceDate: true },
    }),
  ]);
  const redemptionByCoupon = new Map<string, { discount: number; lastUsedAt: Date | null }>();
  for (const row of redemptions) {
    const current = redemptionByCoupon.get(row.couponId) ?? { discount: 0, lastUsedAt: null };
    current.discount += Number(row.amount);
    const usedAt = row.redeemedAt ?? row.appliedAt;
    if (!current.lastUsedAt || usedAt > current.lastUsedAt) current.lastUsedAt = usedAt;
    redemptionByCoupon.set(row.couponId, current);
  }
  for (const row of independentInvoices) {
    const current = redemptionByCoupon.get(row.couponId!) ?? { discount: 0, lastUsedAt: null };
    current.discount += Number(row.couponDiscount);
    if (!current.lastUsedAt || row.invoiceDate > current.lastUsedAt) current.lastUsedAt = row.invoiceDate;
    redemptionByCoupon.set(row.couponId!, current);
  }
  const mapped = items.map((coupon: any) => {
    const usageCount = usageCounts.get(coupon.id) ?? 0;
    let status: "SCHEDULED" | "ACTIVE" | "EXPIRED" | "INACTIVE" | "DELETED";
    if (coupon.deletedAt) status = "DELETED";
    else if (!coupon.isActive) status = "INACTIVE";
    else if (coupon.startAt > now) status = "SCHEDULED";
    else if (coupon.endAt < now) status = "EXPIRED";
    else status = "ACTIVE";
    const totals = redemptionByCoupon.get(coupon.id) ?? { discount: 0, lastUsedAt: null };
    return {
      ...coupon,
      assignments: couponAssignments(coupon),
      usageCount,
      status,
      remainingUses: coupon.usageLimit == null ? null : Math.max(0, coupon.usageLimit - usageCount),
      totalDiscountGiven: totals.discount,
      lastUsedAt: totals.lastUsedAt,
      canEditCode: usageCount === 0,
      canDelete: usageCount === 0 ? "HARD" : "SOFT",
    };
  });
  return query.page || query.limit ? { items: mapped, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } } : mapped;
}
export async function getOwnedCoupon(ownerId: string | undefined, id: string, ownerType: "ADMIN" | "VENDOR" = "VENDOR") {
  const coupon = await prisma.coupon.findFirst({
    where: { id, ...(ownerType === "VENDOR" ? { ownerId, ownerType: "VENDOR" } : {}) },
    include: couponInclude,
  });
  if (!coupon) throw { status: 404, code: "COUPON_NOT_FOUND", message: "Coupon not found." };
  const usageCounts = await couponUsageCounts([coupon.id]);
  const usageCount = usageCounts.get(coupon.id) ?? 0;
  const [redemptions, invoices] = await Promise.all([
    prisma.couponRedemption.findMany({ where: { couponId: coupon.id, status: { in: ["APPLIED", "REDEEMED"] } }, select: { amount: true, redeemedAt: true, appliedAt: true } }),
    prisma.billingInvoice.findMany({ where: { couponId: coupon.id, source: "INDEPENDENT", status: "ISSUED" }, select: { couponDiscount: true, invoiceDate: true } }),
  ]);
  const lastUsedAt = [...redemptions.map((row) => row.redeemedAt ?? row.appliedAt), ...invoices.map((row) => row.invoiceDate)].sort((a, b) => b.getTime() - a.getTime())[0] ?? null;
  const totalDiscountGiven = redemptions.reduce((sum, row) => sum + Number(row.amount), 0)
    + invoices.reduce((sum, row) => sum + Number(row.couponDiscount), 0);
  const now = new Date();
  const status = coupon.deletedAt ? "DELETED" : !coupon.isActive ? "INACTIVE" : coupon.startAt > now ? "SCHEDULED" : coupon.endAt < now ? "EXPIRED" : "ACTIVE";
  return {
    ...coupon,
    assignments: couponAssignments(coupon),
    usageCount,
    status,
    remainingUses: coupon.usageLimit == null ? null : Math.max(0, coupon.usageLimit - usageCount),
    totalDiscountGiven,
    lastUsedAt,
    canEditCode: usageCount === 0,
    canDelete: usageCount === 0 ? "HARD" : "SOFT",
  };
}

export async function listCouponUsage(
  ownerId: string | undefined,
  id: string,
  ownerType: "ADMIN" | "VENDOR",
  query: { from?: Date; to?: Date; page?: number; limit?: number } = {},
) {
  await getOwnedCoupon(ownerId, id, ownerType);
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
  const dateRange = {
    ...(query.from ? { gte: query.from } : {}),
    ...(query.to ? { lte: query.to } : {}),
  };
  const [redemptions, invoices] = await Promise.all([
    prisma.couponRedemption.findMany({
      where: {
        couponId: id,
        ...(query.from || query.to ? { appliedAt: dateRange } : {}),
      },
      include: {
        customer: { select: { id: true, firstName: true, lastName: true, phone: true, countryCode: true, email: true } },
        booking: { select: { id: true, bookingNumber: true, salonId: true, branchId: true } },
      },
      orderBy: { appliedAt: "desc" },
    }),
    prisma.billingInvoice.findMany({
      where: {
        couponId: id,
        source: "INDEPENDENT",
        status: "ISSUED",
        ...(query.from || query.to ? { invoiceDate: dateRange } : {}),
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
        salonId: true,
        branchId: true,
      },
      orderBy: { invoiceDate: "desc" },
    }),
  ]);
  const entries = [
    ...redemptions.map((entry) => ({
      id: entry.id,
      type: "BOOKING" as const,
      customer: entry.customer,
      booking: entry.booking,
      invoice: null,
      status: entry.status,
      appliedAt: entry.appliedAt,
      redeemedAt: entry.redeemedAt,
      originalAmount: Number(entry.eligibleSubtotal ?? 0),
      discountAmount: Number(entry.amount),
    })),
    ...invoices.map((entry) => ({
      id: entry.id,
      type: "INVOICE" as const,
      customer: { id: entry.customerId, name: entry.customerName, mobile: entry.customerMobile },
      booking: null,
      invoice: { id: entry.id, invoiceNumber: entry.invoiceNumber, salonId: entry.salonId, branchId: entry.branchId },
      status: "REDEEMED" as const,
      appliedAt: entry.invoiceDate,
      redeemedAt: entry.invoiceDate,
      originalAmount: Number(entry.subtotal),
      discountAmount: Number(entry.couponDiscount),
    })),
  ].sort((a, b) => b.appliedAt.getTime() - a.appliedAt.getTime());
  const totalDiscountGiven = entries.reduce((sum, entry) => sum + entry.discountAmount, 0);
  return {
    items: entries.slice((page - 1) * limit, page * limit),
    summary: { totalRedemptions: entries.filter((entry) => entry.status === "REDEEMED" || entry.status === "APPLIED").length, totalDiscountGiven },
    pagination: { page, limit, total: entries.length, totalPages: Math.ceil(entries.length / limit) },
  };
}

export async function listCouponCustomers(
  ownerId: string | undefined,
  id: string,
  ownerType: "ADMIN" | "VENDOR",
  query: { from?: Date; to?: Date; page?: number; limit?: number } = {},
) {
  await getOwnedCoupon(ownerId, id, ownerType);
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
  const dateRange = {
    ...(query.from ? { gte: query.from } : {}),
    ...(query.to ? { lte: query.to } : {}),
  };
  const [redemptions, invoices] = await Promise.all([
    prisma.couponRedemption.groupBy({
      by: ["customerId"],
      where: { couponId: id, status: { in: ["APPLIED", "REDEEMED"] }, ...(query.from || query.to ? { appliedAt: dateRange } : {}) },
      _count: { _all: true },
      _sum: { amount: true },
    }),
    prisma.billingInvoice.groupBy({
      by: ["customerId"],
      where: { couponId: id, source: "INDEPENDENT", status: "ISSUED", customerId: { not: null }, ...(query.from || query.to ? { invoiceDate: dateRange } : {}) },
      _count: { _all: true },
      _sum: { couponDiscount: true },
    }),
  ]);
  const customers = new Map<string, { redemptions: number; discountAmount: number }>();
  for (const row of redemptions) customers.set(row.customerId, {
    redemptions: row._count._all,
    discountAmount: Number(row._sum.amount ?? 0),
  });
  for (const row of invoices) {
    if (!row.customerId) continue;
    const current = customers.get(row.customerId) ?? { redemptions: 0, discountAmount: 0 };
    current.redemptions += row._count._all;
    current.discountAmount += Number(row._sum.couponDiscount ?? 0);
    customers.set(row.customerId, current);
  }
  const sortedCustomers = [...customers.entries()]
    .map(([customerId, totals]) => ({ customerId, ...totals }))
    .sort((a, b) => b.redemptions - a.redemptions || b.discountAmount - a.discountAmount);
  const total = sortedCustomers.length;
  const pageRows = sortedCustomers.slice((page - 1) * limit, page * limit);
  const users = pageRows.length
    ? await prisma.user.findMany({
      where: { id: { in: pageRows.map(({ customerId }) => customerId) } },
      select: { id: true, firstName: true, lastName: true, phone: true, countryCode: true, email: true },
    })
    : [];
  const userById = new Map(users.map((user) => [user.id, user]));
  return {
    items: pageRows.map((row) => ({ ...row, customer: userById.get(row.customerId) ?? null })),
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
}

export async function saveCoupon(ownerId: string, ownerType: "ADMIN" | "VENDOR", input: any, id?: string) {
  const normalizedCode = String(input.code ?? "").trim().toUpperCase();
  if (!/^[A-Z0-9_-]{3,30}$/.test(normalizedCode)) {
    throw { status: 400, code: "INVALID_COUPON_CODE", message: "Coupon code must be 3-30 characters using uppercase letters, numbers, underscores or hyphen." };
  }
  const discountValue = Number(input.discountValue);
  const minimum = Number(input.minimumOrderAmount ?? 0);
  const maximum = input.maximumDiscount == null ? null : Number(input.maximumDiscount);
  const usageLimit = input.usageLimit == null ? null : Number(input.usageLimit);
  const perCustomer = input.usagePerCustomer == null ? null : Number(input.usagePerCustomer);
  const perSalon = input.usagePerSalon == null ? null : Number(input.usagePerSalon);
  const startAt = new Date(input.startAt);
  const endAt = new Date(input.endAt);
  if (!input.code || !input.title || !Object.values(CouponDiscountType).includes(input.discountType)
    || !Number.isFinite(discountValue) || discountValue <= 0
    || (input.discountType === CouponDiscountType.PERCENTAGE && discountValue > 100)
    || minimum < 0 || (maximum !== null && (maximum < 0 || !Number.isFinite(maximum)))
    || (usageLimit !== null && (!Number.isInteger(usageLimit) || usageLimit < 1))
    || (perCustomer !== null && (!Number.isInteger(perCustomer) || perCustomer < 1))
    || (perSalon !== null && (!Number.isInteger(perSalon) || perSalon < 1))
    || Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime()) || startAt > endAt
    || !Object.values(CouponCustomerEligibility).includes(input.customerEligibility ?? CouponCustomerEligibility.ALL)) {
    throw { status: 400, code: "INVALID_COUPON", message: "Coupon details are invalid." };
  }
  const assignments = await validateCouponScope(ownerId, ownerType, input);
  if ((input.customerEligibility ?? CouponCustomerEligibility.ALL) === CouponCustomerEligibility.SELECTED_CUSTOMERS
    && !assignments.customerIds.length) {
    throw { status: 400, code: "COUPON_CUSTOMERS_REQUIRED", message: "Select at least one customer for a customer-specific coupon." };
  }
  const existing = id ? await prisma.coupon.findUnique({ where: { id }, select: { id: true, ownerId: true, ownerType: true, code: true, deletedAt: true } }) : null;
  if (id && (!existing || (ownerType === "VENDOR" && (existing.ownerId !== ownerId || existing.ownerType !== "VENDOR")))) {
    throw { status: 404, code: "COUPON_NOT_FOUND", message: "Coupon not found." };
  }
  if (existing?.deletedAt) throw { status: 409, code: "COUPON_DELETED", message: "Deleted coupons cannot be changed or reactivated." };
  if (id && existing) {
    const usageCount = (await couponUsageCounts([existing.id])).get(existing.id) ?? 0;
    if (usageCount > 0 && normalizedCode !== existing.code) {
      throw { status: 409, code: "COUPON_CODE_LOCKED", message: "This coupon has been used. Create a new coupon instead of renaming it." };
    }
    if (usageLimit !== null && usageLimit < usageCount) {
      throw { status: 400, code: "USAGE_LIMIT_BELOW_USED", message: "Usage limit cannot be lower than the number of uses." };
    }
  }
  if (input.isActive && endAt < new Date()) {
    throw { status: 400, code: "COUPON_EXPIRED", message: "Expired coupons cannot be activated." };
  }
  const data = {
    code: normalizedCode,
    title: input.title,
    description: input.description,
    imageUrl: input.imageUrl ?? null,
    ownerType: existing?.ownerType ?? ownerType,
    ownerId: existing?.ownerId ?? ownerId,
    salonId: assignments.salonIds.length === 1 ? assignments.salonIds[0] : null,
    branchId: assignments.branchIds.length === 1 ? assignments.branchIds[0] : null,
    serviceId: assignments.serviceIds.length === 1 ? assignments.serviceIds[0] : null,
    discountType: input.discountType,
    discountValue,
    minimumOrderAmount: minimum,
    maximumDiscount: maximum,
    usageLimit,
    usagePerCustomer: perCustomer,
    usagePerSalon: perSalon,
    customerEligibility: input.customerEligibility ?? CouponCustomerEligibility.ALL,
    visibility: input.visibility ?? CouponVisibility.PUBLIC,
    firstBookingOnly: Boolean(input.firstBookingOnly),
    stackable: input.stackable !== false,
    bookingTypes: input.bookingTypes ?? [],
    paymentMethods: input.paymentMethods ?? [],
    startAt,
    endAt,
    isActive: Boolean(input.isActive),
  };
  try {
    const coupon = await prisma.$transaction(async (tx) => {
      const saved = id ? await tx.coupon.update({ where: { id }, data }) : await tx.coupon.create({ data });
      await Promise.all([
        tx.couponVendor.deleteMany({ where: { couponId: saved.id } }),
        tx.couponCustomer.deleteMany({ where: { couponId: saved.id } }),
        tx.couponSalon.deleteMany({ where: { couponId: saved.id } }),
        tx.couponBranch.deleteMany({ where: { couponId: saved.id } }),
        tx.couponService.deleteMany({ where: { couponId: saved.id } }),
        tx.couponProduct.deleteMany({ where: { couponId: saved.id } }),
        tx.couponServiceCategory.deleteMany({ where: { couponId: saved.id } }),
        tx.couponProductCategory.deleteMany({ where: { couponId: saved.id } }),
      ]);
      if (assignments.vendorIds.length) await tx.couponVendor.createMany({ data: assignments.vendorIds.map((vendorId) => ({ couponId: saved.id, vendorId })) });
      if (assignments.customerIds.length) await tx.couponCustomer.createMany({ data: assignments.customerIds.map((customerId) => ({ couponId: saved.id, customerId })) });
      if (assignments.salonIds.length) await tx.couponSalon.createMany({ data: assignments.salonIds.map((salonId) => ({ couponId: saved.id, salonId })) });
      if (assignments.branchIds.length) await tx.couponBranch.createMany({ data: assignments.branchIds.map((branchId) => ({ couponId: saved.id, branchId })) });
      if (assignments.serviceIds.length) await tx.couponService.createMany({ data: assignments.serviceIds.map((serviceId) => ({ couponId: saved.id, serviceId })) });
      if (assignments.productIds.length) await tx.couponProduct.createMany({ data: assignments.productIds.map((productId) => ({ couponId: saved.id, productId })) });
      if (assignments.serviceCategoryIds.length) await tx.couponServiceCategory.createMany({ data: assignments.serviceCategoryIds.map((categoryId) => ({ couponId: saved.id, categoryId })) });
      if (assignments.productCategoryIds.length) await tx.couponProductCategory.createMany({ data: assignments.productCategoryIds.map((categoryId) => ({ couponId: saved.id, categoryId })) });
      return saved;
    });
    return prisma.coupon.findUnique({ where: { id: coupon.id }, include: couponInclude });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw { status: 409, code: "COUPON_CODE_EXISTS", message: "A coupon with this code already exists." };
    }
    throw error;
  }
}
export async function setCouponStatus(ownerId: string | undefined, id: string, isActive: boolean, ownerType: "ADMIN" | "VENDOR" = "VENDOR") {
  const coupon = await prisma.coupon.findFirst({
    where: { id, deletedAt: null, ...(ownerType === "VENDOR" ? { ownerId, ownerType: "VENDOR" } : {}) },
  });
  if (!coupon) {
    const deleted = await prisma.coupon.findFirst({ where: { id, ...(ownerType === "VENDOR" ? { ownerId, ownerType: "VENDOR" } : {}) } });
    if (deleted?.deletedAt) throw { status: 409, code: "COUPON_DELETED", message: "Deleted coupons cannot be changed or reactivated." };
    throw { status: 404, code: "COUPON_NOT_FOUND", message: "Coupon not found." };
  }
  if (isActive && coupon.endAt < new Date()) throw { status: 400, code: "COUPON_EXPIRED", message: "Expired coupons cannot be activated." };
  return prisma.coupon.update({ where: { id }, data: { isActive } });
}
export async function deleteCoupon(ownerId: string | undefined, id: string, ownerType: "ADMIN" | "VENDOR" = "VENDOR", deletedById?: string) {
  const coupon = await prisma.coupon.findFirst({
    where: { id, deletedAt: null, ...(ownerType === "VENDOR" ? { ownerId, ownerType: "VENDOR" } : {}) },
  });
  if (!coupon) throw { status: 404, code: "COUPON_NOT_FOUND", message: "Coupon not found." };
  const usageCount = (await couponUsageCounts([coupon.id])).get(coupon.id) ?? 0;
  if (usageCount === 0) {
    await prisma.coupon.delete({ where: { id: coupon.id } });
    return { deleted: true, archived: false };
  }
  await prisma.coupon.update({
    where: { id: coupon.id },
    data: { deletedAt: new Date(), deletedById: deletedById ?? null, isActive: false },
  });
  return { deleted: true, archived: true };
}
export async function listOwnedAdvertisements(_ownerId: string, query: any = {}) {
  const page = Math.max(1, Number(query.page) || 1); const limit = Math.min(100, Math.max(1, Number(query.limit ?? query.pageSize) || 20));
  const now = new Date();
  const and: any[] = [];
  const requestedTargetType = String(query.targetType ?? "").toUpperCase();
  const requestedTargetingMode = query.targetingMode ?? (requestedTargetType === "ALL" || requestedTargetType === "PINCODE" ? requestedTargetType : undefined);
  const requestedAudience = query.targetAudience ?? (["CUSTOMER", "CUSTOMERS", "VENDOR", "VENDORS", "BOTH"].includes(requestedTargetType)
    ? requestedTargetType.replace(/S$/, "")
    : undefined);

  if (query.status === "EXPIRED") {
    and.push({ OR: [{ status: AdvertisementStatus.EXPIRED }, { status: { in: [AdvertisementStatus.ACTIVE, AdvertisementStatus.SCHEDULED] }, endAt: { lte: now } }] });
  } else if (query.status === "SCHEDULED") {
    and.push({ OR: [
      { status: AdvertisementStatus.SCHEDULED, startAt: { gt: now }, OR: [{ endAt: null }, { endAt: { gt: now } }] },
      { status: AdvertisementStatus.ACTIVE, startAt: { gt: now }, OR: [{ endAt: null }, { endAt: { gt: now } }] },
    ] });
  } else if (query.status === "ACTIVE") {
    and.push({
      status: { in: [AdvertisementStatus.ACTIVE, AdvertisementStatus.SCHEDULED] },
      AND: [{ OR: [{ startAt: null }, { startAt: { lte: now } }] }, { OR: [{ endAt: null }, { endAt: { gt: now } }] }],
    });
  } else if (query.status) {
    and.push({ status: query.status });
  }

  if (requestedAudience) and.push({ targetAudience: requestedAudience });
  if (requestedTargetingMode) and.push({ targetingMode: requestedTargetingMode });
  if (query.mediaType ?? query.type) and.push({ mediaType: query.mediaType ?? query.type });
  if (query.pincode) and.push({ pincodes: { some: { pincode: query.pincode } } });
  if (query.startDate) and.push({ startAt: { gte: new Date(query.startDate) } });
  if (query.endDate) and.push({ endAt: { lte: new Date(query.endDate) } });
  if (query.search) {
    const search = String(query.search).trim();
    const mediaTypeSearch = Object.values(AdvertisementMediaType).includes(search.toUpperCase() as AdvertisementMediaType)
      ? [{ mediaType: search.toUpperCase() }]
      : [];
    const idSearch = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(search)
      ? [{ id: search }]
      : [];
    and.push({ OR: [
      { title: { contains: search, mode: "insensitive" } },
      { description: { contains: search, mode: "insensitive" } },
      { targetType: { contains: search, mode: "insensitive" } },
      { pincodes: { some: { pincode: { contains: search } } } },
      ...idSearch,
      ...mediaTypeSearch,
    ] });
  }
  const where: any = { deletedAt: null, ...(and.length ? { AND: and } : {}) };
  const sortOrder: Prisma.SortOrder = query.sortOrder === "desc" ? "desc" : "asc";
  const orderBy: Prisma.AdvertisementOrderByWithRelationInput[] = [];
  switch (query.sortBy) {
    case "createdAt": orderBy.push({ createdAt: sortOrder }); break;
    case "updatedAt": orderBy.push({ updatedAt: sortOrder }); break;
    case "startAt": orderBy.push({ startAt: sortOrder }); break;
    case "endAt": orderBy.push({ endAt: sortOrder }); break;
    case "title": orderBy.push({ title: sortOrder }); break;
    case "status": orderBy.push({ status: sortOrder }); break;
    case "displayOrder": orderBy.push({ displayOrder: sortOrder }); break;
    default: orderBy.push({ displayOrder: "asc" });
  }
  if (query.sortBy !== "createdAt") orderBy.push({ createdAt: "desc" });
  const [items, total] = await Promise.all([prisma.advertisement.findMany({ where, orderBy, skip: (page - 1) * limit, take: limit, include: advertisementAdminInclude }), prisma.advertisement.count({ where })]);
  return { items: items.map((item) => advertisementAdminView(item, now)), pagination: { page, limit, total, totalPages: Math.ceil(total / limit), hasNextPage: page * limit < total, hasPreviousPage: page > 1 } };
}
export async function getAdvertisement(id: string) {
  const advertisement = await prisma.advertisement.findUnique({ where: { id }, include: advertisementAdminInclude });
  if (!advertisement) throw { status: 404, message: "Advertisement not found" };
  return advertisementAdminView(advertisement);
}
export async function saveAdvertisement(ownerId: string, input: any, id?: string) {
  const existing = id ? await prisma.advertisement.findUnique({ where: { id }, include: { pincodes: { select: { pincode: true } } } }) : undefined;
  if (id && !existing) throw { status: 404, message: "Advertisement not found" };
  const data = advertisementData(input, ownerId, existing);
  validateAdvertisementBusinessRules(data);
  const mode = data.targetingMode as AdvertisementTargetingMode;
  const requestedPincodes = input.pincodes === undefined ? existing?.pincodes?.map((item: any) => item.pincode) ?? [] : [...new Set(input.pincodes.map((value: string) => value.trim()))];
  if (mode === AdvertisementTargetingMode.PINCODE && (!requestedPincodes.length || requestedPincodes.some((value: string) => !/^\d{6}$/.test(value)))) {
    throw { status: 400, message: "PINCODE targeting requires one or more valid six-digit pincodes" };
  }
  const relationUpdate = { deleteMany: {}, ...(mode === AdvertisementTargetingMode.PINCODE ? { create: requestedPincodes.map((pincode: string) => ({ pincode })) } : {}) };
  const saved = await prisma.$transaction(async (tx) => id
    ? tx.advertisement.update({ where: { id }, data: { ...data, pincodes: relationUpdate } })
    : tx.advertisement.create({ data: { ...data, createdById: ownerId, pincodes: mode === AdvertisementTargetingMode.PINCODE ? { create: requestedPincodes.map((pincode: string) => ({ pincode })) } : undefined } }));
  return getAdvertisement(saved.id);
}
export async function setAdvertisementStatus(ownerId: string, id: string, status: AdvertisementStatus) {
  const result = await prisma.advertisement.update({ where: { id }, data: { status, updatedById: ownerId } });
  return getAdvertisement(result.id);
}
export async function deleteAdvertisement(ownerId: string, id: string) { const result = await prisma.advertisement.update({ where: { id }, data: { status: AdvertisementStatus.ARCHIVED, deletedAt: new Date(), updatedById: ownerId } }); return result; }
export async function reorderAdvertisements(ownerId: string, items: Array<{ id: string; displayOrder: number }>) { return prisma.$transaction(items.map((item) => prisma.advertisement.update({ where: { id: item.id }, data: { displayOrder: item.displayOrder, priority: item.displayOrder, updatedById: ownerId } }))); }
