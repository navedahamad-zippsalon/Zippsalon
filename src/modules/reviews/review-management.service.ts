import { Prisma } from "@prisma/client";
import { prisma } from "../../infrastructure/database/prisma";

type ReviewInput = {
  bookingId: string;
  salonId?: string;
  reviewType?: "SALON" | "SERVICE";
  bookingServiceId?: string;
  serviceId?: string;
  rating: number;
  reviewText?: string;
  comment?: string;
  staffId?: string;
};

function fail(status: number, code: string, message: string): never {
  throw { status, code, message };
}

const cleanText = (value?: string | null) => {
  if (value == null) return null;
  const cleaned = value
    .replace(/<[^>]*>/g, "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim();
  return cleaned || null;
};

const reviewView = <T extends { comment: string | null }>(review: T) => ({
  ...review,
  reviewText: review.comment,
});

const customerReviewView = <T extends {
  comment: string | null;
  moderationReason?: unknown;
  moderationNotes?: unknown;
  moderationRequestedBy?: unknown;
  moderationRequestedAt?: unknown;
  moderatedBy?: unknown;
  moderatedAt?: unknown;
}>(review: T) => {
  const {
    moderationReason: _moderationReason,
    moderationNotes: _moderationNotes,
    moderationRequestedBy: _moderationRequestedBy,
    moderationRequestedAt: _moderationRequestedAt,
    moderatedBy: _moderatedBy,
    moderatedAt: _moderatedAt,
    ...publicFields
  } = review;
  return { ...publicFields, reviewText: review.comment };
};

const parseDateBound = (value?: string, endOfDay = false) => {
  if (!value) return undefined;
  const date = new Date(value);
  if (endOfDay && /^\d{4}-\d{2}-\d{2}$/.test(value)) date.setUTCHours(23, 59, 59, 999);
  return date;
};

const publiclyVisibleStatuses = ["APPROVED", "PUBLISHED"] as const;

type ReviewEligibilitySource = {
  status: string;
  payments: Array<{ id: string }>;
  billingInvoice: {
    status: string;
    paymentStatus?: string;
    payments?: Array<{ id: string }>;
  } | null;
};

function reviewEligibility(booking: ReviewEligibilitySource) {
  if (booking.status === "CANCELLED") {
    return { eligible: false, reason: "BOOKING_CANCELLED" };
  }
  if (
    booking.payments.length > 0
    || (booking.billingInvoice?.payments?.length ?? 0) > 0
    || booking.billingInvoice?.paymentStatus === "PAID"
  ) {
    return { eligible: true, reason: "PAYMENT_COMPLETED" };
  }
  if (booking.billingInvoice?.status === "ISSUED") {
    return { eligible: true, reason: "BILL_GENERATED" };
  }
  return { eligible: false, reason: "PAYMENT_OR_BILL_REQUIRED" };
}

const reviewAdminInclude = {
  salon: {
    select: {
      id: true,
      name: true,
      parentId: true,
      ownerId: true,
      images: { select: { url: true }, take: 1 },
      address: { select: { city: true, state: true } },
    },
  },
  customer: { select: { id: true, firstName: true, lastName: true, email: true, phone: true, countryCode: true } },
  booking: { select: { id: true, bookingNumber: true, bookingDate: true, status: true } },
  bookingService: { select: { id: true, name: true, serviceId: true } },
  service: { select: { id: true, name: true, images: { select: { url: true }, take: 1 } } },
  branch: { select: { id: true, name: true } },
  staff: { select: { id: true, user: { select: { firstName: true, lastName: true } } } },
  moderationRequester: { select: { id: true, firstName: true, lastName: true } },
  moderator: { select: { id: true, firstName: true, lastName: true } },
  moderationRequests: {
    orderBy: { createdAt: "desc" as const },
    include: {
      requestedBy: { select: { id: true, firstName: true, lastName: true, email: true } },
      reviewedBy: { select: { id: true, firstName: true, lastName: true } },
    },
  },
  moderationLogs: {
    orderBy: { createdAt: "desc" as const },
    include: { admin: { select: { id: true, firstName: true, lastName: true } } },
  },
};

export async function createCustomerReview(customerId: string, input: ReviewInput) {
  try {
    const review = await prisma.$transaction(async (tx) => {
      const booking = await tx.booking.findFirst({
        where: { id: input.bookingId },
        select: {
          id: true,
          customerId: true,
          salonId: true,
          branchId: true,
          staffId: true,
          status: true,
          payments: {
            where: { status: "COMPLETED" },
            select: { id: true },
            take: 1,
          },
          billingInvoice: {
            select: {
              status: true,
              paymentStatus: true,
              payments: {
                where: { status: "COMPLETED" },
                select: { id: true },
                take: 1,
              },
            },
          },
          services: {
            select: {
              id: true,
              staffId: true,
              service: { select: { id: true, name: true, salonId: true } },
              combo: { select: { items: { select: { service: { select: { id: true, salonId: true } } } } } },
            },
          },
        },
      });
      if (!booking) fail(404, "REVIEW_BOOKING_NOT_FOUND", "Booking not found.");
      if (booking.customerId !== customerId) {
        fail(403, "REVIEW_BOOKING_FORBIDDEN", "Booking does not belong to this customer.");
      }
      const eligibility = reviewEligibility(booking);
      if (!eligibility.eligible) {
        fail(
          422,
          eligibility.reason === "BOOKING_CANCELLED" ? "REVIEW_BOOKING_CANCELLED" : "REVIEW_NOT_AVAILABLE_UNTIL_PAYMENT_OR_BILL",
          eligibility.reason === "BOOKING_CANCELLED"
            ? "Cancelled bookings cannot be reviewed."
            : "A completed payment or finalized bill is required before reviewing.",
        );
      }
      if (input.salonId && input.salonId !== booking.salonId) {
        fail(400, "REVIEW_SALON_MISMATCH", "The salon does not match the booking.");
      }

      const reviewType = input.reviewType ?? "SALON";
      let bookingServiceId: string | null = null;
      let serviceId: string | null = null;
      let staffId: string | null = null;
      if (reviewType === "SERVICE") {
        const bookingService = booking.services.find((item) => item.id === input.bookingServiceId);
        if (!bookingService) fail(400, "REVIEW_SERVICE_NOT_IN_BOOKING", "The booking service was not part of this booking.");
        const serviceIsInBooking = bookingService.service?.id === input.serviceId
          || bookingService.combo?.items.some(({ service }) => service.id === input.serviceId);
        if (!serviceIsInBooking) {
          fail(400, "REVIEW_SERVICE_NOT_IN_BOOKING", "The service was not included in this booking.");
        }
        bookingServiceId = bookingService.id;
        serviceId = input.serviceId!;
        staffId = input.staffId ?? bookingService.staffId ?? booking.staffId;
        if (input.staffId && input.staffId !== bookingService.staffId && input.staffId !== booking.staffId) {
          fail(400, "REVIEW_STAFF_MISMATCH", "The staff member was not part of this booking service.");
        }
      }

      return tx.review.create({
        data: {
          customerId,
          bookingId: booking.id,
          bookingServiceId,
          salonId: booking.salonId,
          branchId: booking.branchId,
          staffId,
          serviceId,
          reviewType,
          rating: input.rating,
          comment: cleanText(input.reviewText ?? input.comment),
          status: "PUBLISHED",
          visibility: "PUBLIC",
        },
      });
    });
    return customerReviewView(review);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      fail(409, "REVIEW_ALREADY_EXISTS", "A review has already been submitted for this booking item.");
    }
    throw error;
  }
}

export async function listCustomerReviews(customerId: string, query: {
  page: number;
  limit: number;
  salonId?: string;
  serviceId?: string;
  reviewType?: "SALON" | "SERVICE";
  status?: "PENDING" | "APPROVED" | "PUBLISHED" | "HIDDEN" | "REJECTED";
}) {
  const where: Prisma.ReviewWhereInput = {
    customerId,
    status: query.status ?? { not: "DELETED" },
    ...(query.salonId ? { salonId: query.salonId } : {}),
    ...(query.serviceId ? { serviceId: query.serviceId } : {}),
    ...(query.reviewType ? { reviewType: query.reviewType } : {}),
  };
  const [reviews, total] = await Promise.all([
    prisma.review.findMany({
      where,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      orderBy: { createdAt: "desc" },
      include: {
        salon: { select: { id: true, name: true } },
        booking: { select: { id: true, bookingNumber: true } },
        bookingService: { select: { id: true, name: true } },
        service: { select: { id: true, name: true } },
      },
    }),
    prisma.review.count({ where }),
  ]);
  return {
    data: reviews.map(customerReviewView),
    pagination: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) },
  };
}

export async function getBookingReviews(customerId: string, bookingId: string) {
  const booking = await prisma.booking.findFirst({
    where: { id: bookingId },
    select: {
      id: true,
      customerId: true,
      bookingNumber: true,
      bookingDate: true,
      salonId: true,
      salon: { select: { id: true, name: true, images: { select: { url: true }, take: 1 } } },
      status: true,
      payments: {
        where: { status: "COMPLETED" },
        select: { id: true },
        take: 1,
      },
      billingInvoice: {
        select: {
          status: true,
          paymentStatus: true,
          payments: {
            where: { status: "COMPLETED" },
            select: { id: true },
            take: 1,
          },
        },
      },
      services: {
        select: {
          id: true,
          name: true,
          service: { select: { id: true, name: true, images: { select: { url: true }, take: 1 } } },
          combo: {
            select: {
              items: {
                select: {
                  service: {
                    select: {
                      id: true,
                      name: true,
                      images: { select: { url: true }, take: 1 },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  });
  if (!booking) fail(404, "REVIEW_BOOKING_NOT_FOUND", "Booking not found.");
  if (booking.customerId !== customerId) {
    fail(403, "REVIEW_BOOKING_FORBIDDEN", "Booking does not belong to this customer.");
  }
  const eligibility = reviewEligibility(booking);
  const reviews = await prisma.review.findMany({
    where: { bookingId, customerId, status: { not: "DELETED" } },
    select: {
      id: true,
      reviewType: true,
      bookingServiceId: true,
      serviceId: true,
      rating: true,
      comment: true,
      status: true,
      createdAt: true,
    },
  });
  const serviceReviews = reviews.filter((review) => review.reviewType === "SERVICE");
  const serviceStatuses: Array<{
    bookingServiceId: string;
    serviceId: string | null;
    serviceName: string;
    serviceImage: string | null;
    reviewed: boolean;
    review: ((typeof reviews)[number] & { reviewText: string | null }) | null;
  }> = [];
  for (const bookingService of booking.services) {
    const services = bookingService.service
      ? [bookingService.service]
      : (bookingService.combo?.items ?? []).map(({ service }) => service);
    if (!services.length) {
      serviceStatuses.push({
        bookingServiceId: bookingService.id,
        serviceId: null,
        serviceName: bookingService.name,
        serviceImage: null,
        reviewed: false,
        review: null,
      });
      continue;
    }
    for (const service of services) {
      const review = serviceReviews.find((candidate) =>
        candidate.bookingServiceId === bookingService.id && candidate.serviceId === service.id);
      serviceStatuses.push({
        bookingServiceId: bookingService.id,
        serviceId: service.id,
        serviceName: service.name,
        serviceImage: service.images?.[0]?.url ?? null,
        reviewed: Boolean(review),
        review: review ? { ...review, reviewText: review.comment } : null,
      });
    }
  }
  return {
    bookingId: booking.id,
    bookingNumber: booking.bookingNumber,
    bookingDate: booking.bookingDate,
    bookingStatus: booking.status,
    salon: {
      id: booking.salon?.id ?? booking.salonId,
      name: booking.salon?.name ?? "",
      image: booking.salon?.images?.[0]?.url ?? null,
    },
    eligible: eligibility.eligible,
    reason: eligibility.reason,
    eligibleToReview: eligibility.eligible,
    salonReview: reviews.find((review) => review.reviewType === "SALON")
      ? {
        ...reviews.find((review) => review.reviewType === "SALON")!,
        reviewText: reviews.find((review) => review.reviewType === "SALON")!.comment,
      }
      : null,
    services: serviceStatuses,
    salonReviewEligibility: {
      eligible: eligibility.eligible,
      submitted: reviews.some((review) => review.reviewType === "SALON"),
    },
    serviceReviews: serviceStatuses.map((service) => ({
      bookingServiceId: service.bookingServiceId,
      serviceId: service.serviceId,
      serviceName: service.serviceName,
      eligible: eligibility.eligible && service.serviceId !== null,
      submitted: service.reviewed,
      review: service.review,
    })),
  };
}

export async function getBookingReviewEligibility(customerId: string, bookingId: string) {
  const state = await getBookingReviews(customerId, bookingId);
  return {
    bookingId: state.bookingId,
    eligible: state.eligible,
    reason: state.reason,
    salonReview: state.salonReviewEligibility,
    serviceReviews: state.serviceReviews,
  };
}

export async function getCustomerReview(customerId: string, reviewId: string) {
  const review = await prisma.review.findFirst({
    where: { id: reviewId, customerId, status: { not: "DELETED" } },
    include: {
      salon: { select: { id: true, name: true } },
      booking: { select: { id: true, bookingNumber: true } },
      bookingService: { select: { id: true, name: true } },
      service: { select: { id: true, name: true } },
    },
  });
  if (!review) fail(404, "REVIEW_NOT_FOUND", "Review not found.");
  return customerReviewView(review);
}

export async function updateCustomerReview(customerId: string, reviewId: string, input: {
  rating?: number;
  reviewText?: string;
  comment?: string;
}) {
  const updateData: { rating?: number; comment?: string | null } = {};
  if (input.rating !== undefined) updateData.rating = input.rating;
  if (input.reviewText !== undefined || input.comment !== undefined) {
    updateData.comment = cleanText(input.reviewText ?? input.comment);
  }
  return prisma.$transaction(async (tx) => {
    const current = await tx.review.findFirst({
      where: { id: reviewId, customerId, status: { not: "DELETED" } },
      select: { status: true, visibility: true },
    });
    if (!current) fail(404, "REVIEW_NOT_FOUND", "Review not found.");
    const makePublic = current.status === "APPROVED" || current.status === "PUBLISHED";
    const result = await tx.review.updateMany({
      where: { id: reviewId, customerId, status: current.status, visibility: current.visibility },
      data: {
        ...updateData,
        ...(makePublic ? {
          status: "PUBLISHED" as const,
          visibility: "PUBLIC" as const,
          moderationReason: null,
          moderationNotes: null,
          moderationRequestedBy: null,
          moderationRequestedAt: null,
          moderatedBy: null,
          moderatedAt: null,
        } : {}),
      },
    });
    if (!result.count) fail(409, "REVIEW_MODIFICATION_CONFLICT", "The review changed while it was being updated.");
    const review = await tx.review.findUnique({
      where: { id: reviewId },
      include: {
        salon: { select: { id: true, name: true } },
        booking: { select: { id: true, bookingNumber: true } },
        bookingService: { select: { id: true, name: true } },
        service: { select: { id: true, name: true } },
      },
    });
    if (!review) fail(404, "REVIEW_NOT_FOUND", "Review not found.");
    return customerReviewView(review);
  });
}

export async function deleteCustomerReview(customerId: string, reviewId: string) {
  const result = await prisma.review.updateMany({
    where: { id: reviewId, customerId, status: { not: "DELETED" } },
    data: { status: "DELETED", visibility: "PRIVATE" },
  });
  if (!result.count) fail(404, "REVIEW_NOT_FOUND", "Review not found.");
  return { deleted: true };
}

export async function listAdminReviews(query: {
  page: number;
  limit: number;
  search?: string;
  customerName?: string;
  customerMobile?: string;
  salonName?: string;
  serviceName?: string;
  salonId?: string;
  serviceId?: string;
  customerId?: string;
  reviewType?: "SALON" | "SERVICE";
  rating?: number;
  status?: "PENDING" | "APPROVED" | "PUBLISHED" | "HIDDEN" | "REJECTED" | "DELETED";
  visibility?: "PUBLIC" | "PRIVATE";
  startDate?: string;
  endDate?: string;
  sortBy: "createdAt" | "rating" | "status";
  sortOrder: "asc" | "desc";
}) {
  const search = query.search?.trim();
  const searchTerms = search?.split(/\s+/).filter(Boolean) ?? [];
  const fieldFilters: Prisma.ReviewWhereInput[] = [];
  if (query.customerName) {
    const terms = query.customerName.split(/\s+/).filter(Boolean);
    fieldFilters.push({
      customer: {
        AND: terms.map((term) => ({
          OR: [
            { firstName: { contains: term, mode: "insensitive" } },
            { lastName: { contains: term, mode: "insensitive" } },
          ],
        })),
      },
    });
  }
  if (query.customerMobile) {
    fieldFilters.push({ customer: { phone: { contains: query.customerMobile } } });
  }
  if (query.salonName) {
    fieldFilters.push({ salon: { name: { contains: query.salonName, mode: "insensitive" } } });
  }
  if (query.serviceName) {
    fieldFilters.push({
      OR: [
        { service: { name: { contains: query.serviceName, mode: "insensitive" } } },
        { bookingService: { name: { contains: query.serviceName, mode: "insensitive" } } },
      ],
    });
  }
  const where: Prisma.ReviewWhereInput = {
    ...(query.salonId ? { salonId: query.salonId } : {}),
    ...(query.serviceId ? { serviceId: query.serviceId } : {}),
    ...(query.customerId ? { customerId: query.customerId } : {}),
    ...(query.reviewType ? { reviewType: query.reviewType } : {}),
    ...(query.rating ? { rating: query.rating } : {}),
    ...(query.status ? { status: query.status } : { status: { not: "DELETED" } }),
    ...(query.visibility ? { visibility: query.visibility } : {}),
    ...(query.startDate || query.endDate ? {
      createdAt: {
        ...(query.startDate ? { gte: parseDateBound(query.startDate) } : {}),
        ...(query.endDate ? { lte: parseDateBound(query.endDate, true) } : {}),
      },
    } : {}),
    ...(fieldFilters.length ? { AND: fieldFilters } : {}),
    ...(search ? {
      OR: [
        { salon: { name: { contains: search, mode: "insensitive" } } },
        { customer: { firstName: { contains: search, mode: "insensitive" } } },
        { customer: { lastName: { contains: search, mode: "insensitive" } } },
        { customer: { phone: { contains: search } } },
        { customer: { email: { contains: search, mode: "insensitive" } } },
        ...(searchTerms.length > 1 ? [{
          customer: {
            AND: searchTerms.map((term) => ({
              OR: [
                { firstName: { contains: term, mode: "insensitive" as const } },
                { lastName: { contains: term, mode: "insensitive" as const } },
              ],
            })),
          },
        }] : []),
        { service: { name: { contains: search, mode: "insensitive" } } },
        { bookingService: { name: { contains: search, mode: "insensitive" } } },
        { booking: { bookingNumber: { contains: search, mode: "insensitive" } } },
        { bookingId: { contains: search, mode: "insensitive" } },
        { comment: { contains: search, mode: "insensitive" } },
      ],
    } : {}),
  };
  const [reviews, total] = await Promise.all([
    prisma.review.findMany({
      where,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      orderBy: [{ [query.sortBy]: query.sortOrder }, { id: "desc" }],
      include: reviewAdminInclude,
    }),
    prisma.review.count({ where }),
  ]);
  return {
    data: reviews.map(reviewView),
    pagination: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) },
  };
}

export async function getAdminReview(reviewId: string) {
  const review = await prisma.review.findUnique({ where: { id: reviewId }, include: reviewAdminInclude });
  if (!review) fail(404, "REVIEW_NOT_FOUND", "Review not found.");
  return reviewView(review);
}

export async function getPublicSalonReviews(salonId: string, query: {
  page: number;
  limit: number;
  reviewType?: "SALON" | "SERVICE";
  serviceId?: string;
  rating?: number;
}) {
  const salon = await prisma.salon.findFirst({
    where: { id: salonId, isActive: true },
    select: { id: true },
  });
  if (!salon) fail(404, "SALON_NOT_FOUND", "Salon not found.");

  const where: Prisma.ReviewWhereInput = {
    salonId,
    status: { in: [...publiclyVisibleStatuses] },
    visibility: "PUBLIC",
    rating: { gte: 1, lte: 5 },
    ...(query.reviewType ? { reviewType: query.reviewType } : {}),
    ...(query.serviceId ? { serviceId: query.serviceId } : {}),
    ...(query.rating ? { rating: query.rating } : {}),
  };
  const salonWhere: Prisma.ReviewWhereInput = {
    salonId,
    reviewType: "SALON",
    status: { in: [...publiclyVisibleStatuses] },
    visibility: "PUBLIC",
    rating: { gte: 1, lte: 5 },
  };
  const serviceWhere: Prisma.ReviewWhereInput = {
    salonId,
    reviewType: "SERVICE",
    status: { in: [...publiclyVisibleStatuses] },
    visibility: "PUBLIC",
    rating: { gte: 1, lte: 5 },
    serviceId: { not: null },
  };
  const [reviews, total, salonRating, salonRatingCounts, serviceRatings] = await Promise.all([
    prisma.review.findMany({
      where,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: {
        id: true,
        rating: true,
        comment: true,
        reviewType: true,
        createdAt: true,
        service: { select: { id: true, name: true } },
        staff: { select: { id: true, user: { select: { firstName: true, lastName: true } } } },
      },
    }),
    prisma.review.count({ where }),
    prisma.review.aggregate({ where: salonWhere, _avg: { rating: true }, _count: { _all: true } }),
    prisma.review.groupBy({ by: ["rating"], where: salonWhere, _count: { _all: true } }),
    prisma.review.groupBy({ by: ["serviceId"], where: serviceWhere, _avg: { rating: true }, _count: { _all: true } }),
  ]);
  const serviceIds = serviceRatings.flatMap((row) => row.serviceId ? [row.serviceId] : []);
  const services = serviceIds.length
    ? await prisma.service.findMany({
      where: { id: { in: serviceIds } },
      select: { id: true, name: true, images: { select: { url: true }, take: 1 } },
    })
    : [];
  const serviceById = new Map(services.map((service) => [service.id, service]));
  const ratingDistribution = Object.fromEntries([1, 2, 3, 4, 5].map((rating) => [
    rating,
    salonRatingCounts.find((row) => row.rating === rating)?._count._all ?? 0,
  ]));
  return {
    data: reviews.map((review) => ({
      ...review,
      reviewText: review.comment,
      staff: review.staff
        ? { id: review.staff.id, name: `${review.staff.user.firstName} ${review.staff.user.lastName ?? ""}`.trim() }
        : null,
    })),
    summary: {
      averageSalonRating: salonRating._avg.rating,
      totalSalonReviews: salonRating._count._all,
      ratingDistribution,
      serviceRatings: serviceRatings.flatMap((row) => {
        const service = row.serviceId ? serviceById.get(row.serviceId) : undefined;
        return service ? [{
          serviceId: service.id,
          serviceName: service.name,
          serviceImage: service.images?.[0]?.url ?? null,
          averageRating: row._avg.rating,
          totalReviews: row._count._all,
        }] : [];
      }),
    },
    pagination: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) },
  };
}

export async function getPublicServiceReviews(serviceId: string, query: { page: number; limit: number }) {
  const service = await prisma.service.findFirst({
    where: { id: serviceId, isActive: true },
    select: { id: true, name: true, salonId: true, images: { select: { url: true }, take: 1 } },
  });
  if (!service) fail(404, "SERVICE_NOT_FOUND", "Service not found.");
  const where: Prisma.ReviewWhereInput = {
    serviceId,
    reviewType: "SERVICE",
    status: { in: [...publiclyVisibleStatuses] },
    visibility: "PUBLIC",
    rating: { gte: 1, lte: 5 },
  };
  const [reviews, total, aggregate, ratingCounts] = await Promise.all([
    prisma.review.findMany({
      where,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: {
        id: true,
        rating: true,
        comment: true,
        createdAt: true,
        salon: { select: { id: true, name: true } },
        staff: { select: { id: true, user: { select: { firstName: true, lastName: true } } } },
      },
    }),
    prisma.review.count({ where }),
    prisma.review.aggregate({ where, _avg: { rating: true }, _count: { _all: true } }),
    prisma.review.groupBy({ by: ["rating"], where, _count: { _all: true } }),
  ]);
  return {
    data: reviews.map((review) => ({
      ...review,
      reviewText: review.comment,
      staff: review.staff
        ? { id: review.staff.id, name: `${review.staff.user.firstName} ${review.staff.user.lastName ?? ""}`.trim() }
        : null,
    })),
    summary: {
      serviceId: service.id,
      serviceName: service.name,
      serviceImage: service.images?.[0]?.url ?? null,
      averageRating: aggregate._avg.rating,
      totalReviews: aggregate._count._all,
      ratingDistribution: Object.fromEntries([1, 2, 3, 4, 5].map((rating) => [
        rating,
        ratingCounts.find((row) => row.rating === rating)?._count._all ?? 0,
      ])),
    },
    pagination: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) },
  };
}

type ReviewAction = "APPROVE" | "PUBLISH" | "HIDE" | "REJECT" | "RESTORE" | "SET_VISIBILITY";

export async function moderateReview(adminId: string, reviewId: string, action: ReviewAction, input: {
  reason?: string;
  notes?: string;
  visibility?: "PUBLIC" | "PRIVATE";
}) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.review.findUnique({ where: { id: reviewId } });
    if (!current) fail(404, "REVIEW_NOT_FOUND", "Review not found.");
    if (current.status === "DELETED") fail(409, "REVIEW_DELETED", "Deleted reviews cannot be moderated.");

    let status = current.status;
    let visibility = current.visibility;
    if (action === "APPROVE") {
      if (current.status !== "PENDING") fail(409, "REVIEW_NOT_PENDING", "Only pending reviews can be approved.");
      status = "PUBLISHED";
      visibility = "PUBLIC";
    } else if (action === "PUBLISH") {
      status = "PUBLISHED";
      visibility = "PUBLIC";
    } else if (action === "HIDE") {
      status = "HIDDEN";
      visibility = "PRIVATE";
    } else if (action === "REJECT") {
      status = "REJECTED";
      visibility = "PRIVATE";
    } else if (action === "RESTORE") {
      if (current.status !== "HIDDEN" && current.status !== "REJECTED") {
        fail(409, "REVIEW_NOT_RESTORABLE", "Only hidden or rejected reviews can be restored.");
      }
      status = "PUBLISHED";
      visibility = "PUBLIC";
    } else {
      if (!input.visibility) fail(400, "VISIBILITY_REQUIRED", "A visibility value is required.");
      if (input.visibility === "PUBLIC" && current.status !== "APPROVED" && current.status !== "PUBLISHED") {
        fail(409, "REVIEW_NOT_PUBLISHED", "Only published reviews can be made public.");
      }
      visibility = input.visibility;
    }

    const update = await tx.review.updateMany({
      where: { id: reviewId, status: current.status, visibility: current.visibility },
      data: {
        status,
        visibility,
        moderationReason: input.reason ?? current.moderationReason,
        moderationNotes: input.notes ?? current.moderationNotes,
        moderatedBy: adminId,
        moderatedAt: new Date(),
      },
    });
    if (!update.count) fail(409, "REVIEW_MODIFICATION_CONFLICT", "The review changed while it was being moderated.");
    await tx.reviewModerationLog.create({
      data: {
        reviewId,
        adminId,
        action: action === "PUBLISH" ? "APPROVE" : action,
        previousStatus: current.status,
        newStatus: status,
        previousVisibility: current.visibility,
        newVisibility: visibility,
        reason: input.reason ?? null,
      },
    });
    const review = await tx.review.findUnique({ where: { id: reviewId }, include: reviewAdminInclude });
    if (!review) fail(404, "REVIEW_NOT_FOUND", "Review not found.");
    return reviewView(review);
  });
}

export async function updateAdminReviewStatus(adminId: string, reviewId: string, input: {
  status: "PUBLISHED" | "HIDDEN" | "REJECTED";
  reason?: string;
  notes?: string;
}) {
  if (input.status === "HIDDEN") {
    return moderateReview(adminId, reviewId, "HIDE", input);
  }
  if (input.status === "REJECTED") {
    return moderateReview(adminId, reviewId, "REJECT", input);
  }
  const current = await prisma.review.findUnique({
    where: { id: reviewId },
    select: { status: true, visibility: true },
  });
  if (!current) fail(404, "REVIEW_NOT_FOUND", "Review not found.");
  if (current.status === "DELETED") fail(409, "REVIEW_DELETED", "Deleted reviews cannot be moderated.");
  if ((current.status === "PUBLISHED" || current.status === "APPROVED") && current.visibility === "PUBLIC") {
    return getAdminReview(reviewId);
  }
  if (current.status === "HIDDEN" || current.status === "REJECTED") {
    return moderateReview(adminId, reviewId, "RESTORE", input);
  }
  return moderateReview(adminId, reviewId, current.status === "PENDING" ? "APPROVE" : "PUBLISH", input);
}

export async function deleteAdminReview(adminId: string, reviewId: string, input: { reason?: string }) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.review.findUnique({ where: { id: reviewId } });
    if (!current) fail(404, "REVIEW_NOT_FOUND", "Review not found.");
    if (current.status === "DELETED") fail(409, "REVIEW_DELETED", "Review is already deleted.");
    const now = new Date();
    const update = await tx.review.updateMany({
      where: { id: reviewId, status: current.status, visibility: current.visibility },
      data: {
        status: "DELETED",
        visibility: "PRIVATE",
        moderationReason: cleanText(input.reason) ?? current.moderationReason,
        moderatedBy: adminId,
        moderatedAt: now,
      },
    });
    if (!update.count) fail(409, "REVIEW_MODIFICATION_CONFLICT", "The review changed while it was being deleted.");
    await tx.reviewModerationLog.create({
      data: {
        reviewId,
        adminId,
        action: "DELETE",
        previousStatus: current.status,
        newStatus: "DELETED",
        previousVisibility: current.visibility,
        newVisibility: "PRIVATE",
        reason: cleanText(input.reason),
      },
    });
    const review = await tx.review.findUnique({ where: { id: reviewId }, include: reviewAdminInclude });
    if (!review) fail(404, "REVIEW_NOT_FOUND", "Review not found.");
    return reviewView(review);
  });
}

export async function listAdminReviewSalons(query: { page: number; limit: number; search?: string }) {
  const where: Prisma.SalonWhereInput = {
    ...(query.search ? { name: { contains: query.search, mode: "insensitive" } } : {}),
  };
  const [salons, total] = await Promise.all([
    prisma.salon.findMany({
      where,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      orderBy: [{ name: "asc" }, { id: "asc" }],
      select: { id: true, name: true, parentId: true },
    }),
    prisma.salon.count({ where }),
  ]);
  const salonIds = salons.map(({ id }) => id);
  const groups = salonIds.length ? await prisma.review.groupBy({
    by: ["salonId", "status", "visibility"],
    where: { salonId: { in: salonIds }, reviewType: "SALON", status: { not: "DELETED" } },
    _count: { _all: true },
    _avg: { rating: true },
  }) : [];
  const data = salons.map((salon) => {
    const rows = groups.filter((row) => row.salonId === salon.id);
    const publishedPublic = rows.filter((row) =>
      (row.status === "APPROVED" || row.status === "PUBLISHED") && row.visibility === "PUBLIC");
    const approvedCount = publishedPublic.reduce((totalCount, row) => totalCount + row._count._all, 0);
    const ratingTotal = publishedPublic.reduce((totalRating, row) => totalRating + Number(row._avg.rating ?? 0) * row._count._all, 0);
    return {
      ...salon,
      totalReviews: rows.reduce((totalCount, row) => totalCount + row._count._all, 0),
      averageRating: approvedCount ? ratingTotal / approvedCount : null,
      approvedReviews: approvedCount,
      hiddenReviews: rows.filter((row) => row.status === "HIDDEN").reduce((sum, row) => sum + row._count._all, 0),
      rejectedReviews: rows.filter((row) => row.status === "REJECTED").reduce((sum, row) => sum + row._count._all, 0),
    };
  });
  return {
    data,
    pagination: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) },
  };
}

export async function listAdminReviewServices(query: {
  page: number;
  limit: number;
  search?: string;
  salonId?: string;
}) {
  const where: Prisma.ServiceWhereInput = {
    ...(query.salonId ? { salonId: query.salonId } : {}),
    ...(query.search ? { name: { contains: query.search, mode: "insensitive" } } : {}),
  };
  const [services, total] = await Promise.all([
    prisma.service.findMany({
      where,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      orderBy: [{ name: "asc" }, { id: "asc" }],
      select: { id: true, name: true, salonId: true },
    }),
    prisma.service.count({ where }),
  ]);
  return {
    data: services,
    pagination: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) },
  };
}

export async function getAdminReviewSummary(salonId?: string) {
  const where: Prisma.ReviewWhereInput = { ...(salonId ? { salonId } : {}), status: { not: "DELETED" } };
  const publicWhere: Prisma.ReviewWhereInput = {
    ...(salonId ? { salonId } : {}),
    reviewType: "SALON",
    status: { in: [...publiclyVisibleStatuses] },
    visibility: "PUBLIC",
  };
  const salonWhere: Prisma.ReviewWhereInput = {
    ...(salonId ? { salonId } : {}),
    reviewType: "SALON",
    status: { not: "DELETED" },
  };
  const [totalReviews, ratingSummary, allRatingSummary, ratingCounts, statusCounts, typeCounts, moderationRequestsPending] = await Promise.all([
    prisma.review.count({ where }),
    prisma.review.aggregate({ where: publicWhere, _avg: { rating: true }, _count: { _all: true } }),
    prisma.review.aggregate({
      where: { ...where, status: { in: [...publiclyVisibleStatuses] }, visibility: "PUBLIC" },
      _avg: { rating: true },
    }),
    prisma.review.groupBy({ by: ["rating"], where: salonWhere, _count: { _all: true } }),
    prisma.review.groupBy({ by: ["status"], where, _count: { _all: true } }),
    prisma.review.groupBy({ by: ["reviewType"], where, _count: { _all: true } }),
    prisma.reviewModerationRequest.count({ where: { ...(salonId ? { salonId } : {}), status: "PENDING" } }),
  ]);
  const ratings = Object.fromEntries([1, 2, 3, 4, 5].map((rating) => [
    `${rating}StarReviews`,
    ratingCounts.find((row) => row.rating === rating)?._count._all ?? 0,
  ]));
  const statuses = Object.fromEntries(["PENDING", "APPROVED", "PUBLISHED", "HIDDEN", "REJECTED"].map((status) => [
    `${status.toLowerCase()}Reviews`,
    statusCounts.filter((row) => row.status === status)
      .reduce((count, row) => count + row._count._all, 0),
  ]));
  const typeCount = (reviewType: "SALON" | "SERVICE") =>
    typeCounts.find((row) => row.reviewType === reviewType)?._count._all ?? 0;
  const publishedReviews = statusCounts
    .filter((row) => (row.status === "PUBLISHED" || row.status === "APPROVED"))
    .reduce((count, row) => count + row._count._all, 0);
  return {
    totalReviews,
    salonReviews: typeCount("SALON"),
    serviceReviews: typeCount("SERVICE"),
    publishedReviews,
    averageRating: allRatingSummary._avg.rating,
    publicReviews: ratingSummary._count._all,
    ...ratings,
    ...statuses,
    moderationRequestsPending,
  };
}

export async function createSalonModerationRequest(requestedById: string, reviewId: string, input: {
  reason: string;
  description?: string;
}) {
  const review = await prisma.review.findUnique({
    where: { id: reviewId },
    select: { id: true, salonId: true, status: true, salon: { select: { ownerId: true } } },
  });
  if (!review || review.status === "DELETED") fail(404, "REVIEW_NOT_FOUND", "Review not found.");
  if (review.salon.ownerId !== requestedById) fail(404, "REVIEW_NOT_FOUND", "Review not found.");
  const pendingRequest = await prisma.reviewModerationRequest.findFirst({
    where: { reviewId, requestedById, status: "PENDING" },
    select: { id: true },
  });
  if (pendingRequest) fail(409, "MODERATION_REQUEST_PENDING", "A moderation request is already pending for this review.");

  try {
    return await prisma.$transaction(async (tx) => {
    const request = await tx.reviewModerationRequest.create({
      data: {
        reviewId,
        salonId: review.salonId,
        requestedById,
        reason: cleanText(input.reason) ?? fail(400, "INVALID_MODERATION_REASON", "Enter a valid moderation reason."),
        description: cleanText(input.description),
      },
      include: {
        review: { select: { id: true, rating: true, comment: true, status: true, visibility: true } },
      },
    });
    await tx.review.update({
      where: { id: reviewId },
      data: { moderationRequestedBy: requestedById, moderationRequestedAt: new Date() },
    });
    return { ...request, review: request.review ? reviewView(request.review) : null };
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      fail(409, "MODERATION_REQUEST_PENDING", "A moderation request is already pending for this review.");
    }
    throw error;
  }
}

export async function listVendorReviewModerationRequests(requestedById: string, reviewId: string) {
  const review = await prisma.review.findFirst({
    where: { id: reviewId, salon: { ownerId: requestedById } },
    select: { id: true },
  });
  if (!review) fail(404, "REVIEW_NOT_FOUND", "Review not found.");
  return prisma.reviewModerationRequest.findMany({
    where: { reviewId, requestedById },
    orderBy: { createdAt: "desc" },
    include: {
      reviewedBy: { select: { id: true, firstName: true, lastName: true } },
      review: { select: { id: true, rating: true, comment: true, status: true, visibility: true } },
    },
  }).then((requests) => requests.map((request) => ({
    ...request,
    review: request.review ? reviewView(request.review) : null,
  })));
}

export async function listAdminModerationRequests(query: {
  page: number;
  limit: number;
  status?: "PENDING" | "APPROVED" | "REJECTED";
  salonId?: string;
}) {
  const where = {
    ...(query.status ? { status: query.status } : {}),
    ...(query.salonId ? { salonId: query.salonId } : {}),
  };
  const [requests, total] = await Promise.all([
    prisma.reviewModerationRequest.findMany({
      where,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      orderBy: { createdAt: "desc" },
      include: {
        salon: { select: { id: true, name: true } },
        requestedBy: { select: { id: true, firstName: true, lastName: true, email: true } },
        reviewedBy: { select: { id: true, firstName: true, lastName: true } },
        review: { select: { id: true, rating: true, comment: true, status: true, visibility: true } },
      },
    }),
    prisma.reviewModerationRequest.count({ where }),
  ]);
  return {
    data: requests.map((request) => ({
      ...request,
      review: request.review ? reviewView(request.review) : null,
    })),
    pagination: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) },
  };
}

export async function decideModerationRequest(adminId: string, requestId: string, decision: "APPROVED" | "REJECTED", reason?: string) {
  return prisma.$transaction(async (tx) => {
    const request = await tx.reviewModerationRequest.findUnique({
      where: { id: requestId },
      include: { review: true },
    });
    if (!request) fail(404, "MODERATION_REQUEST_NOT_FOUND", "Moderation request not found.");
    if (request.status !== "PENDING") fail(409, "MODERATION_REQUEST_ALREADY_DECIDED", "This moderation request has already been decided.");
    const updateRequest = await tx.reviewModerationRequest.updateMany({
      where: { id: requestId, status: "PENDING" },
      data: { status: decision, decisionReason: cleanText(reason), reviewedById: adminId, reviewedAt: new Date() },
    });
    if (!updateRequest.count) fail(409, "MODERATION_REQUEST_ALREADY_DECIDED", "This moderation request has already been decided.");

    const review = request.review;
    if (decision === "APPROVED") {
      if (review.status === "DELETED") fail(409, "REVIEW_DELETED", "Deleted reviews cannot be moderated.");
      const updated = await tx.review.updateMany({
        where: { id: review.id, status: review.status, visibility: review.visibility },
        data: {
          status: "HIDDEN",
          visibility: "PRIVATE",
          moderationReason: request.reason,
          moderationNotes: request.description,
          moderatedBy: adminId,
          moderatedAt: new Date(),
        },
      });
      if (!updated.count) fail(409, "REVIEW_MODIFICATION_CONFLICT", "The review changed while the request was being decided.");
      await tx.reviewModerationLog.create({
        data: {
          reviewId: review.id,
          adminId,
          action: "MODERATION_REQUEST_APPROVED",
          previousStatus: review.status,
          newStatus: "HIDDEN",
          previousVisibility: review.visibility,
          newVisibility: "PRIVATE",
          reason: reason ?? request.reason,
        },
      });
    } else {
      await tx.reviewModerationLog.create({
        data: {
          reviewId: review.id,
          adminId,
          action: "MODERATION_REQUEST_REJECTED",
          previousStatus: review.status,
          newStatus: review.status,
          previousVisibility: review.visibility,
          newVisibility: review.visibility,
          reason: cleanText(reason) ?? request.reason,
        },
      });
    }
    return tx.reviewModerationRequest.findUnique({
      where: { id: requestId },
      include: {
        salon: { select: { id: true, name: true } },
        requestedBy: { select: { id: true, firstName: true, lastName: true } },
        reviewedBy: { select: { id: true, firstName: true, lastName: true } },
        review: { select: { id: true, rating: true, comment: true, status: true, visibility: true } },
      },
    });
  });
}
