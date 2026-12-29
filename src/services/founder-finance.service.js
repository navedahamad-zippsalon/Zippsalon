import { randomUUID } from "node:crypto";
import prisma from "../lib/prisma.js";
import {
  getPastMonths,
  toPlainNumber,
  getIstParts,
  getMonthRange,
  getMonthKey,
} from "../lib/date-helpers.js";
import { buildKpi } from "../lib/kpi-helper.js";
import { clearCache } from "../middlewares/cache.middleware.js";
import { calendarDate } from "../lib/founder-analytics.js";

// Controller -> service -> Prisma queries -> calculated data -> controller response.
// Keep currency values at two decimal places before returning them to the frontend.
function money(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function badRequest(message) {
  const error = new Error(message);
  error.status = 400;
  return error;
}

function checkGranularity(value) {
  const isMonthly = value === "monthly";
  const isQuarterly = value === "quarterly";

  if (!isMonthly && !isQuarterly) {
    throw badRequest("granularity must be monthly or quarterly");
  }
}

function checkCount(value, name, max) {
  const isInteger = Number.isInteger(value);
  const isInRange = value >= 1 && value <= max;

  if (!isInteger || !isInRange) {
    throw badRequest(`${name} must be an integer between 1 and ${max}`);
  }
}

// Example: "2026-11" becomes "2026-Q4".
function quarterKey(monthKey) {
  const year = monthKey.slice(0, 4);
  const monthNumber = Number(monthKey.slice(5));
  const quarterNumber = Math.ceil(monthNumber / 3);

  return `${year}-Q${quarterNumber}`;
}

// Quarterly windows start at a calendar-quarter boundary, not a rolling three months.
function reportMonths(count, granularity, now) {
  checkGranularity(granularity);
  checkCount(count, "periods", 12);
  let numberOfMonths = count;

  if (granularity === "quarterly") {
    const { month } = getIstParts(now);
    const previousQuarterMonths = (count - 1) * 3;
    // January/April/July/October contribute 1 month; the next month contributes 2.
    const currentQuarterMonths = ((month - 1) % 3) + 1;
    numberOfMonths = previousQuarterMonths + currentQuarterMonths;
  }

  return getPastMonths(numberOfMonths, now);
}

// One definition of revenue/expense/GST feeds both the chart and summary.
async function monthlyRows(months, now) {
  const firstMonth = months[0];
  const { start } = getMonthRange(firstMonth);

  // These queries are independent, so Promise.all waits for them together.
  const [revenueEvents, expenseGroups, gstFilings] = await Promise.all([
    prisma.revenueEvent.findMany({
      where: {
        capturedAt: { gte: start, lte: now },
      },
      select: { capturedAt: true, amount: true },
    }),
    prisma.expense.groupBy({
      by: ["month"],
      _sum: { amount: true },
      where: { month: { in: months } },
    }),
    prisma.gstFiling.findMany({
      where: { month: { in: months } },
      select: { month: true, liability: true, status: true },
    }),
  ]);

  // Each Map associates a reporting month with its amount or filing record.
  // Start revenue at zero so months without events still appear in the report.
  const revenueByMonth = new Map();
  for (const month of months) {
    revenueByMonth.set(month, 0);
  }

  for (const event of revenueEvents) {
    const month = getMonthKey(event.capturedAt);

    if (revenueByMonth.has(month)) {
      const previousTotal = revenueByMonth.get(month);
      const eventAmount = toPlainNumber(event.amount);
      revenueByMonth.set(month, previousTotal + eventAmount);
    }
  }

  const expenseByMonth = new Map();
  for (const group of expenseGroups) {
    expenseByMonth.set(group.month, toPlainNumber(group._sum.amount));
  }

  const gstByMonth = new Map();
  for (const filing of gstFilings) {
    gstByMonth.set(filing.month, filing);
  }

  const rows = [];
  for (const month of months) {
    const revenue = money(revenueByMonth.get(month));
    const expense = money(expenseByMonth.get(month) ?? 0);
    const profit = money(revenue - expense);
    const filing = gstByMonth.get(month);

    // A missing filing means unknown liability, rather than a confirmed zero.
    let gstLiability = null;
    let gstStatus = "not_recorded";
    if (filing) {
      gstLiability = money(toPlainNumber(filing.liability));
      gstStatus = filing.status ?? "not_recorded";
    }

    rows.push({
      period: month,
      revenue,
      expense,
      profit,
      gstLiability,
      gstStatus,
    });
  }

  return rows;
}

// Reuse the same addition rule for quarterly totals and overview cards.
function sumRows(rows, fieldName) {
  let total = 0;

  for (const row of rows) {
    total += row[fieldName] ?? 0;
  }

  return money(total);
}

function quarterGstStatus(monthlyEntries) {
  const statuses = monthlyEntries.map((entry) => entry.gstStatus);

  if (statuses.includes("overdue")) {
    return "overdue";
  }
  if (statuses.includes("not_recorded")) {
    return "not_recorded";
  }

  const allMonthsFiled = statuses.every((status) => status === "filed");
  if (allMonthsFiled) {
    return "filed";
  }

  return "pending";
}

function groupRows(rows, granularity) {
  if (granularity === "monthly") {
    return rows;
  }

  const rowsByQuarter = new Map();
  for (const row of rows) {
    const quarter = quarterKey(row.period);

    if (!rowsByQuarter.has(quarter)) {
      rowsByQuarter.set(quarter, []);
    }
    rowsByQuarter.get(quarter).push(row);
  }

  const quarterlyRows = [];
  for (const [quarter, monthlyEntries] of rowsByQuarter) {
    const hasMissingGst = monthlyEntries.some((entry) => entry.gstLiability === null);
    let gstLiability = null;
    if (!hasMissingGst) {
      gstLiability = sumRows(monthlyEntries, "gstLiability");
    }

    quarterlyRows.push({
      period: quarter,
      revenue: sumRows(monthlyEntries, "revenue"),
      expense: sumRows(monthlyEntries, "expense"),
      profit: sumRows(monthlyEntries, "profit"),
      gstLiability,
      gstStatus: quarterGstStatus(monthlyEntries),
    });
  }

  return quarterlyRows;
}

export async function getFinanceKpis(granularity = "monthly") {
  const now = new Date();
  const months = reportMonths(1, granularity, now);

  const [rows, payrollTotal, invoiceTotal] = await Promise.all([
    monthlyRows(months, now),
    prisma.payroll.aggregate({
      _sum: { total: true },
      where: {
        month: { in: months },
        status: { in: ["PROCESSED", "PAID"] },
      },
    }),
    // Outstanding is a balance as of now, independent of the selected period.
    prisma.invoice.aggregate({
      _sum: { amount: true },
      where: {
        status: { in: ["pending", "overdue"] },
        issuedAt: { lte: now },
      },
    }),
  ]);

  const revenue = sumRows(rows, "revenue");
  const expense = sumRows(rows, "expense");
  // Payroll is informational; salary costs may already exist in Expense records.
  const netProfit = money(revenue - expense);
  const payroll = money(toPlainNumber(payrollTotal._sum.total));
  const outstandingReceivables = money(toPlainNumber(invoiceTotal._sum.amount));

  const gstCard = buildKpi({
    key: "gst_liability",
    label: "GST Liability",
    value: sumRows(rows, "gstLiability"),
    unit: "INR",
    higherIsBetter: false,
  });

  // buildKpi normally converts missing amounts to zero. Preserve unknown GST
  // explicitly so the existing frontend formatter displays a dash instead.
  const hasMissingGst = rows.some((row) => row.gstLiability === null);
  if (hasMissingGst) {
    gstCard.value = null;
  }

  // Named properties make each card readable without remembering array positions.
  // Keep the original keys because the frontend uses them to identify metrics.
  return [
    buildKpi({
      key: "monthly_revenue",
      label: "Revenue",
      value: revenue,
      unit: "INR",
      higherIsBetter: true,
    }),
    buildKpi({
      key: "monthly_expense",
      label: "Expense",
      value: expense,
      unit: "INR",
      higherIsBetter: false,
    }),
    buildKpi({
      key: "net_profit",
      label: "Net Profit",
      value: netProfit,
      unit: "INR",
      higherIsBetter: true,
    }),
    gstCard,
    buildKpi({
      key: "outstanding_receivables",
      label: "Outstanding Receivables",
      value: outstandingReceivables,
      unit: "INR",
      higherIsBetter: false,
    }),
    buildKpi({
      key: "payroll",
      label: "Payroll",
      value: payroll,
      unit: "INR",
      higherIsBetter: false,
    }),
  ];
}

export async function getFinanceSummary(periodsCount = 6, granularity = "monthly") {
  const now = new Date();
  const months = reportMonths(periodsCount, granularity, now);
  const rows = await monthlyRows(months, now);
  const reportingRows = groupRows(rows, granularity);

  return reportingRows;
}

export async function getFinancePnl(periodsCount = 6, granularity = "monthly") {
  const rows = await getFinanceSummary(periodsCount, granularity);
  const labels = rows.map((row) => row.period);
  const revenueValues = rows.map((row) => row.revenue);
  const expenseValues = rows.map((row) => row.expense);
  const profitValues = rows.map((row) => row.profit);

  // Matching array positions refer to the same month or quarter in the chart.
  return {
    labels,
    series: [
      { key: "revenue", label: "Revenue", data: revenueValues },
      { key: "expense", label: "Expense", data: expenseValues },
      { key: "profit", label: "Net Profit", data: profitValues },
    ],
  };
}

// An unavailable forecast still uses the same response fields as before.
function emptyProjection(latestBalance, message) {
  let startingCash = null;
  if (latestBalance) {
    startingCash = money(toPlainNumber(latestBalance.balance));
  }

  return {
    labels: [],
    series: [],
    startingCash,
    message,
  };
}

// Forecast from ledger cash flows, rather than treating revenue as cash received.
// The average is based on recorded months within the last three completed months.
export async function getRunwayProjection(scenario = "all", monthsCount = 12, granularity = "monthly") {
  checkGranularity(granularity);
  checkCount(monthsCount, "months", 36);

  const isSupportedScenario = scenario === "all" || scenario === "base";
  if (!isSupportedScenario) {
    throw badRequest("scenario must be all or base; speculative scenarios are not available");
  }

  // 1. Select historical dates. Exclude the incomplete current month.
  const now = new Date();
  const recentMonths = getPastMonths(4, now);
  const completedMonths = recentMonths.slice(0, -1);
  const historyStart = new Date(`${completedMonths[0]}-01T00:00:00Z`);
  const currentMonth = getMonthKey(now);
  const currentMonthStart = new Date(`${currentMonth}-01T00:00:00Z`);

  const [latestBalance, cashHistory] = await Promise.all([
    prisma.cashLedger.findFirst({
      where: { date: { lte: calendarDate(now) } },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    }),
    prisma.cashLedger.findMany({
      where: {
        date: { gte: historyStart, lt: currentMonthStart },
      },
      select: { date: true, inflow: true, outflow: true },
    }),
  ]);

  // 2. Explain missing data instead of generating a forecast from invented values.
  if (!latestBalance) {
    return emptyProjection(null, "Record a cash ledger balance to generate a projection.");
  }
  if (cashHistory.length === 0) {
    return emptyProjection(
      latestBalance,
      "Record cash inflows and outflows for a completed month to generate a projection."
    );
  }

  // 3. Add cash movements. A Set counts each observed month only once.
  const observedMonths = new Set();
  let totalInflow = 0;
  let totalOutflow = 0;

  for (const record of cashHistory) {
    observedMonths.add(getMonthKey(record.date));
    totalInflow += toPlainNumber(record.inflow);
    totalOutflow += toPlainNumber(record.outflow);
  }

  const numberOfObservedMonths = observedMonths.size;
  const averageInflow = totalInflow / numberOfObservedMonths;
  const averageOutflow = totalOutflow / numberOfObservedMonths;
  const averageMonthlyNetCash = averageInflow - averageOutflow;
  const startingCash = money(toPlainNumber(latestBalance.balance));

  // 4. Treat the recorded balance as that day's closing balance. Estimate the
  // remaining fraction of its month before adding full projected months.
  const { year, month, day } = getIstParts(latestBalance.date);
  const daysInBalanceMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const daysRemaining = daysInBalanceMonth - day;
  const remainingMonthFraction = daysRemaining / daysInBalanceMonth;

  // 5. Build monthly closing balances. For a quarter, replace its earlier point
  // with the latest available closing balance; balances must not be added.
  const projectedBalances = new Map();
  for (let monthOffset = 1; monthOffset <= monthsCount; monthOffset++) {
    // UTC arithmetic handles December -> January without using the server timezone.
    const projectedDate = new Date(Date.UTC(year, month - 1 + monthOffset, 1));
    const projectedYear = projectedDate.getUTCFullYear();
    const projectedMonth = String(projectedDate.getUTCMonth() + 1).padStart(2, "0");
    const monthKey = `${projectedYear}-${projectedMonth}`;

    let periodKey = monthKey;
    if (granularity === "quarterly") {
      periodKey = quarterKey(monthKey);
    }

    const elapsedMonths = remainingMonthFraction + monthOffset;
    const estimatedCashChange = averageMonthlyNetCash * elapsedMonths;
    const projectedCash = money(startingCash + estimatedCashChange);
    projectedBalances.set(periodKey, projectedCash);
  }

  // 6. Return the chart plus the facts used to explain the estimate on the page.
  const labels = [...projectedBalances.keys()];
  const cashValues = [...projectedBalances.values()];

  return {
    labels,
    series: [{ key: "base", label: "Projected cash", data: cashValues }],
    startingCash,
    balanceAsOf: latestBalance.date,
    averageMonthlyInflow: money(averageInflow),
    averageMonthlyOutflow: money(averageOutflow),
    historyMonths: [...observedMonths].sort(),
    message: `Month-end projection uses ${numberOfObservedMonths} recorded completed month(s) of cash flows. It assumes the same average monthly net cash flow, prorating the remainder of the balance month. Missing history months are excluded.`,
  };
}

// Accept numeric input or a numeric string, but reject blanks and nonnumeric types.
function isNumericInput(value) {
  const isNumberOrString = typeof value === "number" || typeof value === "string";
  if (!isNumberOrString) {
    return false;
  }
  if (String(value).trim() === "") {
    return false;
  }

  return Number.isFinite(Number(value));
}

function validateInvoiceItems(items) {
  if (!Array.isArray(items) || items.length === 0) {
    throw badRequest("At least one invoice item is required");
  }

  for (const item of items) {
    if (!item) {
      throw badRequest("Each item requires a description and a positive amount");
    }

    const hasDescription = typeof item.description === "string" && item.description.trim() !== "";
    const hasPositiveAmount = isNumericInput(item.amount) && Number(item.amount) > 0;

    if (!hasDescription || !hasPositiveAmount) {
      throw badRequest("Each item requires a description and a positive amount");
    }
  }
}

export async function createInvoice({ salonId, items = [], gstPercent = 18, dueDate }) {
  // 1. Validate the input before creating any database record.
  const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
  const hasValidSalonId = typeof salonId === "string" && uuidPattern.test(salonId);
  if (!hasValidSalonId) {
    throw badRequest("A valid salonId is required");
  }

  validateInvoiceItems(items);

  const hasNumericGst = isNumericInput(gstPercent);
  const gstRate = Number(gstPercent);
  if (!hasNumericGst || gstRate < 0 || gstRate > 100) {
    throw badRequest("gstPercent must be between 0 and 100");
  }

  const hasValidDueDate = dueDate && Number.isFinite(Date.parse(dueDate));
  if (!hasValidDueDate) {
    throw badRequest("A valid dueDate is required");
  }

  const salon = await prisma.salon.findUnique({ where: { id: salonId } });
  if (!salon) {
    const error = new Error("Salon not found");
    error.status = 404;
    throw error;
  }

  // 2. Trim descriptions and round item amounts before calculating the invoice.
  const normalizedItems = [];
  let itemTotal = 0;

  for (const item of items) {
    const amount = money(Number(item.amount));
    if (amount <= 0) {
      throw badRequest("Item amounts must be at least 0.01");
    }

    normalizedItems.push({
      ...item,
      description: item.description.trim(),
      amount,
    });
    itemTotal += amount;
  }

  const subtotal = money(itemTotal);
  const gst = money(subtotal * gstRate / 100);
  const totalAmount = money(subtotal + gst);

  // 3. Save the invoice. A PDF link stays empty until a PDF actually exists.
  const now = new Date();
  const { year } = getIstParts(now);
  const invoiceNumber = `INV-${year}-${randomUUID()}`;
  const invoice = await prisma.invoice.create({
    data: {
      salonId,
      number: invoiceNumber,
      amount: totalAmount,
      gst,
      status: "pending",
      dueDate: new Date(dueDate),
      items: normalizedItems,
    },
  });

  // 4. Clear both Finance URL aliases so later reads can see this invoice.
  clearCache("/api/v1/founder/finance");
  clearCache("/founder/finance");

  return {
    invoiceId: invoice.id,
    number: invoice.number,
    amount: toPlainNumber(invoice.amount),
    gst: toPlainNumber(invoice.gst),
    status: invoice.status,
    pdfUrl: invoice.pdfUrl,
    salonName: salon.name,
  };
}
