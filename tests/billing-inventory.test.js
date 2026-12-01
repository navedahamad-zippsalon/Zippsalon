const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const jwt = require("jsonwebtoken");
process.env.JWT_SECRET ||= "your-jwt-secret";
const { PaymentMethod, BillingInvoiceStatus, BillingPaymentStatus, Prisma } = require("@prisma/client");
const { randomUUID } = require("node:crypto");
const { calculateInvoiceTotals, resolveBillingPaymentStatus } = require("../dist/modules/billing/billing.service");
const {
  estimateBookingInventory,
  getBookingInventoryConsumption,
  listBookingInventoryProducts,
  packageSizeInConsumptionUnits,
  replaceDraftBookingInventoryConsumption,
  syncBookingInventoryConsumption,
} = require("../dist/modules/inventory/service-consumption.service");
const { hasFeature } = require("../dist/modules/subscription/subscription.service");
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
  addUpsellServicesSchema,
  customerSearchQuerySchema,
  customerHistoryQuerySchema,
} = require("../dist/modules/billing/billing.validation");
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
const { generateInvoice, getInvoice, recordInvoicePayment, listInvoicePayments, searchCompletedBookings } = require("../dist/modules/billing/billing.service");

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
  assert.equal(resolveBillingPaymentStatus(100, 100, false), BillingPaymentStatus.PAID);
  assert.equal(resolveBillingPaymentStatus(0, 100, true), BillingPaymentStatus.REFUNDED);
  assert.equal(resolveBillingPaymentStatus(100, 100, true, true), BillingPaymentStatus.CANCELLED);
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

  const legacyBooking = createInvoiceSchema.parse({
    bookingId: "2f0ef357-c332-42ac-912e-9f4b812f3784",
  });
  assert.equal(legacyBooking.source, "BOOKING");
});

test("billing customer search accepts name and mobile searches with pagination defaults", () => {
  assert.deepEqual(customerSearchQuerySchema.parse({ search: "Aarav Sharma" }), {
    search: "Aarav Sharma",
    page: 1,
    limit: 20,
  });
  assert.equal(customerSearchQuerySchema.parse({ mobile: "9876543210" }).mobile, "9876543210");
  assert.equal(customerSearchQuerySchema.parse({ name: "Aarav", mobile: "9876543210" }).name, "Aarav");
  assert.throws(() => customerSearchQuerySchema.parse({}));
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

test("manual invoice payment validation accepts optional payment metadata and rejects online confirmation", () => {
  const manual = createInvoicePaymentSchema.parse({
    amount: "12.50",
    method: PaymentMethod.CASH,
    referenceNumber: undefined,
    receivedAt: "2026-11-30T12:00:00.000Z",
  });
  assert.equal(manual.paymentMode, "MANUAL");
  assert.equal(manual.amount, "12.50");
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
    where: { status: "DONE", billingInvoice: null },
    select: { id: true, bookingNumber: true },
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
    const invoice = await generateInvoice({
      source: "BOOKING",
      bookingId: booking.id,
      taxType: "CGST_SGST",
      additionalProducts: [],
    }, actor);
    invoiceId = invoice.id;
    assert.equal(invoice.source, "BOOKING");
    assert.equal(invoice.bookingId, booking.id);
    const searchResults = await searchCompletedBookings({ bookingNumber: booking.bookingNumber }, actor);
    assert.equal(searchResults.some(({ bookingId }) => bookingId === booking.id), false);
  } finally {
    if (invoiceId) {
      await prisma.payment.updateMany({ where: { invoiceId }, data: { invoiceId: null } });
      await prisma.billingInvoice.delete({ where: { id: invoiceId } });
    }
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
      select: { id: true },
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
  const request = async (path, method, body) => {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body ? { "Content-Type": "application/json" } : {}),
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
    const customDashboard = await request("/api/v1/billing/dashboard?period=custom&startDate=2026-01-01&endDate=2026-12-31", "GET");
    assert.equal(customDashboard.status, 200, JSON.stringify(customDashboard.body));
    const compatibleFilters = await request("/api/v1/billing/invoices?paymentStatus=PARTIAL&paymentMethod=ONLINE&startDate=2026-01-01&endDate=2026-12-31", "GET");
    assert.equal(compatibleFilters.status, 200, JSON.stringify(compatibleFilters.body));

    const created = await request("/api/v1/billing/invoices", "POST", {
      source: "INDEPENDENT",
      customer: { name: "Independent API Test", mobile: "9876500001" },
      items: [
        { name: "Walk-in service", category: "Testing", quantity: 1, unitPrice: 100 },
        { name: "Retail serum", category: "Hair Care", itemType: "PRODUCT", sku: "API-TEST-SERUM", quantity: 1, unitPrice: 25 },
      ],
      taxType: "CGST_SGST",
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    invoiceId = created.body.data.id;
    assert.equal(created.body.data.bookingId, null);
    assert.equal(created.body.data.source, "INDEPENDENT");
    assert.equal(created.body.data.status, BillingInvoiceStatus.DRAFT);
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

    const balance = Number(created.body.data.balanceDue);
    const firstPayment = await request(`/api/v1/billing/invoices/${invoiceId}/payments`, "POST", {
      amount: 40,
      method: PaymentMethod.CASH,
      referenceNumber: undefined,
      notes: "Cash received at salon",
      idempotencyKey: "billing-test-cash-payment",
    });
    assert.equal(firstPayment.status, 201, JSON.stringify(firstPayment.body));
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

    const pdf = await request(`/api/v1/billing/invoices/${invoiceId}/pdf`, "GET");
    assert.equal(pdf.status, 200);
    assert.match(pdf.headers.get("content-type"), /application\/pdf/);
    const print = await request(`/api/v1/billing/invoices/${invoiceId}/print`, "GET");
    assert.equal(print.status, 200);
    assert.match(print.body, /Independent API Test/);
  } finally {
    if (invoiceId) {
      await prisma.payment.deleteMany({ where: { invoiceId } });
      await prisma.billingInvoice.delete({ where: { id: invoiceId } });
    }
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
  const salon = await prisma.salon.findFirst({
    where: { isActive: true, parentId: null },
    select: { id: true },
  });
  if (!salon) {
    await prisma.$disconnect();
    t.skip("An active salon is required for the database-backed billing test.");
    return;
  }

  const actor = { userId: "billing-independent-test", roles: ["ADMIN"], salonId: salon.id };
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
