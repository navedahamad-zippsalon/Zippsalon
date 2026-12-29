// Reports controller (Module 7)
import PDFDocument from "pdfkit";
import ExcelJS from "exceljs";
import prisma from "../lib/prisma.js";
import { sendEmail } from "../lib/mailer.js";
import { fail } from "../lib/helpers.js";
import { buildLeadScope, buildProposalScope } from "../lib/dataIsolation.js";
import { buildClosureEventFilter, buildActiveTaskScope } from "../lib/salesAnalytics.js";
import { ROLE_RANK } from "../lib/hierarchy.js";

// ---------------------------------------------------------------
// SETTINGS
// ---------------------------------------------------------------

// Same range names as the dashboard, so the frontend can reuse one dropdown
const RANGES = ["today", "7d", "mtd", "qtd"];

const RANGE_LABELS = {
    today: "Today",
    "7d": "Last 7 days",
    mtd: "Month to date",
    qtd: "Quarter to date",
};

// The 4 downloadable reports (the :type in /reports/:type/download)
// defaultRange is used when the frontend does not send ?range=
const REPORT_TYPES = {
    daily: { title: "Daily Report", defaultRange: "today" },
    weekly: { title: "Weekly Report", defaultRange: "7d" },
    "executive-performance": { title: "Executive Performance Report", defaultRange: "mtd" },
    "lost-reason": { title: "Lost Reason Report", defaultRange: "mtd" },
};

const FORMATS = ["pdf", "xlsx"];

const CONTENT_TYPES = {
    pdf: "application/pdf",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

const MAX_RECIPIENTS = 10;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Day boundaries are worked out in this timezone (330 minutes = India, UTC+5:30)
const configuredOffset = Number(process.env.APP_UTC_OFFSET_MINUTES || 330);
const OFFSET_MINUTES = Number.isFinite(configuredOffset) ? configuredOffset : 330;
const OFFSET_MS = OFFSET_MINUTES * 60 * 1000;

const toNumber = (value) => Number(value ?? 0);
const round1 = (value) => Math.round(value * 10) / 10;
const percentOf = (part, whole) => (whole > 0 ? round1((part / whole) * 100) : 0);

// What a proposal is really worth: amount minus discount
const netOf = (proposal) => toNumber(proposal.amount) - toNumber(proposal.discount);

// Scopes active lead data by user territory and role
const leadBase = (user) => ({
    status: "ACTIVE",
    ...buildLeadScope(user),
});

// Proposals: active proposals matching user's territory scope
const proposalScope = (user) => ({
    ...buildProposalScope(user),
});

// Tasks: tasks matching user's territory scope
const taskScope = buildActiveTaskScope;

// Dates

const wallClock = (date = new Date()) => new Date(date.getTime() + OFFSET_MS);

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
    else if (range === "7d") start = startOfWallDay(year, month, day - 6);
    else if (range === "mtd") start = startOfWallDay(year, month, 1);
    else start = startOfWallDay(year, Math.floor(month / 3) * 3, 1);

    return { range, start, end };
};

// "2026-10-31" in our timezone, used in file names
const dateStamp = () => wallClock().toISOString().slice(0, 10);

// ---------------------------------------------------------------
// DATA QUERIES
// ---------------------------------------------------------------

// Your Lead table has no "closedAt" column, so (like the dashboard) we read the
// timeline entry "Stage changed from X to Won/Lost" or the automatic "deal_won"
// entry from proposal signing to know WHEN a lead closed.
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
            lead: {
                select: {
                    execId: true,
                    exec: { select: { name: true } },
                    lostReason: { select: { label: true } },
                },
            },
        },
        orderBy: { createdAt: "asc" },
    });

    // If a lead was moved there more than once, keep the latest move
    const byLead = new Map();
    for (const entry of entries) byLead.set(entry.leadId, entry);

    return [...byLead.values()];
};

// Money that was really earned = proposals that were SIGNED inside the range
const getSignedProposals = (user, start, end) =>
    prisma.proposal.findMany({
        where: {
            AND: [proposalScope(user), { status: "SIGNED", signedAt: { gte: start, lte: end } }],
        },
        select: {
            amount: true,
            discount: true,
            lead: {
                select: {
                    execId: true,
                    exec: { select: { name: true } },
                    city: { select: { label: true } },
                },
            },
        },
    });

// 7.1 data: revenue per city, biggest first
const buildCityRevenue = async (user, start, end) => {
    const proposals = await getSignedProposals(user, start, end);

    const byCity = new Map();
    for (const proposal of proposals) {
        const city = proposal.lead?.city?.label ?? "Unknown";
        const row = byCity.get(city) ?? { city, revenue: 0, deals: 0 };
        row.revenue += netOf(proposal);
        row.deals += 1;
        byCity.set(city, row);
    }

    const rows = [...byCity.values()].sort((a, b) => b.revenue - a.revenue);
    const total = rows.reduce((sum, row) => sum + row.revenue, 0);

    return {
        rows: rows.map((row) => ({ ...row, percent: percentOf(row.revenue, total) })),
        total,
    };
};

// 7.2 data: why deals were lost, most common first
const buildLostReasons = async (user, start, end) => {
    const lost = await getClosedLeads(user, "Lost", start, end);

    const byReason = new Map();
    for (const entry of lost) {
        const reason = entry.lead.lostReason?.label ?? "Not specified";
        byReason.set(reason, (byReason.get(reason) ?? 0) + 1);
    }

    const total = lost.length;
    const rows = [...byReason.entries()]
        .map(([reason, count]) => ({ reason, count, percent: percentOf(count, total) }))
        .sort((a, b) => b.count - a.count);

    return { rows, total };
};

// Executive performance: one row per salesperson
const buildExecutivePerformance = async (user, start, end) => {
    const [won, lost, signed] = await Promise.all([
        getClosedLeads(user, "Won", start, end),
        getClosedLeads(user, "Lost", start, end),
        getSignedProposals(user, start, end),
    ]);

    const byExec = new Map();
    const rowFor = (execId, name) => {
        const key = execId ?? "none";
        if (!byExec.has(key)) {
            byExec.set(key, { executive: name ?? "Unassigned", won: 0, lost: 0, revenue: 0 });
        }
        return byExec.get(key);
    };

    for (const entry of won) rowFor(entry.lead.execId, entry.lead.exec?.name).won += 1;
    for (const entry of lost) rowFor(entry.lead.execId, entry.lead.exec?.name).lost += 1;
    for (const proposal of signed) {
        rowFor(proposal.lead?.execId, proposal.lead?.exec?.name).revenue += netOf(proposal);
    }

    return [...byExec.values()]
        .map((row) => ({ ...row, winRate: percentOf(row.won, row.won + row.lost) }))
        .sort((a, b) => b.revenue - a.revenue || b.won - a.won);
};

// Daily / Weekly summary: a short list of numbers
const buildSummary = async (user, start, end) => {
    const [newLeads, won, lost, signed, proposalsSent, tasksDone] = await Promise.all([
        prisma.lead.count({ where: { ...leadBase(user), createdAt: { gte: start, lte: end } } }),
        getClosedLeads(user, "Won", start, end),
        getClosedLeads(user, "Lost", start, end),
        getSignedProposals(user, start, end),
        prisma.proposal.count({
            where: { AND: [proposalScope(user), { sentAt: { gte: start, lte: end } }] },
        }),
        prisma.task.count({
            where: {
                AND: [taskScope(user), { status: "DONE", completedAt: { gte: start, lte: end } }],
            },
        }),
    ]);

    return [
        { metric: "New leads", value: newLeads },
        { metric: "Deals won", value: won.length },
        { metric: "Deals lost", value: lost.length },
        { metric: "Proposals sent", value: proposalsSent },
        { metric: "Proposals signed", value: signed.length },
        {
            metric: "Revenue signed",
            value: signed.reduce((sum, proposal) => sum + netOf(proposal), 0),
            types: { value: "currency" }, // this one cell is money, the rest are counts
        },
        { metric: "Tasks completed", value: tasksDone },
    ];
};

// ---------------------------------------------------------------
// ONE SHAPE FOR EVERY REPORT:  { title, rangeLabel, columns, rows }
// columns[].type is "text" | "number" | "currency" | "percent"
// ---------------------------------------------------------------
const buildReport = async (type, user, rangeValue) => {
    const definition = REPORT_TYPES[type];
    if (!definition) {
        return {
            status: 404,
            error: `Unknown report type. Use one of: ${Object.keys(REPORT_TYPES).join(", ")}`,
        };
    }

    const { range, start, end, error } = readRange(rangeValue, definition.defaultRange);
    if (error) return { status: 400, error };

    const base = { title: definition.title, rangeLabel: RANGE_LABELS[range] };
    let report;

    if (type === "daily" || type === "weekly") {
        report = {
            ...base,
            columns: [
                { header: "Metric", key: "metric", type: "text" },
                { header: "Value", key: "value", type: "number" },
            ],
            rows: await buildSummary(user, start, end),
        };
    } else if (type === "executive-performance") {
        const userRank = user?.role ? (ROLE_RANK[user.role] ?? 0) : 100;
        if (userRank < 60) {
            return {
                status: 403,
                error: "Executive performance reports are restricted to management (Regional Sales Manager or higher).",
            };
        }
        report = {
            ...base,
            columns: [
                { header: "Executive", key: "executive", type: "text" },
                { header: "Won", key: "won", type: "number" },
                { header: "Lost", key: "lost", type: "number" },
                { header: "Win rate", key: "winRate", type: "percent" },
                { header: "Revenue signed", key: "revenue", type: "currency" },
            ],
            rows: await buildExecutivePerformance(user, start, end),
        };
    } else {
        const { rows } = await buildLostReasons(user, start, end);
        report = {
            ...base,
            columns: [
                { header: "Lost reason", key: "reason", type: "text" },
                { header: "Deals lost", key: "count", type: "number" },
                { header: "Share", key: "percent", type: "percent" },
            ],
            rows,
        };
    }

    return { report, range, start, end };
};

// ---------------------------------------------------------------
// FILE MAKERS  (both return a Buffer, so we can download OR email it)
// ---------------------------------------------------------------

const typeOf = (column, row) => row.types?.[column.key] ?? column.type;

// Text shown inside the PDF.
// pdfkit's built-in font cannot draw the rupee sign (it prints a wrong character),
// so the PDF uses "Rs." instead.
const formatForPdf = (value, type) => {
    if (type === "currency") return `Rs. ${Math.round(toNumber(value)).toLocaleString("en-IN")}`;
    if (type === "percent") return `${toNumber(value)}%`;
    if (type === "number") return toNumber(value).toLocaleString("en-IN");
    return String(value ?? "");
};

const makePdf = (report) =>
    new Promise((resolve, reject) => {
        const doc = new PDFDocument({ size: "A4", margin: 50 });
        const chunks = [];
        doc.on("data", (chunk) => chunks.push(chunk));
        doc.on("end", () => resolve(Buffer.concat(chunks)));
        doc.on("error", reject);

        const generated = wallClock().toISOString().slice(0, 16).replace("T", " ");

        doc.fontSize(22).fillColor("#7c3aed").text("ZippSalon");
        doc.moveDown(0.3).fontSize(16).fillColor("#111827").text(report.title);
        doc.moveDown(0.2)
            .fontSize(10)
            .fillColor("#6b7280")
            .text(`${report.rangeLabel}   |   Generated ${generated}`);
        doc.moveDown();

        const left = doc.page.margins.left;
        const tableWidth = doc.page.width - left - doc.page.margins.right;
        const colWidth = tableWidth / report.columns.length;
        const rowHeight = 24;

        const drawRow = (cells, { header = false } = {}) => {
            // Start a new page when the row would run past the bottom margin
            if (doc.y + rowHeight > doc.page.height - doc.page.margins.bottom) {
                doc.addPage();
            }
            const y = doc.y;

            if (header) doc.rect(left, y, tableWidth, rowHeight).fill("#f3f4f6");

            doc.fontSize(10)
                .font(header ? "Helvetica-Bold" : "Helvetica")
                .fillColor(header ? "#111827" : "#374151");

            cells.forEach((cell, index) => {
                doc.text(cell.text, left + index * colWidth + 6, y + 7, {
                    width: colWidth - 12,
                    height: rowHeight - 8,
                    ellipsis: true,
                    lineBreak: false,
                    align: cell.align,
                });
            });

            doc.x = left;
            doc.y = y + rowHeight;
        };

        drawRow(
            report.columns.map((column, index) => ({
                text: column.header,
                align: index === 0 ? "left" : "right",
            })),
            { header: true },
        );

        if (report.rows.length === 0) {
            doc.moveDown().fontSize(11).fillColor("#6b7280").text("No data for this period.", left);
        }

        for (const row of report.rows) {
            drawRow(
                report.columns.map((column, index) => ({
                    text: formatForPdf(row[column.key], typeOf(column, row)),
                    align: index === 0 ? "left" : "right",
                })),
            );
        }

        doc.end();
    });

const EXCEL_FORMATS = {
    currency: '"₹"#,##0', // Excel can show the rupee sign, only the PDF cannot
    percent: '0.0"%"',
    number: "#,##0",
};

const makeExcel = async (report) => {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = "ZippSalon";

    const sheet = workbook.addWorksheet(report.title.slice(0, 31)); // sheet names max 31 chars

    sheet.addRow([report.title]).font = { bold: true, size: 14 };
    sheet.addRow([report.rangeLabel]).font = { color: { argb: "FF6B7280" } };
    sheet.addRow([]);

    const headerRow = sheet.addRow(report.columns.map((column) => column.header));
    headerRow.font = { bold: true };
    headerRow.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF3F4F6" } };

    for (const row of report.rows) {
        const excelRow = sheet.addRow(report.columns.map((column) => row[column.key]));
        report.columns.forEach((column, index) => {
            const format = EXCEL_FORMATS[typeOf(column, row)];
            if (format) excelRow.getCell(index + 1).numFmt = format;
        });
    }

    sheet.columns.forEach((column) => {
        column.width = 24;
    });

    return Buffer.from(await workbook.xlsx.writeBuffer());
};

const makeFile = async (type, report, format) => ({
    buffer: format === "pdf" ? await makePdf(report) : await makeExcel(report),
    contentType: CONTENT_TYPES[format],
    filename: `${type}-report-${dateStamp()}.${format}`,
});

// ---------------------------------------------------------------
// 7.1  GET /api/reports/city-revenue?range=today|7d|mtd|qtd
// City-wise revenue chart
// ---------------------------------------------------------------
export const getCityRevenue = async (req, res, next) => {
    try {
        const { range, start, end, error } = readRange(req.query.range, "mtd");
        if (error) return fail(res, 400, error);

        const { rows, total } = await buildCityRevenue(req.user, start, end);

        return res.status(200).json({
            success: true,
            data: rows,
            meta: { range, from: start, to: end, total },
        });
    } catch (error) {
        return next(error);
    }
};

// ---------------------------------------------------------------
// 7.2  GET /api/reports/lost-reasons?range=today|7d|mtd|qtd
// Lost reason breakdown chart
// ---------------------------------------------------------------
export const getLostReasons = async (req, res, next) => {
    try {
        const { range, start, end, error } = readRange(req.query.range, "mtd");
        if (error) return fail(res, 400, error);

        const { rows, total } = await buildLostReasons(req.user, start, end);

        return res.status(200).json({
            success: true,
            data: rows,
            meta: { range, from: start, to: end, total },
        });
    } catch (error) {
        return next(error);
    }
};

// ---------------------------------------------------------------
// 7.3  GET /api/reports/:type/download?format=pdf|xlsx&range=today|7d|mtd|qtd
// type = daily | weekly | executive-performance | lost-reason
// ---------------------------------------------------------------
export const downloadReport = async (req, res, next) => {
    try {
        const format = String(req.query.format || "pdf").toLowerCase();
        if (!FORMATS.includes(format)) {
            return fail(res, 400, `format must be one of: ${FORMATS.join(", ")}`);
        }

        const result = await buildReport(req.params.type, req.user, req.query.range);
        if (result.error) return fail(res, result.status, result.error);

        const file = await makeFile(req.params.type, result.report, format);

        res.setHeader("Content-Type", file.contentType);
        res.setHeader("Content-Disposition", `attachment; filename="${file.filename}"`);
        return res.status(200).send(file.buffer);
    } catch (error) {
        return next(error);
    }
};

// ---------------------------------------------------------------
// 7.4  POST /api/reports/email
// body: { type, recipients: ["a@x.com"], range, format? }
// ---------------------------------------------------------------
export const emailReport = async (req, res, next) => {
    try {
        const { type, recipients, range, format: rawFormat } = req.body ?? {};

        if (!type) return fail(res, 400, "type is required");

        const format = String(rawFormat || "pdf").toLowerCase();
        if (!FORMATS.includes(format)) {
            return fail(res, 400, `format must be one of: ${FORMATS.join(", ")}`);
        }

        // Clean the list: trim, lowercase, remove duplicates
        const list = Array.isArray(recipients)
            ? [...new Set(recipients.map((item) => String(item).trim().toLowerCase()).filter(Boolean))]
            : [];

        if (list.length === 0) {
            return fail(res, 400, "recipients must be a non-empty array of email addresses");
        }
        if (list.length > MAX_RECIPIENTS) {
            return fail(res, 400, `You can email at most ${MAX_RECIPIENTS} recipients at a time`);
        }

        const invalid = list.filter((email) => !EMAIL_PATTERN.test(email));
        if (invalid.length > 0) {
            return fail(res, 400, `Invalid email address: ${invalid.join(", ")}`);
        }

        const result = await buildReport(type, req.user, range);
        if (result.error) return fail(res, result.status, result.error);

        const file = await makeFile(type, result.report, format);
        const { title, rangeLabel } = result.report;

        try {
            await sendEmail({
                to: list.join(", "),
                subject: `${title} - ${rangeLabel}`,
                text: `Hello,\n\nPlease find the ${title} (${rangeLabel}) attached.\n\nZippSalon`,
                html: `<p>Hello,</p><p>Please find the <b>${title}</b> (${rangeLabel}) attached.</p><p>ZippSalon</p>`,
                attachments: [
                    { filename: file.filename, content: file.buffer, contentType: file.contentType },
                ],
            });
        } catch (mailError) {
            console.error("Report email error:", mailError);
            return fail(
                res,
                502,
                "The report was created but the email could not be sent. Check EMAIL_USER and EMAIL_PASS in your .env file.",
            );
        }

        return res.status(200).json({
            success: true,
            message: `Report sent to ${list.length} recipient${list.length === 1 ? "" : "s"}`,
        });
    } catch (error) {
        return next(error);
    }
};
