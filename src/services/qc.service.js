import prisma from "../lib/prisma.js";
import supabase from "../lib/supabase.js";

const userName = { select: { id: true, name: true } };
const masterName = { select: { id: true, label: true } };
const checklistKeys = ["gst", "pan", "agreement", "payment", "documents", "menu", "staff", "brandAssets", "googleBusinessProfile"];

// Lists contain only summary fields. The saved lead details are read separately.
export const qcSummarySelect = {
  id: true, leadId: true, status: true, salon: true, city: true,
  salespersonName: true, salesExecId: true, submittedById: true,
  submittedAt: true, reviewedAt: true, reviewerName: true, reason: true, salonId: true,
  acquisition: { select: { id: true, founderStatus: true, founderReason: true, onboardingStage: true, goLiveAt: true } },
};

function reject(status, message) {
  throw Object.assign(new Error(message), { status });
}

// Lock the lead and save its submitted version together. A QC decline unlocks it.
export async function submitLeadToQc(leadId, userId) {
  return prisma.$transaction(async (tx) => {
    const lead = await tx.lead.findUnique({
      where: { id: leadId },
      include: {
        city: masterName, source: masterName, stage: masterName, lostReason: masterName,
        exec: userName, checklist: true,
        timeline: { orderBy: { createdAt: "desc" }, include: { createdBy: userName } },
        notes: { orderBy: { createdAt: "desc" }, include: { author: userName } },
        attachments: { orderBy: { createdAt: "desc" }, include: { uploadedBy: userName } },
        proposals: { orderBy: { createdAt: "desc" }, include: { plan: masterName } },
      },
    });
    if (!lead) reject(404, "Lead not found");
    if (lead.execId !== userId) reject(403, "Only the assigned salesperson can send this lead to QC");
    if (lead.status !== "ACTIVE" || lead.stage?.label !== "Won") reject(422, "Only active Won leads can be sent to QC");

    const existing = await tx.qcSubmission.findFirst({ where: { leadId, status: { in: ["PENDING", "APPROVED"] } } });
    if (existing) reject(409, "This lead is already pending or approved by QC");

    const locked = await tx.lead.updateMany({
      where: { id: leadId, execId: userId, qcLocked: false, updatedAt: lead.updatedAt },
      data: { qcLocked: true },
    });
    if (locked.count !== 1) reject(409, "The lead changed or is already locked. Refresh and try again.");

    const checklist = lead.checklist || {};
    lead.checklist = { ...checklist, completed: checklistKeys.filter((key) => checklist[key]).length, total: checklistKeys.length };
    const submission = await tx.qcSubmission.create({
      data: {
        leadId, salon: lead.salon, city: lead.city?.label || null,
        salespersonName: lead.exec.name, salesExecId: userId, submittedById: userId,
        // Dates and Prisma decimals become ordinary JSON values for a durable read-only copy.
        snapshot: JSON.parse(JSON.stringify(lead)),
      },
      select: qcSummarySelect,
    });
    await tx.leadTimeline.create({ data: {
      leadId, type: "qc_submitted", text: "Lead sent to QC", createdById: userId,
    } });
    return submission;
  }, { isolationLevel: "Serializable" });
}

// A conditional update lets only one reviewer decide a pending submission.
export async function decideQcSubmission(id, userId, decision, reason) {
  return prisma.$transaction(async (tx) => {
    const submission = await tx.qcSubmission.findUnique({ where: { id } });
    if (!submission) reject(404, "QC submission not found");
    if (submission.submittedById === userId || submission.salesExecId === userId) reject(403, "You cannot review your own sale");
    if (submission.status !== "PENDING") reject(409, "This QC submission has already been decided");
    const reviewer = await tx.user.findUnique({ where: { id: userId }, select: { name: true } });
    const status = decision === "approve" ? "APPROVED" : "DECLINED";
    const changed = await tx.qcSubmission.updateMany({
      where: { id, status: "PENDING" },
      data: { status, reviewedById: userId, reviewerName: reviewer.name, reviewedAt: new Date(), reason: reason || null },
    });
    if (changed.count !== 1) reject(409, "Another reviewer has already decided this submission");
    if (status === "DECLINED") {
      await tx.lead.update({ where: { id: submission.leadId }, data: { qcLocked: false } });
    } else {
      await createAcquisitionSalon(tx, submission);
    }
    await tx.leadTimeline.create({ data: {
      leadId: submission.leadId, type: status === "APPROVED" ? "qc_approved" : "qc_declined",
      text: status === "APPROVED" ? "QC approved the submitted lead" : "QC declined the submitted lead",
      sub: reason || null, createdById: userId,
    } });
    return tx.qcSubmission.findUnique({ where: { id }, select: qcSummarySelect });
  });
}

// Forwarded submissions become rows in the existing Salon Acquisition table.
export async function createAcquisitionSalon(tx, submission) {
  if (submission.salonId) return;
  const lead = submission.snapshot;
  const existing = await tx.salon.findFirst({ where: { leadId: submission.leadId } });
  if (existing) reject(409, "This lead already has a salon. Check its acquisition record before forwarding again.");
  const salon = await tx.salon.create({ data: {
    name: lead.salon, owner: lead.owner, mobile: lead.mobile, email: lead.email || null,
    city: lead.city?.label || "Not provided", address: lead.address || null, gst: lead.gst || null,
    ownerExecId: submission.submittedById, leadId: submission.leadId,
    founderStatus: "PENDING", onboardingStage: "WAITING",
  } });
  await tx.qcSubmission.update({ where: { id: submission.id }, data: { salonId: salon.id } });
  await tx.salonStageLog.create({ data: { salonId: salon.id, toStage: "WAITING" } });
}

// Sign private file paths only after submission access has been checked.
export async function readQcSubmission(id, approvedOnly = false) {
  const submission = await prisma.qcSubmission.findFirst({ where: { id, ...(approvedOnly ? { status: "APPROVED" } : {}) } });
  if (!submission) reject(404, "QC submission not found");
  const attachments = submission.snapshot.attachments || [];
  if (attachments.length) {
    try {
      const { data, error } = await supabase.storage.from(process.env.SUPABASE_BUCKET || "lead-attachments")
        .createSignedUrls(attachments.map((file) => file.url), 3600);
      if (error) throw error;
      const links = new Map(data.map((file) => [file.path, file.signedUrl]));
      submission.snapshot.attachments = attachments.map((file) => ({ ...file, url: links.get(file.url) || null }));
    } catch {
      submission.snapshot.attachments = attachments.map((file) => ({ ...file, url: null }));
    }
  }
  return submission;
}
