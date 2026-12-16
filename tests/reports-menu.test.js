const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const jwt = require("jsonwebtoken");
const { PrismaClient } = require("@prisma/client");
const app = require("../dist/app").default;
const { seedReportsMenuAndPermissions } = require("../dist/modules/rbac/reports-menu.seed");
const { cacheInvalidate } = require("../dist/infrastructure/redis/cache");
const {
  escapeReportCsvValue,
  sanitizeReportSpreadsheetCell,
} = require("../dist/modules/reports/reports.export.service");
const { projectReportRow, sanitizeReportValue } = require("../dist/modules/reports/reports.columns");

const prisma = new PrismaClient();
let server;
let baseUrl;
let adminToken;
let vendorToken;
let adminUser;
let vendorUser;

async function request(path, token, options = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...(options.headers || {}),
    },
  });
  return { status: response.status, body: await response.json().catch(() => null) };
}

const getByOriginalLabel = (menus, label) =>
  menus.find((menu) => (menu.originalLabel ?? menu.label) === label);

test.before(async () => {
  // Ensure seed is in place
  await seedReportsMenuAndPermissions();

  adminUser = await prisma.user.findFirst({
    where: { roles: { some: { role: { name: "ADMIN" } } } },
    include: { roles: { include: { role: true } } },
  });

  vendorUser = await prisma.user.findFirst({
    where: { email: "glowstudio.demo@zippsalon.test" },
    include: { roles: { include: { role: true } } },
  });

  const jwtSecret = process.env.JWT_SECRET || "your-jwt-secret";
  adminToken = jwt.sign(
    { userId: adminUser.id, roles: adminUser.roles.map((r) => r.role.name) },
    jwtSecret
  );
  vendorToken = jwt.sign(
    { userId: vendorUser.id, roles: vendorUser.roles.map((r) => r.role.name) },
    jwtSecret
  );

  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  // Ensure permissions are restored in case of any test failure
  await seedReportsMenuAndPermissions();
  await new Promise((resolve) => server.close(resolve));
  await prisma.$disconnect();
});

test("GET /api/v1/rbac/menus - Admin receives report entries for every report", async () => {
  const { status, body } = await request("/api/v1/rbac/menus", adminToken);
  assert.equal(status, 200);
  assert.equal(body.success, true);
  assert.ok(Array.isArray(body.data));

  const reportsMenu = getByOriginalLabel(body.data, "Reports & Analytics");
  assert.ok(reportsMenu, "Reports & Analytics parent menu must be present for Admin");
  assert.equal(reportsMenu.path, "/reports-analytics");
  assert.equal(reportsMenu.order, 14);
  assert.equal(reportsMenu.icon, "BarChart3");

  assert.ok(reportsMenu.children.some((menu) => menu.path === "/reports/dashboard"));
  assert.ok(reportsMenu.children.some((menu) => menu.path === "/reports/inventory"));
  assert.ok(reportsMenu.children.some((menu) => menu.path === "/reports/subscriptions"));

});

test("GET /api/v1/rbac/menus - Vendor receives only entitled report entries", async () => {
  const { status, body } = await request("/api/v1/rbac/menus", vendorToken);
  assert.equal(status, 200);
  assert.equal(body.success, true);
  assert.ok(Array.isArray(body.data));

  const reportsMenu = getByOriginalLabel(body.data, "Reports & Analytics");
  assert.ok(reportsMenu, "Reports & Analytics parent menu must be present for Vendor");
  assert.equal(reportsMenu.path, "/reports-analytics");
  assert.ok(Array.isArray(reportsMenu.children));
  assert.ok(!reportsMenu.children.some((menu) => menu.path === "/reports/subscriptions"), "Subscriptions reports are admin-only");
  assert.ok(reportsMenu.children.every((menu) => menu.path.startsWith("/reports/")), "Report entries must use report routes");

});

test("RBAC menus localize parent and submenu labels by module without changing permissions", async () => {
  const [hindi, hinglish, myMenu, accessMatrix] = await Promise.all([
    request("/api/v1/rbac/menus", adminToken, { headers: { "Accept-Language": "hi" } }),
    request("/api/v1/rbac/menus", adminToken, { headers: { "Accept-Language": "hinglish" } }),
    request("/api/v1/access-control/my-menu", adminToken, { headers: { "Accept-Language": "hi" } }),
    request("/api/v1/rbac/me", adminToken, { headers: { "Accept-Language": "hi" } }),
  ]);
  assert.equal(hindi.status, 200);
  assert.equal(hinglish.status, 200);
  assert.equal(myMenu.status, 200);
  assert.equal(accessMatrix.status, 200);

  const hindiReports = getByOriginalLabel(hindi.body.data, "Reports & Analytics");
  const hindiInventory = hindi.body.data.find((menu) => menu.path === "/inventory");
  const hindiWhatsapp = hindi.body.data.find((menu) => menu.path === "/whatsapp");
  const hindiPayments = getByOriginalLabel(hindi.body.data, "Payment & Wallet");
  assert.equal(hindiReports.label, "रिपोर्ट और विश्लेषण");
  assert.equal(hindiReports.children.find((menu) => menu.path === "/reports/staff-performance").label, "कर्मचारी प्रदर्शन");
  assert.equal(hindiInventory.children.find((menu) => menu.path === "/inventory/categories").translationKey, "inventory.categories");
  assert.equal(hindiWhatsapp.children.find((menu) => menu.path === "/whatsapp/connections").label, "कनेक्शन");
  assert.equal(hindiPayments.label, "भुगतान और वॉलेट");
  assert.ok(hindiPayments.id);
  assert.ok(hindiPayments.menuPermissions.length > 0);

  const hinglishReports = getByOriginalLabel(hinglish.body.data, "Reports & Analytics");
  assert.equal(hinglishReports.label, "Reports aur Analytics");
  assert.equal(hinglishReports.children.find((menu) => menu.path === "/reports/inventory/low-stock").label, "Stock Kam Hai");
  assert.equal(myMenu.body.data.find((menu) => menu.path === "/inventory").label, "इन्वेंटरी");
  assert.equal(accessMatrix.body.data.menus.find((menu) => menu.path === "/inventory").label, "इन्वेंटरी");
});

test("Available reports omit modules disabled by the vendor subscription", async (t) => {
  const paymentReport = await request("/api/v1/reports/payments", vendorToken);
  if (paymentReport.status !== 403 || paymentReport.body?.code !== "MODULE_DISABLED") {
    return t.skip("The vendor subscription currently enables the payment module.");
  }

  const { status, body } = await request("/api/v1/reports/available", vendorToken);
  assert.equal(status, 200);
  assert.ok(!body.data.reports.some((report) => report.key === "payments"));
  const menu = await request("/api/v1/rbac/menus", vendorToken);
  const reportsMenu = menu.body.data.find((item) => item.path === "/reports-analytics");
  assert.ok(!reportsMenu?.children.some((item) => item.path === "/reports/payments"));
});

test("Inventory report menu and endpoint follow the vendor's effective inventory permission", async () => {
  const permission = await prisma.permission.findUnique({ where: { action: "inventory.view" } });
  assert.ok(permission);
  const existingOverride = await prisma.userPermission.findUnique({
    where: { userId_permissionId: { userId: vendorUser.id, permissionId: permission.id } },
  });
  try {
    await prisma.userPermission.upsert({
      where: { userId_permissionId: { userId: vendorUser.id, permissionId: permission.id } },
      create: { userId: vendorUser.id, permissionId: permission.id, isAllowed: false },
      update: { isAllowed: false },
    });
    await cacheInvalidate("menus:*");
    await cacheInvalidate("rbac:perms:*");

    const menu = await request("/api/v1/rbac/menus", vendorToken);
    const reportsMenu = menu.body.data.find((item) => item.path === "/reports-analytics");
    assert.ok(!reportsMenu?.children.some((item) => item.path === "/reports/inventory"));
    assert.equal((await request("/api/v1/reports/inventory", vendorToken)).status, 403);
  } finally {
    if (existingOverride) {
      await prisma.userPermission.update({
        where: { userId_permissionId: { userId: vendorUser.id, permissionId: permission.id } },
        data: { isAllowed: existingOverride.isAllowed },
      });
    } else {
      await prisma.userPermission.deleteMany({ where: { userId: vendorUser.id, permissionId: permission.id } });
    }
    await cacheInvalidate("menus:*");
    await cacheInvalidate("rbac:perms:*");
  }
});

test("Service reports apply category filters before pagination and return full status counts", async (t) => {
  const sample = await prisma.service.findFirst({
    where: { categoryId: { not: null } },
    select: { salonId: true, categoryId: true },
  });
  if (!sample) return t.skip("A categorized service is required for this report test.");

  const { status, body } = await request(
    `/api/v1/reports/services?salonId=${sample.salonId}&categoryId=${sample.categoryId}&limit=1`,
    adminToken,
  );
  assert.equal(status, 200);
  assert.ok(body.data.items.length <= 1);
  assert.ok(body.data.items.every((service) => !("categoryId" in service)));
  assert.ok(body.data.columns.some((column) => column.key === "categoryName"));
  assert.equal(
    body.data.summary.activeServices + body.data.summary.inactiveServices,
    body.data.pagination.totalRecords,
  );
  assert.ok(!JSON.stringify(body.data.items).includes(sample.categoryId));

  const exported = await fetch(`${baseUrl}/api/v1/reports/services/export?salonId=${sample.salonId}&categoryId=${sample.categoryId}&format=csv&limit=1`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const csv = await exported.text();
  assert.equal(exported.status, 200);
  assert.match(csv, /Service Name/);
  assert.doesNotMatch(csv, /categoryId|serviceId|salonId/);
  assert.ok(!csv.includes(sample.categoryId));
  assert.equal(csv.trimEnd().split("\r\n").length - 1, body.data.pagination.totalRecords);
});

test("Report projections expose business columns and remove internal identifiers", () => {
  const booking = projectReportRow("bookings", {
    id: "booking-db-id",
    salonId: "salon-db-id",
    bookingNumber: "BK-1002",
    customer: { id: "customer-db-id", firstName: "Ava", lastName: "Patel", phone: "+911234567890" },
    staff: { id: "staff-db-id", user: { firstName: "Mia", lastName: "Shah" } },
    status: "CONFIRMED",
  });
  assert.equal(booking.bookingReference, "BK-1002");
  assert.equal(booking.customerName, "Ava Patel");
  assert.equal(booking.staffName, "Mia Shah");
  assert.ok(!Object.keys(booking).some((key) => /(?:^id$|Id$|_id$)/.test(key)));
  assert.deepEqual(sanitizeReportValue({ id: "hidden", invoiceNumber: "INV-1001" }), { invoiceNumber: "INV-1001" });
});

test("Report sharing status and WhatsApp Web preparation are available without Meta configuration", async () => {
  const status = await request("/api/v1/reports/whatsapp/status", adminToken);
  assert.equal(status.status, 200);
  assert.equal(status.body.data.webSharingAvailable, true);
  assert.equal(typeof status.body.data.metaConfigured, "boolean");

  const sample = await prisma.service.findFirst({ select: { salonId: true } });
  if (!sample) return;
  const share = await request(`/api/v1/reports/services/whatsapp/share?salonId=${sample.salonId}&recipient=%2B919876543210`, adminToken);
  assert.equal(share.status, 200);
  assert.equal(share.body.data.attachmentRequired, true);
  assert.match(share.body.data.whatsappUrl, /^https:\/\/wa\.me\/919876543210\?/);
  assert.match(share.body.data.downloadPath, /reports%2Fservices|reports\/services/);
});

test("Available reports are discovered from salon data with export permissions", async () => {
  const { status, body } = await request("/api/v1/reports/available", adminToken);
  assert.equal(status, 200);
  const reports = body.data.reports;
  assert.ok(Array.isArray(reports));
  assert.ok(reports.some((report) => report.key === "attendance"));
  assert.ok(reports.some((report) => report.key === "inventory-consumption"));
  for (const report of reports) {
    assert.equal(report.available, true);
    assert.equal(report.dataAvailable, report.recordCount > 0);
    assert.equal(report.source, "existing_database");
    assert.deepEqual(report.exportFormats, ["csv", "xlsx", "pdf", "html"]);
  }
});

test("Report summary endpoints return aggregate results", async () => {
  const { status, body } = await request("/api/v1/reports/services/summary", adminToken);
  assert.equal(status, 200);
  assert.ok(body.data.summary);
  assert.equal(typeof body.data.summary.totalAvailableServices, "number");
});

test("GET /api/v1/rbac/menus scopes vendor finance pages to the authorized Vendor", async () => {
  const [admin, vendor] = await Promise.all([
    request("/api/v1/rbac/menus", adminToken),
    request("/api/v1/rbac/menus", vendorToken),
  ]);
  assert.equal(admin.status, 200);
  assert.equal(vendor.status, 200);

  const adminFinance = getByOriginalLabel(admin.body.data, "Payment & Wallet");
  assert.ok(adminFinance, "Admin should retain the administrative Payment & Wallet parent");
  const adminPaths = adminFinance.children.map((menu) => menu.path);
  assert.ok(!adminPaths.includes("/vendor/finance/wallet"));
  assert.ok(!adminPaths.includes("/vendor/finance/payout-account"));
  assert.ok(!adminPaths.includes("/vendor/payment-gateway"));
  assert.ok(adminPaths.includes("/payment-wallet/overview"));
  assert.ok(adminPaths.includes("/payment-gateway"));
  assert.ok(adminPaths.includes("/booking/commission/dashboard"));
  assert.ok(adminPaths.includes("/booking/commission/settlements"));

  const vendorFinance = getByOriginalLabel(vendor.body.data, "Payment & Wallet");
  assert.ok(vendorFinance, "The entitled Vendor should receive the Payment & Wallet parent");
  const vendorPaths = vendorFinance.children.map((menu) => menu.path);
  assert.ok(!vendorPaths.includes("/payment-wallet/overview"));
  assert.ok(!vendorPaths.includes("/payments"));
  assert.ok(!vendorPaths.includes("/payments/transactions"));
  assert.ok(!vendorPaths.includes("/payment-gateway"));
  assert.ok(!vendorPaths.includes("/refunds"));
  assert.ok(!vendorPaths.includes("/customer-wallet"));
  assert.ok(!vendorPaths.includes("/booking/commission/dashboard"));
  assert.ok(!vendorPaths.includes("/booking/commission/settlement-settings"));
  assert.ok(vendorPaths.includes("/vendor/finance/wallet"));
  assert.ok(vendorPaths.includes("/vendor/finance/payout-account"));
  assert.equal((await request("/api/v1/vendor/finance/wallet", vendorToken)).status, 200);
  assert.equal((await request("/api/v1/vendor/finance/payout-account", vendorToken)).status, 200);

  for (const path of ["/api/v1/vendor/finance/wallet", "/api/v1/vendor/finance/payout-account"]) {
    const denied = await request(path, adminToken);
    assert.equal(denied.status, 403, `Admin must not access Vendor endpoint ${path}`);
  }

  const payoutPermission = await prisma.permission.findUnique({
    where: { action: "booking-finance.payout-account.view" },
  });
  assert.ok(payoutPermission);
  const existingOverride = await prisma.userPermission.findUnique({
    where: { userId_permissionId: { userId: vendorUser.id, permissionId: payoutPermission.id } },
  });
  try {
    await prisma.userPermission.upsert({
      where: { userId_permissionId: { userId: vendorUser.id, permissionId: payoutPermission.id } },
      create: { userId: vendorUser.id, permissionId: payoutPermission.id, isAllowed: false },
      update: { isAllowed: false },
    });
    await cacheInvalidate("menus:*");
    await cacheInvalidate("rbac:perms:*");

    const restricted = await request("/api/v1/rbac/menus", vendorToken);
    const restrictedFinance = getByOriginalLabel(restricted.body.data, "Payment & Wallet");
    assert.ok(restrictedFinance);
    assert.ok(restrictedFinance.children.some((menu) => menu.path === "/vendor/finance/wallet"));
    assert.ok(!restrictedFinance.children.some((menu) => menu.path === "/vendor/finance/payout-account"));
    assert.equal((await request("/api/v1/vendor/finance/payout-account", vendorToken)).status, 403);
  } finally {
    if (existingOverride) {
      await prisma.userPermission.update({
        where: { userId_permissionId: { userId: vendorUser.id, permissionId: payoutPermission.id } },
        data: { isAllowed: existingOverride.isAllowed },
      });
    } else {
      await prisma.userPermission.deleteMany({
        where: { userId: vendorUser.id, permissionId: payoutPermission.id },
      });
    }
    await cacheInvalidate("menus:*");
    await cacheInvalidate("rbac:perms:*");
  }

  assert.equal((await request("/api/v1/admin/payment-gateway/razorpay", vendorToken)).status, 403);
  const ownConfiguration = await request("/api/v1/vendor/me/payment-gateway/razorpay", vendorToken);
  assert.equal(ownConfiguration.status, 200);
  assert.equal(ownConfiguration.body.data.keySecret, undefined);
  assert.equal(ownConfiguration.body.data.webhookSecret, undefined);
});

test("Vendor payment gateway access requires its explicit view permission", async () => {
  const gatewayPermission = await prisma.permission.findUnique({
    where: { action: "payment-gateway.view" },
  });
  assert.ok(gatewayPermission);
  const existingOverride = await prisma.userPermission.findUnique({
    where: { userId_permissionId: { userId: vendorUser.id, permissionId: gatewayPermission.id } },
  });
  try {
    await prisma.userPermission.upsert({
      where: { userId_permissionId: { userId: vendorUser.id, permissionId: gatewayPermission.id } },
      create: { userId: vendorUser.id, permissionId: gatewayPermission.id, isAllowed: false },
      update: { isAllowed: false },
    });
    await cacheInvalidate("rbac:perms:*");

    const denied = await request("/api/v1/vendor/me/payment-gateway/razorpay", vendorToken);
    assert.equal(denied.status, 403);
  } finally {
    if (existingOverride) {
      await prisma.userPermission.update({
        where: { userId_permissionId: { userId: vendorUser.id, permissionId: gatewayPermission.id } },
        data: { isAllowed: existingOverride.isAllowed },
      });
    } else {
      await prisma.userPermission.deleteMany({
        where: { userId: vendorUser.id, permissionId: gatewayPermission.id },
      });
    }
    await cacheInvalidate("rbac:perms:*");
  }
});

test("GET /api/v1/access-control/permission-tree - Displays reports module and child permissions", async () => {
  const { status, body } = await request("/api/v1/access-control/permission-tree", adminToken);
  assert.equal(status, 200);
  assert.equal(body.success, true);
  assert.ok(Array.isArray(body.data));

  const reportsNode = body.data.find((n) => n.key === "reports");
  assert.ok(reportsNode, "Permission tree must contain a reports node");
  const actions = reportsNode.permissions.map((p) => p.action);
  assert.ok(actions.includes("reports.view"), "Must contain reports.view");
  assert.ok(actions.includes("reports.revenue"), "Must contain reports.revenue");
  assert.ok(actions.includes("reports.customers"), "Must contain reports.customers");
  assert.ok(actions.includes("reports.services"), "Must contain reports.services");
  assert.ok(actions.includes("reports.staff"), "Must contain reports.staff");
  assert.ok(actions.includes("reports.bookings"), "Must contain reports.bookings");
  assert.ok(actions.includes("reports.reviews"), "Must contain reports.reviews");
  assert.ok(actions.includes("reports.export"), "Must contain reports.export");
});

test("Duplicate Protection - Repeated seed execution does not create duplicate menus", async () => {
  await seedReportsMenuAndPermissions();
  await seedReportsMenuAndPermissions();

  const parents = await prisma.menu.findMany({
    where: { label: "Reports & Analytics", parentId: null },
  });
  assert.equal(parents.length, 1, "There must only be 1 parent Reports & Analytics menu");

  const children = await prisma.menu.findMany({
    where: { parentId: parents[0].id },
  });
  assert.equal(children.length, 0, "There must be no submenus under Reports & Analytics");
});

test("Permission Revocation & Restoration - Vendor menu follows Access Control", async () => {
  const vendorRole = await prisma.role.findUnique({ where: { name: "VENDOR" } });
  assert.ok(vendorRole);

  const subscription = await prisma.subscription.findFirst({
    where: { vendorId: vendorUser.id, status: { in: ["ACTIVE", "TRIALING", "PAST_DUE"] } },
    orderBy: { createdAt: "desc" },
    select: { planId: true },
  });
  const reportsPerms = await prisma.permission.findMany({
    where: { action: { startsWith: "reports." } },
    select: { id: true },
  });
  const assignedRoles = await prisma.userRole.findMany({
    where: { userId: vendorUser.id },
    select: { roleId: true },
  });
  const roleIds = assignedRoles.map(({ roleId }) => roleId);
  const rolePermissions = await prisma.rolePermission.findMany({
    where: { roleId: { in: roleIds }, permissionId: { in: reportsPerms.map(({ id }) => id) } },
  });
  const userPermissions = await prisma.userPermission.findMany({
    where: { userId: vendorUser.id, permissionId: { in: reportsPerms.map(({ id }) => id) } },
  });
  const scopedPermissions = subscription
    ? await prisma.subscriptionPlanRolePermission.findMany({
      where: { planId: subscription.planId, roleId: { in: roleIds }, permissionId: { in: reportsPerms.map(({ id }) => id) } },
    })
    : [];

  try {
    await prisma.rolePermission.deleteMany({
      where: { roleId: { in: roleIds }, permissionId: { in: reportsPerms.map(({ id }) => id) } },
    });
    await prisma.userPermission.deleteMany({
      where: { userId: vendorUser.id, permissionId: { in: reportsPerms.map(({ id }) => id) } },
    });
    if (subscription) {
      await prisma.subscriptionPlanRolePermission.deleteMany({
        where: { planId: subscription.planId, roleId: { in: roleIds }, permissionId: { in: reportsPerms.map(({ id }) => id) } },
      });
    }
    await cacheInvalidate("menus:*");
    await cacheInvalidate("rbac:perms:*");

    // A Vendor's Access Control grants can override global role permissions.
    // Revoke each source to verify that the menu follows effective RBAC.
    const resRevoked = await request("/api/v1/rbac/menus", vendorToken);
    assert.equal(resRevoked.status, 200);
    const hiddenMenu = getByOriginalLabel(resRevoked.body.data, "Reports & Analytics");
    assert.equal(hiddenMenu, undefined, "Reports & Analytics must be hidden when all report grants are revoked");
  } finally {
    await seedReportsMenuAndPermissions();
    if (userPermissions.length) {
      await prisma.userPermission.createMany({
        data: userPermissions.map(({ userId, permissionId, isAllowed }) => ({ userId, permissionId, isAllowed })),
        skipDuplicates: true,
      });
    }
    if (scopedPermissions.length) {
      await prisma.subscriptionPlanRolePermission.createMany({
        data: scopedPermissions.map(({ planId, roleId, permissionId, enabled, accessKey }) => ({
          planId, roleId, permissionId, enabled, accessKey,
        })),
        skipDuplicates: true,
      });
    }
    await cacheInvalidate("menus:*");
    await cacheInvalidate("rbac:perms:*");
  }

  const resRestored = await request("/api/v1/rbac/menus", vendorToken);
  assert.equal(resRestored.status, 200);
  const restoredMenu = getByOriginalLabel(resRestored.body.data, "Reports & Analytics");
  assert.ok(restoredMenu, "Reports & Analytics must be visible again after restoring permissions");
  assert.ok(Array.isArray(restoredMenu.children));
});

test("Reports dashboard exports are downloadable in all supported formats", async () => {
  for (const [format, expectedType] of [
    ["csv", "text/csv"],
    ["xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
    ["pdf", "application/pdf"],
    ["html", "text/html"],
  ]) {
    const response = await fetch(`${baseUrl}/api/v1/reports/dashboard/export?format=${format}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });

    test("Spreadsheet exports neutralize formula-like text without coercing numbers", () => {
      assert.equal(escapeReportCsvValue("=1+1"), "\"'=1+1\"");
      assert.equal(escapeReportCsvValue("@SUM(A1:A2)"), "\"'@SUM(A1:A2)\"");
      assert.equal(escapeReportCsvValue(-12.5), "\"-12.5\"");
      assert.equal(sanitizeReportSpreadsheetCell("=HYPERLINK(\"https://example.invalid\")"), "'=HYPERLINK(\"https://example.invalid\")");
      assert.equal(sanitizeReportSpreadsheetCell(-12.5), -12.5);
    });
    assert.equal(response.status, 200, `${format} export should succeed`);
    assert.match(response.headers.get("content-type") ?? "", new RegExp(expectedType.replace(/[.+]/g, "\\$&")));
    assert.match(response.headers.get("content-disposition") ?? "", new RegExp(`dashboard.*\\.${format}`));
    const body = Buffer.from(await response.arrayBuffer());
    assert.ok(body.length > 0, `${format} export should contain a file`);
    if (format === "pdf") assert.equal(body.subarray(0, 4).toString(), "%PDF");
    if (format === "xlsx") assert.equal(body.subarray(0, 2).toString(), "PK");
    if (format === "html") assert.match(body.toString(), /<table>/);
  }
});
