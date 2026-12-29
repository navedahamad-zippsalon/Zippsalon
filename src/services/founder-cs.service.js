// Service Layer for Customer Success & Salon Health Scores (Module 5)
import prisma from "../lib/prisma.js";
import { LIVE_SALON_WHERE } from "../lib/onboarding.js";
import { getMonthKey, toPlainNumber } from "../lib/date-helpers.js";
import { HEALTH_CONFIG } from "../config/founder.config.js";
import { founderKpi as buildKpi, calculateNps, monthlyWindow, requireCount } from "../lib/founder-analytics.js";

/**
 * Calculates composite Health Score (0-100) for a given salon according to spec:
 * Health = 0.35 booking + 0.25 feature + 0.20 support + 0.10 nps + 0.10 payment
 */

export async function calculateSalonHealthScore(salonId) {
  const now = new Date();
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 86400 * 1000);
  const sixtyDaysAgo = new Date(now.getTime() - 60 * 86400 * 1000);

  // 1. booking: min(100, last30 / prev30 * 100) (if prev30 = 0, use 100 when last30 > 0, else 0)
  const [last30Bookings, prev30Bookings] = await Promise.all([prisma.booking.count({
    where: {
      salonId,
      status: "COMPLETED",
      bookingDate: {
        gte: thirtyDaysAgo,
        lte: now
      }
    }
  }), prisma.booking.count({
    where: {
      salonId,
      status: "COMPLETED",
      bookingDate: {
        gte: sixtyDaysAgo,
        lt: thirtyDaysAgo
      }
    }
  })]);
  let bookingScore = 0;
  if (prev30Bookings === 0) {
    bookingScore = last30Bookings > 0 ? 100 : 0;
  } else {
    bookingScore = Math.min(100, Math.round(last30Bookings / prev30Bookings * 100));
  }

  // 2. feature: days with >= 1 booking in last 30 / 30 * 100 (proxy for now)
  const bookingsIn30 = await prisma.booking.findMany({
    where: {
      salonId,
      status: "COMPLETED",
      bookingDate: {
        gte: thirtyDaysAgo,
        lte: now
      }
    },
    select: {
      bookingDate: true
    }
  });
  const uniqueActiveDays = new Set(bookingsIn30.map(b => new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata"
  }).format(b.bookingDate))).size;
  const featureScore = Math.min(100, Math.round(uniqueActiveDays / 30 * 100));

  // 3. support: max(0, 100 - 20 * openCriticalTickets - 30 * escalations)
  const tickets = await prisma.ticket.findMany({
    where: {
      salonId,
      status: {
        in: ["OPEN", "IN_PROGRESS"]
      }
    },
    select: {
      priority: true,
      escalated: true
    }
  });
  const openCritical = tickets.filter(t => t.priority === "HIGH").length;
  const escalations = tickets.filter(t => t.escalated).length;
  const supportScore = Math.max(0, 100 - 20 * openCritical - 30 * escalations);

  // 4. Satisfaction factor = latest recorded survey score / 10 * 100.
  // Missing surveys remain unknown; they must not become an invented score of 50.
  const latestNps = await prisma.npsResponse.findFirst({
    where: {
      salonId,
      createdAt: {
        lte: now
      }
    },
    orderBy: {
      createdAt: "desc"
    },
    select: {
      score: true
    }
  });
  const npsScore = latestNps ? Math.min(100, Math.max(0, latestNps.score * 10)) : null;

  // 5. payment: 100 if on time, falling linearly to 0 at 15+ days overdue
  const overdueInvoice = await prisma.invoice.findFirst({
    where: {
      salonId,
      status: {
        in: ["pending", "overdue"]
      },
      dueDate: {
        lt: now
      }
    },
    orderBy: {
      dueDate: "asc"
    }
  });
  let paymentScore = 100;
  if (overdueInvoice) {
    const daysOverdue = Math.max(0, Math.floor((now.getTime() - overdueInvoice.dueDate.getTime()) / 86400000));
    if (daysOverdue >= 15) {
      paymentScore = 0;
    } else {
      paymentScore = Math.round(100 - daysOverdue / 15 * 100);
    }
  }

  // Composite calculation
  const {
    weights
  } = HEALTH_CONFIG;
  // When satisfaction is unavailable, divide by the remaining known weights.
  // This preserves a 0-100 scale without pretending a survey was received.
  const availableWeight = npsScore === null ? 1 - weights.nps : 1;
  const compositeScore = Math.round((weights.booking * bookingScore + weights.feature * featureScore + weights.support * supportScore + weights.nps * (npsScore ?? 0) + weights.payment * paymentScore) / availableWeight * 10) / 10;
  return {
    score: compositeScore,
    factors: {
      booking: bookingScore,
      feature: featureScore,
      support: supportScore,
      nps: npsScore,
      payment: paymentScore
    }
  };
}

/**
 * Runs nightly health score recalculation across all live salons
 */

export async function runNightlyHealthJob() {
  const salons = await prisma.salon.findMany({
    where: LIVE_SALON_WHERE,
    select: {
      id: true
    }
  });
  let computed = 0;
  for (const s of salons) {
    const {
      score,
      factors
    } = await calculateSalonHealthScore(s.id);
    await prisma.healthScore.create({
      data: {
        salonId: s.id,
        score,
        factors
      }
    });
    computed++;
  }
  return {
    success: true,
    count: computed
  };
}

/**
 * 5.1 GET /founder/cs/kpis
 * NPS, Support Tickets Open, Escalations, Training Pending, Low Health Accounts, Renewals Due (30d)
 */

export async function getCsKpis() {
  const now = new Date();
  const d30 = new Date(now.getTime() + 30 * 86400 * 1000);
  const [npsResponses, openTickets, escalations, trainingPending, healthScores, renewalsDue] = await Promise.all([prisma.npsResponse.findMany({
    where: {
      createdAt: {
        lte: now
      }
    },
    select: {
      score: true
    }
  }), prisma.ticket.count({
    where: {
      status: {
        in: ["OPEN", "IN_PROGRESS"]
      }
    }
  }), prisma.ticket.count({
    where: {
      escalated: true,
      status: {
        in: ["OPEN", "IN_PROGRESS"]
      }
    }
  }), prisma.trainingRequest.count({
    where: {
      status: "PENDING"
    }
  }), prisma.healthScore.findMany({
    distinct: ["salonId"],
    orderBy: {
      computedAt: "desc"
    },
    where: {
      salon: LIVE_SALON_WHERE,
      computedAt: {
        lte: now
      }
    }
  }), prisma.subscription.count({
    where: {
      status: "ACTIVE",
      renewsAt: {
        gte: now,
        lte: d30
      }
    }
  })]);
  const nps = calculateNps(npsResponses);
  // Filter AFTER selecting each salon's latest score, so an old low score cannot
  // keep a recovered account on the low-health list.
  const lowHealth = healthScores.filter(row => toPlainNumber(row.score) < HEALTH_CONFIG.threshold);
  return [buildKpi({
    key: "nps",
    label: "NPS",
    value: nps,
    unit: "count"
  }), buildKpi({
    key: "support_tickets_open",
    label: "Open Tickets",
    value: openTickets,
    unit: "count",
    higherIsBetter: false
  }), buildKpi({
    key: "escalations",
    label: "Escalations",
    value: escalations,
    unit: "count",
    higherIsBetter: false
  }), buildKpi({
    key: "training_pending",
    label: "Training Pending",
    value: trainingPending,
    unit: "count",
    higherIsBetter: false
  }), buildKpi({
    key: "low_health_accounts",
    label: "Low Health Accounts",
    value: lowHealth.length,
    unit: "count",
    higherIsBetter: false
  }), buildKpi({
    key: "renewals_due_30d",
    label: "Renewals (30d)",
    value: renewalsDue,
    unit: "count"
  })];
}

/**
 * 5.2 GET /founder/cs/nps-trend
 */

export async function getNpsTrend(monthsCount = 6) {
  const {
    months,
    start,
    end
  } = monthlyWindow(monthsCount);
  const responses = await prisma.npsResponse.findMany({
    where: {
      createdAt: {
        gte: start,
        lte: end
      }
    },
    select: {
      createdAt: true,
      score: true
    }
  });
  const responsesByMonth = new Map(months.map(month => [month, []]));
  for (const response of responses) {
    const month = getMonthKey(response.createdAt);
    if (responsesByMonth.has(month)) {
      responsesByMonth.get(month).push(response);
    }
  }
  // No responses in a month produces a gap, not an invented satisfaction rating.
  const data = months.map(month => calculateNps(responsesByMonth.get(month)));
  return {
    labels: months,
    series: [{
      key: "nps",
      label: "NPS",
      data
    }]
  };
}

/**
 * 5.3 GET /founder/cs/tickets-trend
 */

export async function getTicketsTrend(monthsCount = 6) {
  const {
    months,
    start,
    end
  } = monthlyWindow(monthsCount);
  const tickets = await prisma.ticket.findMany({
    where: {
      openedAt: {
        gte: start,
        lte: end
      }
    },
    select: {
      openedAt: true,
      slaDueAt: true,
      resolvedAt: true
    }
  });
  const volumeByMonth = new Map(months.map(month => [month, 0]));
  const breachesByMonth = new Map(months.map(month => [month, 0]));
  for (const ticket of tickets) {
    const month = getMonthKey(ticket.openedAt);
    if (!volumeByMonth.has(month)) {
      continue;
    }
    // Ticket volume counts each opened ticket once in its opening month.
    volumeByMonth.set(month, volumeByMonth.get(month) + 1);
    // A breach means resolved after its deadline, or still unresolved after it.
    const resolutionTime = ticket.resolvedAt ?? end;
    if (ticket.slaDueAt && resolutionTime > ticket.slaDueAt) {
      breachesByMonth.set(month, breachesByMonth.get(month) + 1);
    }
  }
  return {
    labels: months,
    series: [{
      key: "volume",
      label: "Tickets opened",
      data: months.map(month => volumeByMonth.get(month))
    }, {
      key: "breaches",
      label: "SLA breaches (opened cohort)",
      data: months.map(month => breachesByMonth.get(month))
    }]
  };
}

/**
 * 5.4 GET /founder/cs/low-health-accounts (Score below 55)
 * Row: { salonId, name, city, healthScore, nps, renewalInDays, action }
 */

export async function getLowHealthAccounts(threshold = HEALTH_CONFIG.threshold, limit = 20) {
  requireCount(limit, "limit", 100);
  if (!Number.isFinite(threshold) || threshold < 0 || threshold > 100) {
    throw Object.assign(new Error("threshold must be between 0 and 100"), {
      status: 400
    });
  }
  const now = new Date();
  const latestScores = await prisma.healthScore.findMany({
    distinct: ["salonId"],
    orderBy: {
      computedAt: "desc"
    },
    where: {
      salon: LIVE_SALON_WHERE,
      computedAt: {
        lte: now
      }
    },
    include: {
      salon: {
        include: {
          subscriptions: {
            where: {
              status: "ACTIVE",
              startedAt: {
                lte: now
              }
            },
            orderBy: {
              renewsAt: "asc"
            },
            take: 1
          },
          npsResponses: {
            where: {
              createdAt: {
                lte: now
              }
            },
            orderBy: {
              createdAt: "desc"
            },
            take: 1
          }
        }
      }
    }
  });
  const lowScores = latestScores.filter(row => toPlainNumber(row.score) < threshold);
  lowScores.sort((a, b) => toPlainNumber(a.score) - toPlainNumber(b.score));
  return lowScores.slice(0, limit).map(h => {
    const sub = h.salon.subscriptions[0];
    const nps = h.salon.npsResponses[0];
    let renewalInDays = null;
    if (sub && sub.renewsAt) {
      renewalInDays = Math.max(0, Math.floor((sub.renewsAt.getTime() - now.getTime()) / 86400000));
    }
    return {
      salonId: h.salonId,
      name: h.salon.name,
      city: h.salon.city,
      healthScore: toPlainNumber(h.score),
      nps: nps ? nps.score : null,
      renewalInDays,
      action: "Needs outreach"
    };
  });
}
