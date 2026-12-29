import prisma from "../lib/prisma.js";
import { getMonthKey, toPlainNumber } from "../lib/date-helpers.js";
import { calendarDate, founderKpi, monthlyWindow } from "../lib/founder-analytics.js";

export async function getProductKpis() {
  const now = new Date();
  const [activeUsers, latestMetric, appBookings] = await Promise.all([prisma.user.count({
    where: {
      isActive: true
    }
  }), prisma.appMetricDaily.findFirst({
    where: {
      date: {
        lte: calendarDate(now)
      }
    },
    orderBy: {
      date: "desc"
    }
  }), prisma.booking.count({
    where: {
      source: "app",
      status: "COMPLETED",
      bookingDate: {
        lte: now
      }
    }
  })]);

  // These are recorded telemetry measurements, not estimates from user counts.
  // Missing telemetry stays unknown; an actual measured zero stays zero.
  const dau = latestMetric?.dau ?? null;
  const mau = latestMetric?.mau ?? null;
  const rating = latestMetric ? toPlainNumber(latestMetric.rating) : null;
  const crashRate = latestMetric ? toPlainNumber(latestMetric.crashRate) : null;
  return [founderKpi({
    key: "active_crm_users",
    label: "Enabled CRM Accounts",
    value: activeUsers
  }), founderKpi({
    key: "dau",
    label: "Daily Active Users (latest recorded)",
    value: dau
  }), founderKpi({
    key: "mau",
    label: "Monthly Active Users (latest recorded)",
    value: mau
  }), founderKpi({
    key: "bookings_via_app",
    label: "Completed App Bookings",
    value: appBookings
  }), founderKpi({
    key: "avg_app_rating",
    label: "App Rating (latest recorded)",
    value: rating,
    unit: "rating"
  }), founderKpi({
    key: "crash_rate",
    label: "Crash Rate",
    value: crashRate,
    unit: "percent",
    higherIsBetter: false
  })];
}

export async function getDauMauTrend(monthsCount = 6) {
  const {
    months,
    end
  } = monthlyWindow(monthsCount);
  // AppMetricDaily.date is date-only: compare UTC calendar dates, not IST instants.
  const start = new Date(`${months[0]}-01T00:00:00Z`);
  const metrics = await prisma.appMetricDaily.findMany({
    where: {
      date: {
        gte: start,
        lte: calendarDate(end)
      }
    },
    orderBy: {
      date: "asc"
    },
    select: {
      date: true,
      dau: true,
      mau: true
    }
  });
  const latestByMonth = new Map();
  for (const metric of metrics) {
    const month = metric.date.toISOString().slice(0, 7);
    // DAU/MAU overlap across days. Adding them would double-count users.
    latestByMonth.set(month, metric);
  }
  return {
    labels: months,
    series: [{
      key: "dau",
      label: "DAU (last recorded day)",
      data: months.map(month => latestByMonth.get(month)?.dau ?? null)
    }, {
      key: "mau",
      label: "MAU (last recorded day)",
      data: months.map(month => latestByMonth.get(month)?.mau ?? null)
    }]
  };
}

export async function getBookingsSplit(monthsCount = 6) {
  const {
    months,
    start,
    end
  } = monthlyWindow(monthsCount);
  const bookings = await prisma.booking.findMany({
    where: {
      status: "COMPLETED",
      bookingDate: {
        gte: start,
        lte: end
      },
      source: {
        in: ["app", "crm"]
      }
    },
    select: {
      bookingDate: true,
      source: true
    }
  });
  const appCounts = new Map(months.map(month => [month, 0]));
  const crmCounts = new Map(months.map(month => [month, 0]));
  for (const booking of bookings) {
    const month = getMonthKey(booking.bookingDate);
    const counts = booking.source === "app" ? appCounts : crmCounts;
    // Each completed booking adds one to its channel in the matching IST month.
    if (counts.has(month)) {
      counts.set(month, counts.get(month) + 1);
    }
  }
  return {
    labels: months,
    series: [{
      key: "app",
      label: "App Bookings",
      data: months.map(month => appCounts.get(month))
    }, {
      key: "crm",
      label: "CRM Walk-in",
      data: months.map(month => crmCounts.get(month))
    }]
  };
}

export async function getEngineeringHealth() {
  const now = new Date();
  const currentMonth = getMonthKey(now);
  const [latestMetric, latestRelease, downloads] = await Promise.all([prisma.appMetricDaily.findFirst({
    where: {
      date: {
        lte: calendarDate(now)
      }
    },
    orderBy: {
      date: "desc"
    }
  }), prisma.release.findFirst({
    where: {
      createdAt: {
        lte: now
      }
    },
    orderBy: {
      createdAt: "desc"
    }
  }), prisma.appMetricDaily.aggregate({
    where: {
      date: {
        gte: new Date(`${currentMonth}-01T00:00:00Z`),
        lte: calendarDate(now)
      }
    },
    _sum: {
      downloads: true
    }
  })]);
  return {
    // The schema has no API health-check measurements; do not invent a percentage.
    apiHealthPct: null,
    uptimePct: latestMetric ? toPlainNumber(latestMetric.apiUptime) : null,
    sprintProgressPct: latestRelease?.sprintProgress ?? null,
    crashRatePct: latestMetric ? toPlainNumber(latestMetric.crashRate) : null,
    release: latestRelease?.version ?? null,
    criticalBugsOpen: latestRelease?.criticalBugs ?? null,
    appRating: latestMetric ? toPlainNumber(latestMetric.rating) : null,
    // Downloads this month = sum of recorded daily downloads, not latest count * 150.
    downloadsMtd: downloads._sum.downloads
  };
}
