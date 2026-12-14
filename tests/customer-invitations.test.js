const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const http = require("node:http");
const jwt = require("jsonwebtoken");

process.env.NODE_ENV = "test";
process.env.CUSTOMER_OTP_EXPOSE_TEST = "true";
process.env.JWT_SECRET ||= "customer-invitation-test-secret";

const smtp = require("../dist/modules/delivery/smtp.service");
const whatsapp = require("../dist/modules/whatsapp/whatsapp.service");
const originalSendMail = smtp.sendMail;
const originalSendMessage = whatsapp.whatsappService.sendMessage;
smtp.sendMail = async () => undefined;
const { prisma } = require("../dist/infrastructure/database/prisma");
const app = require("../dist/app").default;
const { cacheInvalidate } = require("../dist/infrastructure/redis/cache");
const { customerInvitationsService } = require("../dist/modules/customer-invitations/customer-invitations.service");

const invalidatePermissionCaches = async () => {
  await Promise.all([
    cacheInvalidate("rbac:perms:*"),
    cacheInvalidate("subscription:*"),
    cacheInvalidate("menus:*"),
  ]);
};

test("customer invitation lifecycle, OTP registration, salon linking, and authorization", async () => {
  const [adminRole, vendorRole, customerRole] = await Promise.all(
    ["ADMIN", "VENDOR", "CUSTOMER"].map((name) =>
      prisma.role.upsert({ where: { name }, update: {}, create: { name }, select: { id: true } }),
    ),
  );
  const suffix = `${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
  let phoneCounter = 0;
  const makePhone = () => `+919${String(Date.now() + phoneCounter++).slice(-9)}`;
  const created = {
    users: [],
    salons: [],
    invitations: [],
    subscriptions: [],
    plans: [],
    whatsappContacts: [],
    whatsappConnections: [],
    whatsappTemplates: [],
    acceptedCustomers: [],
  };
  let previousFeatureState;
  let createdFeaturePermissionIds = [];
  let createdPermissionIds = [];
  let server;
  try {
    const createUser = async (name, roleId) => {
      const user = await prisma.user.create({
        data: {
          firstName: name,
          email: `${name.toLowerCase().replace(/\s/g, "-")}-${suffix}@example.test`,
          phone: makePhone(),
          countryCode: "+91",
          password: "unused-test-password",
          roles: { create: { roleId } },
        },
        select: { id: true, email: true, phone: true },
      });
      created.users.push(user.id);
      return user;
    };
    const createSalon = async (ownerId, name) => {
      const salon = await prisma.salon.create({
        data: { name: `${name} ${suffix}`, ownerId, timings: {} },
        select: { id: true },
      });
      created.salons.push(salon.id);
      return salon;
    };

    const admin = await createUser("Invitation Admin", adminRole.id);
    const owner = await createUser("Invitation Owner", vendorRole.id);
    const otherOwner = await createUser("Other Invitation Owner", vendorRole.id);
    const primarySalon = await createSalon(owner.id, "Invitation Salon");
    const otherSalon = await createSalon(otherOwner.id, "Other Invitation Salon");

    const plan = await prisma.subscriptionPlan.create({
      data: { name: `Customer Invite Test ${suffix}`, slug: `customer-invite-test-${suffix}`, monthlyPrice: 0, annualPrice: 0 },
      select: { id: true },
    });
    created.plans.push(plan.id);
    const subscription = await prisma.subscription.create({
      data: { vendorId: owner.id, salonId: primarySalon.id, planId: plan.id, billingCycle: "MONTHLY", status: "ACTIVE" },
      select: { id: true },
    });
    created.subscriptions.push(subscription.id);

    const existingFeature = await prisma.subscriptionFeature.findUnique({
      where: { key: "customer_management" },
      select: { id: true, isActive: true },
    });
    previousFeatureState = existingFeature ?? null;
    const feature = await prisma.subscriptionFeature.upsert({
      where: { key: "customer_management" },
      update: { isActive: true },
      create: { key: "customer_management", displayName: "Customer Management", isActive: true },
      select: { id: true },
    });
    const actions = ["customers.create", "customers.view", "customers.edit", "customers.delete"];
    for (const action of actions) {
      const existingPermission = await prisma.permission.findUnique({
        where: { action },
        select: { id: true },
      });
      const permission = await prisma.permission.upsert({
        where: { action },
        update: {},
        create: { action, description: `Access ${action}` },
        select: { id: true },
      });
      if (!existingPermission) createdPermissionIds.push(permission.id);
      const existingFeaturePermission = await prisma.subscriptionFeaturePermission.findUnique({
        where: { featureId_permissionId: { featureId: feature.id, permissionId: permission.id } },
        select: { id: true },
      });
      if (!existingFeaturePermission) createdFeaturePermissionIds.push(permission.id);
      await prisma.subscriptionFeaturePermission.upsert({
        where: { featureId_permissionId: { featureId: feature.id, permissionId: permission.id } },
        update: {},
        create: { featureId: feature.id, permissionId: permission.id },
      });
      await prisma.userPermission.upsert({
        where: { userId_permissionId: { userId: owner.id, permissionId: permission.id } },
        update: { isAllowed: true },
        create: { userId: owner.id, permissionId: permission.id, isAllowed: true },
      });
    }
    await prisma.subscriptionPlanFeature.upsert({
      where: { planId_featureId: { planId: plan.id, featureId: feature.id } },
      update: { enabled: true },
      create: { planId: plan.id, featureId: feature.id, enabled: true },
    });
    await invalidatePermissionCaches();

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    const tokens = new Map();
    const tokenFor = (userId) => {
      if (!tokens.has(userId)) tokens.set(userId, jwt.sign({ userId }, process.env.JWT_SECRET));
      return tokens.get(userId);
    };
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
    const invitationIds = [];
    const generate = async (salonId, payload = {}, userId = admin.id) => {
      const result = await request(
        "/api/v1/customer-invitations/generate",
        "POST",
        { salonId, ...payload },
        userId,
      );
      assert.equal(result.status, 201, JSON.stringify(result.body));
      created.invitations.push(result.body.data.id);
      invitationIds.push(result.body.data.id);
      return result.body.data;
    };
    const validate = (inviteCode, inviteToken, details = {}) =>
      request("/api/v1/customer-invitations/validate", "POST", { inviteCode, inviteToken, ...details });

    const whatsappPhone = makePhone();
    const contact = await prisma.whatsAppContact.create({
      data: {
        vendorId: owner.id,
        salonId: primarySalon.id,
        name: "Opted-in invite recipient",
        phoneNumber: whatsappPhone,
        normalizedPhoneNumber: whatsappPhone,
        countryCode: "+91",
        optInStatus: "OPTED_IN",
      },
      select: { id: true },
    });
    created.whatsappContacts.push(contact.id);
    const connection = await prisma.whatsAppConnection.create({
      data: {
        vendorId: owner.id,
        salonId: primarySalon.id,
        businessAccountId: `business-${suffix}`,
        phoneNumberId: `phone-${suffix}`,
        encryptedAccessToken: "test-encrypted-token",
        apiVersion: "v21.0",
        status: "CONNECTED",
      },
      select: { id: true },
    });
    created.whatsappConnections.push(connection.id);
    const template = await prisma.whatsAppTemplate.create({
      data: {
        vendorId: owner.id,
        salonId: primarySalon.id,
        name: `customer_invitation_${suffix.replace(/[^a-zA-Z0-9]/g, "")}`,
        language: "en",
        category: "UTILITY",
        body: "Join our salon: {{1}}",
        status: "APPROVED",
        providerStatus: "APPROVED",
        createdBy: admin.id,
      },
      select: { id: true },
    });
    created.whatsappTemplates.push(template.id);
    whatsapp.whatsappService.sendMessage = async () => {
      throw new Error("Simulated WhatsApp queue failure");
    };
    const whatsappInvite = await generate(primarySalon.id, {
      customerName: "WhatsApp Customer",
      mobile: whatsappPhone,
      sendWhatsApp: true,
      whatsAppConnectionId: connection.id,
      whatsAppTemplateId: template.id,
    });
    assert.equal(whatsappInvite.whatsApp.status, "FAILED");
    assert.ok(await prisma.customerInvitation.findUnique({ where: { id: whatsappInvite.id } }));
    whatsapp.whatsappService.sendMessage = originalSendMessage;

    const ownerInvite = await generate(primarySalon.id, {
      customerName: "Named Invite",
      mobile: makePhone(),
      email: `invite-${suffix}@example.test`,
      expiresAt: null,
    }, owner.id);
    assert.match(ownerInvite.inviteCode, /^CUST-[A-Z0-9]{6}$/);
    assert.match(ownerInvite.inviteUrl, /\/customer\/invite\/CUST-[A-Z0-9]{6}\?token=/);
    assert.equal(ownerInvite.status, "PENDING");
    const persistedOwnerInvite = await prisma.customerInvitation.findUnique({
      where: { id: ownerInvite.id },
      select: { inviteCodeHash: true, inviteCodeEncrypted: true, inviteTokenHash: true, inviteTokenEncrypted: true },
    });
    assert.notEqual(persistedOwnerInvite.inviteCodeHash, ownerInvite.inviteCode);
    assert.notEqual(persistedOwnerInvite.inviteCodeEncrypted, ownerInvite.inviteCode);
    assert.ok(persistedOwnerInvite.inviteTokenHash);
    assert.ok(persistedOwnerInvite.inviteTokenEncrypted);
    const simultaneousInvites = await Promise.all(
      Array.from({ length: 5 }, () => generate(primarySalon.id)),
    );
    assert.equal(new Set(simultaneousInvites.map(({ inviteCode }) => inviteCode)).size, simultaneousInvites.length);

    const ownerList = await request(`/api/v1/customer-invitations?salonId=${primarySalon.id}&search=Named%20Invite`, "GET", undefined, owner.id);
    assert.equal(ownerList.status, 200, JSON.stringify(ownerList.body));
    assert.equal(ownerList.body.data.invitations.length, 1);
    assert.equal(ownerList.body.data.invitations[0].id, ownerInvite.id);
    const crossSalonList = await request(`/api/v1/customer-invitations?salonId=${otherSalon.id}`, "GET", undefined, owner.id);
    assert.equal(crossSalonList.status, 403);

    const publicValidation = await validate(ownerInvite.inviteCode, new URL(ownerInvite.inviteUrl).searchParams.get("token"), {
      mobile: ownerInvite.mobile,
      email: ownerInvite.email,
    });
    assert.equal(publicValidation.status, 200, JSON.stringify(publicValidation.body));
    assert.equal(publicValidation.body.data.salon.id, primarySalon.id);
    assert.equal(publicValidation.body.data.salon.name.startsWith("Invitation Salon"), true);
    assert.equal(publicValidation.body.data.invitation.status, "PENDING");
    assert.equal((await validate(ownerInvite.inviteCode, "wrong-token-value-123456789012345678901234567890")).status, 404);
    assert.equal((await validate(ownerInvite.inviteCode, undefined, { mobile: makePhone() })).status, 400);
    assert.equal((await request("/api/v1/customer-invitations/validate", "POST", { inviteCode: "invalid" })).status, 400);
    assert.equal((await validate("CUST-AAAAAA")).status, 404);

    const duplicate = await request("/api/v1/customer-invitations/generate", "POST", {
      salonId: primarySalon.id,
      mobile: ownerInvite.mobile,
      email: `another-${suffix}@example.test`,
    }, owner.id);
    assert.equal(duplicate.status, 409);

    const unauthorizedCustomer = await createUser("Invite Customer", customerRole.id);
    const deniedGenerate = await request("/api/v1/customer-invitations/generate", "POST", {
      salonId: primarySalon.id,
    }, unauthorizedCustomer.id);
    assert.equal(deniedGenerate.status, 403);

    const registeredMobile = makePhone();
    const registeredEmail = `new-customer-${suffix}@example.test`;
    const registrationInvite = await generate(primarySalon.id, {
      customerName: "New Customer",
      mobile: registeredMobile,
      email: registeredEmail,
    });
    const registration = await request("/api/v1/customer/auth/register", "POST", {
      firstName: "New",
      lastName: "Customer",
      email: registeredEmail,
      phone: registeredMobile,
      countryCode: "+91",
      inviteCode: registrationInvite.inviteCode,
      inviteToken: new URL(registrationInvite.inviteUrl).searchParams.get("token"),
    });
    assert.equal(registration.status, 200, JSON.stringify(registration.body));
    const newCustomerId = registration.body.data.userId;
    created.acceptedCustomers.push(newCustomerId);
    const beforeOtp = await prisma.customerInvitation.findUnique({
      where: { id: registrationInvite.id },
      select: { status: true, customerId: true },
    });
    assert.equal(beforeOtp.status, "PENDING");
    assert.equal(beforeOtp.customerId, newCustomerId);
    assert.equal(await prisma.salonCustomer.count({ where: { salonId: primarySalon.id, userId: newCustomerId } }), 0);

    const otpLogin = await request("/api/v1/customer/auth/otp/email/verify", "POST", {
      identifier: registeredEmail,
      code: registration.body.data.testOtp,
      challengeId: registration.body.data.challengeId,
    });
    assert.equal(otpLogin.status, 200, JSON.stringify(otpLogin.body));
    assert.equal(otpLogin.body.data.customer.id, newCustomerId);
    const acceptedNewInvite = await prisma.customerInvitation.findUnique({
      where: { id: registrationInvite.id },
      select: { status: true, customerId: true, acceptedAt: true },
    });
    assert.equal(acceptedNewInvite.status, "ACCEPTED");
    assert.equal(acceptedNewInvite.customerId, newCustomerId);
    assert.ok(acceptedNewInvite.acceptedAt);
    assert.equal((await validate(registrationInvite.inviteCode)).status, 409);
    assert.equal(await prisma.salonCustomer.count({ where: { salonId: primarySalon.id, userId: newCustomerId } }), 1);
    const customerList = await request(`/api/v1/customers/salon/${primarySalon.id}`, "GET", undefined, admin.id);
    assert.equal(customerList.status, 200, JSON.stringify(customerList.body));
    assert.ok(customerList.body.data.customers.some(({ user }) => user.id === newCustomerId));
    const bookingCustomerLookup = await request("/api/v1/customers/lookup", "POST", {
      salonId: primarySalon.id,
      mobile: registeredMobile,
      countryCode: "+91",
    }, admin.id);
    assert.equal(bookingCustomerLookup.status, 200, JSON.stringify(bookingCustomerLookup.body));
    assert.equal(bookingCustomerLookup.body.exists, true);
    assert.equal(bookingCustomerLookup.body.data.id, newCustomerId);

    const existingCustomer = await createUser("Existing Customer", customerRole.id);
    const otherCustomer = await createUser("Concurrent Customer", customerRole.id);
    const customerMembership = await prisma.salonCustomer.create({
      data: { salonId: otherSalon.id, userId: existingCustomer.id },
      select: { id: true },
    });
    const secondMembership = await prisma.salonCustomer.create({
      data: { salonId: otherSalon.id, userId: otherCustomer.id },
      select: { id: true },
    });
    const existingInvite = await generate(primarySalon.id, {
      customerName: "Existing Customer",
      mobile: existingCustomer.phone,
      email: existingCustomer.email,
    });
    const existingAcceptance = await request("/api/v1/customer-invitations/accept", "POST", {
      inviteCode: existingInvite.inviteCode,
      inviteToken: new URL(existingInvite.inviteUrl).searchParams.get("token"),
    }, existingCustomer.id);
    assert.equal(existingAcceptance.status, 200, JSON.stringify(existingAcceptance.body));
    assert.equal(existingAcceptance.body.data.alreadyLinked, false);
    assert.equal(await prisma.salonCustomer.count({ where: { userId: existingCustomer.id } }), 2);
    assert.ok(await prisma.salonCustomer.findUnique({
      where: { salonId_userId: { salonId: otherSalon.id, userId: existingCustomer.id } },
    }));

    const alreadyLinkedInvite = await generate(primarySalon.id, {
      customerName: "Already Linked Customer",
      mobile: existingCustomer.phone,
      email: existingCustomer.email,
    });
    const alreadyLinked = await request("/api/v1/customer-invitations/accept", "POST", {
      inviteCode: alreadyLinkedInvite.inviteCode,
    }, existingCustomer.id);
    assert.equal(alreadyLinked.status, 200, JSON.stringify(alreadyLinked.body));
    assert.equal(alreadyLinked.body.data.alreadyLinked, true);
    assert.equal(await prisma.salonCustomer.count({ where: { salonId: primarySalon.id, userId: existingCustomer.id } }), 1);

    const concurrentInvite = await generate(primarySalon.id, { customerName: "Concurrent Accept" });
    const concurrentAcceptance = await Promise.all([
      request("/api/v1/customer-invitations/accept", "POST", { inviteCode: concurrentInvite.inviteCode }, otherCustomer.id),
      request("/api/v1/customer-invitations/accept", "POST", { inviteCode: concurrentInvite.inviteCode }, otherCustomer.id),
    ]);
    assert.deepEqual(concurrentAcceptance.map(({ status }) => status).sort(), [200, 409]);
    assert.equal(await prisma.salonCustomer.count({ where: { salonId: primarySalon.id, userId: otherCustomer.id } }), 1);

    const resendInvite = await generate(primarySalon.id, { customerName: "Resend Customer" });
    const oldToken = new URL(resendInvite.inviteUrl).searchParams.get("token");
    const resent = await request(`/api/v1/customer-invitations/${resendInvite.id}/resend`, "POST", {}, owner.id);
    assert.equal(resent.status, 200, JSON.stringify(resent.body));
    const newToken = new URL(resent.body.data.inviteUrl).searchParams.get("token");
    assert.notEqual(oldToken, newToken);
    assert.equal((await validate(resendInvite.inviteCode, oldToken)).status, 404);
    assert.equal((await validate(resendInvite.inviteCode, newToken)).status, 200);

    const revokedInvite = await generate(primarySalon.id, { customerName: "Revoked Customer" });
    const revoked = await request(`/api/v1/customer-invitations/${revokedInvite.id}/revoke`, "PATCH", {}, owner.id);
    assert.equal(revoked.status, 200, JSON.stringify(revoked.body));
    assert.equal((await validate(revokedInvite.inviteCode)).status, 410);
    assert.equal((await request(`/api/v1/customer-invitations/${revokedInvite.id}/resend`, "POST", {}, owner.id)).status, 409);

    const expiredInvite = await generate(primarySalon.id, { customerName: "Expired Customer" });
    await prisma.customerInvitation.update({
      where: { id: expiredInvite.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    assert.equal((await validate(expiredInvite.inviteCode)).status, 410);
    assert.equal(
      (await prisma.customerInvitation.findUnique({ where: { id: expiredInvite.id }, select: { status: true } })).status,
      "EXPIRED",
    );

    const otherSalonInvite = await generate(otherSalon.id, { customerName: "Isolation Customer" });
    const ownerInvitations = await customerInvitationsService.listInvitations(
      { userId: owner.id, roles: ["VENDOR"] },
      { page: 1, limit: 100 },
    );
    assert.ok(!ownerInvitations.invitations.some(({ id }) => id === otherSalonInvite.id));
    const foreignGet = await customerInvitationsService.validateInvitation(otherSalonInvite.inviteCode);
    assert.equal(foreignGet.valid, true);

    const invitationStatus = await prisma.customerInvitation.findMany({
      where: { id: { in: invitationIds } },
      select: { status: true },
    });
    assert.ok(invitationStatus.length >= 8);
    assert.equal(customerMembership.id !== secondMembership.id, true);
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    whatsapp.whatsappService.sendMessage = originalSendMessage;
    const ids = [...new Set(created.invitations)];
    await prisma.subscriptionAuditLog.deleteMany({
      where: { targetType: "CUSTOMER_INVITATION", targetId: { in: ids } },
    });
    await prisma.customerInvitation.deleteMany({ where: { id: { in: ids } } });
    await prisma.customerOtpChallenge.deleteMany({ where: { userId: { in: created.acceptedCustomers } } });
    await prisma.whatsAppContact.deleteMany({ where: { id: { in: created.whatsappContacts } } });
    await prisma.whatsAppTemplate.deleteMany({ where: { id: { in: created.whatsappTemplates } } });
    await prisma.whatsAppConnection.deleteMany({ where: { id: { in: created.whatsappConnections } } });
    await prisma.salonCustomer.deleteMany({ where: { userId: { in: created.users.concat(created.acceptedCustomers) } } });
    await prisma.subscription.deleteMany({ where: { id: { in: created.subscriptions } } });
    await prisma.salon.deleteMany({ where: { id: { in: created.salons } } });
    await prisma.user.deleteMany({ where: { id: { in: [...new Set([...created.users, ...created.acceptedCustomers])] } } });
    await prisma.subscriptionPlan.deleteMany({ where: { id: { in: created.plans } } });
    if (createdPermissionIds.length) {
      await prisma.permission.deleteMany({ where: { id: { in: createdPermissionIds } } });
    }
    if (previousFeatureState) {
      if (createdFeaturePermissionIds.length) {
        await prisma.subscriptionFeaturePermission.deleteMany({
          where: {
            featureId: previousFeatureState.id,
            permissionId: { in: createdFeaturePermissionIds },
          },
        });
      }
      await prisma.subscriptionFeature.update({
        where: { id: previousFeatureState.id },
        data: { isActive: previousFeatureState.isActive },
      });
    } else {
      const feature = await prisma.subscriptionFeature.findUnique({
        where: { key: "customer_management" },
        select: { id: true },
      });
      if (feature) {
        await prisma.subscriptionFeaturePermission.deleteMany({ where: { featureId: feature.id } });
        await prisma.subscriptionFeature.delete({ where: { id: feature.id } });
      }
    }
    await invalidatePermissionCaches();
    smtp.sendMail = originalSendMail;
    await prisma.$disconnect();
  }
});
