import { Router } from "express";
import { authenticate } from "../../common/middleware/auth.middleware";
import { requireAnyPermissionOrRoles, requirePermissionOrRoles } from "../../common/middleware/permission.middleware";
import { validate } from "../../common/middleware/validate.middleware";
import { reportsQuerySchema } from "../../validators/reports";
import { reportsController } from "./reports.controller";
import { checkModuleAccess } from "../subscription/module-access.middleware";

const router = Router();

const reportsModule = checkModuleAccess("reports");
router.get("/analytics", authenticate, reportsModule, requireAnyPermissionOrRoles(["reports.view", "expenses.reports.view"], "ADMIN", "SUPER_ADMIN"), validate({ query: reportsQuerySchema }), reportsController.analytics);
router.get("/filters", authenticate, reportsModule, requirePermissionOrRoles("reports.view", "ADMIN", "SUPER_ADMIN"), validate({ query: reportsQuerySchema }), reportsController.filters);

export default router;
