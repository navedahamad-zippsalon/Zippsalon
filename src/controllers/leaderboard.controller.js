
import prisma from "../lib/prisma.js";
import { buildClosureEventFilter } from "../lib/salesAnalytics.js";
import { fail } from "../lib/helpers.js";

// ---------------------------------------------------------------
// SETTINGS
// ---------------------------------------------------------------

const PERIODS = ["today", "7d", "mtd", "qtd"];

// Who appears on the leaderboard. Add or remove roles to suit your company.
const LEADERBOARD_ROLES = [
  "FOUNDER",
  "SALES_HEAD",
  "REGIONAL_SALES_MANAGER",
  "SALES_EXECUTIVE",
  "INSIDE_SALES_EXECUTIVE",
  "BUSINESS_DEVELOPMENT_EXECUTIVE",
  "PARTNER_MANAGER",
];

// "Best conversion" needs at least this many closed deals (won + lost),
// so one lucky deal (1 won, 0 lost = 100%) does not win the card.
const MIN_CLOSED_DEALS_FOR_CONVERSION = 3;

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 50;

const DAY = 24 * 60 * 60 * 1000;

// Day and month boundaries are worked out in this timezone, not the server's.
// 330 minutes = India (UTC+5:30). Change it with APP_UTC_OFFSET_MINUTES in .env.
const configuredOffset = Number(process.env.APP_UTC_OFFSET_MINUTES || 330);
const OFFSET_MINUTES = Number.isFinite(configuredOffset) ? configuredOffset : 330;
const OFFSET_MS = OFFSET_MINUTES * 60 * 1000;

const toNumber = (value) => Number(value ?? 0);
const round1 = (value) => Math.round(value * 10) / 10;
const percentOf = (part, whole) => (whole > 0 ? round1((part / whole) * 100) : 0);
const money = (value) => `₹${Math.round(value).toLocaleString("en-IN")}`;

// What a proposal is really worth: amount minus discount
const netOf = (proposal) => toNumber(proposal.amount) - toNumber(proposal.discount);

// "Wall clock" time in our timezone. Read it with the UTC getters.
const wallClock = (date = new Date()) => new Date(date.getTime() + OFFSET_MS);

// Midnight of a given day in our timezone, as a real moment in time
const startOfWallDay = (year, month, day) =>
  new Date(Date.UTC(year, month, day) - OFFSET_MS);

// Turns ?period=today|7d|mtd|qtd into a start and end moment
const readPeriod = (value) => {
  const period = value || "mtd";

  if (!PERIODS.includes(period)) {
    return { error: `period must be one of: ${PERIODS.join(", ")}` };
  }

  const end = new Date();
  const wall = wallClock(end);
  const year = wall.getUTCFullYear();
  const month = wall.getUTCMonth();
  const day = wall.getUTCDate();

  let start;
  if (period === "today") start = startOfWallDay(year, month, day);
  else if (period === "7d") start = startOfWallDay(year, month, day - 6); // last 7 days, including today
  else if (period === "mtd") start = startOfWallDay(year, month, 1);
  else start = startOfWallDay(year, Math.floor(month / 3) * 3, 1); // quarter to date

  return { period, start, end };
};

// Meeting.date is a date-only column (stored as midnight UTC).
// This gives the first and last DATE inside the period.
const toDateOnlyRange = (start, end) => {
  const first = wallClock(start);
  const last = wallClock(end);
  return {
    firstDate: new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), first.getUTCDate())),
    lastDate: new Date(Date.UTC(last.getUTCFullYear(), last.getUTCMonth(), last.getUTCDate())),
  };
};

// Resolves the effective region filter from request query or user's regional role.
// "all" (or empty for non-RSMs) returns null (nationwide company view).
// RSMs default to their assigned territory unless "all" is explicitly passed.
const resolveRegion = (req) => {
  const queryRegion = req.query?.region !== undefined ? String(req.query.region).trim() : undefined;
  if (queryRegion !== undefined && queryRegion !== "") {
    if (queryRegion.toLowerCase() === "all") return null;
    return queryRegion;
  }
  if (req.user?.role === "REGIONAL_SALES_MANAGER" && req.user?.region) {
    return req.user.region;
  }
  return null;
};

// ---------------------------------------------------------------
// When was a lead won or lost?
// Your Lead table has no "closedAt" column, but every stage move writes a
// timeline entry like "Stage changed from Negotiation to Won". Automatic wins
// from proposal signing use "deal_won"; both event types are included.
// A lead that is still in that stage and was moved there inside the period counts once.
// ---------------------------------------------------------------
const getClosedLeads = async (stageLabel, start, end) => {
  const entries = await prisma.leadTimeline.findMany({
    where: {
      ...buildClosureEventFilter(stageLabel),
      createdAt: { gte: start, lte: end },
      lead: { status: "ACTIVE", stage: { label: stageLabel } },
    },
    select: {
      leadId: true,
      createdAt: true,
      lead: { select: { execId: true, createdAt: true } },
    },
    orderBy: { createdAt: "asc" },
  });

  // If a lead was moved there more than once, keep the latest move
  const byLead = new Map();
  for (const entry of entries) byLead.set(entry.leadId, entry);

  return [...byLead.values()];
};

// ---------------------------------------------------------------
// Builds one row per person. Both endpoints use this.
// ---------------------------------------------------------------
export const buildRows = async (period, start, end, region = null) => {
  const { firstDate, lastDate } = toDateOnlyRange(start, end);

  const userWhere = { isActive: true, role: { in: LEADERBOARD_ROLES } };
  if (region) {
    userWhere.region = region;
  }

  const [users, meetingGroups, wonLeads, lostLeads, signedProposals] = await Promise.all([
    prisma.user.findMany({
      where: userWhere,
      select: { id: true, name: true, role: true },
    }),
    prisma.meeting.groupBy({
      by: ["execId"],
      where: {
        status: "COMPLETED",
        execId: { not: null },
        date: { gte: firstDate, lte: lastDate },
      },
      _count: { _all: true },
    }),
    getClosedLeads("Won", start, end),
    getClosedLeads("Lost", start, end),
    prisma.proposal.findMany({
      where: { status: "SIGNED", signedAt: { gte: start, lte: end } },
      select: {
        amount: true,
        discount: true,
        createdById: true,
        lead: { select: { execId: true } },
      },
    }),
  ]);

  // Add recorded monthly targets inside the reporting window. Missing targets
  // stay unknown; Founder and CRM periods share the same target calculation.
  const quotaByUser = new Map();
  const targetPeriods = ["mtd", "qtd", "month", "quarter", "last-quarter", "ytd", "year"];
  if (prisma.target && targetPeriods.includes(period)) {
    const first = wallClock(start);
    const wall = wallClock(end);
    const year = wall.getUTCFullYear();
    const month = wall.getUTCMonth();
    const firstMonth = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), 1));
    const lastMonth = new Date(Date.UTC(year, month, 1));

    const targets = await prisma.target.findMany({
      where: {
        month: { gte: firstMonth, lte: lastMonth },
        ...(region ? { user: { region } } : {}),
      },
      select: { userId: true, targetAmount: true },
    });

    for (const target of targets) {
      quotaByUser.set(target.userId, (quotaByUser.get(target.userId) ?? 0) + toNumber(target.targetAmount));
    }
  }

  // Start every person at zero
  const rows = new Map(
    users.map((user) => [
      user.id,
      {
        user: { id: user.id, name: user.name, role: user.role },
        meetings: 0,
        deals: 0,
        lostDeals: 0,
        revenue: 0,
        daysToClose: [],
      },
    ]),
  );

  for (const group of meetingGroups) {
    const row = rows.get(group.execId);
    if (row) row.meetings = group._count._all;
  }

  for (const entry of wonLeads) {
    const row = rows.get(entry.lead.execId);
    if (!row) continue;
    row.deals += 1;
    row.daysToClose.push(Math.max(0, (entry.createdAt - entry.lead.createdAt) / DAY));
  }

  for (const entry of lostLeads) {
    const row = rows.get(entry.lead.execId);
    if (row) row.lostDeals += 1;
  }

  // A signed proposal counts for the owner of its lead
  // (or for whoever created the proposal, if the lead has no owner)
  for (const proposal of signedProposals) {
    const row = rows.get(proposal.lead.execId ?? proposal.createdById);
    if (row) row.revenue += netOf(proposal);
  }

  // Final numbers for each person
  return [...rows.values()].map((row) => {
    const quota = quotaByUser.get(row.user.id) ?? null;

    return {
      user: row.user,
      meetings: row.meetings,
      deals: row.deals,
      lostDeals: row.lostDeals,
      revenue: Math.round(row.revenue),
      // conversion = deals won out of all deals closed (won + lost) in the period
      conversion: percentOf(row.deals, row.deals + row.lostDeals),
      avgDaysToClose:
        row.daysToClose.length > 0
          ? round1(row.daysToClose.reduce((sum, days) => sum + days, 0) / row.daysToClose.length)
          : null,
      quota,
      quotaAttainment: quota ? percentOf(row.revenue, quota) : null,
    };
  });
};

// ---------------------------------------------------------------
// 8.1  GET /api/leaderboard?period=mtd&limit=10
// Ranking table. Best first: most revenue, then most deals, then most meetings.
// ---------------------------------------------------------------
export const getLeaderboard = async (req, res, next) => {
  try {
    const { period, start, end, error } = readPeriod(req.query.period);
    if (error) return fail(res, 400, error);

    const region = resolveRegion(req);

    const limit = Math.min(MAX_LIMIT, Math.max(1, Number.parseInt(req.query.limit, 10) || DEFAULT_LIMIT));

    const rows = await buildRows(period, start, end, region);

    const ranked = rows
      .sort(
        (a, b) =>
          b.revenue - a.revenue ||
          b.deals - a.deals ||
          b.meetings - a.meetings ||
          a.user.name.localeCompare(b.user.name),
      )
      .map((row, index) => ({ rank: index + 1, ...row }));

    const me = req.user ? ranked.find((row) => row.user.id === req.user.id) : null;

    return res.status(200).json({
      success: true,
      data: ranked.slice(0, limit),
      meta: {
        period,
        region: region || "all",
        from: start,
        to: end,
        limit,
        total: ranked.length,
        // the person asking, even if they are outside the top "limit"
        myRank: me ? me.rank : null,
      },
    });
  } catch (error) {
    return next(error);
  }
};

// ---------------------------------------------------------------
// 8.2  GET /api/leaderboard/highlights?period=mtd
// 5 cards: top performer, most meetings, highest revenue,
// best conversion, fastest closure.
// A card has user: null when nobody qualifies yet.
// ---------------------------------------------------------------

// Best row by a number. Rows with a value of 0 or less never win,
// unless allowZero is true (a deal closed the same day it was created is 0 days).
const pickBest = (rows, valueOf, { lowestWins = false, allowZero = false } = {}) => {
  const candidates = rows.filter((row) => {
    const value = valueOf(row);
    return value !== null && (allowZero ? value >= 0 : value > 0);
  });

  candidates.sort((a, b) => {
    const diff = lowestWins ? valueOf(a) - valueOf(b) : valueOf(b) - valueOf(a);
    // if there is a tie, the person with more revenue wins
    return diff || b.revenue - a.revenue || a.user.name.localeCompare(b.user.name);
  });

  return candidates[0] ?? null;
};

const highlightCard = (key, label, row, format, valueOf, detailOf) => ({
  key,
  label,
  user: row ? { id: row.user.id, name: row.user.name } : null,
  value: row ? valueOf(row) : null,
  format,
  detail: row ? detailOf(row) : "No data yet for this period",
});

export const getHighlights = async (req, res, next) => {
  try {
    const { period, start, end, error } = readPeriod(req.query.period);
    if (error) return fail(res, 400, error);

    const region = resolveRegion(req);

    const rows = await buildRows(period, start, end, region);

    const plural = (n, one, many) => (n === 1 ? one : many);

    const topPerformer = pickBest(rows, (row) => row.deals);
    const mostMeetings = pickBest(rows, (row) => row.meetings);
    const highestRevenue = pickBest(rows, (row) => row.revenue);
    const bestConversion = pickBest(
      rows,
      (row) => (row.deals + row.lostDeals >= MIN_CLOSED_DEALS_FOR_CONVERSION ? row.conversion : null),
    );
    const fastestClosure = pickBest(rows, (row) => (row.deals > 0 ? row.avgDaysToClose : null), {
      lowestWins: true,
      allowZero: true,
    });

    const data = [
      highlightCard("topPerformer", "Top performer", topPerformer, "number", (r) => r.deals,
        (r) => `${r.deals} deal${plural(r.deals, "", "s")} won, ${money(r.revenue)} signed`),
      highlightCard("mostMeetings", "Most meetings", mostMeetings, "number", (r) => r.meetings,
        (r) => `${r.meetings} meeting${plural(r.meetings, "", "s")} completed`),
      highlightCard("highestRevenue", "Highest revenue", highestRevenue, "currency", (r) => r.revenue,
        (r) => `${r.deals} deal${plural(r.deals, "", "s")} won`),
      highlightCard("bestConversion", "Best conversion", bestConversion, "percent", (r) => r.conversion,
        (r) => `${r.deals} won, ${r.lostDeals} lost`),
      highlightCard("fastestClosure", "Fastest closure", fastestClosure, "days", (r) => r.avgDaysToClose,
        (r) => `${r.avgDaysToClose} days on average from new lead to won`),
    ];

    return res.status(200).json({
      success: true,
      data,
      meta: {
        period,
        region: region || "all",
        from: start,
        to: end,
        minClosedDealsForConversion: MIN_CLOSED_DEALS_FOR_CONVERSION,
      },
    });
  } catch (error) {
    return next(error);
  }
};
