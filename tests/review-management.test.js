const test = require("node:test");
const assert = require("node:assert/strict");
const { Prisma } = require("@prisma/client");
const { prisma } = require("../dist/infrastructure/database/prisma");
const reviewService = require("../dist/modules/reviews/review-management.service");
const {
  adminReviewListQuerySchema,
  customerReviewCreateSchema,
  customerReviewUpdateSchema,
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

test("customer review validation requires a rating from one to five but allows absent or empty written text", () => {
  assert.deepEqual(customerReviewCreateSchema.parse({ bookingId, rating: 5, reviewText: "" }), {
    bookingId,
    rating: 5,
    reviewText: "",
  });
  assert.equal(customerReviewCreateSchema.parse({ bookingId, rating: 4 }).reviewText, undefined);
  assert.equal(customerReviewUpdateSchema.parse({ reviewText: "" }).reviewText, "");
  assert.throws(() => customerReviewCreateSchema.parse({ bookingId, rating: 0 }));
  assert.throws(() => customerReviewCreateSchema.parse({ bookingId }));
  assert.throws(() => adminReviewListQuerySchema.parse({ page: 1, limit: 101 }));
  assert.throws(() => reviewModerationRequestSchema.parse({ reason: "" }));
});

test("customer can submit a rating without text and the review awaits moderation", async (t) => {
  let created;
  mockMethod(t, prisma.booking, "findFirst", async ({ where }) => ({
    id: bookingId,
    customerId: where.customerId,
    salonId,
    branchId: null,
    staffId: null,
    status: "DONE",
  }));
  mockMethod(t, prisma.review, "create", async ({ data }) => {
    created = data;
    return { id: reviewId, ...data, comment: data.comment ?? null };
  });

  const review = await reviewService.createCustomerReview(customerId, {
    bookingId,
    salonId,
    rating: 5,
    reviewText: "",
  });
  assert.equal(created.customerId, customerId);
  assert.equal(created.comment, null);
  assert.equal(created.status, "PENDING");
  assert.equal(review.reviewText, null);
});

test("review creation rejects another customer's booking and maps duplicate booking reviews to conflict", async (t) => {
  let booking = null;
  let createDuplicate = false;
  mockMethod(t, prisma.booking, "findFirst", async () => booking);
  mockMethod(t, prisma.review, "create", async ({ data }) => {
    if (createDuplicate) {
      throw new Prisma.PrismaClientKnownRequestError("duplicate key", {
        code: "P2002",
        clientVersion: "test",
      });
    }
    return { id: reviewId, ...data, comment: data.comment ?? null };
  });
  await assert.rejects(
    reviewService.createCustomerReview(customerId, { bookingId, rating: 5 }),
    (error) => error.status === 404 && error.code === "REVIEW_BOOKING_NOT_FOUND",
  );

  booking = {
    id: bookingId,
    salonId,
    branchId: null,
    staffId: null,
    status: "DONE",
  };
  createDuplicate = true;
  await assert.rejects(
    reviewService.createCustomerReview(customerId, { bookingId, rating: 5 }),
    (error) => error.status === 409 && error.code === "REVIEW_ALREADY_EXISTS",
  );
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

test("editing an approved review sends the new content back to moderation", async (t) => {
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
  assert.equal(state.status, "PENDING");
  assert.equal(state.visibility, "PRIVATE");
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
  assert.equal(query.where.status, "APPROVED");
  assert.equal(query.where.visibility, "PUBLIC");
  assert.equal("customer" in query.select, false);
  assert.equal("customerId" in reviews[0], false);
  assert.equal(reviews[0].reviewText, "Great service");
});
