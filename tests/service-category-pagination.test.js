const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const http = require("node:http");
const jwt = require("jsonwebtoken");
const { prisma } = require("../dist/infrastructure/database/prisma");
const app = require("../dist/app").default;
const { cacheInvalidate } = require("../dist/infrastructure/redis/cache");

test("service categories are paginated, searchable, and isolated by owner permissions", async (t) => {
  const suffix = `${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
  const [adminRole, vendorRole, staffRole, customerRole] = await Promise.all(
    ["ADMIN", "VENDOR", "STAFF", "CUSTOMER"].map((name) =>
      prisma.role.upsert({ where: { name }, update: {}, create: { name }, select: { id: true } }),
    ),
  );
  const plan = await prisma.subscriptionPlan.findUnique({ where: { slug: "BASIC" }, select: { id: true } });
  assert.ok(plan, "Basic subscription plan must be seeded");
  const created = { users: [], salons: [], categories: [], subscriptions: [], memberships: [], userPermissions: [], subscriptionPermissions: [] };
  let server;

  try {
    const createUser = async (label, roleId) => {
      const user = await prisma.user.create({
        data: {
          firstName: label,
          email: `${label.toLowerCase().replace(/\s/g, "-")}-${suffix}@example.test`,
          phone: `8${String(Date.now() + Math.floor(Math.random() * 100000)).slice(-9)}`,
          countryCode: "+91",
          password: "unused-test-password",
          roles: { create: { roleId } },
        },
        select: { id: true },
      });
      created.users.push(user.id);
      return user;
    };
    const admin = await createUser("Category Admin", adminRole.id);
    const vendorA = await createUser("Category Vendor A", vendorRole.id);
    const vendorB = await createUser("Category Vendor B", vendorRole.id);
    const staff = await createUser("Category Staff", staffRole.id);
    const customer = await createUser("Category Customer", customerRole.id);
    const createSalon = async (ownerId, name) => {
      const salon = await prisma.salon.create({
        data: { name: `${name} ${suffix}`, ownerId, timings: {} },
        select: { id: true },
      });
      created.salons.push(salon.id);
      return salon;
    };
    const salonA = await createSalon(vendorA.id, "Category Salon A");
    const salonB = await createSalon(vendorB.id, "Category Salon B");
    for (const [vendor, salon] of [[vendorA, salonA], [vendorB, salonB]]) {
      const subscription = await prisma.subscription.create({
        data: { vendorId: vendor.id, salonId: salon.id, planId: plan.id, billingCycle: "MONTHLY", status: "ACTIVE" },
        select: { id: true },
      });
      created.subscriptions.push(subscription.id);
    }
    const staffMembership = await prisma.salonStaff.create({
      data: { userId: staff.id, salonId: salonA.id },
      select: { id: true },
    });
    created.memberships.push(staffMembership.id);

    const actions = ["categories.view", "categories.create", "categories.edit", "categories.delete"];
    const permissions = await Promise.all(actions.map((action) =>
      prisma.permission.upsert({
        where: { action },
        update: {},
        create: { action, description: `Access ${action}` },
        select: { id: true, action: true },
      }),
    ));
    for (const permission of permissions) {
      const previous = await prisma.subscriptionPlanPermission.findUnique({
        where: { planId_permissionId_userType: { planId: plan.id, permissionId: permission.id, userType: "STAFF" } },
        select: { id: true },
      });
      created.subscriptionPermissions.push({ permissionId: permission.id, existed: Boolean(previous) });
      await prisma.subscriptionPlanPermission.upsert({
        where: { planId_permissionId_userType: { planId: plan.id, permissionId: permission.id, userType: "STAFF" } },
        update: {},
        create: { planId: plan.id, permissionId: permission.id, userType: "STAFF" },
      });
    }
    const setPermission = async (userId, action, isAllowed) => {
      const permission = permissions.find((item) => item.action === action);
      const previous = await prisma.userPermission.findUnique({
        where: { userId_permissionId: { userId, permissionId: permission.id } },
        select: { isAllowed: true },
      });
      if (previous) created.userPermissions.push({ userId, permissionId: permission.id, previous: previous.isAllowed });
      await prisma.userPermission.upsert({
        where: { userId_permissionId: { userId, permissionId: permission.id } },
        update: { isAllowed },
        create: { userId, permissionId: permission.id, isAllowed },
      });
    };
    for (const action of actions) await setPermission(vendorA.id, action, true);
    for (const action of actions) await setPermission(vendorB.id, action, true);
    await setPermission(staff.id, "categories.view", true);
    await setPermission(staff.id, "categories.create", true);
    await setPermission(staff.id, "categories.edit", false);
    await setPermission(staff.id, "categories.delete", false);
    await cacheInvalidate("rbac:perms:*");

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    const tokens = new Map([
      [admin.id, jwt.sign({ userId: admin.id }, process.env.JWT_SECRET || "your-jwt-secret")],
      [vendorA.id, jwt.sign({ userId: vendorA.id }, process.env.JWT_SECRET || "your-jwt-secret")],
      [vendorB.id, jwt.sign({ userId: vendorB.id }, process.env.JWT_SECRET || "your-jwt-secret")],
      [staff.id, jwt.sign({ userId: staff.id }, process.env.JWT_SECRET || "your-jwt-secret")],
      [customer.id, jwt.sign({ userId: customer.id }, process.env.JWT_SECRET || "your-jwt-secret")],
    ]);
    const request = async (path, method, body, userId) => {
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
    const createCategory = async (name, userId, data = {}) => {
      const result = await request("/api/v1/services/categories", "POST", { name, ...data }, userId);
      assert.equal(result.status, 201, JSON.stringify(result.body));
      created.categories.push(result.body.data.id);
      return result.body.data;
    };

    const global = await createCategory(`Global ${suffix}`, admin.id, {
      description: "Global category description",
      imageUrl: "https://example.test/category.png",
      displayOrder: 20,
    });
    assert.equal(global.description, "Global category description");
    assert.equal(global.imageUrl, "https://example.test/category.png");
    assert.equal(global.image, "https://example.test/category.png");
    assert.equal(global.status, "ACTIVE");
    assert.equal(global.displayOrder, 20);
    const vendorCategory = await createCategory(`Vendor A ${suffix}`, vendorA.id, { vendorId: vendorB.id, displayOrder: 1 });
    assert.equal(vendorCategory.vendorId, vendorA.id, "vendor ownership must come from authentication context");
    assert.equal(vendorCategory.imageUrl, null);
    assert.equal(vendorCategory.image, null);
    const legacyImageCategory = await prisma.serviceCategory.create({
      data: {
        name: `Legacy Image ${suffix}`,
        imageUrl: "/public/uploads/categories/hair.jpg",
        displayOrder: 4,
      },
      select: { id: true },
    });
    created.categories.push(legacyImageCategory.id);
    const otherVendorCategory = await prisma.serviceCategory.create({
      data: { name: `Vendor B ${suffix}`, vendorId: vendorB.id, createdById: vendorB.id },
    });
    created.categories.push(otherVendorCategory.id);
    const staffCategory = await createCategory(`Staff Custom ${suffix}`, staff.id, { salonId: salonA.id });
    assert.equal(staffCategory.vendorId, vendorA.id);
    const inactiveCategory = await createCategory(`Inactive ${suffix}`, vendorA.id, { isActive: false });

    for (let index = 0; index < 12; index += 1) {
      const category = await prisma.serviceCategory.create({
        data: { name: `Page ${String(index).padStart(2, "0")} ${suffix}`, vendorId: vendorA.id, createdById: vendorA.id },
        select: { id: true },
      });
      created.categories.push(category.id);
    }

    const pageOne = await request("/api/v1/services/categories?page=1&limit=5&sortBy=name&sortOrder=asc", "GET", undefined, vendorA.id);
    assert.equal(pageOne.status, 200, JSON.stringify(pageOne.body));
    assert.equal(pageOne.body.data.categories.length, 5);
    assert.equal(pageOne.body.data.pagination.currentPage, 1);
    assert.equal(pageOne.body.data.pagination.limit, 5);
    assert.equal(pageOne.body.data.pagination.hasPreviousPage, false);
    assert.equal(pageOne.body.data.pagination.hasNextPage, true);
    const globalSearch = await request(
      `/api/v1/services/categories?search=${encodeURIComponent(`Global ${suffix}`)}`,
      "GET",
      undefined,
      vendorA.id,
    );
    assert.deepEqual(globalSearch.body.data.categories.map(({ id }) => id), [global.id]);
    assert.equal(globalSearch.body.data.categories[0].imageUrl, "https://example.test/category.png");
    assert.equal(globalSearch.body.data.categories[0].image, "https://example.test/category.png");
    const legacyImageSearch = await request(
      `/api/v1/services/categories?search=${encodeURIComponent(`Legacy Image ${suffix}`)}`,
      "GET",
      undefined,
      vendorA.id,
    );
    assert.equal(legacyImageSearch.body.data.categories[0].imageUrl, new URL(
      "/public/uploads/categories/hair.jpg",
      process.env.APP_BASE_URL || process.env.APP_PUBLIC_URL || "http://localhost:4000",
    ).toString());
    const displayOrder = await request(
      "/api/v1/services/categories?sortBy=displayOrder&sortOrder=asc&limit=100",
      "GET",
      undefined,
      vendorA.id,
    );
    assert.equal(displayOrder.status, 200, JSON.stringify(displayOrder.body));
    const displayOrders = displayOrder.body.data.categories.map(({ displayOrder: order }) => order);
    assert.deepEqual(displayOrders, [...displayOrders].sort((a, b) => a - b));
    const globalType = await request(
      `/api/v1/services/categories?type=global&search=${encodeURIComponent(`Global ${suffix}`)}`,
      "GET",
      undefined,
      vendorA.id,
    );
    assert.deepEqual(globalType.body.data.categories.map(({ id }) => id), [global.id]);
    const vendorType = await request(
      `/api/v1/services/categories?type=vendor&search=${encodeURIComponent(`Vendor A ${suffix}`)}`,
      "GET",
      undefined,
      vendorA.id,
    );
    assert.deepEqual(vendorType.body.data.categories.map(({ id }) => id), [vendorCategory.id]);
    const privateCategorySearch = await request(
      `/api/v1/services/categories?search=${encodeURIComponent(`Vendor B ${suffix}`)}`,
      "GET",
      undefined,
      vendorA.id,
    );
    assert.deepEqual(privateCategorySearch.body.data.categories, []);

    const pageTwo = await request("/api/v1/services/categories?page=2&limit=5&sortBy=name&sortOrder=asc", "GET", undefined, vendorA.id);
    assert.equal(pageTwo.status, 200, JSON.stringify(pageTwo.body));
    assert.equal(pageTwo.body.data.pagination.currentPage, 2);
    assert.notDeepEqual(
      pageOne.body.data.categories.map(({ id }) => id),
      pageTwo.body.data.categories.map(({ id }) => id),
    );
    const emptyPage = await request("/api/v1/services/categories?page=99&limit=10", "GET", undefined, vendorA.id);
    assert.equal(emptyPage.status, 200, JSON.stringify(emptyPage.body));
    assert.deepEqual(emptyPage.body.data.categories, []);
    assert.equal(emptyPage.body.data.pagination.hasNextPage, false);

    const search = await request(`/api/v1/services/categories?search=${encodeURIComponent(`Vendor A ${suffix}`)}&page=1&limit=10`, "GET", undefined, vendorA.id);
    assert.equal(search.status, 200, JSON.stringify(search.body));
    assert.deepEqual(search.body.data.categories.map(({ id }) => id), [vendorCategory.id]);

    const inactive = await request("/api/v1/services/categories?status=inactive", "GET", undefined, vendorA.id);
    assert.equal(inactive.status, 200, JSON.stringify(inactive.body));
    assert.ok(inactive.body.data.categories.some(({ id }) => id === inactiveCategory.id));
    const defaultActive = await request("/api/v1/services/categories", "GET", undefined, vendorA.id);
    assert.equal(defaultActive.status, 200, JSON.stringify(defaultActive.body));
    assert.ok(!defaultActive.body.data.categories.some(({ id }) => id === inactiveCategory.id));

    const vendorBList = await request(
      `/api/v1/services/categories?search=${encodeURIComponent(`Vendor B ${suffix}`)}`,
      "GET",
      undefined,
      vendorB.id,
    );
    assert.equal(vendorBList.status, 200, JSON.stringify(vendorBList.body));
    assert.deepEqual(vendorBList.body.data.categories.map(({ id }) => id), [otherVendorCategory.id]);
    const vendorAFromVendorB = await request(
      `/api/v1/services/categories?search=${encodeURIComponent(`Vendor A ${suffix}`)}`,
      "GET",
      undefined,
      vendorB.id,
    );
    assert.deepEqual(vendorAFromVendorB.body.data.categories, []);

    const adminList = await request(
      `/api/v1/services/categories?status=inactive&search=${encodeURIComponent(`Inactive ${suffix}`)}`,
      "GET",
      undefined,
      admin.id,
    );
    assert.equal(adminList.status, 200, JSON.stringify(adminList.body));
    assert.ok(adminList.body.data.categories.some(({ id }) => id === inactiveCategory.id));

    const staffList = await request(
      `/api/v1/services/categories?salonId=${salonA.id}&search=${encodeURIComponent(`Vendor A ${suffix}`)}`,
      "GET",
      undefined,
      staff.id,
    );
    assert.equal(staffList.status, 200, JSON.stringify(staffList.body));
    assert.ok(staffList.body.data.categories.some(({ id }) => id === vendorCategory.id));
    const deniedStaffUpdate = await request(
      `/api/v1/services/categories/${staffCategory.id}`,
      "PATCH",
      { name: `Unauthorized ${suffix}` },
      staff.id,
    );
    assert.equal(deniedStaffUpdate.status, 403);

    const updated = await request(
      `/api/v1/services/categories/${vendorCategory.id}`,
      "PATCH",
      {
        name: `Updated Category ${suffix}`,
        description: "Updated category details",
        imageUrl: "https://example.test/updated-category.png",
        displayOrder: 3,
      },
      vendorA.id,
    );
    assert.equal(updated.status, 200, JSON.stringify(updated.body));
    assert.equal(updated.body.data.description, "Updated category details");
    assert.equal(updated.body.data.imageUrl, "https://example.test/updated-category.png");
    assert.equal(updated.body.data.displayOrder, 3);
    const forbiddenUpdate = await request(
      `/api/v1/services/categories/${vendorCategory.id}`,
      "PATCH",
      { name: `Cross Vendor ${suffix}` },
      vendorB.id,
    );
    assert.equal(forbiddenUpdate.status, 404);
    const forbiddenGlobalUpdate = await request(
      `/api/v1/services/categories/${global.id}`,
      "PATCH",
      { name: `Global Changed ${suffix}` },
      vendorA.id,
    );
    assert.equal(forbiddenGlobalUpdate.status, 404);
    const deactivated = await request(`/api/v1/services/categories/${vendorCategory.id}`, "DELETE", undefined, vendorA.id);
    assert.equal(deactivated.status, 200, JSON.stringify(deactivated.body));
    assert.equal(deactivated.body.data.isActive, false);

    assert.equal((await request("/api/v1/services/categories?page=0", "GET", undefined, vendorA.id)).status, 400);
    assert.equal((await request("/api/v1/services/categories?limit=101", "GET", undefined, vendorA.id)).status, 400);
    assert.equal((await request("/api/v1/services/categories?sortBy=vendorId", "GET", undefined, vendorA.id)).status, 400);
    assert.equal((await request("/api/v1/services/categories?type=unknown", "GET", undefined, vendorA.id)).status, 400);
    assert.equal((await request("/api/v1/services/categories", "GET", undefined, customer.id)).status, 403);
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    await prisma.serviceCategory.deleteMany({ where: { id: { in: created.categories } } });
    await prisma.salonStaff.deleteMany({ where: { id: { in: created.memberships } } });
    await prisma.subscription.deleteMany({ where: { id: { in: created.subscriptions } } });
    await prisma.salon.deleteMany({ where: { id: { in: created.salons } } });
    for (const permission of created.userPermissions) {
      await prisma.userPermission.upsert({
        where: { userId_permissionId: { userId: permission.userId, permissionId: permission.permissionId } },
        update: { isAllowed: permission.previous },
        create: { userId: permission.userId, permissionId: permission.permissionId, isAllowed: permission.previous },
      });
    }
    for (const permission of created.subscriptionPermissions) {
      if (!permission.existed) {
        await prisma.subscriptionPlanPermission.deleteMany({
          where: { planId: plan.id, permissionId: permission.permissionId, userType: "STAFF" },
        });
      }
    }
    await prisma.user.deleteMany({ where: { id: { in: created.users } } });
    await cacheInvalidate("rbac:perms:*");
  }
});
