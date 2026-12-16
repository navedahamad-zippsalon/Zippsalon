import { z } from "zod";
import { BookingMedium, CouponCustomerEligibility, CouponDiscountType, CouponVisibility, PaymentMethod } from "@prisma/client";

const uuidList = z.array(z.string().uuid()).max(100).default([]);
const dateValue = z.coerce.date().refine((date) => !Number.isNaN(date.getTime()), "Enter a valid coupon date.");

export const couponManagementSchema = z.preprocess((value) => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return value;
  const input = value as Record<string, unknown>;
  const categories = typeof input.applicableCategories === "object" && input.applicableCategories !== null
    ? input.applicableCategories as Record<string, unknown>
    : {};
  const discountType = typeof input.discountType === "string" ? input.discountType.trim().toUpperCase() : input.discountType;
  const withSingular = (plural: unknown, singular: unknown) =>
    Array.isArray(plural) && plural.length ? plural : singular ? [singular] : plural;
  return {
    ...input,
    code: input.code ?? input.couponCode,
    title: input.title ?? input.name ?? input.couponName,
    discountType: discountType === "FIXED_AMOUNT" ? "FIXED" : discountType === "PERCENT" ? "PERCENTAGE" : discountType,
    isActive: input.isActive ?? (input.status === "ACTIVE" ? true : input.status === "INACTIVE" ? false : undefined),
    minimumOrderAmount: input.minimumOrderAmount ?? input.minimumBillAmount,
    startAt: input.startAt ?? input.startDate,
    endAt: input.endAt ?? input.expiryDate,
    usagePerCustomer: input.usagePerCustomer ?? input.perCustomerLimit,
    usagePerSalon: input.usagePerSalon ?? input.maximumUsagePerSalon,
    imageUrl: input.imageUrl ?? input.couponImage,
    firstBookingOnly: input.firstBookingOnly ?? false,
    stackable: input.stackable ?? true,
    customerIds: input.customerIds ?? input.applicableCustomerIds ?? (input.customerId ? [input.customerId] : []),
    salonIds: withSingular(input.salonIds, input.salonId),
    branchIds: withSingular(input.branchIds, input.branchId),
    serviceIds: withSingular(input.serviceIds ?? input.applicableServices, input.serviceId),
    productIds: withSingular(input.productIds ?? input.applicableProducts, input.productId),
    serviceCategoryIds: input.serviceCategoryIds ?? input.applicableServiceCategoryIds ?? categories.serviceCategoryIds,
    productCategoryIds: input.productCategoryIds ?? input.applicableProductCategoryIds ?? categories.productCategoryIds,
  };
}, z.object({
  code: z.string().trim().transform((value) => value.toUpperCase()).refine(
    (value) => /^[A-Z0-9_-]{3,30}$/.test(value),
    "INVALID_COUPON_CODE",
  ),
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().max(1000).nullable().optional(),
  imageUrl: z.string().trim().url().max(2048).nullable().optional(),
  discountType: z.nativeEnum(CouponDiscountType),
  discountValue: z.coerce.number().finite().positive().max(100_000_000),
  minimumOrderAmount: z.coerce.number().finite().min(0).max(100_000_000).default(0),
  maximumDiscount: z.coerce.number().finite().positive().max(100_000_000).nullable().optional(),
  startAt: dateValue,
  endAt: dateValue,
  usageLimit: z.coerce.number().int().positive().nullable().optional(),
  usagePerCustomer: z.coerce.number().int().positive().nullable().optional(),
  usagePerSalon: z.coerce.number().int().positive().nullable().optional(),
  customerEligibility: z.nativeEnum(CouponCustomerEligibility).default(CouponCustomerEligibility.ALL),
  visibility: z.nativeEnum(CouponVisibility).default(CouponVisibility.PUBLIC),
  firstBookingOnly: z.boolean().default(false),
  stackable: z.boolean().default(true),
  bookingTypes: z.array(z.nativeEnum(BookingMedium)).max(10).default([]),
  paymentMethods: z.array(z.nativeEnum(PaymentMethod)).max(20).default([]),
  customerIds: uuidList,
  vendorIds: uuidList,
  salonIds: uuidList,
  salonId: z.string().uuid().optional(),
  branchIds: uuidList,
  branchId: z.string().uuid().optional(),
  serviceIds: uuidList,
  serviceId: z.string().uuid().optional(),
  productIds: uuidList,
  serviceCategoryIds: uuidList,
  productCategoryIds: uuidList,
  isActive: z.boolean().default(false),
}).refine((value) => value.endAt >= value.startAt, {
  path: ["endAt"],
  message: "Coupon expiry must be on or after its start date.",
}).refine((value) => value.discountType !== CouponDiscountType.PERCENTAGE || value.discountValue <= 100, {
  path: ["discountValue"],
  message: "Percentage discounts cannot exceed 100.",
}).refine((value) => value.customerEligibility !== CouponCustomerEligibility.SELECTED_CUSTOMERS || value.customerIds.length > 0, {
  path: ["customerIds"],
  message: "Select at least one customer for a customer-specific coupon.",
}));

export const couponListQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  status: z.enum(["ACTIVE", "INACTIVE", "ARCHIVED", "DELETED", "SCHEDULED", "EXPIRED"]).optional(),
  discountType: z.nativeEnum(CouponDiscountType).optional(),
  salonId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  startDate: dateValue.optional(),
  endDate: dateValue.optional(),
  expired: z.enum(["true", "false"]).optional(),
  visibility: z.nativeEnum(CouponVisibility).optional(),
  sortBy: z.enum(["createdAt", "endAt", "usageCount"]).optional().default("createdAt"),
  sortOrder: z.enum(["asc", "desc"]).optional().default("desc"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const couponStatusSchema = z.object({
  isActive: z.boolean().optional(),
  status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
  salonId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
}).refine((value) => value.isActive !== undefined || value.status !== undefined, {
  message: "Provide isActive or status.",
});

export const couponIdParamsSchema = z.object({ id: z.string().uuid() });

const serviceIdsQuery = z.preprocess((value) => {
  if (typeof value === "string") return value.split(",").map((id) => id.trim()).filter(Boolean);
  return value;
}, z.array(z.string().uuid()).max(100).default([]));

export const customerCouponsQuerySchema = z.object({
  salonId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  vendorId: z.string().uuid().optional(),
  serviceId: z.string().uuid().optional(),
  serviceIds: serviceIdsQuery,
  bookingAmount: z.coerce.number().finite().min(0).optional(),
  bookingType: z.nativeEnum(BookingMedium).optional(),
  paymentMethod: z.nativeEnum(PaymentMethod).optional(),
  search: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const normalizeCustomerCouponInput = (value: unknown) => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return value;
  const input = value as Record<string, unknown>;
  return {
    ...input,
    code: input.code ?? input.couponCode,
    amount: input.amount ?? input.bookingAmount,
  };
};

const customerCouponContextSchema = z.object({
  code: z.string().trim().min(1).max(100),
  salonId: z.string().uuid(),
  branchId: z.string().uuid().optional(),
  serviceIds: z.array(z.string().uuid()).max(100).default([]),
  amount: z.coerce.number().finite().min(0).max(100_000_000),
  bookingType: z.nativeEnum(BookingMedium).optional(),
  paymentMethod: z.nativeEnum(PaymentMethod).optional(),
});

export const customerCouponValidationSchema = z.preprocess(normalizeCustomerCouponInput, customerCouponContextSchema);

export const customerCouponApplySchema = z.preprocess(normalizeCustomerCouponInput, z.object({
  bookingId: z.string().uuid(),
  code: z.string().trim().min(1).max(100),
}));

export const customerCouponRemoveSchema = z.object({ bookingId: z.string().uuid() });

export const adminCouponUsageQuerySchema = z.object({
  from: dateValue.optional(),
  to: dateValue.optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
}).refine((value) => !value.from || !value.to || value.from <= value.to, {
  path: ["to"],
  message: "End date must be on or after start date.",
});
