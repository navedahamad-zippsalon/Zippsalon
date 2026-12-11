import { Router } from 'express';
import { customerController } from './customer.controller';
import { authenticate, rejectCustomerAccount } from '../../common/middleware/auth.middleware';
import { validate } from '../../common/middleware/validate.middleware';
import { createCustomerSchema, customerCreateInputSchema, customerLookupSchema, customerSearchQuerySchema } from '../../validators/customers';
import { idParam, uuidParam } from '../../validators/common';
import { requireAnyPermissionOrRoles, requirePermissionOrRoles } from '../../common/middleware/permission.middleware';
import { checkModuleAccess } from '../subscription/module-access.middleware';

const router = Router();

router.use(authenticate, rejectCustomerAccount);

const allow = (permission: string) => requirePermissionOrRoles(permission, 'ADMIN', 'SUPER_ADMIN');
const customerModule = checkModuleAccess('customer_management');

router.get('/', customerModule, allow('customers.view'), customerController.getAllCustomers);
router.get('/all', customerModule, allow('customers.view'), customerController.getAllCustomers);
router.post(
  '/lookup',
  requireAnyPermissionOrRoles(['customers.view', 'customers.create', 'bookings.create'], 'ADMIN', 'SUPER_ADMIN'),
  validate({ body: customerLookupSchema }),
  customerController.lookupCustomer,
);
router.post(
  '/',
  customerModule,
  allow('customers.create'),
  validate({ body: customerCreateInputSchema }),
  customerController.createCustomerForSalon,
);

/**
 * @swagger
 * /api/v1/customers/salon/{salonId}:
 *   get:
 *     summary: Get all customers for a salon
 *     tags: [Customers]
 *     parameters:
 *       - in: path
 *         name: salonId
 *         required: true
 *         schema:
 *           type: string
 *       - in: query
 *         name: search
 *         schema:
 *           type: string
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: List of customers
 */
router.get('/salon/:salonId', customerModule, allow('customers.view'), customerController.getAllCustomers);

/**
 * @swagger
 * /api/v1/customers/search:
 *   get:
 *     summary: Search for customers globally
 *     tags: [Customers]
 *     parameters:
 *       - in: query
 *         name: query
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: List of matching users
 */
router.get('/search', customerModule, allow('customers.view'), validate({ query: customerSearchQuerySchema }), customerController.searchCustomers);

/**
 * @swagger
 * /api/v1/customers/salon/{salonId}:
 *   post:
 *     summary: Create or map a customer to a salon
 *     tags: [Customers]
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
 *             required: [firstName, phone]
 *             properties:
 *               firstName:
 *                 type: string
 *               lastName:
 *                 type: string
 *               email:
 *                 type: string
 *               phone:
 *                 type: string
 *     responses:
 *       201:
 *         description: Customer created/mapped
 */
router.post('/salon/:salonId', customerModule, allow('customers.create'), validate({ params: uuidParam("salonId"), body: createCustomerSchema }), customerController.createCustomer);

/**
 * @swagger
 * /api/v1/customers/{id}/salon/{salonId}:
 *   get:
 *     summary: Get customer basic info by ID for a salon
 *     tags: [Customers]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *       - in: path
 *         name: salonId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Customer details
 */
router.get('/:id/salon/:salonId', customerModule, allow('customers.view'), validate({ params: idParam("id") }), customerController.getCustomerById);

/**
 * @swagger
 * /api/v1/customers/{id}/salon/{salonId}/details:
 *   get:
 *     summary: Get full customer profile, booking history, and stats for a salon
 *     tags: [Customers]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *       - in: path
 *         name: salonId
 *         required: true
 *         schema:
 *           type: string
 *           description: Salon or branch UUID, or "all" for all salons.
 *     responses:
 *       200:
 *         description: Full customer profile details with visit segments and preferences
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 data:
 *                   type: object
 *                   properties:
 *                     customer: { $ref: '#/components/schemas/Customer' }
 *                     profile: { $ref: '#/components/schemas/CustomerVisitProfile' }
 *                     stats: { type: object, additionalProperties: true }
 *                     salonsVisited: { type: array, items: { type: object } }
 *                     bookings: { type: array, items: { type: object } }
 *             example:
 *               success: true
 *               data:
 *                 profile:
 *                   segment: REPEAT
 *                   completedVisits: 3
 *                   cancelled: 1
 *                   upcoming: 1
 *                   totalSpent: 2400
 *                   avgTicket: 800
 *                   firstVisit: "2026-03-04T10:00:00.000Z"
 *                   lastVisit: "2026-12-01T10:00:00.000Z"
 *                   favouriteService: { id: "00000000-0000-4000-8000-000000000001", name: "Haircut" }
 *                   preferredStaff: { id: "00000000-0000-4000-8000-000000000002", name: "Riya Singh" }
 *       400: { description: Invalid customer or salon identifier }
 *       401: { description: Authentication required }
 *       403: { description: Customer view permission or salon access required }
 *       404: { description: Customer not found in the salon scope }
 */
router.get('/:id/salon/:salonId/details', customerModule, allow('customers.view'), validate({ params: idParam("id") }), customerController.getCustomerFullDetails);

export default router;
