const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const http = require("node:http");
const jwt = require("jsonwebtoken");
const { prisma } = require("../dist/infrastructure/database/prisma");
const app = require("../dist/app").default;
const { cacheInvalidate } = require("../dist/infrastructure/redis/cache");
const { getEffectivePermissions } = require("../dist/modules/rbac/rbac.service");
const { subscriptionMenuIds } = require("../dist/modules/subscription/subscription.service");
const { SUBSCRIPTION_FEATURE_DEFINITIONS } = require("../dist/modules/subscription/subscription-features");

const invalidatePermissionCaches = async () => {
  await Promise.all([
    cacheInvalidate("rbac:perms:*"),
    cacheInvalidate("menus:*"),
    cacheInvalidate("subscription:*"),
  ]);
};

async function enableFeature(planId, featureKey) {
  const definition = SUBSCRIPTION_FEATURE_DEFINITIONS.find(({ key }) => key === featureKey);
  assert.ok(definition, `Missing feature definition for ${featureKey}`);
  const feature = await prisma.subscriptionFeature.upsert({
    where: { key: featureKey },
    update: { isActive: true },
    create: { key: featureKey, displayName: featureKey, isActive: true },
  });
  await prisma.subscriptionPlanFeature.upsert({
    where: { planId_featureId: { planId, featureId: feature.id } },
    update: { enabled: true },
    create: { planId, featureId: feature.id, enabled: true },
  });
  for (const action of definition.permissions) {
    const permission = await prisma.permission.upsert({
      where: { action },
      update: {},
      create: { action, description: `Access ${action}` },
    });
    await prisma.subscriptionFeaturePermission.upsert({
      where: { featureId_permissionId: { featureId: feature.id, permissionId: permission.id } },
      update: {},
      create: { featureId: feature.id, permissionId: permission.id },
    });
    await prisma.subscriptionPlanPermission.upsert({
      where: { planId_permissionId_userType: { planId, permissionId: permission.id, userType: "VENDOR" } },
      update: {},
      create: { planId, permissionId: permission.id, userType: "VENDOR" },
    });
  }
}

test("staff API authorization inherits vendor entitlements, not sidebar menus", async (t) => {
  const [staffSystemRole, vendorSystemRole] = await Promise.all([
    prisma.role.findUnique({ where: { name: "STAFF" }, select: { id: true } }),
    prisma.role.findUnique({ where: { name: "VENDOR" }, select: { id: true } }),
  ]);
  if (!staffSystemRole || !vendorSystemRole) return t.skip("STAFF and VENDOR roles are required");

  const suffix = `${Date.now()}-${Math.floor(Math.random() * 100000)}`;
  const phone = (digit) => `${digit}${String(Date.now()).slice(-9)}`;
  const created = { users: [], salons: [], staff: [], posts: [], media: [], rolePermissions: [], plans: [], subscriptions: [] };
  let server;
  try {
    const createUser = async (name, email, roleId) => {
      const user = await prisma.user.create({
        data: {
          firstName: name,
          email: `${email}-${suffix}@example.test`,
          phone: phone(email[0]),
          countryCode: "+91",
          password: "unused-test-password",
          roles: { create: { roleId } },
        },
        select: { id: true },
      });
      created.users.push(user.id);
      return user;
    };
    const vendor = await createUser("Entitlement Vendor", "entitlement-vendor", vendorSystemRole.id);
    const staffUser = await createUser("Entitlement Staff", "entitlement-staff", staffSystemRole.id);
    const otherVendor = await createUser("Other Vendor", "other-vendor", vendorSystemRole.id);
    const salon = await prisma.salon.create({
      data: { name: `Entitlement Salon ${suffix}`, ownerId: vendor.id, timings: {} },
      select: { id: true },
    });
    const otherSalon = await prisma.salon.create({
      data: { name: `Other Salon ${suffix}`, ownerId: otherVendor.id, timings: {} },
      select: { id: true },
    });
    created.salons.push(salon.id, otherSalon.id);

    const plan = await prisma.subscriptionPlan.create({
      data: { name: `Staff Menu Test ${suffix}`, slug: `STAFF_MENU_TEST_${suffix}`, monthlyPrice: 0, annualPrice: 0, currency: "INR" },
      select: { id: true },
    });
    created.plans.push(plan.id);
    await prisma.subscription.create({
      data: { vendorId: vendor.id, salonId: salon.id, planId: plan.id, billingCycle: "MONTHLY", status: "ACTIVE" },
      select: { id: true },
    }).then(({ id }) => created.subscriptions.push(id));

    const staffRole = await prisma.staffRole.create({
      data: { salonId: salon.id, name: `Operations ${suffix}` },
      select: { id: true },
    });
    const membership = await prisma.salonStaff.create({
      data: { userId: staffUser.id, salonId: salon.id, staffRoleId: staffRole.id, isActive: true },
      select: { id: true },
    });
    created.staff.push(membership.id);

    await enableFeature(plan.id, "booking_management");
    await enableFeature(plan.id, "posts");
    await enableFeature(plan.id, "billing");
    const actions = [
      "bookings.edit",
      "feed.posts.view",
      "feed.posts.create",
      "feed.posts.update_own",
      "feed.posts.delete_own",
      "billing.view",
    ];
    for (const action of actions) {
      const permission = await prisma.permission.upsert({
        where: { action },
        update: {},
        create: { action, description: `Access ${action}` },
      });
      const rolePermission = await prisma.staffRolePermission.create({
        data: { staffRoleId: staffRole.id, permissionId: permission.id },
        select: { id: true },
      });
      created.rolePermissions.push(rolePermission.id);
    }

    const menuForPath = async (path) => {
      const menu = await prisma.menu.findFirst({ where: { path, parentId: null }, select: { id: true } });
      assert.ok(menu, `Menu ${path} must exist`);
      return menu.id;
    };
    const bookingMenuId = await menuForPath("/bookings");
    const postsMenuId = await menuForPath("/feed");
    const billingMenuId = await menuForPath("/billing");
    for (const menuId of [bookingMenuId, postsMenuId, billingMenuId]) {
      await prisma.subscriptionPlanMenu.create({ data: { planId: plan.id, menuId, userType: "VENDOR", enabled: true } });
    }
    await prisma.subscriptionPlanMenu.create({ data: { planId: plan.id, menuId: billingMenuId, userType: "STAFF", enabled: true } });

    const ownPost = await prisma.feedPost.create({
      data: { vendorId: vendor.id, staffId: membership.id, salonId: salon.id, createdBy: staffUser.id, caption: "Original", status: "PUBLISHED" },
      select: { id: true },
    });
    const otherPost = await prisma.feedPost.create({
      data: { vendorId: otherVendor.id, salonId: otherSalon.id, createdBy: otherVendor.id, caption: "Other vendor", status: "PUBLISHED" },
      select: { id: true },
    });
    created.posts.push(ownPost.id, otherPost.id);
    await invalidatePermissionCaches();

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    const token = jwt.sign({ userId: staffUser.id }, process.env.JWT_SECRET || "your-jwt-secret");
    const request = async (path, method = "GET", body) => {
      const response = await fetch(`${baseUrl}${path}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      return { status: response.status, body: await response.json() };
    };

    assert.deepEqual(await subscriptionMenuIds(vendor.id, "STAFF"), [billingMenuId]);
    const effectivePermissions = await getEffectivePermissions(staffUser.id, salon.id, "STAFF");
    assert.ok(effectivePermissions.includes("bookings.edit"));
    assert.ok(effectivePermissions.includes("feed.posts.view"));
    assert.ok(effectivePermissions.includes("feed.posts.create"));
    assert.ok(effectivePermissions.includes("feed.posts.update_own"));
    assert.ok(effectivePermissions.includes("feed.posts.delete_own"));
    assert.ok(effectivePermissions.includes("billing.view"));

    const invalidAppointmentDate = await request("/api/v1/staff/me/appointments?date=not-a-date");
    assert.equal(invalidAppointmentDate.status, 400);
    assert.equal(invalidAppointmentDate.body.code, "INVALID_DATE");
    const invalidAppointmentStatus = await request("/api/v1/staff/me/appointments?status=INVALID");
    assert.equal(invalidAppointmentStatus.status, 400);
    assert.equal(invalidAppointmentStatus.body.code, "INVALID_BOOKING_STATUS");

    const started = await request(`/api/v1/staff/bookings/${crypto.randomUUID()}/start-service`, "POST", {});
    assert.equal(started.status, 404, JSON.stringify(started.body));
    assert.equal(started.body.code, "BOOKING_NOT_FOUND");

    const bookingEditPermission = await prisma.permission.findUnique({ where: { action: "bookings.edit" }, select: { id: true } });
    await prisma.userPermission.upsert({
      where: { userId_permissionId: { userId: staffUser.id, permissionId: bookingEditPermission.id } },
      update: { isAllowed: false },
      create: { userId: staffUser.id, permissionId: bookingEditPermission.id, isAllowed: false },
    });
    await invalidatePermissionCaches();
    const missingBookingPermission = await request(`/api/v1/staff/bookings/${crypto.randomUUID()}/start-service`, "POST", {});
    assert.equal(missingBookingPermission.status, 403);
    assert.equal(missingBookingPermission.body.code, "PERMISSION_DENIED");
    await prisma.userPermission.deleteMany({ where: { userId: staffUser.id, permissionId: bookingEditPermission.id } });
    await invalidatePermissionCaches();

    const updated = await request(`/api/v1/staff/me/posts/${ownPost.id}`, "PUT", { caption: "Updated by staff" });
    assert.equal(updated.status, 200, JSON.stringify(updated.body));
    assert.equal(updated.body.data.caption, "Updated by staff");

    const postsViewPermission = await prisma.permission.findUnique({ where: { action: "feed.posts.view" }, select: { id: true } });
    const storiesViewPermission = await prisma.permission.findUnique({ where: { action: "feed.stories.view" }, select: { id: true } });
    for (const permission of [postsViewPermission, storiesViewPermission]) {
      await prisma.userPermission.upsert({
        where: { userId_permissionId: { userId: staffUser.id, permissionId: permission.id } },
        update: { isAllowed: false },
        create: { userId: staffUser.id, permissionId: permission.id, isAllowed: false },
      });
    }
    await invalidatePermissionCaches();
    const listed = await request("/api/v1/staff/me/posts?page=1&limit=5");
    assert.equal(listed.status, 200, JSON.stringify(listed.body));
    const stories = await request("/api/v1/staff/me/stories?page=1&limit=5");
    assert.equal(stories.status, 200, JSON.stringify(stories.body));
    await prisma.userPermission.deleteMany({
      where: { userId: staffUser.id, permissionId: { in: [postsViewPermission.id, storiesViewPermission.id] } },
    });
    await invalidatePermissionCaches();

    const media = await prisma.feedMedia.create({
      data: { type: "IMAGE", url: `/test/${suffix}.jpg`, fileName: `${suffix}.jpg`, mimeType: "image/jpeg", fileSize: 1 },
      select: { id: true },
    });
    created.media.push(media.id);
    const createdPost = await request("/api/v1/staff/me/posts", "POST", { caption: "Created by staff", mediaIds: [media.id] });
    assert.equal(createdPost.status, 201, JSON.stringify(createdPost.body));
    created.posts.push(createdPost.body.data.id);
    const archivedPost = await request(`/api/v1/staff/me/posts/${createdPost.body.data.id}/archive`, "PATCH", {});
    assert.equal(archivedPost.status, 200, JSON.stringify(archivedPost.body));
    const deletedPost = await request(`/api/v1/staff/me/posts/${createdPost.body.data.id}`, "DELETE");
    assert.equal(deletedPost.status, 200, JSON.stringify(deletedPost.body));

    const crossVendorUpdate = await request(`/api/v1/staff/me/posts/${otherPost.id}`, "PUT", { caption: "Unauthorized" });
    assert.equal(crossVendorUpdate.status, 403);

    const bookingFeature = await prisma.subscriptionFeature.findUnique({ where: { key: "booking_management" }, select: { id: true } });
    const postsFeature = await prisma.subscriptionFeature.findUnique({ where: { key: "posts" }, select: { id: true } });
    await prisma.subscriptionPlanFeature.update({ where: { planId_featureId: { planId: plan.id, featureId: bookingFeature.id } }, data: { enabled: false } });
    await invalidatePermissionCaches();
    const disabledBooking = await request(`/api/v1/staff/bookings/${crypto.randomUUID()}/start-service`, "POST", {});
    assert.equal(disabledBooking.status, 403);
    assert.equal(disabledBooking.body.code, "MODULE_DISABLED");
    await prisma.subscriptionPlanFeature.update({ where: { planId_featureId: { planId: plan.id, featureId: bookingFeature.id } }, data: { enabled: true } });

    await prisma.subscriptionPlanMenu.update({
      where: { planId_menuId_userType: { planId: plan.id, menuId: postsMenuId, userType: "VENDOR" } },
      data: { enabled: false },
    });
    await invalidatePermissionCaches();
    const disabledPostsMenu = await request(`/api/v1/staff/me/posts/${ownPost.id}`, "PUT", { caption: "Menu disabled" });
    assert.equal(disabledPostsMenu.status, 403);
    assert.equal(disabledPostsMenu.body.code, "MODULE_DISABLED");
    await prisma.subscriptionPlanMenu.update({
      where: { planId_menuId_userType: { planId: plan.id, menuId: postsMenuId, userType: "VENDOR" } },
      data: { enabled: true },
    });

    await prisma.subscriptionPlanFeature.update({ where: { planId_featureId: { planId: plan.id, featureId: postsFeature.id } }, data: { enabled: false } });
    await invalidatePermissionCaches();
    const disabledPostsFeature = await request(`/api/v1/staff/me/posts/${ownPost.id}`, "PUT", { caption: "Feature disabled" });
    assert.equal(disabledPostsFeature.status, 403);
    assert.equal(disabledPostsFeature.body.code, "MODULE_DISABLED");
    await prisma.subscriptionPlanFeature.update({ where: { planId_featureId: { planId: plan.id, featureId: postsFeature.id } }, data: { enabled: true } });

    const postsUpdatePermission = await prisma.permission.findUnique({ where: { action: "feed.posts.update_own" }, select: { id: true } });
    await prisma.userPermission.upsert({
      where: { userId_permissionId: { userId: staffUser.id, permissionId: postsUpdatePermission.id } },
      update: { isAllowed: false },
      create: { userId: staffUser.id, permissionId: postsUpdatePermission.id, isAllowed: false },
    });
    await invalidatePermissionCaches();
    const missingStaffPermission = await request(`/api/v1/staff/me/posts/${ownPost.id}`, "PUT", { caption: "No role permission" });
    assert.equal(missingStaffPermission.status, 403);
    assert.equal(missingStaffPermission.body.code, "PERMISSION_DENIED");
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    await prisma.feedPost.deleteMany({ where: { id: { in: created.posts } } });
    await prisma.feedMedia.deleteMany({ where: { id: { in: created.media } } });
    await prisma.staffRolePermission.deleteMany({ where: { id: { in: created.rolePermissions } } });
    await prisma.salonStaff.deleteMany({ where: { id: { in: created.staff } } });
    await prisma.subscription.deleteMany({ where: { id: { in: created.subscriptions } } });
    await prisma.salon.deleteMany({ where: { id: { in: created.salons } } });
    await prisma.staffRole.deleteMany({ where: { salonId: { in: created.salons } } });
    await prisma.user.deleteMany({ where: { id: { in: created.users } } });
    await prisma.subscriptionPlan.deleteMany({ where: { id: { in: created.plans } } });
    await invalidatePermissionCaches();
  }
});
