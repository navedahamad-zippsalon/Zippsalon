import { Router } from "express";
import multer from "multer";
import { authenticate, authorizeRoles } from "../../common/middleware/auth.middleware";
import { requirePermissionOrRoles } from "../../common/middleware/permission.middleware";
import { validate } from "../../common/middleware/validate.middleware";
import { uuidParam } from "../../validators/common";
import { requireCompletedProfileExceptOnboarding } from "../customer/customer-profile.middleware";
import { mainCategoriesService } from "./main-categories.service";
import {
  mainCategoryCreateSchema,
  mainCategoryUpdateSchema,
  mainCategoryStatusSchema,
  mainCategoryListSchema,
  mainCategoryDisplayOrderSchema,
  mainCategoryHomeSettingsSchema,
} from "./main-categories.validation";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
});

export const mainCategoriesAdminRouter = Router();

const adminAccess = [
  authenticate,
  authorizeRoles("ADMIN", "SUPER_ADMIN"),
];

mainCategoriesAdminRouter.use(...adminAccess);

/**
 * @swagger
 * /api/v1/admin/main-categories:
 *   get:
 *     tags: [Admin]
 *     summary: List admin main categories
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: page, schema: { type: integer, default: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, default: 20 } }
 *       - { in: query, name: search, schema: { type: string } }
 *       - { in: query, name: status, schema: { type: string, enum: [active, inactive, all] } }
 *       - { in: query, name: isFeatured, schema: { type: string, enum: ["true", "false"] } }
 *       - { in: query, name: showOnCustomerHome, schema: { type: string, enum: ["true", "false"] } }
 *     responses:
 *       200: { description: Paginated main categories }
 *       401: { description: Authentication required }
 *       403: { description: Administrator or category permission required }
 *   post:
 *     tags: [Admin]
 *     summary: Create a main category
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             required: [name]
 *             properties:
 *               name: { type: string }
 *               slug: { type: string }
 *               description: { type: string }
 *               status: { type: string, enum: ["true", "false"] }
 *               isFeatured: { type: string, enum: ["true", "false"] }
 *               showOnCustomerHome: { type: string, enum: ["true", "false"] }
 *               displayOrder: { type: integer }
 *               image: { type: string, format: binary }
 *               imageUrl: { type: string, nullable: true }
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name]
 *             properties:
 *               name: { type: string }
 *               slug: { type: string }
 *               description: { type: string }
 *               status: { type: boolean }
 *               isFeatured: { type: boolean }
 *               showOnCustomerHome: { type: boolean }
 *               displayOrder: { type: integer }
 *               imageUrl: { type: string }
 *     responses:
 *       201: { description: Main category created }
 * /api/v1/admin/main-categories/home-settings:
 *   get:
 *     tags: [Admin]
 *     summary: Get customer home main-category settings
 *     security: [{ bearerAuth: [] }]
 *     responses: { 200: { description: Home category settings } }
 *   put:
 *     tags: [Admin]
 *     summary: Update customer home main-category settings
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [enabled, maxCategories]
 *             properties:
 *               enabled: { type: boolean }
 *               maxCategories: { type: integer, minimum: 1, maximum: 500 }
 *     responses: { 200: { description: Settings updated } }
 * /api/v1/admin/main-categories/display-order:
 *   put:
 *     tags: [Admin]
 *     summary: Update main-category display order
 *     security: [{ bearerAuth: [] }]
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
 *                 items:
 *                   type: object
 *                   required: [id, displayOrder]
 *                   properties:
 *                     id: { type: string, format: uuid }
 *                     displayOrder: { type: integer, minimum: 0 }
 *     responses: { 200: { description: Display order updated } }
 * /api/v1/admin/main-categories/{id}:
 *   get:
 *     tags: [Admin]
 *     summary: Get a main category
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }]
 *     responses: { 200: { description: Main category }, 404: { description: Not found } }
 *   put:
 *     tags: [Admin]
 *     summary: Update a main category
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }]
 *     requestBody:
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             properties:
 *               name: { type: string }
 *               slug: { type: string }
 *               description: { type: string }
 *               status: { type: string, enum: ["true", "false"] }
 *               isFeatured: { type: string, enum: ["true", "false"] }
 *               showOnCustomerHome: { type: string, enum: ["true", "false"] }
 *               displayOrder: { type: integer }
 *               image: { type: string, format: binary }
 *               imageUrl: { type: string, nullable: true }
 *     responses: { 200: { description: Main category updated }, 404: { description: Not found } }
 *   delete:
 *     tags: [Admin]
 *     summary: Soft-delete a main category
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }]
 *     responses: { 200: { description: Main category deleted } }
 * /api/v1/admin/main-categories/{id}/status:
 *   patch:
 *     tags: [Admin]
 *     summary: Enable or disable a main category
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [status]
 *             properties:
 *               status: { type: boolean }
 *     responses: { 200: { description: Status updated } }
 * /api/v1/customer/main-categories:
 *   get:
 *     tags: [Customer]
 *     summary: List customer-visible main categories
 *     security: [{ bearerAuth: [] }]
 *     responses: { 200: { description: Active categories configured for customer home } }
 * /api/v1/customer/main-categories/{id}:
 *   get:
 *     tags: [Customer]
 *     summary: Get a customer-visible main category
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }]
 *     responses: { 200: { description: Main category }, 404: { description: Not found } }
 * /api/v1/customer/home/main-categories:
 *   get:
 *     tags: [Customer]
 *     summary: List categories configured for the customer home page
 *     security: [{ bearerAuth: [] }]
 *     responses: { 200: { description: Limited, ordered customer home categories } }
 */
mainCategoriesAdminRouter.get("/", requirePermissionOrRoles("categories.view", "ADMIN", "SUPER_ADMIN"), validate({ query: mainCategoryListSchema }), async (req: any, res, next) => {
  try { res.json({ success: true, message: "Main categories fetched successfully", data: await mainCategoriesService.list(req.query) }); }
  catch (error) { next(error); }
});
mainCategoriesAdminRouter.get("/home-settings", requirePermissionOrRoles("categories.view", "ADMIN", "SUPER_ADMIN"), async (_req, res, next) => {
  try { res.json({ success: true, data: await mainCategoriesService.getHomeSettings() }); }
  catch (error) { next(error); }
});
mainCategoriesAdminRouter.put("/display-order", requirePermissionOrRoles("categories.edit", "ADMIN", "SUPER_ADMIN"), validate({ body: mainCategoryDisplayOrderSchema }), async (req: any, res, next) => {
  try { await mainCategoriesService.setDisplayOrder(req.body.items, req.user.userId); res.json({ success: true, message: "Main category display order updated successfully", data: await mainCategoriesService.list({ page: 1, limit: 100, sortBy: "displayOrder", sortOrder: "asc" }) }); }
  catch (error) { next(error); }
});
mainCategoriesAdminRouter.put("/home-settings", requirePermissionOrRoles("categories.edit", "ADMIN", "SUPER_ADMIN"), validate({ body: mainCategoryHomeSettingsSchema }), async (req: any, res, next) => {
  try { res.json({ success: true, message: "Customer home category settings updated successfully", data: await mainCategoriesService.updateHomeSettings(req.body) }); }
  catch (error) { next(error); }
});
mainCategoriesAdminRouter.post("/", requirePermissionOrRoles("categories.create", "ADMIN", "SUPER_ADMIN"), upload.single("image"), validate({ body: mainCategoryCreateSchema }), async (req: any, res, next) => {
  try { res.status(201).json({ success: true, message: "Main category created successfully", data: await mainCategoriesService.create(req.body, req.user.userId, req.file) }); }
  catch (error) { next(error); }
});
mainCategoriesAdminRouter.get("/:id", requirePermissionOrRoles("categories.view", "ADMIN", "SUPER_ADMIN"), validate({ params: uuidParam("id") }), async (req: any, res, next) => {
  try { res.json({ success: true, data: await mainCategoriesService.get(req.params.id) }); }
  catch (error) { next(error); }
});
mainCategoriesAdminRouter.put("/:id", requirePermissionOrRoles("categories.edit", "ADMIN", "SUPER_ADMIN"), upload.single("image"), validate({ params: uuidParam("id"), body: mainCategoryUpdateSchema }), async (req: any, res, next) => {
  try { res.json({ success: true, message: "Main category updated successfully", data: await mainCategoriesService.update(req.params.id, req.body, req.user.userId, req.file) }); }
  catch (error) { next(error); }
});
mainCategoriesAdminRouter.patch("/:id/status", requirePermissionOrRoles("categories.edit", "ADMIN", "SUPER_ADMIN"), validate({ params: uuidParam("id"), body: mainCategoryStatusSchema }), async (req: any, res, next) => {
  try { res.json({ success: true, message: "Main category status updated successfully", data: await mainCategoriesService.setStatus(req.params.id, req.body.status, req.user.userId) }); }
  catch (error) { next(error); }
});
mainCategoriesAdminRouter.delete("/:id", requirePermissionOrRoles("categories.delete", "ADMIN", "SUPER_ADMIN"), validate({ params: uuidParam("id") }), async (req: any, res, next) => {
  try { res.json({ success: true, message: "Main category deleted successfully", data: await mainCategoriesService.softDelete(req.params.id, req.user.userId) }); }
  catch (error) { next(error); }
});

export const mainCategoriesCustomerRouter = Router();
mainCategoriesCustomerRouter.use(authenticate, authorizeRoles("CUSTOMER"), requireCompletedProfileExceptOnboarding);
mainCategoriesCustomerRouter.get("/main-categories", async (_req, res, next) => {
  try { res.json({ success: true, message: "Main categories fetched successfully", data: await mainCategoriesService.customerList() }); }
  catch (error) { next(error); }
});
mainCategoriesCustomerRouter.get("/home/main-categories", async (_req, res, next) => {
  try { res.json({ success: true, message: "Customer home main categories fetched successfully", data: await mainCategoriesService.customerList() }); }
  catch (error) { next(error); }
});
mainCategoriesCustomerRouter.get("/main-categories/:id", validate({ params: uuidParam("id") }), async (req: any, res, next) => {
  try { res.json({ success: true, data: await mainCategoriesService.customerGet(req.params.id) }); }
  catch (error) { next(error); }
});
