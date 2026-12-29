import prisma from "../lib/prisma.js";
import PDFDocument from "pdfkit";
import supabase from "../lib/supabase.js";
import { sendEmail } from "../lib/mailer.js";
import { notifyUsers } from "../lib/notify.js";
import { isUuid, fail } from "../lib/helpers.js";
import { automateDealClosure } from "../lib/dealClosure.js";
import { validateDiscountAuthority } from "../lib/discountGovernance.js";
import { buildProposalScope } from "../lib/dataIsolation.js";

const PROPOSAL_STATUSES = ["DRAFT", "SENT", "VIEWED", "NEGOTIATION", "SIGNED"];
const PROPOSAL_CHANNELS = ["email", "whatsapp"];
const PROPOSAL_TRANSITIONS = {
    DRAFT: ["SENT", "NEGOTIATION"],
    SENT: ["VIEWED", "NEGOTIATION", "SIGNED"],
    VIEWED: ["NEGOTIATION", "SIGNED"],
    NEGOTIATION: ["SIGNED"],
    SIGNED: [],
};
const STATS_RANGES = ["today", "week", "month", "all"];
const AWAITING_STATUSES = ["SENT", "VIEWED", "NEGOTIATION"];
const SORT_FIELDS = [
    "createdAt",
    "amount",
    "discount",
    "validTill",
    "sentAt",
    "signedAt",
    "status",
];
// Same private bucket as lead attachments; the value stored is the path, not a URL
const STORAGE_BUCKET = process.env.SUPABASE_BUCKET || "lead-attachments";

// Matches the Proposal model in prisma/schema.prisma
const proposalSelect = {
    id: true,
    leadId: true,
    planId: true,
    amount: true,
    discount: true,
    terms: true,
    status: true,
    sentAt: true,
    viewedAt: true,
    signedAt: true,
    signerName: true,
    pdfUrl: true,
    signatureUrl: true,
    validTill: true,
    createdById: true,
    createdAt: true,
    updatedAt: true,
    lead: {
        select: { id: true, salon: true, owner: true, mobile: true, email: true },
    },
    plan: { select: { id: true, label: true } },
    createdBy: { select: { id: true, name: true } },
};

// Accepts "YYYY-MM-DD" (stored as midnight UTC) or a full ISO date-time
const toDate = (value) => {
    if (typeof value !== "string") return null;
    const date = new Date(
        /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00.000Z` : value,
    );
    return Number.isNaN(date.getTime()) ? null : date;
};

const toDateOnly = (value) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value || "")) return null;
    const date = new Date(`${value}T00:00:00.000Z`);
    return Number.isNaN(date.getTime()) ? null : date;
};

const isAmount = (value) =>
    typeof value === "number" && Number.isFinite(value) && value >= 0;
const netOf = (proposal) => Number(proposal.amount) - Number(proposal.discount);

const canTransition = (from, to) =>
    (PROPOSAL_TRANSITIONS[from] || []).includes(to);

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

    const now = new Date();
    const year = now.getUTCFullYear();
    const month = now.getUTCMonth();
    const today = new Date(Date.UTC(year, month, now.getUTCDate()));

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

// `end` is a date-only; the +1 day turns it into an exclusive bound for DateTime fields
const rangeWhere = (field, start, end) => {
    const where = {};
    if (start) where.gte = start;
    if (end) where.lt = new Date(end.getTime() + 86400000);
    return Object.keys(where).length ? { [field]: where } : {};
};

// Scopes proposal visibility by role and assigned territory
const proposalScope = (user) => buildProposalScope(user);

const findVisibleProposal = (id, user) =>
    prisma.proposal.findFirst({
        where: { id, ...proposalScope(user) },
        select: proposalSelect,
    });

// Checks the Generate/Edit Proposal form fields from req.body.
// Create (isCreate = true) needs leadId and amount; Edit only checks what is sent.
// Returns { data } when OK, or { error, status } with a message.
const readProposalBody = async (body, isCreate, user) => {
    const data = {};

    if (isCreate || body.leadId !== undefined) {
        if (!isUuid(body.leadId)) return { error: "leadId is required" };
        const lead = await prisma.lead.findUnique({
            where: { id: body.leadId },
            select: { execId: true, qcLocked: true },
        });
        if (!lead) return { error: "Lead not found", status: 404 };
        if (lead.qcLocked) return { error: "This lead is locked for QC. Its proposals cannot be changed.", status: 409 };
        data.leadId = body.leadId;
    }

    if (body.planId !== undefined) {
        if (body.planId !== null) {
            if (!isUuid(body.planId)) return { error: "planId must be a valid id" };
            const plan = await prisma.master.findFirst({
                where: { id: body.planId, type: "plans", active: true },
                select: { id: true },
            });
            if (!plan) return { error: "planId must be an active plan" };
        }
        data.planId = body.planId;
    }

    if (isCreate || body.amount !== undefined) {
        const amount = Number(body.amount);
        if (!Number.isFinite(amount) || amount <= 0) {
            return { error: "amount must be a positive number" };
        }
        data.amount = amount;
    }

    if (body.discount !== undefined) {
        const discount = Number(body.discount);
        if (!isAmount(discount)) {
            return { error: "discount must be a number 0 or more" };
        }
        data.discount = discount;
    }

    // Resolved amount for the discount check: new value, or the row's when editing
    const checkAmount = data.amount ?? body.__existing?.amount;
    if (checkAmount !== undefined && data.discount > Number(checkAmount)) {
        return { error: "discount cannot be more than the amount" };
    }

    const effectiveDiscount =
        data.discount !== undefined ? data.discount : body.__existing?.discount;
    const discountBeingChanged =
        data.discount !== undefined ||
        (data.amount !== undefined && Number(effectiveDiscount) > 0);

    if (
        discountBeingChanged &&
        checkAmount !== undefined &&
        Number(effectiveDiscount) > 0
    ) {
        const authCheck = validateDiscountAuthority({
            user,
            amount: checkAmount,
            discount: effectiveDiscount,
        });
        if (!authCheck.allowed) {
            return { error: authCheck.message, status: authCheck.status || 403 };
        }
    }

    if (body.validTill !== undefined) {
        if (body.validTill === null || body.validTill === "") {
            data.validTill = null;
        } else {
            const validTill = toDate(body.validTill);
            if (!validTill)
                return { error: "validTill must be a date like YYYY-MM-DD" };
            data.validTill = validTill;
        }
    }

    if (body.terms !== undefined) {
        if (body.terms !== null && typeof body.terms !== "string") {
            return { error: "terms must be text" };
        }
        data.terms = body.terms?.trim() || null;
    }

    if (body.status !== undefined && !isCreate) {
        if (!PROPOSAL_STATUSES.includes(body.status)) {
            return {
                error: `status must be one of: ${PROPOSAL_STATUSES.join(", ")}`,
            };
        }
        data.status = body.status;
    }

    return { data };
};

// The timestamp each status move records
const STATUS_TIMESTAMPS = { SENT: "sentAt", VIEWED: "viewedAt", SIGNED: "signedAt" };

// GET /api/proposals?status=&leadId=&page=&limit=&q=&sort=
export const getProposals = async (req, res, next) => {
    try {
        const { status, leadId, q } = req.query;
        const filters = [proposalScope(req.user)];

        if (status !== undefined) {
            if (!PROPOSAL_STATUSES.includes(status)) {
                return fail(
                    res,
                    400,
                    `status must be one of: ${PROPOSAL_STATUSES.join(", ")}`,
                );
            }
            filters.push({ status });
        }

        if (leadId !== undefined) {
            if (!isUuid(leadId)) return fail(res, 400, "leadId must be a valid id");
            filters.push({ leadId });
        }

        const searchText = String(q || "").trim();
        if (searchText) {
            filters.push({
                OR: [
                    { signerName: { contains: searchText, mode: "insensitive" } },
                    { terms: { contains: searchText, mode: "insensitive" } },
                    { lead: { salon: { contains: searchText, mode: "insensitive" } } },
                    { lead: { owner: { contains: searchText, mode: "insensitive" } } },
                    { lead: { mobile: { contains: searchText } } },
                    { lead: { email: { contains: searchText, mode: "insensitive" } } },
                    { plan: { label: { contains: searchText, mode: "insensitive" } } },
                ],
            });
        }

        const [sortField = "createdAt", sortDirection = "desc"] = String(
            req.query.sort || "createdAt:desc",
        ).split(":");

        if (
            !SORT_FIELDS.includes(sortField) ||
            !["asc", "desc"].includes(sortDirection)
        ) {
            return fail(res, 400, "Invalid sort parameter");
        }

        const isAll = req.query.all === "true" || req.query.limit === "all";
        const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
        const limit = Math.min(
            100,
            Math.max(1, Number.parseInt(req.query.limit, 10) || 10),
        );
        const where = { AND: filters };

        const [total, proposals] = await Promise.all([
            prisma.proposal.count({ where }),
            prisma.proposal.findMany({
                where,
                select: proposalSelect,
                orderBy: [{ [sortField]: sortDirection }, { id: "asc" }],
                ...(isAll ? {} : { skip: (page - 1) * limit, take: limit }),
            }),
        ]);

        const totalPages = Math.ceil(total / (isAll ? Math.max(total, 1) : limit));

        return res.status(200).json({
            success: true,
            data: proposals,
            meta: {
                page: isAll ? 1 : page,
                limit: isAll ? total : limit,
                total,
                totalPages: isAll ? 1 : totalPages,
            },
            // Backwards compatibility for existing contracts expecting top-level paging fields
            page: isAll ? 1 : page,
            limit: isAll ? total : limit,
            total,
            pages: isAll ? 1 : totalPages,
        });
    } catch (error) {
        return next(error);
    }
};

// GET /api/proposals/stats -> KPI cards: sent, signed, awaiting, pipeline value
// sent/signed are scoped to the range; awaiting + pipelineValue are the current board state
export const getProposalStats = async (req, res, next) => {
    try {
        const { type, start, end, error } = getStatsRange(req.query);
        if (error) return fail(res, 400, error);

        const scope = proposalScope(req.user);

        const [sent, signed, awaitingRows] = await Promise.all([
            prisma.proposal.count({
                where: { AND: [scope, rangeWhere("sentAt", start, end)] },
            }),
            prisma.proposal.count({
                where: {
                    AND: [
                        scope,
                        { status: "SIGNED" },
                        rangeWhere("signedAt", start, end),
                    ],
                },
            }),
            prisma.proposal.findMany({
                where: { ...scope, status: { in: AWAITING_STATUSES } },
                select: { amount: true, discount: true },
            }),
        ]);

        const pipelineValue = awaitingRows.reduce((sum, p) => sum + netOf(p), 0);

        res.status(200).json({
            success: true,
            range: { type, start: start?.toISOString() ?? null, end: end?.toISOString() ?? null },
            sent,
            signed,
            awaiting: awaitingRows.length,
            pipelineValue,
        });
    } catch (error) {
        return next(error);
    }
};

// GET /api/proposals/:id
export const getProposalById = async (req, res, next) => {
    try {
        const { id } = req.params;
        if (!isUuid(id)) return fail(res, 404, "Proposal not found");

        const proposal = await findVisibleProposal(id, req.user);
        if (!proposal) return fail(res, 404, "Proposal not found");

        res.status(200).json({ success: true, data: proposal });
    } catch (error) {
        return next(error);
    }
};

// POST /api/proposals  body: { leadId, planId?, amount, discount?, validTill?, terms? }
export const createProposal = async (req, res, next) => {
    try {
        const { data, error, status } = await readProposalBody(
            req.body,
            true,
            req.user,
        );
        if (error) return fail(res, status || 400, error);

        const proposal = await prisma.proposal.create({
            data: { ...data, createdById: req.user.id },
            select: proposalSelect,
        });

        res.status(201).json({ success: true, data: proposal });
    } catch (error) {
        return next(error);
    }
};

// PUT /api/proposals/:id
// Edit fields while DRAFT, or move status: DRAFT->SENT->VIEWED->NEGOTIATION->SIGNED
export const updateProposal = async (req, res, next) => {
    try {
        const { id } = req.params;
        if (!isUuid(id)) return fail(res, 404, "Proposal not found");

        const existing = await findVisibleProposal(id, req.user);
        if (!existing) return fail(res, 404, "Proposal not found");

        const body = {
            ...req.body,
            __existing: { amount: existing.amount, discount: existing.discount },
        };
        const { data, error, status } = await readProposalBody(
            body,
            false,
            req.user,
        );
        if (error) return fail(res, status || 400, error);
        if (!Object.keys(data).length) return fail(res, 400, "Nothing to update");

        const { status: newStatus, ...fields } = data;

        // Field edits are only allowed while the proposal is a draft
        if (Object.keys(fields).length && existing.status !== "DRAFT") {
            return fail(res, 400, "Only draft proposals can be edited");
        }

        if (newStatus !== undefined) {
            if (!canTransition(existing.status, newStatus)) {
                return fail(
                    res,
                    400,
                    `Cannot move from ${existing.status} to ${newStatus}`,
                );
            }
            fields.status = newStatus;
            const stamp = STATUS_TIMESTAMPS[newStatus];
            if (stamp && !existing[stamp]) fields[stamp] = new Date();
        }

        const proposal = await prisma.proposal.update({
            where: { id },
            data: fields,
            select: proposalSelect,
        });

        res.status(200).json({ success: true, data: proposal });
    } catch (error) {
        return next(error);
    }
};

// POST /api/proposals/:id/send  body: { channel: "email" | "whatsapp" }
// email   -> sends the proposal email via Nodemailer
// whatsapp -> returns a wa.me deep link the rep opens manually (no WhatsApp API yet)
// Marks SENT + sentAt when the proposal was still a draft.
export const sendProposal = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { channel } = req.body;

        if (!PROPOSAL_CHANNELS.includes(channel)) {
            return fail(
                res,
                400,
                `channel must be one of: ${PROPOSAL_CHANNELS.join(", ")}`,
            );
        }
        if (!isUuid(id)) return fail(res, 404, "Proposal not found");

        const proposal = await findVisibleProposal(id, req.user);
        if (!proposal) return fail(res, 404, "Proposal not found");
        if (proposal.status === "SIGNED") {
            return fail(res, 400, "Signed proposals cannot be re-sent");
        }

        const amount = netOf(proposal).toFixed(2);
        const result = {};

        if (channel === "email") {
            const to = proposal.lead?.email;
            if (!to) return fail(res, 400, "This lead has no email address");

            await sendEmail({
                to,
                subject: `Your ZippSalon proposal — ${proposal.plan?.label ?? "plan"}`,
                html: `
          <div style="font-family:Arial,sans-serif;padding:24px;color:#111827;">
            <h2 style="margin-top:0;">ZippSalon Proposal</h2>
            <p>Hi ${proposal.lead.owner},</p>
            <p>Here's your proposal for <b>${proposal.lead.salon}</b>:</p>
            <ul>
              <li>Plan: <b>${proposal.plan?.label ?? "—"}</b></li>
              <li>Total: <b>₹${amount}</b></li>
              ${proposal.validTill ? `<li>Valid till: <b>${proposal.validTill.toISOString().slice(0, 10)}</b></li>` : ""}
            </ul>
            ${proposal.terms ? `<p>${proposal.terms}</p>` : ""}
            <p>— The ZippSalon team</p>
          </div>`,
            });
            result.sentTo = to;
        } else {
            // WhatsApp: no API integration yet — return a deep link with the lead's number
            const mobile = proposal.lead?.mobile;
            if (!mobile) return fail(res, 400, "This lead has no mobile number");
            const text = encodeURIComponent(
                `Hi ${proposal.lead.owner}, your ZippSalon proposal (${proposal.plan?.label ?? "plan"}) is ready — total ₹${amount}.`,
            );
            result.whatsappLink = `https://wa.me/${mobile.replace(/\D/g, "")}?text=${text}`;
        }

        const data = {};
        if (proposal.status === "DRAFT") data.status = "SENT";
        if (!proposal.sentAt) data.sentAt = new Date();

        const updated = await prisma.proposal.update({
            where: { id },
            data,
            select: proposalSelect,
        });

        res.status(200).json({ success: true, data: updated, ...result });
    } catch (error) {
        if (error.message?.includes("EMAIL_USER")) {
            return fail(res, 500, "Email is not configured in .env");
        }
        return next(error);
    }
};

// GET /api/proposals/:id/pdf — generates the proposal PDF on demand and streams it
export const getProposalPdf = async (req, res, next) => {
    try {
        const { id } = req.params;
        if (!isUuid(id)) return fail(res, 404, "Proposal not found");

        const proposal = await findVisibleProposal(id, req.user);
        if (!proposal) return fail(res, 404, "Proposal not found");

        const doc = new PDFDocument({ size: "A4", margin: 50 });
        res.setHeader("Content-Type", "application/pdf");
        res.setHeader(
            "Content-Disposition",
            `attachment; filename="proposal-${id.slice(0, 8)}.pdf"`,
        );
        doc.pipe(res);

        doc.fontSize(22).fillColor("#7c3aed").text("ZippSalon", { align: "left" });
        doc.moveDown(0.5).fontSize(14).fillColor("#111827").text("Proposal");
        doc.moveDown();

        doc.fontSize(11).fillColor("#374151");
        doc.text(`Salon: ${proposal.lead?.salon ?? "—"}`);
        doc.text(`Contact: ${proposal.lead?.owner ?? "—"}`);
        if (proposal.lead?.email) doc.text(`Email: ${proposal.lead.email}`);
        if (proposal.lead?.mobile) doc.text(`Mobile: ${proposal.lead.mobile}`);
        doc.moveDown();

        doc.fontSize(12).fillColor("#111827").text("Plan details", { underline: true });
        doc.moveDown(0.5).fontSize(11).fillColor("#374151");
        doc.text(`Plan: ${proposal.plan?.label ?? "—"}`);
        doc.text(`Amount: ₹${Number(proposal.amount).toFixed(2)}`);
        if (Number(proposal.discount) > 0) {
            doc.text(`Discount: -₹${Number(proposal.discount).toFixed(2)}`);
            doc.text(`Total: ₹${netOf(proposal).toFixed(2)}`);
        }
        if (proposal.validTill) {
            doc.text(`Valid till: ${proposal.validTill.toISOString().slice(0, 10)}`);
        }
        doc.moveDown();

        if (proposal.terms) {
            doc.fontSize(12).fillColor("#111827").text("Terms", { underline: true });
            doc.moveDown(0.5).fontSize(10).fillColor("#374151").text(proposal.terms);
            doc.moveDown();
        }

        if (proposal.status === "SIGNED") {
            doc
                .fontSize(12)
                .fillColor("#16a34a")
                .text(
                    `Signed by ${proposal.signerName ?? "—"} on ${proposal.signedAt?.toISOString().slice(0, 10) ?? "—"
                    }`,
                );
        }

        doc.end();
    } catch (error) {
        return next(error);
    }
};

// POST /api/proposals/:id/sign
// body: { signerName, signatureImage } — signatureImage is a base64 PNG
export const signProposal = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { signerName, signatureImage } = req.body;

        if (typeof signerName !== "string" || !signerName.trim()) {
            return fail(res, 400, "signerName is required");
        }
        if (typeof signatureImage !== "string" || !signatureImage) {
            return fail(res, 400, "signatureImage is required (base64 PNG)");
        }

        // Accepts either raw base64 or a data URL
        const base64 = signatureImage.replace(/^data:image\/\w+;base64,/, "");
        const buffer = Buffer.from(base64, "base64");
        if (!buffer.length || buffer.length > 2 * 1024 * 1024) {
            return fail(res, 400, "signatureImage must be a PNG under 2 MB");
        }

        if (!isUuid(id)) return fail(res, 404, "Proposal not found");
        const proposal = await findVisibleProposal(id, req.user);
        if (!proposal) return fail(res, 404, "Proposal not found");
        if (!canTransition(proposal.status, "SIGNED")) {
            return fail(
                res,
                400,
                `Cannot sign a ${proposal.status.toLowerCase()} proposal`,
            );
        }

        const path = `proposals/${id}/signature.png`;
        const { error: uploadError } = await supabase.storage
            .from(STORAGE_BUCKET)
            .upload(path, buffer, { contentType: "image/png", upsert: true });
        if (uploadError) {
            console.error("Supabase signature upload error:", uploadError);
            return fail(res, 500, "Unable to save signature");
        }

        const updated = await prisma.proposal.update({
            where: { id },
            data: {
                status: "SIGNED",
                signerName: signerName.trim(),
                signatureUrl: path,
                signedAt: new Date(),
            },
            select: proposalSelect,
        });

        const owner = await prisma.lead.findUnique({
            where: { id: updated.leadId },
            select: { execId: true },
        });

        await notifyUsers(
            [updated.createdById, owner?.execId],
            {
                type: "proposal_signed",
                title: `${updated.lead.salon} signed the proposal`,
                subtitle: `Signed by ${updated.signerName}`,
                entityType: "proposal",
                entityId: updated.id,
            },
            req.user.id,
        );

        await automateDealClosure({
            proposal: updated,
            actorId: req.user.id,
        });

        res.status(200).json({ success: true, data: updated });
    } catch (error) {
        return next(error);
    }
};

// DELETE /api/proposals/:id — drafts only
export const deleteProposal = async (req, res, next) => {
    try {
        const { id } = req.params;
        if (!isUuid(id)) return fail(res, 404, "Proposal not found");

        const proposal = await findVisibleProposal(id, req.user);
        if (!proposal) return fail(res, 404, "Proposal not found");
        if (proposal.status !== "DRAFT") {
            return fail(res, 400, "Only draft proposals can be deleted");
        }

        await prisma.proposal.delete({ where: { id } });

        res.status(200).json({ success: true, message: "Proposal deleted" });
    } catch (error) {
        return next(error);
    }
};
