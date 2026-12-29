import prisma from "../lib/prisma.js";
import { fail, isUuid } from "../lib/helpers.js";

// Check every lead write, including notes, checklist, stage, assignment and attachments.
export async function leadQcLock(req, res, next) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  if (!isUuid(req.params.id)) return next();
  try {
    const lead = await prisma.lead.findUnique({ where: { id: req.params.id }, select: { qcLocked: true } });
    if (lead?.qcLocked) return fail(res, 409, "This lead is locked after submission to QC. Editing is available only after QC declines it.");
    return next();
  } catch (error) { return next(error); }
}

// Proposals must not become a second route for changing a locked sale.
export async function proposalQcLock(req, res, next) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  try {
    let leadId = req.body?.leadId;
    if (isUuid(req.params.id)) {
      const proposal = await prisma.proposal.findUnique({ where: { id: req.params.id }, select: { leadId: true } });
      if (proposal) leadId = proposal.leadId;
    }
    if (!isUuid(leadId)) return next();
    const lead = await prisma.lead.findUnique({ where: { id: leadId }, select: { qcLocked: true } });
    if (lead?.qcLocked) return fail(res, 409, "This lead is locked for QC. Its proposals cannot be changed.");
    return next();
  } catch (error) { return next(error); }
}
