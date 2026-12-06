import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";
import type { Response } from "express";
import { prisma } from "../../infrastructure/database/prisma";
import { reportDefinitions } from "./reports.access";
import { reportsService } from "./reports.service";
import type { ReportActor } from "./reports.data.service";
import type { ReportQuery } from "./reports.validation";
import { projectReportRow, reportColumnDefinitions, sanitizeReportValue } from "./reports.columns";

type ExportFormat = "csv" | "xlsx" | "pdf" | "html";

type ReportRow = Record<string, unknown>;

const displayName = (type: string) => reportDefinitions.find((definition) => definition.type === type)?.label ?? "Report";

function safeFilename(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "report";
}

function filename(type: string, query: ReportQuery, format: ExportFormat) {
  const range = query.startDate && query.endDate
    ? `-${query.startDate}-to-${query.endDate}`
    : query.startDate ? `-from-${query.startDate}`
      : query.endDate ? `-through-${query.endDate}` : "";
  return `${safeFilename(displayName(type))}${range}.${format}`;
}

export function escapeReportCsvValue(value: unknown) {
  const numeric = typeof value === "number";
  let text = value instanceof Date ? value.toISOString() : value == null ? "" : String(value);
  if (!numeric && /^[\t\r\n ]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export function sanitizeReportSpreadsheetCell(value: unknown) {
  if (value instanceof Date) return value.toISOString();
  if (value == null) return "";
  if (typeof value === "number" || typeof value === "boolean") return value;
  const text = String(value);
  return /^[\t\r\n ]*[=+\-@]/.test(text) ? `'${text}` : text;
}

function flattenValue(value: unknown): string {
  if (value == null) return "";
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) {
    return value.map((item) => typeof item === "object" && item !== null
      ? flattenValue((item as Record<string, unknown>).name ?? (item as Record<string, unknown>).serviceName ?? (item as Record<string, unknown>).invoiceNumber ?? JSON.stringify(item))
      : flattenValue(item)).filter(Boolean).join("; ");
  }
  if (typeof value === "object") {
    const object = value as Record<string, unknown>;
    const name = object.name ?? object.firstName;
    if (name !== undefined) return [name, object.lastName].filter(Boolean).join(" ");
    return JSON.stringify(object);
  }
  return String(value);
}

function extractItems(result: unknown): ReportRow[] {
  if (Array.isArray(result)) return result.filter((item): item is ReportRow => typeof item === "object" && item !== null);
  if (!result || typeof result !== "object") return [];
  const object = result as Record<string, unknown>;
  for (const key of ["items", "attendances", "bookings", "customers", "services"]) {
    if (Array.isArray(object[key])) return (object[key] as unknown[]).filter((item): item is ReportRow => typeof item === "object" && item !== null);
  }
  return [];
}

function flattenMetrics(value: unknown, prefix = "", rows: ReportRow[] = []) {
  if (value == null || typeof value !== "object" || value instanceof Date) {
    if (prefix) rows.push({ metric: prefix, value: flattenValue(value) });
    return rows;
  }
  if (Array.isArray(value)) return rows;
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    if (key === "id" || key.endsWith("Id") || key.endsWith("_id")) continue;
    flattenMetrics(child, prefix ? `${prefix} / ${key}` : key, rows);
  }
  return rows;
}

async function* reportBatches(type: string, query: ReportQuery, user: ReportActor) {
  const limit = 100;
  let page = 1;
  let emitted = false;
  while (true) {
    const result = await reportsService.getReport(type, { ...query, page, limit }, user);
    let rows = extractItems(result);
    const object = result && typeof result === "object" ? result as Record<string, unknown> : {};
    if (!rows.length && page === 1) rows = flattenMetrics(object.summary ?? object.kpis ?? {});
    if (rows.length) {
      emitted = true;
      yield rows.map((row) => projectReportRow(type, sanitizeReportValue(row) as ReportRow));
    }
    const pagination = object.pagination as { totalPages?: number; hasNextPage?: boolean } | undefined;
    if (pagination?.totalPages) {
      if (page >= pagination.totalPages) break;
    } else if (pagination?.hasNextPage === false || rows.length < limit || !rows.length) {
      break;
    }
    page += 1;
  }
  if (!emitted) yield [];
}

function columnsFor(rows: ReportRow[]) {
  const keys = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  return keys.length ? keys : ["No records"];
}

function headerName(value: string) {
  return value.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").replace(/^./, (letter) => letter.toUpperCase());
}

function reportColumns(type: string, rows: ReportRow[]) {
  const configured = reportColumnDefinitions(type);
  if (configured.length) return configured.map(({ key, label }) => ({ key, label }));
  return columnsFor(rows).map((key) => ({ key, label: headerName(key) }));
}

async function salonName(query: ReportQuery, user: ReportActor) {
  const locationId = query.branchId ?? query.salonId;
  if (locationId) {
    const location = await prisma.salon.findUnique({ where: { id: locationId }, select: { name: true } });
    return location?.name ?? "Selected salon";
  }
  if (user.roles.some((role) => role === "VENDOR")) {
    const salon = await prisma.salon.findFirst({ where: { ownerId: user.userId, parentId: null }, select: { name: true } });
    return salon?.name ?? "Salon";
  }
  return "All salons";
}

function filtersText(query: ReportQuery) {
  const filters = Object.entries(query).filter(([key, value]) => value !== undefined && !["page", "limit", "sortBy", "sortOrder"].includes(key));
  return filters.map(([key, value]) => `${headerName(key).replace(/\s+Id$/, "")}: ${key.endsWith("Id") ? "Selected" : String(value)}`).join(" | ") || "No filters";
}

function setDownloadHeaders(res: Response, type: string, query: ReportQuery, format: ExportFormat) {
  const contentTypes: Record<ExportFormat, string> = {
    csv: "text/csv; charset=utf-8",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    pdf: "application/pdf",
    html: "text/html; charset=utf-8",
  };
  const file = filename(type, query, format);
  res.setHeader("Content-Type", contentTypes[format]);
  res.setHeader("Content-Disposition", `attachment; filename="${file}"`);
  res.setHeader("Cache-Control", "private, no-store");
}

function htmlEscape(value: unknown) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]!);
}

export const reportsExportService = {
  async generateWhatsAppAttachment(type: string, format: "pdf" | "xlsx", query: ReportQuery, user: ReportActor) {
    const generatedAt = new Date();
    const salon = await salonName(query, user);
    const rows: ReportRow[] = [];
    for await (const batch of reportBatches(type, { ...query, page: 1, limit: 100 }, user)) {
      if (rows.length + batch.length > 500) {
        throw Object.assign(new Error("This report exceeds the 500-record WhatsApp attachment limit. Download it and attach it through WhatsApp Web."), {
          status: 413,
          code: "WHATSAPP_REPORT_SIZE_LIMIT",
        });
      }
      rows.push(...batch);
    }
    const columns = reportColumns(type, rows);
    const file = filename(type, query, format);
    const mimeType = format === "pdf"
      ? "application/pdf"
      : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    let buffer: Buffer;
    if (format === "xlsx") {
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet("Report");
      sheet.addRow(["Report", displayName(type)]);
      sheet.addRow(["Salon", salon]);
      sheet.addRow(["Generated At", generatedAt.toISOString()]);
      sheet.addRow(["Filters", filtersText(query)]);
      sheet.addRow([]);
      sheet.addRow(columns.map(({ label }) => label));
      for (const row of rows) {
        sheet.addRow(columns.map(({ key }) => sanitizeReportSpreadsheetCell(row[key])));
      }
      buffer = Buffer.from(await workbook.xlsx.writeBuffer());
    } else {
      const document = new PDFDocument({ size: "A4", margin: 40 });
      const chunks: Buffer[] = [];
      const completed = new Promise<void>((resolve, reject) => {
        document.on("data", (chunk: Buffer | string) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
        document.once("end", resolve);
        document.once("error", reject);
      });
      document.fontSize(18).text(displayName(type));
      document.moveDown(0.3).fontSize(10).text(salon);
      document.text(`Generated: ${generatedAt.toISOString()}`);
      document.text(`Filters: ${filtersText(query)}`);
      document.moveDown();
      if (!rows.length) document.fontSize(10).text("No records found.");
      for (const row of rows) {
        const content = columns.map(({ key, label }) => `${label}: ${String(row[key] ?? "").slice(0, 1000)}`).join("  |  ");
        document.fontSize(9).text(content, { paragraphGap: 4 });
        if (document.y > 740) document.addPage();
      }
      document.end();
      await completed;
      buffer = Buffer.concat(chunks);
    }
    if (buffer.byteLength > 15 * 1024 * 1024) {
      throw Object.assign(new Error("This report exceeds the WhatsApp document size limit. Download and share it through WhatsApp Web."), {
        status: 413,
        code: "WHATSAPP_REPORT_SIZE_LIMIT",
      });
    }
    return { buffer, filename: file, mimeType, recordCount: rows.length };
  },

  async send(type: string, format: ExportFormat, query: ReportQuery, user: ReportActor, res: Response) {
    setDownloadHeaders(res, type, query, format);
    const generatedAt = new Date();
    const salon = await salonName(query, user);
    const batches = reportBatches(type, query, user);
    const first = await batches.next();
    const firstRows = first.value ?? [];
    const columns = reportColumns(type, firstRows);
    const metadata = [displayName(type), salon, generatedAt.toISOString(), filtersText(query)];

    if (format === "csv") {
      const csvColumns = ["Report Title", "Salon", "Generated At", "Filters", ...columns.map(({ label }) => label)];
      res.write("\uFEFF");
      res.write(`${csvColumns.map(escapeReportCsvValue).join(",")}\r\n`);
      const writeRows = (rows: ReportRow[]) => {
        for (const row of rows) {
          res.write([...metadata, ...columns.map(({ key }) => row[key] ?? "")].map(escapeReportCsvValue).join(",") + "\r\n");
        }
      };
      writeRows(firstRows);
      for await (const rows of batches) writeRows(rows);
      res.end();
      return;
    }

    if (format === "xlsx") {
      const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({ stream: res, useStyles: true, useSharedStrings: false });
      const sheet = workbook.addWorksheet("Report");
      sheet.addRow(["Report", displayName(type)]).commit();
      sheet.addRow(["Salon", salon]).commit();
      sheet.addRow(["Generated At", generatedAt.toISOString()]).commit();
      sheet.addRow(["Filters", filtersText(query)]).commit();
      sheet.addRow([]).commit();
      sheet.addRow(columns.map(({ label }) => label)).commit();
      const writeRows = (rows: ReportRow[]) => {
        for (const row of rows) sheet.addRow(columns.map(({ key }) => sanitizeReportSpreadsheetCell(row[key]))).commit();
      };
      writeRows(firstRows);
      for await (const rows of batches) writeRows(rows);
      sheet.commit();
      await workbook.commit();
      return;
    }

    if (format === "html") {
      res.write(`<!doctype html><html><head><meta charset="utf-8"><title>${htmlEscape(displayName(type))}</title><style>body{font:14px Arial,sans-serif;margin:24px;color:#222}h1{margin-bottom:4px}table{border-collapse:collapse;width:100%;margin-top:20px}th,td{border:1px solid #ccc;padding:6px;text-align:left;vertical-align:top}th{background:#eee}tr:nth-child(even){background:#fafafa}@media print{body{margin:0}thead{display:table-header-group}}</style></head><body>`);
      res.write(`<h1>${htmlEscape(displayName(type))}</h1><p>${htmlEscape(salon)} · ${htmlEscape(generatedAt.toISOString())}</p><p>${htmlEscape(filtersText(query))}</p><table><thead><tr>${columns.map((column) => `<th>${htmlEscape(column.label)}</th>`).join("")}</tr></thead><tbody>`);
      const writeRows = (rows: ReportRow[]) => {
        for (const row of rows) res.write(`<tr>${columns.map(({ key }) => `<td>${htmlEscape(row[key] ?? "")}</td>`).join("")}</tr>`);
      };
      if (!firstRows.length) res.write(`<tr><td colspan="${columns.length}">No records found.</td></tr>`);
      writeRows(firstRows);
      for await (const rows of batches) writeRows(rows);
      res.end("</tbody></table></body></html>");
      return;
    }

    const document = new PDFDocument({ size: "A4", margin: 40, bufferPages: false });
    document.pipe(res);
    document.fontSize(18).text(displayName(type));
    document.moveDown(0.3).fontSize(10).text(salon);
    document.text(`Generated: ${generatedAt.toISOString()}`);
    document.text(`Filters: ${filtersText(query)}`);
    document.moveDown();
    const writeRows = (rows: ReportRow[]) => {
      for (const row of rows) {
        const content = columns.map(({ key, label }) => `${label}: ${String(row[key] ?? "").slice(0, 1000)}`).join("  |  ");
        document.fontSize(9).text(content, { paragraphGap: 4 });
        if (document.y > 740) document.addPage();
      }
    };
    writeRows(firstRows);
    for await (const rows of batches) writeRows(rows);
    document.end();
  },
};
