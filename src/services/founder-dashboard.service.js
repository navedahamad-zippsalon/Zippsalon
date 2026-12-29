// Service Layer for Founder Dashboard Home (Module 2)
import prisma from "../lib/prisma.js";
import { LIVE_SALON_WHERE } from "../lib/onboarding.js";
import { formatIstIso, getMonthKey, toPlainNumber } from "../lib/date-helpers.js";
import { founderKpi as buildKpi, founderRange as istRange, monthlyWindow, percentage, roundMoney, requireCount } from "../lib/founder-analytics.js";
import { getSalesCohortReach } from "./founder-sales.service.js";
import { getRunwayProjection } from "./founder-finance.service.js";

/**
 * 2.2 Dashboard KPIs (18 cards in 3 groups: today, growth, platform)
 */

export async function getDashboardKpis(range = "today") {
  const {
    start,
    end,
    prevStart,
    prevEnd
  } = istRange(range);
  const now = new Date();
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 86400 * 1000);

  // -------------------------------------------------------------
  // GROUP 1: TODAY (Range-sensitive: today, 7d, 30d, qtd)
  // -------------------------------------------------------------

  // 1. Revenue in range vs previous range
  const [revCurr, revPrev] = await Promise.all([prisma.revenueEvent.aggregate({
    _sum: {
      amount: true
    },
    where: {
      capturedAt: {
        gte: start,
        lte: end
      }
    }
  }), prisma.revenueEvent.aggregate({
    _sum: {
      amount: true
    },
    where: {
      capturedAt: {
        gte: prevStart,
        lte: prevEnd
      }
    }
  })]);
  const revenueVal = toPlainNumber(revCurr._sum.amount);
  const revenuePrev = toPlainNumber(revPrev._sum.amount);

  // 2. Bookings in range vs prev
  const [bCurr, bPrev] = await Promise.all([prisma.booking.count({
    where: {
      status: "COMPLETED",
      bookingDate: {
        gte: start,
        lte: end
      }
    }
  }), prisma.booking.count({
    where: {
      status: "COMPLETED",
      bookingDate: {
        gte: prevStart,
        lte: prevEnd
      }
    }
  })]);

  // 3. GMV in range vs prev
  const [gmvCurr, gmvPrev] = await Promise.all([prisma.booking.aggregate({
    _sum: {
      amount: true
    },
    where: {
      status: "COMPLETED",
      bookingDate: {
        gte: start,
        lte: end
      }
    }
  }), prisma.booking.aggregate({
    _sum: {
      amount: true
    },
    where: {
      status: "COMPLETED",
      bookingDate: {
        gte: prevStart,
        lte: prevEnd
      }
    }
  })]);
  const gmvVal = toPlainNumber(gmvCurr._sum.amount);
  const gmvPrevVal = toPlainNumber(gmvPrev._sum.amount);

  // 4. New Salons Live in range vs prev
  const [newSalonsCurr, newSalonsPrev] = await Promise.all([prisma.salon.count({
    where: {
      goLiveAt: {
        gte: start,
        lte: end
      }
    }
  }), prisma.salon.count({
    where: {
      goLiveAt: {
        gte: prevStart,
        lte: prevEnd
      }
    }
  })]);

  // 5. New Customers in range vs prev
  const [newCustCurr, newCustPrev] = await Promise.all([prisma.customer.count({
    where: {
      firstBookingAt: {
        gte: start,
        lte: end
      }
    }
  }), prisma.customer.count({
    where: {
      firstBookingAt: {
        gte: prevStart,
        lte: prevEnd
      }
    }
  })]);

  // 6. Renewals in range vs prev
  const [renewCurr, renewPrev] = await Promise.all([prisma.subscription.count({
    where: {
      status: "ACTIVE",
      renewsAt: {
        gte: start,
        lte: end
      }
    }
  }), prisma.subscription.count({
    where: {
      status: "ACTIVE",
      renewsAt: {
        gte: prevStart,
        lte: prevEnd
      }
    }
  })]);

  // -------------------------------------------------------------
  // GROUP 2: GROWTH (Point-in-time snapshot, ignores range)
  // -------------------------------------------------------------

  // 1. MRR: Sum of monthly-normalized value of active subscriptions
  const activeSubs = await prisma.subscription.findMany({
    where: {
      status: "ACTIVE",
      startedAt: {
        lte: now
      }
    },
    select: {
      amount: true,
      interval: true
    }
  });
  let mrrVal = 0;
  for (const s of activeSubs) {
    const amt = toPlainNumber(s.amount);
    mrrVal += s.interval === "ANNUAL" ? amt / 12 : amt;
  }
  mrrVal = Math.round(mrrVal);
  const arrVal = mrrVal * 12;

  // Use the same completed-month cash-flow history as the Finance projection.
  const cashProjection = await getRunwayProjection("base", 1);
  const cashInBank = cashProjection.startingCash;
  let burnRate = null;
  let runwayMonths = null;
  if (cashProjection.averageMonthlyOutflow !== undefined) {
    // Burn is net monthly cash leaving the bank, never a fabricated fixed expense.
    burnRate = roundMoney(Math.max(0, cashProjection.averageMonthlyOutflow - cashProjection.averageMonthlyInflow));
    if (burnRate > 0 && cashInBank !== null) {
      // Runway = recorded cash / observed monthly burn; no burn means no finite estimate.
      runwayMonths = Math.round(Math.max(0, cashInBank) / burnRate * 10) / 10;
    }
  }

  // 3. Outstanding Payments: all issued unpaid invoices, including those not yet due
  const outstandingInvoices = await prisma.invoice.aggregate({
    _sum: {
      amount: true
    },
    where: {
      status: {
        in: ["pending", "overdue"]
      },
      issuedAt: {
        lte: now
      }
    }
  });
  const outstandingPayments = toPlainNumber(outstandingInvoices._sum.amount);

  // -------------------------------------------------------------
  // GROUP 3: PLATFORM (Operational health & retention)
  // -------------------------------------------------------------

  // 1. Active vs Inactive Salons
  // Active = live AND >= 1 booking in last 30d; Inactive = live AND 0
  const liveSalons = await prisma.salon.findMany({
    where: LIVE_SALON_WHERE,
    select: {
      id: true,
      bookings: {
        where: {
          bookingDate: {
            gte: thirtyDaysAgo,
            lte: now
          },
          status: "COMPLETED"
        },
        select: {
          id: true
        },
        take: 1
      }
    }
  });
  const activeSalonsCount = liveSalons.filter(s => s.bookings.length > 0).length;
  const inactiveSalonsCount = liveSalons.length - activeSalonsCount;

  // 2. Pending Go Live (QC Pending or waiting to go live)
  const pendingGoLiveCount = await prisma.salon.count({
    where: {
      onboardingStage: {
        in: ["QC_PENDING", "GO_LIVE"]
      },
      goLiveAt: null
    }
  });

  // 3. Trial Users
  const trialUsersCount = await prisma.subscription.count({
    where: {
      status: "TRIAL"
    }
  });

  // 4. Conversion Rate: Trials converted / trials ended in range * 100
  const trialsEnded = await prisma.subscription.count({
    where: {
      trialEndsAt: {
        gte: start,
        lte: end
      }
    }
  });
  const trialsConverted = await prisma.subscription.count({
    where: {
      trialEndsAt: {
        gte: start,
        lte: end
      },
      convertedAt: {
        not: null,
        lte: end
      }
    }
  });
  const conversionRate = percentage(trialsConverted, trialsEnded);

  // 5. Customer Retention Rate: Salons active at month start still active at end
  // Retention = previous 30-day customers who booked again in the latest 30 days.
  const sixtyDaysAgo = new Date(now.getTime() - 60 * 86400000);
  const customerBookings = await prisma.booking.findMany({
    where: {
      status: "COMPLETED",
      customerId: {
        not: null
      },
      bookingDate: {
        gte: sixtyDaysAgo,
        lte: now
      }
    },
    select: {
      customerId: true,
      bookingDate: true
    }
  });
  const previousCustomers = new Set();
  const currentCustomers = new Set();
  for (const booking of customerBookings) {
    if (booking.bookingDate < thirtyDaysAgo) {
      previousCustomers.add(booking.customerId);
    } else {
      currentCustomers.add(booking.customerId);
    }
  }
  let retainedCustomers = 0;
  for (const customer of previousCustomers) {
    if (currentCustomers.has(customer)) {
      retainedCustomers++;
    }
  }
  const customerRetention = percentage(retainedCustomers, previousCustomers.size);
  return {
    today: [buildKpi({
      key: "revenue_today",
      label: "Today's Revenue",
      value: revenueVal,
      unit: "INR",
      prev: revenuePrev
    }), buildKpi({
      key: "bookings_today",
      label: "Bookings",
      value: bCurr,
      unit: "count",
      prev: bPrev
    }), buildKpi({
      key: "gmv_today",
      label: "Today's GMV",
      value: gmvVal,
      unit: "INR",
      prev: gmvPrevVal
    }), buildKpi({
      key: "new_salons_today",
      label: "New Salons",
      value: newSalonsCurr,
      unit: "count",
      prev: newSalonsPrev
    }), buildKpi({
      key: "new_customers_today",
      label: "New Customers",
      value: newCustCurr,
      unit: "count",
      prev: newCustPrev
    }), buildKpi({
      key: "renewals_today",
      label: "Renewals Due",
      value: renewCurr,
      unit: "count",
      prev: renewPrev
    })],
    growth: [buildKpi({
      key: "mrr",
      label: "Monthly Recurring Revenue",
      value: mrrVal,
      unit: "INR"
    }), buildKpi({
      key: "arr",
      label: "Annual Recurring Revenue",
      value: arrVal,
      unit: "INR"
    }), buildKpi({
      key: "burn_rate",
      label: "Monthly Burn Rate",
      value: burnRate,
      unit: "INR",
      higherIsBetter: false
    }), buildKpi({
      key: "cash_in_bank",
      label: "Cash in Bank",
      value: cashInBank,
      unit: "INR"
    }), buildKpi({
      key: "cash_runway_months",
      label: "Cash Runway",
      value: runwayMonths,
      unit: "months"
    }), buildKpi({
      key: "outstanding_payments",
      label: "Outstanding Payments",
      value: outstandingPayments,
      unit: "INR",
      higherIsBetter: false
    })],
    platform: [buildKpi({
      key: "active_salons",
      label: "Active Salons",
      value: activeSalonsCount,
      unit: "count"
    }), buildKpi({
      key: "inactive_salons",
      label: "Inactive Salons",
      value: inactiveSalonsCount,
      unit: "count",
      higherIsBetter: false
    }), buildKpi({
      key: "pending_go_live",
      label: "Pending Go Live",
      value: pendingGoLiveCount,
      unit: "count"
    }), buildKpi({
      key: "trial_users",
      label: "Trial Users",
      value: trialUsersCount,
      unit: "count"
    }), buildKpi({
      key: "conversion_rate",
      label: "Trial Conversion",
      value: conversionRate,
      unit: "percent"
    }), buildKpi({
      key: "customer_retention",
      label: "Repeat Customer Retention (30d)",
      value: customerRetention,
      unit: "percent"
    })]
  };
}

/**
 * 2.3 Revenue vs Target Chart
 */

export async function getRevenueVsTarget(monthsCount = 6) {
  const {
    months,
    start,
    end
  } = monthlyWindow(monthsCount);
  const [events, targets] = await Promise.all([prisma.revenueEvent.findMany({
    where: {
      capturedAt: {
        gte: start,
        lte: end
      }
    },
    select: {
      capturedAt: true,
      amount: true
    }
  }), prisma.revenueTarget.findMany({
    where: {
      month: {
        in: months
      }
    }
  })]);
  const actualByMonth = new Map(months.map(month => [month, 0]));
  for (const event of events) {
    const month = getMonthKey(event.capturedAt);
    // Actual monthly revenue = sum of recorded revenue events, as in Finance.
    if (actualByMonth.has(month)) {
      actualByMonth.set(month, actualByMonth.get(month) + toPlainNumber(event.amount));
    }
  }
  const targetByMonth = new Map(targets.map(target => [target.month, toPlainNumber(target.targetAmount)]));
  const actualData = months.map(month => roundMoney(actualByMonth.get(month)));
  const targetData = months.map(month => targetByMonth.get(month) ?? null);
  const latest = actualData[actualData.length - 1];
  const previous = actualData[actualData.length - 2];
  // Growth relative to zero or an absent previous month is undefined.
  let deltaPct = null;
  if (previous !== undefined && previous !== 0) {
    deltaPct = percentage(latest - previous, Math.abs(previous));
  }
  return {
    labels: months,
    series: [{
      key: "actual",
      label: "Actual",
      data: actualData
    }, {
      key: "target",
      label: "Target",
      data: targetData
    }],
    headline: {
      value: latest,
      deltaPct,
      vs: "previous month"
    }
  };
}

/**
 * 2.4 MRR Trend
 */

export async function getMrrTrend(monthsCount = 6) {
  const {
    months
  } = monthlyWindow(monthsCount);
  const snapshots = await prisma.metricSnapshot.findMany({
    where: {
      metricKey: "mrr"
    },
    orderBy: {
      date: "asc"
    }
  });
  const mrrMap = new Map();
  for (const s of snapshots) {
    const key = getMonthKey(s.date);
    mrrMap.set(key, toPlainNumber(s.value));
  }
  const data = months.map(month => mrrMap.get(month) ?? null);
  return {
    labels: months,
    series: [{
      key: "mrr",
      label: "MRR",
      data
    }]
  };
}

/**
 * 2.5 Growth Trend (Salons vs Customers)
 */

export async function getGrowthTrend(monthsCount = 6) {
  const {
    months
  } = monthlyWindow(monthsCount);
  const [salonSnaps, custSnaps] = await Promise.all([prisma.metricSnapshot.findMany({
    where: {
      metricKey: "active_salons"
    },
    orderBy: {
      date: "asc"
    }
  }), prisma.metricSnapshot.findMany({
    where: {
      metricKey: "customers"
    },
    orderBy: {
      date: "asc"
    }
  })]);
  const salonMap = new Map();
  for (const s of salonSnaps) {
    const key = getMonthKey(s.date);
    salonMap.set(key, toPlainNumber(s.value));
  }
  const custMap = new Map();
  for (const s of custSnaps) {
    const key = getMonthKey(s.date);
    custMap.set(key, toPlainNumber(s.value));
  }
  const salonData = months.map(month => salonMap.get(month) ?? null);
  const custData = months.map(month => custMap.get(month) ?? null);
  return {
    labels: months,
    series: [{
      key: "salons",
      label: "Salons",
      data: salonData
    }, {
      key: "customers",
      label: "Customers",
      data: custData
    }]
  };
}

/**
 * 2.6 Revenue Mix (percentages sum to 100)
 */

export async function getRevenueMix(range = "30d") {
  const {
    start,
    end
  } = istRange(range);
  const events = await prisma.revenueEvent.groupBy({
    by: ["line"],
    _sum: {
      amount: true
    },
    where: {
      capturedAt: {
        gte: start,
        lte: end
      }
    }
  });
  const totals = {
    subscription: 0,
    marketplace: 0,
    gateway: 0,
    app: 0
  };
  for (const e of events) {
    // Preserve additional recorded business lines rather than silently dropping revenue.
    totals[e.line] = (totals[e.line] ?? 0) + toPlainNumber(e._sum.amount);
  }
  const totalRev = Object.values(totals).reduce((a, b) => a + b, 0);
  const items = [{
    key: "subscription",
    label: "Staff Subscription",
    amount: totals.subscription,
    pct: percentage(totals.subscription, totalRev)
  }, {
    key: "marketplace",
    label: "Marketplace",
    amount: totals.marketplace,
    pct: percentage(totals.marketplace, totalRev)
  }, {
    key: "gateway",
    label: "Payment Gateway",
    amount: totals.gateway,
    pct: percentage(totals.gateway, totalRev)
  }, {
    key: "app",
    label: "Consumer App",
    amount: totals.app,
    pct: percentage(totals.app, totalRev)
  }];
  const knownLines = new Set(items.map(item => item.key));
  for (const [line, amount] of Object.entries(totals)) {
    if (!knownLines.has(line)) {
      items.push({
        key: line,
        label: line,
        amount,
        pct: percentage(amount, totalRev)
      });
    }
  }

  // Adjust rounding so percentages sum strictly to 100
  const sumPct = items.reduce((s, item) => s + item.pct, 0);
  if (totalRev > 0 && items.length > 0 && sumPct !== 100) {
    const largest = items.reduce((best, item) => item.amount > best.amount ? item : best);
    largest.pct = Math.round((largest.pct + (100 - sumPct)) * 10) / 10;
  }
  return {
    items
  };
}

/**
 * 2.7 Quarterly Funnel (Cumulative "ever-reached" with running min())
 */

export async function getQuarterlyFunnel(range = "qtd") {
  const {
    start,
    end
  } = istRange(range);
  // Reuse Sales cohort progress so the same leads do not produce conflicting funnels.
  const reach = await getSalesCohortReach(start, new Date(end.getTime() + 1));
  if (reach.error) {
    throw Object.assign(new Error(reach.error), {
      status: 422
    });
  }
  function stage(key, label, count) {
    return {
      key,
      label,
      count,
      pctOfTop: percentage(count, reach.total)
    };
  }
  return {
    stages: [stage("leads", "Leads", reach.total), stage("qualified", "Qualified", reach.qualified), stage("demo", "Demo Scheduled", reach.demo), stage("negotiation", "In Negotiation", reach.negotiation), stage("won", "Won", reach.won)]
  };
}

/**
 * 2.8 Renewal Forecast (0-30, 31-60, 61-90 days)
 */

export async function getRenewalForecast(days = 90) {
  requireCount(days, "days", 365);
  const now = new Date();
  const horizon = new Date(now.getTime() + days * 86400000);
  const subscriptions = await prisma.subscription.findMany({
    where: {
      status: "ACTIVE",
      startedAt: {
        lte: now
      },
      renewsAt: {
        gte: now,
        lte: horizon
      }
    },
    select: {
      renewsAt: true,
      amount: true
    }
  });
  const buckets = [];
  for (let firstDay = 0; firstDay < days; firstDay += 30) {
    const lastDay = Math.min(firstDay + 30, days);
    const labelStart = firstDay === 0 ? 0 : firstDay + 1;
    let count = 0;
    let value = 0;
    for (const subscription of subscriptions) {
      const daysUntilRenewal = (subscription.renewsAt.getTime() - now.getTime()) / 86400000;
      // Boundaries do not overlap: day 30 belongs only to the first bucket.
      const afterStart = firstDay === 0 ? daysUntilRenewal >= 0 : daysUntilRenewal > firstDay;
      if (afterStart && daysUntilRenewal <= lastDay) {
        count++;
        value += toPlainNumber(subscription.amount);
      }
    }
    buckets.push({
      bucket: `${labelStart}-${lastDay} days`,
      count,
      value: roundMoney(value)
    });
  }
  return buckets;
}

/**
 * 2.9 Insights (Rule-based from actual DB data, zero browser AI keys)
 */

export async function getInsights(limit = 5) {
  requireCount(limit, "limit", 50);
  const {
    start,
    end
  } = istRange("30d");
  const [revenue, unpaid, liveSalons] = await Promise.all([prisma.revenueEvent.aggregate({
    where: {
      capturedAt: {
        gte: start,
        lte: end
      }
    },
    _sum: {
      amount: true
    }
  }), prisma.invoice.aggregate({
    where: {
      status: {
        in: ["pending", "overdue"]
      },
      issuedAt: {
        lte: end
      }
    },
    _sum: {
      amount: true
    },
    _count: {
      id: true
    }
  }), prisma.salon.count({
    where: LIVE_SALON_WHERE
  })]);
  // Each statement reports a queried fact. Do not claim growth, stability or causes
  // that have not been measured by these queries.
  return [{
    id: "recorded-revenue",
    title: "Revenue in the last 30 days",
    detail: `Recorded revenue: INR ${roundMoney(toPlainNumber(revenue._sum.amount)).toLocaleString("en-IN")}.`,
    impact: "neutral"
  }, {
    id: "outstanding-invoices",
    title: "Outstanding invoices",
    detail: `${unpaid._count.id} unpaid invoices total INR ${roundMoney(toPlainNumber(unpaid._sum.amount)).toLocaleString("en-IN")}.`,
    impact: unpaid._count.id > 0 ? "warning" : "neutral"
  }, {
    id: "live-network",
    title: "Live salon network",
    detail: `${liveSalons} salons are currently live.`,
    impact: "neutral"
  }].slice(0, limit);
}

/**
 * 2.10 Alerts (Critical, warning, info)
 */

export async function getAlerts(status = "open") {
  const alerts = await prisma.alert.findMany({
    where: status ? {
      status
    } : {},
    orderBy: {
      createdAt: "desc"
    },
    take: 10
  });
  const unreadCount = alerts.filter(a => a.status === "open").length;
  return {
    alerts: alerts.map(a => ({
      id: a.id,
      severity: a.severity,
      source: a.source,
      title: a.title,
      subtitle: a.subtitle,
      createdAt: formatIstIso(a.createdAt),
      link: a.link
    })),
    meta: {
      newCount: unreadCount
    }
  };
}

/**
 * Sidebar Badges (Acquisition Go Live Pending, CS Escalations)
 */

export async function getSidebarBadges() {
  const [acqBadge, csBadge] = await Promise.all([prisma.salon.count({
    where: {
      onboardingStage: "QC_PENDING"
    }
  }), prisma.ticket.count({
    where: {
      escalated: true,
      status: "OPEN"
    }
  })]);
  return {
    acquisition: acqBadge,
    cs: csBadge
  };
}

/**
 * 2.1 Full Dashboard Summary (single round trip for first paint)
 */

export async function getDashboardSummary(range = "today") {
  const [kpis, badges, insights, alertsObj] = await Promise.all([getDashboardKpis(range), getSidebarBadges(), getInsights(5), getAlerts("open")]);
  return {
    kpis,
    badges,
    insights,
    alerts: alertsObj.alerts,
    meta: {
      newAlertsCount: alertsObj.meta.newCount,
      range
    }
  };
}
