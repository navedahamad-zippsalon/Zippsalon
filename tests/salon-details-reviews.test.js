const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

test("salon details includes public salon and service review aggregates", () => {
  const source = fs.readFileSync("src/modules/customer/customer-api.controller.ts", "utf8");
  assert.match(source, /salonReviews:\s*\{/);
  assert.match(source, /serviceReviews:\s*\{/);
  assert.match(source, /ratingDistribution/);
  assert.match(source, /reviewType:\s*"SERVICE"/);
  assert.match(source, /visibility:\s*"PUBLIC"/);
  assert.match(source, /in:\s*\["APPROVED",\s*"PUBLISHED"\]/);
  assert.match(source, /skip:\s*\(page\s- 1\)\s*\*\s*limit/);
});

test("customer salon route documents review pagination", () => {
  const source = fs.readFileSync("src/modules/customer/customer-api.routes.ts", "utf8");
  assert.match(source, /name: page/);
  assert.match(source, /name: limit/);
  assert.match(source, /name: sort/);
  assert.match(source, /salonReviews/);
});
