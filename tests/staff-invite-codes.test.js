const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const http = require("node:http");
const jwt = require("jsonwebtoken");
const { prisma } = require("../dist/infrastructure/database/prisma");
const app = require("../dist/app").default;
const { cacheInvalidate } = require("../dist/infrastructure/redis/cache");
const { staffOnboardingService } = require("../dist/modules/staff/staff-onboarding.service");

const invalidatePermissionCaches = async () => {
  await Promise.all([
    cacheInvalidate("rbac:perms:*"),
    cacheInvalidate("subscription:*"),
  ]);
};

test("staff invite-code APIs generate, scope, validate, and accept invitations safely", async (t) => {
  const [adminRole, vendorRole, staffRole, customerRole] = await Promise.all(
    ["ADMIN", "VENDOR", "STAFF", "CUSTOMER"].map((name) =>
      prisma.role.upsert({ where: { name }, update: {}, create: { name }, select: { id: true } }),
    ),
  );
  const suffix = `${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
  const created = {
    users: [],
    salons: [],
    plans: [],
    subscriptions: [],
    invitations: [],
    acceptedStaff: [],
  };
  let staffFeatureState;
  let createdStaffFeaturePermission = false;
  let staffCreatePermissionId;
  let server;

  try {
    const createUser = async (name, roleId) => {
      const user = await prisma.user.create({
        data: {
          firstName: name,
          email: `${name.toLowerCase().replace(/\s/g, "-")}-${suffix}@example.test`,
          phone: `${Math.floor(1000000000 + Math.random() * 9000000000)}`,
          countryCode: "+91",
          password: "unused-test-password",
          roles: { create: { roleId } },
        },
        select: { id: true },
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

    const admin = await createUser("Invite Admin", adminRole.id);
    const owner = await createUser("Invite Owner", vendorRole.id);
    const otherOwner = await createUser("Other Invite Owner", vendorRole.id);
    const customer = await createUser("Invite Customer", customerRole.id);
    const salon = await createSalon(owner.id, "Invite Salon");
    const otherSalon = await createSalon(otherOwner.id, "Other Invite Salon");

    const plan = await prisma.subscriptionPlan.create({
      data: { name: `Invite Test ${suffix}`, slug: `invite-test-${suffix}`, monthlyPrice: 0, annualPrice: 0 },
      select: { id: true },
    });
    created.plans.push(plan.id);
    await prisma.subscription.create({
      data: { vendorId: owner.id, salonId: salon.id, planId: plan.id, billingCycle: "MONTHLY", status: "ACTIVE" },
      select: { id: true },
    }).then(({ id }) => created.subscriptions.push(id));

    const createPermission = async (action) =>
      prisma.permission.upsert({
        where: { action },
        update: {},
        create: { action, description: `Access ${action}` },
        select: { id: true },
      });
    const staffCreatePermission = await createPermission("staff.create");
    staffCreatePermissionId = staffCreatePermission.id;
    const existingStaffFeature = await prisma.subscriptionFeature.findUnique({
      where: { key: "staff_management" },
      select: { id: true, isActive: true },
    });
    staffFeatureState = existingStaffFeature ?? null;
    const staffFeature = await prisma.subscriptionFeature.upsert({
      where: { key: "staff_management" },
      update: { isActive: true },
      create: { key: "staff_management", displayName: "Staff Management", isActive: true },
      select: { id: true },
    });
    const existingFeaturePermission = await prisma.subscriptionFeaturePermission.findUnique({
      where: { featureId_permissionId: { featureId: staffFeature.id, permissionId: staffCreatePermission.id } },
      select: { id: true },
    });
    if (!existingFeaturePermission) {
      await prisma.subscriptionFeaturePermission.create({
        data: { featureId: staffFeature.id, permissionId: staffCreatePermission.id },
      });
      createdStaffFeaturePermission = true;
    }
    await prisma.subscriptionPlanFeature.upsert({
      where: { planId_featureId: { planId: plan.id, featureId: staffFeature.id } },
      update: { enabled: true },
      create: { planId: plan.id, featureId: staffFeature.id, enabled: true },
    });
    await prisma.userPermission.upsert({
      where: { userId_permissionId: { userId: owner.id, permissionId: staffCreatePermission.id } },
      update: { isAllowed: true },
      create: { userId: owner.id, permissionId: staffCreatePermission.id, isAllowed: true },
    });
    await invalidatePermissionCaches();

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    const tokens = new Map([
      [admin.id, jwt.sign({ userId: admin.id }, process.env.JWT_SECRET || "your-jwt-secret")],
      [owner.id, jwt.sign({ userId: owner.id }, process.env.JWT_SECRET || "your-jwt-secret")],
      [otherOwner.id, jwt.sign({ userId: otherOwner.id }, process.env.JWT_SECRET || "your-jwt-secret")],
      [customer.id, jwt.sign({ userId: customer.id }, process.env.JWT_SECRET || "your-jwt-secret")],
    ]);
    const request = async (path, method = "GET", body, userId) => {
      const response = await fetch(`${baseUrl}${path}`, {
        method,
        headers: {
          ...(userId ? { Authorization: `Bearer ${tokens.get(userId)}` } : {}),
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      return { status: response.status, body: await response.json() };
    };
    const generate = async (staffName, userId = admin.id, salonId = salon.id, details = {}) => {
      const result = await request("/api/v1/invites/generate", "POST", { salonId, staffName, ...details }, userId);
      assert.equal(result.status, 201, JSON.stringify(result.body));
      created.invitations.push(result.body.data.invitationId);
      return result.body.data;
    };
    const validate = (inviteCode) => request("/api/v1/invites/validate", "POST", { inviteCode });

    const ownerGenerated = await generate(`Owner Generated ${suffix}`, owner.id);
    assert.match(ownerGenerated.inviteCode, /^ZIPP-[A-Z0-9]{6}$/);

    const simultaneous = await Promise.all(
      Array.from({ length: 8 }, (_, index) => generate(`Concurrent ${index} ${suffix}`)),
    );
    const codes = [ownerGenerated, ...simultaneous].map(({ inviteCode }) => inviteCode);
    assert.equal(new Set(codes).size, codes.length);
    const otherOwnerGenerated = await generate(`Other Owner ${suffix}`, admin.id, otherSalon.id);

    const listed = await request(`/api/v1/invites?search=${encodeURIComponent(`Concurrent 0 ${suffix}`)}`, "GET", undefined, admin.id);
    assert.equal(listed.status, 200, JSON.stringify(listed.body));
    assert.equal(listed.body.data.items.length, 1);
    assert.equal(listed.body.data.items[0].inviteCode, simultaneous[0].inviteCode);

    const ownerInvitations = await staffOnboardingService.listInvitations(
      { userId: owner.id, roles: ["VENDOR"] },
      { page: 1, limit: 100 },
    );
    assert.ok(ownerInvitations.items.some(({ id }) => id === ownerGenerated.invitationId));
    assert.ok(!ownerInvitations.items.some(({ id }) => id === otherOwnerGenerated.invitationId));
    await assert.rejects(
      staffOnboardingService.getInvitation(
        { userId: owner.id, roles: ["VENDOR"] },
        otherOwnerGenerated.invitationId,
      ),
      (error) => error?.status === 403,
    );

    assert.equal((await validate(ownerGenerated.inviteCode)).status, 200);
    assert.equal((await validate("not-a-code")).status, 400);
    assert.equal((await validate("ZIPP-AAAAAA")).status, 404);
    const customerAttempt = await request(
      "/api/v1/invites/generate",
      "POST",
      { salonId: salon.id, staffName: "Not Authorized" },
      customer.id,
    );
    assert.equal(customerAttempt.status, 403);

    const expired = simultaneous[1];
    await prisma.staffInvitation.update({
      where: { id: expired.invitationId },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    assert.equal((await validate(expired.inviteCode)).status, 410);
    assert.equal(
      (await prisma.staffInvitation.findUnique({ where: { id: expired.invitationId }, select: { status: true } })).status,
      "EXPIRED",
    );

    const completed = simultaneous[2];
    await prisma.staffInvitation.update({
      where: { id: completed.invitationId },
      data: { status: "COMPLETED" },
    });
    assert.equal((await validate(completed.inviteCode)).status, 409);

    const revoked = simultaneous[3];
    const revokeResult = await request(
      `/api/v1/invites/${revoked.invitationId}/revoke`,
      "PATCH",
      {},
      admin.id,
    );
    assert.equal(revokeResult.status, 200, JSON.stringify(revokeResult.body));
    assert.equal((await validate(revoked.inviteCode)).status, 410);

    const resent = simultaneous[4];
    const resendResult = await request(
      `/api/v1/staff/invitations/${resent.invitationId}/resend`,
      "POST",
      {},
      admin.id,
    );
    assert.equal(resendResult.status, 200, JSON.stringify(resendResult.body));
    assert.notEqual(resendResult.body.data.inviteCode, resent.inviteCode);
    assert.equal((await validate(resent.inviteCode)).status, 404);
    assert.equal((await validate(resendResult.body.data.inviteCode)).status, 200);

    const accepted = await generate(`Accepted Staff ${suffix}`);
    const staffPhone = `8${String(Date.now()).slice(-9)}`;
    const draftResult = await request(
      `/api/v1/staff/onboarding/${accepted.inviteCode}/draft`,
      "PUT",
      {
        personal: { firstName: "Accepted", phone: staffPhone },
        employment: { joiningDate: "2026-01-15" },
        completed: ["personal", "employment"],
      },
    );
    assert.equal(draftResult.status, 200, JSON.stringify(draftResult.body));
    assert.equal(draftResult.body.data.applicationStatus, "DRAFT");
    const acceptResults = await Promise.all([
      request("/api/v1/invites/accept", "POST", { inviteCode: accepted.inviteCode }),
      request("/api/v1/invites/accept", "POST", { inviteCode: accepted.inviteCode }),
    ]);
    assert.deepEqual(acceptResults.map(({ status }) => status).sort(), [201, 409]);
    const acceptedResult = acceptResults.find(({ status }) => status === 201);
    const applicationId = acceptedResult.body.data.applicationId;
    assert.equal(acceptedResult.body.data.status, "PENDING_APPROVAL");
    assert.equal(await prisma.user.count({ where: { phone: staffPhone } }), 0);
    assert.equal(await prisma.salonStaff.count({ where: { salonId: salon.id } }), 0);
    const ownerApplication = await request(`/api/v1/staff-applications/${applicationId}`, "GET", undefined, owner.id);
    assert.equal(ownerApplication.status, 200, JSON.stringify(ownerApplication.body));
    assert.equal(ownerApplication.body.data.data.personal.firstName, "Accepted");
    const ownerApplicationList = await request(
      "/api/v1/staff-applications?status=PENDING_APPROVAL",
      "GET",
      undefined,
      owner.id,
    );
    assert.equal(ownerApplicationList.status, 200, JSON.stringify(ownerApplicationList.body));
    assert.ok(ownerApplicationList.body.data.items.some(({ id }) => id === applicationId));
    const crossSalonApplication = await request(`/api/v1/staff-applications/${applicationId}`, "GET", undefined, otherOwner.id);
    assert.equal(crossSalonApplication.status, 403);
    const missingReason = await request(
      `/api/v1/staff-applications/${applicationId}/request-changes`,
      "POST",
      {},
      owner.id,
    );
    assert.equal(missingReason.status, 400);
    const changesRequested = await request(
      `/api/v1/staff-applications/${applicationId}/request-changes`,
      "POST",
      { reason: "Please confirm the staff member's legal name." },
      owner.id,
    );
    assert.equal(changesRequested.status, 200, JSON.stringify(changesRequested.body));
    assert.equal(changesRequested.body.data.status, "CHANGES_REQUESTED");
    assert.equal((await validate(accepted.inviteCode)).status, 200);
    const resavedDraft = await request(
      `/api/v1/staff/onboarding/${accepted.inviteCode}/draft`,
      "PUT",
      {
        personal: { firstName: "Accepted Updated", phone: staffPhone },
        completed: ["personal", "employment"],
      },
    );
    assert.equal(resavedDraft.status, 200, JSON.stringify(resavedDraft.body));
    const resubmitted = await request("/api/v1/invites/accept", "POST", { inviteCode: accepted.inviteCode });
    assert.equal(resubmitted.status, 201, JSON.stringify(resubmitted.body));
    assert.equal(resubmitted.body.data.status, "PENDING_APPROVAL");
    const approved = await request(
      `/api/v1/staff-applications/${applicationId}/approve`,
      "POST",
      {},
      owner.id,
    );
    assert.equal(approved.status, 200, JSON.stringify(approved.body));
    assert.equal(approved.body.data.status, "APPROVED");
    const staffId = approved.body.data.staffId;
    const acceptedMember = await prisma.salonStaff.findUnique({
      where: { id: staffId },
      select: { userId: true },
    });
    assert.ok(acceptedMember);
    created.acceptedStaff.push({ staffId, userId: acceptedMember.userId });

    const staffPermission = await createPermission("staff.create");
    await prisma.userPermission.upsert({
      where: { userId_permissionId: { userId: acceptedMember.userId, permissionId: staffPermission.id } },
      update: { isAllowed: false },
      create: { userId: acceptedMember.userId, permissionId: staffPermission.id, isAllowed: false },
    });
    tokens.set(
      acceptedMember.userId,
      jwt.sign({ userId: acceptedMember.userId }, process.env.JWT_SECRET || "your-jwt-secret"),
    );
    await invalidatePermissionCaches();
    const staffAttempt = await request(
      "/api/v1/invites/generate",
      "POST",
      { salonId: salon.id, staffName: "Staff Without Permission" },
      acceptedMember.userId,
    );
    assert.equal(staffAttempt.status, 403);
    assert.equal((await validate(accepted.inviteCode)).status, 409);

    const acceptedUser = await prisma.user.findUnique({
      where: { id: acceptedMember.userId },
      select: { firstName: true, lastName: true, email: true, phone: true },
    });
    const linkedInvitation = await generate(
      `Existing Staff ${suffix}`,
      owner.id,
      salon.id,
      { email: acceptedUser.email, phone: acceptedUser.phone, sendWhatsApp: true },
    );
    assert.equal(linkedInvitation.delivery.whatsApp.status, "NOT_SENT");
    assert.equal(linkedInvitation.delivery.whatsApp.reason, "APPROVED_TEMPLATE_REQUIRED");
    assert.match(linkedInvitation.delivery.whatsAppUrl, /^https:\/\/wa\.me\/91/);
    const linkedDraft = await request(
      `/api/v1/staff/onboarding/${linkedInvitation.inviteCode}/draft`,
      "PUT",
      {
        personal: {
          firstName: acceptedUser.firstName,
          ...(acceptedUser.lastName ? { lastName: acceptedUser.lastName } : {}),
          email: acceptedUser.email,
          phone: acceptedUser.phone,
        },
        employment: { joiningDate: "2026-01-15" },
        completed: ["personal", "employment"],
      },
    );
    assert.equal(linkedDraft.status, 200, JSON.stringify(linkedDraft.body));
    const linkedSubmission = await request("/api/v1/invites/accept", "POST", { inviteCode: linkedInvitation.inviteCode });
    assert.equal(linkedSubmission.status, 201, JSON.stringify(linkedSubmission.body));
    const linkedApproval = await request(
      `/api/v1/staff-applications/${linkedSubmission.body.data.applicationId}/approve`,
      "POST",
      {},
      owner.id,
    );
    assert.equal(linkedApproval.status, 200, JSON.stringify(linkedApproval.body));
    assert.equal(linkedApproval.body.data.staffId, staffId);
    assert.equal(await prisma.salonStaff.count({ where: { userId: acceptedMember.userId, salonId: salon.id } }), 1);

    const rejected = await generate(`Rejected Staff ${suffix}`);
    const rejectedPhone = `7${String(Date.now()).slice(-9)}`;
    const rejectedDraft = await request(
      `/api/v1/staff/onboarding/${rejected.inviteCode}/draft`,
      "PUT",
      {
        personal: { firstName: "Rejected", phone: rejectedPhone },
        employment: { joiningDate: "2026-01-15" },
        bankDetails: { accountNumber: "123456789012" },
        bankAccountEncrypted: true,
        completed: ["personal", "employment"],
      },
    );
    assert.equal(rejectedDraft.status, 200, JSON.stringify(rejectedDraft.body));
    const storedRejectedDraft = await prisma.staffInvitationDraft.findUnique({
      where: { invitationId: rejected.invitationId },
      select: { data: true },
    });
    assert.notEqual(storedRejectedDraft.data.bankDetails.accountNumber, "123456789012");
    const publicRejectedDraft = await request(`/api/v1/staff/onboarding/${rejected.inviteCode}`, "GET");
    assert.equal(publicRejectedDraft.body.data.draft.bankDetails.accountNumber, "123456789012");
    const rejectedSubmission = await request("/api/v1/invites/accept", "POST", { inviteCode: rejected.inviteCode });
    assert.equal(rejectedSubmission.status, 201, JSON.stringify(rejectedSubmission.body));
    const storedSubmittedDraft = await prisma.staffInvitationDraft.findUnique({
      where: { invitationId: rejected.invitationId },
      select: { data: true },
    });
    assert.notEqual(storedSubmittedDraft.data.bankDetails.accountNumber, "123456789012");
    const storedApplication = await prisma.staffApplication.findUnique({
      where: { id: rejectedSubmission.body.data.applicationId },
      select: { data: true },
    });
    assert.notEqual(storedApplication.data.bankDetails.accountNumber, "123456789012");
    const ownerRejectedApplication = await request(
      `/api/v1/staff-applications/${rejectedSubmission.body.data.applicationId}`,
      "GET",
      undefined,
      owner.id,
    );
    assert.equal(ownerRejectedApplication.body.data.data.bankDetails.accountNumber, "123456789012");
    const rejection = await request(
      `/api/v1/staff-applications/${rejectedSubmission.body.data.applicationId}/reject`,
      "POST",
      { reason: "The submitted employment information could not be verified." },
      owner.id,
    );
    assert.equal(rejection.status, 200, JSON.stringify(rejection.body));
    assert.equal(rejection.body.data.status, "REJECTED");
    assert.equal(await prisma.user.count({ where: { phone: rejectedPhone } }), 0);
    assert.equal((await validate(rejected.inviteCode)).status, 409);
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    const invitationIds = [...new Set(created.invitations)];
    await prisma.subscriptionAuditLog.deleteMany({
      where: { targetType: "STAFF_INVITATION", targetId: { in: invitationIds } },
    });
    await prisma.staffInvitation.deleteMany({ where: { id: { in: invitationIds } } });
    for (const staff of created.acceptedStaff) {
      await prisma.salonStaff.deleteMany({ where: { id: staff.staffId } });
      await prisma.staffProfile.deleteMany({ where: { staffUserId: staff.userId } });
      await prisma.user.deleteMany({ where: { id: staff.userId } });
    }
    await prisma.subscription.deleteMany({ where: { id: { in: created.subscriptions } } });
    await prisma.salon.deleteMany({ where: { id: { in: created.salons } } });
    await prisma.user.deleteMany({ where: { id: { in: created.users } } });
    await prisma.subscriptionPlan.deleteMany({ where: { id: { in: created.plans } } });
    if (staffFeatureState) {
      if (createdStaffFeaturePermission) {
        await prisma.subscriptionFeaturePermission.deleteMany({
          where: {
            featureId: staffFeatureState.id,
            permissionId: staffCreatePermissionId,
          },
        });
      }
      await prisma.subscriptionFeature.update({
        where: { id: staffFeatureState.id },
        data: { isActive: staffFeatureState.isActive },
      });
    } else {
      const feature = await prisma.subscriptionFeature.findUnique({
        where: { key: "staff_management" },
        select: { id: true },
      });
      if (feature) {
        await prisma.subscriptionFeaturePermission.deleteMany({ where: { featureId: feature.id } });
        await prisma.subscriptionFeature.delete({ where: { id: feature.id } });
      }
    }
    await invalidatePermissionCaches();
  }
});
