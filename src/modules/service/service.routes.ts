import { Router, Request, Response, NextFunction } from "express";
import multer from "multer";
import { authenticate, rejectCustomerAccount, AuthRequest } from "../../common/middleware/auth.middleware";
import { requireAnyPermissionOrRoles, requireBranchModule, requirePermissionOrRoles } from "../../common/middleware/permission.middleware";
import { requireFeature } from "../subscription/entitlement.middleware";
import { checkModuleAccess } from "../subscription/module-access.middleware";
import { 
    createService, 
    updateService, 
    deleteService,
    getSalonServices, 
    getServices,
    getServiceDetails,
    getServiceInventory,
    replaceServiceInventoryMappings,
    copyServiceInventory,
    createServiceInventoryMapping,
    updateServiceInventoryMapping,
    deleteServiceInventoryMapping,
    getServiceLookups,
    createCombo, 
    getCombos, 
    updateCombo, 
    createCategory, 
    updateCategory, 
    getAllCategories 
} from "./service.controller";
import { APP_CONSTANTS } from "../../common/constants/app.constants";
import { validate } from "../../common/middleware/validate.middleware";
import { 
    createCategorySchema, 
    updateCategorySchema, 
    createServiceSchema, 
    updateServiceSchema, 
    createComboSchema, 
    updateComboSchema 
} from "../../validators/services";
import { uuidOrAllParam, uuidParam } from "../../validators/common";
import {
    serviceInventoryMappingParamsSchema,
    serviceLookupQuerySchema,
    serviceLookupTypeSchema
} from "../../validators/services";
import { copyServiceInventoryMappingsSchema } from "../inventory/inventory.validation";

const router = Router();
const serviceReadAdminRoles = new Set<string>([
    APP_CONSTANTS.ROLES.ADMIN,
    "SUPER_ADMIN",
]);

const selfScopedReadAccess = (permission: string) => (req: AuthRequest, res: Response, next: NextFunction) => {
    const roles = req.user?.roles ?? [];
    const selfScopedRole = roles.includes(APP_CONSTANTS.ROLES.STAFF) || roles.includes(APP_CONSTANTS.ROLES.VENDOR);
    if (selfScopedRole && !roles.some((role) => serviceReadAdminRoles.has(role))) return next();
    return requirePermissionOrRoles(permission, APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN", APP_CONSTANTS.ROLES.VENDOR)(req, res, next);
};

const requireBranchLookupModule = (req: Request, res: Response, next: NextFunction) =>
    req.params.type === "branches" ? requireBranchModule(req, res, next) : next();
const serviceImageUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024, files: 1 },
    fileFilter: (_req, file, callback) => {
        if (["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.mimetype)) {
            callback(null, true);
            return;
        }
        callback(Object.assign(new Error("Service images must be JPEG, PNG, WEBP, or GIF files"), {
            status: 400,
            code: "INVALID_SERVICE_IMAGE",
        }));
    },
});

/**
 * @swagger
 * tags:
 *   - name: Services
 *     description: Salon services and combos management
 *   - name: Inventory Consumption
 *     description: Deprecated service mappings retained for API compatibility; consumption settings are managed in Inventory
 *   - name: Service Inventory Mapping
 *     description: Deprecated compatibility APIs; use inventory stock consumption settings instead
 */

router.use(authenticate, rejectCustomerAccount, checkModuleAccess("service_management"));

// --- Categories (Admin Only for mutation) ---
router.post("/categories", requirePermissionOrRoles("categories.create", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN"), validate({ body: createCategorySchema }), createCategory);
router.patch("/categories/:id", requirePermissionOrRoles("categories.edit", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN"), validate({ params: uuidParam("id"), body: updateCategorySchema }), updateCategory);
router.get("/categories", selfScopedReadAccess("categories.view"), getAllCategories);

// --- Services ---
router.get("/", selfScopedReadAccess("services.view"), getServices);
router.get("/lookups/:type", requireBranchLookupModule, requireAnyPermissionOrRoles(["services.create", "services.edit"], APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN"), validate({ params: serviceLookupTypeSchema, query: serviceLookupQuerySchema }), getServiceLookups);
router.post("/salon/:salonId", requireFeature("service_management"), requirePermissionOrRoles("services.create", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN", APP_CONSTANTS.ROLES.VENDOR), validate({ params: uuidParam("salonId") }), serviceImageUpload.single("image"), validate({ body: createServiceSchema }), createService);
router.get("/salon/:salonId", selfScopedReadAccess("services.view"), validate({ params: uuidOrAllParam("salonId") }), getSalonServices);
router.get("/:id", selfScopedReadAccess("services.view"), validate({ params: uuidParam("id") }), getServiceDetails);
/**
 * @swagger
 * /api/v1/services/{id}/inventory:
 *   get:
 *     tags: [Service Inventory Mapping]
 *     deprecated: true
 *     summary: List inventory consumption mappings for a service
 *     description: Legacy compatibility endpoint. Automatic consumption is configured on inventory stock items.
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }]
 *     responses: { 200: { description: Service mappings with stock, variant, product, and category details } }
 *   put:
 *     tags: [Service Inventory Mapping]
 *     deprecated: true
 *     summary: Replace the inventory mapping for a service
 *     description: Legacy compatibility endpoint. Automatic consumption is configured on inventory stock items.
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [items]
 *             properties:
 *               items:
 *                 type: array
 *                 maxItems: 100
 *                 items:
 *                   type: object
 *                   required: [stockId, quantityPerService, unit]
 *                   properties:
 *                     stockId: { type: string, format: uuid }
 *                     quantityPerService: { type: number, exclusiveMinimum: 0, example: 5 }
 *                     unit: { type: string, enum: [PIECE, ML, LITRE, GRAM, KG, PACK, UNIT] }
 *                     isActive: { type: boolean, default: true }
 *     responses: { 200: { description: Inventory mappings replaced atomically }, 400: { description: Invalid stock or unit mapping } }
 */
router.get("/:id/inventory", requireFeature("service_management"), requireFeature("inventory_management"), requirePermissionOrRoles("services.view", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN", APP_CONSTANTS.ROLES.VENDOR), validate({ params: uuidParam("id") }), getServiceInventory);
router.put("/:id/inventory", requireFeature("inventory_management"), requireFeature("service_management"), requirePermissionOrRoles("services.edit", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN", APP_CONSTANTS.ROLES.VENDOR), validate({ params: uuidParam("id") }), replaceServiceInventoryMappings);
/**
 * @swagger
 * /api/v1/services/{id}/inventory/copy:
 *   post:
 *     tags: [Service Inventory Mapping]
 *     deprecated: true
 *     summary: Copy inventory mappings from another service in the same salon
 *     description: Legacy compatibility endpoint. Automatic consumption is configured on inventory stock items.
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [sourceServiceId]
 *             properties:
 *               sourceServiceId: { type: string, format: uuid }
 *     responses: { 200: { description: Service mappings copied }, 400: { description: Services are not in the same salon } }
 */
router.post("/:id/inventory/copy", requireFeature("inventory_management"), requirePermissionOrRoles("services.edit", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN", APP_CONSTANTS.ROLES.VENDOR), validate({ params: uuidParam("id"), body: copyServiceInventoryMappingsSchema }), copyServiceInventory);
/**
 * @swagger
 * /api/v1/services/{id}/products:
 *   get:
 *     tags: [Service Inventory Mapping]
 *     deprecated: true
 *     summary: List products mapped to a service
 *     description: Legacy compatibility endpoint. Automatic consumption is configured on inventory stock items.
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }]
 *     responses: { 200: { description: Service product mappings with branch stock and unit details } }
 *   post:
 *     tags: [Service Inventory Mapping]
 *     deprecated: true
 *     summary: Add a product mapping to a service
 *     description: Legacy compatibility endpoint. Automatic consumption is configured on inventory stock items.
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [quantityPerService, unit]
 *             properties:
 *               stockId: { type: string, format: uuid }
 *               productId: { type: string, format: uuid }
 *               variantId: { type: string, format: uuid }
 *               branchId: { type: string, format: uuid, nullable: true }
 *               quantityPerService: { type: string, example: "20" }
 *               unit: { type: string, enum: [MG, G, KG, ML, L, PIECE, PCS, UNIT, PACK, PACKET, BOX, BOTTLE, TUBE, SET, INCH, FOOT, METRE] }
 *               isActive: { type: boolean }
 *     responses: { 201: { description: Product mapped }, 409: { description: Duplicate mapping } }
 *   put:
 *     tags: [Service Inventory Mapping]
 *     deprecated: true
 *     summary: Replace all product mappings for a service
 *     description: Legacy compatibility endpoint. Automatic consumption is configured on inventory stock items.
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [items]
 *             properties:
 *               items: { type: array, items: { type: object, required: [quantityPerService, unit] } }
 *     responses: { 200: { description: Mappings replaced atomically } }
 * /api/v1/services/{id}/products/{mappingId}:
 *   put:
 *     tags: [Service Inventory Mapping]
 *     deprecated: true
 *     summary: Update a service product mapping
 *     description: Legacy compatibility endpoint. Automatic consumption is configured on inventory stock items.
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *       - { in: path, name: mappingId, required: true, schema: { type: string, format: uuid } }
 *     requestBody: { required: true, content: { application/json: { schema: { type: object } } } }
 *     responses: { 200: { description: Mapping updated }, 404: { description: Mapping not found } }
 *   delete:
 *     tags: [Service Inventory Mapping]
 *     deprecated: true
 *     summary: Remove a product mapping from a service
 *     description: Legacy compatibility endpoint. Automatic consumption is configured on inventory stock items.
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *       - { in: path, name: mappingId, required: true, schema: { type: string, format: uuid } }
 *     responses: { 200: { description: Mapping removed }, 404: { description: Mapping not found } }
 */
router.get("/:id/products", requireFeature("inventory_management"), requirePermissionOrRoles("services.view", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN", APP_CONSTANTS.ROLES.VENDOR), validate({ params: uuidParam("id") }), getServiceInventory);
router.post("/:id/products", requireFeature("inventory_management"), requirePermissionOrRoles("services.edit", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN", APP_CONSTANTS.ROLES.VENDOR), validate({ params: uuidParam("id") }), createServiceInventoryMapping);
router.put("/:id/products", requireFeature("inventory_management"), requirePermissionOrRoles("services.edit", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN", APP_CONSTANTS.ROLES.VENDOR), validate({ params: uuidParam("id") }), replaceServiceInventoryMappings);
router.put("/:id/products/:mappingId", requireFeature("inventory_management"), requirePermissionOrRoles("services.edit", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN", APP_CONSTANTS.ROLES.VENDOR), validate({ params: serviceInventoryMappingParamsSchema }), updateServiceInventoryMapping);
router.delete("/:id/products/:mappingId", requireFeature("inventory_management"), requirePermissionOrRoles("services.edit", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN", APP_CONSTANTS.ROLES.VENDOR), validate({ params: serviceInventoryMappingParamsSchema }), deleteServiceInventoryMapping);
router.patch("/:id", requireFeature("service_management"), requirePermissionOrRoles("services.edit", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN", APP_CONSTANTS.ROLES.VENDOR), validate({ params: uuidParam("id") }), serviceImageUpload.single("image"), validate({ body: updateServiceSchema }), updateService);
router.delete("/:id", requireFeature("service_management"), requirePermissionOrRoles("services.delete", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN", APP_CONSTANTS.ROLES.VENDOR), validate({ params: uuidParam("id") }), deleteService);

// --- Combos ---
router.post("/salon/:salonId/combos", requirePermissionOrRoles("services.create", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN", APP_CONSTANTS.ROLES.VENDOR), validate({ params: uuidParam("salonId") }), serviceImageUpload.single("image"), validate({ body: createComboSchema }), createCombo);
router.get("/salon/:salonId/combos", selfScopedReadAccess("services.view"), validate({ params: uuidOrAllParam("salonId") }), getCombos);
router.patch("/combos/:id", requirePermissionOrRoles("services.edit", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN", APP_CONSTANTS.ROLES.VENDOR), validate({ params: uuidParam("id") }), serviceImageUpload.single("image"), validate({ body: updateComboSchema }), updateCombo);

export default router;
