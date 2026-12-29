import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ExcelJS from "exceljs";

const db = vi.hoisted(() => {
  const database = {};
  const models = ["user", "master", "lead", "leadTimeline", "meeting", "proposal", "target", "salon", "subscription", "customer", "booking", "revenueEvent", "expense", "gstFiling", "payroll", "invoice", "cashLedger", "metricSnapshot", "marketplaceOrder", "vendor", "settlement", "appMetricDaily", "release", "ticket", "trainingRequest", "healthScore", "npsResponse", "reportJob"];
  models.push("revenueTarget", "alert");
  for (const name of models) {
    database[name] = {};
    for (const method of ["findMany", "findFirst", "findUnique", "count", "aggregate", "groupBy", "create", "update", "upsert"]) {
      database[name][method] = vi.fn();
    }
  }
  return database;
});
vi.mock("../src/lib/prisma.js", () => ({ default: db }));
vi.mock("../src/middlewares/cache.middleware.js", () => ({ clearCache: vi.fn() }));

import { calendarDate, founderKpi, founderRange, calculateNps, percentage } from "../src/lib/founder-analytics.js";
import { getSalesPeriodRange } from "../src/lib/sales-period.js";
import { getSalesCohortReach } from "../src/services/founder-sales.service.js";
import { getSalesKpis, getSalesLeaderboard } from "../src/controllers/founder-sales.controller.js";
import { getDashboardKpis, getRevenueVsTarget, getMrrTrend, getGrowthTrend, getRevenueMix, getQuarterlyFunnel, getInsights, getRenewalForecast } from "../src/services/founder-dashboard.service.js";
import { getProductKpis, getDauMauTrend, getBookingsSplit, getEngineeringHealth } from "../src/services/founder-product.service.js";
import { getMarketplaceKpis, getMarketplaceGmvTrend, getMarketplaceCategories, getMarketplaceVendors } from "../src/services/founder-marketplace.service.js";
import { getCsKpis, getNpsTrend, getTicketsTrend, getLowHealthAccounts, calculateSalonHealthScore } from "../src/services/founder-cs.service.js";
import { getAcquisitionOnboardingTime, getAcquisitionSalons } from "../src/controllers/founder-acquisition.controller.js";
import { reportWindow, getReportsCatalogue, getReportData, generateExcelReportBuffer, generatePdfReportBuffer, createReportJob } from "../src/services/founder-reports.service.js";
import { runMetricSnapshotRollup } from "../src/cron/snapshot.cron.js";

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-30T10:00:00Z"));
  for (const model of Object.values(db)) {
    model.findMany.mockResolvedValue([]);
    model.groupBy.mockResolvedValue([]);
    model.findFirst.mockResolvedValue(null);
    model.findUnique.mockResolvedValue(null);
    model.count.mockResolvedValue(0);
    model.aggregate.mockResolvedValue({ _sum: { amount: null, total: null, gmv: null, commission: null, downloads: null }, _count: { id: 0 } });
  }
  db.master.findMany.mockResolvedValue([
    { id: "new", label: "New Lead", sortOrder: 0 },
    { id: "qualified", label: "Qualified", sortOrder: 1 },
    { id: "demo", label: "Demo Scheduled", sortOrder: 2 },
    { id: "negotiation", label: "Negotiation", sortOrder: 3 },
    { id: "won", label: "Won", sortOrder: 4 },
    { id: "lost", label: "Lost", sortOrder: 5 },
  ]);
});
afterEach(() => vi.useRealTimers());

function response() {
  const res = { status: vi.fn(), json: vi.fn() };
  res.status.mockReturnValue(res);
  return res;
}

describe("Period and missing-data rules", () => {
  it("supports every Sales dropdown period and retains the old year alias", () => {
    for (const period of ["month", "quarter", "last-quarter", "ytd", "year"]) {
      expect(getSalesPeriodRange(period).error).toBeUndefined();
    }
    expect(getSalesPeriodRange("month").start.toISOString()).toBe("2026-10-31T18:30:00.000Z");
    expect(getSalesPeriodRange("weekly").error).toBeTruthy();
  });
  it("rolls the previous quarter into the previous year in January", () => {
    const range = getSalesPeriodRange("last-quarter", new Date("2027-01-01T00:00:00Z"));
    expect(range.start.toISOString()).toBe("2026-09-30T18:30:00.000Z");
    expect(range.end.toISOString()).toBe("2026-12-31T18:30:00.000Z");
  });
  it("stops actuals now and compares the same elapsed duration", () => {
    const now = new Date();
    const range = founderRange("today", now);
    expect(range.end).toEqual(now);
    expect(range.end - range.start).toBe(range.prevEnd - range.prevStart);
    expect(() => founderRange("invalid")).toThrow();
  });
  it("uses the IST day for DATE-only telemetry before UTC midnight", () => {
    expect(calendarDate(new Date("2026-11-30T19:00:00Z")).toISOString()).toBe("2026-12-01T00:00:00.000Z");
  });
  it("distinguishes missing KPI measurements and true zeroes", () => {
    expect(founderKpi({ key: "x", value: null }).value).toBeNull();
    expect(founderKpi({ key: "x", value: 0 }).value).toBe(0);
    expect(founderKpi({ key: "x", value: 100, prev: 0 }).delta).toBeUndefined();
    expect(percentage(0, 0)).toBeNull();
  });
  it("calculates actual NPS including a valid zero survey score", () => {
    expect(calculateNps([{ score: 10 }, { score: 9 }, { score: 8 }, { score: 0 }])).toBe(25);
    expect(calculateNps([{ score: 0 }])).toBe(-100);
    expect(calculateNps([{ score: 10 }])).toBe(100);
    expect(calculateNps([])).toBeNull();
  });
});

describe("Sales and Dashboard Home", () => {
  it("counts actual cohort progress including signed wins for subsequently lost leads", async () => {
    db.lead.findMany.mockResolvedValue([{ id: "a", stageId: "lost" }, { id: "b", stageId: "qualified" }]);
    db.leadTimeline.findMany.mockResolvedValue([{ leadId: "a", type: "deal_won", text: "Deal Closed" }]);
    const result = await getSalesCohortReach(new Date("2026-11-01"), new Date());
    expect(result).toMatchObject({ total: 2, qualified: 2, demo: 1, negotiation: 1, won: 1, lost: 1 });
    const funnel = await getQuarterlyFunnel();
    expect(funnel.stages.map((row) => row.count)).toEqual([2, 2, 1, 1, 1]);
  });
  it("serves monthly Sales cards without the old validation error", async () => {
    const res = response();
    await getSalesKpis({ query: { period: "month" } }, res);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json.mock.calls[0][0].data[0].value).toBe(0);
  });
  it("uses recorded targets for Founder month periods in the shared leaderboard", async () => {
    const res = response();
    await getSalesLeaderboard({ query: { period: "month" } }, res);
    expect(db.target.findMany).toHaveBeenCalled();
    const query = db.target.findMany.mock.calls[0][0];
    expect(query.where.month.gte.toISOString()).toBe("2026-11-01T00:00:00.000Z");
    expect(res.status).toHaveBeenCalledWith(200);
  });
  it("uses revenue events and keeps absent targets missing", async () => {
    db.revenueEvent.findMany.mockResolvedValue([
      { capturedAt: new Date("2026-10-31T18:29:59Z"), amount: 12 },
      { capturedAt: new Date("2026-10-31T18:30:00Z"), amount: 30 },
    ]);
    const result = await getRevenueVsTarget(2);
    expect(result.series[0].data).toEqual([12, 30]);
    expect(result.series[1].data).toEqual([null, null]);
  });
  it("does not invent MRR, growth, revenue shares, funnels or insight amounts", async () => {
    expect((await getMrrTrend(2)).series[0].data).toEqual([null, null]);
    expect((await getGrowthTrend(2)).series[0].data).toEqual([null, null]);
    expect((await getRevenueMix()).items.every((row) => row.amount === 0 && row.pct === null)).toBe(true);
    expect((await getQuarterlyFunnel()).stages.every((row) => row.count === 0)).toBe(true);
    const insights = await getInsights();
    expect(insights[0].detail).toContain("INR 0");
  });
  it("preserves unknown business lines in revenue mix", async () => {
    db.revenueEvent.groupBy.mockResolvedValue([{ line: "new-line", _sum: { amount: 50 } }]);
    expect((await getRevenueMix()).items.find((row) => row.key === "new-line")).toMatchObject({ amount: 50, pct: 100 });
  });
  it("measures retention from repeat customers and keeps missing cash unknown", async () => {
    db.booking.findMany.mockResolvedValue([
      { customerId: "a", bookingDate: new Date("2026-10-10") },
      { customerId: "b", bookingDate: new Date("2026-10-11") },
      { customerId: "a", bookingDate: new Date("2026-11-15") },
      { customerId: "c", bookingDate: new Date("2026-11-15") },
    ]);
    const result = await getDashboardKpis();
    expect(result.platform.find((card) => card.key === "customer_retention").value).toBe(50);
    expect(result.growth.find((card) => card.key === "cash_in_bank").value).toBeNull();
    expect(result.growth.find((card) => card.key === "burn_rate").value).toBeNull();
  });
  it("places renewal boundary dates in one bucket only and respects the requested horizon", async () => {
    const daysFromNow = (days) => new Date(Date.now() + days * 86400000);
    db.subscription.findMany.mockResolvedValue([
      { renewsAt: daysFromNow(30), amount: 10 },
      { renewsAt: daysFromNow(60), amount: 20 },
      { renewsAt: daysFromNow(90), amount: 30 },
    ]);
    const rows = await getRenewalForecast(90);
    expect(rows.map((row) => row.count)).toEqual([1, 1, 1]);
    expect(rows.map((row) => row.value)).toEqual([10, 20, 30]);
    expect((await getRenewalForecast(30))).toHaveLength(1);
  });
});

describe("Marketplace and Product", () => {
  it("keeps zero marketplace activity zero and products sold unknown", async () => {
    const cards = await getMarketplaceKpis();
    expect(cards.find((card) => card.key === "orders_mtd").value).toBe(0);
    expect(cards.find((card) => card.key === "products_sold").value).toBeNull();
    expect((await getMarketplaceGmvTrend(2)).series[0].data).toEqual([0, 0]);
    expect(db.marketplaceOrder.aggregate.mock.calls[0][0].where.status).toBe("DELIVERED");
  });
  it("calculates category shares using all categories before limiting", async () => {
    db.marketplaceOrder.groupBy.mockResolvedValue([
      { category: "Hair", _sum: { gmv: 80 } }, { category: "Skin", _sum: { gmv: 20 } },
    ]);
    expect(await getMarketplaceCategories("30d", 1)).toEqual([{ key: "Hair", label: "Hair", amount: 80, pct: 80 }]);
  });
  it("ranks vendors by actual commission without a 50-order cap or fake paid status", async () => {
    db.marketplaceOrder.groupBy.mockResolvedValue([
      { vendorId: "a", _count: { id: 80 }, _sum: { commission: 300 } },
      { vendorId: "b", _count: { id: 20 }, _sum: { commission: 500 } },
    ]);
    db.vendor.findMany.mockResolvedValue([{ id: "b", name: "B", category: "Hair", settlements: [] }]);
    expect((await getMarketplaceVendors("30d", 1))[0]).toMatchObject({ vendorId: "b", orders: 20, commissionEarned: 500, settlement: "not_recorded" });
  });
  it("does not invent telemetry, release details or downloads", async () => {
    const cards = await getProductKpis();
    expect(cards.find((card) => card.key === "dau").value).toBeNull();
    expect(await getEngineeringHealth()).toMatchObject({ apiHealthPct: null, release: null, downloadsMtd: null });
  });
  it("uses last recorded DAU/MAU in a month rather than adding overlapping users", async () => {
    db.appMetricDaily.findMany.mockResolvedValue([
      { date: new Date("2026-11-01"), dau: 10, mau: 100 },
      { date: new Date("2026-11-20"), dau: 20, mau: 150 },
    ]);
    const trend = await getDauMauTrend(2);
    expect(trend.series[0].data).toEqual([null, 20]);
    expect(trend.series[1].data).toEqual([null, 150]);
  });
  it("counts completed bookings by channel and IST month", async () => {
    db.booking.findMany.mockResolvedValue([
      { bookingDate: new Date("2026-10-31T18:30:00Z"), source: "app" },
      { bookingDate: new Date("2026-11-15"), source: "crm" },
    ]);
    const trend = await getBookingsSplit(2);
    expect(trend.series.map((series) => series.data)).toEqual([[0, 1], [0, 1]]);
    expect(db.booking.findMany.mock.calls[0][0].where.status).toBe("COMPLETED");
  });
});

describe("Customer Success and Acquisition", () => {
  it("returns actual NPS and no fictional survey history", async () => {
    db.npsResponse.findMany.mockResolvedValue([{ score: 0, createdAt: new Date("2026-11-15") }]);
    expect((await getCsKpis()).find((card) => card.key === "nps").value).toBe(-100);
    expect((await getNpsTrend(2)).series[0].data).toEqual([null, -100]);
  });
  it("measures ticket SLA breaches from deadline and resolution times", async () => {
    db.ticket.findMany.mockResolvedValue([
      { openedAt: new Date("2026-11-01"), slaDueAt: new Date("2026-11-05"), resolvedAt: new Date("2026-11-06") },
      { openedAt: new Date("2026-11-01"), slaDueAt: new Date("2026-11-05"), resolvedAt: new Date("2026-11-04") },
      { openedAt: new Date("2026-11-01"), slaDueAt: new Date("2026-11-05"), resolvedAt: null },
    ]);
    const result = await getTicketsTrend(1);
    expect(result.series.map((series) => series.data)).toEqual([[3], [2]]);
  });
  it("does not prefilter old low scores or fabricate account NPS and renewal dates", async () => {
    db.healthScore.findMany.mockResolvedValue([
      { salonId: "a", score: 80, salon: { subscriptions: [], npsResponses: [] } },
      { salonId: "b", score: 40, salon: { name: "B", subscriptions: [], npsResponses: [] } },
    ]);
    const rows = await getLowHealthAccounts();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ salonId: "b", nps: null, renewalInDays: null });
    expect(db.healthScore.findMany.mock.calls[0][0].where.score).toBeUndefined();
  });
  it("does not invent a neutral survey factor in health scoring", async () => {
    const result = await calculateSalonHealthScore("a");
    expect(result.factors.nps).toBeNull();
    expect(result.score).toBeCloseTo(33.3, 1);
  });
  it("keeps empty stage averages unknown while preserving SLA targets", async () => {
    const res = response();
    await getAcquisitionOnboardingTime({}, res);
    const stages = res.json.mock.calls[0][0].data.stages;
    expect(stages.every((stage) => stage.avgDays === null && stage.targetSla > 0)).toBe(true);
  });
  it("applies acquisition status before database count and pagination", async () => {
    const res = response();
    await getAcquisitionSalons({ query: { status: "delayed", page: "2", limit: "20" } }, res);
    const countWhere = db.salon.count.mock.calls[0][0].where;
    const pageQuery = db.salon.findMany.mock.calls[0][0];
    expect(pageQuery.where).toEqual(countWhere);
    expect(pageQuery.skip).toBe(20);
    expect(countWhere.AND[0].OR.find((condition) => condition.onboardingStage === "QC_PENDING").daysInStage).toEqual({ gt: 2 });
  });
});

describe("Reports and snapshots", () => {
  it("validates report periods, caps current periods at now and handles year rollover", () => {
    expect(reportWindow("quarterly", "2026-Q4").start.toISOString()).toBe("2026-09-30T18:30:00.000Z");
    expect(reportWindow("monthly", "2026-11").end).toEqual(new Date());
    expect(reportWindow("annual", "2025").end.toISOString()).toBe("2025-12-31T18:29:59.999Z");
    expect(() => reportWindow("monthly", "2027-01")).toThrow();
    expect(() => reportWindow("bad", "current")).toThrow();
  });
  it("provides the catalogue fields the frontend actually displays", async () => {
    const result = await getReportsCatalogue();
    expect(result.catalogue[0]).toMatchObject({ title: "Daily Executive Report", defaultPeriod: "current", schedule: "On demand" });
    expect(result.history).toEqual([]);
  });
  it("exports queried financial values and unknown measurements to actual Excel/PDF files", async () => {
    // Use real timers while the file libraries create their in-memory buffers.
    vi.useRealTimers();
    db.revenueEvent.aggregate.mockResolvedValue({ _sum: { amount: 123.45 } });
    db.expense.aggregate.mockResolvedValue({ _sum: { amount: 23.45 } });
    const report = await getReportData("monthly", "current");
    expect(report.rows[2].value).toBe(100);
    const buffer = await generateExcelReportBuffer("monthly", "current");
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer);
    expect(workbook.worksheets[0].getCell("B2").value).toBe(123.45);
    expect(workbook.worksheets[0].getCell("D2").value).toBe("Recorded");
    const pdf = await generatePdfReportBuffer("monthly", "current");
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
  });
  it("marks a report done only after file generation and supplies a real download route", async () => {
    vi.useRealTimers();
    db.reportJob.create.mockImplementation(async ({ data }) => ({ id: "job", ...data }));
    db.reportJob.update.mockImplementation(async ({ data }) => ({ id: "job", ...data }));
    const job = await createReportJob({ type: "monthly", period: "current", format: "pdf" });
    expect(job.status).toBe("done");
    expect(job.fileUrl).toContain("/api/v1/founder/reports/monthly/download?");
    expect(job.fileUrl).not.toContain("/downloads/");
  });
  it("never persists fabricated DAU/MAU snapshots when telemetry is absent", async () => {
    await runMetricSnapshotRollup();
    const records = db.metricSnapshot.upsert.mock.calls.map(([query]) => query.create);
    expect(records.some((record) => ["dau", "mau"].includes(record.metricKey))).toBe(false);
    expect(records[0].date.toISOString()).toBe("2026-11-01T00:00:00.000Z");
  });
});
