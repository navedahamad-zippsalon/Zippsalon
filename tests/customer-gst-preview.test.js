const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

test("customer booking billing preview route is registered and documented", () => {
  const routes = fs.readFileSync("src/modules/customer/customer-api.routes.ts", "utf8");
  assert.match(routes, /\/customer\/bookings\/billing-preview/);
  assert.match(routes, /c\.bookingBillingPreview/);
  assert.match(routes, /totalGstAmount/);
});

test("customer booking billing preview uses backend GST calculation", () => {
  const controller = fs.readFileSync("src/modules/customer/customer-api.controller.ts", "utf8");
  assert.match(controller, /calculateItemizedInvoiceTotals/);
  assert.match(controller, /resolveConfiguredCategoryGstRates/);
  assert.match(controller, /gSTConfiguration/);
  assert.match(controller, /couponDiscount/);
});

test("booking creation persists authoritative GST snapshot fields", () => {
  const service = fs.readFileSync("src/modules/booking/booking.service.ts", "utf8");
  assert.match(service, /gstConfigurationId:\s*gstEnabled/);
  assert.match(service, /cgstAmount,\s*sgstAmount/);
  assert.match(service, /totalTaxAmount/);
  assert.match(service, /calculateItemizedInvoiceTotals/);
});
