const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const jwt = require("jsonwebtoken");
process.env.JWT_SECRET ||= "your-jwt-secret";
const { PaymentMethod, BookingStatus, BillingInvoiceStatus, BillingPaymentStatus, Prisma } = require("@prisma/client");
const { randomUUID } = require("node:crypto");
const {
  calculateCustomerAverageBillValue,
  calculateRefundTaxBreakdown,
  calculateInvoiceTotals,
  resolveInvoiceGstRates,
  resolveBillingPaymentStatus,
} = require("../dist/modules/billing/billing.service");
const {
  estimateBookingInventory,
  getBookingInventoryConsumption,
  listBookingInventoryProducts,
  packageSizeInConsumptionUnits,
  replaceDraftBookingInventoryConsumption,
  syncBookingInventoryConsumption,
} = require("../dist/modules/inventory/service-consumption.service");
const { hasFeature, subscriptionMenuIds } = require("../dist/modules/subscription/subscription.service");
const {
  extraConsumptionCreateSchema,
  stockConsumptionSettingsSchema,
  stockSchema,
} = require("../dist/modules/inventory/inventory.validation");
const {
  convertConsumptionToStockUnits,
  convertInventoryQuantity,
  convertPurchaseQuantityToStockUnits,
  validateProductUnitConfiguration,
} = require("../dist/modules/inventory/inventory-units");
const {
  createInvoiceSchema,
  createInvoicePaymentSchema,
  billingCatalogQuerySchema,
  invoiceRevisionSchema,
  invoiceCreditNoteSchema,
  invoiceRefundSchema,
  addUpsellServicesSchema,
  customerSearchQuerySchema,
  customerHistoryQuerySchema,
  customerBookingsQuerySchema,
  billingBookingsQuerySchema,
  couponValidationSchema,
  pendingBookingsQuerySchema,
  invoiceWhatsAppShareSchema,
  invoiceShareTokenParamsSchema,
} = require("../dist/modules/billing/billing.validation");
const { updateGSTConfigSchema } = require("../dist/validators/gst");
const { couponManagementSchema } = require("../dist/modules/customer/customer-commerce.validation");
const {
  calculateItemizedInvoiceTotals,
  resolveConfiguredCategoryGstRates,
} = require("../dist/modules/billing/billing-calculation");
const { gstService } = require("../dist/modules/gst/gst.service");
const {
  bookingInventoryConsumptionAdjustmentSchema,
  bookingInventoryConsumptionCreateSchema,
  bookingInventoryConsumptionUpdateSchema,
  updateBookingServiceStatusSchema,
} = require("../dist/validators/bookings");
const { dailyInventoryReportSettingsSchema } = require("../dist/modules/inventory/inventory-report.validation");
const {
  getInventoryDailyReportDeliveryStatus,
  getInventoryReportDate,
  getInventoryReportScheduleState,
  inventoryTransactionStockDelta,
} = require("../dist/modules/inventory/inventory-report.service");
const { createServiceSchema, updateServiceSchema, serviceInventoryMappingsSchema } = require("../dist/validators/services");
const { prisma } = require("../dist/infrastructure/database/prisma");
const {
  generateInvoice,
  getInvoice,
  recordInvoicePayment,
  listInvoicePayments,
  searchCompletedBookings,
  listBillingBookings,
  searchBillingBookings,
  getCompletedBookingForBilling,
  getCustomerBookings,
  addUpsellServices,
} = require("../dist/modules/billing/billing.service");

test("inventory package sizes convert supported volume and weight units", () => {
  assert.equal(packageSizeInConsumptionUnits("ML", { volume: 0.5, volumeUnit: "L", weight: null, weightUnit: null }), 500);
  assert.equal(packageSizeInConsumptionUnits("KG", { volume: null, volumeUnit: null, weight: 500, weightUnit: "GRAM" }), 0.5);
  assert.equal(packageSizeInConsumptionUnits("PIECE", { volume: null, volumeUnit: null, weight: null, weightUnit: null }), 1);
  assert.throws(() => packageSizeInConsumptionUnits("ML", { volume: null, volumeUnit: null, weight: null, weightUnit: null }), { code: "INCOMPATIBLE_INVENTORY_UNIT" });
});

test("inventory unit conversions preserve dimensions and convert package purchases to stock units", () => {
  assert.equal(convertInventoryQuantity("1", "KG", "G").toString(), "1000");
  assert.equal(convertInventoryQuantity("1", "L", "ML").toString(), "1000");
  assert.equal(convertPurchaseQuantityToStockUnits("5", "BOTTLE", "ML", "1000").toString(), "5000");
  assert.equal(convertConsumptionToStockUnits("20", "ML", {
    stockUnit: "ML",
    purchaseUnit: "BOTTLE",
    packageSize: new Prisma.Decimal("1000"),
  }).toString(), "20");
  assert.throws(() => convertInventoryQuantity("1", "KG", "ML"), { code: "INCOMPATIBLE_INVENTORY_UNIT" });
  assert.throws(() => convertInventoryQuantity("1", "ML", "PCS"), { code: "INCOMPATIBLE_INVENTORY_UNIT" });
  assert.throws(() => validateProductUnitConfiguration({
    unitCategory: "VOLUME",
    baseUnit: "KG",
    stockUnit: "ML",
  }), { code: "INCOMPATIBLE_INVENTORY_UNIT" });
  validateProductUnitConfiguration({
    unitCategory: "VOLUME",
    baseUnit: "ML",
    stockUnit: "ML",
    defaultConsumptionQuantity: "50",
    defaultConsumptionUnit: "ML",
  });
  assert.throws(() => validateProductUnitConfiguration({
    unitCategory: "VOLUME",
    baseUnit: "ML",
    stockUnit: "ML",
    defaultConsumptionQuantity: "50",
  }), { code: "INCOMPLETE_DEFAULT_CONSUMPTION" });
});

test("service creation ignores legacy product-consumption mappings while compatibility mapping schemas remain available", () => {
  const mapping = {
    productId: "2f0ef357-c332-42ac-912e-9f4b812f3784",
    productVariantId: "2f0ef357-c332-42ac-912e-9f4b812f3784",
    quantity: "20",
    unit: "ML",
  };
  const service = createServiceSchema.parse({
    name: "Hair Spa",
    categoryId: "2f0ef357-c332-42ac-912e-9f4b812f3784",
    basePrice: 500,
    baseDuration: 60,
    products: JSON.stringify([mapping]),
  });
  assert.equal(service.inventoryMappings, undefined);
  assert.equal(service.products, undefined);

  const update = updateServiceSchema.parse({ inventoryMappings: JSON.stringify([mapping]) });
  assert.deepEqual(update, {});
  assert.deepEqual(serviceInventoryMappingsSchema.parse(JSON.stringify([mapping])).items[0], {
    productId: mapping.productId,
    variantId: mapping.productVariantId,
    quantityPerService: mapping.quantity,
    unit: mapping.unit,
  });

  const defaultBasedMapping = { productId: mapping.productId, variantId: mapping.productVariantId };
  assert.equal(serviceInventoryMappingsSchema.parse([defaultBasedMapping]).items[0].quantityPerService, undefined);
  const defaultBasedService = createServiceSchema.parse({
    name: "Default Based Service",
    categoryId: mapping.productId,
    basePrice: 500,
    baseDuration: 60,
    inventoryMappings: [defaultBasedMapping],
  });
  assert.equal(defaultBasedService.inventoryMappings, undefined);
});

test("actual inventory consumption accepts salon stock products independent of service mappings", () => {
  const parsed = bookingInventoryConsumptionCreateSchema.parse({
    items: [{
      stockId: "2f0ef357-c332-42ac-912e-9f4b812f3784",
      serviceId: "2f0ef357-c332-42ac-912e-9f4b812f3784",
      quantity: 0.25,
      unit: "ML",
      adjustmentReason: "Additional product was used.",
    }],
  });

  assert.equal(parsed.items[0].quantity, 0.25);
  assert.equal(parsed.items[0].adjustmentReason, "Additional product was used.");
  assert.throws(() => bookingInventoryConsumptionCreateSchema.parse({
    items: [{
      stockId: "2f0ef357-c332-42ac-912e-9f4b812f3784",
      serviceId: "2f0ef357-c332-42ac-912e-9f4b812f3784",
      quantity: 0.25,
      unit: "ML",
      adjustmentReason: "x".repeat(501),
    }],
  }));
});

test("actual consumption overrides accept optional audit reasons without altering input compatibility", () => {
  const id = "2f0ef357-c332-42ac-912e-9f4b812f3784";
  assert.equal(bookingInventoryConsumptionUpdateSchema.parse({ quantity: "1.5" }).adjustmentReason, undefined);
  assert.equal(bookingInventoryConsumptionUpdateSchema.parse({
    quantity: "1.5",
    adjustmentReason: "More product was required.",
  }).adjustmentReason, "More product was required.");
  assert.equal(bookingInventoryConsumptionAdjustmentSchema.parse({
    items: [{ id, quantity: "2", adjustmentReason: "Extra application." }],
  }).items[0].adjustmentReason, "Extra application.");
});

test("inventory stock inputs preserve fractional quantities within decimal column capacity", () => {
  assert.equal(stockSchema.parse({ quantity: 0.5 }).quantity, 0.5);
  assert.equal(stockSchema.parse({ quantity: 1000, reservedQuantity: 2.25 }).reservedQuantity, 2.25);
  assert.throws(() => stockSchema.parse({ quantity: 100_000_000 }));
});

test("inventory consumption settings and extra entries validate branch-scoped quantities", () => {
  const stockId = "2f0ef357-c332-42ac-912e-9f4b812f3784";
  const settings = stockConsumptionSettingsSchema.parse({
    defaultConsumptionQuantity: 40,
    defaultConsumptionUnit: "ML",
    automaticConsumptionEnabled: true,
    minimumStockThreshold: 1000,
    lowStockNotificationsEnabled: true,
  });
  assert.equal(settings.defaultConsumptionQuantity, 40);
  assert.equal(settings.minimumStockThreshold, 1000);
  assert.throws(() => stockConsumptionSettingsSchema.parse({
    defaultConsumptionQuantity: 0,
    defaultConsumptionUnit: "ML",
    automaticConsumptionEnabled: true,
  }));

  const extra = extraConsumptionCreateSchema.parse({
    bookingId: stockId,
    branchId: stockId,
    extraConsumptions: [
      { inventoryProductId: stockId, quantity: 20, unit: "ML", reason: "Second application" },
      { inventoryProductId: stockId, quantity: 1, unit: "PCS" },
    ],
  });
  assert.equal(extra.extraConsumptions.length, 2);
  assert.equal(extra.extraConsumptions[0].reason, "Second application");
});

test("billing payment status reflects unpaid, partial, paid, refund, and cancelled states", () => {
  assert.equal(resolveBillingPaymentStatus(0, 100, false), BillingPaymentStatus.UNPAID);
  assert.equal(resolveBillingPaymentStatus(40, 100, false), BillingPaymentStatus.PARTIALLY_PAID);
  assert.equal(resolveBillingPaymentStatus(80, 100, true), BillingPaymentStatus.PARTIALLY_REFUNDED);
  assert.equal(resolveBillingPaymentStatus(100, 100, false), BillingPaymentStatus.PAID);
  assert.equal(resolveBillingPaymentStatus(0, 100, true), BillingPaymentStatus.REFUNDED);
  assert.equal(resolveBillingPaymentStatus(100, 100, true, true), BillingPaymentStatus.CANCELLED);
});

test("customer average bill value divides net collected spending by eligible invoice count", () => {
  assert.equal(calculateCustomerAverageBillValue(2_450_000, 12).toString(), "2041.67");
  assert.equal(calculateCustomerAverageBillValue(250_000, 0).toString(), "0");
});

test("billing calculates its own discounted CGST and SGST snapshot in cents", () => {
  const totals = calculateInvoiceTotals({
    subtotalCents: 10000,
    discountCents: 1000,
    couponDiscountCents: 500,
    cgstRate: 9,
    sgstRate: 9,
    igstRate: 18,
    taxType: "CGST_SGST",
  });
  assert.equal(Number(totals.taxableAmount), 85);
  assert.equal(Number(totals.cgst), 7.65);
  assert.equal(Number(totals.sgst), 7.65);
  assert.equal(Number(totals.igst), 0);
  assert.equal(Number(totals.grandTotal), 100.3);
});

test("GST rates default to zero and are supplied by the salon configuration", () => {
  const rates = resolveInvoiceGstRates(null, true);
  assert.deepEqual(rates, { cgstRate: 0, sgstRate: 0, igstRate: 0 });

  const totals = calculateInvoiceTotals({
    subtotalCents: 10000,
    discountCents: 0,
    couponDiscountCents: 0,
    cgstRate: 0,
    sgstRate: 0,
    igstRate: 0,
    taxType: "CGST_SGST",
  });
  assert.equal(Number(totals.totalGst), 0);
  assert.equal(Number(totals.grandTotal), 100);
  assert.deepEqual(resolveInvoiceGstRates(null, false), { cgstRate: 0, sgstRate: 0, igstRate: 0 });
});

test("salon GST percentage and applicability flags determine billing category rates", () => {
  assert.deepEqual(resolveConfiguredCategoryGstRates({
    gstPercentage: "18.0000",
    applyToServices: true,
    applyToProducts: false,
  }, true), {
    serviceGstRate: 18,
    productGstRate: 0,
  });
  assert.deepEqual(resolveConfiguredCategoryGstRates({
    gstPercentage: 18,
    applyToServices: true,
    applyToProducts: true,
  }, false), {
    serviceGstRate: 0,
    productGstRate: 0,
  });
  assert.deepEqual(resolveConfiguredCategoryGstRates({
    gstPercentage: null,
    rates: [
      { category: "SERVICE", gstRate: 5, isActive: true },
      { category: "PRODUCT", gstRate: 18, isActive: true },
    ],
  }, true), {
    serviceGstRate: 5,
    productGstRate: 18,
  });
});

test("configured salon GST rates calculate exact service tax at 5%, 12%, and 18%", () => {
  for (const percentage of [5, 12, 18]) {
    const rates = resolveConfiguredCategoryGstRates({
      gstPercentage: percentage,
      applyToServices: true,
      applyToProducts: false,
    }, true);
    const totals = calculateItemizedInvoiceTotals({
      items: [{ itemType: "SERVICE", amountCents: 100000, lineDiscountCents: 0 }],
      discountCents: 0,
      couponDiscountCents: 0,
      ...rates,
      taxType: "IGST",
      pricingMode: "EXCLUSIVE",
    });
    assert.equal(Number(totals.serviceGst), percentage * 10);
    assert.equal(Number(totals.productGst), 0);
    assert.equal(Number(totals.grandTotal), 1000 + percentage * 10);
  }
});

test("configured 18% GST remains decimal-safe for inclusive and exclusive billing", () => {
  const rates = resolveConfiguredCategoryGstRates({
    gstPercentage: 18,
    applyToServices: true,
    applyToProducts: true,
  }, true);
  const exclusive = calculateItemizedInvoiceTotals({
    items: [{ itemType: "SERVICE", amountCents: 100000, lineDiscountCents: 0 }],
    discountCents: 0,
    couponDiscountCents: 0,
    ...rates,
    taxType: "IGST",
    pricingMode: "EXCLUSIVE",
  });
  assert.equal(Number(exclusive.totalGst), 180);
  assert.equal(Number(exclusive.grandTotal), 1180);

  const inclusive = calculateItemizedInvoiceTotals({
    items: [{ itemType: "SERVICE", amountCents: 100000, lineDiscountCents: 0 }],
    discountCents: 0,
    couponDiscountCents: 0,
    ...rates,
    taxType: "IGST",
    pricingMode: "INCLUSIVE",
  });
  assert.equal(Number(inclusive.taxableAmount), 847.46);
  assert.equal(Number(inclusive.totalGst), 152.54);
  assert.equal(Number(inclusive.grandTotal), 1000);
});

test("billing supports IGST and rejects discounts exceeding the invoice subtotal", () => {
  const totals = calculateInvoiceTotals({
    subtotalCents: 10000,
    discountCents: 0,
    couponDiscountCents: 0,
    cgstRate: 9,
    sgstRate: 9,
    igstRate: 18,
    taxType: "IGST",
  });

  assert.equal(Number(totals.cgst), 0);
  assert.equal(Number(totals.sgst), 0);
  assert.equal(Number(totals.igst), 18);
  assert.throws(() => calculateInvoiceTotals({
    subtotalCents: 10000,
    discountCents: 9000,
    couponDiscountCents: 1001,
    cgstRate: 0,
    sgstRate: 0,
    igstRate: 0,
    taxType: "IGST",
  }), { code: "INVALID_INVOICE_DISCOUNT" });
});

test("GST-inclusive pricing extracts tax without changing the configured gross price", () => {
  const inclusive = calculateInvoiceTotals({
    subtotalCents: 11800,
    discountCents: 0,
    couponDiscountCents: 0,
    cgstRate: 9,
    sgstRate: 9,
    igstRate: 18,
    taxType: "CGST_SGST",
    pricingMode: "INCLUSIVE",
  });
  assert.equal(Number(inclusive.taxableAmount), 100);
  assert.equal(Number(inclusive.cgst), 9);
  assert.equal(Number(inclusive.sgst), 9);
  assert.equal(Number(inclusive.grandTotal), 118);

  const discountedInclusive = calculateInvoiceTotals({
    subtotalCents: 11800,
    discountCents: 1180,
    couponDiscountCents: 0,
    cgstRate: 9,
    sgstRate: 9,
    igstRate: 18,
    taxType: "CGST_SGST",
    pricingMode: "INCLUSIVE",
  });
  assert.equal(Number(discountedInclusive.taxableAmount), 90);
  assert.equal(Number(discountedInclusive.totalGst), 16.2);
  assert.equal(Number(discountedInclusive.grandTotal), 106.2);
});

test("category-based GST applies configured service and retail-product rates independently", () => {
  const serviceOnly = calculateItemizedInvoiceTotals({
    items: [{ itemType: "SERVICE", amountCents: 50000, lineDiscountCents: 0 }],
    discountCents: 0,
    couponDiscountCents: 0,
    serviceGstRate: 5,
    productGstRate: 18,
    taxType: "CGST_SGST",
    pricingMode: "EXCLUSIVE",
  });
  assert.equal(Number(serviceOnly.serviceGst), 25);
  assert.equal(Number(serviceOnly.productGst), 0);
  assert.equal(Number(serviceOnly.grandTotal), 525);

  const mixed = calculateItemizedInvoiceTotals({
    items: [
      { itemType: "SERVICE", amountCents: 150000, lineDiscountCents: 0 },
      { itemType: "PRODUCT", amountCents: 80000, lineDiscountCents: 0 },
    ],
    discountCents: 0,
    couponDiscountCents: 0,
    serviceGstRate: 5,
    productGstRate: 18,
    taxType: "CGST_SGST",
    pricingMode: "EXCLUSIVE",
  });
  assert.equal(Number(mixed.serviceGst), 75);
  assert.equal(Number(mixed.productGst), 144);
  assert.equal(Number(mixed.totalGst), 219);
  assert.equal(Number(mixed.grandTotal), 2519);
  assert.equal(Number(mixed.items[1].gstRate), 18);
});

test("category GST applies invoice discounts before tax and extracts inclusive tax by item rate", () => {
  const discounted = calculateItemizedInvoiceTotals({
    items: [{ itemType: "SERVICE", amountCents: 50000, lineDiscountCents: 0 }],
    discountCents: 10000,
    couponDiscountCents: 0,
    serviceGstRate: 5,
    productGstRate: 18,
    taxType: "CGST_SGST",
    pricingMode: "EXCLUSIVE",
  });
  assert.equal(Number(discounted.serviceGst), 20);
  assert.equal(Number(discounted.grandTotal), 420);

  const inclusive = calculateItemizedInvoiceTotals({
    items: [{ itemType: "SERVICE", amountCents: 10500, lineDiscountCents: 0 }],
    discountCents: 0,
    couponDiscountCents: 0,
    serviceGstRate: 5,
    productGstRate: 18,
    taxType: "CGST_SGST",
    pricingMode: "INCLUSIVE",
  });
  assert.equal(Number(inclusive.serviceTaxableAmount), 100);
  assert.equal(Number(inclusive.serviceGst), 5);
  assert.equal(Number(inclusive.grandTotal), 105);
});

test("coupon discounts are allocated only to eligible invoice items before category GST", () => {
  const totals = calculateItemizedInvoiceTotals({
    items: [
      { itemType: "SERVICE", amountCents: 100000, lineDiscountCents: 0 },
      { itemType: "PRODUCT", amountCents: 100000, lineDiscountCents: 0 },
    ],
    discountCents: 0,
    couponDiscountCents: 10000,
    couponDiscountByItemCents: [10000, 0],
    couponEligibleByItem: [true, false],
    serviceGstRate: 5,
    productGstRate: 18,
    taxType: "CGST_SGST",
    pricingMode: "EXCLUSIVE",
  });
  assert.equal(Number(totals.serviceTaxableAmount), 900);
  assert.equal(Number(totals.productTaxableAmount), 1000);
  assert.equal(Number(totals.serviceGst), 45);
  assert.equal(Number(totals.productGst), 180);
  assert.equal(Number(totals.grandTotal), 2125);
  assert.throws(() => calculateItemizedInvoiceTotals({
    items: [
      { itemType: "SERVICE", amountCents: 100000, lineDiscountCents: 0 },
      { itemType: "PRODUCT", amountCents: 100000, lineDiscountCents: 0 },
    ],
    discountCents: 0,
    couponDiscountCents: 10000,
    couponDiscountByItemCents: [0, 10000],
    couponEligibleByItem: [true, false],
    serviceGstRate: 5,
    productGstRate: 18,
    taxType: "CGST_SGST",
    pricingMode: "EXCLUSIVE",
  }), { code: "INVALID_INVOICE_DISCOUNT" });
});

test("coupon management accepts salon eligibility and date aliases while enforcing discount limits", () => {
  const coupon = couponManagementSchema.parse({
    code: "save10",
    name: "New customer offer",
    discountType: "PERCENTAGE",
    discountValue: 10,
    minimumBillAmount: 250,
    startDate: "2026-12-10T00:00:00.000Z",
    expiryDate: "2026-12-31T23:59:59.000Z",
    customerEligibility: "NEW_CUSTOMERS",
    salonId: "6ba7b811-9dad-11d1-80b4-00c04fd430c8",
    serviceId: "6ba7b812-9dad-11d1-80b4-00c04fd430c8",
    applicableCategories: {
      serviceCategoryIds: ["6ba7b810-9dad-11d1-80b4-00c04fd430c8"],
    },
  });
  assert.equal(coupon.title, "New customer offer");
  assert.equal(coupon.minimumOrderAmount, 250);
  assert.equal(coupon.customerEligibility, "NEW_CUSTOMERS");
  assert.deepEqual(coupon.salonIds, ["6ba7b811-9dad-11d1-80b4-00c04fd430c8"]);
  assert.deepEqual(coupon.serviceIds, ["6ba7b812-9dad-11d1-80b4-00c04fd430c8"]);
  assert.deepEqual(coupon.serviceCategoryIds, ["6ba7b810-9dad-11d1-80b4-00c04fd430c8"]);
  const managementAliases = couponManagementSchema.parse({
    couponCode: " fixed20 ",
    couponName: "Fixed discount",
    discountType: "FIXED_AMOUNT",
    discountValue: 20,
    startAt: "2026-12-10T00:00:00.000Z",
    endAt: "2026-12-31T00:00:00.000Z",
    status: "ACTIVE",
  });
  assert.equal(managementAliases.code, "FIXED20");
  assert.equal(managementAliases.title, "Fixed discount");
  assert.equal(managementAliases.discountType, "FIXED");
  assert.equal(managementAliases.isActive, true);
  assert.equal(couponManagementSchema.safeParse({
    code: "invalid",
    title: "Invalid",
    discountType: "PERCENTAGE",
    discountValue: 101,
    startAt: "2026-12-10T00:00:00.000Z",
    endAt: "2026-12-31T00:00:00.000Z",
  }).success, false);
});

test("invoice refunds preserve the original GST treatment and reject excess tax credits", () => {
  const gstRefund = calculateRefundTaxBreakdown({
    taxMode: "GST",
    grandTotal: new Prisma.Decimal("2360.00"),
    taxableAmount: new Prisma.Decimal("2000.00"),
    cgst: new Prisma.Decimal("180.00"),
    sgst: new Prisma.Decimal("180.00"),
    igst: new Prisma.Decimal("0.00"),
  }, 118000);
  assert.equal(gstRefund.taxableAmount.toString(), "1000");
  assert.equal(gstRefund.cgstAdjustment.toString(), "90");
  assert.equal(gstRefund.sgstAdjustment.toString(), "90");
  assert.equal(gstRefund.totalTaxAdjustment.toString(), "180");

  const nonGstRefund = calculateRefundTaxBreakdown({
    taxMode: "NON_GST",
    grandTotal: new Prisma.Decimal("2000.00"),
    taxableAmount: new Prisma.Decimal("2000.00"),
    cgst: new Prisma.Decimal("0.00"),
    sgst: new Prisma.Decimal("0.00"),
    igst: new Prisma.Decimal("0.00"),
  }, 100000);
  assert.equal(nonGstRefund.taxableAmount.toString(), "1000");
  assert.equal(nonGstRefund.totalTaxAdjustment.toString(), "0");
  assert.throws(() => calculateRefundTaxBreakdown({
    taxMode: "NON_GST",
    grandTotal: new Prisma.Decimal("100.00"),
    taxableAmount: new Prisma.Decimal("100.00"),
    cgst: new Prisma.Decimal("0.00"),
    sgst: new Prisma.Decimal("0.00"),
    igst: new Prisma.Decimal("0.00"),
  }, 10001), { code: "INVALID_REFUND_AMOUNT" });
});

test("booking GST calculations use the configured inclusive pricing mode", () => {
  const totals = gstService.applyGSTToBooking(118, 0, 9, 9, 18, "CGST_SGST", true, "INCLUSIVE");
  assert.equal(totals.taxableAmount, 100);
  assert.equal(totals.cgstAmount, 9);
  assert.equal(totals.sgstAmount, 9);
  assert.equal(totals.finalAmount, 118);

  const interstate = gstService.applyGSTToBooking(
    100,
    0,
    9,
    9,
    18,
    "CGST_SGST",
    true,
    "EXCLUSIVE",
    "27ABCDE1234F1Z5",
    "29",
  );
  assert.equal(interstate.cgstAmount, 0);
  assert.equal(interstate.sgstAmount, 0);
  assert.equal(interstate.igstAmount, 18);

  const inactive = gstService.applyGSTToBooking(118, 0, 9, 9, 18, "CGST_SGST", false, "INCLUSIVE");
  assert.equal(inactive.totalTaxAmount, 0);
  assert.equal(inactive.finalAmount, 118);
});

test("GST configuration validates inclusive/exclusive pricing and place-of-supply state codes", () => {
  const config = updateGSTConfigSchema.parse({
    gstin: "27ABCDE1234F1Z5",
    placeOfSupplyStateCode: "29",
    pricingMode: "INCLUSIVE",
    cgstRate: 0,
    isActive: true,
  });
  assert.equal(config.pricingMode, "INCLUSIVE");
  assert.equal(config.cgstRate, 0);
  const vendorConfig = updateGSTConfigSchema.parse({
    gstName: "Salon GST",
    gstNumber: "27ABCDE1234F1Z5",
    gstPercentage: 12,
    gstEnabled: true,
    gstType: "EXCLUSIVE",
    applyToServices: true,
    applyToProducts: false,
  });
  assert.equal(vendorConfig.gstPercentage, 12);
  assert.equal(vendorConfig.gstEnabled, true);
  assert.equal(vendorConfig.applyToProducts, false);
  assert.equal(updateGSTConfigSchema.safeParse({ gstPercentage: 100.01 }).success, false);
  assert.equal(updateGSTConfigSchema.safeParse({ placeOfSupplyStateCode: "2A" }).success, false);
  assert.equal(updateGSTConfigSchema.safeParse({ pricingMode: "MIXED" }).success, false);
});

test("upsell requests require valid services and quantities and booking services have explicit lifecycle states", () => {
  const parsed = addUpsellServicesSchema.parse({
    items: [{ serviceId: "2f0ef357-c332-42ac-912e-9f4b812f3784" }],
  });
  assert.equal(parsed.items[0].quantity, 1);
  const compatibilityPayload = addUpsellServicesSchema.parse({
    services: [{ serviceId: "2f0ef357-c332-42ac-912e-9f4b812f3784" }],
  });
  assert.equal(compatibilityPayload.items[0].quantity, 1);
  assert.throws(() => addUpsellServicesSchema.parse({
    items: [{ serviceId: "2f0ef357-c332-42ac-912e-9f4b812f3784", quantity: 0 }],
  }));
  assert.equal(updateBookingServiceStatusSchema.parse({ status: "COMPLETED" }).status, "COMPLETED");
  assert.throws(() => updateBookingServiceStatusSchema.parse({ status: "DONE" }));
});

test("daily inventory report settings default to Asia/Kolkata and validate international recipients", () => {
  const settings = dailyInventoryReportSettingsSchema.parse({
    salonId: "2f0ef357-c332-42ac-912e-9f4b812f3784",
    connectionId: "2f0ef357-c332-42ac-912e-9f4b812f3784",
    templateId: "2f0ef357-c332-42ac-912e-9f4b812f3784",
    recipient: "+919876543210",
    enabled: true,
  });
  assert.equal(settings.timezone, "Asia/Kolkata");
  assert.equal(settings.reportTime, "21:00");
  assert.equal(settings.morningEnabled, false);
  assert.equal(settings.eveningEnabled, true);
  assert.equal(settings.morningReportTime, "09:00");
  assert.equal(settings.eveningReportTime, "21:00");
  assert.equal(settings.includeLowStockAlerts, true);
  assert.equal(settings.includeDailyServiceSummary, true);
  assert.throws(() => dailyInventoryReportSettingsSchema.parse({
    salonId: "2f0ef357-c332-42ac-912e-9f4b812f3784",
    connectionId: "2f0ef357-c332-42ac-912e-9f4b812f3784",
    templateId: "2f0ef357-c332-42ac-912e-9f4b812f3784",
    recipient: "9876543210",
    enabled: true,
  }));
});

test("daily report scheduling follows local timezone and ledger deltas reconcile stock movements", () => {
  const reportTime = getInventoryReportScheduleState(new Date("2026-06-20T15:30:00.000Z"), "Asia/Kolkata");
  assert.equal(reportTime.due, true);
  assert.equal(reportTime.reportDate, "2026-06-20");
  assert.equal(getInventoryReportScheduleState(new Date("2026-06-20T14:30:00.000Z"), "Asia/Kolkata", "20:00").due, true);
  assert.equal(getInventoryReportScheduleState(new Date("2026-06-20T03:30:00.000Z"), "Asia/Kolkata", "09:00").due, true);
  assert.equal(getInventoryReportDate("MORNING", "2026-06-01"), "2026-05-31");
  assert.equal(getInventoryReportDate("EVENING", "2026-06-20"), "2026-06-20");
  assert.equal(getInventoryReportScheduleState(new Date("2026-06-20T15:30:00.000Z"), "Asia/Kolkata", "20:00").due, false);
  assert.equal(getInventoryReportScheduleState(new Date("2026-06-20T15:30:00.000Z"), "UTC").due, false);
  assert.equal(inventoryTransactionStockDelta("PURCHASE", new Prisma.Decimal("5")).toString(), "5");
  assert.equal(inventoryTransactionStockDelta("SERVICE_CONSUMPTION", new Prisma.Decimal("1.5")).toString(), "-1.5");
  assert.equal(inventoryTransactionStockDelta("REVERSAL", new Prisma.Decimal("1")).toString(), "1");
  assert.equal(inventoryTransactionStockDelta("MANUAL_ADJUSTMENT", new Prisma.Decimal("2"), new Prisma.Decimal("10"), new Prisma.Decimal("12")).toString(), "2");
  assert.equal(inventoryTransactionStockDelta("RESERVED", new Prisma.Decimal("3")).toString(), "0");
});

test("daily report history tracks the combined delivery state for every WhatsApp message", () => {
  assert.equal(getInventoryDailyReportDeliveryStatus(["QUEUED", "SENT"]), "PROCESSING");
  assert.equal(getInventoryDailyReportDeliveryStatus(["SENT", "DELIVERED"]), "SENT");
  assert.equal(getInventoryDailyReportDeliveryStatus(["DELIVERED", "READ"]), "DELIVERED");
  assert.equal(getInventoryDailyReportDeliveryStatus(["READ", "READ"]), "READ");
  assert.equal(getInventoryDailyReportDeliveryStatus(["SENT", "FAILED"]), "FAILED");
  assert.equal(getInventoryDailyReportDeliveryStatus([]), null);
});

test("billing accepts independent invoices without a booking and keeps legacy booking requests compatible", () => {
  const independent = createInvoiceSchema.parse({
    source: "INDEPENDENT",
    customer: { name: "Rahul Sharma", mobile: "9876543210" },
    items: [
      { name: "Hair Cutting", category: "Hair", quantity: 1, unitPrice: 300 },
      { name: "Retail serum", category: "Hair Care", itemType: "PRODUCT", sku: "SERUM-TEST", quantity: 1, unitPrice: 200 },
    ],
    notes: "Demo test invoice",
    applyGst: false,
  });
  assert.equal(independent.source, "INDEPENDENT");
  assert.equal("bookingId" in independent, false);
  assert.equal(independent.items[1].itemType, "PRODUCT");
  assert.equal(independent.notes, "Demo test invoice");
  assert.equal(independent.applyGst, false);
  const gstEnabledAlias = createInvoiceSchema.parse({
    source: "INDEPENDENT",
    customer: { name: "Rahul Sharma", mobile: "9876543210" },
    items: [{ name: "Hair Cutting", quantity: 1, unitPrice: 300 }],
    gstEnabled: false,
  });
  assert.equal(gstEnabledAlias.applyGst, false);
  assert.equal(createInvoiceSchema.safeParse({
    source: "INDEPENDENT",
    customer: { name: "Rahul Sharma", mobile: "9876543210" },
    items: [{ name: "Hair Cutting", quantity: 1, unitPrice: 300 }],
    gstEnabled: true,
    applyGst: false,
  }).success, false);
  const catalogServiceLine = createInvoiceSchema.parse({
    source: "INDEPENDENT",
    customer: { name: "Rahul Sharma", mobile: "9876543210" },
    items: [{
      serviceId: "2f0ef357-c332-42ac-912e-9f4b812f3784",
      quantity: 2,
      discountPercent: 10,
    }],
  });
  assert.equal(catalogServiceLine.items[0].discountPercent, 10);
  assert.equal(catalogServiceLine.items[0].serviceId, "2f0ef357-c332-42ac-912e-9f4b812f3784");
  assert.equal(createInvoiceSchema.safeParse({
    source: "INDEPENDENT",
    customer: { name: "Rahul Sharma", mobile: "9876543210" },
    items: [{ name: "Hair Cutting", quantity: 1, unitPrice: 300, discountAmount: 10, discountPercent: 5 }],
  }).success, false);
  assert.equal(createInvoiceSchema.parse({
    source: "INDEPENDENT",
    customer: { name: "Rahul Sharma", mobile: "9876543210" },
    items: [{ name: "Hair Cutting", quantity: 1, unitPrice: 300 }],
    finalize: true,
  }).finalize, true);
  assert.equal(createInvoiceSchema.parse({
    source: "INDEPENDENT",
    customer: { name: "Rahul Sharma", mobile: "9876543210" },
    items: [{ name: "Hair Cutting", quantity: 1, unitPrice: 300 }],
    couponCode: "WELCOME10",
  }).couponCode, "WELCOME10");

  const legacyBooking = createInvoiceSchema.parse({
    bookingId: "2f0ef357-c332-42ac-912e-9f4b812f3784",
  });
  assert.equal(legacyBooking.source, "BOOKING");
  const finalizedUnpaidBooking = createInvoiceSchema.parse({
    bookingId: "2f0ef357-c332-42ac-912e-9f4b812f3784",
    finalize: true,
  });
  assert.equal(finalizedUnpaidBooking.finalize, true);
  assert.equal(finalizedUnpaidBooking.payment, undefined);
  const bookingWithAdditionalService = createInvoiceSchema.parse({
    bookingId: "2f0ef357-c332-42ac-912e-9f4b812f3784",
    additionalServices: [{ serviceId: randomUUID(), quantity: 2 }],
  });
  assert.equal(bookingWithAdditionalService.additionalServices[0].quantity, 2);
  assert.throws(() => createInvoiceSchema.parse({
    bookingId: "2f0ef357-c332-42ac-912e-9f4b812f3784",
    additionalServices: [
      { serviceId: "2f0ef357-c332-42ac-912e-9f4b812f3784", quantity: 1 },
      { serviceId: "2f0ef357-c332-42ac-912e-9f4b812f3784", quantity: 1 },
    ],
  }));
  assert.equal(createInvoiceSchema.parse({
    bookingId: "2f0ef357-c332-42ac-912e-9f4b812f3784",
    payment: { amount: 25, method: PaymentMethod.GOOGLE_PAY },
  }).payment.paymentMode, "MANUAL");
});

test("billing customer search accepts name and mobile searches with pagination defaults", () => {
  assert.deepEqual(customerSearchQuerySchema.parse({ search: "Aarav Sharma" }), {
    search: "Aarav Sharma",
    page: 1,
    limit: 20,
  });
  assert.equal(customerSearchQuerySchema.parse({ mobile: "9876543210" }).mobile, "9876543210");
  assert.equal(customerSearchQuerySchema.parse({ name: "Aarav", mobile: "9876543210" }).name, "Aarav");
  assert.equal(customerSearchQuerySchema.parse({ email: "billing@example.com" }).email, "billing@example.com");
  assert.equal(customerSearchQuerySchema.parse({ bookingNumber: "BK-10025" }).bookingNumber, "BK-10025");
  assert.throws(() => customerSearchQuerySchema.parse({}));
});

test("billing booking and coupon lookups validate their scoped query contracts", () => {
  const bookingQuery = billingBookingsQuerySchema.parse({
    customerId: randomUUID(),
    bookingId: "ZP-BOOK-2026-001",
    phone: "9876543210",
    name: "Rahul Sharma",
    bookingDate: "2026-11-25",
    status: BookingStatus.DONE,
    branchId: randomUUID(),
  });

  assert.equal(bookingQuery.page, 1);
  assert.equal(bookingQuery.limit, 20);
  assert.equal(billingBookingsQuerySchema.parse({
    customerName: "Rahul Sharma",
    bookingStatus: BookingStatus.CONFIRMED,
    paymentStatus: "UNPAID",
    invoiceStatus: BillingInvoiceStatus.DRAFT,
  }).paymentStatus, "UNPAID");
  assert.equal(billingBookingsQuerySchema.parse({ status: "COMPLETED" }).status, BookingStatus.DONE);
  assert.equal(billingBookingsQuerySchema.parse({ status: BookingStatus.CANCELLED }).status, BookingStatus.CANCELLED);
  assert.equal(billingBookingsQuerySchema.parse({ bookingStatus: BookingStatus.NO_SHOW }).bookingStatus, BookingStatus.NO_SHOW);
  assert.equal(billingBookingsQuerySchema.parse({ period: "THIS_WEEK", billingStatus: "NOT_BILLED" }).period, "THIS_WEEK");
  assert.throws(() => billingBookingsQuerySchema.parse({ status: "NOT_A_STATUS" }));
  assert.throws(() => require("../dist/modules/billing/billing.validation").bookingBillingSearchQuerySchema.parse({}));
  assert.equal(require("../dist/modules/billing/billing.validation").bookingBillingSearchQuerySchema.parse({
    bookingNumber: "BK-10025",
  }).bookingNumber, "BK-10025");

  const coupon = couponValidationSchema.parse({
    code: "WELCOME10",
    customerId: randomUUID(),
    items: [{ serviceId: randomUUID(), quantity: 2 }, { variantId: randomUUID() }],
  });
  assert.equal(coupon.items[0].quantity, 2);
  assert.equal(coupon.items[1].quantity, 1);
  const couponAliases = couponValidationSchema.parse({
    couponCode: " WELCOME10 ",
    billId: randomUUID(),
    services: [{ id: randomUUID(), quantity: 2 }],
    products: [{ variantId: randomUUID() }],
    subtotal: 125,
  });
  assert.equal(couponAliases.code, "WELCOME10");
  assert.equal(couponAliases.items.length, 2);
  assert.equal(couponAliases.items[0].quantity, 2);
  assert.equal(couponAliases.items[1].quantity, 1);
  assert.ok(couponValidationSchema.parse({
    couponCode: "WELCOME10",
    billId: randomUUID(),
  }).billId);
  assert.throws(() => couponValidationSchema.parse({
    code: "WELCOME10",
    customerId: randomUUID(),
    items: [{ serviceId: randomUUID(), variantId: randomUUID() }],
  }));
});

test("billing booking listing canonicalizes branch IDs and includes every booking status", async () => {
  const rootSalonId = randomUUID();
  const branchId = randomUUID();
  const originalSalonFindMany = prisma.salon.findMany;
  const originalBookingFindMany = prisma.booking.findMany;
  const originalBookingCount = prisma.booking.count;
  let bookingWhere;
  prisma.salon.findMany = async () => [
    { id: rootSalonId, parentId: null },
    { id: branchId, parentId: rootSalonId },
  ];
  prisma.booking.findMany = async ({ where }) => {
    bookingWhere = where;
    return [];
  };
  prisma.booking.count = async ({ where }) => {
    bookingWhere = where;
    return 0;
  };
  try {
    const result = await listBillingBookings(
      { salonId: branchId, page: 1, limit: 10 },
      { userId: randomUUID(), roles: ["ADMIN"] },
    );
    const conditions = bookingWhere.AND;
    assert.ok(conditions.some((condition) => condition.salonId === rootSalonId));
    assert.ok(conditions.some((condition) => condition.branchId === branchId));
    assert.deepEqual(
      conditions.find((condition) => condition.status).status.in,
      Object.values(BookingStatus),
    );
    assert.equal(result.pagination.total, 0);
    await assert.rejects(
      listBillingBookings(
        { salonId: rootSalonId, branchId: randomUUID(), page: 1, limit: 10 },
        { userId: randomUUID(), roles: ["ADMIN"] },
      ),
      { code: "SALON_ACCESS_DENIED" },
    );
  } finally {
    prisma.salon.findMany = originalSalonFindMany;
    prisma.booking.findMany = originalBookingFindMany;
    prisma.booking.count = originalBookingCount;
  }
});

test("booking billing search accepts name/mobile query aliases, appointment date, and pagination", () => {
  const query = require("../dist/modules/billing/billing.validation").bookingSearchQuerySchema.parse({
    q: "Rahul Sharma",
    appointmentDate: "2026-11-30",
    page: "2",
    limit: "10",
  });
  assert.equal(query.search, "Rahul Sharma");
  assert.equal(query.page, 2);
  assert.equal(query.limit, 10);
  assert.throws(() => require("../dist/modules/billing/billing.validation").bookingSearchQuerySchema.parse({}));
});

test("billing customer history filters validate date order and pagination", () => {
  assert.deepEqual(customerHistoryQuerySchema.parse({
    startDate: "2026-01-01",
    endDate: "2026-01-31",
  }), {
    startDate: "2026-01-01",
    endDate: "2026-01-31",
    page: 1,
    limit: 20,
  });

  assert.throws(() => customerHistoryQuerySchema.parse({
    startDate: "2026-02-01",
    endDate: "2026-01-31",
  }));
});

test("customer booking filters support salon, branch, dates, status, and pagination", () => {
  const parsed = customerBookingsQuerySchema.parse({
    startDate: "2026-01-01",
    endDate: "2026-12-31",
    status: BookingStatus.DONE,
    page: "2",
    limit: "10",
  });
  assert.equal(parsed.status, BookingStatus.DONE);
  assert.equal(parsed.page, 2);
  assert.equal(parsed.limit, 10);
  assert.throws(() => customerBookingsQuerySchema.parse({
    startDate: "2026-12-31",
    endDate: "2026-01-01",
  }));
});

test("pending billing feed query supports unfiltered, paginated branch/date requests", () => {
  assert.deepEqual(pendingBookingsQuerySchema.parse({}), { page: 1, limit: 20 });
  const query = pendingBookingsQuerySchema.parse({
    branchId: "2f0ef357-c332-42ac-912e-9f4b812f3784",
    startDate: "2026-01-01",
    endDate: "2026-01-31",
    page: "2",
    limit: "10",
  });
  assert.equal(query.page, 2);
  assert.equal(query.limit, 10);
  assert.throws(() => pendingBookingsQuerySchema.parse({ startDate: "2026-02-01", endDate: "2026-01-01" }));
});

test("invoice WhatsApp sharing validates idempotency and signed share tokens", () => {
  const token = `${randomUUID()}.${Date.now() + 60_000}.${"a".repeat(64)}`;
  assert.equal(invoiceShareTokenParamsSchema.parse({ token }).token, token);
  assert.equal(invoiceShareTokenParamsSchema.safeParse({ token: "invalid" }).success, false);
  assert.equal(invoiceWhatsAppShareSchema.parse({ idempotencyKey: "invoice-share-123" }).idempotencyKey, "invoice-share-123");
});

test("manual invoice payment validation accepts optional payment metadata and rejects online confirmation", () => {
  const manual = createInvoicePaymentSchema.parse({
    amount: "12.50",
    method: PaymentMethod.CASH,
    referenceNumber: undefined,
    receivedAt: "2026-11-30T12:00:00.000Z",
  });
  assert.equal(manual.paymentMode, "MANUAL");
  assert.equal(manual.amount, "12.50");
  for (const method of [PaymentMethod.GOOGLE_PAY, PaymentMethod.PHONEPE, PaymentMethod.PAYTM, PaymentMethod.AMAZON_PAY]) {
    assert.equal(createInvoicePaymentSchema.parse({ amount: 100, method }).method, method);
  }
  assert.throws(() => createInvoicePaymentSchema.parse({
    amount: 0,
    method: PaymentMethod.CASH,
  }));
  assert.throws(() => createInvoicePaymentSchema.parse({
    amount: 10,
    method: PaymentMethod.RAZORPAY,
    paymentMode: "ONLINE",
  }));
});

test("billing POS catalog and revision requests validate pagination, audit reasons, and item changes", () => {
  assert.deepEqual(billingCatalogQuerySchema.parse({ search: "spa" }), {
    search: "spa",
    page: 1,
    limit: 20,
  });
  assert.throws(() => billingCatalogQuerySchema.parse({ limit: 101 }));

  const revision = invoiceRevisionSchema.parse({
    reason: "Customer requested an additional service",
    changes: [
      { action: "ADD_SERVICE", serviceId: randomUUID(), quantity: 2, staffId: randomUUID() },
      { action: "ADD_PRODUCT", variantId: randomUUID(), quantity: 1 },
      { action: "UPDATE", itemId: randomUUID(), staffId: null },
      { action: "REMOVE", itemId: randomUUID() },
    ],
  });
  assert.equal(revision.changes.length, 4);
  const gstRevision = invoiceRevisionSchema.parse({
    reason: "GST configuration corrected for this bill",
    gstEnabled: false,
  });
  assert.deepEqual(gstRevision.changes, []);
  assert.equal(gstRevision.applyGst, false);
  assert.equal(invoiceRevisionSchema.safeParse({
    reason: "Conflicting GST toggle",
    gstEnabled: false,
    applyGst: true,
  }).success, false);
  const creditNote = invoiceCreditNoteSchema.parse({
    reason: "Partial service refund",
    items: [{ invoiceItemId: randomUUID(), quantity: 1 }],
    idempotencyKey: "credit-note-test-01",
  });
  assert.equal(creditNote.items[0].quantity, 1);
  assert.equal(invoiceCreditNoteSchema.safeParse({
    reason: "Missing amount and items",
    idempotencyKey: "credit-note-test-02",
  }).success, false);
  assert.equal(invoiceCreditNoteSchema.safeParse({
    amount: 10.001,
    reason: "Invalid precision",
    idempotencyKey: "credit-note-test-03",
  }).success, false);
  assert.equal(invoiceRefundSchema.safeParse({
    paymentId: randomUUID(),
    amount: "10.001",
    reason: "Invalid refund precision",
    idempotencyKey: "refund-test-0001",
  }).success, false);
  assert.equal(invoiceRevisionSchema.parse({
    reason: "Apply eligible coupon",
    couponCode: "WELCOME10",
  }).couponCode, "WELCOME10");
  assert.equal(invoiceRevisionSchema.parse({
    reason: "Remove expired coupon",
    couponCode: null,
  }).couponCode, null);
  assert.throws(() => invoiceRevisionSchema.parse({
    reason: "Empty revision",
    changes: [],
  }));
  assert.throws(() => invoiceRevisionSchema.parse({
    reason: "no",
    changes: [{ action: "ADD_PRODUCT", variantId: randomUUID(), quantity: 0 }],
  }));
});

test("booking inventory estimate returns an empty non-error result without service mappings", async (t) => {
  const bookings = await prisma.booking.findMany({
    where: { services: { some: { serviceId: { not: null } } } },
    select: { id: true, services: { select: { serviceId: true } } },
    take: 100,
  });
  let bookingWithoutMappings;
  for (const booking of bookings) {
    const serviceIds = [...new Set(booking.services.map(({ serviceId }) => serviceId).filter(Boolean))];
    if (!serviceIds.length) continue;
    const mappings = await prisma.serviceInventory.count({
      where: { serviceId: { in: serviceIds }, isActive: true },
    });
    if (!mappings) {
      bookingWithoutMappings = booking;
      break;
    }
  }
  if (!bookingWithoutMappings) {
    t.skip("A booking with an unmapped service is required for this integration test.");
    return;
  }

  const estimate = await estimateBookingInventory(bookingWithoutMappings.id, {
    userId: "booking-inventory-estimate-test",
    roles: ["ADMIN"],
  });
  assert.equal(estimate.available, false);
  assert.equal(estimate.configured, false);
  assert.deepEqual(estimate.items, []);
  assert.match(estimate.message, /No inventory mapping configured/);
});

test("actual consumption can include an active salon product not mapped to the service", async (t) => {
  const bookings = await prisma.booking.findMany({
    where: {
      status: { in: ["PENDING", "CONFIRMED", "CHECKED_IN"] },
      inventoryConsumption: null,
      services: { some: { serviceId: { not: null } } },
    },
    select: {
      id: true,
      salonId: true,
      branchId: true,
      salon: { select: { ownerId: true, parent: { select: { ownerId: true } } } },
      services: { select: { serviceId: true } },
    },
    take: 50,
  });
  let fixture;
  for (const booking of bookings) {
    const ownerId = booking.salon.parent?.ownerId ?? booking.salon.ownerId;
    if (!await hasFeature(ownerId, "inventory_management")) continue;
    const serviceId = booking.services.find(({ serviceId }) => serviceId)?.serviceId;
    if (!serviceId) continue;
    const stocks = await prisma.inventoryStock.findMany({
      where: {
        salonId: booking.salonId,
        ...(booking.branchId ? { OR: [{ branchId: booking.branchId }, { branchId: null }] } : { branchId: null }),
        vendorProduct: { listingStatus: "ACTIVE" },
        variant: { status: "ACTIVE", product: { status: "ACTIVE" } },
      },
      include: { variant: true, vendorProduct: { select: { vendorId: true } } },
      take: 50,
    });
    for (const stock of stocks) {
      if (stock.vendorProduct.vendorId !== ownerId) continue;
      const mapping = await prisma.serviceInventory.findUnique({
        where: { serviceId_stockId: { serviceId, stockId: stock.id } },
        select: { id: true },
      });
      if (mapping) continue;
      const unit = stock.variant.volume !== null ? "ML"
        : stock.variant.weight !== null ? "GRAM" : "PIECE";
      try {
        packageSizeInConsumptionUnits(unit, stock.variant);
        fixture = { booking, ownerId, serviceId, stock, unit };
        break;
      } catch (error) {
        if (error.code !== "INCOMPATIBLE_INVENTORY_UNIT") throw error;
      }
    }
    if (fixture) break;
  }
  if (!fixture) {
    t.skip("A pending booking, enabled inventory plan, and unmapped active salon stock item are required.");
    return;
  }

  const actor = { userId: "actual-consumption-test", roles: ["ADMIN"] };
  const transactionActorId = randomUUID();
  let transactionIds = [];
  try {
    const options = await listBookingInventoryProducts(fixture.booking.id, actor);
    assert.ok(options.some(({ stockId }) => stockId === fixture.stock.id));
    const saved = await replaceDraftBookingInventoryConsumption(fixture.booking.id, actor, [{
      stockId: fixture.stock.id,
      serviceId: fixture.serviceId,
      quantity: fixture.unit === "PIECE" ? 1 : 0.25,
      unit: fixture.unit,
    }]);
    assert.equal(saved.finalized, false);
    assert.equal(saved.items.length, 1);
    assert.equal(saved.items[0].stockId, fixture.stock.id);
    await prisma.$transaction((tx) =>
      syncBookingInventoryConsumption(tx, fixture.booking.id, false, transactionActorId));
    const persisted = await getBookingInventoryConsumption(fixture.booking.id, actor);
    assert.equal(persisted.items.length, 1, "intermediate booking status updates must preserve draft consumption");
    assert.equal(persisted.items[0].unit, fixture.unit);
    const stockBefore = await prisma.inventoryStock.findUniqueOrThrow({
      where: { id: fixture.stock.id },
      select: { quantity: true },
    });
    const expectedStockUnits = (fixture.unit === "PIECE" ? 1 : 0.25)
      / packageSizeInConsumptionUnits(fixture.unit, fixture.stock.variant);
    await prisma.$transaction(async (tx) => {
      await syncBookingInventoryConsumption(tx, fixture.booking.id, true, transactionActorId);
      const afterFirstCompletion = await tx.inventoryStock.findUniqueOrThrow({
        where: { id: fixture.stock.id },
        select: { quantity: true },
      });
      await syncBookingInventoryConsumption(tx, fixture.booking.id, true, transactionActorId);
      const afterRepeatedCompletion = await tx.inventoryStock.findUniqueOrThrow({
        where: { id: fixture.stock.id },
        select: { quantity: true },
      });
      assert.ok(Math.abs(Number(stockBefore.quantity) - Number(afterFirstCompletion.quantity) - expectedStockUnits) < 0.000001);
      assert.equal(Number(afterRepeatedCompletion.quantity), Number(afterFirstCompletion.quantity));
      const outTransactions = await tx.inventoryTransaction.findMany({
        where: { bookingId: fixture.booking.id, createdById: transactionActorId, type: "OUT" },
        select: { id: true, consumptionQuantity: true, consumptionUnit: true },
      });
      assert.equal(outTransactions.length, 1);
      assert.equal(Number(outTransactions[0].consumptionQuantity), fixture.unit === "PIECE" ? 1 : 0.25);
      assert.equal(outTransactions[0].consumptionUnit, fixture.unit);
      transactionIds = outTransactions.map(({ id }) => id);
      await syncBookingInventoryConsumption(tx, fixture.booking.id, false, transactionActorId);
      const afterReversal = await tx.inventoryStock.findUniqueOrThrow({
        where: { id: fixture.stock.id },
        select: { quantity: true },
      });
      assert.ok(Math.abs(Number(afterReversal.quantity) - Number(stockBefore.quantity)) < 0.000001);
      const reversalTransactions = await tx.inventoryTransaction.findMany({
        where: { bookingId: fixture.booking.id, createdById: transactionActorId, type: "RETURN" },
        select: { id: true },
      });
      transactionIds.push(...reversalTransactions.map(({ id }) => id));
    });
  } finally {
    await prisma.bookingInventoryConsumptionItem.deleteMany({ where: { bookingId: fixture.booking.id } });
    await prisma.bookingInventoryConsumption.deleteMany({ where: { bookingId: fixture.booking.id, consumedAt: null } });
    if (transactionIds.length) {
      await prisma.inventoryTransaction.deleteMany({ where: { id: { in: transactionIds } } });
    }
  }
});

test("completed bookings remain selectable for booking-based invoices", async (t) => {
  const booking = await prisma.booking.findFirst({
    where: { status: "DONE", billingInvoice: null, bookingDate: { lte: new Date() } },
    select: { id: true, bookingNumber: true, customerId: true, salonId: true, branchId: true },
    orderBy: { bookingDate: "desc" },
  });
  if (!booking?.bookingNumber) {
    t.skip("A completed booking without an invoice is required for this integration test.");
    return;
  }

  const actor = { userId: "booking-invoice-test", roles: ["ADMIN"] };
  let invoiceId;
  try {
    const beforeInvoice = await searchCompletedBookings({ bookingNumber: booking.bookingNumber }, actor);
    assert.ok(beforeInvoice.some(({ bookingId }) => bookingId === booking.id));
    const selectedBooking = await getCompletedBookingForBilling(booking.id, actor);
    assert.ok(selectedBooking.services.every((service) => service.bookingServiceId && service.price !== undefined));
    assert.equal(selectedBooking.appointmentDate.getTime(), selectedBooking.bookingDate.getTime());
    assert.equal(selectedBooking.startTime.getTime(), selectedBooking.bookingDate.getTime());
    assert.equal(
      selectedBooking.endTime.getTime(),
      selectedBooking.startTime.getTime() + selectedBooking.durationMinutes * 60_000,
    );
    assert.equal(typeof selectedBooking.appointmentLocalDate, "string");
    assert.ok(Object.hasOwn(selectedBooking, "advancePayment"));
    assert.ok(Object.hasOwn(selectedBooking, "paymentStatus"));
    assert.equal(selectedBooking.canGenerateInvoice, true);
    const recentBookings = await listBillingBookings({ bookingNumber: booking.bookingNumber, page: 1, limit: 10 }, actor);
    assert.ok(recentBookings.items.some(({ bookingId }) => bookingId === booking.id));
    const paymentFilteredBookings = await listBillingBookings({
      bookingNumber: booking.bookingNumber,
      paymentStatus: recentBookings.items[0].payment.paymentStatus,
      page: 1,
      limit: 10,
    }, actor);
    assert.ok(paymentFilteredBookings.items.some(({ bookingId }) => bookingId === booking.id));
    const searchedBookings = await searchBillingBookings({ bookingNumber: booking.bookingNumber, page: 1, limit: 10 }, actor);
    assert.equal(searchedBookings.customers[0].latestBooking.bookingId, booking.id);
    const customerBookings = await getCustomerBookings(booking.customerId, actor, {
      salonId: booking.salonId,
      ...(booking.branchId ? { branchId: booking.branchId } : {}),
      page: 1,
      limit: 10,
    });
    assert.ok(customerBookings.bookings.some(({ bookingId }) => bookingId === booking.id));
    assert.ok(customerBookings.bookings.find(({ bookingId }) => bookingId === booking.id).services.length > 0);
    const bookedRows = await prisma.bookingService.findMany({
      where: { bookingId: booking.id },
      select: { serviceId: true, comboId: true },
    });
    const comboRows = await prisma.comboItem.findMany({
      where: { comboId: { in: bookedRows.map(({ comboId }) => comboId).filter(Boolean) } },
      select: { serviceId: true },
    });
    const bookedServiceIds = [
      ...bookedRows.map(({ serviceId }) => serviceId).filter(Boolean),
      ...comboRows.map(({ serviceId }) => serviceId),
    ];
    const extraService = await prisma.service.findFirst({
      where: {
        salonId: { in: [booking.salonId, ...(booking.branchId ? [booking.branchId] : [])] },
        isActive: true,
        ...(bookedServiceIds.length ? { id: { notIn: bookedServiceIds } } : {}),
      },
      select: { id: true },
    });
    const additionalService = extraService
      ? await prisma.service.findFirst({
        where: {
          salonId: { in: [booking.salonId, ...(booking.branchId ? [booking.branchId] : [])] },
          isActive: true,
          id: { notIn: [...bookedServiceIds, extraService.id] },
        },
        select: { id: true },
      })
      : null;
    const bookingServiceCount = await prisma.bookingService.count({ where: { bookingId: booking.id } });
    const invoice = await generateInvoice({
      source: "BOOKING",
      bookingId: booking.id,
      taxType: "CGST_SGST",
      additionalProducts: [],
      ...(additionalService ? { additionalServices: [{ serviceId: additionalService.id, quantity: 1 }] } : {}),
    }, actor);
    invoiceId = invoice.id;
    assert.equal(invoice.source, "BOOKING");
    assert.equal(invoice.bookingId, booking.id);
    if (additionalService) {
      const additionalLine = invoice.items.find((item) => item.serviceId === additionalService.id);
      assert.equal(additionalLine?.source, "UPSELL");
      assert.equal(additionalLine?.bookingServiceId, null);
      assert.equal(await prisma.bookingService.count({ where: { bookingId: booking.id } }), bookingServiceCount);
    }
    await assert.rejects(() => generateInvoice({
      source: "BOOKING",
      bookingId: booking.id,
      additionalProducts: [],
    }, actor), (error) => error.code === "INVOICE_ALREADY_EXISTS" && error.existingInvoiceId === invoice.id);
    if (extraService) {
      const withExtraService = await addUpsellServices(
        invoice.id,
        actor,
        { items: [{ serviceId: extraService.id, quantity: 1 }] },
        `booking-upsell-${randomUUID()}`,
      );
      const extraLine = withExtraService.items.find((item) => item.serviceId === extraService.id);
      assert.equal(extraLine?.source, "UPSELL");
      assert.equal(extraLine?.bookingServiceId, null);
      assert.equal(await prisma.bookingService.count({ where: { bookingId: booking.id } }), bookingServiceCount);
    }
    const alreadyBilled = await getCompletedBookingForBilling(booking.id, actor);
    assert.equal(alreadyBilled.billingStatus, "ALREADY_BILLED");
    assert.equal(alreadyBilled.existingInvoice.id, invoice.id);
    assert.ok(alreadyBilled.existingInvoice.items.length > 0);
    const searchResults = await searchCompletedBookings({ bookingNumber: booking.bookingNumber }, actor);
    assert.equal(searchResults.some(({ bookingId }) => bookingId === booking.id), false);
  } finally {
    if (invoiceId) {
      await prisma.billingUpsellHistory.deleteMany({ where: { invoiceId } });
      await prisma.payment.updateMany({ where: { invoiceId }, data: { invoiceId: null } });
      await prisma.billingInvoice.delete({ where: { id: invoiceId } });
    }
  }
});

test("booking invoice generation adds catalog services once and returns the existing invoice on duplicates", async (t) => {
  const [admin, salon, customer] = await Promise.all([
    prisma.user.findFirst({
      where: { roles: { some: { role: { name: "ADMIN" } } }, isActive: true },
      select: { id: true },
    }),
    prisma.salon.findFirst({
      where: { isActive: true, parentId: null },
      select: { id: true },
    }),
    prisma.user.findFirst({ where: { isActive: true }, select: { id: true } }),
  ]);
  if (!admin || !salon || !customer) {
    t.skip("An active administrator, salon, and customer are required for booking invoice integration.");
    return;
  }
  const additionalService = await prisma.service.findFirst({
    where: { salonId: salon.id, isActive: true },
    select: { id: true },
  });
  if (!additionalService) {
    t.skip("An active salon service is required for booking invoice integration.");
    return;
  }

  const booking = await prisma.booking.create({
    data: {
      salonId: salon.id,
      customerId: customer.id,
      bookingDate: new Date(Date.now() + 60 * 60 * 1000),
      status: BookingStatus.DONE,
      totalAmount: 100,
      finalAmount: 100,
      services: { create: [{ name: "Billing integration base service", price: 100 }] },
    },
    select: { id: true },
  });
  const actor = { userId: admin.id, roles: ["ADMIN"], salonId: salon.id };
  let invoiceId;
  try {
    const bookingForBilling = await getCompletedBookingForBilling(booking.id, actor);
    assert.equal(bookingForBilling.canGenerateInvoice, true);
    const selectableBookings = await searchCompletedBookings({ search: booking.id }, actor);
    assert.ok(selectableBookings.some(({ bookingId }) => bookingId === booking.id));
    const serviceRate = await prisma.salonGSTRate.findUnique({
      where: { salonId_category: { salonId: salon.id, category: "SERVICE" } },
      select: { gstRate: true, isActive: true },
    });
    assert.ok(serviceRate?.isActive, "An active service GST rate is required for this integration test.");
    const invoice = await generateInvoice({
      source: "BOOKING",
      bookingId: booking.id,
      additionalProducts: [],
      additionalServices: [{ serviceId: additionalService.id, quantity: 1 }],
      applyGst: true,
    }, actor);
    invoiceId = invoice.id;
    assert.equal(invoice.taxMode, "GST");
    const expectedGst = Math.round(Number(invoice.subtotal) * Number(serviceRate.gstRate) / 100 * 100) / 100;
    assert.equal(Number(invoice.serviceGstRate), Number(serviceRate.gstRate));
    assert.equal(Number(invoice.productGst), 0);
    assert.equal(Number(invoice.totalGst), expectedGst);
    assert.equal(Number(invoice.grandTotal), Number(invoice.subtotal) + expectedGst);
    const addedLine = invoice.items.find((item) => item.serviceId === additionalService.id);
    assert.equal(addedLine?.source, "UPSELL");
    assert.equal(addedLine?.bookingServiceId, null);
    assert.equal(await prisma.bookingService.count({ where: { bookingId: booking.id } }), 1);
    await assert.rejects(() => generateInvoice({
      source: "BOOKING",
      bookingId: booking.id,
      additionalProducts: [],
    }, actor), (error) => error.code === "INVOICE_ALREADY_EXISTS" && error.existingInvoiceId === invoice.id);
  } finally {
    if (invoiceId) await prisma.billingInvoice.delete({ where: { id: invoiceId } });
    await prisma.booking.delete({ where: { id: booking.id } });
  }
});

test("Billing API creates, pays, lists, and renders an independent invoice", async (t) => {
  const [admin, salon] = await Promise.all([
    prisma.user.findFirst({
      where: { roles: { some: { role: { name: "ADMIN" } } }, isActive: true },
      select: { id: true },
    }),
    prisma.salon.findFirst({
      where: { isActive: true, parentId: null },
      select: { id: true, ownerId: true },
    }),
  ]);
  if (!admin || !salon) {
    t.skip("An active administrator and salon are required for the Billing API test.");
    return;
  }

  const app = require("../dist/app").default;
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const token = jwt.sign(
    { userId: admin.id, roles: ["ADMIN"], salonId: salon.id },
    process.env.JWT_SECRET,
  );
  const request = async (path, method, body, extraHeaders = {}) => {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...extraHeaders,
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const contentType = response.headers.get("content-type") ?? "";
    return {
      status: response.status,
      headers: response.headers,
      body: contentType.includes("application/json") ? await response.json() : await response.text(),
    };
  };
  let invoiceId;
  let gstInvoiceId;
  let addedInvoiceId;
  let addedProductId;
  let addedStockId;
  let automaticInvoiceId;
  const automaticBookingIds = [];
  const automaticBookings = {};
  try {
    const emptyInvoices = await request("/api/v1/billing/invoices?search=missing-billing-test-record", "GET");
    assert.equal(emptyInvoices.status, 200);
    assert.equal(emptyInvoices.body.message, "No billing records found");
    assert.deepEqual(emptyInvoices.body.data.invoices, []);
    assert.deepEqual(emptyInvoices.body.data.data, []);
    assert.equal(emptyInvoices.body.data.pagination.total, 0);
    assert.equal(emptyInvoices.body.data.pagination.totalPages, 0);
    const dashboard = await request("/api/v1/billing/dashboard", "GET");
    assert.equal(dashboard.status, 200, JSON.stringify(dashboard.body));
    for (const field of ["todayRevenue", "totalInvoices", "paidInvoices", "partiallyPaidInvoices", "unpaidInvoices", "outstandingAmount", "revenueSeries", "paymentMethods"]) {
      assert.ok(Object.hasOwn(dashboard.body.data, field), `missing dashboard field: ${field}`);
    }
    const customerSearch = await request("/api/v1/billing/search-customer?mobile=9876500000", "GET");
    assert.equal(customerSearch.status, 200, JSON.stringify(customerSearch.body));
    assert.deepEqual(customerSearch.body.data.bookings, []);
    for (const status of ["PENDING", "CONFIRMED", "CHECKED_IN", "DONE", "CANCELLED", "NO_SHOW"]) {
      const fixture = await prisma.booking.create({
        data: {
          salonId: salon.id,
          customerId: admin.id,
          bookingNumber: `BILLING-AUTO-${status}-${randomUUID()}`,
          bookingDate: new Date("2999-12-31T12:00:00.000Z"),
          status,
          totalAmount: 100,
          finalAmount: 100,
          services: { create: { name: `Billing automatic ${status}`, price: 50, quantity: 2 } },
        },
        select: { id: true, bookingNumber: true },
      });
      automaticBookings[status] = fixture;
      automaticBookingIds.push(fixture.id);
    }
    const priorityBooking = await prisma.booking.create({
      data: {
        salonId: salon.id,
        customerId: admin.id,
        bookingNumber: `BILLING-AUTO-PRIORITY-${randomUUID()}`,
        bookingDate: new Date("2026-12-08T12:00:00.000Z"),
        status: "CONFIRMED",
        totalAmount: 100,
        finalAmount: 100,
        services: { create: { name: "Billing priority service", price: 50, quantity: 2 } },
      },
      select: { id: true },
    });
    automaticBookings.PRIORITY_CONFIRMED = priorityBooking;
    automaticBookingIds.push(priorityBooking.id);
    const billedFixture = await prisma.booking.create({
      data: {
        salonId: salon.id,
        customerId: admin.id,
        bookingNumber: `BILLING-AUTO-DONE-INVOICED-${randomUUID()}`,
        bookingDate: new Date("2026-12-08T12:00:00.000Z"),
        status: "DONE",
        totalAmount: 100,
        finalAmount: 100,
        services: { create: { name: "Billing automatic invoiced service", price: 50, quantity: 2 } },
      },
      select: { id: true, bookingNumber: true },
    });
    automaticBookings.BILLED_DONE = billedFixture;
    automaticBookingIds.push(billedFixture.id);
    const automaticInvoice = await request("/api/v1/billing/invoices", "POST", {
      source: "BOOKING",
      bookingId: billedFixture.id,
      additionalProducts: [],
    });
    assert.equal(automaticInvoice.status, 201, JSON.stringify(automaticInvoice.body));
    automaticInvoiceId = automaticInvoice.body.data.id;
    const customDashboard = await request("/api/v1/billing/dashboard?period=custom&startDate=2026-01-01&endDate=2026-12-31", "GET");
    assert.equal(customDashboard.status, 200, JSON.stringify(customDashboard.body));
    const compatibleFilters = await request("/api/v1/billing/invoices?paymentStatus=PARTIAL&paymentMethod=ONLINE&startDate=2026-01-01&endDate=2026-12-31", "GET");
    assert.equal(compatibleFilters.status, 200, JSON.stringify(compatibleFilters.body));
    const bookings = await request("/api/v1/billing/bookings?status=DONE&page=1&limit=1", "GET");
    assert.equal(bookings.status, 200, JSON.stringify(bookings.body));
    assert.ok(Array.isArray(bookings.body.data));
    const defaultBookings = await request("/api/v1/billing/bookings?page=1&limit=100", "GET");
    assert.equal(defaultBookings.status, 200, JSON.stringify(defaultBookings.body));
    assert.ok(defaultBookings.body.data.some(({ bookingId }) => bookingId === automaticBookings.CONFIRMED.id));
    assert.ok(defaultBookings.body.data.some(({ bookingId }) => bookingId === automaticBookings.DONE.id));
    assert.ok(defaultBookings.body.data.some(({ bookingId }) => bookingId === automaticBookings.PENDING.id));
    assert.ok(defaultBookings.body.data.some(({ bookingId }) => bookingId === automaticBookings.CHECKED_IN.id));
    assert.ok(defaultBookings.body.data.some(({ bookingId }) => bookingId === automaticBookings.CANCELLED.id));
    assert.ok(defaultBookings.body.data.some(({ bookingId }) => bookingId === automaticBookings.NO_SHOW.id));
    assert.ok(defaultBookings.body.data.every(({ bookingStatus }) =>
      ["PENDING", "CONFIRMED", "CHECKED_IN", "DONE", "CANCELLED", "NO_SHOW"].includes(bookingStatus)));
    const autoBooking = defaultBookings.body.data.find(({ bookingId }) => bookingId === automaticBookings.CONFIRMED.id);
    const billedResponse = await request(`/api/v1/billing/bookings?bookingNumber=${encodeURIComponent(automaticBookings.BILLED_DONE.bookingNumber)}&billingStatus=DRAFT`, "GET");
    assert.equal(billedResponse.status, 200, JSON.stringify(billedResponse.body));
    assert.equal(billedResponse.body.data.length, 1);
    const billedBooking = billedResponse.body.data[0];
    assert.equal(billedBooking.billingStatus, "DRAFT");
    assert.equal(billedBooking.existingInvoiceId, automaticInvoiceId);
    assert.equal(billedBooking.invoice.id, automaticInvoiceId);
    const priorityBookings = await request("/api/v1/billing/bookings?bookingDate=2026-12-08&limit=100", "GET");
    assert.equal(priorityBookings.status, 200, JSON.stringify(priorityBookings.body));
    const priorityConfirmedIndex = priorityBookings.body.data.findIndex(({ bookingId }) => bookingId === automaticBookings.PRIORITY_CONFIRMED.id);
    const priorityBilledIndex = priorityBookings.body.data.findIndex(({ bookingId }) => bookingId === automaticBookings.BILLED_DONE.id);
    assert.ok(priorityConfirmedIndex >= 0);
    assert.ok(priorityBilledIndex >= 0);
    assert.ok(priorityBilledIndex < priorityConfirmedIndex);
    assert.equal(autoBooking.billingStatus, "NOT_BILLED");
    assert.equal(autoBooking.amountSummary.originalSubtotal, 100);
    assert.equal(autoBooking.amountSummary.grandTotal, 100);
    assert.equal(autoBooking.customer.id, admin.id);
    assert.equal(autoBooking.products.length, 0);
    assert.equal(autoBooking.services.length, 1);
    assert.equal(autoBooking.services[0].originalUnitPrice, 50);
    assert.equal(autoBooking.services[0].quantity, 2);
    assert.equal(autoBooking.services[0].total, 100);
    assert.equal(
      Date.parse(autoBooking.endTime) - Date.parse(autoBooking.startTime),
      autoBooking.durationMinutes * 60_000,
    );
    const completedAlias = await request(`/api/v1/billing/bookings?status=COMPLETED&bookingNumber=${encodeURIComponent(automaticBookings.DONE.bookingNumber)}`, "GET");
    assert.equal(completedAlias.status, 200, JSON.stringify(completedAlias.body));
    assert.equal(completedAlias.body.data.length, 1);
    assert.equal(completedAlias.body.data[0].bookingStatus, "DONE");
    const bookingNumberSearch = await request(`/api/v1/billing/search-customer?bookingNumber=${encodeURIComponent(automaticBookings.CONFIRMED.bookingNumber)}`, "GET");
    assert.equal(bookingNumberSearch.status, 200, JSON.stringify(bookingNumberSearch.body));
    assert.ok(bookingNumberSearch.body.data.bookings.some(({ bookingId }) => bookingId === automaticBookings.CONFIRMED.id));
    const bookingCustomer = await prisma.user.findUnique({
      where: { id: admin.id },
      select: { phone: true, countryCode: true, firstName: true, lastName: true, email: true },
    });
    const searchByMobile = await request(`/api/v1/billing/search-customer?mobile=${encodeURIComponent(`${bookingCustomer.countryCode}${bookingCustomer.phone}`)}`, "GET");
    assert.equal(searchByMobile.status, 200, JSON.stringify(searchByMobile.body));
    assert.ok(searchByMobile.body.data.bookings.some(({ bookingId }) => bookingId === automaticBookings.CONFIRMED.id));
    assert.ok(searchByMobile.body.data.bookings.some(({ bookingId }) => bookingId === automaticBookings.DONE.id));
    const searchByName = await request(`/api/v1/billing/search-customer?name=${encodeURIComponent(`${bookingCustomer.firstName} ${bookingCustomer.lastName ?? ""}`.trim())}`, "GET");
    assert.equal(searchByName.status, 200, JSON.stringify(searchByName.body));
    assert.ok(searchByName.body.data.bookings.some(({ bookingId }) => bookingId === automaticBookings.CONFIRMED.id));
    if (bookingCustomer.email) {
      const searchByEmail = await request(`/api/v1/billing/search-customer?email=${encodeURIComponent(bookingCustomer.email)}`, "GET");
      assert.equal(searchByEmail.status, 200, JSON.stringify(searchByEmail.body));
      assert.ok(searchByEmail.body.data.bookings.some(({ bookingId }) => bookingId === automaticBookings.DONE.id));
    }
    const recentBookings = await request("/api/v1/billing/recent-bookings?page=1&limit=1", "GET");
    assert.equal(recentBookings.status, 200, JSON.stringify(recentBookings.body));
    assert.ok(Array.isArray(recentBookings.body.data.bookings));
    const latestBooking = recentBookings.body.data.bookings[0];
    if (latestBooking) {
      assert.equal(typeof latestBooking.paymentStatus, "string");
      assert.equal(typeof latestBooking.invoice.exists, "boolean");
      const byBookingNumber = await request(`/api/v1/billing/bookings/search?bookingNumber=${encodeURIComponent(latestBooking.bookingNumber ?? latestBooking.bookingId)}`, "GET");
      assert.equal(byBookingNumber.status, 200, JSON.stringify(byBookingNumber.body));
      assert.equal(byBookingNumber.body.data.customers[0].latestBooking.bookingId, latestBooking.bookingId);
      const bookingDetails = await request(`/api/v1/billing/bookings/${latestBooking.bookingId}`, "GET");
      assert.equal(bookingDetails.status, 200, JSON.stringify(bookingDetails.body));
      assert.ok(Object.hasOwn(bookingDetails.body.data, "canGenerateInvoice"));
      assert.equal(
        Date.parse(bookingDetails.body.data.appointmentDate),
        Date.parse(bookingDetails.body.data.bookingDate),
      );
      assert.equal(
        Date.parse(bookingDetails.body.data.startTime),
        Date.parse(bookingDetails.body.data.bookingDate),
      );
      assert.equal(
        Date.parse(bookingDetails.body.data.endTime) - Date.parse(bookingDetails.body.data.startTime),
        bookingDetails.body.data.durationMinutes * 60_000,
      );
      assert.equal(typeof bookingDetails.body.data.appointmentLocalDate, "string");
      const filteredByPayment = await request(`/api/v1/billing/recent-bookings?bookingNumber=${encodeURIComponent(latestBooking.bookingNumber ?? latestBooking.bookingId)}&paymentStatus=${latestBooking.paymentStatus}`, "GET");
      assert.equal(filteredByPayment.status, 200, JSON.stringify(filteredByPayment.body));
      assert.ok(filteredByPayment.body.data.bookings.some(({ bookingId }) => bookingId === latestBooking.bookingId));
    }
    const alreadyInvoicedBooking = await prisma.booking.findFirst({
      where: { billingInvoice: { isNot: null } },
      select: { id: true },
    });
    if (alreadyInvoicedBooking) {
      const duplicateBookingInvoice = await request("/api/v1/billing", "POST", { bookingId: alreadyInvoicedBooking.id });
      assert.equal(duplicateBookingInvoice.status, 200, JSON.stringify(duplicateBookingInvoice.body));
      assert.equal(duplicateBookingInvoice.body.existingInvoice, true);
      assert.equal(duplicateBookingInvoice.body.invoiceId, duplicateBookingInvoice.body.data.id);
      assert.equal(duplicateBookingInvoice.body.data.bookingId, alreadyInvoicedBooking.id);
    }
    const createAliasValidation = await request("/api/v1/billing", "POST", {});
    assert.equal(createAliasValidation.status, 400);
    const couponValidation = await request("/api/v1/billing/coupons/validate", "POST", {});
    assert.equal(couponValidation.status, 400);

    const created = await request("/api/v1/billing/invoices", "POST", {
      source: "INDEPENDENT",
      customer: { name: "Independent API Test", mobile: "9876500001" },
      items: [
        { name: "Walk-in service", category: "Testing", quantity: 1, unitPrice: 100 },
        { name: "Retail serum", category: "Hair Care", itemType: "PRODUCT", sku: "API-TEST-SERUM", quantity: 1, unitPrice: 25 },
      ],
      applyGst: false,
      taxType: "CGST_SGST",
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    invoiceId = created.body.data.id;
    assert.equal(created.body.data.bookingId, null);
    assert.equal(created.body.data.source, "INDEPENDENT");
    assert.equal(created.body.data.status, BillingInvoiceStatus.DRAFT);
    assert.equal(created.body.data.gstEnabled, false);
    assert.equal(Number(created.body.data.totalGst), 0);
    assert.equal(Number(created.body.data.grandTotal), 125);
    assert.equal(created.body.data.gstEnabled, created.body.data.taxMode === "GST");
    assert.ok(created.body.data.taxCalculationSnapshot);
    assert.equal(created.body.data.taxCalculationSnapshot.items.length, 2);
    assert.equal(
      created.body.data.taxCalculationSnapshot.items.reduce((sum, item) => sum + Number(item.totalGst ?? Number(item.cgst) + Number(item.sgst) + Number(item.igst)), 0),
      Number(created.body.data.totalGst),
    );
    const gstConfiguration = await request("/api/v1/billing/gst/configuration", "GET");
    assert.equal(gstConfiguration.status, 200, JSON.stringify(gstConfiguration.body));
    const gstDetails = await request(`/api/v1/billing/${invoiceId}/gst`, "GET");
    assert.equal(gstDetails.status, 200, JSON.stringify(gstDetails.body));
    assert.equal(gstDetails.body.data.gstEnabled, created.body.data.gstEnabled);
    const gstUpdate = await request(`/api/v1/billing/${invoiceId}/gst`, "PUT", {
      reason: "Verify GST checkbox persistence",
      gstEnabled: false,
    }, { "Idempotency-Key": "gst-toggle-test-01" });
    if (gstConfiguration.body.data.configured) {
      assert.equal(gstUpdate.status, 422, JSON.stringify(gstUpdate.body));
      assert.equal(gstUpdate.body.code, "GST_REQUIRED_FOR_REGISTERED_SALON");
    } else {
      assert.equal(gstUpdate.status, 200, JSON.stringify(gstUpdate.body));
      assert.equal(gstUpdate.body.data.gstEnabled, false);
      const revisedGST = await request(`/api/v1/billing/${invoiceId}/gst`, "GET");
      assert.equal(revisedGST.body.data.revisions.length, 1);
    }
    const rootInvoiceDetails = await request(`/api/v1/billing/${invoiceId}`, "GET");
    assert.equal(rootInvoiceDetails.status, 200, JSON.stringify(rootInvoiceDetails.body));
    const invoiceList = await request("/api/v1/billing/invoices?search=Independent%20API%20Test", "GET");
    assert.equal(invoiceList.status, 200);
    assert.equal(invoiceList.body.data.invoices[0].id, invoiceId);
    assert.equal(invoiceList.body.data.data[0].customer.name, "Independent API Test");
    const invoiceDetails = await request(`/api/v1/billing/invoices/${invoiceId}`, "GET");
    assert.equal(invoiceDetails.status, 200);
    assert.equal(invoiceDetails.body.data.customer.name, "Independent API Test");
    assert.equal(Number(invoiceDetails.body.data.balance), Number(created.body.data.balanceDue));
    assert.equal(invoiceDetails.body.data.payments.length, 0);
    assert.equal(invoiceDetails.body.data.items[1].itemType, "PRODUCT");
    assert.equal(invoiceDetails.body.data.items[1].sku, "API-TEST-SERUM");
    const customerId = created.body.data.customerId;
    assert.ok(customerId);
    const customerRecord = await prisma.user.findUnique({ where: { id: customerId }, select: { email: true } });
    const emailSearch = await request(`/api/v1/billing/search-customer?search=${encodeURIComponent(customerRecord.email)}`, "GET");
    assert.equal(emailSearch.status, 200, JSON.stringify(emailSearch.body));
    assert.ok(emailSearch.body.data.customers.some((customer) => customer.id === customerId));
    const emptyCustomerContext = await request(`/api/v1/billing/customers/${customerId}/initialize`, "GET");
    assert.equal(emptyCustomerContext.status, 200, JSON.stringify(emptyCustomerContext.body));
    assert.equal(emptyCustomerContext.body.data.billingReady, true);
    assert.equal(emptyCustomerContext.body.data.statistics.totalVisits, 0);
    assert.deepEqual(emptyCustomerContext.body.data.billingHistory, []);

    const additionService = await prisma.service.findFirst({
      where: { salonId: salon.id, isActive: true },
      select: { id: true, basePrice: true },
    });
    assert.ok(additionService, "An active service in the test salon is required for invoice additions.");
    const additionProduct = await prisma.product.create({
      data: {
        name: `Billing API Product ${randomUUID()}`,
        slug: `billing-api-product-${randomUUID()}`,
        status: "ACTIVE",
        variants: {
          create: {
            name: "Single",
            sku: `BILL-${randomUUID()}`,
            status: "ACTIVE",
          },
        },
      },
      include: { variants: true },
    });
    addedProductId = additionProduct.id;
    const additionVendorProduct = await prisma.vendorProduct.create({
      data: {
        vendorId: salon.ownerId,
        productId: additionProduct.id,
        salonId: salon.id,
        isListed: true,
        listingStatus: "ACTIVE",
        sellingPrice: 65,
      },
    });
    const additionStock = await prisma.inventoryStock.create({
      data: {
        vendorProductId: additionVendorProduct.id,
        variantId: additionProduct.variants[0].id,
        salonId: salon.id,
        quantity: 20,
      },
    });
    addedStockId = additionStock.id;

    const addedInvoice = await request("/api/v1/billing/invoices", "POST", {
      source: "INDEPENDENT",
      customer: { name: "Invoice Items API Test", mobile: `987${String(Date.now()).slice(-7)}` },
      items: [{ name: "Initial line", quantity: 1, unitPrice: 10 }],
    });
    assert.equal(addedInvoice.status, 201, JSON.stringify(addedInvoice.body));
    addedInvoiceId = addedInvoice.body.data.id;
    const serviceAdditionKey = `service-${randomUUID()}`;
    const serviceAdditionPayload = { items: [{ serviceId: additionService.id, quantity: 2 }] };
    const addedServices = await request(
      `/api/v1/billing/invoices/${addedInvoiceId}/services`,
      "POST",
      serviceAdditionPayload,
      { "Idempotency-Key": serviceAdditionKey },
    );
    assert.equal(addedServices.status, 200, JSON.stringify(addedServices.body));
    assert.ok(addedServices.body.data.items.some((item) =>
      item.serviceId === additionService.id && Number(item.unitPrice) === additionService.basePrice && item.quantity === 2));
    const serviceAdditionRetry = await request(
      `/api/v1/billing/invoices/${addedInvoiceId}/services`,
      "POST",
      serviceAdditionPayload,
      { "Idempotency-Key": serviceAdditionKey },
    );
    assert.equal(serviceAdditionRetry.status, 200, JSON.stringify(serviceAdditionRetry.body));
    assert.equal(serviceAdditionRetry.body.data.items.filter((item) => item.serviceId === additionService.id).length, 1);
    const productAdditionKey = `product-${randomUUID()}`;
    const productAdditionPayload = { items: [{ variantId: additionProduct.variants[0].id, quantity: 2 }] };
    const addedProducts = await request(
      `/api/v1/billing/invoices/${addedInvoiceId}/products`,
      "POST",
      productAdditionPayload,
      { "Idempotency-Key": productAdditionKey },
    );
    assert.equal(addedProducts.status, 200, JSON.stringify(addedProducts.body));
    assert.ok(addedProducts.body.data.items.some((item) =>
      item.productId === additionProduct.variants[0].id && Number(item.unitPrice) === 65 && item.quantity === 2));
    assert.equal(Number((await prisma.inventoryStock.findUnique({ where: { id: addedStockId } })).quantity), 20);
    const invoiceFilteredByCustomer = await request(
      `/api/v1/billing/invoices?customerId=${addedInvoice.body.data.customerId}&invoiceStatus=DRAFT`,
      "GET",
    );
    assert.equal(invoiceFilteredByCustomer.status, 200, JSON.stringify(invoiceFilteredByCustomer.body));
    assert.ok(invoiceFilteredByCustomer.body.data.invoices.some(({ id }) => id === addedInvoiceId));
    const issueAddedInvoice = await request(`/api/v1/billing/invoices/${addedInvoiceId}`, "PUT", { status: "ISSUED" });
    assert.equal(issueAddedInvoice.status, 200, JSON.stringify(issueAddedInvoice.body));
    assert.equal(Number((await prisma.inventoryStock.findUnique({ where: { id: addedStockId } })).quantity), 18);
    const cancelAddedInvoice = await request(`/api/v1/billing/invoices/${addedInvoiceId}`, "PUT", { status: "CANCELLED" });
    assert.equal(cancelAddedInvoice.status, 200, JSON.stringify(cancelAddedInvoice.body));
    assert.equal(Number((await prisma.inventoryStock.findUnique({ where: { id: addedStockId } })).quantity), 20);

    const balance = Number(created.body.data.balanceDue);
    const firstPayment = await request(`/api/v1/billing/invoices/${invoiceId}/payments`, "POST", {
      amount: 40,
      method: PaymentMethod.CASH,
      referenceNumber: undefined,
      notes: "Cash received at salon",
      idempotencyKey: "billing-test-cash-payment",
    });
    assert.equal(firstPayment.status, 201, JSON.stringify(firstPayment.body));
    assert.equal(firstPayment.body.data.billId, invoiceId);
    assert.equal(firstPayment.body.data.paymentStatus, BillingPaymentStatus.PARTIALLY_PAID);
    assert.equal(firstPayment.body.data.paidAmount, 40);
    assert.equal(firstPayment.body.data.remainingAmount, balance - 40);
    assert.equal(firstPayment.body.data.paymentMode, "MANUAL");
    assert.equal(firstPayment.body.data.confirmedById, admin.id);
    const retriedPayment = await request(`/api/v1/billing/invoices/${invoiceId}/payments`, "POST", {
      amount: 40,
      method: PaymentMethod.CASH,
      notes: "Cash received at salon",
      idempotencyKey: "billing-test-cash-payment",
    });
    assert.equal(retriedPayment.status, 201, JSON.stringify(retriedPayment.body));
    assert.equal(retriedPayment.body.data.id, firstPayment.body.data.id);
    const collected = await request(`/api/v1/billing/invoices/${invoiceId}/payments`, "POST", {
      amount: balance - 40,
      method: PaymentMethod.UPI,
      paymentMode: "MANUAL",
      referenceNumber: "UPI-BILLING-TEST",
    });
    assert.equal(collected.status, 201, JSON.stringify(collected.body));
    const history = await request(`/api/v1/billing/invoices/${invoiceId}/payments`, "GET");
    assert.equal(history.status, 200);
    assert.equal(history.body.data.length, 2);
    const paidInvoice = await request(`/api/v1/billing/invoices/${invoiceId}`, "GET");
    assert.equal(paidInvoice.body.data.status, BillingInvoiceStatus.ISSUED);
    assert.equal(paidInvoice.body.data.paymentStatus, BillingPaymentStatus.PAID);
    assert.equal(Number(paidInvoice.body.data.balanceDue), 0);
    const statistics = await request(`/api/v1/billing/customers/${customerId}/statistics`, "GET");
    assert.equal(statistics.status, 200, JSON.stringify(statistics.body));
    assert.equal(statistics.body.data.totalVisits, 1);
    assert.equal(statistics.body.data.totalBills, 1);
    assert.equal(Number(statistics.body.data.lifetimeSpending), Number(paidInvoice.body.data.grandTotal));
    assert.equal(Number(statistics.body.data.averageBillValue), Number(paidInvoice.body.data.grandTotal));
    assert.equal(statistics.body.data.totalServicesPurchased, 1);
    assert.equal(statistics.body.data.totalProductsPurchased, 1);
    const customerHistory = await request(`/api/v1/billing/customers/${customerId}/history`, "GET");
    assert.equal(customerHistory.status, 200, JSON.stringify(customerHistory.body));
    assert.equal(customerHistory.body.data.visits[0].invoiceStatus, BillingInvoiceStatus.ISSUED);
    assert.equal(Number(customerHistory.body.data.visits[0].paidAmount), Number(paidInvoice.body.data.grandTotal));
    assert.equal(Number(customerHistory.body.data.visits[0].refundAmount), 0);
    const initialized = await request(`/api/v1/billing/customers/${customerId}/initialize`, "GET");
    assert.equal(initialized.status, 200, JSON.stringify(initialized.body));
    assert.equal(initialized.body.data.statistics.totalVisits, 1);
    assert.equal(initialized.body.data.billingHistory.length, 1);

    const pdf = await request(`/api/v1/billing/invoices/${invoiceId}/pdf`, "GET");
    assert.equal(pdf.status, 200);
    assert.match(pdf.headers.get("content-type"), /application\/pdf/);
    const print = await request(`/api/v1/billing/invoices/${invoiceId}/print`, "GET");
    assert.equal(print.status, 200);
    assert.match(print.body, /Independent API Test/);
    const refund = await request(`/api/v1/billing/${invoiceId}/refund`, "POST", {
      paymentId: firstPayment.body.data.id,
      amount: 10,
      reason: "GST refund regression",
      idempotencyKey: "billing-gst-refund-test",
    });
    assert.equal(refund.status, 201, JSON.stringify(refund.body));
    assert.equal(Number(refund.body.data.amount), 10);
    assert.equal(
      Number(refund.body.data.taxableAmount) + Number(refund.body.data.totalTaxAdjustment),
      10,
    );
    if (created.body.data.taxMode === "NON_GST") {
      assert.equal(Number(refund.body.data.totalTaxAdjustment), 0);
    }
    const creditNote = await request(`/api/v1/billing/${invoiceId}/credit-notes`, "POST", {
      reason: "Credit one invoiced service",
      items: [{ invoiceItemId: created.body.data.items[0].id, quantity: 1 }],
      idempotencyKey: "billing-gst-credit-note-test",
    });
    assert.equal(creditNote.status, 201, JSON.stringify(creditNote.body));
    assert.equal(creditNote.body.data.originalInvoiceNumber, created.body.data.invoiceNumber);
    const duplicateCreditNote = await request(`/api/v1/billing/${invoiceId}/credit-notes`, "POST", {
      reason: "Credit one invoiced service",
      items: [{ invoiceItemId: created.body.data.items[0].id, quantity: 1 }],
      idempotencyKey: "billing-gst-credit-note-test",
    });
    assert.equal(duplicateCreditNote.status, 201, JSON.stringify(duplicateCreditNote.body));
    assert.equal(duplicateCreditNote.body.data.id, creditNote.body.data.id);

    const gstEnabledInvoice = await request("/api/v1/billing/invoices", "POST", {
      source: "INDEPENDENT",
      customer: { name: "Independent API Test", mobile: "9876500001" },
      items: [{ name: "GST toggle service", quantity: 1, unitPrice: 100 }],
      applyGst: true,
      idempotencyKey: randomUUID(),
    });
    assert.equal(gstEnabledInvoice.status, 201, JSON.stringify(gstEnabledInvoice.body));
    gstInvoiceId = gstEnabledInvoice.body.data.id;
    assert.equal(gstEnabledInvoice.body.data.gstEnabled, true);
    assert.equal(gstEnabledInvoice.body.data.taxMode, "GST");
    assert.equal(
      Number(gstEnabledInvoice.body.data.grandTotal),
      Number(gstEnabledInvoice.body.data.taxableAmount) + Number(gstEnabledInvoice.body.data.totalGst),
    );
    if (Number(gstEnabledInvoice.body.data.totalGst) > 0) {
      assert.ok(Number(gstEnabledInvoice.body.data.grandTotal) > Number(gstEnabledInvoice.body.data.taxableAmount));
    }
  } finally {
    if (automaticInvoiceId) {
      await prisma.payment.deleteMany({ where: { invoiceId: automaticInvoiceId } });
      await prisma.billingInvoice.deleteMany({ where: { id: automaticInvoiceId } });
    }
    if (automaticBookingIds.length) {
      await prisma.booking.deleteMany({ where: { id: { in: automaticBookingIds } } });
    }
    if (addedInvoiceId) {
      await prisma.inventoryTransaction.deleteMany({ where: { invoiceId: addedInvoiceId } });
      await prisma.billingInvoice.deleteMany({ where: { id: addedInvoiceId } });
    }
    if (addedStockId) {
      await prisma.inventoryStock.updateMany({ where: { id: addedStockId }, data: { quantity: 20 } });
      await prisma.inventoryStock.deleteMany({ where: { id: addedStockId } });
    }
    if (addedProductId) await prisma.product.deleteMany({ where: { id: addedProductId } });
    if (invoiceId) {
      await prisma.billingCreditNote.deleteMany({ where: { invoiceId } });
      await prisma.payment.deleteMany({ where: { invoiceId } });
      await prisma.billingInvoice.delete({ where: { id: invoiceId } });
    }
    if (gstInvoiceId) await prisma.billingInvoice.delete({ where: { id: gstInvoiceId } });
    await new Promise((resolve) => server.close(resolve));
  }
});

test("inventory booking endpoints and inventory-prefixed service mapping aliases are registered", async (t) => {
  const [admin, salon, service, booking] = await Promise.all([
    prisma.user.findFirst({
      where: { roles: { some: { role: { name: "ADMIN" } } }, isActive: true },
      select: { id: true },
    }),
    prisma.salon.findFirst({ where: { isActive: true, parentId: null }, select: { id: true } }),
    prisma.service.findFirst({ where: { isActive: true }, select: { id: true } }),
    prisma.booking.findFirst({ select: { id: true } }),
  ]);
  if (!admin || !salon || !service || !booking) {
    t.skip("An active administrator, salon, service, and booking are required.");
    return;
  }

  const app = require("../dist/app").default;
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const token = jwt.sign(
    { userId: admin.id, roles: ["ADMIN"], salonId: salon.id },
    process.env.JWT_SECRET,
  );
  const request = async (path) => {
    const response = await fetch(`${baseUrl}${path}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return { status: response.status, body: await response.json() };
  };
  try {
    for (const path of [
      `/api/v1/inventory/categories?salonId=${salon.id}`,
      `/api/v1/inventory/products?salonId=${salon.id}`,
      `/api/v1/inventory/stock?salonId=${salon.id}`,
      `/api/v1/inventory/services/${service.id}`,
      `/api/v1/services/${service.id}/inventory`,
      `/api/v1/inventory/consumption?bookingId=${booking.id}`,
    ]) {
      const response = await request(path);
      assert.equal(response.status, 200, `${path}: ${JSON.stringify(response.body)}`);
      assert.equal(response.body.success, true);
    }

    const stock = await prisma.inventoryStock.findFirst({
      where: { salonId: salon.id },
      select: { variant: { select: { productId: true } } },
    });
    if (stock) {
      const detail = await request(`/api/v1/inventory/products/${stock.variant.productId}?salonId=${salon.id}`);
      assert.equal(detail.status, 200, JSON.stringify(detail.body));
      assert.ok(detail.body.data.items.length > 0);

      const productMappings = await request(`/api/v1/inventory/products/${stock.variant.productId}/services`);
      assert.equal(productMappings.status, 200, JSON.stringify(productMappings.body));
      assert.ok(Array.isArray(productMappings.body.data));
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("independent invoice creation and payments do not require a booking", async (t) => {
  const [admin, salon] = await Promise.all([
    prisma.user.findFirst({
      where: { roles: { some: { role: { name: "ADMIN" } } }, isActive: true },
      select: { id: true },
    }),
    prisma.salon.findFirst({
      where: { isActive: true, parentId: null },
      select: { id: true },
    }),
  ]);
  if (!admin || !salon) {
    await prisma.$disconnect();
    t.skip("An active administrator and salon are required for the database-backed billing test.");
    return;
  }

  const actor = { userId: admin.id, roles: ["ADMIN"], salonId: salon.id };
  let invoiceId;
  try {
    const invoice = await generateInvoice({
      source: "INDEPENDENT",
      customer: { name: "Independent Test Customer", mobile: "9876500000" },
      items: [{ name: "Test service", category: "Testing", quantity: 1, unitPrice: 100 }],
      taxType: "CGST_SGST",
      payment: { amount: 40, method: PaymentMethod.CASH },
    }, actor);
    invoiceId = invoice.id;
    assert.equal(invoice.source, "INDEPENDENT");
    assert.equal(invoice.bookingId, null);
    assert.equal(invoice.status, BillingInvoiceStatus.ISSUED);
    assert.equal(Number(invoice.amountPaid), 40);

    await recordInvoicePayment(invoice.id, actor, {
      amount: Number(invoice.balanceDue),
      method: PaymentMethod.UPI,
    });
    const paidInvoice = await getInvoice(invoice.id, actor);
    assert.equal(paidInvoice.paymentStatus, BillingPaymentStatus.PAID);
    assert.equal(Number(paidInvoice.balanceDue), 0);
    const history = await listInvoicePayments(invoice.id, actor, 1, 10);
    assert.equal(history.pagination.total, 2);
  } finally {
    if (invoiceId) {
      await prisma.payment.deleteMany({ where: { invoiceId } });
      await prisma.billingInvoice.delete({ where: { id: invoiceId } });
    }
    await prisma.$disconnect();
  }
});

test("billing API validates coupon scope and limits, applies, replaces, and removes coupons", async (t) => {
  const [admin, salon, couponMenu] = await Promise.all([
    prisma.user.findFirst({
      where: { roles: { some: { role: { name: "ADMIN" } } }, isActive: true },
      select: { id: true },
    }),
    prisma.salon.findFirst({
      where: { isActive: true, parentId: null },
      select: { id: true, ownerId: true },
    }),
    prisma.menu.findFirst({ where: { path: "/coupons" }, select: { id: true } }),
  ]);
  if (!admin || !salon) {
    t.skip("An active administrator and salon are required for coupon billing tests.");
    return;
  }
  const enabledMenuIds = await subscriptionMenuIds(salon.ownerId, "VENDOR");
  if (couponMenu && Array.isArray(enabledMenuIds) && !enabledMenuIds.includes(couponMenu.id)) {
    t.skip("The selected salon does not have the coupons module enabled.");
    return;
  }
  const otherSalon = await prisma.salon.findFirst({
    where: { isActive: true, parentId: null, id: { not: salon.id } },
    select: { id: true },
  });

  const app = require("../dist/app").default;
  const server = http.createServer(app);
  const suffix = randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase();
  const couponIds = [];
  const couponIdsByCode = new Map();
  const invoiceIds = [];
  await new Promise((resolve) => server.listen(0, resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const token = jwt.sign(
    { userId: admin.id, roles: ["ADMIN"], salonId: salon.id },
    process.env.JWT_SECRET,
  );
  const mobile = `9${String(Number.parseInt(suffix.slice(0, 8), 16) % 1_000_000_000).padStart(9, "0")}`;
  const request = async (path, method, body, idempotencyKey) => {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, body: await response.json() };
  };
  const createBillingOnlyCoupon = async (
    code,
    discountType,
    discountValue,
    options = {},
  ) => {
    const coupon = await prisma.coupon.create({
      data: {
        code,
        title: code,
        ownerType: "ADMIN",
        ownerId: admin.id,
        salonId: options.salonId ?? salon.id,
        discountType,
        discountValue,
        minimumOrderAmount: options.minimumOrderAmount ?? 0,
        maximumDiscount: options.maximumDiscount ?? null,
        usageLimit: options.usageLimit ?? null,
        visibility: "BILLING_ONLY",
        startAt: options.startAt ?? new Date(Date.now() - 60_000),
        endAt: options.endAt ?? new Date(Date.now() + 86_400_000),
        isActive: options.isActive ?? true,
      },
      select: { id: true },
    });
    couponIds.push(coupon.id);
    couponIdsByCode.set(code, coupon.id);
  };
  const createInvoice = async (name, invoiceMobile) => {
    const response = await request("/api/v1/billing/invoices", "POST", {
      source: "INDEPENDENT",
      customer: { name, mobile: invoiceMobile },
      items: [{ name: "Coupon test service", quantity: 1, unitPrice: 2000 }],
      applyGst: false,
    });
    assert.equal(response.status, 201, JSON.stringify(response.body));
    invoiceIds.push(response.body.data.id);
    return response.body.data;
  };

  try {
    await createBillingOnlyCoupon(`PCT-${suffix}`, "PERCENTAGE", 20);
    await createBillingOnlyCoupon(`FIX-${suffix}`, "FIXED", 300);
    await createBillingOnlyCoupon(`CAP-${suffix}`, "PERCENTAGE", 50, { maximumDiscount: 100 });
    await createBillingOnlyCoupon(`MIN-${suffix}`, "FIXED", 300, { minimumOrderAmount: 3000 });
    await createBillingOnlyCoupon(`EXPIRED-${suffix}`, "FIXED", 300, {
      endAt: new Date(Date.now() - 60_000),
    });
    await createBillingOnlyCoupon(`INACTIVE-${suffix}`, "FIXED", 300, { isActive: false });
    await createBillingOnlyCoupon(`LIMIT-${suffix}`, "PERCENTAGE", 10, { usageLimit: 1 });
    if (otherSalon) {
      await createBillingOnlyCoupon(`OTHER-${suffix}`, "FIXED", 300, { salonId: otherSalon.id });
    }
    const created = await createInvoice(`Coupon API ${suffix}`, mobile);
    const invoiceId = created.id;

    for (const [code, expectedCode] of [
      [`EXPIRED-${suffix}`, "COUPON_NOT_APPLICABLE"],
      [`INACTIVE-${suffix}`, "COUPON_NOT_APPLICABLE"],
      [`MIN-${suffix}`, "COUPON_MINIMUM_NOT_MET"],
      ...(otherSalon ? [[`OTHER-${suffix}`, "COUPON_NOT_APPLICABLE"]] : []),
    ]) {
      const rejected = await request(
        `/api/v1/billing/${invoiceId}/apply-coupon`,
        "POST",
        { code, reason: `Reject ${code}` },
        `reject-${code}`,
      );
      assert.equal(rejected.status, 400, JSON.stringify(rejected.body));
      assert.equal(rejected.body.code, expectedCode);
    }

    const capped = await request(
      `/api/v1/billing/${invoiceId}/apply-coupon`,
      "POST",
      { code: `CAP-${suffix}`, reason: "Apply capped discount" },
      `apply-cap-${suffix}`,
    );
    assert.equal(capped.status, 200, JSON.stringify(capped.body));
    assert.equal(Number(capped.body.data.couponDiscount), 100);
    assert.equal(Number(capped.body.data.grandTotal), 1900);

    const applied = await request(
      `/api/v1/billing/${invoiceId}/apply-coupon`,
      "POST",
      { code: `PCT-${suffix}`, reason: "Apply percentage coupon" },
      `apply-pct-${suffix}`,
    );
    assert.equal(applied.status, 200, JSON.stringify(applied.body));
    assert.equal(Number(applied.body.data.couponDiscount), 400);
    assert.equal(Number(applied.body.data.grandTotal), 1600);

    const replaced = await request(
      `/api/v1/billing/${invoiceId}/apply-coupon`,
      "POST",
      { code: `FIX-${suffix}`, reason: "Replace with fixed coupon" },
      `replace-fix-${suffix}`,
    );
    assert.equal(replaced.status, 200, JSON.stringify(replaced.body));
    assert.equal(Number(replaced.body.data.couponDiscount), 300);
    assert.equal(Number(replaced.body.data.grandTotal), 1700);

    const removed = await request(
      `/api/v1/billing/${invoiceId}/remove-coupon`,
      "DELETE",
      { reason: "Remove coupon" },
      `remove-coupon-${suffix}`,
    );
    assert.equal(removed.status, 200, JSON.stringify(removed.body));
    assert.equal(Number(removed.body.data.couponDiscount), 0);
    assert.equal(Number(removed.body.data.grandTotal), 2000);
    assert.equal(removed.body.data.couponId, null);

    const limited = await request(
      `/api/v1/billing/${invoiceId}/apply-coupon`,
      "POST",
      { code: `LIMIT-${suffix}`, reason: "Reserve limited coupon" },
      `apply-limit-${suffix}`,
    );
    assert.equal(limited.status, 200, JSON.stringify(limited.body));
    const issued = await request(`/api/v1/billing/invoices/${invoiceId}`, "PUT", { status: "ISSUED" });
    assert.equal(issued.status, 200, JSON.stringify(issued.body));
    assert.equal(issued.body.data.couponId, couponIdsByCode.get(`LIMIT-${suffix}`));

    const secondInvoice = await createInvoice(`Coupon API second ${suffix}`, `${mobile.slice(0, 9)}${mobile.endsWith("9") ? "0" : "9"}`);
    const usageLimit = await request(
      `/api/v1/billing/${secondInvoice.id}/apply-coupon`,
      "POST",
      { code: `LIMIT-${suffix}`, reason: "Enforce coupon usage limit" },
      `apply-limit-second-${suffix}`,
    );
    assert.equal(usageLimit.status, 400, JSON.stringify(usageLimit.body));
    assert.equal(usageLimit.body.code, "COUPON_USAGE_LIMIT");
  } finally {
    if (invoiceIds.length) await prisma.billingInvoice.deleteMany({ where: { id: { in: invoiceIds } } });
    if (couponIds.length) await prisma.coupon.deleteMany({ where: { id: { in: couponIds } } });
    await new Promise((resolve) => server.close(resolve));
  }
});
