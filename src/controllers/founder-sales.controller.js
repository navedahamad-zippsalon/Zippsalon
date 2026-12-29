// Company-wide sales data for the founder dashboard.

import prisma from "../lib/prisma.js";
import { fail, serverError } from "../lib/helpers.js";
import {
  getSalesPeriodRange,
  getMonthWindow,
  monthKey,
} from "../lib/sales-period.js";
import { getSalesCohortReach } from "../services/founder-sales.service.js";
import { buildRows } from "./leaderboard.controller.js";

// Defaults and limits
const DEFAULT_PERIOD = "quarter";

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 50;

const DEFAULT_MONTHS = 6;
const MAX_MONTHS = 12;

// Helpers
const toNumber = (value) => Number(value ?? 0);
const round1 = (value) => Math.round(value * 10) / 10;
const percentOf = (part, whole) => (whole > 0 ? round1((part / whole) * 100) : 0);

// Proposal value after discount.
const netOf = (proposal) => toNumber(proposal.amount) - toNumber(proposal.discount);

const readPeriod = (value) => getSalesPeriodRange(value || DEFAULT_PERIOD);

// Keep query values within the allowed range.
const readNumber = (value, fallback, max) =>
  Math.min(max, Math.max(1, Number.parseInt(value, 10) || fallback));

// GET /api/founder/sales/kpis?period={year}
// KPI cards use the same data as the funnel.
export const getSalesKpis = async (req, res) => {
  try {
    const { period, start, end, error } = readPeriod(req.query.period);
    if (error) return fail(res, 400, error);

    const reach = await getSalesCohortReach(start, end);
    if (reach.error) return fail(res, 422, reach.error);

    const card = (key, label, value) => ({ key, label, value, unit: "count" });

    return res.status(200).json({
      success: true,
      data: [
        card("total_leads", "Total Leads", reach.total),
        card("qualified_leads", "Qualified Leads", reach.qualified),
        card("demos_scheduled", "Demos Scheduled", reach.demo),
        card("in_negotiation", "In Negotiation", reach.negotiation),
        card("won", "Won", reach.won),
        card("lost", "Lost", reach.lost),
      ],
      meta: { period, from: start, to: end },
    });
  } catch (error) {
    return serverError(res, "Founder sales KPIs error", error, "Unable to load sales KPIs");
  }
};

// GET /api/founder/sales/funnel?period=quarter
// pctOfTop is the percentage of all leads created in the period.

export const getSalesFunnel = async (req, res) => {
  try {
    const { period, start, end, error } = readPeriod(req.query.period);
    if (error) return fail(res, 400, error);

    const reach = await getSalesCohortReach(start, end);
    if (reach.error) return fail(res, 422, reach.error);

    const step = (key, label, count) => ({
      key,
      label,
      count,
      pctOfTop: percentOf(count, reach.total),
    });

    return res.status(200).json({
      success: true,
      data: {
        stages: [
          step("leads", "Leads", reach.total),
          step("qualified", "Qualified", reach.qualified),
          step("demo", "Demo", reach.demo),
          step("negotiation", "Negotiation", reach.negotiation),
          step("won", "Won", reach.won),
        ],
      },
      meta: { period, from: start, to: end },
    });
  } catch (error) {
    return serverError(res, "Founder sales funnel error", error, "Unable to load sales funnel");
  }
};

// GET /api/founder/sales/forecast-vs-won?months=6
// Forecast = expected revenue × probability. Closed-won = signed value after discount.
export const getForecastVsWon = async (req, res) => {
  try {
    const months = readNumber(req.query.months, DEFAULT_MONTHS, MAX_MONTHS);
    const { labels, start, end } = getMonthWindow(months);

    const [leads, signedProposals] = await Promise.all([
      prisma.lead.findMany({
        where: {
          status: "ACTIVE",
          expectedCloseDate: { gte: start, lt: end },
          stage: { label: { notIn: ["Lost", "Hold", "Won"] } },
        },
        select: { expectedRevenue: true, probability: true, expectedCloseDate: true },
      }),
      prisma.proposal.findMany({
        where: { status: "SIGNED", signedAt: { gte: start, lt: end, lte: new Date() } },
        select: { signedAt: true, amount: true, discount: true },
      }),
    ]);

    // Start each month at zero.
    const forecastByMonth = new Map(labels.map((label) => [label, 0]));
    const wonByMonth = new Map(labels.map((label) => [label, 0]));

    for (const lead of leads) {
      const key = monthKey(lead.expectedCloseDate);
      if (!forecastByMonth.has(key)) continue;
      forecastByMonth.set(
        key,
        forecastByMonth.get(key) + toNumber(lead.expectedRevenue) * (lead.probability / 100),
      );
    }

    for (const proposal of signedProposals) {
      const key = monthKey(proposal.signedAt);
      if (!wonByMonth.has(key)) continue;
      wonByMonth.set(key, wonByMonth.get(key) + netOf(proposal));
    }

    return res.status(200).json({
      success: true,
      data: {
        labels,
        series: [
          {
            key: "forecast",
            label: "Weighted open pipeline",
            data: labels.map((label) => Math.round(forecastByMonth.get(label))),
          },
          {
            key: "closedWon",
            label: "Closed-Won",
            data: labels.map((label) => Math.round(wonByMonth.get(label))),
          },
        ],
      },
      meta: { months, from: start, to: end },
    });
  } catch (error) {
    return serverError(res, "Founder forecast error", error, "Unable to load forecast");
  }
};

// GET /api/founder/sales/leaderboard?period=quarter&limit=10
// Reuse CRM leaderboard calculations for consistent results.
export const getSalesLeaderboard = async (req, res) => {
  try {
    const { period, start, end, error } = readPeriod(req.query.period);
    if (error) return fail(res, 400, error);

    // Region filtering is not available yet.
    const region = req.query.region;
    if (region !== undefined && region !== "" && region !== "all") {
      return fail(res, 400, "Region filter is not available yet (users do not have a region)");
    }

    const limit = readNumber(req.query.limit, DEFAULT_LIMIT, MAX_LIMIT);

    // buildRows includes its end date; exclude the next period's first moment.
    const rows = await buildRows(period, start, new Date(end.getTime() - 1));

    const ranked = rows
      .sort(
        (a, b) =>
          b.revenue - a.revenue ||
          b.deals - a.deals ||
          b.meetings - a.meetings ||
          a.user.name.localeCompare(b.user.name),
      )
      .map((row, index) => ({
        rank: index + 1,
        userId: row.user.id,
        name: row.user.name,
        region: null,
        dealsWon: row.deals,
        revenue: row.revenue,
        quotaAttainmentPct: row.quotaAttainment,
      }));

    const displayedRows = ranked.slice(0, limit);
    const otherRows = ranked.slice(limit);

    if (otherRows.length > 0) {
      displayedRows.push({
        rank: limit + 1,
        userId: "others",
        name: "Others",
        region: "Other Regions",
        dealsWon: otherRows.reduce((sum, row) => sum + row.dealsWon, 0),
        revenue: otherRows.reduce((sum, row) => sum + row.revenue, 0),
        // A combined target is not supplied for this grouped row.
        quotaAttainmentPct: null,
      });
    }

    const totals = {
      dealsWon: ranked.reduce((sum, row) => sum + row.dealsWon, 0),
      revenue: ranked.reduce((sum, row) => sum + row.revenue, 0),
    };

    return res.status(200).json({
      success: true,
      data: displayedRows,
      meta: { period, from: start, to: end, limit, total: ranked.length, totals },
    });
  } catch (error) {
    return serverError(res, "Founder leaderboard error", error, "Unable to load leaderboard");
  }
};
