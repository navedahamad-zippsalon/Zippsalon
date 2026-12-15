const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const http = require("node:http");
const jwt = require("jsonwebtoken");

process.env.NODE_ENV = "test";
process.env.JWT_SECRET ||= "referral-wallet-test-secret";

const { prisma } = require("../dist/infrastructure/database/prisma");
const app = require("../dist/app").default;

test("admin adjustment and customer booking redemption update the existing wallet ledger", async () => {
  const suffix = crypto.randomUUID();
  const phone = `+919${Date.now().toString().slice(-9)}`;
  const ownerEmail = `wallet-owner-${suffix}@example.test`;
  const customerEmail = `wallet-customer-${suffix}@example.test`;
  const adminEmail = `wallet-admin-${suffix}@example.test`;
  const bookingId = crypto.randomUUID();
  const created = { userIds: [], salonId: undefined, addressId: undefined, bookingId };
  const server = http.createServer(app);

  try {
    const [adminRole, customerRole] = await Promise.all([
      prisma.role.upsert({ where: { name: "ADMIN" }, update: {}, create: { name: "ADMIN" } }),
      prisma.role.upsert({ where: { name: "CUSTOMER" }, update: {}, create: { name: "CUSTOMER" } }),
    ]);
    const referralPermissions = await prisma.permission.findMany({
      where: { action: { in: ["referral.manage_wallet", "referral.manage_redemption"] } },
      select: { id: true },
    });
    await prisma.rolePermission.createMany({
      data: referralPermissions.map(({ id }) => ({ roleId: adminRole.id, permissionId: id })),
      skipDuplicates: true,
    });
    const [admin, owner, customer] = await Promise.all([
      prisma.user.create({
        data: {
          firstName: "Wallet",
          lastName: "Admin",
          email: adminEmail,
          phone: `${phone}1`,
          countryCode: "+91",
          password: "unused-wallet-test-password",
          roles: { create: { roleId: adminRole.id } },
        },
        select: { id: true },
      }),
      prisma.user.create({
        data: {
          firstName: "Wallet",
          lastName: "Owner",
          email: ownerEmail,
          phone: `${phone}2`,
          countryCode: "+91",
          password: "unused-wallet-test-password",
        },
        select: { id: true },
      }),
      prisma.user.create({
        data: {
          firstName: "Wallet",
          lastName: "Customer",
          email: customerEmail,
          phone: `${phone}3`,
          countryCode: "+91",
          password: "unused-wallet-test-password",
          passwordConfigured: true,
          gender: "FEMALE",
          dob: new Date("1990-01-01T00:00:00.000Z"),
          roles: { create: { roleId: customerRole.id } },
        },
        select: { id: true },
      }),
    ]);
    created.userIds.push(admin.id, owner.id, customer.id);
    const address = await prisma.customerAddress.create({
      data: {
        customerId: customer.id,
        label: "Home",
        addressLine1: "1 Wallet Test Road",
        city: "Pune",
        state: "Maharashtra",
        country: "India",
        postalCode: "411001",
        isDefault: true,
      },
      select: { id: true },
    });
    created.addressId = address.id;
    const salon = await prisma.salon.create({
      data: { name: `Wallet Test ${suffix}`, ownerId: owner.id, timings: {} },
      select: { id: true },
    });
    created.salonId = salon.id;
    await prisma.booking.create({
      data: {
        id: bookingId,
        salonId: salon.id,
        customerId: customer.id,
        bookingDate: new Date(Date.now() + 24 * 60 * 60_000),
        status: "CONFIRMED",
        medium: "APP",
        totalAmount: 500,
        finalAmount: 500,
        totalPaid: 0,
      },
    });

    await new Promise((resolve) => server.listen(0, resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    const token = (userId) => jwt.sign({ userId }, process.env.JWT_SECRET);
    const request = async (path, userId, { method = "GET", body, language = "en" } = {}) => {
      const response = await fetch(`${baseUrl}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${token(userId)}`,
          "X-Language": language,
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      return { status: response.status, body: await response.json() };
    };

    const adjustmentInput = {
      direction: "CREDIT",
      amount: 500,
      reason: "Integration test wallet funding",
      idempotencyKey: `wallet-credit-${suffix}`,
    };
    const credited = await request(`/api/v1/admin/referral-wallets/${customer.id}/adjustment`, admin.id, {
      method: "POST",
      body: adjustmentInput,
    });
    assert.equal(credited.status, 201, JSON.stringify(credited.body));
    assert.equal(credited.body.data.balance, 500);
    const repeatedCredit = await request(`/api/v1/admin/referral-wallets/${customer.id}/adjustment`, admin.id, {
      method: "POST",
      body: adjustmentInput,
    });
    assert.equal(repeatedCredit.status, 200, JSON.stringify(repeatedCredit.body));
    assert.equal(repeatedCredit.body.data.idempotent, true);
    assert.equal(await prisma.walletTransaction.count({ where: { customerId: customer.id } }), 1);

    const belowMinimum = await request("/api/v1/customer/wallet/redeem", customer.id, {
      method: "POST",
      language: "hi-Latn",
      body: { amount: 1, bookingId },
    });
    assert.equal(belowMinimum.status, 409);
    assert.equal(belowMinimum.body.messageKey, "wallet.redemption_below_minimum");
    assert.match(belowMinimum.body.message, /minimum se kam/);

    const redeemed = await request("/api/v1/customer/wallet/redeem", customer.id, {
      method: "POST",
      language: "hi",
      body: { amount: 300, bookingId },
    });
    assert.equal(redeemed.status, 200, JSON.stringify(redeemed.body));
    assert.equal(redeemed.body.message, "वॉलेट राशि सफलतापूर्वक रिडीम की गई।");
    assert.equal(redeemed.body.data.redeemedAmount, 100);
    assert.equal(redeemed.body.data.remainingWalletBalance, 400);
    assert.equal(redeemed.body.data.currency, "INR");

    const wallet = await prisma.customerWallet.findUnique({ where: { customerId: customer.id } });
    const booking = await prisma.booking.findUnique({ where: { id: bookingId } });
    const debit = await prisma.walletTransaction.findFirst({
      where: { customerId: customer.id, type: "DEBIT", referenceType: "BOOKING_PAYMENT" },
    });
    assert.equal(Number(wallet.balance), 400);
    assert.equal(Number(booking.totalPaid), 100);
    assert.equal(Number(debit.amount), 100);
    assert.equal(Number(debit.previousBalance), 500);
    assert.equal(Number(debit.updatedBalance), 400);

    const retry = await request("/api/v1/customer/wallet/redeem", customer.id, {
      method: "POST",
      body: { amount: 300, bookingId },
    });
    assert.equal(retry.status, 200, JSON.stringify(retry.body));
    assert.equal(retry.body.data.redeemedAmount, 100);
    assert.equal(await prisma.walletTransaction.count({
      where: { customerId: customer.id, type: "DEBIT", referenceType: "BOOKING_PAYMENT" },
    }), 1);

    const adminWallet = await request(`/api/v1/admin/referral-wallets/${customer.id}`, admin.id);
    assert.equal(adminWallet.status, 200, JSON.stringify(adminWallet.body));
    assert.equal(adminWallet.body.data.balance, 400);
    assert.equal(adminWallet.body.data.totalWalletCredits, 500);
    assert.equal(adminWallet.body.data.totalWalletDebits, 100);
    assert.equal(adminWallet.body.data.totalRedeemedAmount, 100);
    const walletList = await request(
      `/api/v1/admin/referral-wallets?search=${customer.id}&page=1&limit=10`,
      admin.id,
    );
    assert.equal(walletList.status, 200, JSON.stringify(walletList.body));
    assert.ok(walletList.body.data.items.some(({ customerId: listedCustomerId }) => listedCustomerId === customer.id));
    const walletTransactions = await request(
      `/api/v1/admin/referral-wallets/${customer.id}/transactions?page=1&limit=20`,
      admin.id,
    );
    assert.equal(walletTransactions.status, 200, JSON.stringify(walletTransactions.body));
    assert.equal(walletTransactions.body.data.items.length, 2);
    const filteredRedemptions = await request(
      `/api/v1/admin/wallet-redemptions?customerId=${customer.id}&minimumAmount=100&maximumAmount=100`,
      admin.id,
    );
    assert.equal(filteredRedemptions.status, 200, JSON.stringify(filteredRedemptions.body));
    assert.equal(filteredRedemptions.body.data.items.length, 1);
    assert.equal(filteredRedemptions.body.data.items[0].amount, 100);
    const invalidRedemptionRange = await request(
      `/api/v1/admin/wallet-redemptions?customerId=${customer.id}&minimumAmount=101&maximumAmount=100`,
      admin.id,
    );
    assert.equal(invalidRedemptionRange.status, 400);
    const history = await request("/api/v1/customer/wallet/redemptions", customer.id);
    assert.equal(history.status, 200, JSON.stringify(history.body));
    assert.equal(history.body.data.items.length, 1);
    assert.equal(history.body.data.items[0].amount, 100);
  } finally {
    if (server.listening) await new Promise((resolve) => server.close(resolve));
    await prisma.booking.deleteMany({ where: { id: bookingId } });
    if (created.salonId) await prisma.salon.deleteMany({ where: { id: created.salonId } });
    if (created.userIds.length) {
      await prisma.subscriptionAuditLog.deleteMany({
        where: { targetType: "CUSTOMER_WALLET", targetId: { in: created.userIds } },
      });
      await prisma.walletTransaction.deleteMany({ where: { customerId: { in: created.userIds } } });
      await prisma.customerWallet.deleteMany({ where: { customerId: { in: created.userIds } } });
      await prisma.customerAddress.deleteMany({ where: { customerId: { in: created.userIds } } });
      await prisma.user.deleteMany({ where: { id: { in: created.userIds } } });
    }
    await prisma.$disconnect();
  }
});
