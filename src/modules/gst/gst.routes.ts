import { Router } from "express";
import { gstController } from "./gst.controller";
import { gstService } from "./gst.service";
import { authenticate, AuthRequest, authorizeRoles } from "../../common/middleware/auth.middleware";
import { validate } from "../../common/middleware/validate.middleware";
import { requirePermissionOrRoles } from "../../common/middleware/permission.middleware";
import {
  gstCalculateSchema,
  gstConfigCreateSchema,
  gstConfigToggleSchema,
  gstConfigUpdateSchema,
  gstRateCreateSchema,
  gstRateIdParamsSchema,
  gstRateUpdateSchema,
  gstSalonQuerySchema,
  updateGSTConfigSchema,
  vendorGSTSettingsCreateSchema,
  vendorGSTSettingsUpdateSchema,
} from "../../validators/gst";
import { uuidParam } from "../../validators/common";

const router = Router();
export const vendorGSTSettingsRouter = Router();
const allowBookingView = requirePermissionOrRoles("bookings.view", "ADMIN", "SUPER_ADMIN");
const allowGSTView = requirePermissionOrRoles("gst.view", "ADMIN", "SUPER_ADMIN");
const allowGSTSettings = requirePermissionOrRoles("gst.settings.manage", "ADMIN", "SUPER_ADMIN");
const vendorGSTSettingsQuerySchema = gstSalonQuerySchema.partial();

router.use(authenticate);
vendorGSTSettingsRouter.use(authenticate, authorizeRoles("VENDOR", "ADMIN", "SUPER_ADMIN"));

/**
 * @swagger
 * /api/v1/vendor/gst-settings:
 *   get:
 *     summary: Get the authenticated salon's billing GST settings
 *     tags: [Vendor]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: query, name: salonId, schema: { type: string, format: uuid }, description: Required when the vendor has multiple salons }]
 *     responses: { 200: { description: GST settings }, 403: { description: Salon ownership or GST settings permission required } }
 *   post:
 *     summary: Create or initialize salon billing GST settings
 *     tags: [Vendor]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: query, name: salonId, schema: { type: string, format: uuid } }]
 *     requestBody: { required: true, content: { application/json: { schema: { $ref: '#/components/schemas/VendorGSTSettingsInput' } } } }
 *     responses: { 201: { description: GST settings created or updated }, 400: { description: Invalid settings or salon context required } }
 *   put:
 *     summary: Update salon billing GST settings
 *     tags: [Vendor]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: query, name: salonId, schema: { type: string, format: uuid } }]
 *     requestBody: { required: true, content: { application/json: { schema: { $ref: '#/components/schemas/VendorGSTSettingsInput' } } } }
 *     responses: { 200: { description: GST settings updated }, 400: { description: Invalid settings or salon context required } }
 */
vendorGSTSettingsRouter.get("/", validate({ query: vendorGSTSettingsQuerySchema }), async (req: AuthRequest, res, next) => {
  try {
    const actor = { userId: req.user!.userId, roles: req.user!.roles, salonId: req.user!.salonId };
    const salonId = await gstService.resolveSettingsSalonId(actor, req.query.salonId as string | undefined);
    res.json({ success: true, data: await gstService.getOrCreateGSTConfig(salonId, actor) });
  } catch (error) {
    next(error);
  }
});

vendorGSTSettingsRouter.post("/", validate({ query: vendorGSTSettingsQuerySchema, body: vendorGSTSettingsCreateSchema }), async (req: AuthRequest, res, next) => {
  try {
    const actor = { userId: req.user!.userId, roles: req.user!.roles, salonId: req.user!.salonId };
    const salonId = await gstService.resolveSettingsSalonId(actor, req.query.salonId as string | undefined);
    const data = await gstService.saveSalonGSTConfig(salonId, req.body, actor);
    res.status(201).json({ success: true, data });
  } catch (error) {
    next(error);
  }
});

vendorGSTSettingsRouter.put("/", validate({ query: vendorGSTSettingsQuerySchema, body: vendorGSTSettingsUpdateSchema }), async (req: AuthRequest, res, next) => {
  try {
    const actor = { userId: req.user!.userId, roles: req.user!.roles, salonId: req.user!.salonId };
    const salonId = await gstService.resolveSettingsSalonId(actor, req.query.salonId as string | undefined);
    const data = await gstService.saveSalonGSTConfig(salonId, req.body, actor);
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
});

/**
 * @swagger
 * /api/v1/gst/config:
 *   get:
 *     summary: Get the authenticated user's salon GST configuration and category rates
 *     tags: [GST]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: query
 *         name: salonId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200: { description: Salon GST settings and service/product rates }
 *       401: { description: Authentication required }
 *       403: { description: GST view permission or salon ownership required }
 */
router.get("/config", allowGSTView, validate({ query: gstSalonQuerySchema }), gstController.getSalonGSTConfig);

/**
 * @swagger
 * /api/v1/gst/config:
 *   post:
 *     summary: Create or initialize salon GST configuration
 *     tags: [GST]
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
 *               businessName: { type: string }
 *               businessAddress: { type: string }
 *               businessState: { type: string }
 *               gstName: { type: string, nullable: true }
 *               gstNumber: { type: string, nullable: true, pattern: '^\\d{2}[A-Z0-9]{13}$' }
 *               gstPercentage: { type: number, minimum: 0, maximum: 100, default: 0 }
 *               gstEnabled: { type: boolean, default: false }
 *               gstType: { type: string, enum: [INCLUSIVE, EXCLUSIVE], default: EXCLUSIVE }
 *               applyToServices: { type: boolean, default: true }
 *               applyToProducts: { type: boolean, default: true }
 *               gstin: { type: string, nullable: true, pattern: '^\\d{2}[A-Z0-9]{13}$' }
 *               placeOfSupplyStateCode: { type: string, nullable: true, pattern: '^\\d{2}$' }
 *               pricingMode: { type: string, enum: [INCLUSIVE, EXCLUSIVE] }
 *               isEnabled: { type: boolean, default: true }
 *     responses:
 *       201: { description: Initialized GST configuration with default 5% service and 18% product rates }
 *       400: { description: Invalid configuration }
 *       403: { description: GST settings permission or salon ownership required }
 */
router.post("/config", allowGSTSettings, validate({ body: gstConfigCreateSchema }), gstController.createSalonGSTConfig);

/**
 * @swagger
 * /api/v1/gst/config:
 *   put:
 *     summary: Update salon GST business information and status
 *     tags: [GST]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: query
 *         name: salonId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               businessName: { type: string, nullable: true }
 *               businessAddress: { type: string, nullable: true }
 *               businessState: { type: string, nullable: true }
 *               gstName: { type: string, nullable: true }
 *               gstNumber: { type: string, nullable: true, pattern: '^\\d{2}[A-Z0-9]{13}$' }
 *               gstPercentage: { type: number, minimum: 0, maximum: 100 }
 *               gstEnabled: { type: boolean }
 *               gstType: { type: string, enum: [INCLUSIVE, EXCLUSIVE] }
 *               applyToServices: { type: boolean }
 *               applyToProducts: { type: boolean }
 *               gstin: { type: string, nullable: true, pattern: '^\\d{2}[A-Z0-9]{13}$' }
 *               placeOfSupplyStateCode: { type: string, nullable: true, pattern: '^\\d{2}$' }
 *               pricingMode: { type: string, enum: [INCLUSIVE, EXCLUSIVE] }
 *               isEnabled: { type: boolean }
 *     responses:
 *       200: { description: Updated GST configuration }
 *       403: { description: GST settings permission or salon ownership required }
 */
router.put("/config", allowGSTSettings, validate({ query: gstSalonQuerySchema, body: gstConfigUpdateSchema }), gstController.updateSalonGSTConfig);

/**
 * @swagger
 * /api/v1/gst/config/toggle:
 *   patch:
 *     summary: Enable or disable GST for a salon
 *     tags: [GST]
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [salonId, isEnabled]
 *             properties:
 *               salonId: { type: string, format: uuid }
 *               isEnabled: { type: boolean }
 *     responses:
 *       200: { description: Updated GST status }
 *       403: { description: GST settings permission or salon ownership required }
 */
router.patch("/config/toggle", allowGSTSettings, validate({ body: gstConfigToggleSchema }), gstController.toggleSalonGSTConfig);

/**
 * @swagger
 * /api/v1/gst/rates:
 *   get:
 *     summary: Get salon GST rates by item category
 *     tags: [GST]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: query
 *         name: salonId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200: { description: Service and retail product GST rates }
 *       403: { description: GST view permission or salon ownership required }
 */
router.get("/rates", allowGSTView, validate({ query: gstSalonQuerySchema }), gstController.getGSTRates);

/**
 * @swagger
 * /api/v1/gst/rates:
 *   post:
 *     summary: Create or upsert a service or retail product GST rate
 *     tags: [GST]
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [salonId, category, gstRate]
 *             properties:
 *               salonId: { type: string, format: uuid }
 *               category: { type: string, enum: [SERVICE, PRODUCT] }
 *               gstRate: { type: number, minimum: 0, maximum: 100 }
 *               isActive: { type: boolean }
 *     responses:
 *       201: { description: Saved category GST rate }
 *       400: { description: Invalid GST rate or category }
 *       403: { description: GST create permission or salon ownership required }
 */
router.post("/rates", requirePermissionOrRoles("gst.create", "ADMIN", "SUPER_ADMIN"), validate({ body: gstRateCreateSchema }), gstController.createGSTRate);

/**
 * @swagger
 * /api/v1/gst/rates/{id}:
 *   put:
 *     summary: Update a salon GST rate
 *     tags: [GST]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [salonId]
 *             properties:
 *               salonId: { type: string, format: uuid }
 *               category: { type: string, enum: [SERVICE, PRODUCT] }
 *               gstRate: { type: number, minimum: 0, maximum: 100 }
 *               isActive: { type: boolean }
 *     responses:
 *       200: { description: Updated category GST rate }
 *       403: { description: GST edit permission or salon ownership required }
 *       404: { description: GST rate not found }
 */
router.put("/rates/:id", requirePermissionOrRoles("gst.edit", "ADMIN", "SUPER_ADMIN"), validate({ params: gstRateIdParamsSchema, body: gstRateUpdateSchema }), gstController.updateGSTRate);

/**
 * @swagger
 * /api/v1/gst/rates/{id}:
 *   delete:
 *     summary: Deactivate a salon GST rate without deleting historical invoice data
 *     tags: [GST]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *       - in: query
 *         name: salonId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200: { description: Deactivated GST rate }
 *       403: { description: GST delete permission or salon ownership required }
 *       404: { description: GST rate not found }
 */
router.delete("/rates/:id", requirePermissionOrRoles("gst.delete", "ADMIN", "SUPER_ADMIN"), validate({ params: gstRateIdParamsSchema, query: gstSalonQuerySchema }), gstController.deleteGSTRate);

/**
 * @swagger
 * /api/v1/gst/calculate:
 *   post:
 *     summary: Calculate salon GST from service and retail product invoice lines
 *     tags: [GST]
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [salonId, items]
 *             properties:
 *               salonId: { type: string, format: uuid }
 *               applyGst: { type: boolean }
 *               taxType: { type: string, enum: [CGST_SGST, IGST] }
 *               discountAmount: { type: number, minimum: 0, default: 0 }
 *               couponDiscountAmount: { type: number, minimum: 0, default: 0 }
 *               items:
 *                 type: array
 *                 items:
 *                   type: object
 *                   required: [category, amount]
 *                   properties:
 *                     category: { type: string, enum: [SERVICE, PRODUCT] }
 *                     amount: { type: number, minimum: 0 }
 *                     discountAmount: { type: number, minimum: 0 }
 *     responses:
 *       200: { description: Category-wise GST and grand-total breakdown }
 *       400: { description: Invalid invoice lines or discount }
 *       403: { description: GST view permission or salon ownership required }
 */
router.post("/calculate", allowGSTView, validate({ body: gstCalculateSchema }), gstController.calculateGST);

/**
 * @swagger
 * /api/v1/gst/config/{salonId}:
 *   get:
 *     summary: Get salon-scoped GST and pricing configuration
 *     tags: [GST]
 *     parameters:
 *       - in: path
 *         name: salonId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: GST configuration
 */
router.get("/config/:salonId", allowGSTView, validate({ params: uuidParam("salonId") }), gstController.getGSTConfig);

/**
 * @swagger
 * /api/v1/gst/config/{salonId}:
 *   put:
 *     summary: Update vendor-specific GST configuration and pricing mode
 *     tags: [GST]
 *     parameters:
 *       - in: path
 *         name: salonId
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               cgstRate:
 *                 type: number
 *                 description: Central GST rate (0-100)
 *               gstin:
 *                 type: string
 *                 nullable: true
 *                 maxLength: 15
 *                 description: Salon GST identification number
 *               placeOfSupplyStateCode:
 *                 type: string
 *                 pattern: '^\\d{2}$'
 *                 nullable: true
 *                 description: Two-digit Indian GST state code for the service location
 *               pricingMode:
 *                 type: string
 *                 enum: [INCLUSIVE, EXCLUSIVE]
 *                 default: EXCLUSIVE
 *                 description: Whether configured prices already include GST
 *               sgstRate:
 *                 type: number
 *                 description: State GST rate (0-100)
 *               igstRate:
 *                 type: number
 *                 description: Integrated GST rate (0-100)
 *               isActive:
 *                 type: boolean
 *     responses:
 *       200:
 *         description: Updated GST configuration
 */
router.put(
  "/config/:salonId",
  allowGSTSettings,
  validate({ params: uuidParam("salonId"), body: updateGSTConfigSchema }),
  gstController.updateGSTConfig
);

/**
 * @swagger
 * /api/v1/gst/booking/{bookingId}:
 *   get:
 *     summary: Get booking with GST details
 *     tags: [GST]
 *     parameters:
 *       - in: path
 *         name: bookingId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Booking with GST details
 */
router.get("/booking/:bookingId", allowBookingView, validate({ params: uuidParam("bookingId") }), gstController.getBookingWithGST);

/**
 * @swagger
 * /api/v1/gst/print/{bookingId}:
 *   get:
 *     summary: Get printable invoice with GST details
 *     tags: [GST]
 *     parameters:
 *       - in: path
 *         name: bookingId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Invoice data with GST breakdown
 */
router.get("/print/:bookingId", allowBookingView, validate({ params: uuidParam("bookingId") }), gstController.getPrintInvoice);

export default router;
