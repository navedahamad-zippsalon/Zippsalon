import { RequestHandler, Router } from "express";
import { authenticate } from "../../common/middleware/auth.middleware";
import { requireAnyPermissionOrRoles, requirePermissionOrRoles } from "../../common/middleware/permission.middleware";
import { validate } from "../../common/middleware/validate.middleware";
import { reportsQuerySchema } from "../../validators/reports";
import { reportsController } from "./reports.controller";
import { checkModuleAccess } from "../subscription/module-access.middleware";
import { reportDefinitions } from "./reports.access";
import {
    reportExportQuerySchema,
    reportQuerySchema,
    reportWhatsAppRequestSchema,
    reportWhatsAppShareQuerySchema,
} from "./reports.validation";

const router = Router();

const reportsModule = checkModuleAccess("reports");
const reportsView = requirePermissionOrRoles("reports.view", "ADMIN", "SUPER_ADMIN");
const setReportType = (type: string): RequestHandler => (req, _res, next) => {
    req.params.reportType = type;
    next();
};
router.get("/analytics", authenticate, reportsModule, requireAnyPermissionOrRoles(["reports.view", "expenses.reports.view"], "ADMIN", "SUPER_ADMIN"), validate({ query: reportsQuerySchema }), reportsController.analytics);
router.get("/filters", authenticate, reportsModule, requirePermissionOrRoles("reports.view", "ADMIN", "SUPER_ADMIN"), validate({ query: reportsQuerySchema }), reportsController.filters);
router.get("/available", authenticate, reportsModule, reportsView, validate({ query: reportQuerySchema }), reportsController.getAvailableReports);
router.get("/whatsapp/status", authenticate, reportsModule, reportsView, validate({ query: reportQuerySchema }), reportsController.whatsappStatus);

for (const report of reportDefinitions) {
    const reportAccess = checkModuleAccess(report.moduleKey, report.modulePermission);
    const reportPermission = requirePermissionOrRoles(report.reportPermission, "ADMIN", "SUPER_ADMIN");
    router.get(report.path, authenticate, reportsModule, reportsView, reportAccess, reportPermission, setReportType(report.type), validate({ query: reportQuerySchema }), reportsController.getReport);
    router.get(
        `${report.path}/export`,
        authenticate,
        reportsModule,
        reportsView,
        reportAccess,
        reportPermission,
        requirePermissionOrRoles("reports.export", "ADMIN", "SUPER_ADMIN"),
        setReportType(report.type),
        validate({ query: reportExportQuerySchema }),
        reportsController.exportReport,
    );
    router.get(
        `${report.path}/whatsapp/share`,
        authenticate,
        reportsModule,
        reportsView,
        reportAccess,
        reportPermission,
        requirePermissionOrRoles("reports.export", "ADMIN", "SUPER_ADMIN"),
        setReportType(report.type),
        validate({ query: reportWhatsAppShareQuerySchema }),
        reportsController.whatsappShare,
    );
    router.post(
        `${report.path}/whatsapp`,
        authenticate,
        reportsModule,
        reportsView,
        reportAccess,
        reportPermission,
        requirePermissionOrRoles("reports.export", "ADMIN", "SUPER_ADMIN"),
        checkModuleAccess("whatsapp"),
        requirePermissionOrRoles("whatsapp.create", "ADMIN", "SUPER_ADMIN", "VENDOR"),
        setReportType(report.type),
        validate({ body: reportWhatsAppRequestSchema }),
        reportsController.sendWhatsApp,
    );
}

const registeredReportPaths = new Set(reportDefinitions.map((report) => report.path));
for (const report of reportDefinitions) {
    const summaryPath = `${report.path}/summary`;
    if (registeredReportPaths.has(summaryPath)) continue;
    const reportAccess = checkModuleAccess(report.moduleKey, report.modulePermission);
    const reportPermission = requirePermissionOrRoles(report.reportPermission, "ADMIN", "SUPER_ADMIN");
    router.get(
        summaryPath,
        authenticate,
        reportsModule,
        reportsView,
        reportAccess,
        reportPermission,
        setReportType(report.type),
        validate({ query: reportQuerySchema }),
        reportsController.getReportSummary,
    );
}

export default router;
