import { Router } from 'express';
import { authenticate, authorizeRoles, rejectCustomerAccount } from '../../common/middleware/auth.middleware';
import { APP_CONSTANTS } from '../../common/constants/app.constants';
import { inventoryController } from './inventory.controller';
import { requirePermissionOrRoles } from '../../common/middleware/permission.middleware';
import { validate } from '../../common/middleware/validate.middleware';
import { requireFeature } from '../subscription/entitlement.middleware';
import { uuidParam } from '../../validators/common';
import {
  inventoryConsumptionCreateSchema,
  inventoryConsumptionQuerySchema,
  extraConsumptionCreateSchema,
  extraConsumptionQuerySchema,
  inventoryConsumptionAnalyticsQuerySchema,
  inventoryNotificationQuerySchema,
  inventoryNotificationSettingsQuerySchema,
  inventoryNotificationSettingsSchema,
  lowStockQuerySchema,
  inventoryTransactionQuerySchema,
  inventoryUnitConversionQuerySchema,
  productServiceInventoryMappingsParamsSchema,
  productServiceInventoryMappingsSchema,
  serviceInventoryMappingCreateSchema,
  serviceInventoryMappingParamsSchema,
  serviceInventoryMappingUpdateSchema,
  stockPurchaseSchema,
  stockConsumptionSettingsSchema,
  categoryListQuerySchema,
} from './inventory.validation';
import inventoryReportRoutes from './inventory-report.routes';
import multer from 'multer';

const router = Router();
const vendor = authorizeRoles(APP_CONSTANTS.ROLES.VENDOR);
const admin = authorizeRoles(APP_CONSTANTS.ROLES.ADMIN, 'SUPER_ADMIN');
// Salon-stock access is decided from salon ownership in the service.  Do not
// gate it on VENDOR: vendors must never acquire stock write access by role.
const catalogManager = authorizeRoles(APP_CONSTANTS.ROLES.ADMIN, 'SUPER_ADMIN', APP_CONSTANTS.ROLES.VENDOR);
const inventoryImageUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 8 } });

router.use(authenticate, rejectCustomerAccount);
router.use(
  requireFeature('inventory_management'),
  requirePermissionOrRoles('inventory.view', APP_CONSTANTS.ROLES.ADMIN, 'SUPER_ADMIN')
);
router.use(inventoryReportRoutes);

/**
 * @swagger
 * tags:
 *   - name: Inventory - Vendor
 *     description: Vendor-owned product, listing, and stock operations
 *   - name: Inventory - Admin
 *     description: Admin inventory search, approval, reporting, and low-stock operations
 *   - name: Inventory - Catalog
 *     description: Inventory categories and brands
 * components:
 *   schemas:
 *     InventoryVariant:
 *       type: object
 *       required: [name, sku]
 *       properties:
 *         id: { type: string, format: uuid }
 *         name: { type: string, example: 500ml }
 *         sku: { type: string, example: SHMP-500 }
 *         barcode: { type: string }
 *         costPrice: { type: number, minimum: 0 }
 *         mrp: { type: number, minimum: 0 }
 *         sellingPrice: { type: number, minimum: 0 }
 *         volume: { type: number, minimum: 0 }
 *         volumeUnit: { type: string, example: ML }
 *         unitCategory: { type: string, enum: [WEIGHT, VOLUME, QUANTITY, LENGTH] }
 *         baseUnit: { type: string }
 *         purchaseUnit: { type: string }
 *         stockUnit: { type: string }
 *         packageSize: { type: number, exclusiveMinimum: 0 }
 *         defaultConsumptionQuantity: { type: number, exclusiveMinimum: 0 }
 *         defaultConsumptionUnit: { type: string }
 *         stock: { type: number, minimum: 0, description: Opening amount in purchaseUnit; converted to stockUnit when configured }
 *         reorderLevel: { type: number, minimum: 0 }
 *     InventoryProductCreate:
 *       type: object
 *       required: [name, salonId, variants]
 *       properties:
 *         name: { type: string, example: Professional Shampoo }
 *         description: { type: string }
 *         shortDescription: { type: string }
 *         categoryId: { type: string, format: uuid, nullable: true }
 *         brandId: { type: string, format: uuid, nullable: true }
 *         productType: { type: string, enum: [RETAIL, CONSUMABLE, BOTH, PROFESSIONAL, SERVICE_PRODUCT, OTHER] }
 *         status: { type: string, enum: [DRAFT, ACTIVE, INACTIVE, ARCHIVED] }
 *         gstRate: { type: number, minimum: 0, maximum: 100 }
 *         hsnCode: { type: string }
 *         salonId: { type: string, format: uuid }
 *         branchId: { type: string, format: uuid, nullable: true }
 *         supplier: { type: string, nullable: true }
 *         expiryDate: { type: string, format: date, nullable: true }
 *         vendorPrice: { type: number, minimum: 0 }
 *         listingSellingPrice: { type: number, minimum: 0 }
 *         discount: { type: number, minimum: 0, maximum: 100 }
 *         listingStatus: { type: string, enum: [PENDING, ACTIVE] }
 *         images: { type: array, items: { type: object, required: [url], properties: { url: { type: string }, altText: { type: string }, sortOrder: { type: integer }, isPrimary: { type: boolean } } } }
 *         variants: { type: array, items: { $ref: '#/components/schemas/InventoryVariant' } }
 *     InventoryProductUpdate:
 *       type: object
 *       description: Partial product/listing update. Do not send variant stock; adjust on-hand stock through PUT /api/v1/inventory/vendor/stock/{id}.
 *       properties:
 *         name: { type: string }
 *         description: { type: string }
 *         shortDescription: { type: string }
 *         categoryId: { type: string, format: uuid, nullable: true }
 *         brandId: { type: string, format: uuid, nullable: true }
 *         productType: { type: string, enum: [RETAIL, CONSUMABLE, BOTH, PROFESSIONAL, SERVICE_PRODUCT, OTHER] }
 *         status: { type: string, enum: [DRAFT, ACTIVE, INACTIVE, ARCHIVED] }
 *         gstRate: { type: number, minimum: 0, maximum: 100 }
 *         hsnCode: { type: string }
 *         vendorPrice: { type: number, minimum: 0 }
 *         listingSellingPrice: { type: number, minimum: 0 }
 *         sellingPrice: { type: number, minimum: 0, description: Legacy alias for listingSellingPrice }
 *         discount: { type: number, minimum: 0, maximum: 100 }
 *         supplier: { type: string, nullable: true }
 *         expiryDate: { type: string, format: date, nullable: true }
 *         listingStatus: { type: string, enum: [PENDING, ACTIVE, INACTIVE, ARCHIVED] }
 *         images: { type: array, items: { type: object, required: [url], properties: { url: { type: string }, altText: { type: string }, sortOrder: { type: integer }, isPrimary: { type: boolean } } } }
 *         variants:
 *           type: array
 *           items:
 *             type: object
 *             properties:
 *               id: { type: string, format: uuid }
 *               name: { type: string }
 *               sku: { type: string }
 *               barcode: { type: string }
 *               costPrice: { type: number, minimum: 0 }
 *               mrp: { type: number, minimum: 0 }
 *               sellingPrice: { type: number, minimum: 0 }
 *               packageSize: { type: number, exclusiveMinimum: 0 }
 *               defaultConsumptionQuantity: { type: number, exclusiveMinimum: 0 }
 *               defaultConsumptionUnit: { type: string }
 *     InventoryStockUpdate:
 *       type: object
 *       properties:
 *         quantity: { type: integer, minimum: 0 }
 *         reservedQuantity: { type: integer, minimum: 0 }
 *         reorderLevel: { type: integer, minimum: 0 }
 */

/**
 * @swagger
 * /api/v1/inventory/vendor/products:
 *   post:
 *     tags: [Inventory - Vendor]
 *     summary: Create a vendor product and listing
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json: { schema: { $ref: '#/components/schemas/InventoryProductCreate' } }
 *     responses:
 *       201: { description: Product created in PENDING approval state }
 *       409: { description: Duplicate SKU or listing }
 *   get:
 *     tags: [Inventory - Vendor]
 *     summary: List the authenticated vendor's products
 *     security: [{ bearerAuth: [] }]
 *     parameters: &inventoryFilters
 *       - { in: query, name: search, schema: { type: string } }
 *       - { in: query, name: status, schema: { type: string, enum: [DRAFT, ACTIVE, INACTIVE, ARCHIVED] } }
 *       - { in: query, name: categoryId, schema: { type: string, format: uuid } }
 *       - { in: query, name: salonId, schema: { type: string, format: uuid } }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *       - { in: query, name: stockStatus, schema: { type: string, enum: [IN_STOCK, LOW_STOCK, OUT_OF_STOCK] } }
 *       - { in: query, name: listingStatus, schema: { type: string, enum: [PENDING, ACTIVE, INACTIVE, ARCHIVED, REJECTED] } }
 *       - { in: query, name: sortBy, schema: { type: string, enum: [name, price, createdAt, updatedAt] } }
 *       - { in: query, name: sortOrder, schema: { type: string, enum: [asc, desc] } }
 *       - { in: query, name: startDate, schema: { type: string, format: date-time } }
 *       - { in: query, name: endDate, schema: { type: string, format: date-time } }
 *       - { in: query, name: page, schema: { type: integer, default: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, default: 20, maximum: 100 } }
 *     responses:
 *       200: { description: Paginated vendor products }
 */
router.post('/vendor/products', vendor, requirePermissionOrRoles('inventory.create', APP_CONSTANTS.ROLES.ADMIN, 'SUPER_ADMIN'), inventoryController.create);
router.get('/vendor/products', vendor, inventoryController.vendorList);
router.post('/vendor/products/images', vendor, inventoryImageUpload.array('images', 8), inventoryController.uploadImages);

/**
 * @swagger
 * /api/v1/inventory/vendor/products/{id}:
 *   get:
 *     tags: [Inventory - Vendor]
 *     summary: Get one vendor product listing
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }]
 *     responses: { 200: { description: Product listing }, 404: { description: Listing not found } }
 *   put:
 *     tags: [Inventory - Vendor]
 *     summary: Update an owned product listing
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }]
 *     requestBody:
 *       content:
 *         application/json: { schema: { $ref: '#/components/schemas/InventoryProductUpdate' } }
 *     responses:
 *       200: { description: Product/listing updated }
 *       400: { description: Invalid update or stock must be changed through the stock API }
 *       409: { description: Duplicate SKU }
 *   delete:
 *     tags: [Inventory - Vendor]
 *     summary: Archive an owned product
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }]
 *     responses: { 200: { description: Product archived } }
 */
router.get('/vendor/products/:id', vendor, inventoryController.vendorGet);
router.put('/vendor/products/:id', vendor, requirePermissionOrRoles('inventory.edit', APP_CONSTANTS.ROLES.ADMIN, 'SUPER_ADMIN'), inventoryController.vendorUpdate);
router.delete('/vendor/products/:id', vendor, requirePermissionOrRoles('inventory.delete', APP_CONSTANTS.ROLES.ADMIN, 'SUPER_ADMIN'), inventoryController.vendorDelete);
router.patch('/vendor/products/:id/status', vendor, requirePermissionOrRoles('inventory.edit', APP_CONSTANTS.ROLES.ADMIN, 'SUPER_ADMIN'), inventoryController.vendorStatus);

/**
 * @swagger
 * /api/v1/inventory/vendor/stock:
 *   get:
 *     tags: [Inventory - Vendor]
 *     summary: List stock for the authenticated vendor
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: salonId, schema: { type: string, format: uuid } }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *       - { in: query, name: productId, schema: { type: string, format: uuid } }
 *       - { in: query, name: categoryId, schema: { type: string, format: uuid } }
 *       - { in: query, name: stockStatus, schema: { type: string, enum: [IN_STOCK, LOW_STOCK, OUT_OF_STOCK] } }
 *       - { in: query, name: search, schema: { type: string } }
 *       - { in: query, name: sortBy, schema: { type: string, enum: [quantity, name, createdAt, updatedAt] } }
 *       - { in: query, name: sortOrder, schema: { type: string, enum: [asc, desc] } }
 *       - { in: query, name: startDate, schema: { type: string, format: date-time } }
 *       - { in: query, name: endDate, schema: { type: string, format: date-time } }
 *       - { in: query, name: page, schema: { type: integer, default: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, default: 20, maximum: 100 } }
 *     responses: { 200: { description: Paginated stock records } }
 */
router.get('/vendor/stock', vendor, inventoryController.stock);
router.put('/vendor/stock/:id', vendor, requirePermissionOrRoles('inventory.edit', APP_CONSTANTS.ROLES.ADMIN, 'SUPER_ADMIN'), inventoryController.updateVendorStock);

/**
 * @swagger
 * /api/v1/inventory/vendor/stock/{id}:
 *   put:
 *     tags: [Inventory - Vendor]
 *     summary: Update owned stock
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json: { schema: { $ref: '#/components/schemas/InventoryStockUpdate' } }
 *     responses: { 200: { description: Stock updated }, 400: { description: Invalid or negative stock } }
 */
router.get('/salon/products', inventoryController.salonProducts);
router.get('/salon/stock', inventoryController.salonStock);
router.post('/salon/stock', requirePermissionOrRoles('inventory.create', APP_CONSTANTS.ROLES.ADMIN, 'SUPER_ADMIN'), inventoryController.createSalonStock);
router.put('/salon/stock/:id', requirePermissionOrRoles('inventory.edit', APP_CONSTANTS.ROLES.ADMIN, 'SUPER_ADMIN'), inventoryController.updateSalonStock);
router.delete('/salon/stock/:id', requirePermissionOrRoles('inventory.delete', APP_CONSTANTS.ROLES.ADMIN, 'SUPER_ADMIN'), inventoryController.removeSalonStock);

/**
 * @swagger
 * /api/v1/inventory/products:
 *   get:
 *     tags: [Inventory - Catalog]
 *     summary: List products and stock available to the authenticated salon
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: salonId, schema: { type: string, format: uuid } }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *       - { in: query, name: categoryId, schema: { type: string, format: uuid } }
 *       - { in: query, name: search, schema: { type: string } }
 *     responses: { 200: { description: Salon-scoped products with stock } }
 * /api/v1/inventory/products/{productId}:
 *   get:
 *     tags: [Inventory - Catalog]
 *     summary: Get product stock details within the authenticated salon scope
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: productId, required: true, schema: { type: string, format: uuid } }]
 *     responses: { 200: { description: Product stock details }, 404: { description: Product stock not found in this salon scope } }
 * /api/v1/inventory/stock:
 *   get:
 *     tags: [Inventory - Vendor]
 *     summary: List salon stock with available quantities
 *     security: [{ bearerAuth: [] }]
 *     responses: { 200: { description: Salon-scoped stock records } }
 * /api/v1/inventory/services/{id}:
 *   get:
 *     tags: [Service Inventory Mapping]
 *     summary: List configured stock mappings for a service
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }]
 *     responses: { 200: { description: Default service consumption mappings } }
 * /api/v1/inventory/products/{productId}/services:
 *   get:
 *     tags: [Service Inventory Mapping]
 *     summary: List services that consume this inventory product
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: productId, required: true, schema: { type: string, format: uuid } }]
 *     responses: { 200: { description: Mappings using the existing service inventory records } }
 *   put:
 *     tags: [Service Inventory Mapping]
 *     summary: Replace service mappings for this product
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: productId, required: true, schema: { type: string, format: uuid } }]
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
 *                   required: [serviceId, stockId, quantityPerService, unit]
 *                   properties:
 *                     serviceId: { type: string, format: uuid }
 *                     stockId: { type: string, format: uuid }
 *                     quantityPerService: { type: number, exclusiveMinimum: 0 }
 *                     unit: { type: string, enum: [PIECE, ML, LITRE, GRAM, KG, PACK, UNIT] }
 *                     isActive: { type: boolean }
 *     responses: { 200: { description: Product mappings replaced atomically }, 400: { description: Invalid service, stock or unit mapping } }
 * /api/v1/inventory/services/{id}/products:
 *   post:
 *     tags: [Service Inventory Mapping]
 *     summary: Add or replace one service stock mapping
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }]
 *     requestBody: { required: true, content: { application/json: { schema: { type: object, required: [stockId, quantityPerService, unit] } } } }
 *     responses: { 201: { description: Mapping added or updated } }
 * /api/v1/inventory/services/{id}/products/{mappingId}:
 *   put:
 *     tags: [Service Inventory Mapping]
 *     summary: Update a service stock mapping
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *       - { in: path, name: mappingId, required: true, schema: { type: string, format: uuid } }
 *     requestBody: { required: true, content: { application/json: { schema: { type: object } } } }
 *     responses: { 200: { description: Mapping updated }, 404: { description: Mapping not found } }
 * /api/v1/inventory/consumption:
 *   get:
 *     tags: [Inventory - Vendor]
 *     summary: Get actual inventory consumption and stock-ledger history for a booking
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: query, name: bookingId, required: true, schema: { type: string, format: uuid } }]
 *     responses: { 200: { description: Booking consumption and ledger history } }
 *   post:
 *     tags: [Inventory - Vendor]
 *     summary: Save actual product consumption for a booking before completion
 *     security: [{ bearerAuth: [] }]
 *     requestBody: { required: true, content: { application/json: { schema: { type: object, required: [bookingId, items] } } } }
 *     responses: { 200: { description: Actual consumption draft saved }, 409: { description: Consumption is finalized or booking is completed } }
 */
router.get('/products', inventoryController.salonProducts);
/**
 * @swagger
 * /api/v1/inventory/units:
 *   get:
 *     tags: [Inventory - Catalog]
 *     summary: List supported inventory units and their categories
 *     security: [{ bearerAuth: [] }]
 *     responses: { 200: { description: Supported units and base-unit factors for weight, volume, quantity, and length } }
 * /api/v1/inventory/units/conversions:
 *   get:
 *     tags: [Inventory - Catalog]
 *     summary: Convert a quantity between compatible units
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: quantity, required: true, schema: { type: string, example: "1.5" } }
 *       - { in: query, name: fromUnit, required: true, schema: { type: string, example: L } }
 *       - { in: query, name: toUnit, required: true, schema: { type: string, example: ML } }
 *     responses: { 200: { description: Converted decimal quantity }, 400: { description: Unit categories are incompatible } }
 */
router.get('/units', inventoryController.units);
router.get('/units/conversions', validate({ query: inventoryUnitConversionQuerySchema }), inventoryController.convertUnits);
router.get('/products/:productId/services', requireFeature('service_management'), requirePermissionOrRoles('services.view', APP_CONSTANTS.ROLES.ADMIN, 'SUPER_ADMIN', APP_CONSTANTS.ROLES.VENDOR), validate({ params: productServiceInventoryMappingsParamsSchema }), inventoryController.productServiceMappings);
router.put('/products/:productId/services', requireFeature('service_management'), requirePermissionOrRoles('services.edit', APP_CONSTANTS.ROLES.ADMIN, 'SUPER_ADMIN', APP_CONSTANTS.ROLES.VENDOR), validate({ params: productServiceInventoryMappingsParamsSchema, body: productServiceInventoryMappingsSchema }), inventoryController.replaceProductServiceMappings);
router.get('/products/:productId', validate({ params: uuidParam('productId') }), inventoryController.salonProduct);
router.get('/stock', inventoryController.salonStock);

/**
 * @swagger
 * /api/v1/inventory/{id}/consumption-settings:
 *   get:
 *     tags: [Inventory - Consumption]
 *     summary: Get consumption and low-stock settings for one salon stock item
 *     description: Settings are scoped to the stock record, so salon and branch values are independent. Requires inventory.view access.
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid }, description: InventoryStock ID }]
 *     responses:
 *       200: { description: Stock consumption configuration and current available quantity }
 *       403: { description: Caller does not have access to this salon or branch }
 *       404: { description: Stock record not found }
 *   post:
 *     tags: [Inventory - Consumption]
 *     summary: Create consumption settings for a stock item
 *     description: Requires inventory.edit access. The unit must be compatible with the stock item's configured unit.
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [defaultConsumptionQuantity, defaultConsumptionUnit, automaticConsumptionEnabled]
 *             properties:
 *               defaultConsumptionQuantity: { type: number, exclusiveMinimum: 0, example: 40 }
 *               defaultConsumptionUnit: { type: string, enum: [ML, L, LITRE, G, GRAM, KG, PCS, PIECE, UNIT, BOTTLE, PACK, PACKET, BOX, CUSTOM] }
 *               automaticConsumptionEnabled: { type: boolean, example: true }
 *               minimumStockThreshold: { type: number, minimum: 0, example: 1000 }
 *               lowStockNotificationsEnabled: { type: boolean, default: true }
 *     responses:
 *       201: { description: Consumption settings created }
 *       400: { description: Invalid quantity or incompatible unit }
 *       403: { description: Caller cannot edit this inventory item }
 *   put:
 *     tags: [Inventory - Consumption]
 *     summary: Update consumption settings for a stock item
 *     description: Requires inventory.edit access. A threshold change is checked immediately for a low-stock crossing.
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [defaultConsumptionQuantity, defaultConsumptionUnit, automaticConsumptionEnabled]
 *             properties:
 *               defaultConsumptionQuantity: { type: number, exclusiveMinimum: 0 }
 *               defaultConsumptionUnit: { type: string }
 *               automaticConsumptionEnabled: { type: boolean }
 *               minimumStockThreshold: { type: number, minimum: 0 }
 *               lowStockNotificationsEnabled: { type: boolean }
 *     responses:
 *       200: { description: Consumption settings updated }
 *       400: { description: Invalid quantity or incompatible unit }
 *       403: { description: Caller cannot edit this inventory item }
 * /api/v1/inventory/consumption/extra:
 *   post:
 *     tags: [Inventory - Consumption]
 *     summary: Add extra product consumption to a booking
 *     description: Extra quantities are added to stock-level defaults. Requires inventory.edit access and an Idempotency-Key header. Completed bookings deduct immediately in the same transaction.
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: header, name: Idempotency-Key, required: true, schema: { type: string, maxLength: 200 } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [bookingId, extraConsumptions]
 *             properties:
 *               bookingId: { type: string, format: uuid }
 *               salonId: { type: string, format: uuid }
 *               branchId: { type: string, format: uuid, nullable: true }
 *               extraConsumptions:
 *                 type: array
 *                 items:
 *                   type: object
 *                   required: [inventoryProductId, quantity, unit]
 *                   properties:
 *                     inventoryProductId: { type: string, format: uuid, description: Product ID }
 *                     stockId: { type: string, format: uuid }
 *                     variantId: { type: string, format: uuid }
 *                     quantity: { type: number, exclusiveMinimum: 0, example: 20 }
 *                     unit: { type: string, example: ML }
 *                     reason: { type: string, maxLength: 500 }
 *     responses:
 *       201: { description: Extra consumption stored and deducted where the booking is already completed }
 *       200: { description: Idempotent replay of an already accepted request }
 *       400: { description: Invalid stock, unit, salon, branch, or idempotency key }
 *       403: { description: Caller cannot modify this booking's inventory }
 *       409: { description: Insufficient stock or idempotency key reused with different data }
 *   get:
 *     tags: [Inventory - Consumption]
 *     summary: List extra consumption audit records
 *     description: Requires inventory.view access to the supplied booking, salon, or branch scope.
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: bookingId, schema: { type: string, format: uuid } }
 *       - { in: query, name: salonId, schema: { type: string, format: uuid } }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *       - { in: query, name: productId, schema: { type: string, format: uuid } }
 *       - { in: query, name: staffId, schema: { type: string, format: uuid } }
 *       - { in: query, name: startDate, schema: { type: string, format: date-time } }
 *       - { in: query, name: endDate, schema: { type: string, format: date-time } }
 *       - { in: query, name: page, schema: { type: integer, default: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, default: 20, maximum: 100 } }
 *     responses:
 *       200: { description: Paginated extra consumption records with product and staff audit details }
 *       403: { description: Caller cannot access the requested scope }
 * /api/v1/inventory/consumption/booking/{bookingId}:
 *   get:
 *     tags: [Inventory - Consumption]
 *     summary: Get all default, extra, and reversal consumption for a booking
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: bookingId, required: true, schema: { type: string, format: uuid } }]
 *     responses: { 200: { description: Booking consumption, extra-entry audit, and transaction ledger }, 403: { description: Booking access denied }, 404: { description: Booking not found } }
 * /api/v1/inventory/consumption/{id}:
 *   get:
 *     tags: [Inventory - Consumption]
 *     summary: Get one booking consumption or extra-consumption record
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }]
 *     responses: { 200: { description: Consumption record }, 403: { description: Record access denied }, 404: { description: Record not found } }
 * /api/v1/inventory/stock-summary:
 *   get:
 *     tags: [Inventory - Consumption]
 *     summary: Get the authorized stock and movement summary
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: salonId, schema: { type: string, format: uuid } }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *       - { in: query, name: startDate, schema: { type: string, format: date-time } }
 *       - { in: query, name: endDate, schema: { type: string, format: date-time } }
 *     responses: { 200: { description: Current stock, value, and movement summary within caller scope } }
 * /api/v1/inventory/low-stock:
 *   get:
 *     tags: [Inventory - Consumption]
 *     summary: List stock at or below its configured threshold
 *     description: Salon users must provide an authorized salonId or branchId; vendor and admin scopes follow their existing inventory access.
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: salonId, schema: { type: string, format: uuid } }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *       - { in: query, name: vendorId, schema: { type: string, format: uuid } }
 *       - { in: query, name: page, schema: { type: integer, default: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, default: 20, maximum: 100 } }
 *     responses: { 200: { description: Paginated low-stock items }, 403: { description: Scope access denied } }
 * /api/v1/inventory/notifications:
 *   get:
 *     tags: [Inventory - Consumption]
 *     summary: Get low-stock WhatsApp notification history
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: salonId, schema: { type: string, format: uuid } }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *       - { in: query, name: stockId, schema: { type: string, format: uuid } }
 *       - { in: query, name: status, schema: { type: string, enum: [QUEUED, SUBMITTED, SENT, DELIVERED, READ, FAILED] } }
 *       - { in: query, name: page, schema: { type: integer, default: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, default: 20, maximum: 100 } }
 *     responses: { 200: { description: Paginated notification and delivery history }, 403: { description: Scope access denied } }
 * /api/v1/inventory/notifications/settings:
 *   get:
 *     tags: [Inventory - Consumption]
 *     summary: Get low-stock WhatsApp notification preferences
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: salonId, required: true, schema: { type: string, format: uuid } }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *     responses: { 200: { description: Salon- or branch-scoped notification preferences }, 403: { description: Scope access denied } }
 *   put:
 *     tags: [Inventory - Consumption]
 *     summary: Save low-stock WhatsApp notification preferences
 *     description: Requires inventory.edit access. Enabled settings must use a connected account and an approved utility template with a {{1}} placeholder.
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [salonId, enabled, recipient]
 *             properties:
 *               salonId: { type: string, format: uuid }
 *               branchId: { type: string, format: uuid, nullable: true }
 *               enabled: { type: boolean }
 *               connectionId: { type: string, format: uuid, nullable: true }
 *               templateId: { type: string, format: uuid, nullable: true }
 *               recipient: { type: string, example: "+919876543210" }
 *     responses:
 *       200: { description: Notification preferences saved }
 *       400: { description: Invalid or unapproved WhatsApp configuration }
 *       403: { description: Caller cannot edit this scope }
 */
router.get('/:id/consumption-settings', validate({ params: uuidParam('id') }), inventoryController.stockConsumptionSettingsGet);
router.post('/:id/consumption-settings', requirePermissionOrRoles('inventory.edit', APP_CONSTANTS.ROLES.ADMIN, 'SUPER_ADMIN'), validate({ params: uuidParam('id'), body: stockConsumptionSettingsSchema }), inventoryController.stockConsumptionSettingsSave);
router.put('/:id/consumption-settings', requirePermissionOrRoles('inventory.edit', APP_CONSTANTS.ROLES.ADMIN, 'SUPER_ADMIN'), validate({ params: uuidParam('id'), body: stockConsumptionSettingsSchema }), inventoryController.stockConsumptionSettingsSave);
router.post('/consumption/extra', requirePermissionOrRoles('inventory.edit', APP_CONSTANTS.ROLES.ADMIN, 'SUPER_ADMIN'), validate({ body: extraConsumptionCreateSchema }), inventoryController.addExtraConsumption);
router.get('/consumption/extra', validate({ query: extraConsumptionQuerySchema }), inventoryController.extraConsumptionList);
router.get('/consumption/booking/:bookingId', validate({ params: uuidParam('bookingId') }), inventoryController.bookingConsumptionByParam);
router.get('/consumption/:id', validate({ params: uuidParam('id') }), inventoryController.consumptionRecord);
router.get('/stock-summary', inventoryController.stockSummary);
router.get('/low-stock', validate({ query: lowStockQuerySchema }), inventoryController.scopedLowStock);
router.get('/notifications', validate({ query: inventoryNotificationQuerySchema }), inventoryController.notificationLogs);
router.get('/notifications/settings', validate({ query: inventoryNotificationSettingsQuerySchema }), inventoryController.notificationSettingsGet);
router.put('/notifications/settings', requirePermissionOrRoles('inventory.edit', APP_CONSTANTS.ROLES.ADMIN, 'SUPER_ADMIN'), validate({ body: inventoryNotificationSettingsSchema }), inventoryController.notificationSettingsSave);
/**
 * @swagger
 * /api/v1/inventory/transactions:
 *   get:
 *     tags: [Inventory - Catalog]
 *     summary: List inventory transaction history within the caller's authorized scope
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: salonId, schema: { type: string, format: uuid } }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *       - { in: query, name: vendorId, schema: { type: string, format: uuid } }
 *       - { in: query, name: productId, schema: { type: string, format: uuid } }
 *       - { in: query, name: bookingId, schema: { type: string, format: uuid } }
 *       - { in: query, name: invoiceId, schema: { type: string, format: uuid } }
 *       - { in: query, name: customerId, schema: { type: string, format: uuid } }
 *       - { in: query, name: staffId, schema: { type: string, format: uuid } }
 *       - { in: query, name: serviceId, schema: { type: string, format: uuid } }
 *       - { in: query, name: type, schema: { type: string, enum: [IN, OUT, ADJUSTMENT, RETURN, RESERVED, RELEASED, OPENING_STOCK, PURCHASE, SERVICE_CONSUMPTION, DEFAULT_CONSUMPTION, EXTRA_CONSUMPTION, MANUAL_ADJUSTMENT, WASTAGE, REVERSAL] } }
 *       - { in: query, name: startDate, schema: { type: string, format: date-time } }
 *       - { in: query, name: endDate, schema: { type: string, format: date-time } }
 *       - { in: query, name: page, schema: { type: integer, default: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, default: 20, maximum: 100 } }
 *     responses: { 200: { description: Paginated inventory transactions with stock, product, salon, and branch details } }
 */
router.get('/transactions', validate({ query: inventoryTransactionQuerySchema }), inventoryController.transactions);
/**
 * @swagger
 * /api/v1/inventory/reports/consumption:
 *   get:
 *     tags: [Inventory - Catalog]
 *     summary: Get inventory consumption analytics by period, product, service, staff, customer, and branch
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: salonId, schema: { type: string, format: uuid } }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *       - { in: query, name: categoryId, schema: { type: string, format: uuid } }
 *       - { in: query, name: productId, schema: { type: string, format: uuid } }
 *       - { in: query, name: serviceId, schema: { type: string, format: uuid } }
 *       - { in: query, name: startDate, schema: { type: string, format: date-time } }
 *       - { in: query, name: endDate, schema: { type: string, format: date-time } }
 *     responses: { 200: { description: Daily, weekly, monthly, product, service, staff, customer, and branch consumption totals } }
 */
router.get('/reports/consumption', validate({ query: inventoryConsumptionAnalyticsQuerySchema }), inventoryController.consumptionAnalytics);
/**
 * @swagger
 * /api/v1/inventory/stock/{id}/purchases:
 *   post:
 *     tags: [Inventory - Salon]
 *     summary: Receive a product purchase and convert it to stock units
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [quantity]
 *             properties:
 *               quantity: { type: string, example: "5" }
 *               unit: { type: string, example: BOTTLE }
 *               remarks: { type: string }
 *     responses: { 201: { description: Purchase recorded and stock updated }, 400: { description: Invalid or incompatible purchase unit } }
 */
router.post('/stock/:id/purchases', requirePermissionOrRoles('inventory.edit', APP_CONSTANTS.ROLES.ADMIN, 'SUPER_ADMIN', APP_CONSTANTS.ROLES.VENDOR), validate({ params: uuidParam('id'), body: stockPurchaseSchema }), inventoryController.receiveStockPurchase);
router.get('/services/:id', requireFeature('service_management'), requirePermissionOrRoles('services.view', APP_CONSTANTS.ROLES.ADMIN, 'SUPER_ADMIN', APP_CONSTANTS.ROLES.VENDOR), validate({ params: uuidParam('id') }), inventoryController.serviceMappings);
router.post('/services/:id/products', requireFeature('service_management'), requirePermissionOrRoles('services.edit', APP_CONSTANTS.ROLES.ADMIN, 'SUPER_ADMIN', APP_CONSTANTS.ROLES.VENDOR), validate({ params: uuidParam('id'), body: serviceInventoryMappingCreateSchema }), inventoryController.createServiceMapping);
router.put('/services/:id/products/:mappingId', requireFeature('service_management'), requirePermissionOrRoles('services.edit', APP_CONSTANTS.ROLES.ADMIN, 'SUPER_ADMIN', APP_CONSTANTS.ROLES.VENDOR), validate({ params: serviceInventoryMappingParamsSchema, body: serviceInventoryMappingUpdateSchema }), inventoryController.updateServiceMapping);
router.get('/consumption', validate({ query: inventoryConsumptionQuerySchema }), inventoryController.bookingConsumption);
router.post('/consumption', requirePermissionOrRoles('inventory.edit', APP_CONSTANTS.ROLES.ADMIN, 'SUPER_ADMIN'), validate({ body: inventoryConsumptionCreateSchema }), inventoryController.saveBookingConsumption);

/**
 * @swagger
 * /api/v1/inventory/categories:
 *   get:
 *     tags: [Inventory - Catalog]
 *     summary: List product categories
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: search, schema: { type: string } }
 *       - { in: query, name: vendorId, schema: { type: string, format: uuid } }
 *       - { in: query, name: salonId, schema: { type: string, format: uuid } }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *       - { in: query, name: status, schema: { type: string, enum: [ACTIVE, INACTIVE, ARCHIVED] } }
 *       - { in: query, name: parentId, description: "Parent category UUID, or root for top-level categories only", schema: { type: string, example: root } }
 *       - { in: query, name: sortBy, description: "Sort alphabetically by name or by creation/update date (newest: desc, oldest: asc)", schema: { type: string, enum: [name, createdAt, updatedAt] } }
 *       - { in: query, name: sortOrder, schema: { type: string, enum: [asc, desc] } }
 *       - { in: query, name: page, schema: { type: integer, default: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, default: 20, maximum: 100 } }
 *     description: Requires authentication, the inventory_management feature, and inventory.view permission. Results are restricted to categories visible to the authenticated admin/vendor and salon/branch scope.
 *     responses:
 *       200:
 *         description: Paginated categories including description, absolute imageUrl or null, status, parent, timestamps, and existing scope/product-count fields.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 data:
 *                   type: object
 *                   properties:
 *                     items:
 *                       type: array
 *                       items:
 *                         type: object
 *                         properties:
 *                           id: { type: string, format: uuid }
 *                           name: { type: string }
 *                           slug: { type: string }
 *                           description: { type: string, nullable: true }
 *                           imageUrl: { type: string, format: uri, nullable: true }
 *                           status: { type: string, enum: [ACTIVE, INACTIVE, ARCHIVED] }
 *                           parentId: { type: string, format: uuid, nullable: true }
 *                           parent: { type: object, nullable: true, properties: { id: { type: string, format: uuid }, name: { type: string } } }
 *                           createdAt: { type: string, format: date-time }
 *                           updatedAt: { type: string, format: date-time }
 *                     pagination:
 *                       type: object
 *                       properties:
 *                         page: { type: integer }
 *                         limit: { type: integer }
 *                         total: { type: integer }
 *                         totalPages: { type: integer }
 *                         hasNextPage: { type: boolean }
 *                         hasPreviousPage: { type: boolean }
 *       400: { description: Invalid pagination, filter, or sort parameters }
 *       401: { description: Authentication required }
 *       403: { description: Missing permission or inventory feature }
 *       500: { description: Database or server error }
 *   post:
 *     tags: [Inventory - Catalog]
 *     summary: Create a product category (admin)
 *     security: [{ bearerAuth: [] }]
 *     requestBody: { required: true, content: { application/json: { schema: { type: object, required: [name], properties: { name: { type: string }, slug: { type: string }, description: { type: string }, parentId: { type: string, format: uuid } } } } } }
 *     responses: { 201: { description: Category created } }
 * /api/v1/inventory/brands:
 *   get:
 *     tags: [Inventory - Catalog]
 *     summary: List product brands
 *     security: [{ bearerAuth: [] }]
 *     responses: { 200: { description: Brand list } }
 *   post:
 *     tags: [Inventory - Catalog]
 *     summary: Create a product brand (admin)
 *     security: [{ bearerAuth: [] }]
 *     requestBody: { required: true, content: { application/json: { schema: { type: object, required: [name], properties: { name: { type: string }, slug: { type: string }, description: { type: string } } } } } }
 *     responses: { 201: { description: Brand created } }
 */
router.get('/categories', validate({ query: categoryListQuerySchema }), inventoryController.categories);
router.get('/categories/:id', inventoryController.categoryGet);
router.post('/categories', catalogManager, requirePermissionOrRoles('inventory.create', APP_CONSTANTS.ROLES.ADMIN, 'SUPER_ADMIN'), inventoryController.createCategory);
router.put('/categories/:id', catalogManager, requirePermissionOrRoles('inventory.edit', APP_CONSTANTS.ROLES.ADMIN, 'SUPER_ADMIN'), inventoryController.updateCategory);
router.delete('/categories/:id', catalogManager, requirePermissionOrRoles('inventory.delete', APP_CONSTANTS.ROLES.ADMIN, 'SUPER_ADMIN'), inventoryController.deleteCategory);
router.get('/brands', inventoryController.brands);
router.post('/brands', catalogManager, requirePermissionOrRoles('inventory.create', APP_CONSTANTS.ROLES.ADMIN, 'SUPER_ADMIN'), inventoryController.createBrand);
router.put('/brands/:id', catalogManager, requirePermissionOrRoles('inventory.edit', APP_CONSTANTS.ROLES.ADMIN, 'SUPER_ADMIN'), inventoryController.updateBrand);
router.delete('/brands/:id', catalogManager, requirePermissionOrRoles('inventory.delete', APP_CONSTANTS.ROLES.ADMIN, 'SUPER_ADMIN'), inventoryController.deleteBrand);

/**
 * @swagger
 * /api/v1/inventory/admin/products:
 *   get:
 *     tags: [Inventory - Admin]
 *     summary: Search and filter all inventory products
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: search, schema: { type: string }, description: Product, variant, brand, or category search }
 *       - { in: query, name: sku, schema: { type: string } }
 *       - { in: query, name: barcode, schema: { type: string } }
 *       - { in: query, name: vendorId, schema: { type: string, format: uuid } }
 *       - { in: query, name: salonId, schema: { type: string, format: uuid } }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *       - { in: query, name: categoryId, schema: { type: string, format: uuid } }
 *       - { in: query, name: brandId, schema: { type: string, format: uuid } }
 *       - { in: query, name: status, schema: { type: string } }
 *       - { in: query, name: listingStatus, schema: { type: string } }
 *       - { in: query, name: productType, schema: { type: string } }
 *       - { in: query, name: stockStatus, schema: { type: string, enum: [IN_STOCK, LOW_STOCK, OUT_OF_STOCK] } }
 *       - { in: query, name: sortBy, schema: { type: string, enum: [name, price, stock, sku, createdAt, updatedAt] } }
 *       - { in: query, name: sortOrder, schema: { type: string, enum: [asc, desc] } }
 *       - { in: query, name: startDate, schema: { type: string, format: date-time } }
 *       - { in: query, name: endDate, schema: { type: string, format: date-time } }
 *       - { in: query, name: page, schema: { type: integer, default: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, default: 20, maximum: 100 } }
 *     responses: { 200: { description: Paginated admin product list } }
 */
router.get('/admin/products', admin, inventoryController.adminList);

/**
 * @swagger
 * /api/v1/inventory/admin/products/{id}:
 *   get:
 *     tags: [Inventory - Admin]
 *     summary: Get an inventory product
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }]
 *     responses: { 200: { description: Product details }, 404: { description: Product not found } }
 * /api/v1/inventory/admin/vendors/{vendorId}/products:
 *   get:
 *     tags: [Inventory - Admin]
 *     summary: List products for a vendor
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: vendorId, required: true, schema: { type: string, format: uuid } }]
 *     responses: { 200: { description: Vendor product list } }
 * /api/v1/inventory/admin/salons/{salonId}/products:
 *   get:
 *     tags: [Inventory - Admin]
 *     summary: List products for a salon
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: salonId, required: true, schema: { type: string, format: uuid } }]
 *     responses: { 200: { description: Salon product list } }
 * /api/v1/inventory/admin/branches/{branchId}/products:
 *   get:
 *     tags: [Inventory - Admin]
 *     summary: List products for a branch
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: branchId, required: true, schema: { type: string, format: uuid } }]
 *     responses: { 200: { description: Branch product list } }
 */
router.get('/admin/products/:id', admin, inventoryController.adminGet);
router.get('/admin/vendors/:vendorId/products', admin, inventoryController.adminVendor);
router.get('/admin/salons/:salonId/products', admin, inventoryController.adminSalon);
router.get('/admin/branches/:branchId/products', admin, inventoryController.adminBranch);

/**
 * @swagger
 * /api/v1/inventory/admin/listings/{id}/approval:
 *   patch:
 *     tags: [Inventory - Admin]
 *     summary: Approve or reject a vendor listing
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }]
 *     requestBody: { required: true, content: { application/json: { schema: { type: object, required: [status], properties: { status: { type: string, enum: [APPROVED, REJECTED] } } } } } }
 *     responses: { 200: { description: Listing status updated } }
 * /api/v1/inventory/admin/product-stats/{type}:
 *   get:
 *     tags: [Inventory - Admin]
 *     summary: Get inventory product aggregates
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: type, required: true, schema: { type: string, enum: [salons, vendors, salon-vendor] } }]
 *     responses: { 200: { description: Product statistics } }
 * /api/v1/inventory/admin/low-stock:
 *   get:
 *     tags: [Inventory - Admin]
 *     summary: List products at or below reorder level
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: salonId, schema: { type: string, format: uuid } }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *       - { in: query, name: vendorId, schema: { type: string, format: uuid } }
 *     responses: { 200: { description: Low-stock records } }
 */
router.patch('/admin/listings/:id/approval', admin, inventoryController.approve);
router.get('/admin/dashboard-stats', admin, inventoryController.dashboardStats);
router.get('/vendor/product-stats', vendor, inventoryController.dashboardStats);
/**
 * @swagger
 * /api/v1/inventory/reports:
 *   get:
 *     tags: [Inventory - Admin]
 *     summary: Get inventory report aggregates within the caller's authorized scope
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: vendorId, schema: { type: string, format: uuid } }
 *       - { in: query, name: salonId, schema: { type: string, format: uuid } }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *       - { in: query, name: categoryId, schema: { type: string, format: uuid } }
 *       - { in: query, name: stockStatus, schema: { type: string, enum: [IN_STOCK, LOW_STOCK, OUT_OF_STOCK] } }
 *       - { in: query, name: startDate, schema: { type: string, format: date-time } }
 *       - { in: query, name: endDate, schema: { type: string, format: date-time } }
 *     responses: { 200: { description: Filtered inventory counts, stock value, and movement aggregates } }
 */
router.get('/reports', inventoryController.report);
router.get('/admin/product-stats/:type', admin, inventoryController.stats);
router.get('/admin/low-stock', admin, inventoryController.lowStock);

export default router;
