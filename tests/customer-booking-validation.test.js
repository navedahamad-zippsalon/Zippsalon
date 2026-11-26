const test = require("node:test");
const assert = require("node:assert/strict");

const {
  customerCreateInputSchema,
  customerLookupSchema,
} = require("../dist/validators/customers");
const { createBookingSchema } = require("../dist/validators/bookings");

const salonId = "6ba7b810-9dad-11d1-80b4-00c04fd430c8";
const staffId = "6ba7b811-9dad-11d1-80b4-00c04fd430c8";

test("customer lookup requires a valid mobile and salon", () => {
  const parsed = customerLookupSchema.parse({ mobile: "9876543210", salonId });
  assert.equal(parsed.mobile, "9876543210");
  assert.throws(() => customerLookupSchema.parse({ mobile: "123", salonId }));
});

test("customer creation accepts mobile-only guests and rejects requests without identity", () => {
  const parsed = customerCreateInputSchema.parse({ salonId, mobile: "9876543210" });
  assert.equal(parsed.firstName, undefined);
  assert.throws(() => customerCreateInputSchema.parse({ salonId }));
});

test("booking accepts existing customer IDs and backward-compatible customerData payloads", () => {
  const base = {
    staffId,
    bookingDate: "2026-11-26T11:00:00.000Z",
    items: [{ name: "Haircut", price: 250 }],
  };
  assert.equal(createBookingSchema.parse({
    ...base,
    customer: { mobile: "9876543210" },
  }).customer.mobile, "9876543210");
  assert.equal(createBookingSchema.parse({
    ...base,
    customerId: staffId,
    customerData: { phone: "9876543210" },
  }).customerId, staffId);
  assert.throws(() => createBookingSchema.parse(base));
});
