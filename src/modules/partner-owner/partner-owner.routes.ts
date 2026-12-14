import { NextFunction, Response, Router } from "express";
import { authenticate, AuthRequest, authorizeRoles } from "../../common/middleware/auth.middleware";
import { requirePermissionOrRoles } from "../../common/middleware/permission.middleware";
import { validate } from "../../common/middleware/validate.middleware";
import { checkModuleAccess } from "../subscription/module-access.middleware";
import { partnerOwnerService } from "./partner-owner.service";
import { partnerOwnerAggregateQuerySchema, partnerOwnerTeamQuerySchema } from "./partner-owner.validation";

const router = Router();
const partnerRoles = [authenticate, authorizeRoles("VENDOR", "ADMIN", "SUPER_ADMIN")];
const ownerScopedReadAccess = (permission: string) => (req: AuthRequest, res: Response, next: NextFunction) => {
  const roles = req.user?.roles ?? [];
  const admin = roles.includes("ADMIN") || roles.includes("SUPER_ADMIN");
  if (roles.includes("VENDOR") && !admin) return next();
  return requirePermissionOrRoles(permission, "ADMIN", "SUPER_ADMIN")(req, res, next);
};

/**
 * @swagger
 * /api/v1/partner/owner/home:
 *   get:
 *     summary: Get the partner owner's home aggregates
 *     tags: [Partner App]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: period, schema: { type: string, enum: [day, week, month], default: month } }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *     responses:
 *       200:
 *         description: Partner home aggregates scoped to the owner's salons and selected branch
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean }
 *                 salon: { type: object, description: Selected salon or visible salon locations }
 *                 earnings:
 *                   type: object
 *                   properties:
 *                     currentRevenue: { type: number }
 *                     previousRevenue: { type: number }
 *                     delta: { type: number }
 *                     services: { type: integer }
 *                     averageTicket: { type: number }
 *                     commission: { type: number }
 *                     upcomingValue: { type: number }
 *                     series: { type: array, items: { type: object, properties: { date: { type: string }, revenue: { type: number } } } }
 *                 tiles: { type: array, items: { type: object, properties: { key: { type: string }, value: { type: number } } } }
 *                 teamNow: { type: array, items: { type: object } }
 *                 todayAppointments: { type: array, maxItems: 6, items: { type: object } }
 *                 unreadNotifications: { type: integer }
 *       400: { description: Invalid period or date range }
 *       403: { description: Subscription entitlement or salon/branch scope denied }
 */
router.get(
  "/home",
  ...partnerRoles,
  checkModuleAccess("dashboard"),
  ownerScopedReadAccess("dashboard.view"),
  validate({ query: partnerOwnerAggregateQuerySchema }),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      res.json({ success: true, ...await partnerOwnerService.home(req.query as any, req.user!) });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * @swagger
 * /api/v1/partner/owner/team:
 *   get:
 *     summary: Get the partner owner's staff and live statuses
 *     tags: [Partner App]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *       - { in: query, name: page, schema: { type: integer, minimum: 1, default: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 100, default: 20 } }
 *       - { in: query, name: search, schema: { type: string } }
 *       - { in: query, name: status, schema: { type: string, enum: [ACTIVE, INACTIVE] } }
 *     responses:
 *       200:
 *         description: Staff cards with shift, attendance, booking and revenue details
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean }
 *                 summary:
 *                   type: object
 *                   properties:
 *                     total: { type: integer }
 *                     byStatus: { type: object, additionalProperties: { type: integer } }
 *                 data:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *                       id: { type: string }
 *                       name: { type: string }
 *                       role: { type: string }
 *                       liveStatus: { type: string, enum: [ON_LEAVE, WEEK_OFF, ABSENT, NOT_CLOCKED_IN, CLOCKED_OUT, IN_SERVICE, INACTIVE, FREE] }
 *                       shift: { type: object, properties: { startTime: { type: string, nullable: true }, endTime: { type: string, nullable: true } } }
 *                       weeklyOff: { type: array, items: { type: string } }
 *                       commissionPercent: { type: number }
 *                       today: { type: object, properties: { done: { type: integer }, total: { type: integer }, revenue: { type: number } } }
 *                       last30Revenue: { type: number }
 *                 meta: { type: object, properties: { page: { type: integer }, limit: { type: integer }, total: { type: integer }, pages: { type: integer }, hasNextPage: { type: boolean }, hasPreviousPage: { type: boolean } } }
 *       400: { description: Invalid team filters }
 *       403: { description: Subscription entitlement or salon/branch scope denied }
 */
router.get(
  "/team",
  ...partnerRoles,
  checkModuleAccess("staff_management"),
  ownerScopedReadAccess("staff.view"),
  validate({ query: partnerOwnerTeamQuerySchema }),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      res.json({ success: true, ...await partnerOwnerService.team(req.query as any, req.user!) });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * @swagger
 * /api/v1/partner/owner/earnings:
 *   get:
 *     summary: Get the partner owner's earnings aggregates
 *     tags: [Partner App]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: period, schema: { type: string, enum: [day, week, month], default: month } }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *     responses:
 *       200:
 *         description: Revenue, commissions, service and payment aggregates for the selected period
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean }
 *                 revenue: { type: number }
 *                 previousRevenue: { type: number }
 *                 delta: { type: number }
 *                 series: { type: array, items: { type: object, properties: { date: { type: string }, revenue: { type: number } } } }
 *                 staffCommission: { type: number }
 *                 netToSalon: { type: number }
 *                 completedServices: { type: integer }
 *                 completedCustomers: { type: integer }
 *                 staffPerformance: { type: array, items: { type: object } }
 *                 paymentModes: { type: array, items: { type: object, properties: { method: { type: string }, amount: { type: number }, transactions: { type: integer } } } }
 *                 topServices: { type: array, items: { type: object } }
 *                 monthWise: { type: array, minItems: 3, maxItems: 3, items: { type: object, properties: { month: { type: string }, revenue: { type: number } } } }
 *       400: { description: Invalid period or date range }
 *       403: { description: Owner permission or salon/branch scope denied }
 */
router.get(
  "/earnings",
  ...partnerRoles,
  checkModuleAccess("reports"),
  checkModuleAccess("billing", "billing.reports.view"),
  requirePermissionOrRoles("reports.revenue.view", "ADMIN", "SUPER_ADMIN"),
  validate({ query: partnerOwnerAggregateQuerySchema }),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      res.json({ success: true, ...await partnerOwnerService.earnings(req.query as any, req.user!) });
    } catch (error) {
      next(error);
    }
  },
);

export default router;
