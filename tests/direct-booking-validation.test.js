const test = require("node:test");
const assert = require("node:assert/strict");

const {
  directBookingLinkSchema,
  directBookingAvailabilitySchema,
  directBookingCheckCustomerSchema,
  directBookingCreateSchema,
  directBookingVerifyPaymentSchema,
} = require("../dist/modules/direct-booking/direct-booking.validation");

test("direct booking accepts an optional branch and active guest mobile", () => {
  assert.equal(directBookingLinkSchema.parse({ branchId: null, isActive: true }).isActive, true);
  assert.equal(directBookingCheckCustomerSchema.parse({
    mobile: "9876543210",
    salonId: "6ba7b810-9dad-11d1-80b4-00c04fd430c8",
  }).mobile, "9876543210");
});

test("direct booking availability requires date, date-format, and service ids", () => {
  const parsed = directBookingAvailabilitySchema.parse({
    serviceIds: "6ba7b810-9dad-11d1-80b4-00c04fd430c8",
    date: "2026-11-27",
  });
  assert.equal(parsed.date, "2026-11-27");
  assert.equal(directBookingAvailabilitySchema.parse({
    serviceIds: "6ba7b810-9dad-11d1-80b4-00c04fd430c8",
    appointmentDate: "2026-11-27",
  }).appointmentDate, "2026-11-27");
  assert.throws(() => directBookingAvailabilitySchema.parse({ serviceIds: "x", date: "invalid" }));
});

test("direct booking create accepts mobile-only guest and pay-later", () => {
  const parsed = directBookingCreateSchema.parse({
    slug: "abc-salon",
    customer: { mobile: "9876543210" },
    services: [{ serviceId: "6ba7b810-9dad-11d1-80b4-00c04fd430c8" }],
    bookingDate: "2026-11-27",
    startTime: "15:00",
    paymentMethod: "pay_later",
    couponCode: "SAVE10",
  });
  assert.equal(parsed.customer.mobile, "9876543210");
  assert.equal(parsed.paymentMethod, "pay_later");
  assert.equal(parsed.couponCode, "SAVE10");
});

test("direct booking public payment verification requires Razorpay fields", () => {
  assert.throws(() => directBookingVerifyPaymentSchema.parse({ bookingId: "6ba7b810-9dad-11d1-80b4-00c04fd430c8" }));
});
