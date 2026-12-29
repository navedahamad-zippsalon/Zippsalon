import prisma from "../lib/prisma.js";
import { notifyUsers } from "../lib/notify.js";
import { isUuid, fail } from "../lib/helpers.js";
import { buildLeadScope, canUserAccessLead } from "../lib/dataIsolation.js";

const MEETING_TYPES = ["OFFLINE_VISIT", "GOOGLE_MEET", "ZOOM"];
const MEETING_STATUSES = ["SCHEDULED", "COMPLETED", "NO_SHOW", "CANCELLED"];
const SORT_FIELDS = ["date", "time", "createdAt", "status", "type"];

// Matches the Meeting model in prisma/schema.prisma
const meetingSelect = {
  id: true,
  leadId: true,
  execId: true,
  date: true,
  time: true,
  type: true,
  linkOrLocation: true,
  notes: true,
  status: true,
  outcome: true,
  createdAt: true,
  lead: {
    select: {
      id: true,
      salon: true,
      owner: true,
      execId: true,
      city: { select: { label: true } },
    },
  },
  exec: { select: { id: true, name: true } },
};

// A completed meeting "converts" when its lead has reached a demo stage or later
const DEMO_OR_LATER_STAGES = [
  "Demo Scheduled",
  "Demo Completed",
  "Proposal Shared",
  "Negotiation",
  "Verbal Confirmation",
  "Agreement Sent",
  "Payment Pending",
  "Won",
];

const STATS_RANGES = ["today", "week", "month", "all"];

const toDateOnly = (value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) ? null : date;
};

const formatDateOnly = (date) =>
  date ? date.toISOString().slice(0, 10) : null;

const isTime = (value) =>
  typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

// Scopes meeting visibility by role, territory, and lead assignment
const meetingScope = (user) => ({
  lead: { status: "ACTIVE", ...buildLeadScope(user) },
});

const findVisibleMeeting = (id, user) =>
  prisma.meeting.findFirst({
    where: { id, ...meetingScope(user) },
    select: meetingSelect,
  });

// Checks the editable fields from req.body.
// Create (isCreate = true) needs date, time and type; Edit only checks what is sent.
// Returns { data } when OK, or { error, status } with a message.
const readMeetingBody = async (body, isCreate, user) => {
  const data = {};

  if (isCreate || body.date !== undefined) {
    const date = toDateOnly(body.date);
    if (!date) return { error: "date must be in YYYY-MM-DD format" };
    data.date = date;
  }

  if (isCreate || body.time !== undefined) {
    if (!isTime(body.time)) return { error: "time must be in HH:mm format" };
    data.time = body.time;
  }

  if (isCreate || body.type !== undefined) {
    if (!MEETING_TYPES.includes(body.type)) {
      return { error: `type must be one of: ${MEETING_TYPES.join(", ")}` };
    }
    data.type = body.type;
  }

  for (const field of ["linkOrLocation", "notes"]) {
    if (body[field] === undefined) continue;
    if (body[field] !== null && typeof body[field] !== "string") {
      return { error: `${field} must be text` };
    }
    data[field] = body[field]?.trim() || null;
  }

  if (body.execId !== undefined) {
    if (body.execId !== null) {
      if (!isUuid(body.execId))
        return { error: "execId must be a valid user id" };
      const exec = await prisma.user.findFirst({
        where: { id: body.execId, isActive: true },
        select: { id: true },
      });
      if (!exec) return { error: "execId must be an active user" };
    }
    data.execId = body.execId;
  }

  return { data };
};

const configuredOffset = Number(process.env.APP_UTC_OFFSET_MINUTES || 330);
const OFFSET_MINUTES = Number.isFinite(configuredOffset) ? configuredOffset : 330;
const OFFSET_MS = OFFSET_MINUTES * 60 * 1000;

// ?range=today|week|month|all (default month), or a custom ?from=YYYY-MM-DD&to=YYYY-MM-DD
const getStatsRange = (query) => {
  if (query.from || query.to) {
    const start = query.from ? toDateOnly(query.from) : null;
    const end = query.to ? toDateOnly(query.to) : null;

    if ((query.from && !start) || (query.to && !end)) {
      return { error: "from and to must be dates in YYYY-MM-DD format" };
    }
    if (start && end && start > end) {
      return { error: "from must be on or before to" };
    }
    return { type: "custom", start, end };
  }

  const type = query.range || "month";
  if (!STATS_RANGES.includes(type)) {
    return { error: `range must be one of: ${STATS_RANGES.join(", ")}` };
  }
  if (type === "all") return { type, start: null, end: null };

  const wall = new Date(Date.now() + OFFSET_MS);
  const year = wall.getUTCFullYear();
  const month = wall.getUTCMonth();
  const today = new Date(Date.UTC(year, month, wall.getUTCDate()));

  if (type === "today") return { type, start: today, end: today };

  if (type === "week") {
    // Monday to Sunday of the current week
    const start = new Date(today);
    start.setUTCDate(today.getUTCDate() - ((today.getUTCDay() + 6) % 7));
    const end = new Date(start);
    end.setUTCDate(start.getUTCDate() + 6);
    return { type, start, end };
  }

  return {
    type,
    start: new Date(Date.UTC(year, month, 1)),
    end: new Date(Date.UTC(year, month + 1, 0)),
  };
};

// GET /api/meetings?leadId=&status=&from=YYYY-MM-DD&to=YYYY-MM-DD&q=&page=1&limit=10&sort=date:asc
export const getMeetings = async (req, res, next) => {
  try {
    const { leadId, status, from, to, q } = req.query;
    const filters = [meetingScope(req.user)];

    if (leadId !== undefined) {
      if (!isUuid(leadId)) return fail(res, 400, "leadId must be a valid id");
      filters.push({ leadId });
    }

    if (status !== undefined) {
      if (!MEETING_STATUSES.includes(status)) {
        return fail(
          res,
          400,
          `status must be one of: ${MEETING_STATUSES.join(", ")}`,
        );
      }
      filters.push({ status });
    }

    if (from || to) {
      const { start, end, error } = getStatsRange({ from, to });
      if (error) return fail(res, 400, error);
      const dateFilter = {};
      if (start) dateFilter.gte = start;
      if (end) dateFilter.lte = end;
      filters.push({ date: dateFilter });
    }

    const searchText = String(q || "").trim();
    if (searchText) {
      filters.push({
        OR: [
          { linkOrLocation: { contains: searchText, mode: "insensitive" } },
          { notes: { contains: searchText, mode: "insensitive" } },
          { outcome: { contains: searchText, mode: "insensitive" } },
          { lead: { salon: { contains: searchText, mode: "insensitive" } } },
          { lead: { owner: { contains: searchText, mode: "insensitive" } } },
          { lead: { mobile: { contains: searchText } } },
          { lead: { email: { contains: searchText, mode: "insensitive" } } },
        ],
      });
    }

    const [sortField = "date", sortDirection = "asc"] = String(
      req.query.sort || "date:asc",
    ).split(":");

    if (
      !SORT_FIELDS.includes(sortField) ||
      !["asc", "desc"].includes(sortDirection)
    ) {
      return fail(res, 400, "Invalid sort parameter");
    }

    const orderBy =
      sortField === "date"
        ? [{ date: sortDirection }, { time: sortDirection }, { id: "asc" }]
        : [{ [sortField]: sortDirection }, { id: "asc" }];

    const isAll = req.query.all === "true" || req.query.limit === "all";
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(
      100,
      Math.max(1, Number.parseInt(req.query.limit, 10) || 10),
    );

    const where = { AND: filters };

    const [meetings, total] = await Promise.all([
      prisma.meeting.findMany({
        where,
        select: meetingSelect,
        orderBy,
        ...(isAll ? {} : { skip: (page - 1) * limit, take: limit }),
      }),
      prisma.meeting.count({ where }),
    ]);

    return res.status(200).json({
      success: true,
      data: meetings,
      meta: isAll
        ? { page: 1, limit: total, total, totalPages: 1 }
        : { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (error) {
    return next(error);
  }
};

// GET /api/meetings/:id
export const getMeetingById = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isUuid(id)) return fail(res, 404, "Meeting not found");

    const meeting = await findVisibleMeeting(id, req.user);
    if (!meeting) return fail(res, 404, "Meeting not found");

    res.status(200).json({
      success: true,
      data: meeting,
    });
  } catch (error) {
    return next(error);
  }
};

// GET /api/meetings/stats -> KPI cards: scheduled, completed, demo conversion, no-shows
export const getMeetingStats = async (req, res, next) => {
  try {
    const { type, start, end, error } = getStatsRange(req.query);
    if (error) return fail(res, 400, error);

    const where = { ...meetingScope(req.user) };
    if (start || end) {
      where.date = {};
      if (start) where.date.gte = start;
      if (end) where.date.lte = end;
    }

    const [statusCounts, completedLeads] = await Promise.all([
      prisma.meeting.groupBy({
        by: ["status"],
        where,
        _count: { _all: true },
      }),
      prisma.meeting.findMany({
        where: { ...where, status: "COMPLETED" },
        distinct: ["leadId"],
        select: {
          lead: { select: { stage: { select: { label: true } } } },
        },
      }),
    ]);

    const counts = { SCHEDULED: 0, COMPLETED: 0, NO_SHOW: 0, CANCELLED: 0 };
    for (const row of statusCounts) {
      counts[row.status] = row._count._all;
    }

    const converted = completedLeads.filter((meeting) =>
      DEMO_OR_LATER_STAGES.includes(meeting.lead.stage.label),
    ).length;
    const conversionRate = completedLeads.length
      ? Math.round((converted / completedLeads.length) * 1000) / 10
      : 0;

    res.status(200).json({
      success: true,
      data: {
        range: {
          type,
          from: formatDateOnly(start),
          to: formatDateOnly(end),
        },
        scheduled: counts.SCHEDULED,
        completed: counts.COMPLETED,
        noShows: counts.NO_SHOW,
        cancelled: counts.CANCELLED,
        total:
          counts.SCHEDULED +
          counts.COMPLETED +
          counts.NO_SHOW +
          counts.CANCELLED,
        demoConversion: {
          converted,
          completedLeads: completedLeads.length,
          rate: conversionRate,
        },
      },
    });
  } catch (error) {
    return next(error);
  }
};

// POST /api/meetings  body: { leadId, date, time, type, linkOrLocation?, notes?, execId? }
export const createMeeting = async (req, res, next) => {
  try {
    const { leadId } = req.body;
    if (!isUuid(leadId)) return fail(res, 400, "leadId is required");

    const lead = await prisma.lead.findUnique({
      where: { id: leadId },
      select: {
        id: true,
        execId: true,
        city: { select: { label: true } },
      },
    });
    if (!lead) return fail(res, 404, "Lead not found");

    if (!canUserAccessLead(req.user, lead)) {
      return fail(
        res,
        403,
        "You do not have access to schedule meetings for this lead",
      );
    }

    const { data, error, status } = await readMeetingBody(
      req.body,
      true,
      req.user,
    );
    if (error) return fail(res, status || 400, error);

    const meeting = await prisma.meeting.create({
      data: {
        ...data,
        leadId,
        execId: data.execId ?? req.user.id, // defaults to the creator
      },
      select: meetingSelect,
    });

    await notifyUsers(
      [meeting.execId],
      {
        type: "meeting_scheduled",
        title: "A meeting was scheduled for you",
        subtitle: `${meeting.lead.salon} · ${meeting.date
          .toISOString()
          .slice(0, 10)} ${meeting.time}`,
        entityType: "meeting",
        entityId: meeting.id,
      },
      req.user.id,
    );

    res.status(201).json({
      success: true,
      data: meeting,
    });
  } catch (error) {
    return next(error);
  }
};

// PUT /api/meetings/:id  body: any of { date, time, type, linkOrLocation, notes, execId }
export const updateMeeting = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isUuid(id)) return fail(res, 404, "Meeting not found");

    const meeting = await findVisibleMeeting(id, req.user);
    if (!meeting) return fail(res, 404, "Meeting not found");

    if (!canUserAccessLead(req.user, meeting.lead)) {
      return fail(res, 403, "You do not have access to this meeting");
    }

    const { data, error, status } = await readMeetingBody(
      req.body,
      false,
      req.user,
    );
    if (error) return fail(res, status || 400, error);
    if (!Object.keys(data).length) return fail(res, 400, "Nothing to update");

    const updated = await prisma.meeting.update({
      where: { id: id },
      data,
      select: meetingSelect,
    });

    res.status(200).json({
      success: true,
      data: updated,
    });
  } catch (error) {
    return next(error);
  }
};

// PUT /api/meetings/:id/status  body: { status, outcome? }
export const updateMeetingStatus = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { status, outcome } = req.body;

    if (!MEETING_STATUSES.includes(status)) {
      return fail(
        res,
        400,
        `status must be one of: ${MEETING_STATUSES.join(", ")}`,
      );
    }
    if (
      outcome !== undefined &&
      outcome !== null &&
      typeof outcome !== "string"
    ) {
      return fail(res, 400, "outcome must be text");
    }
    if (!isUuid(id)) return fail(res, 404, "Meeting not found");

    const meeting = await findVisibleMeeting(id, req.user);
    if (!meeting) return fail(res, 404, "Meeting not found");

    if (!canUserAccessLead(req.user, meeting.lead)) {
      return fail(res, 403, "You do not have access to this meeting");
    }

    const data = { status };
    if (outcome !== undefined) data.outcome = outcome?.trim() || null;

    const updated = await prisma.meeting.update({
      where: { id: id },
      data,
      select: meetingSelect,
    });

    res.status(200).json({
      success: true,
      data: updated,
    });
  } catch (error) {
    return next(error);
  }
};

// DELETE /api/meetings/:id
export const deleteMeeting = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isUuid(id)) return fail(res, 404, "Meeting not found");

    const meeting = await findVisibleMeeting(id, req.user);
    if (!meeting) return fail(res, 404, "Meeting not found");

    if (!canUserAccessLead(req.user, meeting.lead)) {
      return fail(res, 403, "You do not have access to this meeting");
    }

    await prisma.meeting.delete({ where: { id: id } });

    res.status(200).json({
      success: true,
      data: { message: "Meeting deleted" },
    });
  } catch (error) {
    return next(error);
  }
};
