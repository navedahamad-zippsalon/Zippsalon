import prisma from "../lib/prisma.js";
import path from "path";
import { randomUUID } from "crypto";
import { parse } from "csv-parse/sync";
import ExcelJS from "exceljs";
import supabase from "../lib/supabase.js";
import { notifyUsers } from "../lib/notify.js";

import { isUuid, fail, parseFlexibleDate } from "../lib/helpers.js";
import {
  validateLeadAssignment,
  validateLeadModification,
} from "../lib/hierarchy.js";
import { escalateOpenTasksForHotLead } from "../lib/taskEscalation.js";
import { buildLeadScope } from "../lib/dataIsolation.js";

// ---------------------------------------------------------------
// SETTINGS (simple lists used for validation)
// ---------------------------------------------------------------

// These roles can see every lead. Everyone else sees only their own leads.
// (Regional Managers will get "own region" later, once users have a region.)

// Only these roles can delete a lead permanently (others can only archive)
const DELETE_FOREVER_ROLES = ["FOUNDER", "ADMIN"];

const PRIORITIES = ["HIGH", "MEDIUM", "LOW"];
const LEAD_STATUSES = ["ACTIVE", "ARCHIVED"];
const RISK_LEVELS = ["LOW", "MEDIUM", "HIGH"];
const LEAD_FILTERS = ["all", "high-priority", "hot", "overdue"];
const SORT_FIELDS = [
  "createdAt",
  "score",
  "expectedRevenue",
  "nextFollowup",
  "salon",
];
const TIMELINE_TYPES = [
  "call",
  "visit",
  "demo",
  "meeting",
  "whatsapp",
  "email",
  "note",
  "other",
];
const CHECKLIST_KEYS = [
  "gst",
  "pan",
  "agreement",
  "payment",
  "documents",
  "menu",
  "staff",
  "brandAssets",
  "googleBusinessProfile",
];

// How likely a lead is to close, based on its stage (simple rule for now)
const STAGE_PROBABILITY = {
  "New Lead": 10,
  Contacted: 20,
  Qualified: 30,
  "Meeting Scheduled": 40,
  "Meeting Completed": 50,
  "Demo Scheduled": 55,
  "Demo Completed": 60,
  "Proposal Shared": 70,
  Negotiation: 80,
  "Verbal Confirmation": 90,
  "Agreement Sent": 95,
  "Payment Pending": 98,
  Won: 100,
  Lost: 0,
  Hold: 20,
};

// ---------------------------------------------------------------
// WHAT WE SEND BACK (which columns and relations to include)
// ---------------------------------------------------------------

const masterBrief = { select: { id: true, label: true } };
const userBrief = { select: { id: true, name: true } };
const latestQc = {
  orderBy: { submittedAt: "desc" }, take: 1,
  select: { id: true, status: true, reason: true, submittedAt: true, reviewedAt: true, reviewerName: true },
};

// Short version used in lists and the Kanban board
const leadListSelect = {
  id: true,
  salon: true,
  owner: true,
  mobile: true,
  email: true,
  state: true,
  score: true,
  probability: true,
  expectedRevenue: true,
  priority: true,
  status: true,
  qcLocked: true,
  riskLevel: true,
  lastFollowup: true,
  nextFollowup: true,
  createdAt: true,
  updatedAt: true,
  city: masterBrief,
  source: masterBrief,
  stage: masterBrief,
  exec: userBrief,
  qcSubmissions: latestQc,
};

// Full version used on the detail screen
const leadDetailInclude = {
  city: masterBrief,
  source: masterBrief,
  stage: masterBrief,
  lostReason: masterBrief,
  exec: { select: { id: true, name: true, email: true } },
  checklist: true,
  qcSubmissions: latestQc,
};

// Prisma "where" scoping lead visibility by enterprise role and territory
const scopeWhere = (user) => buildLeadScope(user);

// Check that a master value (city, source, lost-reason) really exists
const masterExists = async (type, id) => {
  const master = await prisma.master.findFirst({
    where: { id, type, active: true },
    select: { id: true },
  });
  return Boolean(master);
};

// Score (0-100) and probability (0-100) are always calculated on the server.
// This is a simple starting formula. Change it to match your CTO's rules.
export const calculateLeadScore = (lead, stageLabel) => {
  const probability = STAGE_PROBABILITY[stageLabel] ?? 10;

  if (stageLabel === "Lost") return { score: 0, probability: 0 };

  let score = Math.round(probability * 0.6); // up to 60 points from the stage

  score += { HIGH: 15, MEDIUM: 8, LOW: 0 }[lead.priority ?? "MEDIUM"] ?? 0;

  const revenue = Number(lead.expectedRevenue || 0);
  if (revenue >= 500000) score += 15;
  else if (revenue >= 100000) score += 10;
  else if (revenue > 0) score += 5;

  // 2 points for each profile detail that is filled in (max 10)
  const profile = [
    lead.email,
    lead.gst,
    lead.pan,
    lead.staff,
    lead.currentSoftware,
  ];
  score +=
    profile.filter((v) => v !== null && v !== undefined && v !== "").length * 2;

  return { score: Math.min(100, score), probability };
};

// Finds the lead from :id and checks the user is allowed to see it.
// If something is wrong it sends the error itself and returns null.
const findLeadOrReply = async (req, res, extraInclude = {}) => {
  const { id } = req.params;

  if (!isUuid(id)) {
    fail(res, 404, "Lead not found");
    return null;
  }

  const lead = await prisma.lead.findUnique({
    where: { id },
    include: { stage: masterBrief, ...extraInclude },
  });

  if (!lead) {
    fail(res, 404, "Lead not found");
    return null;
  }

  if (lead.qcLocked && !["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    fail(res, 409, "This lead is locked after submission to QC.");
    return null;
  }

  return lead;
};

// Reads and checks the lead fields from req.body.
// Used by both Create (isCreate = true) and Edit (isCreate = false).
// Returns { data } when OK, or { error } with a message.
const readLeadBody = (body, isCreate) => {
  const data = {};

  // Required text fields
  for (const field of ["salon", "owner", "mobile"]) {
    if (body[field] === undefined) {
      if (isCreate) return { error: `${field} is required` };
      continue;
    }
    if (typeof body[field] !== "string" || !body[field].trim()) {
      return { error: `${field} cannot be empty` };
    }
    data[field] = body[field].trim();
  }

  if (data.mobile && !/^\+?[0-9\s-]{7,15}$/.test(data.mobile)) {
    return { error: "Mobile number is not valid" };
  }

  // Optional text fields (send null or "" to clear them)
  const optionalText = [
    "email",
    "state",
    "address",
    "gst",
    "pan",
    "salonType",
    "currentSoftware",
    "competitor",
    "painPoints",
    "requirements",
  ];

  for (const field of optionalText) {
    if (body[field] === undefined) continue;
    if (body[field] === null || body[field] === "") {
      data[field] = null;
      continue;
    }
    if (typeof body[field] !== "string") {
      return { error: `${field} must be text` };
    }
    data[field] = body[field].trim();
  }

  if (data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) {
    return { error: "Email is not valid" };
  }
  if (data.gst) data.gst = data.gst.toUpperCase();
  if (data.pan) data.pan = data.pan.toUpperCase();

  // Whole numbers
  for (const field of ["staff", "branches"]) {
    if (body[field] === undefined) continue;
    if (body[field] === null) {
      data[field] = null;
      continue;
    }
    if (!Number.isInteger(body[field]) || body[field] < 0) {
      return { error: `${field} must be a whole number (0 or more)` };
    }
    data[field] = body[field];
  }

  // Money amounts
  for (const field of ["expectedRevenue", "monthlyRevenue"]) {
    if (body[field] === undefined) continue;
    if (body[field] === null) {
      data[field] = null;
      continue;
    }
    const amount = Number(body[field]);
    if (body[field] === "" || !Number.isFinite(amount) || amount < 0) {
      return { error: `${field} must be a number (0 or more)` };
    }
    data[field] = amount;
  }

  // Fixed choices
  if (body.priority !== undefined) {
    if (!PRIORITIES.includes(body.priority)) {
      return { error: `priority must be one of: ${PRIORITIES.join(", ")}` };
    }
    data.priority = body.priority;
  }

  if (body.status !== undefined) {
    if (!LEAD_STATUSES.includes(body.status)) {
      return { error: `status must be one of: ${LEAD_STATUSES.join(", ")}` };
    }
    data.status = body.status;
  }

  if (body.riskLevel !== undefined) {
    if (body.riskLevel === null) {
      data.riskLevel = null;
    } else if (!RISK_LEVELS.includes(body.riskLevel)) {
      return {
        error: `riskLevel must be one of: ${RISK_LEVELS.join(", ")}`,
      };
    } else {
      data.riskLevel = body.riskLevel;
    }
  }

  // Next follow-up date (flexible date & time support)
  if (body.nextFollowup !== undefined) {
    if (body.nextFollowup === null || body.nextFollowup === "") {
      data.nextFollowup = null;
    } else {
      const date = parseFlexibleDate(body.nextFollowup);
      if (!date) {
        return { error: "nextFollowup must be a valid date" };
      }
      data.nextFollowup = date;
    }
  }

  // Expected close date (flexible date & time support)
  if (body.expectedCloseDate !== undefined) {
    if (body.expectedCloseDate === null || body.expectedCloseDate === "") {
      data.expectedCloseDate = null;
    } else {
      const date = parseFlexibleDate(body.expectedCloseDate);
      if (!date) {
        return { error: "expectedCloseDate must be a valid date" };
      }
      data.expectedCloseDate = date;
    }
  }

  // City and source (ids from the masters). Checked against the database later.
  for (const field of ["cityId", "sourceId"]) {
    if (body[field] === undefined) continue;
    if (body[field] === null) {
      data[field] = null;
      continue;
    }
    if (!isUuid(body[field])) {
      return { error: `${field} must be a valid id` };
    }
    data[field] = body[field];
  }

  return { data };
};

// Turns the URL filters into a Prisma "where".
// Used by both the list and the Kanban board.
const buildLeadFilters = (req) => {
  const { q, filter, priority, minScore, overdue, exec, city, stage, source } =
    req.query;
  const status = req.query.status || "ACTIVE";

  if (!LEAD_STATUSES.includes(status)) {
    return { error: `status must be one of: ${LEAD_STATUSES.join(", ")}` };
  }

  // Always start with the user's scope, so nobody can see leads they shouldn't
  const conditions = [scopeWhere(req.user), { status }];

  const searchText = String(q || "").trim();
  if (searchText) {
    conditions.push({
      OR: [
        { salon: { contains: searchText, mode: "insensitive" } },
        { owner: { contains: searchText, mode: "insensitive" } },
        { mobile: { contains: searchText } },
        { email: { contains: searchText, mode: "insensitive" } },
      ],
    });
  }

  if (filter && !LEAD_FILTERS.includes(filter)) {
    return { error: `filter must be one of: ${LEAD_FILTERS.join(", ")}` };
  }
  if (filter === "high-priority") conditions.push({ priority: "HIGH" });
  if (filter === "hot") conditions.push({ score: { gte: 80 } });

  if (filter === "overdue" || overdue === "true") {
    conditions.push({
      nextFollowup: { lt: new Date() },
      stage: { label: { notIn: ["Won", "Lost"] } },
    });
  }

  if (priority) {
    if (!PRIORITIES.includes(priority)) {
      return { error: `priority must be one of: ${PRIORITIES.join(", ")}` };
    }
    conditions.push({ priority });
  }

  if (minScore !== undefined) {
    const min = Number(minScore);
    if (!Number.isInteger(min) || min < 0 || min > 100) {
      return { error: "minScore must be a whole number from 0 to 100" };
    }
    conditions.push({ score: { gte: min } });
  }

  // Filter by id: city, stage, source (and exec, only for people who see all leads)
  const idFilters = [
    ["cityId", city],
    ["stageId", stage],
    ["sourceId", source],
    ["execId", exec],
  ];

  for (const [field, value] of idFilters) {
    if (!value) continue;
    if (!isUuid(value)) return { error: `${field} filter must be a valid id` };
    conditions.push({ [field]: value });
  }

  return { where: { AND: conditions } };
};

// ---------------------------------------------------------------
// 2.1  GET /api/leads
// ?page=1&limit=10&q=salon&filter=hot&stage=<id>&city=<id>&sort=score:desc
// ---------------------------------------------------------------
export const getLeads = async (req, res, next) => {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(
      100,
      Math.max(1, Number.parseInt(req.query.limit, 10) || 10),
    );

    const [sortField = "createdAt", sortDirection = "desc"] = String(
      req.query.sort || "createdAt:desc",
    ).split(":");

    if (
      !SORT_FIELDS.includes(sortField) ||
      !["asc", "desc"].includes(sortDirection)
    ) {
      return fail(res, 400, "Invalid sort parameter");
    }

    const { where, error } = buildLeadFilters(req);
    if (error) return fail(res, 400, error);

    const [leads, total] = await Promise.all([
      prisma.lead.findMany({
        where,
        select: leadListSelect,
        orderBy: [{ [sortField]: sortDirection }, { id: "asc" }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.lead.count({ where }),
    ]);

    return res.status(200).json({
      success: true,
      data: leads,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (error) {
    return next(error);
  }
};

// ---------------------------------------------------------------
// 2.2  GET /api/leads/kanban   (same filters as the list, no paging)
// ---------------------------------------------------------------
export const getKanban = async (req, res, next) => {
  try {
    const { where, error } = buildLeadFilters(req);
    if (error) return fail(res, 400, error);

    const [stages, leads] = await Promise.all([
      prisma.master.findMany({
        where: { type: "stages", active: true },
        select: { id: true, label: true, sortOrder: true },
        orderBy: { sortOrder: "asc" },
      }),
      prisma.lead.findMany({
        where,
        select: leadListSelect,
        orderBy: [{ score: "desc" }, { createdAt: "desc" }],
      }),
    ]);

    // One column per stage, with its leads and a count
    const columns = stages.map((stage) => {
      const stageLeads = leads.filter((lead) => lead.stage.id === stage.id);
      return { stage, count: stageLeads.length, leads: stageLeads };
    });

    return res.status(200).json({
      success: true,
      data: columns,
      meta: { totalLeads: leads.length },
    });
  } catch (error) {
    return next(error);
  }
};

// ---------------------------------------------------------------
// 2.3  GET /api/leads/:id
// ---------------------------------------------------------------
export const getLeadById = async (req, res, next) => {
  try {
    const found = await findLeadOrReply(req, res);
    if (!found) return;

    const lead = await prisma.lead.findUnique({
      where: { id: found.id },
      include: leadDetailInclude,
    });

    return res.status(200).json({ success: true, data: lead, meta: {} });
  } catch (error) {
    return next(error);
  }
};

// ---------------------------------------------------------------
// 2.4  POST /api/leads
// Required: salon, owner, mobile
// Optional: cityId, sourceId, expectedRevenue (+ any profile field)
// ---------------------------------------------------------------
export const createLead = async (req, res, next) => {
  try {
    const { data, error } = readLeadBody(req.body, true);
    if (error) return fail(res, 400, error);

    if (data.cityId && !(await masterExists("cities", data.cityId))) {
      return fail(res, 400, "City not found");
    }
    if (data.sourceId && !(await masterExists("sources", data.sourceId))) {
      return fail(res, 400, "Source not found");
    }

    // Every new lead starts in the "New Lead" stage
    const newStage = await prisma.master.findFirst({
      where: { type: "stages", label: "New Lead", active: true },
      select: { id: true, label: true },
    });

    if (!newStage) {
      return fail(
        res,
        422,
        'Stage "New Lead" not found. Run the masters seed first.',
      );
    }

    const { score, probability } = calculateLeadScore(data, newStage.label);

    // Create the lead, its checklist and the first timeline entry together
    const created = await prisma.$transaction(async (tx) => {
      const lead = await tx.lead.create({
        data: {
          ...data,
          stageId: newStage.id,
          execId: req.user.id, // the person who creates it owns it
          score,
          probability,
        },
        select: { id: true },
      });

      await tx.leadChecklist.create({ data: { leadId: lead.id } });

      await tx.leadTimeline.create({
        data: {
          leadId: lead.id,
          type: "note",
          text: "Lead created",
          createdById: req.user.id,
        },
      });

      return lead;
    });

    const lead = await prisma.lead.findUnique({
      where: { id: created.id },
      include: leadDetailInclude,
    });

    if (score >= 80) {
      await escalateOpenTasksForHotLead({
        leadId: created.id,
        score,
        salonName: created.salon,
        actorId: req.user.id,
      });
    }

    return res.status(201).json({ success: true, data: lead, meta: {} });
  } catch (error) {
    return next(error);
  }
};

// ---------------------------------------------------------------
// 2.5  PUT /api/leads/:id   (edit the profile)
// Stage and executive are NOT changed here. Use the /stage and /assign routes.
// Score and probability are calculated, so they are ignored if sent.
// ---------------------------------------------------------------
export const updateLead = async (req, res, next) => {
  try {
    const lead = await findLeadOrReply(req, res, {
      exec: { select: { id: true, role: true, region: true } },
      city: { select: { id: true, label: true } },
    });
    if (!lead) return;

    // Mutability Guard: Prevent unauthorized peer & upward tampering
    const modCheck = validateLeadModification({
      currentUser: req.user,
      currentOwnerId: lead.execId,
      currentOwnerRole: lead.exec?.role,
      leadCity: lead.city,
    });
    if (!modCheck.allowed) {
      return fail(res, modCheck.status || 403, modCheck.message);
    }

    const { data, error } = readLeadBody(req.body, false);
    if (error) return fail(res, 400, error);

    if (Object.keys(data).length === 0) {
      return fail(res, 400, "No valid fields to update");
    }

    if (data.cityId && !(await masterExists("cities", data.cityId))) {
      return fail(res, 400, "City not found");
    }
    if (data.sourceId && !(await masterExists("sources", data.sourceId))) {
      return fail(res, 400, "Source not found");
    }

    // Recalculate the score using the new values
    const { score, probability } = calculateLeadScore(
      { ...lead, ...data },
      lead.stage.label,
    );

    const updated = await prisma.lead.update({
      where: { id: lead.id, qcLocked: false },
      data: { ...data, score, probability },
      include: leadDetailInclude,
    });

    if (score >= 80) {
      await escalateOpenTasksForHotLead({
        leadId: lead.id,
        score,
        salonName: updated.salon,
        actorId: req.user.id,
      });
    }

    return res.status(200).json({ success: true, data: updated, meta: {} });
  } catch (error) {
    return next(error);
  }
};

// ---------------------------------------------------------------
// 2.6  PUT /api/leads/:id/stage
// Body: { "stageId": "...", "lostReasonId": "..." (only for Lost), "comment": "..." }
// ---------------------------------------------------------------
export const updateLeadStage = async (req, res, next) => {
  try {
    const lead = await findLeadOrReply(req, res, {
      exec: { select: { id: true, role: true, region: true } },
      city: { select: { id: true, label: true } },
    });
    if (!lead) return;

    // Mutability Guard: Prevent unauthorized peer & upward tampering
    const modCheck = validateLeadModification({
      currentUser: req.user,
      currentOwnerId: lead.execId,
      currentOwnerRole: lead.exec?.role,
      leadCity: lead.city,
    });
    if (!modCheck.allowed) {
      return fail(res, modCheck.status || 403, modCheck.message);
    }

    const { stageId, lostReasonId, comment } = req.body;

    if (!isUuid(stageId)) {
      return fail(res, 400, "stageId is required");
    }
    if (
      comment !== undefined &&
      comment !== null &&
      typeof comment !== "string"
    ) {
      return fail(res, 400, "comment must be text");
    }

    const newStage = await prisma.master.findFirst({
      where: { id: stageId, type: "stages", active: true },
      select: { id: true, label: true },
    });

    if (!newStage) return fail(res, 400, "Stage not found");

    if (newStage.id === lead.stageId) {
      return fail(res, 422, "Lead is already in this stage");
    }

    const movingToLost = newStage.label === "Lost";

    // Rule: moving to Lost needs a lost reason
    if (movingToLost) {
      if (
        !isUuid(lostReasonId) ||
        !(await masterExists("lost-reasons", lostReasonId))
      ) {
        return fail(
          res,
          422,
          "A valid lostReasonId is required when moving a lead to Lost",
        );
      }
    }

    // TODO: Rule "Won needs payment received" will be added after the Payments module

    const { score, probability } = calculateLeadScore(lead, newStage.label);

    const updated = await prisma.$transaction(async (tx) => {
      const result = await tx.lead.update({
        where: { id: lead.id, qcLocked: false },
        data: {
          stageId: newStage.id,
          lostReasonId: movingToLost ? lostReasonId : null,
          lastFollowup: new Date(),
          score,
          probability,
        },
        include: leadDetailInclude,
      });

      // The server writes the timeline entry automatically
      await tx.leadTimeline.create({
        data: {
          leadId: lead.id,
          type: "stage_change",
          text: `Stage changed from ${lead.stage.label} to ${newStage.label}`,
          sub: comment?.trim() || null,
          createdById: req.user.id,
        },
      });

      return result;
    });

    if (["Won", "Lost"].includes(newStage.label)) {
      await notifyUsers(
        [lead.execId],
        {
          type: newStage.label === "Won" ? "deal_won" : "deal_lost",
          title: `${updated.salon} was moved to ${newStage.label}`,
          subtitle: comment?.trim() || null,
          entityType: "lead",
          entityId: lead.id,
        },
        req.user.id,
      );
    }

    if (score >= 80) {
      await escalateOpenTasksForHotLead({
        leadId: lead.id,
        score,
        salonName: updated.salon,
        actorId: req.user.id,
      });
    }

    return res.status(200).json({ success: true, data: updated, meta: {} });
  } catch (error) {
    return next(error);
  }
};

// ---------------------------------------------------------------
// 2.7  PUT /api/leads/:id/assign
// Body: { "execId": "..." }
// ---------------------------------------------------------------
export const assignLead = async (req, res, next) => {
  try {
    const lead = await findLeadOrReply(req, res, {
      exec: { select: { id: true, name: true, role: true, region: true } },
      city: { select: { id: true, label: true } },
    });
    if (!lead) return;

    const { execId } = req.body;

    if (!isUuid(execId)) return fail(res, 400, "execId is required");

    const exec = await prisma.user.findFirst({
      where: { id: execId, isActive: true },
      select: { id: true, name: true, role: true, region: true },
    });

    if (!exec) return fail(res, 400, "User not found or inactive");

    if (lead.execId === exec.id) {
      return fail(res, 422, "Lead is already assigned to this person");
    }

    // Hierarchy & Senior Lock Enforcement
    const authCheck = validateLeadAssignment({
      currentUser: req.user,
      currentOwner: lead.exec,
      targetAssignee: exec,
      leadCity: lead.city,
    });

    if (!authCheck.allowed) {
      return fail(res, authCheck.status || 403, authCheck.message);
    }

    const updated = await prisma.$transaction(async (tx) => {
      const result = await tx.lead.update({
        where: { id: lead.id },
        data: { execId: exec.id },
        include: leadDetailInclude,
      });

      await tx.leadTimeline.create({
        data: {
          leadId: lead.id,
          type: "assignment",
          text: `Lead assigned to ${exec.name}`,
          createdById: req.user.id,
        },
      });

      return result;
    });

    await notifyUsers(
      [exec.id],
      {
        type: "lead_assigned",
        title: "A lead was assigned to you",
        subtitle: updated.salon,
        entityType: "lead",
        entityId: lead.id,
      },
      req.user.id,
    );

    return res.status(200).json({ success: true, data: updated, meta: {} });
  } catch (error) {
    return next(error);
  }
};

// ---------------------------------------------------------------
// 2.8  DELETE /api/leads/:id
// Default: archive the lead (it can be restored by setting status ACTIVE).
// ?permanent=true : delete forever (FOUNDER or ADMIN only).
// ---------------------------------------------------------------
export const deleteLead = async (req, res, next) => {
  try {
    const lead = await findLeadOrReply(req, res);
    if (!lead) return;

    if (req.query.permanent === "true") {
      if (!DELETE_FOREVER_ROLES.includes(req.user.role)) {
        return fail(res, 403, "Only a Founder or Admin can delete permanently");
      }

      if (await prisma.qcSubmission.count({ where: { leadId: lead.id } })) {
        return fail(res, 409, "This lead has QC review history. Archive it instead of deleting it permanently.");
      }

      // Timeline, checklist, notes and attachments are deleted with the lead
      await prisma.lead.delete({ where: { id: lead.id } });

      return res.status(200).json({
        success: true,
        data: { message: "Lead deleted permanently" },
        meta: {},
      });
    }

    await prisma.lead.update({
      where: { id: lead.id },
      data: { status: "ARCHIVED" },
    });

    return res.status(200).json({
      success: true,
      data: { message: "Lead archived successfully" },
      meta: {},
    });
  } catch (error) {
    return next(error);
  }
};

// ---------------------------------------------------------------
// 2.9  GET /api/leads/:id/timeline
// ---------------------------------------------------------------
export const getTimeline = async (req, res, next) => {
  try {
    const lead = await findLeadOrReply(req, res);
    if (!lead) return;

    const entries = await prisma.leadTimeline.findMany({
      where: { leadId: lead.id },
      select: {
        id: true,
        type: true,
        text: true,
        sub: true,
        createdAt: true,
        createdBy: userBrief,
      },
      orderBy: { createdAt: "desc" },
    });

    return res.status(200).json({
      success: true,
      data: entries,
      meta: { total: entries.length },
    });
  } catch (error) {
    return next(error);
  }
};

// ---------------------------------------------------------------
// 2.10  POST /api/leads/:id/timeline
// Body: { "type": "call", "text": "Spoke to the owner", "sub": "optional detail" }
// ---------------------------------------------------------------
export const addTimelineEntry = async (req, res, next) => {
  try {
    const lead = await findLeadOrReply(req, res);
    if (!lead) return;

    const { type, text, sub } = req.body;

    if (!TIMELINE_TYPES.includes(type)) {
      return fail(
        res,
        400,
        `type must be one of: ${TIMELINE_TYPES.join(", ")}`,
      );
    }
    if (typeof text !== "string" || !text.trim()) {
      return fail(res, 400, "text is required");
    }
    if (sub !== undefined && sub !== null && typeof sub !== "string") {
      return fail(res, 400, "sub must be text");
    }

    // Logging an activity also counts as a follow-up
    const [entry] = await prisma.$transaction([
      prisma.leadTimeline.create({
        data: {
          leadId: lead.id,
          type,
          text: text.trim(),
          sub: sub?.trim() || null,
          createdById: req.user.id,
        },
        select: {
          id: true,
          type: true,
          text: true,
          sub: true,
          createdAt: true,
          createdBy: userBrief,
        },
      }),
      prisma.lead.update({
        where: { id: lead.id },
        data: { lastFollowup: new Date() },
      }),
    ]);

    return res.status(201).json({ success: true, data: entry, meta: {} });
  } catch (error) {
    return next(error);
  }
};

// ---------------------------------------------------------------
// 2.11  GET /api/leads/:id/checklist
// ---------------------------------------------------------------
const checklistResponse = (checklist) => {
  const completed = CHECKLIST_KEYS.filter((key) => checklist[key]).length;
  return { ...checklist, completed, total: CHECKLIST_KEYS.length };
};

export const getChecklist = async (req, res, next) => {
  try {
    const lead = await findLeadOrReply(req, res);
    if (!lead) return;

    // upsert = "get it, or create it if the lead has no checklist row yet"
    const checklist = await prisma.leadChecklist.upsert({
      where: { leadId: lead.id },
      update: {},
      create: { leadId: lead.id },
    });

    return res.status(200).json({
      success: true,
      data: checklistResponse(checklist),
      meta: {},
    });
  } catch (error) {
    return next(error);
  }
};

// ---------------------------------------------------------------
// 2.12  PUT /api/leads/:id/checklist
// Body: { "key": "gst", "done": true }
// ---------------------------------------------------------------
export const updateChecklist = async (req, res, next) => {
  try {
    const lead = await findLeadOrReply(req, res);
    if (!lead) return;

    const { key, done } = req.body;

    if (!CHECKLIST_KEYS.includes(key)) {
      return fail(res, 400, `key must be one of: ${CHECKLIST_KEYS.join(", ")}`);
    }
    if (typeof done !== "boolean") {
      return fail(res, 400, "done must be true or false");
    }

    const checklist = await prisma.leadChecklist.upsert({
      where: { leadId: lead.id },
      update: { [key]: done },
      create: { leadId: lead.id, [key]: done },
    });

    return res.status(200).json({
      success: true,
      data: checklistResponse(checklist),
      meta: {},
    });
  } catch (error) {
    return next(error);
  }
};

// ---------------------------------------------------------------
// NOTES
// ---------------------------------------------------------------
const noteSelect = {
  id: true,
  text: true,
  createdAt: true,
  updatedAt: true,
  author: userBrief,
};

// Reads and checks the note text from req.body
const readNoteText = (body) => {
  if (typeof body.text !== "string" || !body.text.trim()) {
    return { error: "text is required" };
  }
  if (body.text.length > 5000) {
    return { error: "text is too long (max 5000 characters)" };
  }
  return { text: body.text.trim() };
};

// Any authenticated user who can reach this endpoint can edit/delete notes;
// only the note author can edit their own note (delete is open to all with leads.update)
const canChangeNote = (user, note) =>
  note.authorId === user.id;

// 2.13  GET /api/leads/:id/notes
export const getNotes = async (req, res, next) => {
  try {
    const lead = await findLeadOrReply(req, res);
    if (!lead) return;

    const notes = await prisma.leadNote.findMany({
      where: { leadId: lead.id },
      select: noteSelect,
      orderBy: { createdAt: "desc" },
    });

    return res.status(200).json({
      success: true,
      data: notes,
      meta: { total: notes.length },
    });
  } catch (error) {
    return next(error);
  }
};

// 2.14  POST /api/leads/:id/notes   Body: { "text": "..." }
export const createNote = async (req, res, next) => {
  try {
    const lead = await findLeadOrReply(req, res);
    if (!lead) return;

    const { text, error } = readNoteText(req.body);
    if (error) return fail(res, 400, error);

    const note = await prisma.leadNote.create({
      data: { leadId: lead.id, text, authorId: req.user.id },
      select: noteSelect,
    });

    return res.status(201).json({ success: true, data: note, meta: {} });
  } catch (error) {
    return next(error);
  }
};

// 2.15  PUT /api/leads/:id/notes/:noteId   Body: { "text": "..." }
export const updateNote = async (req, res, next) => {
  try {
    const lead = await findLeadOrReply(req, res);
    if (!lead) return;

    const { noteId } = req.params;
    if (!isUuid(noteId)) return fail(res, 404, "Note not found");

    const note = await prisma.leadNote.findFirst({
      where: { id: noteId, leadId: lead.id },
      select: { id: true, authorId: true },
    });

    if (!note) return fail(res, 404, "Note not found");

    if (!canChangeNote(req.user, note)) {
      return fail(res, 403, "You can only edit your own notes");
    }

    const { text, error } = readNoteText(req.body);
    if (error) return fail(res, 400, error);

    const updated = await prisma.leadNote.update({
      where: { id: note.id },
      data: { text },
      select: noteSelect,
    });

    return res.status(200).json({ success: true, data: updated, meta: {} });
  } catch (error) {
    return next(error);
  }
};

// 2.16  DELETE /api/leads/:id/notes/:noteId
export const deleteNote = async (req, res, next) => {
  try {
    const lead = await findLeadOrReply(req, res);
    if (!lead) return;

    const { noteId } = req.params;
    if (!isUuid(noteId)) return fail(res, 404, "Note not found");

    const note = await prisma.leadNote.findFirst({
      where: { id: noteId, leadId: lead.id },
      select: { id: true, authorId: true },
    });

    if (!note) return fail(res, 404, "Note not found");

    if (!canChangeNote(req.user, note)) {
      return fail(res, 403, "You can only delete your own notes");
    }

    await prisma.leadNote.delete({ where: { id: note.id } });

    return res.status(200).json({
      success: true,
      data: { message: "Note deleted successfully" },
      meta: {},
    });
  } catch (error) {
    return next(error);
  }
};

// ===============================================================
// ATTACHMENTS, CSV IMPORT AND EXPORT
// ===============================================================

const ATTACHMENT_TYPES = ["FILE", "VOICE_NOTE"];

// Name of the private bucket you create in Supabase (Storage > New bucket)
const STORAGE_BUCKET = process.env.SUPABASE_BUCKET || "lead-attachments";
const SIGNED_URL_SECONDS = 60 * 60; // download links work for 1 hour

// IMPORTANT: in the database, the "url" column stores the file's PATH inside
// the bucket (for example leads/<leadId>/<random>.pdf), not a web link.
// The bucket is private, so before we send an attachment to the frontend we
// swap that path for a temporary signed download link.
const attachmentSelect = {
  id: true,
  type: true,
  name: true,
  url: true,
  size: true,
  createdAt: true,
  uploadedBy: userBrief,
};

const withSignedUrls = async (attachments) => {
  if (attachments.length === 0) return [];

  const { data, error } = await supabase.storage
    .from(STORAGE_BUCKET)
    .createSignedUrls(
      attachments.map((attachment) => attachment.url),
      SIGNED_URL_SECONDS,
    );

  if (error) {
    console.error("Could not create signed URLs:", error);
    return attachments.map((attachment) => ({ ...attachment, url: null }));
  }

  const links = new Map(data.map((item) => [item.path, item.signedUrl]));

  return attachments.map((attachment) => ({
    ...attachment,
    url: links.get(attachment.url) ?? null,
  }));
};

// Delete files from Supabase Storage. A failure is logged, not thrown,
// because the database change has already happened.
const removeFromStorage = async (paths) => {
  if (paths.length === 0) return;

  const { error } = await supabase.storage.from(STORAGE_BUCKET).remove(paths);
  if (error) console.error("Could not remove files from storage:", error);
};

// ---------------------------------------------------------------
// 2.17  GET /api/leads/:id/attachments
// ---------------------------------------------------------------
export const getAttachments = async (req, res, next) => {
  try {
    const lead = await findLeadOrReply(req, res);
    if (!lead) return;

    const attachments = await prisma.attachment.findMany({
      where: { leadId: lead.id },
      select: attachmentSelect,
      orderBy: { createdAt: "desc" },
    });

    return res.status(200).json({
      success: true,
      data: await withSignedUrls(attachments),
      meta: { total: attachments.length },
    });
  } catch (error) {
    return next(error);
  }
};

// ---------------------------------------------------------------
// 2.18  POST /api/leads/:id/attachments   (multipart/form-data)
// Fields: file (the file), type (FILE or VOICE_NOTE, default FILE)
// The upload middleware keeps the file in memory; here we send it to Supabase.
// ---------------------------------------------------------------
export const uploadAttachment = async (req, res, next) => {
  let storagePath = null;

  try {
    const lead = await findLeadOrReply(req, res);
    if (!lead) return;

    if (!req.file) {
      return fail(res, 400, "Send a file in the 'file' field");
    }

    const type = req.body.type || "FILE";

    if (!ATTACHMENT_TYPES.includes(type)) {
      return fail(
        res,
        400,
        `type must be one of: ${ATTACHMENT_TYPES.join(", ")}`,
      );
    }

    if (type === "VOICE_NOTE" && !req.file.mimetype.startsWith("audio/")) {
      return fail(res, 400, "A voice note must be an audio file");
    }

    // We choose the storage name ourselves (never trust the user's file name)
    const extension = path.extname(req.file.originalname).toLowerCase();
    const newPath = `leads/${lead.id}/${randomUUID()}${extension}`;

    const { error: uploadError } = await supabase.storage
      .from(STORAGE_BUCKET)
      .upload(newPath, req.file.buffer, {
        contentType: req.file.mimetype,
        upsert: false,
      });

    if (uploadError) {
      console.error("Supabase upload error:", uploadError);
      return fail(res, 502, "Could not store the file. Please try again.");
    }

    storagePath = newPath; // from here on, a failure must delete the stored file

    const attachment = await prisma.attachment.create({
      data: {
        leadId: lead.id,
        type,
        name: req.file.originalname,
        url: storagePath,
        size: req.file.size,
        uploadedById: req.user.id,
      },
      select: attachmentSelect,
    });

    const [saved] = await withSignedUrls([attachment]);

    return res.status(201).json({ success: true, data: saved, meta: {} });
  } catch (error) {
    // The file may already be in storage while the database save failed
    if (storagePath) await removeFromStorage([storagePath]);
    return next(error);
  }
};

// ---------------------------------------------------------------
// 2.19  DELETE /api/leads/:id/attachments/:attId
// ---------------------------------------------------------------
export const deleteAttachment = async (req, res, next) => {
  try {
    const lead = await findLeadOrReply(req, res);
    if (!lead) return;

    const { attId } = req.params;
    if (!isUuid(attId)) return fail(res, 404, "Attachment not found");

    const attachment = await prisma.attachment.findFirst({
      where: { id: attId, leadId: lead.id },
      select: { id: true, url: true, uploadedById: true },
    });

    if (!attachment) return fail(res, 404, "Attachment not found");

    // Only the uploader can remove their own attachment
    if (attachment.uploadedById !== req.user.id) {
      return fail(res, 403, "You can only delete your own attachments");
    }

    await prisma.attachment.delete({ where: { id: attachment.id } });
    await removeFromStorage([attachment.url]);

    return res.status(200).json({
      success: true,
      data: { message: "Attachment deleted successfully" },
      meta: {},
    });
  } catch (error) {
    return next(error);
  }
};

// ---------------------------------------------------------------
// 2.20  POST /api/leads/import   (multipart/form-data, field: file = .csv)
//
// CSV columns (first row = column names):
//   salon, owner, mobile        <- required
//   email, city, source, state, address, expectedRevenue, priority   <- optional
// city and source are written as names (e.g. Delhi NCR, Website).
// Good rows are imported, bad rows are skipped and listed in the answer.
// ---------------------------------------------------------------
const IMPORT_MAX_ROWS = 500;
const IMPORT_COLUMNS = [
  "salon",
  "owner",
  "mobile",
  "email",
  "city",
  "source",
  "state",
  "address",
  "expectedRevenue",
  "priority",
];

export const importLeads = async (req, res, next) => {
  try {
    if (!req.file) {
      return fail(res, 400, "Upload a CSV file in the 'file' field");
    }

    // 1. Read the CSV. Column names are matched ignoring capital letters.
    const columnNames = Object.fromEntries(
      IMPORT_COLUMNS.map((name) => [name.toLowerCase(), name]),
    );

    let records;
    try {
      records = parse(req.file.buffer, {
        columns: (header) =>
          header.map((h) => columnNames[h.trim().toLowerCase()] ?? h.trim()),
        skip_empty_lines: true,
        skip_records_with_empty_values: true,
        trim: true,
        bom: true,
      });
    } catch (parseError) {
      return fail(
        res,
        400,
        "Could not read the CSV file. Please check its format.",
      );
    }

    if (records.length === 0) return fail(res, 400, "The file has no rows");

    if (records.length > IMPORT_MAX_ROWS) {
      return fail(
        res,
        400,
        `Too many rows. The maximum is ${IMPORT_MAX_ROWS} per file`,
      );
    }

    const missingColumns = ["salon", "owner", "mobile"].filter(
      (column) => !(column in records[0]),
    );
    if (missingColumns.length > 0) {
      return fail(res, 400, `Missing column(s): ${missingColumns.join(", ")}`);
    }

    // 2. Load what we need to check the rows
    const newStage = await prisma.master.findFirst({
      where: { type: "stages", label: "New Lead", active: true },
      select: { id: true },
    });
    if (!newStage) {
      return fail(
        res,
        422,
        'Stage "New Lead" not found. Run the masters seed first.',
      );
    }

    const masters = await prisma.master.findMany({
      where: { type: { in: ["cities", "sources"] }, active: true },
      select: { id: true, type: true, label: true },
    });
    const cityIds = new Map();
    const sourceIds = new Map();
    for (const master of masters) {
      const map = master.type === "cities" ? cityIds : sourceIds;
      map.set(master.label.toLowerCase(), master.id);
    }

    const existing = await prisma.lead.findMany({
      where: {
        mobile: { in: records.map((row) => String(row.mobile || "").trim()) },
      },
      select: { mobile: true },
    });
    const takenMobiles = new Set(existing.map((lead) => lead.mobile));

    // 3. Check every row
    const errors = [];
    const validLeads = [];

    records.forEach((row, index) => {
      const rowNumber = index + 2; // row 1 is the column names

      const input = {
        salon: row.salon,
        owner: row.owner,
        mobile: row.mobile,
        email: row.email || undefined,
        state: row.state || undefined,
        address: row.address || undefined,
        expectedRevenue: row.expectedRevenue || undefined,
        priority: row.priority ? row.priority.toUpperCase() : undefined,
      };

      if (row.city) {
        input.cityId = cityIds.get(row.city.toLowerCase());
        if (!input.cityId) {
          errors.push({
            row: rowNumber,
            message: `City "${row.city}" not found`,
          });
          return;
        }
      }

      if (row.source) {
        input.sourceId = sourceIds.get(row.source.toLowerCase());
        if (!input.sourceId) {
          errors.push({
            row: rowNumber,
            message: `Source "${row.source}" not found`,
          });
          return;
        }
      }

      // Same checks as the Create Lead API
      const { data, error } = readLeadBody(input, true);
      if (error) {
        errors.push({ row: rowNumber, message: error });
        return;
      }

      if (takenMobiles.has(data.mobile)) {
        errors.push({
          row: rowNumber,
          message: "Mobile number already exists",
        });
        return;
      }
      takenMobiles.add(data.mobile); // also catches the same number twice in the file

      validLeads.push({
        ...data,
        stageId: newStage.id,
        execId: req.user.id,
        ...calculateLeadScore(data, "New Lead"),
      });
    });

    // 4. Save all good rows together (3 database calls, whatever the row count)
    if (validLeads.length > 0) {
      await prisma.$transaction(async (tx) => {
        const created = await tx.lead.createManyAndReturn({
          data: validLeads,
          select: { id: true },
        });

        await tx.leadChecklist.createMany({
          data: created.map((lead) => ({ leadId: lead.id })),
        });

        await tx.leadTimeline.createMany({
          data: created.map((lead) => ({
            leadId: lead.id,
            type: "note",
            text: "Lead imported from CSV",
            createdById: req.user.id,
          })),
        });
      });
    }

    return res.status(200).json({
      success: true,
      data: { imported: validLeads.length, skipped: errors.length, errors },
      meta: { totalRows: records.length },
    });
  } catch (error) {
    return next(error);
  }
};

// ---------------------------------------------------------------
// 2.21  GET /api/leads/export?format=xlsx|csv
// Accepts the same filters as the list (q, filter, stage, city, ...).
// Only exports leads the user is allowed to see.
// ---------------------------------------------------------------
const EXPORT_LIMIT = 5000;

// Stops text starting with = + - @ from being run as a formula in Excel
const safeCell = (value) =>
  typeof value === "string" && /^[=+\-@]/.test(value) ? `'${value}` : value;

const toDateText = (date) => (date ? date.toISOString().slice(0, 10) : "");

export const exportLeads = async (req, res, next) => {
  try {
    const format = req.query.format || "xlsx";
    if (!["xlsx", "csv"].includes(format)) {
      return fail(res, 400, "format must be xlsx or csv");
    }

    const { where, error } = buildLeadFilters(req);
    if (error) return fail(res, 400, error);

    const leads = await prisma.lead.findMany({
      where,
      select: leadListSelect,
      orderBy: { createdAt: "desc" },
      take: EXPORT_LIMIT,
    });

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Leads");

    sheet.columns = [
      { header: "Salon", key: "salon", width: 28 },
      { header: "Owner", key: "owner", width: 22 },
      { header: "Mobile", key: "mobile", width: 16 },
      { header: "Email", key: "email", width: 28 },
      { header: "State", key: "state", width: 16 },
      { header: "City", key: "city", width: 16 },
      { header: "Source", key: "source", width: 18 },
      { header: "Stage", key: "stage", width: 20 },
      { header: "Executive", key: "exec", width: 20 },
      { header: "Expected Revenue", key: "expectedRevenue", width: 18 },
      { header: "Priority", key: "priority", width: 10 },
      { header: "Score", key: "score", width: 8 },
      { header: "Status", key: "status", width: 10 },
      { header: "Next Follow-up", key: "nextFollowup", width: 15 },
      { header: "Created", key: "createdAt", width: 12 },
    ];
    sheet.getRow(1).font = { bold: true };

    for (const lead of leads) {
      sheet.addRow({
        salon: safeCell(lead.salon),
        owner: safeCell(lead.owner),
        mobile: lead.mobile,
        email: safeCell(lead.email || ""),
        state: safeCell(lead.state || ""),
        city: lead.city?.label || "",
        source: lead.source?.label || "",
        stage: lead.stage.label,
        exec: lead.exec?.name || "",
        expectedRevenue: lead.expectedRevenue
          ? Number(lead.expectedRevenue)
          : "",
        priority: lead.priority,
        score: lead.score,
        status: lead.status,
        nextFollowup: toDateText(lead.nextFollowup),
        createdAt: toDateText(lead.createdAt),
      });
    }

    const today = new Date().toISOString().slice(0, 10);

    if (format === "csv") {
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="leads-${today}.csv"`,
      );
      await workbook.csv.write(res);
    } else {
      res.setHeader(
        "Content-Type",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      );
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="leads-${today}.xlsx"`,
      );
      await workbook.xlsx.write(res);
    }

    return res.end();
  } catch (error) {
    // If the file already started downloading we cannot send a JSON error
    if (res.headersSent) {
      console.error("Export leads error:", error);
      return res.end();
    }
    return next(error);
  }
};
