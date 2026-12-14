import { Router } from "express";
import { requireAnyPermissionOrRoles } from "../../common/middleware/permission.middleware";
import { validate } from "../../common/middleware/validate.middleware";
import { checkModuleAccess } from "../subscription/module-access.middleware";
import {
  couponIdParamsSchema,
  couponListQuerySchema,
  couponManagementSchema,
  couponStatusSchema,
} from "../customer/customer-commerce.validation";
import { couponScopeQuerySchema } from "./billing.validation";
import { billingController } from "./billing.controller";

const router = Router();

/**
 * @swagger
 * /api/v1/coupons:
 *   get:
 *     tags: [Billing]
 *     summary: List coupons owned by the salon
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: salonId, schema: { type: string, format: uuid } }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *       - { in: query, name: status, schema: { type: string, enum: [ACTIVE, INACTIVE, ARCHIVED] } }
 *       - { in: query, name: search, schema: { type: string } }
 *       - { in: query, name: page, schema: { type: integer, minimum: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 100 } }
 *     responses:
 *       200: { description: Salon coupons with usage and pagination details }
 *       401: { description: Authentication required }
 *       403: { description: Coupon module access or billing.coupon.view permission required }
 *   post:
 *     tags: [Billing]
 *     summary: Create a salon coupon
 *     description: Requires billing.coupon.create (or legacy coupons.create/manage) and the Coupons module.
 *     security: [{ bearerAuth: [] }]
 *     requestBody: { required: true, content: { application/json: { schema: { $ref: '#/components/schemas/CouponManagementInput' } } } }
 *     responses:
 *       201: { description: Coupon created }
 *       400: { description: Invalid coupon details or assignments }
 *       403: { description: Missing permission, module entitlement, or salon ownership }
 *       409: { description: Coupon code already exists }
 * /api/v1/coupons/{id}:
 *   get:
 *     tags: [Billing]
 *     summary: Get coupon details
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }]
 *     responses:
 *       200: { description: Coupon details and usage count }
 *       403: { description: Missing permission or module access }
 *       404: { description: Coupon not found in the salon scope }
 *   put:
 *     tags: [Billing]
 *     summary: Update a salon coupon
 *     description: Requires billing.coupon.edit (or legacy coupons.update/manage).
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }]
 *     requestBody: { required: true, content: { application/json: { schema: { $ref: '#/components/schemas/CouponManagementInput' } } } }
 *     responses:
 *       200: { description: Coupon updated }
 *       400: { description: Invalid coupon details }
 *       403: { description: Missing permission or salon ownership }
 *       404: { description: Coupon not found in the salon scope }
 *       409: { description: Coupon code already exists }
 *   delete:
 *     tags: [Billing]
 *     summary: Archive a salon coupon safely
 *     description: Historical invoices retain their coupon snapshots.
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }]
 *     responses:
 *       200: { description: Coupon archived }
 *       403: { description: Missing permission or salon ownership }
 *       404: { description: Coupon not found in the salon scope }
 * /api/v1/coupons/{id}/status:
 *   patch:
 *     tags: [Billing]
 *     summary: Activate or deactivate a salon coupon
 *     description: Requires billing.coupon.edit (or legacy coupons.status/manage).
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }]
 *     requestBody: { required: true, content: { application/json: { schema: { type: object, properties: { isActive: { type: boolean }, status: { type: string, enum: [ACTIVE, INACTIVE] } } } } } }
 *     responses:
 *       200: { description: Coupon status updated }
 *       400: { description: Invalid status or expired coupon activation }
 *       403: { description: Missing permission or salon ownership }
 *       404: { description: Coupon not found in the salon scope }
 */
router.get(
  "/",
  checkModuleAccess("coupons"),
  requireAnyPermissionOrRoles(["billing.coupon.view", "coupons.view", "coupons.manage"], "ADMIN", "SUPER_ADMIN"),
  validate({ query: couponListQuerySchema }),
  billingController.listCoupons,
);
router.post(
  "/",
  checkModuleAccess("coupons"),
  requireAnyPermissionOrRoles(["billing.coupon.create", "coupons.create", "coupons.manage"], "ADMIN", "SUPER_ADMIN"),
  validate({ body: couponManagementSchema }),
  billingController.createCoupon,
);
/**
 * @swagger
 * /api/v1/coupons/{id}/usage:
 *   get:
 *     tags: [Coupons]
 *     summary: Get coupon usage history
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *       - { in: query, name: from, schema: { type: string, format: date-time } }
 *       - { in: query, name: to, schema: { type: string, format: date-time } }
 *       - { in: query, name: page, schema: { type: integer, minimum: 1, default: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 100, default: 20 } }
 *     responses:
 *       200: { description: Coupon usage summary and paginated history }
 *       401: { description: Authentication required }
 *       403: { description: Missing coupon view permission or salon scope }
 *       404: { description: Coupon not found }
 */
router.get(
  "/:id/usage",
  checkModuleAccess("coupons"),
  requireAnyPermissionOrRoles(["billing.coupon.view", "coupons.view", "coupons.manage"], "ADMIN", "SUPER_ADMIN"),
  validate({ params: couponIdParamsSchema }),
  billingController.couponUsage,
);
router.get(
  "/:id",
  checkModuleAccess("coupons"),
  requireAnyPermissionOrRoles(["billing.coupon.view", "coupons.view", "coupons.manage"], "ADMIN", "SUPER_ADMIN"),
  validate({ params: couponIdParamsSchema, query: couponScopeQuerySchema }),
  billingController.getCoupon,
);
router.put(
  "/:id",
  checkModuleAccess("coupons"),
  requireAnyPermissionOrRoles(["billing.coupon.edit", "coupons.update", "coupons.manage"], "ADMIN", "SUPER_ADMIN"),
  validate({ params: couponIdParamsSchema, query: couponScopeQuerySchema, body: couponManagementSchema }),
  billingController.updateCoupon,
);
router.patch(
  "/:id/status",
  checkModuleAccess("coupons"),
  requireAnyPermissionOrRoles(["billing.coupon.edit", "coupons.status", "coupons.manage"], "ADMIN", "SUPER_ADMIN"),
  validate({ params: couponIdParamsSchema, query: couponScopeQuerySchema, body: couponStatusSchema }),
  billingController.updateCouponStatus,
);
router.delete(
  "/:id",
  checkModuleAccess("coupons"),
  requireAnyPermissionOrRoles(["billing.coupon.delete", "coupons.delete", "coupons.manage"], "ADMIN", "SUPER_ADMIN"),
  validate({ params: couponIdParamsSchema, query: couponScopeQuerySchema }),
  billingController.deleteCoupon,
);

export default router;
