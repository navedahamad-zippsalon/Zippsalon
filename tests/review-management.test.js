const test = require("node:test");
const assert = require("node:assert/strict");
const { Prisma } = require("@prisma/client");
const { prisma } = require("../dist/infrastructure/database/prisma");
const reviewService = require("../dist/modules/reviews/review-management.service");
const {
  adminReviewListQuerySchema,
  customerReviewCreateSchema,
  customerReviewUpdateSchema,
  publicReviewListQuerySchema,
  reviewModerationRequestSchema,
} = require("../dist/modules/reviews/review-management.validation");
const commerce = require("../dist/modules/customer/customer-commerce.service");

const customerId = "6ba7b810-9dad-11d1-80b4-00c04fd430c8";
const bookingId = "6ba7b811-9dad-11d1-80b4-00c04fd430c8";
const salonId = "6ba7b812-9dad-11d1-80b4-00c04fd430c8";
const reviewId = "6ba7b813-9dad-11d1-80b4-00c04fd430c8";
const adminId = "6ba7b814-9dad-11d1-80b4-00c04fd430c8";

function mockMethod(t, target, key, implementation) {
  const original = target[key];
  target[key] = implementation;
  t.after(() => {
    target[key] = original;
  });
}

test("customer review validation distinguishes salon and service reviews and requires ratings", () => {
  assert.deepEqual(customerReviewCreateSchema.parse({ bookingId, rating: 5, reviewText: "" }), {
    bookingId,
    reviewType: "SALON",
    rating: 5,
    reviewText: "",
  });
  assert.equal(customerReviewCreateSchema.parse({ bookingId, rating: 4 }).reviewText, undefined);
  assert.throws(() => customerReviewCreateSchema.parse({ bookingId, rating: 5, reviewType: "SERVICE" }));
  assert.equal(customerReviewCreateSchema.parse({
    bookingId,
    rating: 5,
    reviewType: "SERVICE",
    bookingServiceId: bookingId,
    serviceId: salonId,
  }).reviewType, "SERVICE");
  assert.throws(() => customerReviewCreateSchema.parse({ bookingId, rating: 5, customerId: adminId }));
  assert.equal(customerReviewUpdateSchema.parse({ reviewText: "" }).reviewText, "");
  assert.throws(() => customerReviewCreateSchema.parse({ bookingId, rating: 0 }));
  assert.throws(() => customerReviewCreateSchema.parse({ bookingId }));
  assert.throws(() => adminReviewListQuerySchema.parse({ page: 1, limit: 101 }));
  assert.deepEqual(adminReviewListQuerySchema.parse({
    customerName: "Ada Lovelace",
    customerMobile: "98765",
    salonName: "Glow",
    serviceName: "Haircut",
  }), {
    page: 1,
    limit: 20,
    sortBy: "createdAt",
    sortOrder: "desc",
    customerName: "Ada Lovelace",
    customerMobile: "98765",
    salonName: "Glow",
    serviceName: "Haircut",
  });
  assert.equal(publicReviewListQuerySchema.parse({ page: "2", limit: "10", rating: "5" }).rating, 5);
  assert.throws(() => publicReviewListQuerySchema.parse({ rating: 6 }));
  assert.throws(() => reviewModerationRequestSchema.parse({ reason: "" }));
});

test("admin review field filters compose instead of replacing one another", async (t) => {
  let where;
  mockMethod(t, prisma.review, "findMany", async (args) => {
    where = args.where;
    return [];
  });
  mockMethod(t, prisma.review, "count", async () => 0);

  await reviewService.listAdminReviews({
    page: 1,
    limit: 20,
    sortBy: "createdAt",
    sortOrder: "desc",
    customerName: "Ada Lovelace",
    customerMobile: "98765",
    salonName: "Glow",
    serviceName: "Haircut",
  });

  assert.equal(where.AND.length, 4);
  assert.equal(where.AND[0].customer.AND.length, 2);
  assert.equal(where.AND[1].customer.phone.contains, "98765");
  assert.equal(where.AND[2].salon.name.contains, "Glow");
  assert.equal(where.AND[3].OR.length, 2);
  assert.deepEqual(where.status, { not: "DELETED" });
});

test("admin review service options return searchable, salon-scoped service choices", async (t) => {
  let findManyArgs;
  let countWhere;
  mockMethod(t, prisma.service, "findMany", async (args) => {
    findManyArgs = args;
    return [{ id: reviewId, name: "Haircut", salonId }];
  });
  mockMethod(t, prisma.service, "count", async ({ where }) => {
    countWhere = where;
    return 1;
  });

  const result = await reviewService.listAdminReviewServices({
    page: 2,
    limit: 10,
    search: "Hair",
    salonId,
  });

  assert.deepEqual(findManyArgs.where, {
    salonId,
    name: { contains: "Hair", mode: "insensitive" },
  });
  assert.equal(findManyArgs.skip, 10);
  assert.equal(findManyArgs.take, 10);
  assert.deepEqual(countWhere, findManyArgs.where);
  assert.deepEqual(result.data, [{ id: reviewId, name: "Haircut", salonId }]);
  assert.deepEqual(result.pagination, { page: 2, limit: 10, total: 1, totalPages: 1 });
});

test("customer can publish an overall salon rating without written text", async (t) => {
  let created;
  const tx = {
    booking: {
      findFirst: async ({ where }) => ({
        id: bookingId,
        customerId,
        salonId,
        branchId: null,
        staffId: null,
        status: "DONE",
        payments: [{ id: "paid-payment" }],
        billingInvoice: null,
        services: [],
      }),
    },
    review: {
      create: async ({ data }) => {
        created = data;
        return { id: reviewId, ...data, comment: data.comment ?? null };
      },
    },
  };
  mockMethod(t, prisma, "$transaction", (callback) => callback(tx));

  const review = await reviewService.createCustomerReview(customerId, {
    bookingId,
    salonId,
    rating: 5,
    reviewText: "",
  });
  assert.equal(created.customerId, customerId);
  assert.equal(created.comment, null);
  assert.equal(created.reviewType, "SALON");
  assert.equal(created.status, "PUBLISHED");
  assert.equal(created.visibility, "PUBLIC");
  assert.equal(review.reviewText, null);
});

test("review creation rejects another customer's booking and maps duplicate booking reviews to conflict", async (t) => {
  let booking = null;
  let createDuplicate = false;
  const tx = {
    booking: { findFirst: async () => booking },
    review: {
      create: async ({ data }) => {
        if (createDuplicate) {
          throw new Prisma.PrismaClientKnownRequestError("duplicate key", {
            code: "P2002",
            clientVersion: "test",
          });
        }
        return { id: reviewId, ...data, comment: data.comment ?? null };
      },
    },
  };
  mockMethod(t, prisma, "$transaction", (callback) => callback(tx));
  await assert.rejects(
    reviewService.createCustomerReview(customerId, { bookingId, rating: 5 }),
    (error) => error.status === 404 && error.code === "REVIEW_BOOKING_NOT_FOUND",
  );
  booking = {
    id: bookingId,
    customerId,
    salonId,
    branchId: null,
    staffId: null,
    status: "DONE",
    payments: [{ id: "paid-payment" }],
    billingInvoice: null,
    services: [],
  };

  createDuplicate = true;
  await assert.rejects(
    reviewService.createCustomerReview(customerId, { bookingId, rating: 5 }),
    (error) => error.status === 409 && error.code === "REVIEW_ALREADY_EXISTS",
  );
});

test("service reviews are restricted to services present in the selected booking service", async (t) => {
  let created;
  const tx = {
    booking: {
      findFirst: async () => ({
        id: bookingId,
        customerId,
        salonId,
        branchId: null,
        staffId: null,
        status: "DONE",
        payments: [{ id: "paid-payment" }],
        billingInvoice: null,
        services: [{
          id: reviewId,
          staffId: null,
          service: { id: salonId, name: "Haircut", salonId },
          combo: null,
        }],
      }),
    },
    review: {
      create: async ({ data }) => {
        created = data;
        return { id: "service-review", ...data, comment: data.comment ?? null };
      },
    },
  };
  mockMethod(t, prisma, "$transaction", (callback) => callback(tx));

  await reviewService.createCustomerReview(customerId, {
    bookingId,
    reviewType: "SERVICE",
    bookingServiceId: reviewId,
    serviceId: salonId,
    rating: 4,
  });
  assert.equal(created.reviewType, "SERVICE");
  assert.equal(created.bookingServiceId, reviewId);
  assert.equal(created.serviceId, salonId);

  await assert.rejects(
    reviewService.createCustomerReview(customerId, {
      bookingId,
      reviewType: "SERVICE",
      bookingServiceId: reviewId,
      serviceId: adminId,
      rating: 4,
    }),
    (error) => error.code === "REVIEW_SERVICE_NOT_IN_BOOKING",
  );
});

test("booking review status separates salon and individual service reviews", async (t) => {
  mockMethod(t, prisma.booking, "findFirst", async () => ({
    id: bookingId,
    customerId,
    status: "DONE",
    payments: [{ id: "paid-payment" }],
    billingInvoice: null,
    services: [{ id: reviewId, name: "Haircut", service: { id: salonId, name: "Haircut" }, combo: null }],
  }));
  mockMethod(t, prisma.review, "findMany", async () => [
    { id: "salon-review", reviewType: "SALON", bookingServiceId: null, serviceId: null, rating: 5, status: "PUBLISHED", createdAt: new Date() },
    { id: "service-review", reviewType: "SERVICE", bookingServiceId: reviewId, serviceId: salonId, rating: 4, status: "PUBLISHED", createdAt: new Date() },
  ]);
  const result = await reviewService.getBookingReviews(customerId, bookingId);
  assert.equal(result.eligibleToReview, true);
  assert.equal(result.salonReview.id, "salon-review");
  assert.equal(result.services[0].reviewed, true);
  assert.equal(result.services[0].review.id, "service-review");
});

test("review eligibility requires completed payment or an issued invoice and excludes cancelled bookings", async (t) => {
  const serviceRows = Array.from({ length: 5 }, (_, index) => ({
    id: `booking-service-${index}`,
    name: `Service ${index}`,
    service: { id: `service-${index}`, name: `Service ${index}`, images: [] },
    combo: null,
  }));
  let bookingState;
  mockMethod(t, prisma.booking, "findFirst", async ({ where, select }) => {
    assert.deepEqual(where, { id: bookingId });
    assert.equal(select.payments.where.status, "COMPLETED");
    return { id: bookingId, customerId, salonId, status: bookingState.status,
      bookingNumber: null, bookingDate: new Date(), salon: null,
      payments: bookingState.payments.filter((payment) => payment.status === "COMPLETED"),
      billingInvoice: bookingState.billingInvoice, services: serviceRows };
  });
  mockMethod(t, prisma.review, "findMany", async () => []);

  bookingState = {
    status: "CONFIRMED",
    payments: [{ status: "PENDING" }, { status: "FAILED" }],
    billingInvoice: null,
  };
  let result = await reviewService.getBookingReviewEligibility(customerId, bookingId);
  assert.equal(result.eligible, false);
  assert.equal(result.reason, "PAYMENT_OR_BILL_REQUIRED");

  bookingState = {
    status: "CONFIRMED",
    payments: [{ status: "PENDING" }],
    billingInvoice: { status: "DRAFT" },
  };
  result = await reviewService.getBookingReviewEligibility(customerId, bookingId);
  assert.equal(result.eligible, false);

  bookingState = {
    status: "CONFIRMED",
    payments: [],
    billingInvoice: { status: "DRAFT", paymentStatus: "PAID" },
  };
  result = await reviewService.getBookingReviewEligibility(customerId, bookingId);
  assert.equal(result.eligible, true);
  assert.equal(result.reason, "PAYMENT_COMPLETED");

  bookingState = {
    status: "IN_PROGRESS",
    payments: [{ status: "PENDING" }],
    billingInvoice: { status: "ISSUED" },
  };
  result = await reviewService.getBookingReviewEligibility(customerId, bookingId);
  assert.equal(result.eligible, true);
  assert.equal(result.reason, "BILL_GENERATED");
  assert.equal(result.salonReview.eligible, true);
  assert.equal(result.salonReview.submitted, false);
  assert.equal(result.serviceReviews.length, 5);
  assert.ok(result.serviceReviews.every((service) => service.eligible && !service.submitted));

  bookingState = {
    status: "CONFIRMED",
    payments: [{ id: "paid", status: "COMPLETED" }],
    billingInvoice: null,
  };
  result = await reviewService.getBookingReviewEligibility(customerId, bookingId);
  assert.equal(result.eligible, true);
  assert.equal(result.reason, "PAYMENT_COMPLETED");

  bookingState = { status: "CONFIRMED", payments: [{ status: "FAILED" }], billingInvoice: null };
  result = await reviewService.getBookingReviewEligibility(customerId, bookingId);
  assert.equal(result.eligible, false);

  bookingState = {
    status: "CANCELLED",
    payments: [{ id: "paid", status: "COMPLETED" }],
    billingInvoice: { status: "ISSUED" },
  };
  result = await reviewService.getBookingReviewEligibility(customerId, bookingId);
  assert.equal(result.eligible, false);
  assert.equal(result.reason, "BOOKING_CANCELLED");
});

test("review submission rejects unpaid, cancelled, and another customer's bookings", async (t) => {
  let bookingState = {
    id: bookingId,
    customerId,
    salonId,
    status: "CONFIRMED",
    payments: [],
    billingInvoice: null,
    services: [],
  };
  let createCalled = false;
  const tx = {
    booking: { findFirst: async () => bookingState },
    review: { create: async () => { createCalled = true; return {}; } },
  };
  mockMethod(t, prisma, "$transaction", (callback) => callback(tx));

  await assert.rejects(
    reviewService.createCustomerReview(customerId, { bookingId, rating: 5 }),
    (error) => error.status === 422 && error.code === "REVIEW_NOT_AVAILABLE_UNTIL_PAYMENT_OR_BILL",
  );
  assert.equal(createCalled, false);

  bookingState = { ...bookingState, customerId: adminId, payments: [{ id: "paid" }] };
  await assert.rejects(
    reviewService.createCustomerReview(customerId, { bookingId, rating: 5 }),
    (error) => error.status === 403 && error.code === "REVIEW_BOOKING_FORBIDDEN",
  );

  bookingState = { ...bookingState, customerId, status: "CANCELLED", billingInvoice: { status: "ISSUED" } };
  await assert.rejects(
    reviewService.createCustomerReview(customerId, { bookingId, rating: 5 }),
    (error) => error.status === 422 && error.code === "REVIEW_BOOKING_CANCELLED",
  );
});

test("public salon summaries aggregate salon and service ratings independently", async (t) => {
  const aggregateQueries = [];
  const groupQueries = [];
  mockMethod(t, prisma.salon, "findFirst", async () => ({ id: salonId }));
  mockMethod(t, prisma.review, "findMany", async ({ where }) => {
    assert.equal(where.status.in.includes("PUBLISHED"), true);
    assert.equal(where.visibility, "PUBLIC");
    return [{
      id: reviewId,
      rating: 5,
      comment: "Good",
      reviewType: "SALON",
      createdAt: new Date(),
      service: null,
      staff: null,
    }];
  });
  mockMethod(t, prisma.review, "count", async () => 1);
  mockMethod(t, prisma.review, "aggregate", async ({ where }) => {
    aggregateQueries.push(where);
    return { _avg: { rating: 4.5 }, _count: { _all: 2 } };
  });
  mockMethod(t, prisma.review, "groupBy", async ({ by, where }) => {
    groupQueries.push({ by, where });
    return by[0] === "rating"
      ? [{ rating: 5, _count: { _all: 2 } }]
      : [{ serviceId: salonId, _avg: { rating: 3 }, _count: { _all: 4 } }];
  });
  mockMethod(t, prisma.service, "findMany", async () => [{ id: salonId, name: "Haircut" }]);

  const result = await reviewService.getPublicSalonReviews(salonId, { page: 1, limit: 20 });
  assert.equal(aggregateQueries[0].reviewType, "SALON");
  assert.equal(groupQueries[0].where.reviewType, "SALON");
  assert.equal(groupQueries[1].where.reviewType, "SERVICE");
  assert.equal(result.summary.averageSalonRating, 4.5);
  assert.equal(result.summary.serviceRatings[0].averageRating, 3);
  assert.equal(result.summary.serviceRatings[0].totalReviews, 4);
});

test("public service reviews include published entries and return service-only rating totals", async (t) => {
  let reviewQuery;
  mockMethod(t, prisma.service, "findFirst", async () => ({ id: salonId, name: "Haircut", salonId }));
  mockMethod(t, prisma.review, "findMany", async ({ where }) => {
    reviewQuery = where;
    return [{
      id: reviewId,
      rating: 5,
      comment: "Excellent",
      createdAt: new Date(),
      salon: { id: salonId, name: "Salon" },
      staff: null,
    }];
  });
  mockMethod(t, prisma.review, "count", async () => 1);
  mockMethod(t, prisma.review, "aggregate", async () => ({
    _avg: { rating: 5 },
    _count: { _all: 1 },
  }));
  mockMethod(t, prisma.review, "groupBy", async () => [
    { rating: 5, _count: { _all: 1 } },
  ]);

  const result = await reviewService.getPublicServiceReviews(salonId, { page: 1, limit: 20 });
  assert.equal(reviewQuery.reviewType, "SERVICE");
  assert.deepEqual(reviewQuery.status.in, ["APPROVED", "PUBLISHED"]);
  assert.equal(reviewQuery.visibility, "PUBLIC");
  assert.equal(result.summary.averageRating, 5);
  assert.equal(result.summary.totalReviews, 1);
});

test("admin deletion soft-deletes and records the moderation transition", async (t) => {
  const state = {
    id: reviewId,
    customerId,
    bookingId,
    salonId,
    rating: 2,
    comment: "Review to remove",
    status: "PUBLISHED",
    visibility: "PUBLIC",
  };
  const logs = [];
  const tx = {
    review: {
      findUnique: async () => ({ ...state }),
      updateMany: async ({ data }) => {
        Object.assign(state, data);
        return { count: 1 };
      },
    },
    reviewModerationLog: {
      create: async ({ data }) => logs.push(data),
    },
  };
  mockMethod(t, prisma, "$transaction", (callback) => callback(tx));

  const result = await reviewService.deleteAdminReview(adminId, reviewId, { reason: "Policy violation" });
  assert.equal(state.status, "DELETED");
  assert.equal(state.visibility, "PRIVATE");
  assert.equal(logs[0].action, "DELETE");
  assert.equal(logs[0].previousStatus, "PUBLISHED");
  assert.equal(logs[0].newStatus, "DELETED");
  assert.equal(result.status, "DELETED");
});

test("customer review reads omit private moderation details", async (t) => {
  mockMethod(t, prisma.review, "findFirst", async () => ({
    id: reviewId,
    customerId,
    salonId,
    bookingId,
    rating: 4,
    comment: null,
    status: "PENDING",
    visibility: "PUBLIC",
    moderationReason: "private reason",
    moderationNotes: "private notes",
    moderationRequestedBy: adminId,
    moderationRequestedAt: new Date(),
    moderatedBy: adminId,
    moderatedAt: new Date(),
  }));
  const review = await reviewService.getCustomerReview(customerId, reviewId);
  assert.equal(review.reviewText, null);
  assert.equal("moderationNotes" in review, false);
  assert.equal("moderatedBy" in review, false);
});

test("editing a published review keeps it public without blocking resubmission", async (t) => {
  const state = {
    id: reviewId,
    customerId,
    salonId,
    bookingId,
    rating: 5,
    comment: "Old text",
    status: "APPROVED",
    visibility: "PUBLIC",
    moderationReason: "previous reason",
    moderationNotes: "previous notes",
    moderatedBy: adminId,
    moderatedAt: new Date(),
  };
  const tx = {
    review: {
      findFirst: async () => ({ status: state.status, visibility: state.visibility }),
      updateMany: async ({ data }) => {
        Object.assign(state, data);
        return { count: 1 };
      },
      findUnique: async () => ({ ...state, salon: { id: salonId, name: "Salon" }, booking: { id: bookingId, bookingNumber: null } }),
    },
  };
  mockMethod(t, prisma, "$transaction", (callback) => callback(tx));

  const review = await reviewService.updateCustomerReview(customerId, reviewId, { reviewText: "New text" });
  assert.equal(review.reviewText, "New text");
  assert.equal(state.status, "PUBLISHED");
  assert.equal(state.visibility, "PUBLIC");
  assert.equal(state.moderationNotes, null);
});

test("hiding a review atomically removes public visibility and records the admin transition", async (t) => {
  const state = {
    id: reviewId,
    customerId,
    salonId,
    bookingId,
    rating: 3,
    comment: "Not appropriate",
    status: "APPROVED",
    visibility: "PUBLIC",
    moderationReason: null,
    moderationNotes: null,
  };
  const logs = [];
  const tx = {
    review: {
      findUnique: async () => ({ ...state }),
      updateMany: async ({ data }) => {
        Object.assign(state, data);
        return { count: 1 };
      },
    },
    reviewModerationLog: {
      create: async ({ data }) => {
        logs.push(data);
        return data;
      },
    },
  };
  mockMethod(t, prisma, "$transaction", (callback) => callback(tx));

  const review = await reviewService.moderateReview(adminId, reviewId, "HIDE", { reason: "Policy review" });
  assert.equal(state.status, "HIDDEN");
  assert.equal(state.visibility, "PRIVATE");
  assert.equal(review.status, "HIDDEN");
  assert.equal(logs.length, 1);
  assert.equal(logs[0].adminId, adminId);
  assert.equal(logs[0].previousStatus, "APPROVED");
  assert.equal(logs[0].newStatus, "HIDDEN");
  assert.equal(logs[0].reason, "Policy review");

  const restored = await reviewService.moderateReview(adminId, reviewId, "RESTORE", { reason: "Issue resolved" });
  assert.equal(state.status, "PUBLISHED");
  assert.equal(state.visibility, "PUBLIC");
  assert.equal(restored.status, "PUBLISHED");
  assert.equal(logs[1].previousStatus, "HIDDEN");
  assert.equal(logs[1].newStatus, "PUBLISHED");
});

test("public salon reviews query only approved public entries and exclude customer identity", async (t) => {
  let query;
  mockMethod(t, prisma.review, "findMany", async (args) => {
    query = args;
    return [{
      id: reviewId,
      rating: 5,
      comment: "Great service",
      createdAt: new Date(),
      staff: null,
    }];
  });
  const reviews = await commerce.reviewsForSalon(salonId);
  assert.deepEqual(query.where.status.in, ["APPROVED", "PUBLISHED"]);
  assert.equal(query.where.reviewType, "SALON");
  assert.equal(query.where.visibility, "PUBLIC");
  assert.equal("customer" in query.select, false);
  assert.equal("customerId" in reviews[0], false);
  assert.equal(reviews[0].reviewText, "Great service");
});
