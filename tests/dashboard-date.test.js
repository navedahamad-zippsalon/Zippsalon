const test = require("node:test");
const assert = require("node:assert/strict");
const { resolveDashboardDateRange } = require("../dist/modules/dashboard/dashboard.service");

const reference = new Date("2024-03-31T12:00:00.000Z");
const businessStart = (date) => new Date(`${date}T00:00:00.000+05:30`);
const businessEnd = (date) => new Date(`${date}T23:59:59.999+05:30`);

test("dashboard date periods use Asia/Kolkata calendar boundaries", () => {
  assert.deepEqual(resolveDashboardDateRange({ period: "today" }, reference), {
    start: businessStart("2024-03-31"),
    end: businessEnd("2024-03-31"),
  });
  assert.deepEqual(resolveDashboardDateRange({ period: "yesterday" }, reference), {
    start: businessStart("2024-03-30"),
    end: businessEnd("2024-03-30"),
  });
  assert.deepEqual(resolveDashboardDateRange({ period: "this_week" }, reference), {
    start: businessStart("2024-03-25"),
    end: businessEnd("2024-03-31"),
  });
  assert.deepEqual(resolveDashboardDateRange({ period: "last_week" }, reference), {
    start: businessStart("2024-03-18"),
    end: businessEnd("2024-03-24"),
  });
});

test("dashboard month and year periods handle leap and year boundaries", () => {
  assert.deepEqual(resolveDashboardDateRange({ period: "this_month" }, reference), {
    start: businessStart("2024-03-01"),
    end: businessEnd("2024-03-31"),
  });
  assert.deepEqual(resolveDashboardDateRange({ period: "this_year" }, reference), {
    start: businessStart("2024-01-01"),
    end: businessEnd("2024-03-31"),
  });
  assert.deepEqual(resolveDashboardDateRange({ period: "last_month" }, reference), {
    start: businessStart("2024-02-01"),
    end: businessEnd("2024-02-29"),
  });
  assert.deepEqual(resolveDashboardDateRange({ period: "last_year" }, reference), {
    start: businessStart("2023-01-01"),
    end: businessEnd("2023-12-31"),
  });
  assert.deepEqual(resolveDashboardDateRange({ period: "custom", startDate: "2024-02-29", endDate: "2024-03-01" }, reference), {
    start: businessStart("2024-02-29"),
    end: businessEnd("2024-03-01"),
  });
  assert.throws(
    () => resolveDashboardDateRange({ period: "custom", startDate: "2024-03-30", endDate: "2024-04-01" }, reference),
    (error) => error.status === 400,
  );
});
