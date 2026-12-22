import { Request, Response, NextFunction } from "express";
import { BookingMedium } from "@prisma/client";
import { prisma } from "../../infrastructure/database/prisma";
import { getUserPermissions, getMenus } from "../rbac/rbac.service";
import { bookingService } from "../booking/booking.service";
import { bookingCustomerView } from "../booking/booking-customer";
import * as commerce from "./customer-commerce.service";
import { getCustomerProfileStatus } from "./customer-profile.service";
import { isBranchModuleEnabledForSalon } from "../salon/branch-access.service";
import { z } from "zod";
import { isPureCustomerUser } from "../../common/utils/role.util";
import { listTopRatedSalons, publishedReviewSummaries } from "./customer-top-rated.service";
import { topRatedSalonQuerySchema } from "../../validators/customer-discovery";
import {
  customerBookingCancellationSchema,
  customerBookingPaymentInitiateSchema,
} from "../../validators/bookings";
import { customerDiscoveryConfig, isWithinMaximumAdvanceBookingWindow } from "../../config/customer-discovery";
import {
  getLocalDateBounds,
  getLocalWeekday,
  getApplicableWorkingHoursForDay,
  getWorkingHoursViolation,
  localDateTimeToUtc,
} from "../salon/branch-working-hours";
import {
  findAvailablePublicStaff,
  generateWorkingTimeSlots,
  getPublicStaffSlotStatus,
} from "../direct-booking/public-booking-scheduling";
import { getBookingAppointmentTimeFields } from "../booking/booking-time";
import * as referrals from "./referral.service";
import { customerWalletRedeemSchema } from "./referral.validation";
import { resolvePublicAssetUrl } from "../../common/utils/public-asset.util";
import { slugify } from "../../common/utils/slug.util";
import { calculateItemizedInvoiceTotals, resolveConfiguredCategoryGstRates } from "../billing/billing-calculation";

const userId = (req: Request) => (req as any).user.userId as string;
const send = (res: Response, data: unknown) => res.json({ success: true, data });
const customerGenderSchema = z.preprocess(
  (value) => value === "" ? null : value,
  z.enum(["MALE", "FEMALE", "OTHER", "PREFER_NOT_TO_SAY"]).nullable(),
);
const dateOfBirthSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?Z)?$/, "Date of birth must use YYYY-MM-DD or an ISO UTC date")
  .refine((value) => {
    const dateOnly = value.slice(0, 10);
    const date = new Date(`${dateOnly}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime())
      && date.toISOString().slice(0, 10) === dateOnly
      && date <= new Date(new Date().toISOString().slice(0, 10));
  }, "Date of birth must be a valid date and cannot be in the future");
const profileUpdateSchema = z.object({
  firstName: z.string().trim().min(2).max(50).optional(),
  lastName: z.string().trim().min(2).max(50).nullable().optional(),
  gender: customerGenderSchema.optional(),
  dob: dateOfBirthSchema.nullable().optional(),
});
const customerAddressSchema = z.object({
  label: z.string().trim().min(1).max(50).default("Home"),
  addressLine1: z.string().trim().min(1).max(255),
  addressLine2: z.string().trim().max(255).nullable().optional(),
  city: z.string().trim().min(1).max(120),
  state: z.string().trim().min(1).max(120),
  country: z.string().trim().min(1).max(120).default("India"),
  postalCode: z.string().trim().min(1).max(32),
  isDefault: z.boolean().default(false),
}).strict().superRefine((address, context) => {
  if (address.country.toLowerCase() === "india" && !/^\d{6}$/.test(address.postalCode)) {
    context.addIssue({ code: "custom", path: ["postalCode"], message: "Enter a valid 6-digit Indian PIN code." });
  }
});
const allowedSalons = async (id: string) => prisma.salonCustomer.findMany({ where: { userId: id, salon: { isActive: true } }, select: { salonId: true, salon: { select: { id: true, name: true, parentId: true, ownerId: true, address: true } } } });
const requestedSalon = async (id: string, salonId?: string) => {
  if (salonId) {
    const salon = await prisma.salon.findFirst({ where: { id: salonId, isActive: true }, select: { id: true, name: true, parentId: true, ownerId: true, address: true } });
    if (!salon) throw { status: 404, message: "Salon not found or inactive" };
    return salon;
  }
  const mappedSalon = (await allowedSalons(id))[0]?.salon;
  if (mappedSalon) return mappedSalon;
  const salon = await prisma.salon.findFirst({ where: { isActive: true, parentId: null }, orderBy: { createdAt: "asc" }, select: { id: true, name: true, parentId: true, ownerId: true, address: true } });
  if (!salon) throw { status: 404, message: "No active salon found" };
  return salon;
};
const branchContextForSalon = async (salonId: string, requestedBranchId?: string) => {
  const salon = await prisma.salon.findUnique({
    where: { id: salonId },
    select: { id: true, ownerId: true, parentId: true, isActive: true },
  });
  if (!salon || !salon.isActive) throw { status: 404, message: "Salon not found or inactive" };
  const rootSalon = salon.parentId
    ? await prisma.salon.findUnique({ where: { id: salon.parentId }, select: { id: true, ownerId: true, isActive: true } })
    : salon;
  if (!rootSalon || !rootSalon.isActive) throw { status: 404, message: "Salon not found or inactive" };

  const enabled = await isBranchModuleEnabledForSalon(rootSalon.id);
  const selectedBranchId = enabled ? requestedBranchId ?? (salon.parentId ? salon.id : undefined) : undefined;
  if (selectedBranchId) {
    const branch = await prisma.salon.findFirst({
      where: { id: selectedBranchId, parentId: rootSalon.id, isActive: true },
      select: { id: true },
    });
    if (!branch) throw { status: 400, message: "Selected branch does not belong to this salon" };
  }

  const branchIds = enabled
    ? selectedBranchId ? [selectedBranchId] : []
    : (await prisma.salon.findMany({ where: { parentId: rootSalon.id, isActive: true }, select: { id: true } })).map(({ id }) => id);
  return {
    rootSalon,
    enabled,
    branchId: enabled ? selectedBranchId : undefined,
    salonIds: [rootSalon.id, ...branchIds],
  };
};

const publicSalonSelect = {
  id: true, name: true, description: true, ownerId: true, parentId: true, timings: true, isActive: true,
  address: true, images: true, contacts: true,
} as const;
const publicStaffSelect = {
  id: true, salonId: true, role: true, isActive: true,
  user: { select: { id: true, firstName: true, lastName: true } },
} as const;
const serviceSelect = {
  id: true, salonId: true, name: true, description: true, basePrice: true, baseDuration: true, isActive: true,
  category: { select: { id: true, name: true } }, images: { select: { id: true, url: true } },
} as const;
const fullName = (user: { firstName: string; lastName: string | null }) => `${user.firstName} ${user.lastName ?? ""}`.trim();
const salonView = (salon: any, reviews?: { rating: number | null; reviewCount: number }) => ({
  ...salon,
  logo: salon.images?.[0]?.url ?? null,
  coverImage: salon.images?.[0]?.url ?? null,
  city: salon.address?.city ?? null,
  phone: salon.contacts?.find((contact: any) => contact.isPrimary)?.phone ?? salon.contacts?.[0]?.phone ?? null,
  whatsapp: salon.contacts?.find((contact: any) => contact.isWhatsapp)?.phone ?? null,
  website: null,
  rating: reviews ? reviews.rating : null,
  reviewCount: reviews?.reviewCount ?? 0,
  isOpen: salon.isActive,
});
const cancellationReasonFromNotes = (notes: string | null | undefined) =>
  notes?.split("\n").find((line) => line.startsWith("Cancellation reason: "))?.slice("Cancellation reason: ".length) ?? null;
const bookingView = (booking: any) => ({
  ...getBookingAppointmentTimeFields(booking),
  id: booking.id,
  bookingNumber: booking.id,
  medium: booking.medium,
  customer: bookingCustomerView(booking.customer, booking.guestBooking),
  salon: booking.salon ? { id: booking.salon.id, name: booking.salon.name, image: booking.salon.images?.[0]?.url ?? null } : null,
  branch: booking.branch ? { id: booking.branch.id, name: booking.branch.name } : null,
  services: booking.services.map((item: any) => ({ id: item.serviceId ?? item.comboId, name: item.name, price: item.price, duration: item.service?.baseDuration ?? item.combo?.duration ?? null })),
  staff: booking.staff ? { id: booking.staff.id, name: fullName(booking.staff.user), image: null } : null,
  bookingDate: booking.bookingDate,
  subtotal: booking.totalAmount, discount: booking.discountAmount, tax: booking.totalTaxAmount, total: booking.finalAmount,
  paymentStatus: Number(booking.totalPaid) >= Number(booking.finalAmount)
    ? "COMPLETED"
    : Number(booking.totalPaid) > 0 ? "PARTIALLY_PAID" : "PENDING",
  bookingStatus: booking.status,
  cancellationReason: cancellationReasonFromNotes(booking.notes),
  review: booking.reviews?.[0] ?? null,
});

export async function home(req: Request, res: Response, next: NextFunction) {
  try {
    const customerId = userId(req);
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
    const city = req.query.city ? String(req.query.city) : undefined;
    const search = req.query.search ? String(req.query.search) : undefined;
    const category = req.query.category ? String(req.query.category) : undefined;
    const salonWhere: any = { isActive: true, ...(city ? { address: { city: { equals: city, mode: "insensitive" } } } : {}), ...(category ? { services: { some: { isActive: true, OR: [{ categoryId: category }, { category: { name: { equals: category, mode: "insensitive" } } }] } } } : {}) };
    if (search) salonWhere.OR = [{ name: { contains: search, mode: "insensitive" } }, { address: { city: { contains: search, mode: "insensitive" } } }];
    const latitude = req.query.lat === undefined ? undefined : Number(req.query.lat);
    const longitude = req.query.lng === undefined ? undefined : Number(req.query.lng);
    const validLocation = latitude !== undefined && longitude !== undefined
      && Number.isFinite(latitude) && Number.isFinite(longitude)
      && latitude >= -90 && latitude <= 90 && longitude >= -180 && longitude <= 180;
    const homeCategorySettings = await (prisma as any).customerHomeCategorySettings.findUnique({ where: { id: 1 } });
    const [customer, nextBooking, categories, salons, topRated, posts, stories, favorites, upcomingBookings, pastBookings, cancelledBookings, advertisements, offers] = await Promise.all([
      prisma.user.findUnique({ where: { id: customerId }, select: { id: true, firstName: true, lastName: true, email: true, phone: true, countryCode: true } }),
      prisma.booking.findFirst({ where: { customerId, bookingDate: { gte: new Date() }, status: { notIn: ["CANCELLED", "NO_SHOW"] } }, orderBy: { bookingDate: "asc" }, include: { customer: { select: { id: true, firstName: true, lastName: true, email: true, phone: true, countryCode: true } }, salon: { include: { images: true } }, branch: true, staff: { include: { user: true } }, services: { include: { service: true, combo: true } }, payments: true, reviews: { where: { customerId, reviewType: "SALON", status: { not: "DELETED" } }, select: { id: true, rating: true, comment: true, createdAt: true }, take: 1 } } }),
      (prisma.serviceCategory as any).findMany({
        where: {
          isActive: true,
          deletedAt: null,
          vendorId: null,
          showOnCustomerHome: true,
          ...(homeCategorySettings?.enabled === false ? { id: "__disabled__" } : {}),
        },
        orderBy: [{ displayOrder: "asc" }, { name: "asc" }, { id: "asc" }],
        take: homeCategorySettings?.enabled === false ? 0 : (homeCategorySettings?.maxCategories ?? 8),
        select: { id: true, name: true, slug: true, description: true, imageUrl: true, isActive: true, isFeatured: true, showOnCustomerHome: true, displayOrder: true, createdAt: true, updatedAt: true },
      }),
      prisma.salon.findMany({ where: salonWhere, orderBy: { createdAt: "desc" }, skip: (page - 1) * limit, take: limit, select: publicSalonSelect }),
      listTopRatedSalons({ page: 1, limit: 3, includePagination: false, ...(validLocation ? { latitude, longitude } : {}) }),
      prisma.feedPost.findMany({ where: { status: "PUBLISHED", ...(search ? { caption: { contains: search, mode: "insensitive" } } : {}) }, orderBy: { createdAt: "desc" }, take: limit, include: { media: true, vendor: { select: { id: true, firstName: true, lastName: true } }, staff: { include: { user: { select: { id: true, firstName: true, lastName: true } } } }, salon: { select: { id: true, name: true } }, branch: { select: { id: true, name: true } }, likes: { where: { userId: customerId }, select: { id: true } }, _count: { select: { likes: true, comments: true, shares: true } } } }),
      prisma.feedStory.findMany({ where: { status: "PUBLISHED", expiresAt: { gt: new Date() } }, orderBy: { createdAt: "desc" }, take: limit, include: { media: true, vendor: { select: { id: true, firstName: true, lastName: true } }, staff: { include: { user: { select: { id: true, firstName: true, lastName: true } } } }, salon: { select: { id: true, name: true } }, branch: { select: { id: true, name: true } }, views: { where: { userId: customerId }, select: { id: true } } } }),
      prisma.customerFavoriteSalon.count({ where: { customerId } }),
      prisma.booking.count({ where: { customerId, bookingDate: { gte: new Date() }, status: { notIn: ["CANCELLED", "NO_SHOW"] } } }),
      prisma.booking.count({ where: { customerId, bookingDate: { lt: new Date() }, status: { notIn: ["CANCELLED", "NO_SHOW"] } } }),
      prisma.booking.count({ where: { customerId, status: { in: ["CANCELLED", "NO_SHOW"] } } }),
      commerce.advertisements("CUSTOMER", customerId),
      commerce.listCoupons(customerId),
    ]);
    const homeSalonReviews = await publishedReviewSummaries(salons.map(({ id }) => id));
    const customerWallet = await commerce.wallet(customerId); const referrals = await commerce.referral(customerId);
    const topRatedSalons = topRated.salons.map((salon) => salonView(salon, { rating: salon.rating, reviewCount: salon.reviewCount }));
    const categoryViews = (categories as any[]).map((category: any) => {
      const imageUrl = resolvePublicAssetUrl(category.imageUrl);
      return {
        ...category,
        slug: slugify(category.name) || `category-${category.id}`,
        imageUrl,
        image: imageUrl,
        status: "ACTIVE",
      };
    });
    return res.json({ success: true, data: { customer, location: { city: city ?? null, latitude: req.query.lat ? Number(req.query.lat) : null, longitude: req.query.lng ? Number(req.query.lng) : null, radius: req.query.radius ? Number(req.query.radius) : null }, nextBooking: nextBooking ? bookingView(nextBooking) : null, categories: categoryViews, advertisements, offers: offers.items, vendorStories: stories.filter((story: any) => !story.staffId), staffStories: stories.filter((story: any) => Boolean(story.staffId)), nearbySalons: salons.map((salon) => salonView(salon, homeSalonReviews.get(salon.id))), topRatedSalons, vendorPosts: posts.filter((post: any) => !post.staffId), staffPosts: posts.filter((post: any) => Boolean(post.staffId)), trendingStyles: [], counts: { upcomingBookings, pastBookings, cancelledBookings, favorites, walletBalance: Number(customerWallet?.balance ?? 0), referrals: referrals.length } } });
  } catch (error) { next(error); }
}

export async function salonDetails(req: Request, res: Response, next: NextFunction) {
  try {
    const customerId = userId(req); const salonId = String(req.params.salonId);
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    const sort = String(req.query.sort || "newest").toLowerCase() === "oldest" ? "oldest" : "newest";
    const reviewOrder = sort === "oldest" ? "asc" : "desc";
    const salon = await prisma.salon.findFirst({ where: { id: salonId, isActive: true }, select: { ...publicSalonSelect, branches: { where: { isActive: true }, select: publicSalonSelect }, services: { where: { isActive: true }, select: serviceSelect }, combos: { where: { isActive: true }, include: { items: { include: { service: true } } } }, staff: { where: { isActive: true }, select: publicStaffSelect }, feedPosts: { where: { status: "PUBLISHED" }, orderBy: { createdAt: "desc" }, take: 20, include: { media: true } }, feedStories: { where: { status: "PUBLISHED", expiresAt: { gt: new Date() } }, orderBy: { createdAt: "desc" }, include: { media: true } }, favoriteCustomers: { where: { customerId }, select: { id: true } }, bookings: { where: { customerId }, select: { id: true, status: true } }, reviews: { where: { reviewType: "SALON", status: { in: ["APPROVED", "PUBLISHED"] }, visibility: "PUBLIC" }, include: { staff: { include: { user: { select: { firstName: true, lastName: true } } } } }, orderBy: { createdAt: "desc" } } } });
    if (!salon) return res.status(404).json({ success: false, message: "Salon not found" });
    const reviewSummaries = await publishedReviewSummaries([salon.id, ...salon.branches.map(({ id }) => id)]);
    const salonReviewSummary = reviewSummaries.get(salon.id) ?? { rating: null, reviewCount: 0 };
    const reviewCount = salonReviewSummary.reviewCount;
    const rating = salonReviewSummary.rating;
    const branchModuleEnabled = await isBranchModuleEnabledForSalon(salon.id);
    const branchCatalog = branchModuleEnabled || !salon.branches.length
      ? { services: [], combos: [] }
      : await Promise.all([
        prisma.service.findMany({ where: { salonId: { in: salon.branches.map(({ id }) => id) }, isActive: true }, select: serviceSelect, orderBy: { name: "asc" } }),
        prisma.combo.findMany({ where: { salonId: { in: salon.branches.map(({ id }) => id) }, isActive: true }, include: { items: { include: { service: true } } } }),
      ]).then(([services, combos]) => ({ services, combos }));
    const publicReviews = salon.reviews.map((review: any) => ({
      id: review.id,
      rating: review.rating,
      comment: review.comment,
      reviewText: review.comment,
      createdAt: review.createdAt,
      staff: review.staff ? { name: fullName(review.staff.user) } : null,
    }));
    const scopedSalonIds = [salon.id, ...salon.branches.map(({ id }: any) => id)];
    const services = [...salon.services, ...branchCatalog.services];
    const uniqueServices = Array.from(new Map(services.map((service: any) => [service.id, service])).values());
    const serviceIds = uniqueServices.map((service: any) => service.id);
    const publicReviewWhere = {
      status: { in: ["APPROVED", "PUBLISHED"] as any },
      visibility: "PUBLIC" as const,
    } as any;
    const [salonReviewRows, salonReviewCount, serviceReviewRows, serviceReviewCount] = await Promise.all([
      prisma.review.findMany({
        where: { salonId: { in: scopedSalonIds }, reviewType: "SALON", ...publicReviewWhere },
        orderBy: { createdAt: reviewOrder as "asc" | "desc" },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true, customerId: true, salonId: true, rating: true, comment: true, status: true, visibility: true, createdAt: true, updatedAt: true,
          customer: { select: { firstName: true, lastName: true } },
          salon: { select: { id: true, name: true } },
        },
      }),
      prisma.review.count({ where: { salonId: { in: scopedSalonIds }, reviewType: "SALON", ...publicReviewWhere } }),
      prisma.review.findMany({
        where: { salonId: { in: scopedSalonIds }, reviewType: "SERVICE", serviceId: { in: serviceIds }, ...publicReviewWhere },
        orderBy: [{ createdAt: reviewOrder as "asc" | "desc" }, { id: "asc" }],
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true, customerId: true, salonId: true, serviceId: true, rating: true, comment: true, status: true, visibility: true, createdAt: true, updatedAt: true,
          customer: { select: { firstName: true, lastName: true } },
          salon: { select: { id: true, name: true } },
          service: { select: { id: true, name: true, images: { select: { url: true }, take: 1 } } },
        },
      }),
      prisma.review.count({ where: { salonId: { in: scopedSalonIds }, reviewType: "SERVICE", serviceId: { in: serviceIds }, ...publicReviewWhere } }),
    ]);
    const ratingDistribution = (reviews: Array<{ rating: number }>) => {
      const distribution = { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 };
      reviews.forEach((review) => {
        if (review.rating >= 1 && review.rating <= 5) distribution[String(review.rating) as keyof typeof distribution] += 1;
      });
      return distribution;
    };
    const averageRating = (reviews: Array<{ rating: number }>) => reviews.length
      ? Number((reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length).toFixed(2))
      : null;
    const fullCustomerName = (customer: { firstName: string; lastName: string | null }) => `${customer.firstName} ${customer.lastName ?? ""}`.trim();
    const publicReviewView = (review: any) => ({
      id: review.id,
      customerId: review.customerId,
      customerName: fullCustomerName(review.customer),
      customerProfileImage: null,
      salonId: review.salonId,
      salonName: review.salon?.name ?? null,
      serviceId: review.serviceId ?? null,
      serviceName: review.service?.name ?? null,
      serviceImage: review.service?.images?.[0]?.url ?? null,
      rating: review.rating,
      comment: review.comment,
      reviewText: review.comment,
      images: [],
      status: review.status,
      visibility: review.visibility,
      createdAt: review.createdAt,
      updatedAt: review.updatedAt,
    });
    const [allSalonRatings, allServiceRatings] = await Promise.all([
      prisma.review.findMany({ where: { salonId: { in: scopedSalonIds }, reviewType: "SALON", ...publicReviewWhere }, select: { rating: true } }),
      prisma.review.findMany({ where: { salonId: { in: scopedSalonIds }, reviewType: "SERVICE", serviceId: { in: serviceIds }, ...publicReviewWhere }, select: { rating: true, serviceId: true } }),
    ]);
    const salonReviews = salonReviewRows.map(publicReviewView);
    const serviceReviews = serviceReviewRows.map(publicReviewView);
    const servicesWithReviews = uniqueServices.map((service: any) => {
      const ratings = allServiceRatings.filter((review: any) => review.serviceId === service.id);
      const reviews = serviceReviews.filter((review: any) => review.serviceId === service.id);
      return {
        ...service,
        image: service.images?.[0]?.url ?? null,
        averageRating: averageRating(ratings),
        totalReviews: ratings.length,
        ratingDistribution: ratingDistribution(ratings),
        reviews,
      };
    });
    const reviewPagination = {
      page,
      limit,
      total: salonReviewCount,
      totalPages: Math.ceil(salonReviewCount / limit),
      hasNextPage: page * limit < salonReviewCount,
      hasPreviousPage: page > 1,
    };
    return res.json({ success: true, data: { salon: { ...salonView(salon, salonReviewSummary), rating, reviewCount }, branches: branchModuleEnabled ? salon.branches.map((branch) => salonView(branch, reviewSummaries.get(branch.id) ?? { rating: null, reviewCount: 0 })) : [], services: servicesWithReviews, packages: [...salon.combos, ...branchCatalog.combos], staff: salon.staff.map((staff: any) => ({ ...staff, name: fullName(staff.user), avatar: null, designation: staff.role, specialization: null, rating: null, reviewCount: 0, services: [] })), gallery: salon.images, offers: (await commerce.listCoupons(customerId, { salonId })).items, posts: salon.feedPosts, stories: salon.feedStories, reviews: publicReviews, salonReviews: { averageRating: averageRating(allSalonRatings), totalReviews: allSalonRatings.length, ratingDistribution: ratingDistribution(allSalonRatings), reviews: salonReviews, pagination: reviewPagination }, serviceReviews: { totalReviews: serviceReviewCount, reviews: serviceReviews, pagination: { ...reviewPagination, total: serviceReviewCount, totalPages: Math.ceil(serviceReviewCount / limit), hasNextPage: page * limit < serviceReviewCount } }, customerState: { isFavorite: salon.favoriteCustomers.length > 0, hasVisited: salon.bookings.some((booking: any) => booking.status === "DONE"), canReview: salon.bookings.some((booking: any) => booking.status === "DONE") } } });
  } catch (error) { next(error); }
}

export async function topRatedSalons(req: Request, res: Response, next: NextFunction) {
  try {
    const query = topRatedSalonQuerySchema.parse(req.query);
    const result = await listTopRatedSalons(query);
    return res.json({
      success: true,
      data: {
        salons: result.salons.map((salon) => salonView(salon, { rating: salon.rating, reviewCount: salon.reviewCount })),
        pagination: result.pagination,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function favorites(req: Request, res: Response, next: NextFunction) { try { const rows = await prisma.customerFavoriteSalon.findMany({ where: { customerId: userId(req) }, orderBy: { createdAt: "desc" }, include: { salon: { select: publicSalonSelect } } }); const summaries = await publishedReviewSummaries(rows.map((row) => row.salon.id)); return res.json({ success: true, data: rows.map((row: any) => ({ ...salonView(row.salon, summaries.get(row.salon.id) ?? { rating: null, reviewCount: 0 }), favoritedAt: row.createdAt })) }); } catch (error) { next(error); } }
export async function addFavorite(req: Request, res: Response, next: NextFunction) { try { const salonId = String(req.params.salonId); const salon = await prisma.salon.findFirst({ where: { id: salonId, isActive: true }, select: { id: true } }); if (!salon) return res.status(404).json({ success: false, message: "Salon not found" }); const favorite = await prisma.customerFavoriteSalon.upsert({ where: { customerId_salonId: { customerId: userId(req), salonId } }, update: {}, create: { customerId: userId(req), salonId } }); return res.status(201).json({ success: true, data: favorite }); } catch (error) { next(error); } }
export async function removeFavorite(req: Request, res: Response, next: NextFunction) { try { await prisma.customerFavoriteSalon.deleteMany({ where: { customerId: userId(req), salonId: String(req.params.salonId) } }); return res.json({ success: true, data: { removed: true } }); } catch (error) { next(error); } }

export async function profileDashboard(req: Request, res: Response, next: NextFunction) { try { const customerId = userId(req); const [customer, bookings, favoritesCount, walletData, referralData, addressData, couponCount] = await Promise.all([prisma.user.findUnique({ where: { id: customerId }, select: { id: true, firstName: true, lastName: true, email: true, phone: true, countryCode: true, gender: true, dob: true } }), prisma.booking.findMany({ where: { customerId }, orderBy: { bookingDate: "desc" }, include: { customer: { select: { id: true, firstName: true, lastName: true, email: true, phone: true, countryCode: true } }, salon: { include: { images: true } }, branch: true, staff: { include: { user: true } }, services: { include: { service: true, combo: true } }, payments: true } }), prisma.customerFavoriteSalon.count({ where: { customerId } }), commerce.wallet(customerId), commerce.referral(customerId), commerce.listAddresses(customerId), prisma.couponRedemption.count({ where: { customerId } })]); const upcoming = bookings.filter((booking) => booking.bookingDate >= new Date() && !["CANCELLED", "NO_SHOW"].includes(booking.status)); return res.json({ success: true, data: { customer, upcomingBookings: upcoming.map(bookingView), pastBookings: bookings.filter((booking) => !upcoming.includes(booking)).map(bookingView), cancelledBookings: bookings.filter((booking) => ["CANCELLED", "NO_SHOW"].includes(booking.status)).map(bookingView), visitsCount: bookings.filter((booking) => booking.status === "DONE").length, favoriteSalonsCount: favoritesCount, walletBalance: Number(walletData?.balance ?? 0), referralCount: referralData.length, couponCount, savedAddresses: addressData, preferences: {} } }); } catch (error) { next(error); } }

export async function availability(req: Request, res: Response, next: NextFunction) {
  try {
    const requestedSalonId = String(req.params.salonId ?? req.query.salonId ?? "");
    if (!requestedSalonId) {
      return res.status(400).json({ success: false, code: "SALON_REQUIRED", message: "A salon ID is required" });
    }
    const date = String(req.query.appointmentDate ?? req.query.date ?? "");
    const parsedDate = new Date(`${date}T00:00:00.000Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date) {
      return res.status(400).json({ success: false, message: "date must use a valid YYYY-MM-DD date" });
    }
    const context = await branchContextForSalon(requestedSalonId, req.query.branchId ? String(req.query.branchId) : undefined);
    const salonId = context.rootSalon.id;
    const serviceIds = String(req.query.serviceIds ?? "").split(",").filter(Boolean);
    if (!serviceIds.length) {
      return res.status(400).json({ success: false, message: "At least one service is required" });
    }
    const uniqueServiceIds = [...new Set(serviceIds)];
    const services = uniqueServiceIds.length
      ? await prisma.service.findMany({
        where: { id: { in: uniqueServiceIds }, salonId: { in: context.salonIds }, isActive: true },
        select: { id: true, baseDuration: true },
      })
      : [];
    if (services.length !== uniqueServiceIds.length) {
      return res.status(400).json({ success: false, message: "One or more selected services are unavailable" });
    }
    const durations = new Map(services.map((service) => [service.id, service.baseDuration]));
    const duration = serviceIds.length
      ? serviceIds.reduce((sum, id) => sum + (durations.get(id) ?? 0), 0)
      : 30;
    const requestedStaffId = req.query.staffId ? String(req.query.staffId) : "ANY_AVAILABLE";
    const staffId = ["ANY_AVAILABLE", "ANY"].includes(requestedStaffId.toUpperCase()) ? undefined : requestedStaffId;
    const staffRows = await prisma.salonStaff.findMany({
      where: {
        salonId: { in: context.salonIds },
        isActive: true,
        ...(staffId ? { id: staffId } : {}),
      },
      select: {
        id: true,
        availabilityStatus: true,
        availabilityStatusBeforeBusy: true,
        user: { select: { firstName: true, lastName: true } },
        slotBlocks: {
          where: { date: new Date(`${date}T00:00:00.000Z`) },
          select: { startTime: true, endTime: true },
        },
        attendances: {
          where: { date: new Date(`${date}T00:00:00.000Z`) },
          select: { status: true, checkOutTime: true },
        },
        staffProfile: {
          select: {
            employmentStatus: true,
            serviceAssignments: { select: { serviceId: true } },
            workingSchedule: {
              select: {
                workingDays: true,
                weeklyOffDays: true,
                shiftStartTime: true,
                shiftEndTime: true,
                breakStartTime: true,
                breakEndTime: true,
                appointmentAvailability: true,
                isActive: true,
                maximumDailyBookings: true,
              },
            },
          },
        },
      },
      orderBy: { createdAt: "asc" },
    });
    if (staffId && (!staffRows.length || (staffRows[0].staffProfile && staffRows[0].staffProfile.employmentStatus !== "ACTIVE"))) {
      return res.status(400).json({ success: false, code: "INVALID_BOOKING_STAFF", message: "Selected staff member is inactive or does not belong to this salon" });
    }
    const staffCandidates = staffRows.filter((staff) => !staff.staffProfile || staff.staffProfile.employmentStatus === "ACTIVE");

    const timeZone = customerDiscoveryConfig.timeZone;
    const { start: dayStart, end: dayEnd } = getLocalDateBounds(date, timeZone);
    const dayName = getLocalWeekday(date, timeZone);
    const [salonVenue, branchVenue] = await Promise.all([
      prisma.salon.findUnique({ where: { id: context.rootSalon.id }, select: { id: true, timings: true } }),
      context.branchId
        ? prisma.salon.findUnique({ where: { id: context.branchId }, select: { id: true, name: true, timings: true } })
        : Promise.resolve(null),
    ]);
    const venue = branchVenue ?? salonVenue;
    const dayTiming = getApplicableWorkingHoursForDay(salonVenue?.timings, branchVenue?.timings, dayName);
    if (!dayTiming) {
      return res.status(409).json({
        success: false,
        code: "WORKING_HOURS_NOT_CONFIGURED",
        message: "Working hours are not configured for this salon or branch.",
      });
    }
    if (!dayTiming.isOpen) {
      return res.json({ success: true, data: {
        salonId,
        branchId: context.branchId ?? null,
        branch: context.branchId && branchVenue ? { id: branchVenue.id, name: branchVenue.name } : null,
        serviceIds,
        staffId: staffId ?? "ANY_AVAILABLE",
        date,
        appointmentDate: date,
        timezone: timeZone,
        openingTime: dayTiming.openTime,
        closingTime: dayTiming.closeTime,
        totalDuration: duration,
        durationMinutes: duration,
        slotInterval: customerDiscoveryConfig.bookingSlotIntervalMinutes,
        slotIntervalMinutes: customerDiscoveryConfig.bookingSlotIntervalMinutes,
        availableSlots: [],
        slots: [],
        message: "The salon is closed on the selected date.",
      } });
    }
    const workOpen = dayTiming.openTime;
    const workClose = dayTiming.closeTime;
    if (!workOpen || !workClose) {
      return res.status(409).json({
        success: false,
        code: "WORKING_HOURS_NOT_CONFIGURED",
        message: "Working hours are not configured correctly for this salon or branch.",
      });
    }

    const bookings = staffCandidates.length
      ? await prisma.booking.findMany({
        where: {
          staffId: { in: staffCandidates.map((staff) => staff.id) },
          bookingDate: { gte: new Date(dayStart.getTime() - 24 * 60 * 60_000), lt: dayEnd },
          status: { notIn: ["CANCELLED", "NO_SHOW"] },
        },
        select: {
          staffId: true,
          status: true,
          bookingDate: true,
          createdAt: true,
          totalPaid: true,
          services: { select: { quantity: true, service: { select: { baseDuration: true } }, combo: { select: { duration: true } } } },
        },
      })
      : [];
    const includeStaffAvailability = req.query.includeStaffAvailability === "true";
    const slots: Array<{
      start: string;
      end: string;
      available: boolean;
      staffAvailability?: Array<{ staffId: string; status: "AVAILABLE" | "BUSY" | "UNAVAILABLE" }>;
    }> = [];
    const now = Date.now();
    for (const { start, end } of generateWorkingTimeSlots(
      workOpen,
      workClose,
      duration,
      customerDiscoveryConfig.bookingSlotIntervalMinutes,
    )) {
      const startDateTime = localDateTimeToUtc(date, start, timeZone);
      const endDateTime = localDateTimeToUtc(date, end, timeZone);
      const hoursViolation = getWorkingHoursViolation(
        dayTiming,
        startDateTime,
        duration + customerDiscoveryConfig.bookingBufferMinutes,
        timeZone,
      );
      if (hoursViolation) {
        slots.push({
          start,
          end,
          available: false,
          ...(includeStaffAvailability
            ? { staffAvailability: staffCandidates.map((staff) => ({ staffId: staff.id, status: "UNAVAILABLE" as const })) }
            : {}),
        });
        continue;
      }
      const isFuture = startDateTime.getTime() >= now
        && isWithinMaximumAdvanceBookingWindow(startDateTime, now);
      if (includeStaffAvailability) {
        const staffAvailability = staffCandidates.map((staff) => ({
          staffId: staff.id,
          status: getPublicStaffSlotStatus(
            staff,
            uniqueServiceIds,
            dayName,
            startDateTime,
            endDateTime,
            bookings,
            start,
            end,
            dayStart,
            dayEnd,
            isFuture,
          ),
        }));
        slots.push({ start, end, available: staffAvailability.some((item) => item.status === "AVAILABLE"), staffAvailability });
      } else {
        const available = isFuture && Boolean(findAvailablePublicStaff(
          staffCandidates,
          uniqueServiceIds,
          dayName,
          startDateTime,
          endDateTime,
          bookings,
          start,
          end,
          dayStart,
          dayEnd,
        ));
        slots.push({ start, end, available });
      }
    }
    const staffAvailability = includeStaffAvailability
      ? staffCandidates.map((staff) => ({
        staffId: staff.id,
        staffName: fullName(staff.user),
        slots: slots.map((slot) => ({
          startTime: slot.start,
          endTime: slot.end,
          status: slot.staffAvailability?.find((item) => item.staffId === staff.id)?.status ?? "UNAVAILABLE",
        })),
      }))
      : undefined;
    return res.json({ success: true, data: {
      salonId,
      branchId: context.branchId ?? null,
      branch: context.branchId && branchVenue ? { id: branchVenue.id, name: branchVenue.name } : null,
      serviceIds,
      staffId: staffId ?? "ANY_AVAILABLE",
      date,
      appointmentDate: date,
      timezone: timeZone,
      openingTime: workOpen,
      closingTime: workClose,
      totalDuration: duration,
      durationMinutes: duration,
      slotInterval: customerDiscoveryConfig.bookingSlotIntervalMinutes,
      slotIntervalMinutes: customerDiscoveryConfig.bookingSlotIntervalMinutes,
      availableSlots: slots.filter((slot) => slot.available).map(({ start, end }) => ({ startTime: start, endTime: end, available: true })),
      slots,
      ...(staffAvailability ? { staffAvailability } : {}),
      message: "Available appointment times retrieved successfully.",
    } });
  } catch (error) { next(error); }
}

export async function me(req: Request, res: Response, next: NextFunction) {
  try {
    const [user, profileStatus] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId(req) },
        select: {
          id: true, firstName: true, lastName: true, email: true, phone: true, countryCode: true,
          gender: true, dob: true, passwordConfigured: true,
          customerAddresses: {
            where: { isDefault: true },
            orderBy: { updatedAt: "desc" },
            take: 1,
          },
        },
      }),
      getCustomerProfileStatus(userId(req)),
    ]);
    if (!user) return res.status(404).json({ success: false, message: "Customer not found" });
    const { customerAddresses, ...profile } = user;
    return send(res, { ...profile, primaryAddress: customerAddresses[0] ?? null, ...profileStatus, accountType: "CUSTOMER" });
  } catch (e) { next(e); }
}
export async function updateMe(req: Request, res: Response, next: NextFunction) {
  try {
    const input = profileUpdateSchema.parse(req.body);
    const user = await prisma.user.update({
      where: { id: userId(req) },
      data: {
        ...input,
        dob: input.dob === undefined ? undefined : input.dob === null ? null : new Date(`${input.dob.slice(0, 10)}T00:00:00.000Z`),
      },
      select: { id: true, firstName: true, lastName: true, email: true, phone: true, countryCode: true, gender: true, dob: true },
    });
    const profileStatus = await getCustomerProfileStatus(userId(req));
    return send(res, { ...user, ...profileStatus, accountType: "CUSTOMER" });
  } catch (e) { next(e); }
}
export async function permissions(req: Request, res: Response, next: NextFunction) { try { return send(res, await getUserPermissions(userId(req))); } catch (e) { next(e); } }
export async function menu(req: Request, res: Response, next: NextFunction) { try { const p = await getUserPermissions(userId(req)); return send(res, await getMenus(["CUSTOMER"], p, false, true)); } catch (e) { next(e); } }
export async function salons(_req: Request, res: Response, next: NextFunction) { try { return send(res, await prisma.salon.findMany({ where: { isActive: true, parentId: null }, orderBy: { name: "asc" }, select: publicSalonSelect })); } catch (e) { next(e); } }
export async function branches(req: Request, res: Response, next: NextFunction) {
  try {
    const salons = (await allowedSalons(userId(req))).map((item) => item.salon).filter((salon) => salon.parentId);
    const enabled = await Promise.all(salons.map((salon) => isBranchModuleEnabledForSalon(salon.id)));
    return send(res, salons.filter((_, index) => enabled[index]));
  } catch (e) { next(e); }
}
export async function services(req: Request, res: Response, next: NextFunction) {
  try {
    const salon = await requestedSalon(userId(req), req.query.salonId as string | undefined);
    const context = await branchContextForSalon(salon.id);
    const items = await prisma.service.findMany({
      where: { salonId: { in: context.enabled ? [salon.id] : context.salonIds }, isActive: true },
      select: { id: true, salonId: true, name: true, description: true, basePrice: true, baseDuration: true, category: { select: { id: true, name: true } }, images: { select: { url: true } } },
      orderBy: { name: "asc" },
    });
    return send(res, items);
  } catch (e) { next(e); }
}
export async function products(req: Request, res: Response, next: NextFunction) {
  try {
    const salon = await requestedSalon(userId(req), req.query.salonId as string | undefined);
    const context = await branchContextForSalon(salon.id, req.query.branchId ? String(req.query.branchId) : undefined);
    const items = await prisma.product.findMany({
      where: {
        status: "ACTIVE",
        listings: {
          some: {
            salonId: context.rootSalon.id,
            ...(context.branchId ? { branchId: context.branchId } : {}),
            isListed: true,
            listingStatus: "ACTIVE",
          },
        },
      },
      select: { id: true, name: true, description: true, shortDescription: true, productType: true, images: { select: { url: true, altText: true, isPrimary: true } }, category: { select: { id: true, name: true } }, brand: { select: { id: true, name: true } }, variants: { select: { id: true, name: true, sellingPrice: true, sku: true } } },
      orderBy: { name: "asc" },
    });
    return send(res, items);
  } catch (e) { next(e); }
}
export async function bookings(req: Request, res: Response, next: NextFunction) { try { const customerId = userId(req); const rows = await prisma.booking.findMany({ where: { customerId, ...(req.query.salonId ? { salonId: String(req.query.salonId) } : {}) }, include: { customer: { select: { id: true, firstName: true, lastName: true, email: true, phone: true, countryCode: true } }, salon: { include: { images: true } }, branch: true, staff: { include: { user: true } }, services: { include: { service: true, combo: true } }, payments: true, reviews: { where: { customerId, reviewType: "SALON", status: { not: "DELETED" } }, select: { id: true, rating: true, comment: true, createdAt: true }, take: 1 } }, orderBy: { bookingDate: "desc" } }); return send(res, rows.map(bookingView)); } catch (e) { next(e); } }
export async function bookingDetails(req: Request, res: Response, next: NextFunction) {
  try {
    const user = (req as any).user as { userId: string; roles: string[] };
    const customerId = isPureCustomerUser(user.roles) ? user.userId : undefined;
    const booking = await bookingService.getBookingDetailById(String(req.params.id), user, customerId);
    if (!booking) return res.status(404).json({ success: false, message: "Booking not found" });
    const totalPaid = Math.max(0, Number(booking.totalPaid));
    const paymentStatus = totalPaid >= booking.finalAmount
      ? "COMPLETED"
      : totalPaid > 0 ? "PARTIALLY_PAID" : "PENDING";
    const completedPayments = booking.payments.filter((payment) => payment.status === "COMPLETED");
    const walletPayments = completedPayments.filter((payment) => payment.method === "WALLET");
    const walletRefunds = walletPayments.length
      ? await prisma.walletTransaction.findMany({
        where: {
          referenceType: "BOOKING_REFUND",
          referenceId: { in: walletPayments.map((payment) => payment.id) },
          type: "REFUND",
          status: "COMPLETED",
        },
        select: { referenceId: true, amount: true },
      })
      : [];
    const walletRefundByPayment = new Map<string, number>();
    for (const refund of walletRefunds) {
      if (!refund.referenceId) continue;
      walletRefundByPayment.set(refund.referenceId, (walletRefundByPayment.get(refund.referenceId) ?? 0) + refund.amount);
    }
    const walletPaid = completedPayments
      .filter((payment) => payment.method === "WALLET")
      .reduce((sum, payment) => sum + Math.max(0, payment.amount - (walletRefundByPayment.get(payment.id) ?? 0)), 0);
    const razorpayPaid = completedPayments
      .filter((payment) => payment.method === "RAZORPAY")
      .reduce((sum, payment) => sum + Math.max(0, payment.amount - payment.refunds.reduce((refunded, refund) => refunded + Number(refund.amount), 0)), 0);
    const appointmentTimes = getBookingAppointmentTimeFields(booking);
    const assignedStaff = (staff: typeof booking.staff) => staff ? {
      id: staff.id,
      name: fullName(staff.user),
      profileImage: staff.staffProfile?.profilePhotoUrl ?? null,
    } : null;
    return res.json({
      success: true,
      message: "Booking details retrieved successfully",
      data: {
        id: booking.id,
        bookingId: booking.id,
        bookingNumber: booking.bookingNumber,
        bookingDate: booking.bookingDate,
        bookingTime: booking.bookingDate,
        ...appointmentTimes,
        status: booking.status,
        source: booking.bookingSource ?? booking.medium,
        paymentStatus,
        totalAmount: booking.totalAmount,
        subtotal: booking.totalAmount,
        discount: booking.discountAmount,
        tax: booking.totalTaxAmount,
        gstAmount: booking.totalTaxAmount,
        finalAmount: booking.finalAmount,
        totalPaid,
        walletPaid,
        razorpayPaid,
        remainingAmount: Math.max(0, booking.finalAmount - totalPaid),
        salon: {
          id: booking.salon.id,
          name: booking.salon.name,
          logo: booking.salon.images[0]?.url ?? null,
          address: booking.salon.address,
          phone: booking.salon.contacts[0]?.phone ?? null,
          countryCode: booking.salon.contacts[0]?.countryCode ?? null,
          location: booking.salon.address ? {
            latitude: booking.salon.address.latitude,
            longitude: booking.salon.address.longitude,
          } : null,
        },
        branch: booking.branch,
        customer: booking.customer,
        services: booking.services.map((item) => ({
          id: item.serviceId ?? item.comboId,
          name: item.name,
          duration: item.service?.baseDuration ?? item.combo?.duration ?? null,
          price: item.price,
          quantity: item.quantity,
          staff: assignedStaff(item.staff),
        })),
        staff: assignedStaff(booking.staff),
        payments: booking.payments.map((payment) => ({
          id: payment.id,
          method: payment.method,
          transactionId: payment.transactionId,
          amount: payment.amount,
          status: payment.status,
          refundedAmount: payment.refunds.reduce((sum, refund) => sum + Number(refund.amount), 0),
          completedAt: payment.completedAt,
        })),
        coupon: booking.coupon,
        notes: booking.notes,
        cancellationReason: cancellationReasonFromNotes(booking.notes),
        review: booking.reviews?.[0] ?? null,
        createdAt: booking.createdAt,
        updatedAt: booking.updatedAt,
      },
    });
  } catch (error) { next(error); }
}
export async function createBooking(req: Request, res: Response, next: NextFunction) {
  try {
    const customerId = userId(req);
    const requestedSalonId = String(req.body.salonId);
    const selectedSalon = await requestedSalon(customerId, requestedSalonId);
    const context = await branchContextForSalon(
      selectedSalon.id,
      req.body.branchId ? String(req.body.branchId) : undefined,
    );
    const salon = context.rootSalon;
    const salonId = salon.id;
    const branchId = context.branchId;
    const requestedItems = Array.isArray(req.body.items) ? req.body.items : [];
    const serviceIds = requestedItems.map((item: any) => item.serviceId).filter(Boolean);
    const comboIds = requestedItems.map((item: any) => item.comboId).filter(Boolean);
    const [services, combos] = await Promise.all([
      prisma.service.findMany({ where: { id: { in: serviceIds }, salonId: { in: context.salonIds }, isActive: true }, select: { id: true, name: true, basePrice: true } }),
      prisma.combo.findMany({ where: { id: { in: comboIds }, salonId: { in: context.salonIds }, isActive: true }, select: { id: true, name: true, price: true } }),
    ]);
    const serviceById = new Map(services.map((service) => [service.id, service])); const comboById = new Map(combos.map((combo) => [combo.id, combo]));
    if (!requestedItems.length || requestedItems.some((item: any) => (item.serviceId && !serviceById.has(item.serviceId)) || (item.comboId && !comboById.has(item.comboId)) || (!item.serviceId && !item.comboId))) return res.status(400).json({ success: false, message: "Select active services or packages from this salon" });
    const items = requestedItems.map((item: any) => { const catalogItem: any = item.serviceId ? serviceById.get(item.serviceId) : comboById.get(item.comboId); return { serviceId: item.serviceId, comboId: item.comboId, name: catalogItem.name, price: item.serviceId ? catalogItem.basePrice : catalogItem.price, quantity: item.quantity ?? 1 }; });
    const bookingAmount = items.reduce((sum: number, item: any) => sum + Number(item.price) * item.quantity, 0);
    const coupon = req.body.couponCode ? await commerce.validateCoupon(customerId, { code: String(req.body.couponCode), vendorId: salon.ownerId, salonId: salon.id, branchId, serviceIds, amount: bookingAmount, bookingType: BookingMedium.APP }) : undefined;
    const requestId = req.header("X-Request-ID") ?? String(res.getHeader("X-Request-ID") ?? "");
    const bookingPayload = { ...req.body };
    delete bookingPayload.payment;
    const result = await bookingService.createBooking(
      salon.id,
      { ...bookingPayload, discount: 0, branchId, items, customerId, coupon, staffId: req.body.staffId === "ANY_AVAILABLE" ? undefined : req.body.staffId },
      undefined,
      BookingMedium.APP,
      requestId || undefined,
    );
    return res.status(201).json({ success: true, data: result });
  } catch (e) { next(e); }
}
export async function bookingBillingPreview(req: Request, res: Response, next: NextFunction) {
  try {
    const customerId = userId(req);
    const salonId = String(req.body.salonId ?? "");
    const branchId = req.body.branchId ? String(req.body.branchId) : undefined;
    if (!salonId) return res.status(400).json({ success: false, message: "Salon is required" });
    const itemsInput = Array.isArray(req.body.items) ? req.body.items : [];
    if (!itemsInput.length) return res.status(400).json({ success: false, message: "At least one service is required" });
    const context = await branchContextForSalon(salonId, branchId);
    const rootSalonId = context.rootSalon.id;
    const serviceIds = itemsInput.map((item: any) => item.serviceId).filter(Boolean);
    const comboIds = itemsInput.map((item: any) => item.comboId).filter(Boolean);
    if (itemsInput.some((item: any) =>
      Boolean(item.serviceId) === Boolean(item.comboId)
      || (!Number.isInteger(Number(item.quantity ?? 1)) || Number(item.quantity ?? 1) < 1))) {
      return res.status(400).json({ success: false, message: "Choose exactly one service or package per item with a positive quantity" });
    }
    const [services, combos, gstConfig, rootSalon] = await Promise.all([
      prisma.service.findMany({
        where: { id: { in: serviceIds }, salonId: { in: context.salonIds }, isActive: true },
        select: { id: true, salonId: true, name: true, basePrice: true },
      }),
      prisma.combo.findMany({
        where: { id: { in: comboIds }, salonId: { in: context.salonIds }, isActive: true },
        select: { id: true, salonId: true, name: true, price: true },
      }),
      prisma.gSTConfiguration.findUnique({
        where: { salonId: rootSalonId },
        include: { salon: { include: { gstRates: { orderBy: { category: "asc" } } } } },
      }),
      prisma.salon.findUnique({ where: { id: rootSalonId }, select: { id: true, name: true } }),
    ]);
    const serviceById = new Map(services.map((service) => [service.id, service]));
    const comboById = new Map(combos.map((combo) => [combo.id, combo]));
    if (itemsInput.some((item: any) => item.serviceId ? !serviceById.has(item.serviceId) : !comboById.has(item.comboId))) {
      return res.status(400).json({ success: false, message: "One or more selected services are unavailable at this salon" });
    }
    const selectedItems = itemsInput.map((item: any) => {
      const catalogItem: any = item.serviceId ? serviceById.get(item.serviceId) : comboById.get(item.comboId);
      const quantity = Number(item.quantity ?? 1);
      const unitPrice = Number(item.serviceId ? catalogItem.basePrice : catalogItem.price);
      return {
        serviceId: item.serviceId ?? null,
        comboId: item.comboId ?? null,
        name: catalogItem.name,
        quantity,
        unitPrice,
        amount: unitPrice * quantity,
        itemType: "SERVICE" as const,
      };
    });
    const subtotal = (selectedItems as any[]).reduce((sum: number, item: any) => sum + item.amount, 0);
    const couponCode = typeof req.body.couponCode === "string" && req.body.couponCode.trim()
      ? req.body.couponCode.trim()
      : undefined;
    const coupon = couponCode
      ? await commerce.validateCoupon(customerId, {
        code: couponCode,
        vendorId: context.rootSalon.ownerId,
        salonId: rootSalonId,
        branchId: context.branchId,
        serviceIds,
        amount: subtotal,
        bookingAmount: subtotal,
        bookingType: BookingMedium.APP,
      })
      : undefined;
    const couponDiscount = Number(coupon?.discountAmount ?? 0);
    const configForRates = gstConfig
      ? {
        gstPercentage: gstConfig.gstPercentage,
        applyToServices: gstConfig.applyToServices,
        applyToProducts: gstConfig.applyToProducts,
        rates: gstConfig.salon.gstRates,
      }
      : null;
    const gstEnabled = Boolean(gstConfig?.isEnabled);
    const { serviceGstRate, productGstRate } = resolveConfiguredCategoryGstRates(configForRates, gstEnabled);
    const registeredState = gstConfig?.gstin?.slice(0, 2);
    const supplyState = gstConfig?.placeOfSupplyStateCode ?? registeredState;
    const taxType = registeredState && supplyState
      ? registeredState === supplyState ? "CGST_SGST" : "IGST"
      : "CGST_SGST";
    const totals = calculateItemizedInvoiceTotals({
      items: (selectedItems as any[]).map((item: any) => ({
        itemType: "SERVICE",
        amountCents: Math.round(item.amount * 100),
        lineDiscountCents: 0,
      })),
      discountCents: 0,
      couponDiscountCents: Math.round(couponDiscount * 100),
      couponEligibleByItem: selectedItems.map(() => true),
      serviceGstRate,
      productGstRate,
      taxType,
      pricingMode: gstConfig?.pricingMode === "INCLUSIVE" ? "INCLUSIVE" : "EXCLUSIVE",
    });
    const grandTotal = Number(totals.grandTotal);
    const gstPercentage = taxType === "CGST_SGST"
      ? Number(totals.cgstRate) + Number(totals.sgstRate)
      : Number(totals.igstRate);
    return res.json({
      success: true,
      message: "Booking billing preview fetched successfully",
      data: {
        salonId: rootSalonId,
        salonName: rootSalon?.name ?? null,
        branchId: context.branchId ?? null,
        customer: { id: customerId },
        items: (selectedItems as any[]).map((item: any, index: number) => ({
          serviceId: item.serviceId,
          comboId: item.comboId,
          name: item.name,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          subtotal: item.amount,
          gst: totals.items[index],
        })),
        gst: {
          enabled: gstEnabled,
          gstPercentage,
          gstType: gstEnabled ? taxType : null,
          taxableAmount: Number(totals.taxableAmount),
          cgstPercentage: taxType === "CGST_SGST" ? Number(totals.cgstRate) : 0,
          cgstAmount: Number(totals.cgst),
          sgstPercentage: taxType === "CGST_SGST" ? Number(totals.sgstRate) : 0,
          sgstAmount: Number(totals.sgst),
          igstPercentage: taxType === "IGST" ? Number(totals.igstRate) : 0,
          igstAmount: Number(totals.igst),
          totalGstAmount: Number(totals.totalGst),
        },
        billing: {
          subtotal,
          discount: 0,
          couponDiscount,
          taxableAmount: Number(totals.taxableAmount),
          gstAmount: Number(totals.totalGst),
          grandTotal,
          finalPayableAmount: grandTotal,
          currency: "INR",
        },
        walletDiscount: 0,
      },
    });
  } catch (e) { next(e); }
}
export async function initiateBookingPayment(req: Request, res: Response, next: NextFunction) {
  try {
    const input = customerBookingPaymentInitiateSchema.parse(req.body ?? {});
    return send(res, await bookingService.initiateCustomerBookingPayment(String(req.params.id), userId(req), input.useWallet));
  } catch (error) { next(error); }
}
export async function verifyBookingPayment(req: Request, res: Response, next: NextFunction) {
  try {
    const user = (req as any).user as { userId: string; roles: string[] };
    const payment = await bookingService.verifyRazorpayPayment(String(req.params.id), req.body, user);
    return send(res, payment);
  } catch (error) { next(error); }
}
export async function cancelBooking(req: Request, res: Response, next: NextFunction) { try { const { reason } = customerBookingCancellationSchema.parse(req.body ?? {}); const booking = await prisma.booking.findFirst({ where: { id: String(req.params.id), customerId: userId(req) }, select: { id: true } }); if (!booking) return res.status(404).json({ success: false, message: "Booking not found" }); const result = await bookingService.cancelBooking(booking.id, reason); return send(res, result); } catch (e) { next(e); } }
export async function customerCoupons(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await commerce.listCoupons(userId(req), req.query as any);
    return res.json({ success: true, data: result.items, pagination: result.pagination });
  } catch (e) { next(e); }
}
export async function validateCoupon(req: Request, res: Response, next: NextFunction) { try { return send(res, await commerce.validateCoupon(userId(req), { ...req.body, bookingType: req.body.bookingType ?? BookingMedium.APP })); } catch (e) { next(e); } }
export async function applyCustomerCoupon(req: Request, res: Response, next: NextFunction) {
  try {
    return send(res, await commerce.applyCouponToCustomerBooking(userId(req), String(req.body.bookingId), String(req.body.code)));
  } catch (error) { next(error); }
}
export async function removeCustomerCoupon(req: Request, res: Response, next: NextFunction) {
  try {
    return send(res, await commerce.removeCouponFromCustomerBooking(userId(req), String(req.body.bookingId)));
  } catch (error) { next(error); }
}
export async function customerReviews(req: Request, res: Response, next: NextFunction) { try { const staffId = req.params.staffId ?? req.query.staffId; const result = staffId ? await commerce.reviewsForStaff(String(staffId)) : await commerce.reviewsForSalon(String(req.params.salonId)); return send(res, result); } catch (e) { next(e); } }
export async function customerWallet(req: Request, res: Response, next: NextFunction) { try { return send(res, await commerce.wallet(userId(req))); } catch (e) { next(e); } }
export async function customerWalletTransactions(req: Request, res: Response, next: NextFunction) { try { return send(res, await commerce.walletTransactions(userId(req))); } catch (e) { next(e); } }
export async function customerWalletRedemptions(req: Request, res: Response, next: NextFunction) {
  try {
    const page = Number(req.query.page ?? 1);
    const limit = Number(req.query.limit ?? 20);
    return send(res, await commerce.walletRedemptions(userId(req), page, limit));
  } catch (error) { next(error); }
}
export async function redeemCustomerWallet(req: Request, res: Response, next: NextFunction) {
  try {
    const input = customerWalletRedeemSchema.parse(req.body ?? {});
    const result = await bookingService.initiateCustomerBookingPayment(
      input.bookingId,
      userId(req),
      true,
      { requestedAmount: input.amount, walletOnly: true },
    );
    const messageKey = "wallet.redeemed";
    return res.json({
      success: true,
      message: req.t?.(messageKey) ?? "Wallet amount redeemed successfully.",
      messageKey,
      data: {
        redeemedAmount: result.walletDeducted,
        remainingWalletBalance: result.walletBalance,
        currency: result.currency,
      },
    });
  } catch (error) { next(error); }
}
export async function customerReferral(req: Request, res: Response, next: NextFunction) { try { return send(res, await commerce.referral(userId(req))); } catch (e) { next(e); } }
export async function createCustomerReferral(req: Request, res: Response, next: NextFunction) {
  try {
    const messageKey = "referral.code_generated";
    return res.status(201).json({
      success: true,
      message: req.t?.(messageKey) ?? "Referral code generated successfully.",
      messageKey,
      data: await commerce.createReferral(userId(req)),
    });
  } catch (e) { next(e); }
}
export async function validateCustomerReferral(req: Request, res: Response, next: NextFunction) {
  try {
    const actor = (req as any).user as { userId?: string } | undefined;
    const messageKey = "referral.code_valid";
    return res.json({
      success: true,
      message: req.t?.(messageKey) ?? "Referral code is valid.",
      messageKey,
      data: await commerce.validateReferral(String(req.body.referralCode ?? req.body.code), actor?.userId),
    });
  } catch (e) { next(e); }
}
export async function applyCustomerReferral(req: Request, res: Response, next: NextFunction) {
  try {
    const messageKey = "referral.applied";
    return res.json({
      success: true,
      message: req.t?.(messageKey) ?? "Referral code applied successfully.",
      messageKey,
      data: await commerce.applyReferral(userId(req), String(req.body.referralCode ?? req.body.code)),
    });
  } catch (e) { next(e); }
}
export async function customerReferralSummary(req: Request, res: Response, next: NextFunction) { try { return send(res, await referrals.referralSummary(userId(req))); } catch (e) { next(e); } }
export async function customerReferralHistory(req: Request, res: Response, next: NextFunction) { try { return send(res, await referrals.referralHistory(userId(req), Number(req.query.page), Number(req.query.limit))); } catch (e) { next(e); } }
export async function customerAdvertisements(req: Request, res: Response, next: NextFunction) { try { return send(res, await commerce.advertisements("CUSTOMER", userId(req))); } catch (e) { next(e); } }
export async function audienceAdvertisements(req: Request, res: Response, next: NextFunction) { try { const currentUser = (req as any).user; const audience = currentUser?.roles?.includes("VENDOR") ? "VENDOR" : "CUSTOMER"; return send(res, await commerce.advertisements(audience, currentUser?.userId)); } catch (e) { next(e); } }
export async function customerAddresses(req: Request, res: Response, next: NextFunction) { try { return send(res, await commerce.listAddresses(userId(req))); } catch (e) { next(e); } }
export async function createCustomerAddress(req: Request, res: Response, next: NextFunction) { try { const input = customerAddressSchema.parse(req.body); return res.status(201).json({ success: true, data: await commerce.createAddress(userId(req), input) }); } catch (e) { next(e); } }
export async function updateCustomerAddress(req: Request, res: Response, next: NextFunction) { try { const input = customerAddressSchema.partial().parse(req.body); return send(res, await commerce.updateAddress(userId(req), String(req.params.id), input)); } catch (e) { next(e); } }
export async function deleteCustomerAddress(req: Request, res: Response, next: NextFunction) { try { return send(res, await commerce.deleteAddress(userId(req), String(req.params.id))); } catch (e) { next(e); } }
export async function defaultCustomerAddress(req: Request, res: Response, next: NextFunction) { try { return send(res, await commerce.setDefaultAddress(userId(req), String(req.params.id))); } catch (e) { next(e); } }
