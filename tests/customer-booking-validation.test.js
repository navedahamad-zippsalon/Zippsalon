const test = require("node:test");
const assert = require("node:assert/strict");

const {
  customerCreateInputSchema,
  customerLookupSchema,
} = require("../dist/validators/customers");
const { createBookingSchema } = require("../dist/validators/bookings");
const {
  customerBookingCreateSchema,
  customerBookingCancellationSchema,
  customerBookingPaymentInitiateSchema,
  customerBookingPaymentVerifySchema,
} = require("../dist/validators/bookings");
const { loginSchema } = require("../dist/modules/auth/auth.validation");
const { customerSearchQuerySchema } = require("../dist/modules/billing/billing.validation");
const { resolveSalonCustomer } = require("../dist/modules/customer/customer.service");
const { customerService } = require("../dist/modules/customer/customer.service");
const { customerController } = require("../dist/modules/customer/customer.controller");
const { bookingService } = require("../dist/modules/booking/booking.service");
const { getBookingAppointmentTimeFields } = require("../dist/modules/booking/booking-time");
const { bookingCustomerView } = require("../dist/modules/booking/booking-customer");
const { validateFutureBookingDate } = require("../dist/modules/booking/booking.service");
const { bookingController } = require("../dist/modules/booking/booking.controller");
const { prisma } = require("../dist/infrastructure/database/prisma");
const { paymentService } = require("../dist/modules/payments/payment.service");
const razorpayService = require("../dist/modules/payment-gateway/razorpay.service");
const bookingFinanceService = require("../dist/modules/booking/booking-finance.service");
const inventoryConsumptionService = require("../dist/modules/inventory/service-consumption.service");
const paymentRefundService = require("../dist/modules/booking/payment-refund.service");

test("booking customer response uses the registered name and contact details", () => {
  assert.deepEqual(bookingCustomerView({
    id: "customer-1",
    firstName: "Rahul",
    lastName: "Sharma",
    phone: "9876543210",
    email: "rahul@example.com",
  }), {
    id: "customer-1",
    name: "Rahul Sharma",
    fullName: "Rahul Sharma",
    firstName: "Rahul",
    lastName: "Sharma",
    phone: "9876543210",
    countryCode: null,
    email: "rahul@example.com",
  });
});

test("booking customer response handles missing last names and guest details", () => {
  const registered = bookingCustomerView({ id: "customer-2", firstName: "Rahul", lastName: null });
  assert.equal(registered.name, "Rahul");
  assert.equal(registered.lastName, null);

  const guest = bookingCustomerView(null, {
    firstName: "Aarav",
    lastName: "Mehta",
    mobile: "9876543210",
  });
  assert.equal(guest.name, "Aarav Mehta");
  assert.equal(guest.firstName, "Aarav");
  assert.equal(guest.phone, "9876543210");
  assert.equal(bookingCustomerView(null, null), null);
});

test("booking list adds the resolved customer name and searches all name parts", async () => {
  const originals = {
    findMany: prisma.booking.findMany,
    count: prisma.booking.count,
    aggregate: prisma.booking.aggregate,
  };
  let listQuery;
  prisma.booking.findMany = async (query) => {
    listQuery = query;
    return [{
      id: "booking-1",
      bookingDate: new Date("2026-12-16T05:00:00.000Z"),
      services: [],
      customer: {
        id: "customer-1",
        firstName: "Rahul",
        lastName: "Sharma",
        phone: "9876543210",
        countryCode: "+91",
        email: "rahul@example.com",
        gender: "MALE",
        createdAt: new Date("2025-01-01T00:00:00.000Z"),
      },
      guestBooking: null,
    }];
  };
  prisma.booking.count = async () => 0;
  prisma.booking.aggregate = async () => ({ _sum: { finalAmount: 0, totalPaid: 0 } });
  try {
    const result = await bookingService.getAllBookings(undefined, { search: "Rahul Sharma" });
    assert.deepEqual(result.bookings[0].customer, {
      id: "customer-1",
      name: "Rahul Sharma",
      fullName: "Rahul Sharma",
      firstName: "Rahul",
      lastName: "Sharma",
      phone: "9876543210",
      countryCode: "+91",
      email: "rahul@example.com",
    });
    const customerNameFilter = listQuery.where.OR.find((condition) => condition.customer?.AND);
    assert.equal(customerNameFilter.customer.AND.length, 2);

    await bookingService.getAllBookings(undefined, { search: "+91 987 654 3210" });
    assert.ok(listQuery.where.OR.some((condition) => condition.customer?.phone?.contains === "9876543210"));
  } finally {
    prisma.booking.findMany = originals.findMany;
    prisma.booking.count = originals.count;
    prisma.booking.aggregate = originals.aggregate;
  }
});

test("booking detail services expose the same resolved customer fields", async () => {
  const originalFindUnique = prisma.booking.findUnique;
  const originalFindFirst = prisma.booking.findFirst;
  const booking = {
    id: "booking-1",
    bookingDate: new Date("2026-12-16T05:00:00.000Z"),
    services: [],
    payments: [],
    totalPaid: 0,
    finalAmount: 100,
    customer: {
      id: "customer-1",
      firstName: "Rahul",
      lastName: "Sharma",
      phone: "9876543210",
      countryCode: "+91",
      email: "rahul@example.com",
      gender: "MALE",
      createdAt: new Date("2025-01-01T00:00:00.000Z"),
    },
    guestBooking: null,
  };
  prisma.booking.findUnique = async () => booking;
  prisma.booking.findFirst = async () => booking;
  try {
    const standardDetail = await bookingService.getBookingById("booking-1");
    const customerDetail = await bookingService.getBookingDetailById(
      "booking-1",
      { userId: "customer-1", roles: ["CUSTOMER"] },
      "customer-1",
    );
    assert.equal(standardDetail.customer.name, "Rahul Sharma");
    assert.equal(standardDetail.customer.gender, "MALE");
    assert.equal(standardDetail.customer.createdAt.toISOString(), "2025-01-01T00:00:00.000Z");
    assert.equal(customerDetail.customer.name, standardDetail.customer.name);
    assert.equal(customerDetail.customer.firstName, "Rahul");
    assert.equal(customerDetail.customer.email, "rahul@example.com");
  } finally {
    prisma.booking.findUnique = originalFindUnique;
    prisma.booking.findFirst = originalFindFirst;
  }
});

const salonId = "6ba7b810-9dad-11d1-80b4-00c04fd430c8";
const staffId = "6ba7b811-9dad-11d1-80b4-00c04fd430c8";

test("booking appointment response times combine active service durations in the configured timezone", () => {
  const bookingDate = new Date("2026-03-16T03:30:00.000Z");
  const fields = getBookingAppointmentTimeFields({
    bookingDate,
    services: [
      { quantity: 1, service: { baseDuration: 30 } },
      { quantity: 1, combo: { duration: 60 } },
      { quantity: 1, service: { baseDuration: 45 } },
      { quantity: 2, status: "CANCELLED", service: { baseDuration: 90 } },
    ],
  }, "Asia/Kolkata");

  assert.equal(fields.appointmentDate.toISOString(), bookingDate.toISOString());
  assert.equal(fields.appointmentLocalDate, "2026-03-16");
  assert.equal(fields.startTime.toISOString(), bookingDate.toISOString());
  assert.equal(fields.endTime.toISOString(), "2026-03-16T05:45:00.000Z");
  assert.equal(fields.durationMinutes, 135);
});

async function withPaymentMocks(options, callback) {
  const originalTransaction = prisma.$transaction;
  const originalPaymentFindFirst = prisma.payment.findFirst;
  const originalCreateClient = razorpayService.createClient;
  const completedPayments = [];
  const pendingPayments = options.pendingPayments ?? [];
  const redemptionSettings = {
    walletRedemptionEnabled: true,
    minimumRedemptionAmount: 1,
    maximumRedemptionPerTransaction: 10000,
    maximumDailyRedemption: 50000,
    maximumMonthlyRedemption: 50000,
    maximumWalletUsagePercentage: 100,
    minimumOrderAmount: 0,
    eligibleTransactionTypes: ["BOOKING"],
    referralRewardEnabled: true,
    referredCustomerReward: 25,
    referrerReward: 0,
    rewardEligibilityCondition: "REGISTRATION_OTP",
    ...options.redemptionSettings,
  };
  const state = {
    walletBalance: options.walletBalance ?? 0,
    dailyRedeemed: options.dailyRedeemed ?? 0,
    monthlyRedeemed: options.monthlyRedeemed ?? 0,
    walletTransactions: [],
    totalPaid: Number(options.booking?.totalPaid ?? 0),
    booking: {
      id: salonId,
      customerId: staffId,
      salonId: "6ba7b812-9dad-11d1-80b4-00c04fd430c8",
      status: "CONFIRMED",
      totalAmount: 1000,
      discountAmount: 0,
      totalTaxAmount: 0,
      finalAmount: 1000,
      ...options.booking,
    },
    walletPayment: options.walletPayment ?? null,
    payment: options.payment ?? null,
  };
  let orderCreateCalls = 0;
  const tx = {
    $queryRaw: async () => [{ id: state.booking.id }],
    $executeRaw: async () => 1,
    referralSettings: { upsert: async () => redemptionSettings },
    booking: {
      findUnique: async () => ({
        ...state.booking,
        totalPaid: state.totalPaid,
        salon: { id: state.booking.salonId, ownerId: staffId },
        staff: null,
        services: [],
        payments: completedPayments,
      }),
      update: async ({ data }) => {
        if (typeof data.totalPaid === "number") state.totalPaid = data.totalPaid;
        else if (data.totalPaid?.increment !== undefined) state.totalPaid += data.totalPaid.increment;
        return { ...state.booking, totalPaid: state.totalPaid };
      },
    },
    payment: {
      findFirst: async () => state.payment,
      findUnique: async () => state.walletPayment,
      findMany: async ({ where }) => where.status === "PENDING" ? pendingPayments : completedPayments,
      update: async ({ data }) => {
        state.payment = { ...state.payment, ...data };
        if (state.payment.status === "COMPLETED" && !completedPayments.some(({ id }) => id === state.payment.id)) {
          completedPayments.push(state.payment);
        }
        return state.payment;
      },
      create: async ({ data }) => {
        const payment = { id: `payment-${data.method}`, createdAt: new Date(), ...data };
        if (data.method === "WALLET") state.walletPayment = payment;
        if (data.status === "COMPLETED") completedPayments.push(payment);
        else pendingPayments.push(payment);
        return payment;
      },
    },
    customerWallet: {
      findUnique: async () => state.walletBalance > 0 ? { id: "wallet-id", balance: state.walletBalance, currency: "INR" } : null,
      updateMany: async ({ where, data }) => {
        if (state.walletBalance < where.balance.gte) return { count: 0 };
        state.walletBalance = typeof data.balance === "number"
          ? data.balance
          : state.walletBalance - data.balance.decrement;
        return { count: 1 };
      },
    },
    walletTransaction: {
      aggregate: async ({ where }) => ({
        _sum: {
          amount: where.createdAt && where.createdAt.lt.getTime() - where.createdAt.gte.getTime() <= 24 * 60 * 60_000
            ? state.dailyRedeemed
            : state.monthlyRedeemed,
        },
      }),
      create: async ({ data }) => {
        const transaction = { id: "wallet-transaction-id", createdAt: new Date(), ...data };
        state.walletTransactions.push(transaction);
        return transaction;
      },
      findMany: async () => [],
    },
    bookingFinancialTransaction: { findUnique: async () => null },
    bookingCommissionRule: { findFirst: async () => null },
  };
  prisma.$transaction = async (operation) => operation(tx);
  prisma.payment.findFirst = async () => state.payment;
  razorpayService.createClient = async () => ({
    client: {
      orders: {
        create: async ({ amount }) => {
          orderCreateCalls += 1;
          return { id: "order_created", amount, currency: "INR" };
        },
      },
    },
    config: { keyId: "rzp_test_key", keySecret: "test-secret", environment: "TEST" },
  });
  try {
    return await callback({ state, completedPayments, pendingPayments, getOrderCreateCalls: () => orderCreateCalls });
  } finally {
    prisma.$transaction = originalTransaction;
    prisma.payment.findFirst = originalPaymentFindFirst;
    razorpayService.createClient = originalCreateClient;
  }
}

test("customer lookup requires a valid mobile and salon", () => {
  const parsed = customerLookupSchema.parse({ mobile: "9876543210", salonId });
  assert.equal(parsed.mobile, "9876543210");
  assert.throws(() => customerLookupSchema.parse({ mobile: "123", salonId }));
});

test("customer booking payment inputs allow wallet preference but reject client amounts and malformed signatures", () => {
  assert.deepEqual(customerBookingPaymentInitiateSchema.parse({}), { useWallet: false });
  assert.deepEqual(customerBookingPaymentInitiateSchema.parse({ useWallet: true }), { useWallet: true });
  assert.equal(customerBookingPaymentInitiateSchema.safeParse({ useWallet: true, amount: 1 }).success, false);
  assert.equal(customerBookingPaymentVerifySchema.safeParse({
    razorpayOrderId: "order_1",
    razorpayPaymentId: "pay_1",
    razorpaySignature: "a".repeat(64),
  }).success, true);
  assert.equal(customerBookingPaymentVerifySchema.safeParse({
    razorpayOrderId: "order_1",
    razorpayPaymentId: "pay_1",
    razorpaySignature: "invalid",
  }).success, false);
});

test("customer payment uses partial wallet balance and creates Razorpay order for only the remainder", async () => {
  await withPaymentMocks({ walletBalance: 300, booking: { finalAmount: 1000, totalAmount: 900, discountAmount: 0, totalTaxAmount: 100 } }, async (mocks) => {
    const result = await bookingService.initiateCustomerBookingPayment(salonId, staffId, true);
    assert.equal(result.walletDeducted, 300);
    assert.equal(result.walletPaid, 300);
    assert.equal(result.razorpayPayment.amount, 700);
    assert.equal(result.checkout.amount, 70000);
    assert.equal(result.remainingAmount, 700);
    assert.equal(mocks.state.walletBalance, 0);
    assert.equal(mocks.getOrderCreateCalls(), 1);
  });
});

test("customer payment fully covered by wallet creates no Razorpay order", async () => {
  await withPaymentMocks({ walletBalance: 1200, booking: { finalAmount: 700 } }, async (mocks) => {
    const result = await bookingService.initiateCustomerBookingPayment(salonId, staffId, true);
    assert.equal(result.walletDeducted, 700);
    assert.equal(result.remainingAmount, 0);
    assert.equal(result.checkout, undefined);
    assert.equal(mocks.getOrderCreateCalls(), 0);
    assert.equal(mocks.state.walletBalance, 500);
  });
});

test("wallet redemption enforces transaction cap and updates the ledger atomically", async () => {
    await withPaymentMocks({
      walletBalance: 500,
      booking: { finalAmount: 1000 },
      redemptionSettings: {
        minimumRedemptionAmount: 10,
        maximumRedemptionPerTransaction: 100,
        maximumDailyRedemption: 300,
        maximumMonthlyRedemption: 2000,
        maximumWalletUsagePercentage: 50,
        minimumOrderAmount: 100,
      },
    }, async (mocks) => {
      const result = await bookingService.initiateCustomerBookingPayment(
        salonId,
        staffId,
        true,
        { requestedAmount: 500, walletOnly: true },
      );
      assert.equal(result.walletDeducted, 100);
      assert.equal(result.walletBalance, 400);
      assert.equal(result.remainingAmount, 900);
      assert.equal(result.currency, "INR");
      assert.equal(mocks.state.walletBalance, 400);
      assert.equal(mocks.state.walletTransactions[0].amount, 100);
      assert.equal(mocks.state.walletTransactions[0].previousBalance, 500);
      assert.equal(mocks.state.walletTransactions[0].updatedBalance, 400);
      assert.equal(mocks.getOrderCreateCalls(), 0);
      const retry = await bookingService.initiateCustomerBookingPayment(
        salonId,
        staffId,
        true,
        { requestedAmount: 500, walletOnly: true },
      );
      assert.equal(retry.walletDeducted, 100);
      assert.equal(mocks.state.walletBalance, 400);
      assert.equal(mocks.state.walletTransactions.length, 1);
    });
  });

test("wallet redemption enforces daily remaining limit and minimum redemption", async () => {
    await withPaymentMocks({
      walletBalance: 500,
      dailyRedeemed: 295,
      booking: { finalAmount: 1000 },
      redemptionSettings: {
        minimumRedemptionAmount: 10,
        maximumRedemptionPerTransaction: 500,
        maximumDailyRedemption: 300,
        maximumMonthlyRedemption: 2000,
        maximumWalletUsagePercentage: 100,
        minimumOrderAmount: 100,
      },
    }, async (mocks) => {
      await assert.rejects(
        bookingService.initiateCustomerBookingPayment(salonId, staffId, true, { requestedAmount: 100, walletOnly: true }),
        { code: "WALLET_REDEMPTION_BELOW_MINIMUM" },
      );
      assert.equal(mocks.state.walletBalance, 500);
      assert.equal(mocks.state.walletTransactions.length, 0);
    });
  });

test("wallet redemption rejects disabled or below-minimum-order redemptions", async () => {
    await withPaymentMocks({
      walletBalance: 500,
      booking: { finalAmount: 500 },
      redemptionSettings: { walletRedemptionEnabled: false },
    }, async (mocks) => {
      await assert.rejects(
        bookingService.initiateCustomerBookingPayment(salonId, staffId, true, { requestedAmount: 100, walletOnly: true }),
        { code: "WALLET_REDEMPTION_DISABLED" },
      );
      assert.equal(mocks.state.walletBalance, 500);
    });

    await withPaymentMocks({
      walletBalance: 500,
      booking: { finalAmount: 99 },
      redemptionSettings: { minimumOrderAmount: 100 },
    }, async (mocks) => {
      await assert.rejects(
        bookingService.initiateCustomerBookingPayment(salonId, staffId, true, { requestedAmount: 100, walletOnly: true }),
        { code: "WALLET_ORDER_NOT_ELIGIBLE" },
      );
      assert.equal(mocks.state.walletBalance, 500);
    });
  });

  test("wallet redemption applies the eligible order percentage and monthly remainder", async () => {
    await withPaymentMocks({
      walletBalance: 800,
      monthlyRedeemed: 450,
      booking: { finalAmount: 1000 },
      redemptionSettings: {
        minimumRedemptionAmount: 10,
        maximumRedemptionPerTransaction: 500,
        maximumDailyRedemption: 1000,
        maximumMonthlyRedemption: 500,
        maximumWalletUsagePercentage: 30,
        minimumOrderAmount: 100,
      },
    }, async (mocks) => {
      const result = await bookingService.initiateCustomerBookingPayment(
        salonId,
        staffId,
        true,
        { requestedAmount: 800, walletOnly: true },
      );
      assert.equal(result.walletDeducted, 50);
      assert.equal(mocks.state.walletBalance, 750);
    });
  });

test("customer payment reuses a live Razorpay order for the same outstanding amount", async () => {
  await withPaymentMocks({
    booking: { finalAmount: 1000 },
    pendingPayments: [{
      id: "existing-pending",
      bookingId: salonId,
      amount: 1000,
      method: "RAZORPAY",
      status: "PENDING",
      transactionId: "order_existing",
      createdAt: new Date(),
    }],
  }, async (mocks) => {
    const result = await bookingService.initiateCustomerBookingPayment(salonId, staffId, false);
    assert.equal(result.razorpayPayment.id, "existing-pending");
    assert.equal(result.checkout.orderId, "order_existing");
    assert.equal(mocks.getOrderCreateCalls(), 0);
  });
});

test("customer payment hides bookings owned by another customer", async () => {
  await withPaymentMocks({ booking: { customerId: salonId } }, async (mocks) => {
    await assert.rejects(
      bookingService.initiateCustomerBookingPayment(salonId, staffId, false),
      { code: "BOOKING_NOT_FOUND" },
    );
    assert.equal(mocks.getOrderCreateCalls(), 0);
  });
});

test("customer payment rejects cancelled and already paid bookings", async () => {
  await withPaymentMocks({ booking: { status: "CANCELLED" } }, async (mocks) => {
    await assert.rejects(
      bookingService.initiateCustomerBookingPayment(salonId, staffId, false),
      { code: "BOOKING_NOT_PAYABLE" },
    );
    assert.equal(mocks.getOrderCreateCalls(), 0);
  });
  await withPaymentMocks({ booking: { totalPaid: 1000, finalAmount: 1000 } }, async (mocks) => {
    await assert.rejects(
      bookingService.initiateCustomerBookingPayment(salonId, staffId, false),
      { code: "BOOKING_ALREADY_PAID" },
    );
    assert.equal(mocks.getOrderCreateCalls(), 0);
  });
});

test("Razorpay completion accepts the payment ID after webhook-first processing and is idempotent", async () => {
  const originalCompletePayment = paymentService.completePayment;
  const originalBookingFindUnique = prisma.booking.findUnique;
  await withPaymentMocks({
    booking: { finalAmount: 2000, totalPaid: 0 },
    payment: {
      id: "razorpay-payment",
      bookingId: salonId,
      amount: 1000,
      method: "RAZORPAY",
      status: "PENDING",
      transactionId: "order_existing",
    },
  }, async (mocks) => {
    paymentService.completePayment = async (id, gatewayPayment) => {
      assert.equal(id, "razorpay-payment");
      if (mocks.state.payment.status !== "COMPLETED") {
        mocks.state.payment = {
          ...mocks.state.payment,
          status: "COMPLETED",
          transactionId: gatewayPayment.id,
        };
        mocks.state.totalPaid += Number(mocks.state.payment.amount);
      }
      return mocks.state.payment;
    };
    prisma.booking.findUnique = async () => ({
      ...mocks.state.booking,
      totalPaid: mocks.state.totalPaid,
    });
    try {
      const first = await bookingService.completeRazorpayOrder("order_existing", "pay_captured");
      const second = await bookingService.completeRazorpayOrder("order_existing", "pay_captured");
      assert.equal(first.payment.status, "COMPLETED");
      assert.equal(second.payment.transactionId, "pay_captured");
      assert.equal(mocks.state.totalPaid, 1000);
    } finally {
      paymentService.completePayment = originalCompletePayment;
      prisma.booking.findUnique = originalBookingFindUnique;
    }
  });
});

test("unpaid online settlement cancels only eligible bookings after fifteen minutes", async () => {
  const originalTransaction = prisma.$transaction;
  const originalPaymentFindMany = prisma.payment.findMany;
  const originalCancelFinance = bookingFinanceService.cancelBookingFinance;
  const originalSyncInventory = inventoryConsumptionService.syncBookingInventoryConsumption;
  const now = new Date("2026-12-09T12:00:00.000Z");
  const state = {
    booking: { id: salonId, customerId: staffId, status: "CONFIRMED", totalPaid: 0, notes: null },
    paymentStatus: "PENDING",
    candidateQuery: null,
  };
  const tx = {
    $queryRaw: async () => [{ id: salonId }],
    booking: {
      findUnique: async () => state.booking,
      update: async ({ data }) => {
        state.booking = { ...state.booking, ...data };
        return state.booking;
      },
    },
    payment: {
      count: async () => 0,
      findFirst: async () => ({ id: "expired-razorpay-payment" }),
      updateMany: async ({ data }) => {
        state.paymentStatus = data.status;
        return { count: 1 };
      },
    },
  };
  prisma.$transaction = async (operation) => operation(tx);
  prisma.payment.findMany = async (query) => {
    state.candidateQuery = query;
    return [{ bookingId: salonId, createdAt: new Date("2026-12-09T11:40:00.000Z") }];
  };
  bookingFinanceService.cancelBookingFinance = async () => null;
  inventoryConsumptionService.syncBookingInventoryConsumption = async () => undefined;
  try {
    const result = await bookingService.cancelExpiredUnpaidOnlineBookings(now);
    assert.equal(result.cancelled, 1);
    assert.equal(state.booking.status, "CANCELLED");
    assert.match(state.booking.notes, /Online payment not completed within 15 minutes/);
    assert.equal(state.paymentStatus, "FAILED");
    assert.equal(state.candidateQuery.where.method, "RAZORPAY");
    assert.equal(state.candidateQuery.where.createdAt.lt.toISOString(), "2026-12-09T11:45:00.000Z");
  } finally {
    prisma.$transaction = originalTransaction;
    prisma.payment.findMany = originalPaymentFindMany;
    bookingFinanceService.cancelBookingFinance = originalCancelFinance;
    inventoryConsumptionService.syncBookingInventoryConsumption = originalSyncInventory;
  }
});

test("unpaid online settlement keeps a booking active while a newer Razorpay order is pending", async () => {
  const originalTransaction = prisma.$transaction;
  const originalPaymentFindMany = prisma.payment.findMany;
  const originalCancelFinance = bookingFinanceService.cancelBookingFinance;
  const originalSyncInventory = inventoryConsumptionService.syncBookingInventoryConsumption;
  const now = new Date("2026-12-09T12:00:00.000Z");
  const state = {
    booking: { id: salonId, customerId: staffId, status: "CONFIRMED", totalPaid: 0, notes: null },
    paymentStatuses: ["PENDING", "PENDING"],
  };
  const tx = {
    $queryRaw: async () => [{ id: salonId }],
    booking: {
      findUnique: async () => state.booking,
      update: async ({ data }) => {
        state.booking = { ...state.booking, ...data };
        return state.booking;
      },
    },
    payment: {
      count: async ({ where }) => {
        if (where.status === "COMPLETED") return 0;
        if (where.method?.not) return 0;
        if (where.createdAt?.gte) return state.paymentStatuses.filter((status) => status === "PENDING").length;
        return 0;
      },
      findFirst: async () => ({ id: "expired-razorpay-payment" }),
      updateMany: async ({ where, data }) => {
        state.paymentStatuses[0] = data.status;
        return { count: where.createdAt.lt ? 1 : 0 };
      },
    },
  };
  prisma.$transaction = async (operation) => operation(tx);
  prisma.payment.findMany = async () => [{ bookingId: salonId, createdAt: new Date("2026-12-09T11:40:00.000Z") }];
  bookingFinanceService.cancelBookingFinance = async () => null;
  inventoryConsumptionService.syncBookingInventoryConsumption = async () => undefined;
  try {
    const result = await bookingService.cancelExpiredUnpaidOnlineBookings(now);
    assert.equal(result.cancelled, 0);
    assert.equal(state.booking.status, "CONFIRMED");
    assert.equal(state.paymentStatuses[0], "FAILED");
    assert.equal(state.paymentStatuses[1], "PENDING");
  } finally {
    prisma.$transaction = originalTransaction;
    prisma.payment.findMany = originalPaymentFindMany;
    bookingFinanceService.cancelBookingFinance = originalCancelFinance;
    inventoryConsumptionService.syncBookingInventoryConsumption = originalSyncInventory;
  }
});

test("pending booking reservations expire after fifteen minutes and release their slot", async () => {
  const originalTransaction = prisma.$transaction;
  const originalBookingFindMany = prisma.booking.findMany;
  const originalBookingFindUnique = prisma.booking.findUnique;
  const originalCancelFinance = bookingFinanceService.cancelBookingFinance;
  const originalSyncInventory = inventoryConsumptionService.syncBookingInventoryConsumption;
  const now = new Date("2026-12-09T12:00:00.000Z");
  const state = {
    booking: {
      id: salonId,
      customerId: staffId,
      status: "PENDING",
      totalPaid: 0,
      createdAt: new Date("2026-12-09T11:40:00.000Z"),
      notes: null,
    },
    candidateQuery: null,
  };
  const tx = {
    $queryRaw: async () => [{ id: salonId }],
    booking: {
      findUnique: async () => state.booking,
      update: async ({ data }) => {
        state.booking = { ...state.booking, ...data };
        return state.booking;
      },
    },
    payment: {
      count: async () => 0,
      updateMany: async () => ({ count: 0 }),
    },
  };
  prisma.$transaction = async (operation) => operation(tx);
  prisma.booking.findMany = async (query) => {
    state.candidateQuery = query;
    return [{ id: salonId }];
  };
  prisma.booking.findUnique = async () => null;
  bookingFinanceService.cancelBookingFinance = async () => null;
  inventoryConsumptionService.syncBookingInventoryConsumption = async () => undefined;
  try {
    const result = await bookingService.cancelExpiredPendingBookings(now);
    assert.equal(result.cancelled, 1);
    assert.equal(state.booking.status, "CANCELLED");
    assert.match(state.booking.notes, /Staff confirmation was not received within 15 minutes/);
    assert.equal(state.candidateQuery.where.createdAt.lt.toISOString(), "2026-12-09T11:45:00.000Z");
    assert.equal(state.candidateQuery.where.status, "PENDING");
  } finally {
    prisma.$transaction = originalTransaction;
    prisma.booking.findMany = originalBookingFindMany;
    prisma.booking.findUnique = originalBookingFindUnique;
    bookingFinanceService.cancelBookingFinance = originalCancelFinance;
    inventoryConsumptionService.syncBookingInventoryConsumption = originalSyncInventory;
  }
});

test("booking cancellation refunds wallet and Razorpay amounts to their correct destinations idempotently", async () => {
  const originalTransaction = prisma.$transaction;
  const originalBookingFindUnique = prisma.booking.findUnique;
  const originalPaymentFindMany = prisma.payment.findMany;
  const originalWalletTransactionFindFirst = prisma.walletTransaction.findFirst;
  const originalCancelFinance = bookingFinanceService.cancelBookingFinance;
  const originalSyncInventory = inventoryConsumptionService.syncBookingInventoryConsumption;
  const originalCreateRefund = paymentRefundService.createRazorpayRefund;
  const state = {
    booking: { id: salonId, customerId: staffId, status: "CONFIRMED", totalPaid: 1000, notes: null },
    walletBalance: 0,
    walletTransaction: null,
    walletRefundCreateCalls: 0,
    razorpayRefundCalls: 0,
    payments: [
      { id: "wallet-payment", bookingId: salonId, customerId: staffId, amount: 300, method: "WALLET", status: "COMPLETED", transactionId: "wallet-transaction" },
      { id: "razorpay-payment", bookingId: salonId, amount: 700, method: "RAZORPAY", status: "COMPLETED", transactionId: "pay_captured", refunds: [] },
    ],
  };
  const tx = {
    $queryRaw: async () => [{ id: salonId }],
    $executeRaw: async (query) => {
      state.booking.totalPaid = Math.max(0, state.booking.totalPaid - query.values.find((value) => typeof value === "number"));
      return 1;
    },
    booking: {
      findUnique: async () => state.booking,
      update: async ({ data }) => {
        state.booking = { ...state.booking, ...data };
        return state.booking;
      },
    },
    payment: {
      updateMany: async () => ({ count: 0 }),
      findUnique: async ({ where }) => state.payments.find((payment) => payment.id === where.id),
      update: async ({ where, data }) => {
        const payment = state.payments.find((item) => item.id === where.id);
        Object.assign(payment, data);
        return payment;
      },
    },
    customerWallet: {
      upsert: async ({ update, create }) => {
        if (create) state.walletBalance = Number(create.balance ?? 0);
        return { id: "customer-wallet", balance: state.walletBalance };
      },
      update: async ({ data }) => {
        state.walletBalance = Number(data.balance);
        return { id: "customer-wallet", balance: state.walletBalance };
      },
    },
    walletTransaction: {
      findFirst: async () => state.walletTransaction,
      create: async ({ data }) => {
        state.walletRefundCreateCalls += 1;
        state.walletTransaction = { id: "wallet-refund", ...data };
        return state.walletTransaction;
      },
    },
  };
  const refundedByKey = new Map();
  prisma.$transaction = async (operation) => operation(tx);
  prisma.booking.findUnique = async () => state.booking;
  prisma.payment.findMany = async () => state.payments;
  prisma.walletTransaction.findFirst = async () => state.walletTransaction;
  bookingFinanceService.cancelBookingFinance = async () => null;
  inventoryConsumptionService.syncBookingInventoryConsumption = async () => undefined;
  paymentRefundService.createRazorpayRefund = async (input) => {
    if (refundedByKey.has(input.idempotencyKey)) return refundedByKey.get(input.idempotencyKey);
    state.razorpayRefundCalls += 1;
    state.booking.totalPaid = Math.max(0, state.booking.totalPaid - input.amount);
    const result = { id: "razorpay-refund", refundAmount: input.amount, status: "PROCESSED" };
    refundedByKey.set(input.idempotencyKey, result);
    return result;
  };
  try {
    const first = await bookingService.cancelBooking(salonId, "Change of plans");
    const second = await bookingService.cancelBooking(salonId, "Change of plans");
    assert.equal(first.status, "CANCELLED");
    assert.equal(first.refundStatus, "PROCESSED");
    assert.equal(first.refunds.find((refund) => refund.method === "WALLET").destination, "ZippCash");
    assert.equal(first.refunds.find((refund) => refund.method === "RAZORPAY").destination, "Original payment source");
    assert.equal(second.refundStatus, "PROCESSED");
    assert.equal(state.walletBalance, 300);
    assert.equal(state.walletRefundCreateCalls, 1);
    assert.equal(state.razorpayRefundCalls, 1);
    assert.equal(state.booking.totalPaid, 0);
  } finally {
    prisma.$transaction = originalTransaction;
    prisma.booking.findUnique = originalBookingFindUnique;
    prisma.payment.findMany = originalPaymentFindMany;
    prisma.walletTransaction.findFirst = originalWalletTransactionFindFirst;
    bookingFinanceService.cancelBookingFinance = originalCancelFinance;
    inventoryConsumptionService.syncBookingInventoryConsumption = originalSyncInventory;
    paymentRefundService.createRazorpayRefund = originalCreateRefund;
  }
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
