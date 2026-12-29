import prisma from "../lib/prisma.js";
import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";
import { formatIstIso, getIstParts, getMonthKey, getPastMonths, istDate, toPlainNumber } from "../lib/date-helpers.js";
import { calendarDate, roundMoney, calculateNps } from "../lib/founder-analytics.js";
import { clearCache } from "../middlewares/cache.middleware.js";
const reportNames = {
  daily: "Daily Executive Report",
  weekly: "Weekly Operations Review",
  monthly: "Monthly Financial Report",
  quarterly: "Quarterly Business Report",
  annual: "Annual Business Report"
};
function invalidReport(message) {
  return Object.assign(new Error(message), {
    status: 400
  });
}

// Parse a report window in IST. Explicit YYYY / YYYY-MM / YYYY-Qn values select
// that calendar period; current selects the window appropriate to the report type.

export function reportWindow(type, period = "current", now = new Date()) {
  if (!Object.hasOwn(reportNames, type)) {
    throw invalidReport("Unsupported report type");
  }
  const {
    year,
    month,
    day
  } = getIstParts(now);
  let start;
  let end;
  if (period === "current") {
    if (type === "daily" || type === "weekly") {
      start = istDate(year, month, day);
      if (type === "weekly") {
        start = new Date(start.getTime() - 6 * 86400000);
      }
    } else if (type === "monthly") {
      start = istDate(year, month, 1);
    } else if (type === "quarterly") {
      start = istDate(year, Math.floor((month - 1) / 3) * 3 + 1, 1);
    } else {
      start = istDate(year, 1, 1);
    }
    end = now;
  } else {
    const match = /^(\d{4})(?:-(0[1-9]|1[0-2]|Q[1-4]))?$/.exec(period);
    if (!match || Number(match[1]) < 1900) {
      throw invalidReport("Use current, YYYY, YYYY-MM or YYYY-Q1 to Q4");
    }
    const reportYear = Number(match[1]);
    const part = match[2];
    let firstMonth = 1;
    let numberOfMonths = 12;
    if (part?.startsWith("Q")) {
      firstMonth = (Number(part[1]) - 1) * 3 + 1;
      numberOfMonths = 3;
    } else if (part) {
      firstMonth = Number(part);
      numberOfMonths = 1;
    }
    start = istDate(reportYear, firstMonth, 1);
    const next = new Date(Date.UTC(reportYear, firstMonth - 1 + numberOfMonths, 1));
    const nextStart = istDate(next.getUTCFullYear(), next.getUTCMonth() + 1, 1);
    end = new Date(Math.min(now.getTime(), nextStart.getTime() - 1));
  }
  if (start > now) {
    throw invalidReport("The report period has not started yet");
  }
  return {
    start,
    end
  };
}

export async function getReportsCatalogue() {
  const catalogue = Object.entries(reportNames).map(([type, title]) => ({
    type,
    title,
    name: title,
    defaultPeriod: "current",
    schedule: "On demand",
    description: "Recorded revenue, expenses, bookings, network additions, survey NPS and cash balance for the chosen period.",
    formats: ["pdf", "xlsx"]
  }));
  const recentJobs = await prisma.reportJob.findMany({
    orderBy: {
      createdAt: "desc"
    },
    take: 8
  });
  const history = recentJobs.map(job => ({
    ...job,
    jobId: job.id,
    title: reportNames[job.type] ?? job.type,
    createdAt: formatIstIso(job.createdAt)
  }));
  return {
    catalogue,
    history,
    recentReports: history
  };
}

export async function getReportData(type, period = "current") {
  const {
    start,
    end
  } = reportWindow(type, period);
  const timestampWindow = {
    gte: start,
    lte: end
  };
  const firstMonth = getMonthKey(start);
  const lastMonth = getMonthKey(end);
  const firstParts = getIstParts(start);
  const lastParts = getIstParts(end);
  const monthCount = (lastParts.year - firstParts.year) * 12 + lastParts.month - firstParts.month + 1;
  const months = getPastMonths(monthCount, end);
  // Month/quarter/year reports use the same assigned expense months as Finance.
  // Daily/weekly current reports instead select expenses by their recorded expense date.
  let expenseWhere = {
    month: {
      in: months
    }
  };
  if (period === "current" && ["daily", "weekly"].includes(type)) {
    expenseWhere = {
      expenseDate: timestampWindow
    };
  }
  const [revenue, expense, bookings, salons, customers, surveys, cash] = await Promise.all([prisma.revenueEvent.aggregate({
    where: {
      capturedAt: timestampWindow
    },
    _sum: {
      amount: true
    }
  }), prisma.expense.aggregate({
    where: expenseWhere,
    _sum: {
      amount: true
    }
  }), prisma.booking.count({
    where: {
      status: "COMPLETED",
      bookingDate: timestampWindow
    }
  }), prisma.salon.count({
    where: {
      goLiveAt: timestampWindow
    }
  }), prisma.customer.count({
    where: {
      firstBookingAt: timestampWindow
    }
  }), prisma.npsResponse.findMany({
    where: {
      createdAt: timestampWindow
    },
    select: {
      score: true
    }
  }),
  // Cash is a balance, so use the latest recorded balance, never sum balances.
  prisma.cashLedger.findFirst({
    where: {
      date: {
        lte: calendarDate(end)
      }
    },
    orderBy: [{
      date: "desc"
    }, {
      createdAt: "desc"
    }]
  })]);
  const revenueTotal = roundMoney(toPlainNumber(revenue._sum.amount));
  const expenseTotal = roundMoney(toPlainNumber(expense._sum.amount));
  const nps = calculateNps(surveys);
  const rows = [{
    metric: "Recorded revenue (INR)",
    value: revenueTotal
  }, {
    metric: "Recorded expense (INR)",
    value: expenseTotal
  },
  // Payroll is not subtracted twice: salaries must already be recorded as expense.
  {
    metric: "Revenue less recorded expense (INR)",
    value: roundMoney(revenueTotal - expenseTotal)
  }, {
    metric: "Completed bookings",
    value: bookings
  }, {
    metric: "Salons first live in period",
    value: salons
  }, {
    metric: "Customers first booked in period",
    value: customers
  }, {
    metric: "NPS (-100 to 100)",
    value: nps
  }, {
    metric: "Latest recorded cash balance (INR)",
    value: cash ? roundMoney(toPlainNumber(cash.balance)) : null
  }, {
    metric: "Cash balance recorded date",
    value: cash ? cash.date.toISOString().slice(0, 10) : null
  }];
  return {
    title: reportNames[type],
    period,
    start,
    end,
    rows,
    note: `Database records only; this report is not an audit. Expense reporting months: ${firstMonth} to ${lastMonth}, except current daily/weekly reports which use expense dates. Missing measurements are not recorded.`
  };
}

export async function generateExcelReportBuffer(type, period = "current") {
  const report = await getReportData(type, period);
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "ZippSalon Founder Command Center";
  workbook.created = new Date();
  const sheet = workbook.addWorksheet("Recorded results");
  sheet.columns = [{
    header: "Metric",
    key: "metric",
    width: 45
  }, {
    header: "Value",
    key: "value",
    width: 25
  }, {
    header: "Period",
    key: "period",
    width: 22
  }, {
    header: "Data status",
    key: "status",
    width: 20
  }];
  for (const row of report.rows) {
    sheet.addRow({
      ...row,
      value: row.value ?? "Not recorded",
      period,
      status: row.value === null ? "Not recorded" : "Recorded"
    });
  }
  sheet.addRow({
    metric: "Window start (IST)",
    value: formatIstIso(report.start)
  });
  sheet.addRow({
    metric: "Window end (IST)",
    value: formatIstIso(report.end)
  });
  sheet.addRow({
    metric: "Calculation note",
    value: report.note
  });
  return workbook.xlsx.writeBuffer();
}

export async function generatePdfReportBuffer(type, period = "current") {
  const report = await getReportData(type, period);
  return new Promise((resolve, reject) => {
    const document = new PDFDocument({
      margin: 50
    });
    const chunks = [];
    document.on("data", chunk => chunks.push(chunk));
    document.on("end", () => resolve(Buffer.concat(chunks)));
    document.on("error", reject);
    document.fontSize(20).text(report.title);
    document.fontSize(10).text(`Period: ${period}`);
    document.text(`${formatIstIso(report.start)} to ${formatIstIso(report.end)}`);
    document.moveDown();
    for (const row of report.rows) {
      // Use INR in the metric label so built-in PDF fonts don't misrender a rupee glyph.
      document.fontSize(11).text(`${row.metric}: ${row.value ?? "Not recorded"}`);
    }
    document.moveDown();
    document.fontSize(9).text(report.note);
    document.end();
  });
}

export async function createReportJob({
  type,
  period = "current",
  format = "pdf",
  requestedBy
}) {
  reportWindow(type, period);
  if (!["pdf", "xlsx"].includes(format)) {
    throw invalidReport("format must be pdf or xlsx");
  }
  const job = await prisma.reportJob.create({
    data: {
      type,
      period,
      format,
      status: "running",
      requestedBy: requestedBy || null
    }
  });
  try {
    // Actually generate the file before reporting success. The download URL is a
    // real route that regenerates recorded results; no nonexistent /downloads file.
    if (format === "xlsx") {
      await generateExcelReportBuffer(type, period);
    } else {
      await generatePdfReportBuffer(type, period);
    }
    const fileUrl = `/api/v1/founder/reports/${type}/download?period=${encodeURIComponent(period)}&format=${format}`;
    return await prisma.reportJob.update({
      where: {
        id: job.id
      },
      data: {
        status: "done",
        fileUrl
      }
    });
  } catch (error) {
    await prisma.reportJob.update({
      where: {
        id: job.id
      },
      data: {
        status: "failed",
        error: error.message
      }
    });
    throw error;
  } finally {
    clearCache("/api/v1/founder/reports");
    clearCache("/founder/reports");
  }
}
