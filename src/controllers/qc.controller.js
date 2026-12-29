import prisma from "../lib/prisma.js";
import { isUuid, fail } from "../lib/helpers.js";
import { notifyUsers, notifyFounders } from "../lib/notify.js";
import { clearCache } from "../middlewares/cache.middleware.js";
import { submitLeadToQc, decideQcSubmission, readQcSubmission, qcSummarySelect } from "../services/qc.service.js";
import { updateSalonOnboarding, decideFounderSalon } from "../services/onboarding.service.js";
import { ONBOARDING_STAGES } from "../lib/onboarding.js";

export async function sendToQc(req, res, next) {
  try {
    if (!isUuid(req.params.id)) return fail(res, 404, "Lead not found");
    const submission = await submitLeadToQc(req.params.id, req.userId);
    try {
      const checkers = await prisma.user.findMany({ where: { role: "QUALITY_CHECKER", isActive: true }, select: { id: true } });
      await notifyUsers(checkers.map((user) => user.id), {
        type: "qc_submitted", title: "A lead is ready for quality review", subtitle: submission.salon,
        entityType: "qc", entityId: submission.id,
      }, req.userId);
    } catch (error) { console.error("Could not notify QC reviewers:", error); }
    return res.status(201).json({ success: true, data: submission, meta: {} });
  } catch (error) {
    if (["P2002", "P2034"].includes(error.code)) return fail(res, 409, "The lead changed or was already sent to QC. Refresh and try again.");
    return next(error);
  }
}

// The same list query serves the QC queue and the Founder's approved-only queue.
export async function getQcSubmissions(req, res, next) {
  try {
    const founder = Boolean(req.founderQc);
    const status = founder ? "APPROVED" : req.query.status || "PENDING";
    if (!["PENDING", "APPROVED", "DECLINED", "FOUNDER_PENDING", "FOUNDER_APPROVED", "FOUNDER_DECLINED", "ALL"].includes(status)) return fail(res, 400, "Invalid QC status");
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 10));
    const q = String(req.query.q || "").trim().slice(0, 150);
    const where = {
      ...(status.startsWith("FOUNDER_") ? { status: "APPROVED", acquisition: { founderStatus: status.replace("FOUNDER_", "") } } : status !== "ALL" ? { status } : {}),
      ...(q ? { OR: ["salon", "city", "salespersonName"].map((field) => ({ [field]: { contains: q, mode: "insensitive" } })) } : {}),
    };
    const [total, rows] = await prisma.$transaction([
      prisma.qcSubmission.count({ where }),
      prisma.qcSubmission.findMany({ where, select: qcSummarySelect, orderBy: [{ submittedAt: "desc" }, { id: "desc" }], skip: (page - 1) * limit, take: limit }),
    ]);
    return res.json({ success: true, data: rows, meta: { page, limit, total, totalPages: Math.ceil(total / limit), onboardingStages: ONBOARDING_STAGES } });
  } catch (error) { return next(error); }
}

export async function getQcDetails(req, res, next) {
  try {
    if (!isUuid(req.params.id)) return fail(res, 404, "QC submission not found");
    const submission = await readQcSubmission(req.params.id, Boolean(req.founderQc));
    return res.json({ success: true, data: submission, meta: {} });
  } catch (error) { return next(error); }
}

export async function decideQc(req, res, next) {
  try {
    if (!isUuid(req.params.id)) return fail(res, 404, "QC submission not found");
    const submission = await decideQcSubmission(req.params.id, req.userId, req.body.decision, req.body.reason);
    clearCache();
    await notifyUsers([submission.submittedById, submission.salesExecId], {
      type: submission.status === "APPROVED" ? "qc_approved" : "qc_declined",
      title: submission.status === "APPROVED" ? "QC sent your lead to Founder" : "QC declined your lead",
      subtitle: submission.salon, entityType: "lead", entityId: submission.leadId,
    }, req.userId);
    if (submission.status === "APPROVED") await notifyFounders({
      type: "qc_approved", title: "QC-approved acquisition awaiting your review", subtitle: submission.salon,
      entityType: "qc", entityId: submission.id,
    }, req.userId);
    return res.json({ success: true, data: submission, meta: {} });
  } catch (error) { return next(error); }
}

export async function decideFounder(req, res, next) {
  try {
    if (!isUuid(req.params.id)) return fail(res, 404, "Salon not found");
    const result = await decideFounderSalon(req.params.id, req.userId, req.body.decision, req.body.reason);
    clearCache();
    await notifyQcTeam({ type: "founder_decision", title: result.founderStatus === "APPROVED" ? "Approved by Founder. Start salon onboarding." : "Founder declined acquisition. Workflow stopped.", subtitle: result.name, entityType: "qc", entityId: result.salonId });
    return res.json({ success: true, data: result, meta: {} });
  } catch (error) { return next(error); }
}

export async function changeOnboardingStage(req, res, next) {
  try {
    if (req.user?.role !== "QUALITY_CHECKER") return fail(res, 403, "Only Quality Checkers can manage onboarding");
    if (!isUuid(req.params.id)) return fail(res, 404, "Salon not found");
    const result = await updateSalonOnboarding(req.params.id, req.userId, req.body.stage, req.body.expectedStage);
    clearCache();
    await notifyFounders({ type: "onboarding_stage", title: result.onboardingStage === "LIVE" ? "Salon is live" : "Salon onboarding updated", subtitle: result.name }, req.userId);
    return res.json({ success: true, data: result, meta: {} });
  } catch (error) { return next(error); }
}

async function notifyQcTeam(payload) {
  try {
    const users = await prisma.user.findMany({ where: { role: "QUALITY_CHECKER", isActive: true }, select: { id: true } });
    await notifyUsers(users.map((user) => user.id), payload);
  } catch (error) { console.error("Could not notify QC team:", error); }
}
