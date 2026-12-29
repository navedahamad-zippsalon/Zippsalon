// Dashboard controller
import prisma from "../lib/prisma.js";
import { fail } from "../lib/helpers.js";
import { buildLeadScope, buildTargetScope } from "../lib/dataIsolation.js";
import { buildClosureEventFilter, buildActiveTaskScope } from "../lib/salesAnalytics.js";

// SETTINGS

const RANGES = ["today", "7d", "mtd", "qtd"];

// A lead is "open" while it is still being worked on
const OPEN_STAGES = { label: { notIn: ["Won", "Lost", "Hold"] } };

// Proposals that were sent and are waiting for the salon to sign
const AWAITING_STATUSES = ["SENT", "VIEWED", "NEGOTIATION"];

// The 6 steps of the funnel, in order. Names must match your stage masters.
const FUNNEL_STAGES = [
    "New Lead",
    "Qualified",
    "Meeting Completed",
    "Demo Completed",
    "Proposal Shared",
    "Won",
];

const DAY = 24 * 60 * 60 * 1000;

// Day and month boundaries ("today", "this month") are worked out in this
// timezone, not in the server's. 330 minutes = India (UTC+5:30).
// Change it with APP_UTC_OFFSET_MINUTES in .env if you ever need another zone.
const configuredOffset = Number(process.env.APP_UTC_OFFSET_MINUTES || 330);
const OFFSET_MINUTES = Number.isFinite(configuredOffset) ? configuredOffset : 330;
const OFFSET_MS = OFFSET_MINUTES * 60 * 1000;

// ---------------------------------------------------------------
// SMALL HELPERS
// ---------------------------------------------------------------

const toNumber = (value) => Number(value ?? 0);
const round1 = (value) => Math.round(value * 10) / 10;
const round2 = (value) => Math.round(value * 100) / 100;
const percentOf = (part, whole) => (whole > 0 ? round1((part / whole) * 100) : 0);
const money = (value) => `₹${Math.round(value).toLocaleString("en-IN")}`;

// What a proposal is really worth: amount minus discount
const netOf = (proposal) => toNumber(proposal.amount) - toNumber(proposal.discount);

// Scopes active lead data by user territory and role
const leadBase = (user) => ({
    status: "ACTIVE",
    ...buildLeadScope(user),
});

// Proposals: active leads matching user's territory scope
const proposalScope = (user) => ({
    lead: { status: "ACTIVE", ...buildLeadScope(user) },
});

// Meetings: active leads matching user's territory scope
const meetingScope = (user) => ({
    lead: { status: "ACTIVE", ...buildLeadScope(user) },
});

// Tasks: tasks matching user's territory scope
const taskScope = buildActiveTaskScope;

// Dates

// "Wall clock" time in our timezone. Read it with the UTC getters.
const wallClock = (date = new Date()) => new Date(date.getTime() + OFFSET_MS);

// Midnight of a given day in our timezone, as a real moment in time
const startOfWallDay = (year, month, day) =>
    new Date(Date.UTC(year, month, day) - OFFSET_MS);

// Turns ?range=today|7d|mtd|qtd into a start and end moment
const readRange = (value, fallback) => {
    const range = value || fallback;

    if (!RANGES.includes(range)) {
        return { error: `range must be one of: ${RANGES.join(", ")}` };
    }

    const end = new Date();
    const wall = wallClock(end);
    const year = wall.getUTCFullYear();
    const month = wall.getUTCMonth();
    const day = wall.getUTCDate();

    let start;
    if (range === "today") start = startOfWallDay(year, month, day);
    else if (range === "7d") start = startOfWallDay(year, month, day - 6); // last 7 days, including today
    else if (range === "mtd") start = startOfWallDay(year, month, 1);
    else start = startOfWallDay(year, Math.floor(month / 3) * 3, 1); // quarter to date

    return { range, start, end };
};

// Meeting.date is a date-only column (stored as midnight UTC).
// This gives the first and last DATE that falls inside a range.
const toDateOnlyRange = (start, end) => {
    const first = wallClock(start);
    const last = wallClock(end);
    return {
        firstDate: new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), first.getUTCDate())),
        lastDate: new Date(Date.UTC(last.getUTCFullYear(), last.getUTCMonth(), last.getUTCDate())),
    };
};

const monthKey = (date) => {
    const wall = wallClock(date);
    return `${wall.getUTCFullYear()}-${String(wall.getUTCMonth() + 1).padStart(2, "0")}`;
};

const card = (key, label, value, format) => ({ key, label, value, format });

// When was a lead won or lost?
// Your Lead table has no "closedAt" column, but every stage move writes a
// timeline entry like "Stage changed from Negotiation to Won". Proposal signing
// records "deal_won" instead; both event types count as a win.
// A lead that is still in that stage and was moved there inside the range counts once.
const getClosedLeads = async (user, stageLabel, start, end) => {
    const entries = await prisma.leadTimeline.findMany({
        where: {
            ...buildClosureEventFilter(stageLabel),
            createdAt: { gte: start, lte: end },
            lead: { ...leadBase(user), stage: { label: stageLabel } },
        },
        select: {
            leadId: true,
            createdAt: true,
            lead: { select: { execId: true, expectedRevenue: true, lostReasonId: true } },
        },
        orderBy: { createdAt: "asc" },
    });

    // If a lead was moved there more than once, keep the latest move
    const byLead = new Map();
    for (const entry of entries) byLead.set(entry.leadId, entry);

    return [...byLead.values()];
};

// ---------------------------------------------------------------
// 6.1  GET /api/dashboard/kpis?range=today|7d|mtd|qtd
// 12 cards: 6 about the pipeline and 6 about revenue
// ---------------------------------------------------------------
export const getKpis = async (req, res, next) => {
    try {
        const { range, start, end, error } = readRange(req.query.range, "mtd");
        if (error) return fail(res, 400, error);

        const user = req.user;
        const base = leadBase(user);
        const open = { ...base, stage: OPEN_STAGES };
        const { firstDate, lastDate } = toDateOnlyRange(start, end);

        const [
            newLeads,
            openLeads,
            hotLeads,
            overdueFollowups,
            meetingsCompleted,
            pipelineSum,
            openWithRevenue,
            signedProposals,
            awaitingProposals,
            wonLeads,
            lostLeads,
        ] = await Promise.all([
            prisma.lead.count({ where: { ...base, createdAt: { gte: start, lte: end } } }),
            prisma.lead.count({ where: open }),
            prisma.lead.count({ where: { ...open, score: { gte: 80 } } }),
            prisma.lead.count({ where: { ...open, nextFollowup: { lt: end } } }),
            prisma.meeting.count({
                where: {
                    AND: [
                        meetingScope(user),
                        { status: "COMPLETED", date: { gte: firstDate, lte: lastDate } },
                    ],
                },
            }),
            prisma.lead.aggregate({ where: open, _sum: { expectedRevenue: true } }),
            prisma.lead.findMany({
                where: { ...open, expectedRevenue: { not: null } },
                select: { expectedRevenue: true, probability: true },
            }),
            prisma.proposal.findMany({
                where: {
                    AND: [proposalScope(user), { status: "SIGNED", signedAt: { gte: start, lte: end } }],
                },
                select: { amount: true, discount: true },
            }),
            prisma.proposal.findMany({
                where: { AND: [proposalScope(user), { status: { in: AWAITING_STATUSES } }] },
                select: { amount: true, discount: true },
            }),
            getClosedLeads(user, "Won", start, end),
            getClosedLeads(user, "Lost", start, end),
        ]);

        const dealsWon = wonLeads.length;
        const dealsLost = lostLeads.length;

        // Forecast = expected revenue of each open lead x its chance of closing
        const forecast = openWithRevenue.reduce(
            (sum, lead) => sum + (toNumber(lead.expectedRevenue) * lead.probability) / 100,
            0,
        );

        return res.status(200).json({
            success: true,
            data: {
                pipeline: [
                    card("newLeads", "New leads", newLeads, "number"),
                    card("openLeads", "Open leads", openLeads, "number"),
                    card("hotLeads", "Hot leads (score 80+)", hotLeads, "number"),
                    card("overdueFollowups", "Follow-ups overdue", overdueFollowups, "number"),
                    card("meetingsCompleted", "Meetings completed", meetingsCompleted, "number"),
                    card("pipelineValue", "Pipeline value", round2(toNumber(pipelineSum._sum.expectedRevenue)), "currency"),
                ],
                revenue: [
                    card("revenueSigned", "Revenue signed", round2(signedProposals.reduce((sum, p) => sum + netOf(p), 0)), "currency"),
                    card("dealsWon", "Deals won", dealsWon, "number"),
                    card("dealsLost", "Deals lost", dealsLost, "number"),
                    card("winRate", "Win rate", percentOf(dealsWon, dealsWon + dealsLost), "percent"),
                    card("proposalsAwaitingValue", "Proposals awaiting signature", round2(awaitingProposals.reduce((sum, p) => sum + netOf(p), 0)), "currency"),
                    card("forecastRevenue", "Forecast revenue", Math.round(forecast), "currency"),
                ],
            },
            meta: {
                range,
                from: start,
                to: end,
                // handy for a card subtitle, e.g. "5 proposals awaiting signature"
                counts: { signedProposals: signedProposals.length, awaitingProposals: awaitingProposals.length },
            },
        });
    } catch (error) {
        return next(error);
    }
};

// ---------------------------------------------------------------
// 6.2  GET /api/dashboard/funnel?range=qtd
// Takes the leads created in the range and counts how many REACHED each step
// (or a later one), even if they were lost afterwards. Counts only go down.
// "Reached" comes from the timeline stage moves plus the lead's current stage.
// ---------------------------------------------------------------
export const getFunnel = async (req, res, next) => {
    try {
        const { range, start, end, error } = readRange(req.query.range, "qtd");
        if (error) return fail(res, 400, error);

        const cohortWhere = { ...leadBase(req.user), createdAt: { gte: start, lte: end } };

        const [stages, cohort, moves] = await Promise.all([
            prisma.master.findMany({
                where: { type: "stages", active: true },
                select: { id: true, label: true, sortOrder: true },
            }),
            prisma.lead.findMany({ where: cohortWhere, select: { id: true, stageId: true } }),
            prisma.leadTimeline.findMany({
                where: { type: "stage_change", lead: cohortWhere },
                select: { leadId: true, text: true },
            }),
        ]);

        const funnelStages = FUNNEL_STAGES.map((label) =>
            stages.find((stage) => stage.label === label),
        );
        if (funnelStages.some((stage) => !stage)) {
            return fail(res, 422, "Some funnel stages are missing. Run the masters seed.");
        }

        // Lost, Hold, and Won are terminal outcomes; Won only counts when the lead is still in Won
        const forwardStages = stages
            .filter((stage) => !["Lost", "Hold", "Won"].includes(stage.label))
            // longest names first, so a stage name is never confused with a shorter one
            .sort((a, b) => b.label.length - a.label.length);
        const stageById = new Map(stages.map((stage) => [stage.id, stage]));

        // For each lead: the furthest step it ever reached
        const furthest = new Map(cohort.map((lead) => [lead.id, 0]));

        for (const lead of cohort) {
            const current = stageById.get(lead.stageId);
            if (current && !["Lost", "Hold"].includes(current.label)) {
                furthest.set(lead.id, current.sortOrder);
            }
        }

        for (const move of moves) {
            if (!furthest.has(move.leadId)) continue;
            const target = forwardStages.find((stage) => move.text.endsWith(` to ${stage.label}`));
            if (target && target.sortOrder > furthest.get(move.leadId)) {
                furthest.set(move.leadId, target.sortOrder);
            }
        }

        const reachedValues = [...furthest.values()];
        const steps = [];

        funnelStages.forEach((stage, index) => {
            // Step 1 is every lead created in the range
            const count =
                index === 0
                    ? cohort.length
                    : reachedValues.filter((sortOrder) => sortOrder >= stage.sortOrder).length;

            steps.push({
                stage: stage.label,
                count,
                percentOfTotal: percentOf(count, cohort.length),
                percentOfPrevious: index === 0 ? null : percentOf(count, steps[index - 1].count),
            });
        });

        return res.status(200).json({
            success: true,
            data: steps,
            meta: { range, from: start, to: end, totalCreated: cohort.length },
        });
    } catch (error) {
        return next(error);
    }
};

// ---------------------------------------------------------------
// 6.3  GET /api/dashboard/revenue-vs-target?months=6
// For each month: revenue signed (signed proposals) and the target.
// You have no Target table yet, so target is null for now.
// Once you add a Target model, this starts using it by itself (see the note below).
// ---------------------------------------------------------------
export const getRevenueVsTarget = async (req, res, next) => {
    try {
        const months = Math.min(12, Math.max(1, Number.parseInt(req.query.months, 10) || 6));
        const wall = wallClock();

        // One bucket per month, oldest first
        const buckets = [];
        for (let i = months - 1; i >= 0; i--) {
            const first = new Date(Date.UTC(wall.getUTCFullYear(), wall.getUTCMonth() - i, 1));
            buckets.push({
                month: `${first.getUTCFullYear()}-${String(first.getUTCMonth() + 1).padStart(2, "0")}`,
                label: first.toLocaleString("en-IN", { month: "short", year: "numeric", timeZone: "UTC" }),
                closed: 0,
                target: null,
            });
        }
        const bucketByMonth = new Map(buckets.map((bucket) => [bucket.month, bucket]));

        const now = new Date();
        const firstMonthStart = startOfWallDay(wall.getUTCFullYear(), wall.getUTCMonth() - (months - 1), 1);
        const firstMonthUtc = new Date(Date.UTC(wall.getUTCFullYear(), wall.getUTCMonth() - (months - 1), 1));
        const lastMonthUtc = new Date(Date.UTC(wall.getUTCFullYear(), wall.getUTCMonth(), 1));

        const signedProposals = await prisma.proposal.findMany({
            where: {
                AND: [proposalScope(req.user), { status: "SIGNED", signedAt: { gte: firstMonthStart, lte: now } }],
            },
            select: { signedAt: true, amount: true, discount: true },
        });

        for (const proposal of signedProposals) {
            const bucket = bucketByMonth.get(monthKey(proposal.signedAt));
            if (bucket) bucket.closed = round2(bucket.closed + netOf(proposal));
        }

        if (prisma.target) {
            const targets = await prisma.target.findMany({
                where: {
                    month: { gte: firstMonthUtc, lte: lastMonthUtc },
                    ...buildTargetScope(req.user),
                },
                select: { month: true, targetAmount: true },
            });

            for (const target of targets) {
                const bucket = bucketByMonth.get(target.month.toISOString().slice(0, 7));
                if (bucket) bucket.target = round2((bucket.target ?? 0) + toNumber(target.targetAmount));
            }
        }

        const data = buckets.map((bucket) => ({
            ...bucket,
            attainmentPercent: bucket.target ? percentOf(bucket.closed, bucket.target) : null,
        }));

        return res.status(200).json({ success: true, data, meta: { months } });
    } catch (error) {
        return next(error);
    }
};

// ---------------------------------------------------------------
// 6.4  GET /api/dashboard/lead-sources?range=mtd
// How many leads created in the range came from each source
// ---------------------------------------------------------------
export const getLeadSources = async (req, res, next) => {
    try {
        const { range, start, end, error } = readRange(req.query.range, "mtd");
        if (error) return fail(res, 400, error);

        const [grouped, sources] = await Promise.all([
            prisma.lead.groupBy({
                by: ["sourceId"],
                where: { ...leadBase(req.user), createdAt: { gte: start, lte: end } },
                _count: { _all: true },
            }),
            prisma.master.findMany({
                where: { type: "sources" },
                select: { id: true, label: true },
            }),
        ]);

        const labelById = new Map(sources.map((source) => [source.id, source.label]));
        const total = grouped.reduce((sum, row) => sum + row._count._all, 0);

        const data = grouped
            .map((row) => ({
                source: labelById.get(row.sourceId) ?? "Unknown",
                count: row._count._all,
                percent: percentOf(row._count._all, total),
            }))
            .sort((a, b) => b.count - a.count);

        return res.status(200).json({
            success: true,
            data,
            meta: { range, from: start, to: end, total },
        });
    } catch (error) {
        return next(error);
    }
};

// ---------------------------------------------------------------
// 6.5  GET /api/dashboard/insights
// Short tips for the team, worked out from the real data.
// Each tip only appears when there is something to say.
// ---------------------------------------------------------------
export const getInsights = async (req, res, next) => {
    try {
        const user = req.user;
        const now = new Date();
        const threeDaysAgo = new Date(now.getTime() - 3 * DAY);
        const sevenDaysAgo = new Date(now.getTime() - 7 * DAY);

        const wall = wallClock(now);
        const monthStart = startOfWallDay(wall.getUTCFullYear(), wall.getUTCMonth(), 1);
        const todayDate = new Date(Date.UTC(wall.getUTCFullYear(), wall.getUTCMonth(), wall.getUTCDate()));
        // Match tasks.controller.js UTC-midnight date-only dueDate convention
        const todayUtcStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

        const base = leadBase(user);
        const open = { ...base, stage: OPEN_STAGES };

        const [
            overdue,
            hotWaiting,
            stale,
            overdueTasks,
            meetingsToday,
            proposalsWaiting,
            sourceGroups,
            sources,
            wonThisMonth,
            signedThisMonth,
            lostThisMonth,
            lostReasons,
        ] = await Promise.all([
            prisma.lead.count({ where: { ...open, nextFollowup: { lt: now } } }),
            prisma.lead.count({
                where: {
                    ...open,
                    score: { gte: 80 },
                    OR: [
                        { lastFollowup: { lt: threeDaysAgo } },
                        { lastFollowup: null, createdAt: { lt: threeDaysAgo } },
                    ],
                },
            }),
            prisma.lead.count({
                where: {
                    ...open,
                    OR: [
                        { lastFollowup: { lt: sevenDaysAgo } },
                        { lastFollowup: null, createdAt: { lt: sevenDaysAgo } },
                    ],
                },
            }),
            prisma.task.count({
                where: {
                    AND: [taskScope(user), { status: { not: "DONE" }, dueDate: { lt: todayUtcStart } }],
                },
            }),
            prisma.meeting.count({
                where: { AND: [meetingScope(user), { status: "SCHEDULED", date: todayDate }] },
            }),
            prisma.proposal.count({
                where: {
                    AND: [
                        proposalScope(user),
                        { status: { in: ["SENT", "VIEWED"] }, sentAt: { lt: sevenDaysAgo } },
                    ],
                },
            }),
            prisma.lead.groupBy({
                by: ["sourceId"],
                where: { ...base, createdAt: { gte: monthStart } },
                _count: { _all: true },
            }),
            prisma.master.findMany({ where: { type: "sources" }, select: { id: true, label: true } }),
            getClosedLeads(user, "Won", monthStart, now),
            prisma.proposal.findMany({
                where: {
                    AND: [proposalScope(user), { status: "SIGNED", signedAt: { gte: monthStart, lte: now } }],
                },
                select: {
                    amount: true,
                    discount: true,
                    createdById: true,
                    lead: { select: { execId: true } },
                },
            }),
            getClosedLeads(user, "Lost", monthStart, now),
            prisma.master.findMany({ where: { type: "lost-reasons" }, select: { id: true, label: true } }),
        ]);

        const insights = [];
        const plural = (n, one, many) => (n === 1 ? one : many);

        if (overdue > 0) {
            insights.push({
                type: "overdue_followups",
                severity: "warning",
                title: `${overdue} follow-up${plural(overdue, " is", "s are")} overdue`,
                detail: "These open leads have a follow-up date that has already passed.",
            });
        }

        if (hotWaiting > 0) {
            insights.push({
                type: "hot_leads_waiting",
                severity: "warning",
                title: `${hotWaiting} hot lead${plural(hotWaiting, " needs", "s need")} attention`,
                detail: "Leads with a score of 80+ and no activity in the last 3 days.",
            });
        }

        if (overdueTasks > 0) {
            insights.push({
                type: "overdue_tasks",
                severity: "warning",
                title: `${overdueTasks} task${plural(overdueTasks, " is", "s are")} overdue`,
                detail: "Their due date has passed and they are not done yet.",
            });
        }

        if (proposalsWaiting > 0) {
            insights.push({
                type: "proposals_waiting",
                severity: "info",
                title: `${proposalsWaiting} proposal${plural(proposalsWaiting, " has", "s have")} waited 7+ days for a reply`,
                detail: "Sent or viewed, but not signed. A follow-up call may help.",
            });
        }

        if (stale > 0) {
            insights.push({
                type: "stale_leads",
                severity: "info",
                title: `${stale} open lead${plural(stale, " has", "s have")} had no activity for 7+ days`,
                detail: "Log a call or visit, or move them to Hold or Lost.",
            });
        }

        if (meetingsToday > 0) {
            insights.push({
                type: "meetings_today",
                severity: "info",
                title: `${meetingsToday} meeting${plural(meetingsToday, " is", "s are")} scheduled for today`,
                detail: "Open the Meetings page to see the times and links.",
            });
        }

        // Best lead source this month
        const topSource = [...sourceGroups].sort((a, b) => b._count._all - a._count._all)[0];
        if (topSource) {
            const label = sources.find((s) => s.id === topSource.sourceId)?.label ?? "Unknown";
            insights.push({
                type: "top_source",
                severity: "success",
                title: `${label} is your top lead source this month`,
                detail: `${topSource._count._all} new lead${plural(topSource._count._all, "", "s")} came from it.`,
            });
        }

        // Best salesperson this month (ranked by signed proposal revenue, matching leaderboard & KPIs)
        if (wonThisMonth.length > 0 || signedThisMonth.length > 0) {
            const byExec = new Map();
            const rowFor = (execId) => {
                if (!byExec.has(execId)) byExec.set(execId, { deals: 0, revenue: 0 });
                return byExec.get(execId);
            };
            for (const entry of wonThisMonth) {
                if (entry.lead.execId) rowFor(entry.lead.execId).deals += 1;
            }
            for (const proposal of signedThisMonth) {
                const execId = proposal.lead?.execId ?? proposal.createdById;
                if (execId) rowFor(execId).revenue += netOf(proposal);
            }

            const [topId, topRow] =
                [...byExec.entries()].sort((a, b) => b[1].revenue - a[1].revenue || b[1].deals - a[1].deals)[0] ?? [];

            if (topId && (topRow.revenue > 0 || topRow.deals > 0)) {
                const topUser = await prisma.user.findUnique({ where: { id: topId }, select: { name: true } });
                if (topUser) {
                    const isSelf = Boolean(user?.id && user.id === topId);
                    const isManager = ["FOUNDER", "ADMIN", "SALES_HEAD", "REGIONAL_SALES_MANAGER"].includes(user?.role);
                    const title = isSelf && !isManager
                        ? "You are the top performer this month"
                        : `${topUser.name} is the top performer this month`;
                    insights.push({
                        type: "top_performer",
                        severity: "success",
                        title,
                        detail: `${topRow.deals} deal${plural(topRow.deals, "", "s")} won, ${money(topRow.revenue)} signed.`,
                    });
                }
            }
        }

        // Most common reason for losing deals this month
        if (lostThisMonth.length > 0) {
            const byReason = new Map();
            for (const entry of lostThisMonth) {
                const reasonId = entry.lead.lostReasonId;
                if (reasonId) byReason.set(reasonId, (byReason.get(reasonId) ?? 0) + 1);
            }

            const [topReasonId, topCount] = [...byReason.entries()].sort((a, b) => b[1] - a[1])[0] ?? [];
            if (topReasonId) {
                const label = lostReasons.find((r) => r.id === topReasonId)?.label ?? "Unknown";
                insights.push({
                    type: "top_lost_reason",
                    severity: "info",
                    title: `Most common lost reason this month: ${label}`,
                    detail: `${topCount} deal${plural(topCount, "", "s")} lost for this reason.`,
                });
            }
        }

        return res.status(200).json({
            success: true,
            data: insights,
            meta: { total: insights.length },
        });
    } catch (error) {
        return next(error);
    }
};
