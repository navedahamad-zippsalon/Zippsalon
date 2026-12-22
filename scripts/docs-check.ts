import { swaggerSpec } from '../src/config/swagger';
import authRoutes from '../src/modules/auth/auth.routes';
import userRoutes from '../src/modules/user/user.routes';
import leadRoutes from '../src/modules/lead/lead.routes';
import masterRoutes from '../src/modules/master/master.routes';
import salonRoutes from '../src/modules/salon/salon.routes';
import adminRoutes from '../src/modules/admin/admin.routes';
import staffRoutes from '../src/modules/staff/staff.routes';
import uploadRoutes from '../src/modules/upload/upload.routes';
import serviceRoutes from '../src/modules/service/service.routes';
import customerRoutes from '../src/modules/customer/customer.routes';
import bookingRoutes from '../src/modules/booking/booking.routes';
import gstRoutes from '../src/modules/gst/gst.routes';
import inventoryRoutes from '../src/modules/inventory/inventory.routes';
import feedRoutes, { feedAdminRouter } from '../src/modules/feed/feed.routes';
import vendorRoutes from '../src/modules/vendor/vendor.routes';
import paymentGatewayRoutes, { vendorRazorpayRouter } from '../src/modules/payment-gateway/razorpay.routes';
import generativeRoutes from '../src/modules/generative/generative.routes';
import rbacRoutes from '../src/modules/rbac/rbac.routes';
import dashboardRoutes from '../src/modules/dashboard/dashboard.routes';
import whatsappRoutes, { whatsappAdminRoutes } from '../src/modules/whatsapp/whatsapp.routes';
import customerAuthRoutes from '../src/modules/customer-auth/customer-auth.routes';
import customerApiRoutes from '../src/modules/customer/customer-api.routes';
import { subscriptionRoutes, subscriptionAdminRoutes } from '../src/modules/subscription/subscription.routes';
import deliveryConfigRoutes from '../src/modules/delivery/delivery-config.routes';
import communicationConfigRoutes from '../src/modules/config/communication-config.routes';
import { bookingCommissionAdminRouter, bookingFinanceAdminRouter, bookingFinanceVendorRouter, bookingVendorWalletRouter } from '../src/modules/booking/booking-finance.routes';
import trackingRoutes from '../src/modules/tracking/tracking.routes';
import { adminReviewRouter, customerReviewRouter, vendorReviewRouter } from '../src/modules/reviews/review-management.routes';
import { mainCategoriesAdminRouter, mainCategoriesCustomerRouter } from '../src/modules/main-categories/main-categories.routes';

interface Endpoint {
  method: string;
  path: string;
  originalPath: string;
}

function normalizePath(routePath: string): string {
  return routePath.replace(/:([a-zA-Z0-9_]+)/g, '{$1}');
}

function inspectRouter(router: any, basePrefix: string): Endpoint[] {
  const list: Endpoint[] = [];
  if (!router || !router.stack) return list;

  for (const layer of router.stack) {
    if (layer.route && layer.route.path) {
      const methods = Object.keys(layer.route.methods)
        .filter((m) => layer.route.methods[m])
        .map((m) => m.toUpperCase());

      const routePath = layer.route.path === '/' ? '' : layer.route.path;
      const fullPath = `${basePrefix}${routePath}` || '/';

      for (const method of methods) {
        list.push({
          method,
          path: normalizePath(fullPath),
          originalPath: fullPath,
        });
      }
    } else if (layer.name === 'router' && layer.handle && layer.handle.stack) {
      list.push(...inspectRouter(layer.handle, basePrefix));
    }
  }

  return list;
}

function getAllAppEndpoints(): Endpoint[] {
  const allEndpoints: Endpoint[] = [
    { method: 'GET', path: '/api/v1/me', originalPath: '/api/v1/me' },
  ];

  const modules = [
    { prefix: '/api/v1/auth', router: authRoutes },
    { prefix: '/api/v1/customer/auth', router: customerAuthRoutes },
    { prefix: '/api/v1/customer', router: customerApiRoutes },
    { prefix: '/api/v1/customer', router: mainCategoriesCustomerRouter },
    { prefix: '/api/v1/customer/reviews', router: customerReviewRouter },
    { prefix: '/api/v1/users', router: userRoutes },
    { prefix: '/api/v1/leads', router: leadRoutes },
    { prefix: '/api/v1/master', router: masterRoutes },
    { prefix: '/api/v1/salons', router: salonRoutes },
    { prefix: '/api/v1/admin', router: adminRoutes },
    { prefix: '/api/v1/admin/main-categories', router: mainCategoriesAdminRouter },
    { prefix: '/api/v1/admin/reviews', router: adminReviewRouter },
    { prefix: '/api/v1/admin/whatsapp', router: whatsappAdminRoutes },
    { prefix: '/api/v1/staff', router: staffRoutes },
    { prefix: '/api/v1/upload', router: uploadRoutes },
    { prefix: '/api/v1/services', router: serviceRoutes },
    { prefix: '/api/v1/customers', router: customerRoutes },
    { prefix: '/api/v1/bookings', router: bookingRoutes },
    { prefix: '/api/v1/admin/booking-finance', router: bookingFinanceAdminRouter },
    { prefix: '/api/v1/booking/commission', router: bookingCommissionAdminRouter },
    { prefix: '/api/v1/vendor/finance', router: bookingFinanceVendorRouter },
    { prefix: '/api/v1/vendor/wallet', router: bookingVendorWalletRouter },
    { prefix: '/api/v1/gst', router: gstRoutes },
    { prefix: '/api/v1/inventory', router: inventoryRoutes },
    { prefix: '/api/v1/feed', router: feedRoutes },
    { prefix: '/api/v1/vendor', router: vendorRoutes },
    { prefix: '/api/v1/vendor/reviews', router: vendorReviewRouter },
    { prefix: '/api/v1/vendor', router: vendorRazorpayRouter },
    { prefix: '/api/v1/generate', router: generativeRoutes },
    { prefix: '/api/v1/rbac', router: rbacRoutes },
    { prefix: '/api/v1/dashboard', router: dashboardRoutes },
    { prefix: '/api/v1/whatsapp', router: whatsappRoutes },
    { prefix: '/api/v1/admin/payment-gateway', router: paymentGatewayRoutes },
    { prefix: '/api/v1/subscriptions', router: subscriptionRoutes },
    { prefix: '/api/v1/admin/subscriptions', router: subscriptionAdminRoutes },
    { prefix: '/api/v1/admin/settings', router: deliveryConfigRoutes },
    { prefix: '/api/v1/settings', router: communicationConfigRoutes },
    { prefix: '/api/v1/config', router: communicationConfigRoutes },
    { prefix: '/api/v1/tracking', router: trackingRoutes },
  ];

  for (const m of modules) {
    allEndpoints.push(...inspectRouter(m.router, m.prefix));
  }

  return allEndpoints;
}

async function runDocsCheck() {
  console.log('=== Running OpenAPI Documentation Completeness Check ===\n');

  const apiEndpoints = getAllAppEndpoints();
  const swaggerPaths: Record<string, any> = (swaggerSpec as any).paths || {};

  console.log(`Total API endpoints detected in application: ${apiEndpoints.length}`);
  console.log(`Documented paths in Swagger specification: ${Object.keys(swaggerPaths).length}`);

  const undocumented: Endpoint[] = [];
  const staffDocumentationIssues: string[] = [];
  const expectedStaffOperations = [
    { path: '/api/v1/staff/attendance/check-in', method: 'post', tag: 'Staff Attendance' },
    { path: '/api/v1/staff/attendance/check-out', method: 'post', tag: 'Staff Attendance' },
    { path: '/api/v1/staff/availability', method: 'get', tag: 'Staff Availability' },
    { path: '/api/v1/staff/availability', method: 'put', tag: 'Staff Availability' },
    { path: '/api/v1/staff/dashboard', method: 'get', tag: 'Staff Dashboard' },
    { path: '/api/v1/staff/schedule', method: 'get', tag: 'Staff Schedule' },
    { path: '/api/v1/staff/availability/slots', method: 'get', tag: 'Staff Slot Management' },
    { path: '/api/v1/staff/availability/slots/{slotId}', method: 'patch', tag: 'Staff Slot Management' },
    { path: '/api/v1/staff/bookings/{bookingId}/start-service', method: 'post', tag: 'Staff Service Management' },
    { path: '/api/v1/staff/bookings/{bookingId}/complete-service', method: 'post', tag: 'Staff Service Management' },
  ];
  const syntheticNestedRouterPaths = new Set([
    'GET /api/v1/admin/posts/export',
    'GET /api/v1/admin/stories/export',
  ]);

  for (const ep of apiEndpoints) {
    if (syntheticNestedRouterPaths.has(`${ep.method} ${ep.path}`)) continue;
    const methodLower = ep.method.toLowerCase();
    const pathItem = swaggerPaths[ep.path];

    if (!pathItem || !pathItem[methodLower]) {
      undocumented.push(ep);
    }
  }

  for (const expected of expectedStaffOperations) {
    const operation = swaggerPaths[expected.path]?.[expected.method];
    if (!operation) {
      staffDocumentationIssues.push(`Missing [${expected.method.toUpperCase()}] ${expected.path}`);
      continue;
    }
    if (!operation.tags?.includes(expected.tag)) {
      staffDocumentationIssues.push(`[${expected.method.toUpperCase()}] ${expected.path} missing tag "${expected.tag}"`);
    }
    if (!operation.security?.some((requirement: Record<string, unknown>) => 'bearerAuth' in requirement)) {
      staffDocumentationIssues.push(`[${expected.method.toUpperCase()}] ${expected.path} missing bearer authentication`);
    }
    for (const status of ['400', '401', '403', '404', '500']) {
      if (!operation.responses?.[status]) {
        staffDocumentationIssues.push(`[${expected.method.toUpperCase()}] ${expected.path} missing ${status} response documentation`);
      }
    }
  }

  const schemas: Record<string, any> = (swaggerSpec as any).components?.schemas || {};
  const availabilityFields = schemas.StaffAvailabilityResponse?.properties?.data?.properties || {};
  const dashboardFields = schemas.StaffDashboardResponse?.properties?.data?.properties || {};
  for (const [schemaName, fields] of [
    ['StaffAvailabilityResponse', availabilityFields],
    ['StaffDashboardResponse', dashboardFields],
  ] as const) {
    if (!fields.currentService) staffDocumentationIssues.push(`${schemaName} is missing currentService`);
  }
  if (!availabilityFields.shift) staffDocumentationIssues.push('StaffAvailabilityResponse is missing shift');
  if (!availabilityFields.availableSlots) staffDocumentationIssues.push('StaffAvailabilityResponse is missing availableSlots');

  if (undocumented.length > 0) {
    console.error(`\n❌ Documentation coverage check failed: ${undocumented.length} endpoints are undocumented!\n`);
    for (const ep of undocumented) {
      console.error(`  - [${ep.method}] ${ep.path} (Original: ${ep.originalPath})`);
    }
    process.exit(1);
  }

  if (staffDocumentationIssues.length > 0) {
    console.error(`\n❌ Staff OpenAPI requirements failed: ${staffDocumentationIssues.length} issues found.\n`);
    for (const issue of staffDocumentationIssues) console.error(`  - ${issue}`);
    process.exit(1);
  }

  console.log(`\n✅ 100% Coverage! All ${apiEndpoints.length} API endpoints are fully documented in OpenAPI 3.0.\n`);
  console.log('✅ Required staff operations include the expected tags, bearer security, error responses, and live-service schema fields.\n');
  process.exit(0);
}

runDocsCheck();
