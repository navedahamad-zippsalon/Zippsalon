const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { couponManagementSchema, customerCouponsQuerySchema, customerCouponValidationSchema } = require("../dist/modules/customer/customer-commerce.validation");
const { calculateCouponDiscount } = require("../dist/modules/customer/customer-commerce.service");
const { couponValidationSchema, invoiceRevisionSchema } = require("../dist/modules/billing/billing.validation");
const { calculateBillPreview, calculateItemizedInvoiceTotals } = require("../dist/modules/billing/billing-calculation");
const { billingController } = require("../dist/modules/billing/billing.controller");

test("coupon code format is normalized and rejects invalid codes", () => {
  const base = {
    code: " welcome-10 ",
    title: "Welcome",
    discountType: "PERCENTAGE",
    discountValue: 10,
    startAt: new Date("2026-12-01T00:00:00.000Z"),
    endAt: new Date("2026-12-31T23:59:59.000Z"),
  };
  assert.equal(couponManagementSchema.parse(base).code, "WELCOME-10");
  const invalid = couponManagementSchema.safeParse({ ...base, code: "bad code" });
  assert.equal(invalid.success, false);
});

test("selected-customer coupons require customer assignments", () => {
  const base = {
    code: "VIP30",
    title: "VIP offer",
    discountType: "PERCENTAGE",
    discountValue: 30,
    startAt: new Date("2026-12-01T00:00:00.000Z"),
    endAt: new Date("2026-12-31T23:59:59.000Z"),
    customerEligibility: "SELECTED_CUSTOMERS",
  };
  assert.equal(couponManagementSchema.safeParse(base).success, false);
  assert.equal(couponManagementSchema.safeParse({
    ...base,
    customerIds: ["11111111-1111-4111-8111-111111111111"],
  }).success, true);
});

test("customer coupon listing validates pagination and salon filters", () => {
  const parsed = customerCouponsQuerySchema.parse({
    salonId: "11111111-1111-4111-8111-111111111111",
    page: "2",
    limit: "25",
    serviceIds: "22222222-2222-4222-8222-222222222222",
  });
  assert.equal(parsed.page, 2);
  assert.equal(parsed.limit, 25);
  assert.deepEqual(parsed.serviceIds, ["22222222-2222-4222-8222-222222222222"]);
  assert.equal(customerCouponsQuerySchema.safeParse({ page: "0" }).success, false);
});

test("customer coupon validation accepts a booking type for direct-link checkout", () => {
  const parsed = customerCouponValidationSchema.parse({
    couponCode: "SAVE10",
    salonId: "11111111-1111-4111-8111-111111111111",
    serviceIds: ["22222222-2222-4222-8222-222222222222"],
    bookingAmount: 1000,
    bookingType: "ONLINE",
    paymentMethod: "CASH",
  });
  assert.equal(parsed.code, "SAVE10");
  assert.equal(parsed.amount, 1000);
  assert.equal(parsed.bookingType, "ONLINE");
});

test("billing coupon validation accepts booked service items without a client subtotal", () => {
  const parsed = couponValidationSchema.parse({
    code: "WELCOME10",
    customerId: "11111111-1111-4111-8111-111111111111",
    services: [{ serviceId: "22222222-2222-4222-8222-222222222222", quantity: 1 }],
    products: [],
  });
  assert.equal(parsed.items.length, 1);
  assert.equal(parsed.items[0].serviceId, "22222222-2222-4222-8222-222222222222");
});

test("booking coupon previews accept current manual discount and GST settings", () => {
  const parsed = couponValidationSchema.parse({
    code: "WELCOME10",
    bookingId: "11111111-1111-4111-8111-111111111111",
    subtotal: 2000,
    discountAmount: 100,
    applyGst: true,
    taxType: "CGST_SGST",
    items: [{
      serviceId: "22222222-2222-4222-8222-222222222222",
      quantity: 2,
      discountAmount: 25,
    }],
  });
  assert.equal(parsed.bookingId, "11111111-1111-4111-8111-111111111111");
  assert.equal(parsed.discountAmount, 100);
  assert.equal(parsed.applyGst, true);
  assert.equal(parsed.items[0].discountAmount, 25);
  assert.equal(couponValidationSchema.safeParse({
    ...parsed,
    discountPercent: 10,
  }).success, false);
});

test("itemized totals apply manual and coupon discounts once before configured GST", () => {
  const totals = calculateItemizedInvoiceTotals({
    items: [{ itemType: "SERVICE", amountCents: 200000, lineDiscountCents: 0 }],
    discountCents: 20000,
    couponDiscountCents: 40000,
    couponDiscountByItemCents: [40000],
    couponEligibleByItem: [true],
    serviceGstRate: 5,
    productGstRate: 0,
    taxType: "CGST_SGST",
    pricingMode: "EXCLUSIVE",
  });
  assert.equal(Number(totals.taxableAmount), 1400);
  assert.equal(Number(totals.totalGst), 70);
  assert.equal(Number(totals.grandTotal), 1470);
});

test("invoice coupon apply and remove revisions allow coupon-only updates", () => {
  const applied = invoiceRevisionSchema.parse({
    reason: "Applied at billing",
    changes: [],
    couponCode: "WELCOME10",
  });
  const removed = invoiceRevisionSchema.parse({
    reason: "Removed at billing",
    changes: [],
    couponCode: null,
  });
  assert.equal(applied.couponCode, "WELCOME10");
  assert.equal(removed.couponCode, null);
});

test("invoice previews reject client-supplied coupon amounts without a coupon code", async () => {
  let receivedError;
  await billingController.previewInvoice(
    { body: { subtotal: 2000, couponDiscount: 500 } },
    {},
    (error) => { receivedError = error; },
  );
  assert.equal(receivedError.code, "COUPON_CODE_REQUIRED");
});

test("coupon discounts calculate percentage and fixed values in currency units", () => {
  assert.equal(calculateCouponDiscount(1000, "PERCENTAGE", 10, null), 100);
  assert.equal(calculateCouponDiscount(1000, "FIXED", 10, null), 10);
  assert.equal(calculateCouponDiscount(1000, "PERCENTAGE", 10, 50), 50);
});

test("coupon examples recalculate the bill once and calculate GST after the coupon", () => {
  const percentageDiscount = calculateCouponDiscount(2000, "PERCENTAGE", 20, null);
  const fixedDiscount = calculateCouponDiscount(2000, "FIXED", 300, null);
  assert.equal(percentageDiscount, 400);
  assert.equal(fixedDiscount, 300);
  const percentageBill = calculateBillPreview({
    subtotalCents: 200000,
    lineDiscountCents: 0,
    billDiscountCents: 0,
    couponDiscountCents: percentageDiscount * 100,
    eligibleSubtotalCents: 200000,
    couponCode: "SAVE20",
    cgstRate: 9,
    sgstRate: 9,
    igstRate: 18,
    taxType: "CGST_SGST",
    pricingMode: "EXCLUSIVE",
  });
  const fixedBill = calculateBillPreview({
    subtotalCents: 200000,
    lineDiscountCents: 0,
    billDiscountCents: 0,
    couponDiscountCents: fixedDiscount * 100,
    eligibleSubtotalCents: 200000,
    couponCode: "FIXED300",
    cgstRate: 0,
    sgstRate: 0,
    igstRate: 0,
    taxType: "CGST_SGST",
    pricingMode: "EXCLUSIVE",
  });
  assert.equal(percentageBill.totalDiscount, 400);
  assert.equal(percentageBill.taxableAmount, 1600);
  assert.equal(percentageBill.grandTotal, 1888);
  assert.equal(fixedBill.totalDiscount, 300);
  assert.equal(fixedBill.grandTotal, 1700);
});

test("coupon migration adds per-owner partial uniqueness and soft-delete columns", () => {
  const migration = fs.readFileSync(
    path.join(process.cwd(), "prisma/migrations/20261211150000_coupon_owner_uniqueness_delete_and_billing_discount/migration.sql"),
    "utf8",
  );
  assert.match(migration, /DROP INDEX IF EXISTS "Coupon_code_key"/);
  assert.match(migration, /CREATE UNIQUE INDEX "Coupon_owner_code_active_key"/);
  assert.match(migration, /WHERE "deletedAt" IS NULL/);
  assert.match(migration, /ADD COLUMN "deletedAt"/);
  assert.match(migration, /discountReason/);
});

test("bill preview keeps totals non-negative and applies the requested discount breakdown", () => {
  const preview = calculateBillPreview({
    subtotalCents: 240000,
    lineDiscountCents: 0,
    billDiscountCents: 24000,
    billDiscountType: "PERCENT",
    billDiscountValue: 10,
    billDiscountReason: "Regular customer",
    couponDiscountCents: 15000,
    eligibleSubtotalCents: 216000,
    couponCode: "WELCOME10",
    couponTitle: "Welcome offer",
    cgstRate: 9,
    sgstRate: 9,
    igstRate: 0,
    taxType: "CGST_SGST",
    pricingMode: "EXCLUSIVE",
  });
  assert.equal(preview.totalDiscount, 390);
  assert.equal(preview.taxableAmount, 2010);
  assert.equal(preview.payable, 2372);
  assert.ok(preview.grandTotal >= 0);
});
