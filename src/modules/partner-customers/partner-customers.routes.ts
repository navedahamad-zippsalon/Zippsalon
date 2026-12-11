import { NextFunction, Response, Router } from "express";
import { authenticate, AuthRequest, authorizeRoles } from "../../common/middleware/auth.middleware";
import { requirePermissionOrRoles } from "../../common/middleware/permission.middleware";
import { validate } from "../../common/middleware/validate.middleware";
import { checkModuleAccess } from "../subscription/module-access.middleware";
import { partnerCustomersService } from "./partner-customers.service";
import { partnerCustomersQuerySchema } from "./partner-customers.validation";

const router = Router();
const CUSTOMERS_LOADED_MESSAGE_KEY = "partner.customers.loaded";

export function partnerCustomersResponse(result: unknown, message?: string) {
  return {
    success: true,
    message: message ?? "Partner customers loaded successfully.",
    messageKey: CUSTOMERS_LOADED_MESSAGE_KEY,
    data: result,
  };
}

/**
 * @swagger
 * /api/v1/partner/customers:
 *   get:
 *     summary: List customers with bookings at the partner's salons
 *     tags: [Partner App]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: salonId, schema: { type: string, format: uuid } }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *       - { in: query, name: segment, schema: { type: string, enum: [all, repeat, new, top], default: all } }
 *       - { in: query, name: search, description: Search customer name or mobile, schema: { type: string, maxLength: 120 } }
 *       - { in: query, name: page, schema: { type: integer, minimum: 1, default: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 100, default: 20 } }
 *     responses:
 *       200:
 *         description: Customer summary and a paginated customer list
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               required: [success, message, messageKey, data]
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: Partner customers loaded successfully. }
 *                 messageKey: { type: string, example: partner.customers.loaded }
 *                 data:
 *                   type: object
 *                   required: [summary, data, meta]
 *                   properties:
 *                     summary:
 *                       type: object
 *                       required: [totalClients, repeatRatePercent, newLast30Days]
 *                       properties:
 *                         totalClients: { type: integer, description: Customers with at least one booking in scope }
 *                         repeatRatePercent: { type: number, description: Percent with at least two completed visits }
 *                         newLast30Days: { type: integer, description: Customers whose first completed visit was in the last 30 days }
 *                     data:
 *                       type: array
 *                       items:
 *                         type: object
 *                         required: [customerId, name, phone, segment, totalBookings, completedVisits, totalSpent, lastVisit, firstVisit]
 *                         properties:
 *                           customerId: { type: string, format: uuid }
 *                           name: { type: string }
 *                           phone: { type: string, nullable: true }
 *                           segment: { type: string, enum: [LOYAL, REPEAT, NEW] }
 *                           totalBookings: { type: integer }
 *                           completedVisits: { type: integer }
 *                           totalSpent: { type: number }
 *                           lastVisit: { type: string, format: date-time, nullable: true }
 *                           firstVisit: { type: string, format: date-time, nullable: true }
 *                     meta:
 *                       type: object
 *                       required: [page, limit, total, pages, hasNextPage, hasPreviousPage]
 *                       properties:
 *                         page: { type: integer }
 *                         limit: { type: integer }
 *                         total: { type: integer }
 *                         pages: { type: integer }
 *                         hasNextPage: { type: boolean }
 *                         hasPreviousPage: { type: boolean }
 *       400: { description: Invalid customer filters }
 *       401: { description: Authentication required }
 *       403: { description: Partner role, permission or salon/branch scope denied }
 */
router.get(
  "/",
  authenticate,
  authorizeRoles("VENDOR"),
  checkModuleAccess("customer_management", "customers.view"),
  requirePermissionOrRoles("customers.view", "ADMIN", "SUPER_ADMIN"),
  validate({ query: partnerCustomersQuerySchema }),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const result = await partnerCustomersService.list(
        req.query as unknown as ReturnType<typeof partnerCustomersQuerySchema.parse>,
        req.user!,
      );
      const localizedMessage = req.t?.(CUSTOMERS_LOADED_MESSAGE_KEY);
      res.json(partnerCustomersResponse(
        result,
        localizedMessage === CUSTOMERS_LOADED_MESSAGE_KEY ? undefined : localizedMessage,
      ));
    } catch (error) {
      next(error);
    }
  },
);

export { router as partnerCustomersRouter };
export default router;
