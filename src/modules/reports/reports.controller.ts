import { NextFunction, Response } from "express";
import { AuthRequest } from "../../common/middleware/auth.middleware";
import { reportsService } from "./reports.service";
import { reportsExportService } from "./reports.export.service";
import {
    reportExportQuerySchema,
    reportQuerySchema,
    reportWhatsAppRequestSchema,
    reportWhatsAppShareQuerySchema,
} from "./reports.validation";
import { reportsDiscoveryService } from "./reports.discovery.service";
import { projectReportRow, reportColumnDefinitions, sanitizeReportValue } from "./reports.columns";
import { reportsWhatsAppService } from "./reports.whatsapp.service";

function reportRows(record: Record<string, unknown>, reportType: string) {
    const source = ["items", "attendances", "bookings", "customers", "services"]
        .map((key) => record[key])
        .find(Array.isArray);
    if (!Array.isArray(source)) return [];
    return source
        .filter((row): row is Record<string, unknown> => Boolean(row) && typeof row === "object" && !Array.isArray(row))
        .map((row) => projectReportRow(reportType, row));
}

function normalizedPagination(value: unknown) {
    if (!value || typeof value !== "object") return undefined;
    const pagination = value as Record<string, unknown>;
    const page = Number(pagination.page ?? 1);
    const limit = Number(pagination.limit ?? 20);
    const totalRecords = Number(pagination.totalRecords ?? pagination.total ?? 0);
    const totalPages = Number(pagination.totalPages ?? pagination.pages ?? Math.ceil(totalRecords / limit));
    return {
        page,
        limit,
        totalRecords,
        totalPages,
        hasNextPage: Boolean(pagination.hasNextPage ?? page < totalPages),
        hasPreviousPage: Boolean(pagination.hasPreviousPage ?? page > 1),
    };
}

export const reportsController = {
    async analytics(req: AuthRequest, res: Response, next: NextFunction) {
        try {
            res.json({ success: true, data: sanitizeReportValue(await reportsService.analytics(req.query as any, req.user!)) });
        } catch (error) {
            next(error);
        }
    },
    async filters(req: AuthRequest, res: Response, next: NextFunction) {
        try {
            res.json({ success: true, data: await reportsService.filters(req.query as any, req.user!) });
        } catch (error) {
            next(error);
        }
    },
    async getReport(req: AuthRequest, res: Response, next: NextFunction) {
        try {
            const query = reportQuerySchema.parse(req.query);
            const reportType = typeof req.params.reportType === "string" ? req.params.reportType : req.params.reportType[0];
            const result = await reportsService.getReport(reportType, query, req.user!);
            if (result && typeof result === "object" && !Array.isArray(result)) {
                const record = result as Record<string, unknown>;
                const safeRecord = sanitizeReportValue(record) as Record<string, unknown>;
                const records = reportRows(record, reportType);
                const columns = reportColumnDefinitions(reportType).map(({ key, label }) => ({ key, label }));
                const pagination = normalizedPagination(record.pagination);
                const data: Record<string, unknown> = {
                    ...safeRecord,
                    ...(records.length || ["items", "attendances", "bookings", "customers", "services"].some((key) => Array.isArray(record[key]))
                        ? { items: records, records }
                        : {}),
                    columns,
                    ...(pagination ? { pagination } : {}),
                };
                for (const alias of ["attendances", "bookings", "customers", "services"]) {
                    if (Array.isArray(record[alias])) data[alias] = records;
                }
                res.json({ success: true, data });
                return;
            }
            res.json({ success: true, data: sanitizeReportValue(result) });
        } catch (error) {
            next(error);
        }
    },
    async getReportSummary(req: AuthRequest, res: Response, next: NextFunction) {
        try {
            const query = reportQuerySchema.parse({ ...req.query, page: 1, limit: 1 });
            const reportType = typeof req.params.reportType === "string" ? req.params.reportType : req.params.reportType[0];
            const result = await reportsService.getReport(reportType, query, req.user!);
            const record = result && typeof result === "object" && !Array.isArray(result)
                ? result as Record<string, unknown>
                : {};
            const pagination = record.pagination && typeof record.pagination === "object"
                ? record.pagination as Record<string, unknown>
                : undefined;
            res.json({
                success: true,
                data: {
                    summary: sanitizeReportValue(record.summary ?? record.kpis ?? {
                        totalRecords: pagination?.total ?? (Array.isArray(result) ? result.length : 0),
                    }),
                    ...(pagination ? { pagination: normalizedPagination(pagination) } : {}),
                },
            });
        } catch (error) {
            next(error);
        }
    },
    async getAvailableReports(req: AuthRequest, res: Response, next: NextFunction) {
        try {
            const query = reportQuerySchema.parse(req.query);
            res.json({ success: true, data: await reportsDiscoveryService.list(query, req.user!) });
        } catch (error) {
            next(error);
        }
    },
    async exportReport(req: AuthRequest, res: Response, next: NextFunction) {
        try {
            const query = reportExportQuerySchema.parse(req.query);
            const reportType = typeof req.params.reportType === "string" ? req.params.reportType : req.params.reportType[0];
            await reportsExportService.send(reportType, query.format, query, req.user!, res);
        } catch (error) {
            next(error);
        }
    },
    async whatsappStatus(req: AuthRequest, res: Response, next: NextFunction) {
        try {
            const query = reportQuerySchema.parse(req.query);
            res.json({ success: true, data: await reportsWhatsAppService.status(query, req.user!) });
        } catch (error) {
            next(error);
        }
    },
    async whatsappShare(req: AuthRequest, res: Response, next: NextFunction) {
        try {
            const { recipient, format, ...filters } = reportWhatsAppShareQuerySchema.parse(req.query);
            const query = reportQuerySchema.parse(filters);
            const reportType = typeof req.params.reportType === "string" ? req.params.reportType : req.params.reportType[0];
            res.json({
                success: true,
                data: await reportsWhatsAppService.createWebShare(reportType, query, recipient, format, req.user!),
            });
        } catch (error) {
            next(error);
        }
    },
    async sendWhatsApp(req: AuthRequest, res: Response, next: NextFunction) {
        try {
            const body = reportWhatsAppRequestSchema.parse(req.body);
            const query = reportQuerySchema.parse({ ...body.filters, page: 1, limit: 100 });
            const reportType = typeof req.params.reportType === "string" ? req.params.reportType : req.params.reportType[0];
            const data = await reportsWhatsAppService.send(
                reportType,
                query,
                body.recipient,
                body.format,
                body.includeSummary,
                req.user!,
                body.templateId,
                body.templateVariables,
            );
            res.json({ success: true, message: "Report submitted to WhatsApp successfully", data });
        } catch (error) {
            next(error);
        }
    },
};