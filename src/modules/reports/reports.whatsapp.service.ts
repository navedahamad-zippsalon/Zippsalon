import { prisma } from "../../infrastructure/database/prisma";
import { normalizePhone } from "../whatsapp/utils/phone";
import { whatsappService } from "../whatsapp/whatsapp.service";
import { reportsService } from "./reports.service";
import { reportsExportService } from "./reports.export.service";
import { reportDefinitions } from "./reports.access";
import { assertLocationAccess, type ReportActor } from "./reports.data.service";
import { sanitizeReportValue } from "./reports.columns";
import type { ReportQuery } from "./reports.validation";

const isAdmin = (user: ReportActor) => user.roles.some((role) => role === "ADMIN" || role === "SUPER_ADMIN");
const isVendor = (user: ReportActor) => user.roles.includes("VENDOR");
const fail = (status: number, code: string, message: string): never => {
  throw Object.assign(new Error(message), { status, code });
};

async function connectedSalonConnection(query: ReportQuery, user: ReportActor) {
  await assertLocationAccess(query, user);
  const where: Record<string, unknown> = { status: "CONNECTED" };
  if (!isAdmin(user)) {
    if (!isVendor(user)) return null;
    where.vendorId = user.userId;
  }
  const locationId = query.branchId ?? query.salonId;
  if (locationId) {
    const location = await prisma.salon.findUnique({
      where: { id: locationId },
      select: { id: true, parentId: true },
    });
    if (!location) return null;
    where.salonId = location.parentId ?? location.id;
    where.branchId = location.parentId ? location.id : null;
  }
  return prisma.whatsAppConnection.findFirst({
    where,
    orderBy: { updatedAt: "desc" },
    select: { id: true, provider: true },
  });
}

function reportTitle(type: string) {
  return reportDefinitions.find((definition) => definition.type === type)?.label ?? "Report";
}

function label(value: string) {
  return value.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").replace(/^./, (letter) => letter.toUpperCase());
}

function summaryLines(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return [];
  return Object.entries(value as Record<string, unknown>)
    .filter(([key, item]) => !/(?:^id$|Id$|_id$|createdBy|updatedBy|deletedBy)/.test(key)
      && (typeof item === "string" || typeof item === "number" || typeof item === "boolean"))
    .slice(0, 8)
    .map(([key, item]) => `${label(key)}: ${String(item)}`);
}

function downloadPath(type: string, query: ReportQuery, format: string) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...query, format })) {
    if (/Id$/.test(key) || key === "page" || key === "limit") continue;
    if (value !== undefined && value !== null) params.set(key, String(value));
  }
  return `/api/v1/reports/${encodeURIComponent(type)}/export?${params.toString()}`;
}

export const reportsWhatsAppService = {
  async status(query: ReportQuery, user: ReportActor) {
    const connection = await connectedSalonConnection(query, user);
    const metaConfigured = Boolean(
      connection
      && connection.provider.toLowerCase() === "meta"
      && process.env.WHATSAPP_PROVIDER !== "mock",
    );
    return {
      webSharingAvailable: true,
      metaConfigured,
      documentSharingAvailable: metaConfigured,
    };
  },

  async createWebShare(type: string, query: ReportQuery, recipient: string | undefined, format: "csv" | "xlsx" | "pdf" | "html", user: ReportActor) {
    await assertLocationAccess(query, user);
    const report = await reportsService.getReport(type, { ...query, page: 1, limit: 1 }, user);
    const object = report && typeof report === "object" ? report as Record<string, unknown> : {};
    const summary = sanitizeReportValue(object.summary ?? object.kpis);
    const lines = summaryLines(summary);
    const text = [
      `${reportTitle(type)} report`,
      ...lines,
      "I have attached the report file. Please download it from the salon reporting page and attach it in this WhatsApp chat.",
    ].join("\n");
    const phone = recipient ? normalizePhone(recipient) : undefined;
    const digits = phone?.replace(/^\+/, "");
    const queryString = new URLSearchParams({ text }).toString();
    return {
      reportType: type,
      format,
      summary: lines,
      message: text,
      downloadPath: downloadPath(type, query, format),
      whatsappUrl: `https://wa.me/${digits ?? ""}?${queryString}`,
      attachmentRequired: true,
    };
  },

  async send(
    type: string,
    query: ReportQuery,
    recipient: string,
    format: "pdf" | "xlsx",
    includeSummary: boolean,
    user: ReportActor,
    templateId?: string,
    templateVariables?: string[] | Record<string, string>,
  ) {
    const phone = normalizePhone(recipient);
    const connection = await connectedSalonConnection(query, user);
    if (!connection) return fail(400, "WHATSAPP_NOT_CONFIGURED", "Connect a WhatsApp Business phone number for this salon before sending reports.");
    if (connection.provider.toLowerCase() !== "meta" || process.env.WHATSAPP_PROVIDER === "mock") {
      return fail(400, "WHATSAPP_META_NOT_CONFIGURED", "A connected Meta WhatsApp Business API phone number is required to send report documents.");
    }

    const attachment = await reportsExportService.generateWhatsAppAttachment(type, format, query, user);
    const report = includeSummary
      ? await reportsService.getReport(type, { ...query, page: 1, limit: 1 }, user)
      : undefined;
    const summary = report && typeof report === "object"
      ? summaryLines(sanitizeReportValue((report as Record<string, unknown>).summary ?? (report as Record<string, unknown>).kpis))
      : [];
    const caption = [`${reportTitle(type)} report`, ...summary].join("\n").slice(0, 1024);
    const submission = await whatsappService.sendReportDocument(
      user.userId,
      user.roles,
      connection.id,
      phone,
      attachment.buffer,
      attachment.filename,
      attachment.mimeType,
      caption,
      templateId,
      templateVariables,
    );
    return {
      status: submission.status,
      reportType: type,
      format,
      recordCount: attachment.recordCount,
    };
  },
};
