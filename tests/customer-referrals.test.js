const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const http = require("node:http");
const jwt = require("jsonwebtoken");

process.env.NODE_ENV = "test";
process.env.CUSTOMER_OTP_EXPOSE_TEST = "true";
process.env.JWT_SECRET ||= "customer-referral-test-secret";

const smtp = require("../dist/modules/delivery/smtp.service");
const whatsappConfig = require("../dist/modules/delivery/whatsapp-config.service");
smtp.sendMail = async () => undefined;
whatsappConfig.sendOtp = async () => undefined;
const { prisma } = require("../dist/infrastructure/database/prisma");
const app = require("../dist/app").default;
const { processReferralRewardsForCustomer } = require("../dist/modules/customer/referral.service");

test("admin campaign controls, referral signup, eligibility, and idempotent wallet rewards", async () => {
  const [adminRole, customerRole] = await Promise.all(
    ["ADMIN", "CUSTOMER"].map((name) =>
      prisma.role.upsert({ where: { name }, update: {}, create: { name }, select: { id: true } }),
    ),
  );
  const suffix = `${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
  let phoneCounter = 0;
  const phone = () => `+919${String(Date.now() + phoneCounter++).slice(-9)}`;
  const created = { users: [], campaignIds: [], referralIds: [], otpIds: [] };
  let defaultCampaignId;
  let defaultCampaignWasActive = false;
  let server;
  try {
    const createUser = async (name, roleId, profileComplete = false) => {
      const user = await prisma.user.create({
        data: {
          firstName: name,
          lastName: profileComplete ? "Customer" : null,
          email: `${name.toLowerCase().replace(/\s/g, "-")}-${suffix}@example.test`,
          phone: phone(),
          countryCode: "+91",
          password: "unused-referral-test-password",
          source: "CUSTOMER",
          isActive: true,
          ...(profileComplete ? { dob: new Date("1990-01-01T00:00:00.000Z"), gender: "MALE" } : {}),
          roles: { create: { roleId } },
        },
        select: { id: true, email: true, phone: true },
      });
      created.users.push(user.id);
      if (profileComplete) {
        await prisma.customerAddress.create({
          data: {
            customerId: user.id,
            label: "Home",
            addressLine1: "1 Test Street",
            city: "Pune",
            state: "Maharashtra",
            country: "India",
            postalCode: "411001",
            isDefault: true,
          },
        });
      }
      return user;
    };

    const admin = await createUser("Referral Admin", adminRole.id);
    const referrer = await createUser("Referral Sender", customerRole.id, true);
    const defaultReferrer = await createUser("Default Campaign Sender", customerRole.id, true);

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    const tokenFor = (userId) => jwt.sign({ userId }, process.env.JWT_SECRET);
    const request = async (path, method = "GET", body, userId) => {
      const response = await fetch(`${baseUrl}${path}`, {
        method,
        headers: {
          ...(userId ? { Authorization: `Bearer ${tokenFor(userId)}` } : {}),
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      return { status: response.status, body: await response.json() };
    };

    const campaignList = await request("/api/v1/admin/referral-campaigns", "GET", undefined, admin.id);
    assert.equal(campaignList.status, 200, JSON.stringify(campaignList.body));
    const setupCampaign = campaignList.body.data.items.find(({ name }) => name === "Customer Referral Program");
    assert.ok(setupCampaign, "migration should provide a default referral campaign");
    defaultCampaignId = setupCampaign.id;
    defaultCampaignWasActive = setupCampaign.status === "ACTIVE";
    assert.equal(setupCampaign.referredCustomerRewardAmount, 25);
    assert.equal(setupCampaign.status, "ACTIVE");

    const campaignInput = {
      name: `Referral Integration ${suffix}`,
      description: "End-to-end referral reward verification",
      referredCustomerRewardAmount: 25,
      referrerRewardAmount: 10,
      currency: "INR",
      eligibilityCondition: "REGISTRATION_OTP",
      minimumQualifyingAmount: 0,
      maximumReferralsPerCustomer: 1,
      maximumRewardBudget: 100,
      perCustomerRewardLimit: 100,
      termsAndConditions: "Test terms",
      isActive: false,
    };
    const createdCampaign = await request("/api/v1/admin/referral-campaigns", "POST", campaignInput, admin.id);
    assert.equal(createdCampaign.status, 201, JSON.stringify(createdCampaign.body));
    const campaignId = createdCampaign.body.data.id;
    created.campaignIds.push(campaignId);

    const generated = await request("/api/v1/customer/referrals/generate", "POST", {}, referrer.id);
    assert.equal(generated.status, 201, JSON.stringify(generated.body));
    const referralCode = generated.body.data.referralCode;
    assert.match(referralCode, /^[A-Z0-9]{8}$/);
    assert.match(generated.body.data.referralUrl, new RegExp(`[?&]ref=${referralCode}$`));
    assert.equal(generated.body.data.isActive, true);
    assert.equal(generated.body.data.campaignId, setupCampaign.id);

    const defaultValidation = await request("/api/v1/customer/referrals/validate", "POST", { referralCode });
    assert.equal(defaultValidation.status, 200, JSON.stringify(defaultValidation.body));
    assert.equal(defaultValidation.body.data.campaign.id, setupCampaign.id);
    assert.equal(defaultValidation.body.data.campaign.referredCustomerReward, 25);

    const defaultReferrerCode = await request(
      "/api/v1/customer/referrals/generate",
      "POST",
      {},
      defaultReferrer.id,
    );
    assert.equal(defaultReferrerCode.status, 201, JSON.stringify(defaultReferrerCode.body));
    const defaultReferredEmail = `default-referred-${suffix}@example.test`;
    const defaultRegistration = await request("/api/v1/customer/auth/register", "POST", {
      firstName: "Default",
      lastName: "Referred",
      email: defaultReferredEmail,
      phone: phone(),
      countryCode: "+91",
      referralCode: defaultReferrerCode.body.data.referralCode,
    });
    assert.equal(defaultRegistration.status, 200, JSON.stringify(defaultRegistration.body));
    const defaultReferredCustomerId = defaultRegistration.body.data.userId;
    created.users.push(defaultReferredCustomerId);
    const defaultOtp = await request("/api/v1/customer/auth/otp/email/verify", "POST", {
      identifier: defaultReferredEmail,
      code: defaultRegistration.body.data.testOtp,
      challengeId: defaultRegistration.body.data.challengeId,
    });
    assert.equal(defaultOtp.status, 200, JSON.stringify(defaultOtp.body));
    const defaultRedemption = await prisma.customerReferralRedemption.findUnique({
      where: { referredCustomerId: defaultReferredCustomerId },
      select: { id: true, status: true },
    });
    created.referralIds.push(defaultRedemption.id);
    assert.equal(defaultRedemption.status, "REWARDED");
    const defaultWallet = await prisma.customerWallet.findUnique({
      where: { customerId: defaultReferredCustomerId },
    });
    assert.equal(Number(defaultWallet.balance), 25);

    const defaultDeactivated = await request(
      `/api/v1/admin/referral-campaigns/${setupCampaign.id}/status`,
      "PATCH",
      { status: "INACTIVE" },
      admin.id,
    );
    assert.equal(defaultDeactivated.status, 200, JSON.stringify(defaultDeactivated.body));
    const inactiveValidation = await request("/api/v1/customer/referrals/validate", "POST", { referralCode });
    assert.equal(inactiveValidation.status, 409);
    assert.equal(inactiveValidation.body.code, "REFERRAL_CAMPAIGN_INACTIVE");
    assert.equal(inactiveValidation.body.message, "No active referral campaign is available.");

    const activated = await request(`/api/v1/admin/referral-campaigns/${campaignId}/status`, "PATCH", { status: "ACTIVE" }, admin.id);
    assert.equal(activated.status, 200, JSON.stringify(activated.body));
    assert.equal(activated.body.data.status, "ACTIVE");
    assert.equal(activated.body.data.isActive, true);

    const [sameCodeOne, sameCodeTwo] = await Promise.all([
      request("/api/v1/customer/referrals/generate", "POST", {}, referrer.id),
      request("/api/v1/customer/referrals/generate", "POST", {}, referrer.id),
    ]);
    assert.equal(sameCodeOne.status, 201);
    assert.equal(sameCodeTwo.status, 201);
    assert.equal(sameCodeOne.body.data.referralCode, referralCode);
    assert.equal(sameCodeTwo.body.data.referralCode, referralCode);
    assert.equal(sameCodeOne.body.data.referredCustomerReward, 25);
    assert.equal(sameCodeOne.body.data.referrerReward, 10);

    const validation = await request("/api/v1/customer/referrals/validate", "POST", { referralCode });
    assert.equal(validation.status, 200, JSON.stringify(validation.body));
    assert.equal(validation.body.data.valid, true);
    assert.equal(validation.body.data.campaign.referredCustomerReward, 25);
    assert.equal(validation.body.data.campaign.referrerReward, 10);
    assert.equal(validation.body.data.campaign.currency, "INR");

    const referredEmail = `referred-${suffix}@example.test`;
    const registration = await request("/api/v1/customer/auth/register", "POST", {
      firstName: "Referred",
      lastName: "Customer",
      email: referredEmail,
      phone: phone(),
      countryCode: "+91",
      referralCode,
    });
    assert.equal(registration.status, 200, JSON.stringify(registration.body));
    const referredCustomerId = registration.body.data.userId;
    created.users.push(referredCustomerId);
    const pendingBeforeOtp = await prisma.customerReferralRedemption.findUnique({
      where: { referredCustomerId },
      select: { id: true, status: true, referredRewardStatus: true, referrerRewardStatus: true },
    });
    created.referralIds.push(pendingBeforeOtp.id);
    assert.equal(pendingBeforeOtp.status, "PENDING");
    assert.equal(pendingBeforeOtp.referredRewardStatus, "PENDING");
    assert.equal(await prisma.customerWallet.count({ where: { customerId: referredCustomerId } }), 0);

    const otpLogin = await request("/api/v1/customer/auth/otp/email/verify", "POST", {
      identifier: referredEmail,
      code: registration.body.data.testOtp,
      challengeId: registration.body.data.challengeId,
    });
    assert.equal(otpLogin.status, 200, JSON.stringify(otpLogin.body));
    const otpToken = otpLogin.body.data.accessToken;
    const recordedOtp = await prisma.customerOtpChallenge.findUnique({
      where: { id: registration.body.data.challengeId },
      select: { id: true },
    });
    if (recordedOtp) created.otpIds.push(recordedOtp.id);

    const [referredWallet, referrerWallet] = await Promise.all([
      prisma.customerWallet.findUnique({ where: { customerId: referredCustomerId } }),
      prisma.customerWallet.findUnique({ where: { customerId: referrer.id } }),
    ]);
    assert.equal(Number(referredWallet.balance), 25);
    assert.equal(Number(referrerWallet.balance), 10);

    const rewardTransactions = await prisma.walletTransaction.findMany({
      where: { referralRedemptionId: pendingBeforeOtp.id },
      orderBy: { customerId: "asc" },
    });
    assert.equal(rewardTransactions.length, 2);
    assert.deepEqual(rewardTransactions.map(({ type }) => type), ["REFERRAL_REWARD", "REFERRAL_REWARD"]);
    assert.deepEqual(rewardTransactions.map(({ amount }) => Number(amount)).sort((a, b) => a - b), [10, 25]);
    assert.ok(rewardTransactions.every(({ referenceType, status, previousBalance }) =>
      referenceType === "REFERRAL" && status === "COMPLETED" && Number(previousBalance) === 0));

    await prisma.user.update({
      where: { id: referredCustomerId },
      data: {
        lastName: "Customer",
        dob: new Date("1992-05-01T00:00:00.000Z"),
        gender: "FEMALE",
        passwordConfigured: true,
      },
    });
    await prisma.customerAddress.create({
      data: {
        customerId: referredCustomerId,
        label: "Home",
        addressLine1: "2 Referral Street",
        city: "Pune",
        state: "Maharashtra",
        country: "India",
        postalCode: "411001",
        isDefault: true,
      },
    });

    const duplicateApply = await request("/api/v1/customer/referrals/apply", "POST", { referralCode }, referredCustomerId);
    assert.equal(duplicateApply.status, 409);
    assert.equal(duplicateApply.body.code, "REFERRAL_ALREADY_USED");
    const repeatRewardProcessing = await prisma.$transaction((tx) =>
      processReferralRewardsForCustomer(tx, referredCustomerId, "REGISTRATION_OTP"),
    );
    assert.equal(repeatRewardProcessing, 0);
    assert.equal(await prisma.walletTransaction.count({ where: { referralRedemptionId: pendingBeforeOtp.id } }), 2);
    assert.equal(Number((await prisma.customerWallet.findUnique({ where: { customerId: referredCustomerId } })).balance), 25);

    const summary = await request("/api/v1/customer/referrals/summary", "GET", undefined, referredCustomerId);
    assert.equal(summary.status, 200, JSON.stringify(summary.body));
    assert.equal(summary.body.data.totalRewardsEarned, 25);
    assert.equal(summary.body.data.pendingRewardAmount, 0);

    const startAt = encodeURIComponent(new Date(Date.now() - 24 * 60 * 60_000).toISOString());
    const endAt = encodeURIComponent(new Date(Date.now() + 24 * 60 * 60_000).toISOString());
    const referralFilters = `startAt=${startAt}&endAt=${endAt}&minimumRewardAmount=0&maximumRewardAmount=1000`;
    const adminReferrals = await request(`/api/v1/admin/referrals?${referralFilters}`, "GET", undefined, admin.id);
    assert.equal(adminReferrals.status, 200, JSON.stringify(adminReferrals.body));
    assert.ok(adminReferrals.body.data.items.some(({ id }) => id === pendingBeforeOtp.id));
    const report = await request(`/api/v1/admin/referral-reports?startAt=${startAt}&endAt=${endAt}`, "GET", undefined, admin.id);
    assert.equal(report.status, 200, JSON.stringify(report.body));
    assert.ok(report.body.data.totalWalletRewardsCredited >= 35);
    const managementSummary = await request(`/api/v1/admin/referrals/summary?startAt=${startAt}&endAt=${endAt}`, "GET", undefined, admin.id);
    assert.equal(managementSummary.status, 200, JSON.stringify(managementSummary.body));
    assert.equal(managementSummary.body.data.monthlyReferrals.length, 12);
    const referralDetail = await request(`/api/v1/admin/referrals/${pendingBeforeOtp.id}`, "GET", undefined, admin.id);
    assert.equal(referralDetail.status, 200, JSON.stringify(referralDetail.body));
    assert.equal(referralDetail.body.data.referred.currentWalletBalance, 25);
    const customerSearch = await request(`/api/v1/admin/referral-customers?search=${referralCode}`, "GET", undefined, admin.id);
    assert.equal(customerSearch.status, 200, JSON.stringify(customerSearch.body));
    assert.ok(customerSearch.body.data.items.some((item) => item.id === referrer.id));
    const adminWalletTransactions = await request(
      `/api/v1/admin/referral-wallet-transactions?customerId=${referredCustomerId}&page=1&limit=20&startAt=${startAt}&endAt=${endAt}`,
      "GET",
      undefined,
      admin.id,
    );
    assert.equal(adminWalletTransactions.status, 200, JSON.stringify(adminWalletTransactions.body));
    assert.equal(adminWalletTransactions.body.data.items.length, 1);
    assert.equal(Number(adminWalletTransactions.body.data.items[0].amount), 25);

    const limitValidation = await request("/api/v1/customer/referrals/validate", "POST", { referralCode });
    assert.equal(limitValidation.status, 409);
    assert.equal(limitValidation.body.code, "REFERRAL_LIMIT_REACHED");

    const exhaustedBudgetCampaign = await request("/api/v1/admin/referral-campaigns", "POST", {
      ...campaignInput,
      name: `Exhausted Budget Referral ${suffix}`,
      maximumReferralsPerCustomer: 5,
      maximumRewardBudget: 35,
      isActive: true,
    }, admin.id);
    assert.equal(exhaustedBudgetCampaign.status, 201, JSON.stringify(exhaustedBudgetCampaign.body));
    created.campaignIds.push(exhaustedBudgetCampaign.body.data.id);
    await prisma.referralConfig.update({
      where: { id: exhaustedBudgetCampaign.body.data.id },
      data: { budgetUsed: 35 },
    });
    const budgetValidation = await request("/api/v1/customer/referrals/validate", "POST", { referralCode });
    assert.equal(budgetValidation.status, 409);
    assert.equal(budgetValidation.body.code, "CAMPAIGN_BUDGET_EXCEEDED");

    const newConditionCampaign = await request("/api/v1/admin/referral-campaigns", "POST", {
      ...campaignInput,
      name: `Completed Booking Referral ${suffix}`,
      referredCustomerRewardAmount: 25,
      referrerRewardAmount: 0,
      eligibilityCondition: "FIRST_COMPLETED_PAID_BOOKING",
      minimumQualifyingAmount: 100,
      maximumReferralsPerCustomer: 5,
      maximumRewardBudget: 125,
      isActive: true,
    }, admin.id);
    assert.equal(newConditionCampaign.status, 201, JSON.stringify(newConditionCampaign.body));
    created.campaignIds.push(newConditionCampaign.body.data.id);

    const secondEmail = `booking-referral-${suffix}@example.test`;
    const secondRegistration = await request("/api/v1/customer/auth/register", "POST", {
      firstName: "Booking",
      lastName: "Referral",
      email: secondEmail,
      phone: phone(),
      countryCode: "+91",
      ref: referralCode,
    });
    assert.equal(secondRegistration.status, 200, JSON.stringify(secondRegistration.body));
    const secondCustomerId = secondRegistration.body.data.userId;
    created.users.push(secondCustomerId);
    const secondOtp = await request("/api/v1/customer/auth/otp/email/verify", "POST", {
      identifier: secondEmail,
      code: secondRegistration.body.data.testOtp,
      challengeId: secondRegistration.body.data.challengeId,
    });
    assert.equal(secondOtp.status, 200, JSON.stringify(secondOtp.body));
    const secondRedemption = await prisma.customerReferralRedemption.findUnique({
      where: { referredCustomerId: secondCustomerId },
      select: { id: true, status: true },
    });
    created.referralIds.push(secondRedemption.id);
    assert.equal(secondRedemption.status, "PENDING");
    assert.equal(await prisma.customerWallet.count({ where: { customerId: secondCustomerId } }), 0);
    await prisma.$transaction((tx) =>
      processReferralRewardsForCustomer(tx, secondCustomerId, "BOOKING_COMPLETED_PAID", 80, 80),
    );
    assert.equal(await prisma.customerWallet.count({ where: { customerId: secondCustomerId } }), 0);
    await prisma.$transaction((tx) =>
      processReferralRewardsForCustomer(tx, secondCustomerId, "BOOKING_COMPLETED_PAID", 120, 110),
    );
    assert.equal(await prisma.customerWallet.count({ where: { customerId: secondCustomerId } }), 0);
    await prisma.$transaction((tx) =>
      processReferralRewardsForCustomer(tx, secondCustomerId, "BOOKING_COMPLETED_PAID", 120, 120),
    );
    assert.equal(Number((await prisma.customerWallet.findUnique({ where: { customerId: secondCustomerId } })).balance), 25);
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (created.referralIds.length) {
      await prisma.subscriptionAuditLog.deleteMany({
        where: { targetType: "REFERRAL_CAMPAIGN", targetId: { in: created.campaignIds } },
      });
      await prisma.customerReferralRedemption.deleteMany({ where: { id: { in: created.referralIds } } });
    }
    if (created.users.length) {
      await prisma.walletTransaction.deleteMany({ where: { customerId: { in: created.users } } });
      await prisma.customerWallet.deleteMany({ where: { customerId: { in: created.users } } });
      await prisma.customerReferral.deleteMany({ where: { referrerCustomerId: { in: created.users } } });
      await prisma.customerOtpChallenge.deleteMany({ where: { userId: { in: created.users } } });
      await prisma.customerAddress.deleteMany({ where: { customerId: { in: created.users } } });
      await prisma.user.deleteMany({ where: { id: { in: created.users } } });
    }
    if (created.campaignIds.length) {
      await prisma.referralConfig.deleteMany({ where: { id: { in: created.campaignIds } } });
    }
    if (defaultCampaignWasActive && defaultCampaignId) {
      await prisma.referralConfig.update({
        where: { id: defaultCampaignId },
        data: { campaignActive: true },
      });
    }
    await prisma.$disconnect();
  }
});
