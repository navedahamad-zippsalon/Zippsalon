const test = require("node:test");
const assert = require("node:assert/strict");
const {
  buildPartnerCustomersQuery,
} = require("../dist/modules/partner-customers/partner-customers.service");
const {
  partnerCustomersQuerySchema,
} = require("../dist/modules/partner-customers/partner-customers.validation");
const {
  partnerCustomersResponse,
} = require("../dist/modules/partner-customers/partner-customers.routes");

test("partner customer query defaults pagination and validates segments", () => {
  assert.deepEqual(partnerCustomersQuerySchema.parse({}), {
    segment: "all",
    page: 1,
    limit: 20,
  });
  assert.equal(partnerCustomersQuerySchema.safeParse({ segment: "other" }).success, false);
  assert.equal(partnerCustomersQuerySchema.safeParse({ page: 0 }).success, false);
  assert.equal(partnerCustomersQuerySchema.safeParse({ limit: 101 }).success, false);
});

test("partner customer response preserves the repository envelope around summary, data and meta", () => {
  const result = {
    summary: { totalClients: 2, repeatRatePercent: 50, newLast30Days: 1 },
    data: [],
    meta: { page: 1, limit: 20, total: 0, pages: 0, hasNextPage: false, hasPreviousPage: false },
  };
  const response = partnerCustomersResponse(result, "Localized message");

  assert.deepEqual(response, {
    success: true,
    message: "Localized message",
    messageKey: "partner.customers.loaded",
    data: result,
  });
  assert.deepEqual(Object.keys(response.data), ["summary", "data", "meta"]);
});

test("partner customer aggregation filters branch scope and computes visits and segment labels in PostgreSQL", () => {
  const query = buildPartnerCustomersQuery(
    partnerCustomersQuerySchema.parse({ segment: "repeat" }),
    { salonIds: ["salon-id"], branchId: "branch-id" },
    new Date("2026-12-11T00:00:00.000Z"),
  );
  assert.match(query.sql, /GROUP BY b\."customerId"/);
  assert.match(query.sql, /b\."branchId" = \?/);
  assert.match(query.sql, /c\."completedVisits" >= 2/);
  assert.match(query.sql, /WHEN c\."completedVisits" >= 6 THEN 'LOYAL'/);
  assert.match(query.sql, /WHEN c\."completedVisits" >= 2 THEN 'REPEAT'/);
  assert.match(query.sql, /COUNT\(\*\)::int AS "totalBookings"/);
  assert.match(query.sql, /COUNT\(\*\) FILTER \(WHERE b\.status = 'DONE'\)/);
});

test("new customer segment uses the first completed visit in the last thirty days", () => {
  const query = buildPartnerCustomersQuery(
    partnerCustomersQuerySchema.parse({ segment: "new" }),
    { salonIds: ["salon-id"] },
    new Date("2026-12-11T00:00:00.000Z"),
  );
  assert.match(query.sql, /c\."firstVisit" >= \? AND c\."firstVisit" <= \?/);
  assert.match(query.sql, /"firstVisit" >= \? AND "firstVisit" <= \?/);
});

test("top customer sorting uses spend while default sorting prioritizes completed visits", () => {
  const scope = { salonIds: ["salon-id"] };
  const top = buildPartnerCustomersQuery(partnerCustomersQuerySchema.parse({ segment: "top" }), scope);
  const all = buildPartnerCustomersQuery(partnerCustomersQuerySchema.parse({}), scope);

  assert.match(top.sql, /c\."totalSpend" DESC, c\."completedVisits" DESC/);
  assert.match(all.sql, /c\."completedVisits" DESC, c\."totalSpend" DESC/);
});

test("partner customer search checks name and mobile without reading booking rows into JavaScript", () => {
  const query = buildPartnerCustomersQuery(
    partnerCustomersQuerySchema.parse({ search: "Asha 9876" }),
    { salonIds: ["salon-id"] },
  );
  assert.match(query.sql, /LOWER\(CONCAT_WS/);
  assert.match(query.sql, /REGEXP_REPLACE\(COALESCE\(u\."phone"/);
  assert.match(query.sql, /LIMIT \?/);
  for (const key of [
    "customerId",
    "name",
    "phone",
    "segment",
    "totalBookings",
    "completedVisits",
    "totalSpent",
    "lastVisit",
    "firstVisit",
  ]) {
    assert.ok(query.sql.includes(`'${key}'`), `query should return ${key}`);
  }
  assert.match(query.sql, /AS "totalClients"/);
  assert.match(query.sql, /AS "repeatRatePercent"/);
  assert.match(query.sql, /AS "newLast30Days"/);
});
