import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  revenueEvent: { findMany: vi.fn() }, expense: { groupBy: vi.fn() }, gstFiling: { findMany: vi.fn() },
  payroll: { aggregate: vi.fn() }, invoice: { aggregate: vi.fn(), create: vi.fn() }, salon: { findUnique: vi.fn() },
  cashLedger: { findFirst: vi.fn(), findMany: vi.fn() },
}));
vi.mock("../src/lib/prisma.js", () => ({ default: db }));
vi.mock("../src/middlewares/cache.middleware.js", () => ({ clearCache: vi.fn() }));
import { getFinanceKpis, getFinancePnl, getFinanceSummary, getRunwayProjection, createInvoice } from "../src/services/founder-finance.service.js";

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-24T06:00:00Z"));
  db.revenueEvent.findMany.mockResolvedValue([]);
  db.expense.groupBy.mockResolvedValue([]);
  db.gstFiling.findMany.mockResolvedValue([]);
  db.payroll.aggregate.mockResolvedValue({ _sum: { total: null } });
  db.invoice.aggregate.mockResolvedValue({ _sum: { amount: null } });
  db.cashLedger.findFirst.mockResolvedValue(null);
  db.cashLedger.findMany.mockResolvedValue([]);
});
afterEach(() => vi.useRealTimers());

describe("Finance reporting", () => {
  it("groups an IST month-boundary event correctly and keeps chart/summary totals consistent", async () => {
    db.revenueEvent.findMany.mockResolvedValue([
      { capturedAt: new Date("2026-10-31T18:29:59Z"), amount: "100.25" },
      { capturedAt: new Date("2026-10-31T18:30:00Z"), amount: "50.50" },
    ]);
    db.expense.groupBy.mockResolvedValue([{ month: "2026-11", _sum: { amount: "80.75" } }]);
    const rows = await getFinanceSummary(2);
    expect(rows[0]).toMatchObject({ period: "2026-10", revenue: 100.25, expense: 0, profit: 100.25 });
    expect(rows[1]).toMatchObject({ period: "2026-11", revenue: 50.5, expense: 80.75, profit: -30.25, gstLiability: null, gstStatus: "not_recorded" });
    const chart = await getFinancePnl(2);
    expect(chart.series[2].data).toEqual([100.25, -30.25]);
    expect(db.revenueEvent.findMany.mock.calls[0][0].where.capturedAt).toEqual({ gte: new Date("2026-09-30T18:30:00Z"), lte: new Date() });
  });

  it("uses calendar quarters through the current month, including year boundaries", async () => {
    vi.setSystemTime(new Date("2027-01-15T06:00:00Z"));
    const rows = await getFinanceSummary(2, "quarterly");
    expect(rows.map((row) => row.period)).toEqual(["2026-Q4", "2027-Q1"]);
    expect(db.expense.groupBy.mock.calls[0][0].where.month.in).toEqual(["2026-10", "2026-11", "2026-12", "2027-01"]);
  });

  it("uses real quarterly values, preserves missing GST, and counts all outstanding invoices", async () => {
    db.expense.groupBy.mockResolvedValue([{ month: "2026-10", _sum: { amount: 20 } }, { month: "2026-11", _sum: { amount: 30 } }]);
    db.invoice.aggregate.mockResolvedValue({ _sum: { amount: "125.55" } });
    const cards = await getFinanceKpis("quarterly");
    expect(cards.find((card) => card.label === "Revenue").value).toBe(0);
    expect(cards.find((card) => card.label === "Expense").value).toBe(50);
    expect(cards.find((card) => card.key === "net_profit").value).toBe(-50);
    expect(cards.find((card) => card.key === "gst_liability").value).toBeNull();
    expect(cards.find((card) => card.key === "outstanding_receivables").value).toBe(125.55);
    expect(db.invoice.aggregate.mock.calls[0][0].where).not.toHaveProperty("dueDate");
  });

  it("never marks a partially recorded quarter as fully filed", async () => {
    db.gstFiling.findMany.mockResolvedValue([{ month: "2026-10", liability: 12, status: "filed" }]);
    expect((await getFinanceSummary(1, "quarterly"))[0]).toMatchObject({ gstLiability: null, gstStatus: "not_recorded" });
  });

  it("rejects invalid windows instead of querying unbounded history", async () => {
    await expect(getFinancePnl(-1)).rejects.toMatchObject({ status: 400 });
    await expect(getFinanceSummary(1, "weekly")).rejects.toMatchObject({ status: 400 });
    await expect(getRunwayProjection("all", 0)).rejects.toMatchObject({ status: 400 });
    expect(db.revenueEvent.findMany).not.toHaveBeenCalled();
  });
});

describe("Cash projection and invoices", () => {
  it("does not invent cash or forecasts when records are unavailable", async () => {
    expect(await getRunwayProjection()).toMatchObject({ startingCash: null, series: [] });
    db.cashLedger.findFirst.mockResolvedValue({ date: new Date("2026-11-01"), balance: 0 });
    expect(await getRunwayProjection()).toMatchObject({ startingCash: 0, series: [] });
  });

  it("projects observed net cash flow and groups quarter-end balances without summing balances", async () => {
    db.cashLedger.findFirst.mockResolvedValue({ date: new Date("2026-11-01"), balance: "1000" });
    db.cashLedger.findMany.mockResolvedValue([
      { date: new Date("2026-09-10"), inflow: 100, outflow: 300 },
      { date: new Date("2026-10-10"), inflow: 200, outflow: 400 },
    ]);
    const projection = await getRunwayProjection("all", 4, "quarterly");
    expect(projection.labels).toEqual(["2026-Q4", "2027-Q1"]);
    expect(projection.series[0].data).toEqual([606.67, 6.67]);
    expect(projection.averageMonthlyInflow).toBe(150);
    expect(projection.averageMonthlyOutflow).toBe(350);
  });

  it("requires actual invoice items and calculates GST in paise without a placeholder PDF", async () => {
    await expect(createInvoice({ salonId: "bad", items: [] })).rejects.toMatchObject({ status: 400 });
    const salonId = "11111111-1111-4111-8111-111111111111";
    db.salon.findUnique.mockResolvedValue({ id: salonId, name: "Test" });
    db.invoice.create.mockImplementation(async ({ data }) => ({ ...data, id: "saved", pdfUrl: null }));
    const result = await createInvoice({ salonId, items: [{ description: "Service", amount: "99.99" }], gstPercent: 18, dueDate: "2026-12-01" });
    expect(result).toMatchObject({ amount: 117.99, gst: 18, pdfUrl: null });
    expect(result.number).toMatch(/^INV-2026-/);
    await expect(createInvoice({ salonId, items: [{ description: "Service", amount: -2 }], dueDate: "2026-12-01" })).rejects.toMatchObject({ status: 400 });
  });
});
