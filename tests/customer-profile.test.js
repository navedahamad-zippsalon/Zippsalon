const test = require("node:test");
const assert = require("node:assert/strict");
const { Gender } = require("@prisma/client");
const { getMissingCustomerProfileFields } = require("../dist/modules/customer/customer-profile.service");
const { swaggerSpec } = require("../dist/config/swagger");
const { customerService, customerVisitProfile } = require("../dist/modules/customer/customer.service");
const { prisma } = require("../dist/infrastructure/database/prisma");

const completeProfile = {
  firstName: "Asha",
  lastName: "Sharma",
  dob: new Date("1990-04-15T00:00:00.000Z"),
  gender: Gender.FEMALE,
  passwordConfigured: true,
  customerAddresses: [{
    addressLine1: "12 Example Road",
    city: "Pune",
    state: "Maharashtra",
    country: "India",
    postalCode: "411001",
  }],
};

test("a persisted complete customer profile has no missing onboarding fields", () => {
  assert.deepEqual(getMissingCustomerProfileFields(completeProfile), []);
});

test("gender is optional for customer profile completion", () => {
  assert.deepEqual(getMissingCustomerProfileFields({ ...completeProfile, gender: null }), []);
});

test("profile completion rejects invalid dates, names, Indian PINs, and unset passwords", () => {
  const missing = getMissingCustomerProfileFields({
    ...completeProfile,
    firstName: " A ",
    dob: new Date(Date.now() + 24 * 60 * 60 * 1000),
    passwordConfigured: false,
    customerAddresses: [{ ...completeProfile.customerAddresses[0], postalCode: "12345" }],
  });
  assert.deepEqual(missing, ["firstName", "dob", "primaryAddress", "password"]);
});

test("customer detail responses never expose credential fields", async () => {
  const originalBookingFindMany = prisma.booking.findMany;
  const originalSalonCustomerFindMany = prisma.salonCustomer.findMany;
  let salonCustomerQuery;
  prisma.booking.findMany = async () => [];
  prisma.salonCustomer.findMany = async (query) => {
    salonCustomerQuery = query;
    return [{
      salon: { id: "salon-id", name: "Salon" },
      user: {
        id: "customer-id",
        firstName: "Asha",
        lastName: "Sharma",
        phone: "9876543210",
        countryCode: "+91",
        email: "asha@example.test",
        gender: Gender.FEMALE,
        dob: new Date("1990-04-15T00:00:00.000Z"),
        createdAt: new Date("2025-01-01T00:00:00.000Z"),
        password: "must-not-be-returned",
        resetToken: "must-not-be-returned",
      },
    }];
  };
  try {
    const result = await customerService.getCustomerFullDetails("customer-id");
    assert.equal(Object.hasOwn(result.customer, "password"), false);
    assert.equal(Object.hasOwn(result.customer, "resetToken"), false);
    assert.deepEqual(
      Object.keys(salonCustomerQuery.include.user.select).sort(),
      ["countryCode", "createdAt", "dob", "email", "firstName", "gender", "id", "lastName", "phone"],
    );
  } finally {
    prisma.booking.findMany = originalBookingFindMany;
    prisma.salonCustomer.findMany = originalSalonCustomerFindMany;
  }
});

test("customer visit profile derives segment, lifetime metrics, and preferences from booking history", () => {
  const profile = customerVisitProfile([
    {
      status: "DONE",
      bookingDate: new Date("2026-01-01T10:00:00.000Z"),
      totalPaid: 400,
      services: [{ serviceId: "service-1", name: "Haircut" }],
      staffId: "staff-1",
      staff: { user: { firstName: "Riya", lastName: "Singh" } },
    },
    {
      status: "DONE",
      bookingDate: new Date("2026-02-01T10:00:00.000Z"),
      totalPaid: 600,
      services: [{ serviceId: "service-1", name: "Haircut" }],
      staffId: "staff-1",
      staff: { user: { firstName: "Riya", lastName: "Singh" } },
    },
    { status: "CANCELLED", bookingDate: new Date("2026-03-01T10:00:00.000Z"), services: [] },
    { status: "CONFIRMED", bookingDate: new Date("2026-12-12T10:00:00.000Z"), services: [] },
  ], new Date("2026-12-11T00:00:00.000Z"));

  assert.equal(profile.segment, "REPEAT");
  assert.equal(profile.completedVisits, 2);
  assert.equal(profile.cancelled, 1);
  assert.equal(profile.upcoming, 1);
  assert.equal(profile.totalSpent, 1000);
  assert.equal(profile.avgTicket, 500);
  assert.equal(profile.favouriteService.name, "Haircut");
  assert.deepEqual(profile.preferredStaff, { id: "staff-1", name: "Riya Singh" });
});

test("the authenticated initial password API is present in OpenAPI docs", () => {
  const operation = swaggerSpec.paths["/api/v1/customer/auth/setup-password"].post;
  assert.ok(operation);
  assert.deepEqual(operation.requestBody.content["application/json"].schema.required, ["password", "confirmPassword"]);
  assert.deepEqual(operation.security, [{ bearerAuth: [] }]);

  const otpVerification = swaggerSpec.paths["/api/v1/customer/auth/otp/email/verify"].post;
  assert.deepEqual(otpVerification.security, []);
  assert.match(otpVerification.responses["200"].description, /profileCompleted/);
  assert.match(swaggerSpec.paths["/api/v1/customer/me"].get.responses["200"].description, /missingFields/);
});
