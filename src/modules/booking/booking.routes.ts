import { Router } from 'express';
import { bookingController } from './booking.controller';
import { authenticate, rejectCustomerAccount } from '../../common/middleware/auth.middleware';
import { validate } from '../../common/middleware/validate.middleware';
import {
  createBookingSchema,
  updateBookingSchema,
  updateBookingStatusSchema,
  updateBookingServiceStatusSchema,
  bookingServiceStatusParamsSchema,
  addPaymentSchema,
  bookingFilterOptionsQuerySchema,
  bookingListQuerySchema,
  bookingInventoryConsumptionAdjustmentSchema,
  bookingInventoryConsumptionCreateSchema,
  bookingInventoryConsumptionUpdateSchema,
  bookingInventoryProductQuerySchema,
  bookingInventoryConsumptionItemParamsSchema,
} from '../../validators/bookings';
import { uuidParam } from '../../validators/common';
import { requireAnyPermissionOrRoles, requirePermissionOrRoles } from '../../common/middleware/permission.middleware';
import { serviceLookupQuerySchema, serviceLookupTypeSchema } from '../../validators/services';
import { checkModuleAccess } from '../subscription/module-access.middleware';

const router = Router();

router.use(authenticate, rejectCustomerAccount, checkModuleAccess('booking_management'));

const allow = (permission: string) => requirePermissionOrRoles(permission, 'ADMIN', 'SUPER_ADMIN');
const couponModule = checkModuleAccess('coupons');
const couponAccessWhenUsed = (req: import('express').Request, res: import('express').Response, next: import('express').NextFunction) =>
  typeof req.body?.couponCode === 'string' && req.body.couponCode.trim()
    ? couponModule(req, res, next)
    : next();

/**
 * @swagger
 * /api/v1/bookings:
 *   get:
 *     summary: List bookings, newest scheduled date and time first by default
 *     tags: [Bookings]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: page, schema: { type: integer, minimum: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 100 } }
 *       - { in: query, name: search, schema: { type: string } }
 *       - { in: query, name: bookingDate, description: Configured-timezone date or exact ISO timestamp, schema: { type: string } }
 *       - { in: query, name: startDate, schema: { type: string, format: date } }
 *       - { in: query, name: endDate, schema: { type: string, format: date } }
 *       - { in: query, name: bookingStatus, schema: { type: string } }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *       - { in: query, name: customerId, schema: { type: string, format: uuid } }
 *       - { in: query, name: sortBy, description: Defaults to createdAt; supported values are bookingDate, createdAt, updatedAt, finalAmount, and status., schema: { type: string, enum: [bookingDate, createdAt, updatedAt, finalAmount, status] } }
 *       - { in: query, name: sortOrder, schema: { type: string, enum: [asc, desc], default: desc } }
 *     responses:
 *       200: { description: Paginated bookings, sorted in the database before pagination. Each booking includes a customer object with id, name, firstName, lastName, phone, and email, plus bookingDate, appointmentDate, the configured-timezone appointmentLocalDate, startTime, durationMinutes, and a service-duration-derived endTime. }
 */
router.get('/', allow('bookings.view'), validate({ query: bookingListQuerySchema }), bookingController.getAllBookings);
router.get('/all', allow('bookings.view'), validate({ query: bookingListQuerySchema }), bookingController.getAllBookings);
/**
 * @swagger
 * /api/v1/bookings/filter-options:
 *   get:
 *     summary: Get booking filters scoped to the authenticated user
 *     tags: [Bookings]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: vendorId, schema: { type: string, format: uuid } }
 *       - { in: query, name: salonId, schema: { type: string, format: uuid } }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *       - { in: query, name: search, schema: { type: string } }
 *     responses: { 200: { description: Filter options restricted to the user's booking scope } }
 */
router.get('/filter-options', allow('bookings.view'), validate({ query: bookingFilterOptionsQuerySchema }), bookingController.getBookingFilterOptions);
router.get('/lookups/:type', requireAnyPermissionOrRoles(['bookings.view', 'bookings.create', 'bookings.edit'], 'ADMIN', 'SUPER_ADMIN'), validate({ params: serviceLookupTypeSchema, query: serviceLookupQuerySchema }), bookingController.getBookingLookups);

/**
 * @swagger
 * /api/v1/bookings/salon/{salonId}:
 *   get:
 *     summary: Get all bookings for a salon
 *     tags: [Bookings]
 *     parameters:
 *       - in: path
 *         name: salonId
 *         required: true
 *         schema:
 *           type: string
 *       - in: query
 *         name: status
 *         schema:
 *           type: string
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *       - in: query
 *         name: source
 *         description: Filter by the original booking source.
 *         schema:
 *           type: string
 *           enum: [APP, WEB, DIRECT_LINK, WHATSAPP, FRONT_DESK, STAFF_APP]
 *       - in: query
 *         name: includeSummary
 *         description: Include filtered-day booking summary
 *         schema: { type: boolean, default: false }
 *     responses:
 *       200:
 *         description: List of bookings
 */
router.get('/salon/:salonId', allow('bookings.view'), validate({ query: bookingListQuerySchema }), bookingController.getAllBookings);

/**
 * @swagger
 * /api/v1/bookings/{id}:
 *   get:
 *     summary: Get booking details by ID
 *     tags: [Bookings]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Booking details include customer id, name, firstName, lastName, phone, and email; medium (APP, ONLINE, or IN_SALON, where ONLINE represents Web); and appointment date, start, end, and duration fields without replacing bookingDate.
 */
router.get('/:id', allow('bookings.view'), validate({ params: uuidParam("id") }), bookingController.getBookingById);

/**
 * @swagger
 * components:
 *   schemas:
 *     BookingInventoryEstimate:
 *       type: object
 *       required: [available, configured, items]
 *       properties:
 *         available: { type: boolean, description: Whether an estimate could be calculated }
 *         configured: { type: boolean }
 *         message: { type: string }
 *         items:
 *           type: array
 *           items:
 *             type: object
 *             required: [productId, productName, requiredQuantity, availableQuantity, unit, remainingQuantity, stockStatus]
 *             properties:
 *               productId: { type: string, format: uuid }
 *               productName: { type: string }
 *               categoryName: { type: string, nullable: true }
 *               requiredQuantity: { type: number }
 *               availableQuantity: { type: number }
 *               unit: { type: string }
 *               remainingQuantity: { type: number }
 *               stockStatus: { type: string, enum: [AVAILABLE, INSUFFICIENT, OUT_OF_STOCK] }
 * /api/v1/bookings/{id}/inventory-consumption/preview:
 *   get:
 *     summary: Preview configured inventory required for a booking's services
 *     tags: [Inventory Consumption]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }]
 *     responses: { 200: { description: Service-level requirements and aggregated product totals }, 403: { description: Unauthorized salon or branch access } }
 * /api/v1/bookings/{id}/inventory-estimate:
 *   get:
 *     summary: Estimate service inventory requirements without reserving or deducting stock
 *     tags: [Inventory Consumption]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }]
 *     responses:
 *       200:
 *         description: Inventory estimate; no mapping produces an empty non-error response
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean }
 *                 data: { $ref: '#/components/schemas/BookingInventoryEstimate' }
 *       403: { description: Unauthorized salon or branch access }
 * /api/v1/bookings/{id}/inventory-consumption:
 *   get:
 *     summary: Get recorded actual inventory consumption
 *     tags: [Inventory Consumption]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }]
 *     responses: { 200: { description: Actual consumption and configured defaults } }
 *   patch:
 *     summary: Adjust actual consumption after service completion
 *     tags: [Inventory Consumption]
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
 *                 items:
 *                   type: object
 *                   required: [id, quantity]
 *                   properties:
 *                     id: { type: string, format: uuid }
 *                     quantity: { type: number, minimum: 0 }
 *     responses: { 200: { description: Stock delta recorded in inventory transaction history }, 409: { description: Insufficient stock or service not completed } }
 *   post:
 *     summary: Save actual products and quantities before finalizing a booking
 *     tags: [Inventory Consumption]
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
 *                 items:
 *                   type: object
 *                   required: [stockId, serviceId, quantity, unit]
 *                   properties:
 *                     stockId: { type: string, format: uuid }
 *                     serviceId: { type: string, format: uuid }
 *                     quantity: { type: number, exclusiveMinimum: 0 }
 *                     unit: { type: string, enum: [PIECE, ML, LITRE, GRAM, KG, PACK, UNIT] }
 *     responses: { 200: { description: Draft consumption saved without deducting stock }, 409: { description: Consumption has already been finalized } }
 * /api/v1/bookings/{id}/inventory-consumption/products:
 *   get:
 *     summary: List active inventory products available to the booking salon or branch
 *     tags: [Inventory Consumption]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *       - { in: query, name: categoryId, schema: { type: string, format: uuid } }
 *     responses: { 200: { description: Dynamic products, categories, available stock, and supported units } }
 * /api/v1/bookings/{id}/inventory-consumption/{consumptionId}:
 *   put:
 *     summary: Update a draft quantity or record a finalized stock adjustment
 *     tags: [Inventory Consumption]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *       - { in: path, name: consumptionId, required: true, schema: { type: string, format: uuid } }
 *     requestBody: { required: true, content: { application/json: { schema: { type: object, required: [quantity], properties: { quantity: { type: number, exclusiveMinimum: 0 } } } } } }
 *     responses: { 200: { description: Quantity saved or stock delta recorded }, 409: { description: Insufficient stock } }
 *   delete:
 *     summary: Remove a draft item or reverse finalized consumption
 *     tags: [Inventory Consumption]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *       - { in: path, name: consumptionId, required: true, schema: { type: string, format: uuid } }
 *     responses: { 200: { description: Draft item removed or finalized quantity reversed } }
 */
router.get('/:id/inventory-estimate', allow('bookings.view'), validate({ params: uuidParam("id") }), bookingController.inventoryEstimate);
router.get('/:id/inventory-consumption/preview', allow('bookings.view'), validate({ params: uuidParam("id") }), bookingController.inventoryConsumptionPreview);
router.get('/:id/inventory-consumption/products', allow('inventory.view'), validate({ params: uuidParam("id"), query: bookingInventoryProductQuerySchema }), bookingController.inventoryConsumptionProducts);
router.get('/:id/inventory-consumption', allow('bookings.view'), validate({ params: uuidParam("id") }), bookingController.inventoryConsumption);
router.post('/:id/inventory-consumption', allow('inventory.edit'), validate({ params: uuidParam("id"), body: bookingInventoryConsumptionCreateSchema }), bookingController.saveInventoryConsumption);
router.patch('/:id/inventory-consumption', allow('inventory.edit'), validate({ params: uuidParam("id"), body: bookingInventoryConsumptionAdjustmentSchema }), bookingController.adjustInventoryConsumption);
router.put('/:id/inventory-consumption/:consumptionId', allow('inventory.edit'), validate({ params: bookingInventoryConsumptionItemParamsSchema, body: bookingInventoryConsumptionUpdateSchema }), bookingController.updateInventoryConsumptionItem);
router.delete('/:id/inventory-consumption/:consumptionId', allow('inventory.edit'), validate({ params: bookingInventoryConsumptionItemParamsSchema }), bookingController.deleteInventoryConsumptionItem);

/**
 * @swagger
 * /api/v1/bookings/salon/{salonId}:
 *   post:
 *     summary: Create a new booking
 *     tags: [Bookings]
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
 *             required: [items, bookingDate]
 *             properties:
 *               customerId:
 *                 type: string
 *               customerData:
 *                 type: object
 *               staffId:
 *                 type: string
 *               bookingDate:
 *                 type: string
 *                 format: date-time
 *                 description: Must be a valid future date and time; past appointments are rejected.
 *               couponCode:
 *                 type: string
 *                 description: Optional coupon code; discount and final amount are calculated server-side
 *               items:
 *                 type: array
 *                 items:
 *                   type: object
 *               payment:
 *                   type: object
 *     responses:
 *       201:
 *         description: Booking created with customer, salon, branch, services, assigned staff, and payment status
 *       400: { description: Invalid or past booking date/time }
 *       409: { description: Staff/slot conflict or configured salon/branch hours validation failure }
 *       401: { description: Authentication required }
 *       500: { description: Unable to save booking right now }
 */
router.post('/salon/:salonId', couponAccessWhenUsed, allow('bookings.create'), validate({ params: uuidParam("salonId"), body: createBookingSchema }), bookingController.createBooking);

/**
 * @swagger
 * /api/v1/bookings/{id}:
 *   patch:
 *     summary: Update booking status or details
 *     tags: [Bookings]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               bookingDate: { type: string, format: date-time, description: If supplied, the rescheduled appointment must be in the future. }
 *     responses:
 *       200:
 *         description: Booking updated
 *       400: { description: Invalid or past rescheduled booking date/time }
 *       401: { description: Authentication required }
 *       404: { description: Booking not found }
 *       500: { description: Unable to update booking }
 *   put:
 *     summary: Update booking details
 *     tags: [Bookings]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { type: object }
 *     responses: { 200: { description: Booking updated }, 400: { description: Invalid or past rescheduled booking date/time }, 401: { description: Authentication required }, 404: { description: Booking not found }, 409: { description: Inventory stock is insufficient when completing the booking }, 500: { description: Unable to update booking } }
 * /api/v1/bookings/{id}/status:
 *   patch:
 *     summary: Change booking status; check-in records the acting user and does not consume inventory
 *     description: Unpaid pending bookings reserve staff time for the configured reservation-expiry window; confirmed bookings remain reserved, and starting service marks the assigned staff BUSY until successful completion. Confirmation rechecks staff schedules, branch hours, and overlapping bookings transactionally without releasing the reservation.
 *     tags: [Bookings]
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
 *               status: { type: string, enum: [PENDING, CONFIRMED, CHECKED_IN, IN_PROGRESS, DONE, CANCELLED, NO_SHOW] }
 *     responses: { 200: { description: Booking status updated; CHECKED_IN responses include checkedInAt and checkedInById }, 409: { description: Invalid or duplicate status transition, the target staff member or time is unavailable, or insufficient inventory prevents completion } }
 * /api/v1/bookings/{id}/services/{bookingServiceId}/status:
 *   patch:
 *     summary: Mark one booking service completed, pending, or cancelled
 *     tags: [Bookings]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *       - { in: path, name: bookingServiceId, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [status]
 *             properties:
 *               status: { type: string, enum: [PENDING, COMPLETED, CANCELLED] }
 *     responses: { 200: { description: Service status updated and eligible mapped stock synchronized }, 409: { description: Invoice is not finalized or inventory is insufficient } }
 */
router.patch('/:id', allow('bookings.edit'), validate({ params: uuidParam("id"), body: updateBookingSchema }), bookingController.updateBooking);
router.put('/:id', allow('bookings.edit'), validate({ params: uuidParam("id"), body: updateBookingSchema }), bookingController.updateBooking);
router.patch('/:id/status', allow('bookings.edit'), validate({ params: uuidParam("id"), body: updateBookingStatusSchema }), bookingController.updateBooking);
router.patch('/:id/services/:bookingServiceId/status', allow('bookings.edit'), validate({ params: bookingServiceStatusParamsSchema, body: updateBookingServiceStatusSchema }), bookingController.updateBookingServiceStatus);

/**
 * @swagger
 * /api/v1/bookings/{id}/payments:
 *   post:
 *     summary: Add a payment to a booking
 *     tags: [Bookings]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [amount, method]
 *     responses:
 *       201:
 *         description: Payment recorded
 */
router.post('/:id/payments', allow('bookings.edit'), validate({ params: uuidParam("id"), body: addPaymentSchema }), bookingController.addPayment);
router.post('/:id/payments/verify-razorpay', allow('bookings.edit'), validate({ params: uuidParam("id") }), bookingController.verifyRazorpayPayment);

/**
 * @swagger
 * /api/v1/bookings/{id}/cancel:
 *   patch:
 *     summary: Cancel a booking
 *     tags: [Bookings]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Booking cancelled
 */
router.patch('/:id/cancel', allow('bookings.edit'), validate({ params: uuidParam("id") }), bookingController.cancelBooking);

export default router;
