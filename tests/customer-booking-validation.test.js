const test = require("node:test");
const assert = require("node:assert/strict");

const {
  customerCreateInputSchema,
  customerLookupSchema,
} = require("../dist/validators/customers");
const { createBookingSchema } = require("../dist/validators/bookings");
const { customerBookingCreateSchema, customerBookingCancellationSchema } = require("../dist/validators/bookings");
const { loginSchema } = require("../dist/modules/auth/auth.validation");
const { customerSearchQuerySchema } = require("../dist/modules/billing/billing.validation");
const { resolveSalonCustomer } = require("../dist/modules/customer/customer.service");
const { customerService } = require("../dist/modules/customer/customer.service");
const { customerController } = require("../dist/modules/customer/customer.controller");
const { bookingService } = require("../dist/modules/booking/booking.service");
const { validateFutureBookingDate } = require("../dist/modules/booking/booking.service");
const { bookingController } = require("../dist/modules/booking/booking.controller");

const salonId = "6ba7b810-9dad-11d1-80b4-00c04fd430c8";
const staffId = "6ba7b811-9dad-11d1-80b4-00c04fd430c8";

test("customer lookup requires a valid mobile and salon", () => {
  const parsed = customerLookupSchema.parse({ mobile: "9876543210", salonId });
  assert.equal(parsed.mobile, "9876543210");
  assert.throws(() => customerLookupSchema.parse({ mobile: "123", salonId }));
});

test("login accepts a common email-or-phone identifier and the legacy email field", () => {
  assert.equal(loginSchema.parse({ identifier: "9876543210", password: "Password@123" }).identifier, "9876543210");
  assert.equal(loginSchema.parse({ identifier: "customer@gmail.com", password: "Password@123" }).identifier, "customer@gmail.com");
  assert.equal(loginSchema.parse({ email: "customer@gmail.com", password: "Password@123" }).email, "customer@gmail.com");
  assert.throws(() => loginSchema.parse({ password: "Password@123" }));
});

test("customer booking validation normalizes ANY_AVAILABLE and preserves quantity", () => {
  const parsed = customerBookingCreateSchema.parse({
    salonId,
    bookingDate: "2026-11-26T11:00:00.000Z",
    staffId: "ANY_AVAILABLE",
    items: [{ serviceId: staffId, quantity: 2 }],
  });
  assert.equal(parsed.staffId, undefined);
  assert.equal(parsed.items[0].quantity, 2);
  assert.equal(customerBookingCreateSchema.safeParse({
    salonId,
    bookingDate: "2026-11-26T11:00:00",
    items: [{ serviceId: staffId }],
  }).success, false);
  assert.throws(() => customerBookingCreateSchema.parse({
    salonId,
    bookingDate: "2026-11-26T11:00:00.000Z",
    items: [{ serviceId: staffId, comboId: salonId }],
  }));
});

test("booking date guard rejects invalid and past instants while allowing future creation and rescheduling times", async () => {
  const now = Date.UTC(2026, 11, 1, 10, 0, 0);
  assert.throws(() => validateFutureBookingDate("not-a-date", now), { code: "INVALID_BOOKING_DATE" });
  assert.throws(() => validateFutureBookingDate("2026-12-01T10:00:00", now), { code: "INVALID_BOOKING_DATE" });
  assert.throws(() => validateFutureBookingDate("2026-11-30T10:00:00.000Z", now), { code: "BOOKING_DATE_IN_PAST" });
  assert.throws(() => validateFutureBookingDate("2026-12-01T09:59:59.999Z", now), { code: "BOOKING_DATE_IN_PAST" });
  assert.equal(validateFutureBookingDate("2026-12-01T10:00:00.001Z", now).toISOString(), "2026-12-01T10:00:00.001Z");
  await assert.rejects(
    bookingService.updateBooking(staffId, { bookingDate: "2026-11-30T10:00:00.000Z" }),
    { code: "BOOKING_DATE_IN_PAST" },
  );
  assert.deepEqual(customerBookingCancellationSchema.parse({ reason: "Change of plans" }), { reason: "Change of plans" });
  assert.deepEqual(customerBookingCancellationSchema.parse({}), {});
  assert.equal(customerBookingCancellationSchema.safeParse({ reason: " " }).success, false);
  assert.equal(customerBookingCancellationSchema.safeParse({ reason: "x".repeat(501) }).success, false);
});

test("customer creation accepts mobile-only guests and rejects requests without identity", () => {
  const parsed = customerCreateInputSchema.parse({ salonId, mobile: "9876543210" });
  assert.equal(parsed.firstName, undefined);
  assert.throws(() => customerCreateInputSchema.parse({ salonId }));
});

test("guest booking customer resolution casts the advisory lock's void result before reading it", async () => {
  const rawQueries = [];
  const customer = {
    id: staffId,
    firstName: "Asha",
    lastName: null,
    email: "asha@example.com",
    gender: null,
    address: null,
    dob: null,
  };
  const tx = {
    $queryRaw: async (query) => {
      rawQueries.push(query);
      return query.sql.includes("pg_advisory_xact_lock")
        ? [{ lockResult: "" }]
        : [{ id: customer.id }];
    },
    user: {
      findUniqueOrThrow: async () => customer,
    },
    salonCustomer: {
      upsert: async () => ({ id: "salon-customer", source: "BOOKING", user: customer }),
    },
  };

  const result = await resolveSalonCustomer(tx, salonId, { mobile: "9876543210" });

  assert.equal(result.customer.id, customer.id);
  assert.equal(result.created, false);
  assert.equal(rawQueries.length, 2);
  assert.match(rawQueries[0].sql, /pg_advisory_xact_lock[\s\S]*::text/);
});

test("booking reuses a customer from another salon and creates only the missing salon mapping", async () => {
  const otherSalonId = "6ba7b812-9dad-11d1-80b4-00c04fd430c8";
  const customer = {
    id: staffId,
    firstName: "Asha",
    lastName: "Sharma",
    email: "asha@example.com",
    phone: "9876543210",
    countryCode: "+91",
    gender: null,
    address: null,
    dob: null,
  };
  const rawQueries = [];
  let mappingArgs;
  const tx = {
    $queryRaw: async (query) => {
      rawQueries.push(query);
      return query.sql.includes("pg_advisory_xact_lock")
        ? [{ lockResult: "" }]
        : [{ id: customer.id }];
    },
    user: { findUniqueOrThrow: async () => customer },
    salonCustomer: {
      upsert: async (args) => {
        mappingArgs = args;
        return { id: "new-salon-customer", source: "BOOKING", user: customer };
      },
    },
  };

  const result = await resolveSalonCustomer(
    tx,
    otherSalonId,
    { mobile: "9876543210", countryCode: "+91" },
    undefined,
    { source: "BOOKING" },
  );

  assert.equal(result.customer.id, customer.id);
  assert.equal(result.created, false);
  assert.deepEqual(mappingArgs.where.salonId_userId, { salonId: otherSalonId, userId: customer.id });
  assert.equal(rawQueries.length, 2);
  assert.match(rawQueries[1].sql, /FROM "User" u/);
  assert.match(rawQueries[1].sql, /FROM "SalonCustomer" sc/);
  assert.ok(rawQueries[0].values.some((value) => String(value).startsWith("customer-mobile:")));
});

test("existing customers get a unique salon mapping on first booking", async () => {
  const user = {
    id: staffId,
    firstName: "Asha",
    lastName: null,
    email: "asha@example.com",
    phone: "9876543210",
    countryCode: "+91",
    gender: null,
    address: null,
    dob: null,
  };
  let upsertArgs;
  const tx = {
    user: {
      findUnique: async () => user,
      findUniqueOrThrow: async () => user,
    },
    salon: { findFirst: async () => ({ id: salonId }) },
    salonCustomer: {
      upsert: async (args) => {
        upsertArgs = args;
        return { user };
      },
    },
  };

  const result = await resolveSalonCustomer(tx, salonId, {}, user.id);

  assert.equal(result.customer.id, user.id);
  assert.equal(result.created, false);
  assert.deepEqual(upsertArgs.where.salonId_userId, { salonId, userId: user.id });
  assert.deepEqual(upsertArgs.create, { salonId, userId: user.id });
});

test("booking source is retained on an existing salon-customer relationship", async () => {
  const user = {
    id: staffId,
    firstName: "Asha",
    lastName: null,
    email: "asha@example.com",
    phone: "9876543210",
    countryCode: "+91",
    gender: null,
    address: null,
    dob: null,
  };
  let updateArgs;
  const tx = {
    user: {
      findUnique: async () => user,
      findUniqueOrThrow: async () => user,
    },
    salon: { findFirst: async () => ({ id: salonId }) },
    salonCustomer: {
      upsert: async () => ({ id: "salon-customer", source: null, user }),
      update: async (args) => { updateArgs = args; },
    },
  };

  await resolveSalonCustomer(tx, salonId, {}, user.id, { source: "BOOKING" });

  assert.deepEqual(updateArgs, {
    where: { id: "salon-customer" },
    data: { source: "BOOKING" },
  });
});

test("customer creation sanitizes Prisma errors and returns the request ID", async () => {
  const originalFindOrCreateCustomer = customerService.findOrCreateCustomer;
  let statusCode;
  let responseBody;
  const requestId = "booking-request-test";
  customerService.findOrCreateCustomer = async () => {
    throw Object.assign(new Error("Failed to deserialize column of type 'void'"), { code: "P2010" });
  };
  const req = {
    params: { salonId },
    body: { mobile: "9876543210" },
    user: { userId: staffId, roles: ["VENDOR"] },
    header: (name) => name === "X-Request-ID" ? requestId : undefined,
  };
  const res = {
    getHeader: () => undefined,
    status(code) {
      statusCode = code;
      return this;
    },
    json(body) {
      responseBody = body;
      return this;
    },
  };

  try {
    await customerController.createCustomer(req, res);
  } finally {
    customerService.findOrCreateCustomer = originalFindOrCreateCustomer;
  }

  assert.equal(statusCode, 500);
  assert.equal(responseBody.code, "CUSTOMER_CREATE_FAILED");
  assert.equal(responseBody.message, "Unable to create customer right now.");
  assert.equal(responseBody.requestId, requestId);
  assert.doesNotMatch(responseBody.message, /Prisma|deserialize|P2010/i);
});

test("booking creation sanitizes Prisma errors and returns the request ID", async () => {
  const originalCreateBooking = bookingService.createBooking;
  let statusCode;
  let responseBody;
  const requestId = "booking-request-test";
  bookingService.createBooking = async () => {
    throw Object.assign(new Error("Failed to deserialize column of type 'void'"), { code: "P2010" });
  };
  const req = {
    params: { salonId },
    body: {},
    user: { userId: staffId, roles: ["VENDOR"] },
    header: (name) => name === "X-Request-ID" ? requestId : undefined,
  };
  const res = {
    getHeader: () => undefined,
    status(code) {
      statusCode = code;
      return this;
    },
    json(body) {
      responseBody = body;
      return this;
    },
  };

  try {
    await bookingController.createBooking(req, res);
  } finally {
    bookingService.createBooking = originalCreateBooking;
  }

  assert.equal(statusCode, 500);
  assert.equal(responseBody.code, "BOOKING_CREATE_FAILED");
  assert.equal(responseBody.message, "Unable to save booking right now.");
  assert.equal(responseBody.requestId, requestId);
  assert.doesNotMatch(JSON.stringify(responseBody), /Prisma|deserialize|P2010/i);
});

test("booking constraint conflicts return an actionable safe response", async () => {
  const originalCreateBooking = bookingService.createBooking;
  let statusCode;
  let responseBody;
  bookingService.createBooking = async () => {
    throw Object.assign(new Error("Unique constraint failed on SalonCustomer"), { code: "P2002" });
  };
  const req = {
    params: { salonId },
    body: {},
    user: { userId: staffId, roles: ["VENDOR"] },
    header: () => undefined,
  };
  const res = {
    getHeader: () => undefined,
    status(code) {
      statusCode = code;
      return this;
    },
    json(body) {
      responseBody = body;
      return this;
    },
  };

  try {
    await bookingController.createBooking(req, res);
  } finally {
    bookingService.createBooking = originalCreateBooking;
  }

  assert.equal(statusCode, 409);
  assert.equal(responseBody.code, "BOOKING_CONFLICT");
  assert.match(responseBody.message, /Refresh availability and try again/);
  assert.doesNotMatch(JSON.stringify(responseBody), /Prisma|SalonCustomer|P2002/i);
});

test("booking accepts existing customer IDs and backward-compatible customerData payloads", () => {
  const base = {
    staffId,
    bookingDate: "2026-11-26T11:00:00.000Z",
    items: [{ name: "Haircut", price: 250 }],
  };
  assert.equal(createBookingSchema.parse({
    ...base,
    customer: { mobile: "9876543210", fullName: "Ada Lovelace", age: 36 },
  }).customer.mobile, "9876543210");
  assert.equal(createBookingSchema.parse({
    ...base,
    customerId: staffId,
    customerData: { phone: "9876543210" },
  }).customerId, staffId);
  assert.throws(() => createBookingSchema.parse(base));
  assert.throws(() => createBookingSchema.parse({
    ...base,
    customer: { mobile: "9876543210", dob: "2026-02-31" },
  }));
  assert.equal(createBookingSchema.parse({
    ...base,
    customer: { mobile: "9876543210", dob: "1990-06-18" },
  }).customer.dob, "1990-06-18");
});

test("billing customer search accepts an explicit customer ID", () => {
  assert.equal(customerSearchQuerySchema.parse({
    customerId: salonId,
  }).customerId, salonId);
  assert.throws(() => customerSearchQuerySchema.parse({ page: 1 }));
});

test("booking staff is optional and available-staff sentinels are normalized", () => {
  const base = {
    customerId: staffId,
    bookingDate: "2026-11-26T11:00:00.000Z",
    items: [{ name: "Haircut", price: 250 }],
  };
  assert.equal(createBookingSchema.parse(base).staffId, undefined);
  assert.equal(createBookingSchema.parse({ ...base, staffId: null }).staffId, undefined);
  assert.equal(createBookingSchema.parse({ ...base, staffId: "ANY_AVAILABLE" }).staffId, undefined);
  assert.equal(createBookingSchema.parse({ ...base, staffId }).staffId, staffId);
  assert.throws(() => createBookingSchema.parse({ ...base, staffId: "not-a-staff-id" }));
});
