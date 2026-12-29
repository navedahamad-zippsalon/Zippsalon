import prisma from "../lib/prisma.js";
import { ONBOARDING_STAGES } from "../lib/onboarding.js";

function reject(status, message) {
  throw Object.assign(new Error(message), { status });
}

export async function decideFounderSalon(id, userId, decision, reason) {
  return prisma.$transaction(async (tx) => {
    const salon = await tx.salon.findUnique({ where: { id }, include: { qcSubmission: true } });
    if (!salon) reject(404, "Salon not found");
    if (salon.founderStatus !== "PENDING" || salon.qcSubmission?.status !== "APPROVED") {
      reject(409, "This salon has no pending Founder decision");
    }
    const founderStatus = decision === "approve" ? "APPROVED" : "DECLINED";
    const result = await tx.salon.updateMany({
      where: { id, founderStatus: "PENDING" },
      data: {
        founderStatus, founderReason: reason || null, founderDecidedById: userId, founderDecidedAt: new Date(),
        ...(founderStatus === "APPROVED" ? { stageEnteredAt: new Date(), daysInStage: 0 } : {}),
      },
    });
    if (result.count !== 1) reject(409, "Another Founder decision was already saved");
    await tx.leadTimeline.create({ data: {
      leadId: salon.qcSubmission.leadId, type: founderStatus === "APPROVED" ? "founder_approved" : "founder_declined",
      text: founderStatus === "APPROVED" ? "Founder approved acquisition. Returned to QC for onboarding." : "Founder declined acquisition. Workflow stopped.",
      sub: reason || null, createdById: userId,
    } });
    return { salonId: id, leadId: salon.leadId, name: salon.name, founderStatus };
  });
}

// QC moves one step at a time. Founder approval and a fresh current stage are required.
export async function updateSalonOnboarding(id, userId, stage, expectedStage) {
  return prisma.$transaction(async (tx) => {
    const salon = await tx.salon.findUnique({ where: { id }, include: { qcSubmission: true } });
    if (!salon) reject(404, "Salon not found");
    if (salon.founderStatus !== "APPROVED" || salon.qcSubmission?.status !== "APPROVED") reject(403, "Founder approval is required before onboarding");
    if (salon.onboardingStage !== expectedStage) reject(409, "The onboarding stage changed. Refresh before saving.");
    const currentIndex = ONBOARDING_STAGES.findIndex((item) => item.value === salon.onboardingStage);
    if (ONBOARDING_STAGES[currentIndex + 1]?.value !== stage) reject(422, "Choose the next onboarding stage. Live salons cannot be moved again.");
    const now = new Date();
    const days = Math.max(0, Math.floor((now - salon.stageEnteredAt) / 86400000));
    const changed = await tx.salon.updateMany({
      where: { id, founderStatus: "APPROVED", onboardingStage: expectedStage },
      data: { onboardingStage: stage, stageEnteredAt: now, daysInStage: 0, status: "ON_TRACK", ...(stage === "LIVE" ? { goLiveAt: now } : {}) },
    });
    if (changed.count !== 1) reject(409, "The onboarding stage changed. Refresh before saving.");
    await tx.salonStageLog.create({ data: {
      salonId: id, fromStage: salon.onboardingStage, toStage: stage, daysInStage: days,
      enteredAt: salon.stageEnteredAt, exitedAt: now,
    } });
    await tx.leadTimeline.create({ data: {
      leadId: salon.qcSubmission.leadId, type: "onboarding_stage", text: `Salon onboarding moved to ${stage}`, createdById: userId,
    } });
    return { salonId: id, name: salon.name, onboardingStage: stage };
  });
}
