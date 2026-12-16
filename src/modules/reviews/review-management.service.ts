import { Prisma } from "@prisma/client";
import { prisma } from "../../infrastructure/database/prisma";

type ReviewInput = {
  bookingId: string;
  salonId?: string;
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

const reviewAdminInclude = {
  salon: { select: { id: true, name: true, parentId: true, ownerId: true } },
  customer: { select: { id: true, firstName: true, lastName: true, email: true, phone: true, countryCode: true } },
  booking: { select: { id: true, bookingNumber: true, bookingDate: true, status: true } },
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
  const booking = await prisma.booking.findFirst({
    where: { id: input.bookingId, customerId },
    select: { id: true, salonId: true, branchId: true, staffId: true, status: true },
  });
  if (!booking) fail(404, "REVIEW_BOOKING_NOT_FOUND", "Booking not found or not owned by the customer.");
  if (booking.status !== "DONE") fail(409, "REVIEW_BOOKING_INCOMPLETE", "Only completed bookings can be reviewed.");
  if (input.salonId && input.salonId !== booking.salonId) {
    fail(400, "REVIEW_SALON_MISMATCH", "The salon does not match the booking.");
  }
  if (input.staffId && input.staffId !== booking.staffId) {
    fail(400, "REVIEW_STAFF_MISMATCH", "The staff member was not part of this booking.");
  }

  try {
    const review = await prisma.review.create({
      data: {
        customerId,
        bookingId: booking.id,
        salonId: booking.salonId,
        branchId: booking.branchId,
        staffId: input.staffId ?? booking.staffId,
        rating: input.rating,
        comment: cleanText(input.reviewText ?? input.comment),
        status: "PENDING",
        visibility: "PUBLIC",
      },
    });
    return customerReviewView(review);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      fail(409, "REVIEW_ALREADY_EXISTS", "A review has already been submitted for this booking.");
    }
    throw error;
  }
}

export async function listCustomerReviews(customerId: string, query: { page: number; limit: number; salonId?: string }) {
  const where = {
    customerId,
    status: { not: "DELETED" as const },
    ...(query.salonId ? { salonId: query.salonId } : {}),
  };
  const [reviews, total] = await Promise.all([
    prisma.review.findMany({
      where,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      orderBy: { createdAt: "desc" },
      include: { salon: { select: { id: true, name: true } }, booking: { select: { id: true, bookingNumber: true } } },
    }),
    prisma.review.count({ where }),
  ]);
  return {
    data: reviews.map(customerReviewView),
    pagination: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) },
  };
}

export async function getCustomerReview(customerId: string, reviewId: string) {
  const review = await prisma.review.findFirst({
    where: { id: reviewId, customerId, status: { not: "DELETED" } },
    include: { salon: { select: { id: true, name: true } }, booking: { select: { id: true, bookingNumber: true } } },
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
    const requiresModeration = current.status === "APPROVED";
    const result = await tx.review.updateMany({
      where: { id: reviewId, customerId, status: current.status, visibility: current.visibility },
      data: {
        ...updateData,
        ...(requiresModeration ? {
          status: "PENDING" as const,
          visibility: "PRIVATE" as const,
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
      include: { salon: { select: { id: true, name: true } }, booking: { select: { id: true, bookingNumber: true } } },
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
  salonId?: string;
  rating?: number;
  status?: "PENDING" | "APPROVED" | "PUBLISHED" | "HIDDEN" | "REJECTED" | "DELETED";
  visibility?: "PUBLIC" | "PRIVATE";
  startDate?: string;
  endDate?: string;
  sortBy: "createdAt" | "rating" | "status";
  sortOrder: "asc" | "desc";
}) {
  const search = query.search?.trim();
  const where: Prisma.ReviewWhereInput = {
    ...(query.salonId ? { salonId: query.salonId } : {}),
    ...(query.rating ? { rating: query.rating } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.visibility ? { visibility: query.visibility } : {}),
    ...(query.startDate || query.endDate ? {
      createdAt: {
        ...(query.startDate ? { gte: parseDateBound(query.startDate) } : {}),
        ...(query.endDate ? { lte: parseDateBound(query.endDate, true) } : {}),
      },
    } : {}),
    ...(search ? {
      OR: [
        { salon: { name: { contains: search, mode: "insensitive" } } },
        { customer: { firstName: { contains: search, mode: "insensitive" } } },
        { customer: { lastName: { contains: search, mode: "insensitive" } } },
        { customer: { email: { contains: search, mode: "insensitive" } } },
        { customer: { phone: { contains: search } } },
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

type ReviewAction = "APPROVE" | "HIDE" | "REJECT" | "RESTORE" | "SET_VISIBILITY";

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
      status = "APPROVED";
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
      status = "APPROVED";
      visibility = "PUBLIC";
    } else {
      if (!input.visibility) fail(400, "VISIBILITY_REQUIRED", "A visibility value is required.");
      if (input.visibility === "PUBLIC" && current.status !== "APPROVED") {
        fail(409, "REVIEW_NOT_APPROVED", "Only approved reviews can be made public.");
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
        action,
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
    where: { salonId: { in: salonIds }, status: { not: "DELETED" } },
    _count: { _all: true },
    _avg: { rating: true },
  }) : [];
  const data = salons.map((salon) => {
    const rows = groups.filter((row) => row.salonId === salon.id);
    const approvedPublic = rows.filter((row) => row.status === "APPROVED" && row.visibility === "PUBLIC");
    const approvedCount = approvedPublic.reduce((totalCount, row) => totalCount + row._count._all, 0);
    const ratingTotal = approvedPublic.reduce((totalRating, row) => totalRating + Number(row._avg.rating ?? 0) * row._count._all, 0);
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

export async function getAdminReviewSummary(salonId?: string) {
  const where: Prisma.ReviewWhereInput = { ...(salonId ? { salonId } : {}), status: { not: "DELETED" } };
  const publicWhere: Prisma.ReviewWhereInput = {
    ...(salonId ? { salonId } : {}),
    status: "APPROVED",
    visibility: "PUBLIC",
  };
  const [totalReviews, ratingSummary, ratingCounts, statusCounts, moderationRequestsPending] = await Promise.all([
    prisma.review.count({ where }),
    prisma.review.aggregate({ where: publicWhere, _avg: { rating: true }, _count: { _all: true } }),
    prisma.review.groupBy({ by: ["rating"], where, _count: { _all: true } }),
    prisma.review.groupBy({ by: ["status"], where, _count: { _all: true } }),
    prisma.reviewModerationRequest.count({ where: { ...(salonId ? { salonId } : {}), status: "PENDING" } }),
  ]);
  const ratings = Object.fromEntries([1, 2, 3, 4, 5].map((rating) => [
    `${rating}StarReviews`,
    ratingCounts.find((row) => row.rating === rating)?._count._all ?? 0,
  ]));
  const statuses = Object.fromEntries(["PENDING", "APPROVED", "HIDDEN", "REJECTED"].map((status) => [
    `${status.toLowerCase()}Reviews`,
    statusCounts.filter((row) => row.status === status)
      .reduce((count, row) => count + row._count._all, 0),
  ]));
  return {
    totalReviews,
    averageRating: ratingSummary._avg.rating,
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
