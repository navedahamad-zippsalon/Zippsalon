import { Router } from "express";
import { APP_CONSTANTS } from "../../common/constants/app.constants";
import { requirePermissionOrRoles } from "../../common/middleware/permission.middleware";
import { requireFeature } from "../subscription/entitlement.middleware";
import { inventoryReportController } from "./inventory-report.controller";
import { dailyInventoryReportIdParamsSchema } from "./inventory-report.validation";
import { validate } from "../../common/middleware/validate.middleware";

const router = Router();
const roles = [APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN", APP_CONSTANTS.ROLES.VENDOR] as const;
const whatsappFeature = requireFeature("whatsapp");

/**
 * @swagger
 * /api/v1/inventory/reports/daily/settings:
 *   get:
 *     tags: [Inventory Reports]
 *     summary: Get the salon's scheduled morning and evening WhatsApp inventory report settings
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: salonId, required: true, schema: { type: string, format: uuid } }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *     responses: { 200: { description: Report settings }, 403: { description: Salon access denied } }
 *   put:
 *     tags: [Inventory Reports]
 *     summary: Configure or disable 9 AM and 9 PM local-time WhatsApp inventory reports
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [salonId, connectionId, templateId, recipient, enabled]
 *             properties:
 *               salonId: { type: string, format: uuid }
 *               connectionId: { type: string, format: uuid }
 *               templateId: { type: string, format: uuid, description: Approved utility template with one body variable }
 *               branchId: { type: string, format: uuid }
 *               recipient: { type: string, example: "+919876543210" }
 *               timezone: { type: string, default: "Asia/Kolkata" }
 *               morningEnabled: { type: boolean, default: false }
 *               morningReportTime: { type: string, default: "09:00" }
 *               eveningEnabled: { type: boolean, default: true }
 *               eveningReportTime: { type: string, default: "21:00" }
 *               enabled: { type: boolean }
 *     responses: { 200: { description: Settings saved }, 400: { description: Invalid WhatsApp configuration or timezone } }
 */
router.get("/reports/daily/settings", whatsappFeature, requirePermissionOrRoles("whatsapp.view", ...roles), inventoryReportController.getSettings);
/**
 * @swagger
 * /api/v1/inventory/reports/daily/preview:
 *   get:
 *     tags: [Inventory Reports]
 *     summary: Preview the inventory report for a salon, branch, and local report date
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: salonId, required: true, schema: { type: string, format: uuid } }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *       - { in: query, name: reportDate, schema: { type: string, format: date } }
 *     responses: { 200: { description: Report snapshot and WhatsApp message preview } }
 * /api/v1/inventory/reports/daily/test:
 *   post:
 *     tags: [Inventory Reports]
 *     summary: Queue a test inventory report to the configured WhatsApp recipient
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [salonId]
 *             properties:
 *               salonId: { type: string, format: uuid }
 *               branchId: { type: string, format: uuid }
 *     responses: { 200: { description: Test messages queued }, 400: { description: Report WhatsApp configuration is missing } }
 */
router.get("/reports/daily/preview", whatsappFeature, requirePermissionOrRoles("whatsapp.view", ...roles), inventoryReportController.preview);
router.put("/reports/daily/settings", whatsappFeature, requirePermissionOrRoles("inventory.edit", ...roles), requirePermissionOrRoles("whatsapp.edit", ...roles), inventoryReportController.saveSettings);
router.post("/reports/daily/test", whatsappFeature, requirePermissionOrRoles("inventory.edit", ...roles), requirePermissionOrRoles("whatsapp.edit", ...roles), inventoryReportController.test);

/**
 * @swagger
 * /api/v1/inventory/reports/daily/history:
 *   get:
 *     tags: [Inventory Reports]
 *     summary: List daily inventory report delivery history
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: salonId, required: true, schema: { type: string, format: uuid } }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *       - { in: query, name: period, schema: { type: string, enum: [MORNING, EVENING] } }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 100, default: 30 } }
 *     responses: { 200: { description: Date-deduplicated report snapshots and delivery status } }
 * /api/v1/inventory/reports/daily/history/{id}/retry:
 *   post:
 *     tags: [Inventory Reports]
 *     summary: Retry a failed daily inventory report
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }]
 *     responses: { 200: { description: Report retry result }, 409: { description: Report is not failed } }
 */
router.get("/reports/daily/history", whatsappFeature, requirePermissionOrRoles("whatsapp.view", ...roles), inventoryReportController.history);
router.post("/reports/daily/history/:id/retry", whatsappFeature, requirePermissionOrRoles("inventory.edit", ...roles), requirePermissionOrRoles("whatsapp.edit", ...roles), validate({ params: dailyInventoryReportIdParamsSchema }), inventoryReportController.retry);

export default router;
