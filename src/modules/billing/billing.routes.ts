import { NextFunction, Request, Response, Router } from "express";
import { AuthRequest, authenticate, rejectCustomerAccount } from "../../common/middleware/auth.middleware";
import { requirePermission } from "../../common/middleware/permission.middleware";
import { requirePermissionOrRoles } from "../../common/middleware/permission.middleware";
import { validate } from "../../common/middleware/validate.middleware";
import { requireFeature } from "../subscription/entitlement.middleware";
import { billingController } from "./billing.controller";
import {
  billingDashboardQuerySchema,
  billingReportQuerySchema,
  bookingSearchQuerySchema,
  customerSearchQuerySchema,
  customerHistoryQuerySchema,
  customerIdParamsSchema,
  bookingIdParamsSchema,
  createInvoiceSchema,
  invoiceIdParamsSchema,
  invoiceListQuerySchema,
  invoicePaymentQuerySchema,
  updateInvoiceSchema,
  addUpsellServicesSchema,
  upsellServicesQuerySchema,
  upsellRecommendationsQuerySchema,
  upsellRecommendationsSchema,
  upsellHistoryQuerySchema,
  upsellInvoiceItemParamsSchema,
  billingCatalogQuerySchema,
} from "./billing.validation";

const router = Router();
const allow = (permission: string) => {
  const checkPermission = requirePermission(permission);
  return (req: Request, res: Response, next: NextFunction) => {
    const roles = (req as AuthRequest).user?.roles ?? [];
    if (roles.some((role) => role === "ADMIN" || role === "SUPER_ADMIN")) return next();
    return checkPermission(req, res, next);
  };
};

router.use(authenticate, rejectCustomerAccount, requireFeature("billing"));

/**
 * @swagger
 * tags:
 *   - name: Billing
 *   - name: Billing Payments
 *   - name: Billing Reports
 * components:
 *   schemas:
 *     BillingInvoiceCreate:
 *       oneOf:
 *         - type: object
 *           required: [source, bookingId]
 *           properties:
 *             source: { type: string, enum: [BOOKING] }
 *             bookingId: { type: string, format: uuid }
 *             discountAmount: { type: number, minimum: 0, multipleOf: 0.01 }
 *             notes: { type: string, maxLength: 1000 }
 *             couponCode: { type: string, description: Must match a coupon already applied to the completed booking }
 *             taxType: { type: string, enum: [CGST_SGST, IGST], default: CGST_SGST }
 *             applyGst: { type: boolean, description: Requires an active GST registration; defaults to the salon's configured GST state }
 *             additionalProducts:
 *               type: array
 *               items:
 *                 type: object
 *                 required: [variantId, quantity]
 *                 properties:
 *                   variantId: { type: string, format: uuid }
 *                   quantity: { type: integer, minimum: 1 }
 *         - type: object
 *           required: [source, customer, items]
 *           properties:
 *             source: { type: string, enum: [INDEPENDENT] }
 *             customer:
 *               type: object
 *               required: [name, mobile]
 *               properties:
 *                 name: { type: string }
 *                 mobile: { type: string }
 *                 email: { type: string, format: email }
 *                 address: { type: string }
 *             items:
 *               type: array
 *               minItems: 1
 *               items:
 *                 type: object
 *                 required: [name, quantity, unitPrice]
 *                 properties:
 *                   name: { type: string }
 *                   category: { type: string }
 *                   itemType: { type: string, enum: [SERVICE, PRODUCT], default: SERVICE }
 *                   productId: { type: string, format: uuid, description: Optional snapshot reference; inventory is not required }
 *                   variantId: { type: string, format: uuid, description: Use an active inventory variant to price and deduct a retail product on invoice finalization }
 *                   staffId: { type: string, format: uuid, description: Active staff member assigned to this line item }
 *                   sku: { type: string }
 *                   quantity: { type: integer, minimum: 1 }
 *                   unitPrice: { type: number, minimum: 0 }
 *             discountAmount: { type: number, minimum: 0, multipleOf: 0.01 }
 *             notes: { type: string, maxLength: 1000 }
 *             taxType: { type: string, enum: [CGST_SGST, IGST], default: CGST_SGST }
 *             applyGst: { type: boolean, description: Requires an active GST registration; defaults to the salon's configured GST state }
 *             payment: { $ref: '#/components/schemas/BillingInvoicePayment' }
 *     BillingInvoicePayment:
 *       type: object
 *       required: [amount, method]
 *       properties:
 *         amount: { type: number, exclusiveMinimum: 0, example: 1000 }
 *         method: { type: string, enum: [CASH, UPI, CARD, BANK_TRANSFER, OTHER] }
 *         paymentMode: { type: string, enum: [MANUAL], default: MANUAL }
 *         referenceNumber: { type: string, description: Optional for cash; use for UPI or bank transfer references }
 *         notes: { type: string, maxLength: 500 }
 *         receivedAt: { type: string, format: date-time }
 *         idempotencyKey: { type: string, minLength: 8, maxLength: 120 }
 *         transactionId: { type: string, deprecated: true }
 *     BillingInvoice:
 *       type: object
 *       properties:
 *         id: { type: string, format: uuid }
 *         invoiceNumber: { type: string, example: ZP-INV-2026-000001 }
 *         bookingId: { type: string, format: uuid, nullable: true }
 *         source: { type: string, enum: [BOOKING, INDEPENDENT] }
 *         status: { type: string, enum: [DRAFT, ISSUED, CANCELLED] }
 *         paymentStatus: { type: string, enum: [UNPAID, PARTIALLY_PAID, PAID, REFUNDED, CANCELLED] }
 *         taxMode: { type: string, enum: [GST, NON_GST] }
 *         taxType: { type: string, enum: [CGST_SGST, IGST], nullable: true }
 *         grandTotal: { type: string, example: "2000.00" }
 *         originalGrandTotal: { type: string, example: "2000.00" }
 *         revisionNumber: { type: integer, example: 1 }
 *         amountPaid: { type: string, example: "1000.00" }
 *         balanceDue: { type: string, example: "1000.00" }
 * /api/v1/billing/bookings/{bookingId}:
 *   get:
 *     tags: [Billing]
 *     summary: Get completed booking details ready for invoicing
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: bookingId, required: true, schema: { type: string, format: uuid } }]
 *     responses:
 *       200: { description: Completed booking details, service prices, customer, salon, and professional snapshots }
 *       409: { description: Booking is not completed }
 * /api/v1/billing/services:
 *   get:
 *     tags: [Billing]
 *     summary: Search active salon services for billing
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: search, schema: { type: string } }
 *       - { in: query, name: categoryId, schema: { type: string, format: uuid } }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *       - { in: query, name: page, schema: { type: integer, minimum: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 100 } }
 *     responses:
 *       200: { description: Service catalog with existing image URLs and pagination }
 *       403: { description: Billing or service access denied }
 * /api/v1/billing/products:
 *   get:
 *     tags: [Billing]
 *     summary: Search active branch inventory products for billing
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: search, schema: { type: string } }
 *       - { in: query, name: categoryId, schema: { type: string, format: uuid } }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *       - { in: query, name: page, schema: { type: integer, minimum: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 100 } }
 *     responses:
 *       200: { description: Product variants with images, prices, stock, SKU, barcode, and pagination }
 *       403: { description: Billing or inventory access denied }
 * /api/v1/billing/staff:
 *   get:
 *     tags: [Billing]
 *     summary: Search active branch staff for invoice assignment
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: search, schema: { type: string } }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *       - { in: query, name: page, schema: { type: integer, minimum: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 100 } }
 *     responses:
 *       200: { description: Active staff search results }
 *       403: { description: Billing or staff access denied }
 * /api/v1/billing/invoices/{id}/revisions:
 *   get:
 *     tags: [Billing]
 *     summary: Get the immutable revision history of an invoice
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Revision snapshots, totals, reason, actor, and timestamp }
 * /api/v1/billing/search-booking:
 *   get:
 *     tags: [Billing]
 *     summary: Find completed bookings by exact booking number or customer mobile
 *     description: Results are restricted to the authenticated user's salon, role, branch, and subscription access.
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: bookingNumber, schema: { type: string } }
 *       - { in: query, name: mobile, schema: { type: string } }
 *       - { in: query, name: salonId, schema: { type: string, format: uuid } }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Completed bookings, exact booking number takes priority }
 *       403: { description: Missing Billing access or requested salon/branch is unauthorized }
 * /api/v1/billing/bookings/search:
 *   get:
 *     tags: [Billing]
 *     summary: Search unbilled completed bookings by customer, mobile, booking ID, or appointment date
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: q, schema: { type: string } }
 *       - { in: query, name: mobile, schema: { type: string } }
 *       - { in: query, name: appointmentDate, schema: { type: string, format: date } }
 *       - { in: query, name: page, schema: { type: integer, minimum: 1, default: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 100, default: 20 } }
 *     responses: { 200: { description: Paginated search results, excluding already billed bookings } }
 * /api/v1/billing/search-customer:
 *   get:
 *     tags: [Billing]
 *     summary: Search customers by name or mobile number
 *     description: Search in salon-scoped customer records using search, name, or mobile. Legacy mobile-only requests remain supported.
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: search, schema: { type: string, minLength: 1 }, description: Searches both customer name and mobile }
 *       - { in: query, name: name, schema: { type: string, minLength: 1 } }
 *       - { in: query, name: mobile, schema: { type: string, minLength: 5 } }
 *       - { in: query, name: salonId, schema: { type: string, format: uuid } }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *       - { in: query, name: page, schema: { type: integer, minimum: 1, default: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 100, default: 20 } }
 *     responses: { 200: { description: Paginated customer search results } }
 * /api/v1/billing/customers/{customerId}/history:
 *   get:
 *     tags: [Billing]
 *     summary: Get a customer's paginated invoice visit history
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: customerId, required: true, schema: { type: string, format: uuid } }
 *       - { in: query, name: salonId, schema: { type: string, format: uuid } }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *       - { in: query, name: startDate, schema: { type: string, format: date } }
 *       - { in: query, name: endDate, schema: { type: string, format: date } }
 *       - { in: query, name: page, schema: { type: integer, minimum: 1, default: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 100, default: 20 } }
 *     responses: { 200: { description: Customer invoice history and pagination }, 404: { description: Customer is outside the accessible salon scope } }
 * /api/v1/billing/customers/{customerId}/summary:
 *   get:
 *     tags: [Billing]
 *     summary: Get customer visits, spending, outstanding balance, and last visit
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: customerId, required: true, schema: { type: string, format: uuid } }
 *       - { in: query, name: salonId, schema: { type: string, format: uuid } }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *       - { in: query, name: startDate, schema: { type: string, format: date } }
 *       - { in: query, name: endDate, schema: { type: string, format: date } }
 *     responses: { 200: { description: Customer summary } }
 * /api/v1/billing/customers/{customerId}/visits:
 *   get:
 *     tags: [Billing]
 *     summary: Get paginated customer visits
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: customerId, required: true, schema: { type: string, format: uuid } }
 *       - { in: query, name: salonId, schema: { type: string, format: uuid } }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *       - { in: query, name: startDate, schema: { type: string, format: date } }
 *       - { in: query, name: endDate, schema: { type: string, format: date } }
 *       - { in: query, name: page, schema: { type: integer, minimum: 1, default: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 100, default: 20 } }
 *     responses: { 200: { description: Paginated customer visits } }
 * /api/v1/billing/dashboard:
 *   get:
 *     tags: [Billing]
 *     summary: Get salon-scoped billing summary and revenue data
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: period, schema: { type: string, enum: [today, yesterday, week, month, custom], default: today } }
 *       - { in: query, name: startDate, schema: { type: string, format: date } }
 *       - { in: query, name: endDate, schema: { type: string, format: date } }
 *     responses: { 200: { description: Dashboard totals, revenue series, and payment methods; zero invoices return zero totals } }
 * /api/v1/billing/invoices:
 *   post:
 *     tags: [Billing]
 *     summary: Create an invoice independently or from a completed booking
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: header, name: Idempotency-Key, required: false, schema: { type: string, minLength: 8, maxLength: 120 } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/BillingInvoiceCreate' }
 *     responses:
 *       201: { description: Invoice calculated and snapshotted from completed services, configured taxes, and authorized additions or discounts }
 *       409: { description: Booking is incomplete or already invoiced, or payment exceeds the invoice total }
 *   get:
 *     tags: [Billing]
 *     summary: List invoices within the authenticated salon scope
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: page, schema: { type: integer, minimum: 1, default: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 100, default: 20 } }
 *       - { in: query, name: search, schema: { type: string } }
 *       - { in: query, name: salonId, schema: { type: string, format: uuid } }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *       - { in: query, name: status, schema: { type: string, enum: [DRAFT, ISSUED, CANCELLED] } }
 *       - { in: query, name: paymentStatus, schema: { type: string, enum: [UNPAID, PARTIALLY_PAID, PAID, REFUNDED, CANCELLED] } }
 *       - { in: query, name: startDate, schema: { type: string, format: date-time } }
 *       - { in: query, name: endDate, schema: { type: string, format: date-time } }
 *     responses: { 200: { description: Paginated invoice results } }
 * /api/v1/billing/invoices/{id}:
 *   get:
 *     tags: [Billing]
 *     summary: Get an invoice and its immutable service/tax snapshot
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }]
 *     responses: { 200: { description: Invoice details }, 404: { description: Invoice not found } }
 *   put:
 *     tags: [Billing]
 *     summary: Edit a draft invoice or issue/cancel it
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }]
 *     requestBody: { required: true, content: { application/json: { schema: { type: object } } } }
 *     responses: { 200: { description: Invoice updated }, 409: { description: Invoice is finalized } }
 *   patch:
 *     tags: [Billing]
 *     summary: Revise an issued invoice with an immutable audit snapshot
 *     description: Requires an Idempotency-Key header. GST mode is preserved; reductions below collected payments are rejected pending refund or credit handling.
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *       - { in: header, name: Idempotency-Key, required: true, schema: { type: string, minLength: 8, maxLength: 120 } }
 *     requestBody: { required: true, content: { application/json: { schema: { type: object, required: [reason, changes], properties: { reason: { type: string, minLength: 3, maxLength: 500 }, changes: { type: array, items: { type: object } } } } } } }
 *     responses: { 200: { description: Revised invoice with updated outstanding balance }, 409: { description: Invoice cannot be revised, insufficient stock, or payment credit workflow required } }
 * /api/v1/billing/invoices/{id}/pdf:
 *   get:
 *     tags: [Billing]
 *     summary: Download a PDF invoice
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }]
 *     responses: { 200: { description: PDF document, content: { application/pdf: { schema: { type: string, format: binary } } } } }
 * /api/v1/billing/invoices/{id}/print:
 *   get:
 *     tags: [Billing]
 *     summary: Get a print-ready HTML invoice
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }]
 *     responses: { 200: { description: Print-ready invoice HTML, content: { text/html: { schema: { type: string } } } } }
 * /api/v1/billing/invoices/{id}/payments:
 *   get:
 *     tags: [Billing Payments]
 *     summary: List payments and refunds associated with an invoice
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }]
 *     responses: { 200: { description: Paginated payment history } }
 *   post:
 *     tags: [Billing Payments]
 *     summary: Confirm a manual payment and atomically issue a draft invoice
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *       - { in: header, name: Idempotency-Key, required: false, schema: { type: string, minLength: 8, maxLength: 120 } }
 *     requestBody: { required: true, content: { application/json: { schema: { $ref: '#/components/schemas/BillingInvoicePayment' } } } }
 *     responses: { 201: { description: Payment recorded }, 409: { description: Amount exceeds balance } }
 * /api/v1/billing/invoices/{id}/refund:
 *   post:
 *     tags: [Billing Payments]
 *     summary: Reverse an authorized manual payment or request a Razorpay refund
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }]
 *     requestBody: { required: true, content: { application/json: { schema: { type: object, required: [paymentId, reason, idempotencyKey] } } } }
 *     responses: { 201: { description: Refund result }, 422: { description: Payment is not refundable through Razorpay } }
 * /api/v1/billing/reports/summary:
 *   get:
 *     tags: [Billing Reports]
 *     summary: Get billing totals in the authorized salon scope
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: query, name: startDate, schema: { type: string, format: date-time } }, { in: query, name: endDate, schema: { type: string, format: date-time } }]
 *     responses: { 200: { description: Billing summary } }
 * /api/v1/billing/reports/revenue:
 *   get:
 *     tags: [Billing Reports]
 *     summary: Get invoice revenue and collection totals
 *     security: [{ bearerAuth: [] }]
 *     responses: { 200: { description: Revenue aggregates } }
 * /api/v1/billing/reports/payment-methods:
 *   get:
 *     tags: [Billing Reports]
 *     summary: Get completed collections grouped by payment method
 *     security: [{ bearerAuth: [] }]
 *     responses: { 200: { description: Collection totals per payment method } }
 * /api/v1/billing/reports/outstanding:
 *   get:
 *     tags: [Billing Reports]
 *     summary: List invoices with an outstanding balance
 *     security: [{ bearerAuth: [] }]
 *     responses: { 200: { description: Paginated outstanding invoices } }
 * /api/v1/billing/upsell-services:
 *   get:
 *     tags: [Billing]
 *     summary: Recommend active, branch-available services for a booking
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: query, name: bookingId, required: true, schema: { type: string, format: uuid } }]
 *     responses: { 200: { description: Ranked services with price, duration, and estimated inventory consumption } }
 * /api/v1/billing/invoices/{id}/add-services:
 *   post:
 *     tags: [Billing]
 *     summary: Add one or more services to a draft booking invoice
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: header, name: Idempotency-Key, required: true, schema: { type: string } }]
 *     requestBody: { required: true, content: { application/json: { schema: { type: object, required: [items] } } } }
 *     responses: { 200: { description: Recalculated invoice and pending booking service rows }, 409: { description: Invoice is finalized or idempotency key conflicts } }
 * /api/v1/billing/{id}/add-services:
 *   post:
 *     tags: [Billing]
 *     summary: Add additional services to the same draft booking bill
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }, { in: header, name: Idempotency-Key, required: true, schema: { type: string } }]
 *     requestBody: { required: true, content: { application/json: { schema: { type: object, required: [services] } } } }
 *     responses: { 200: { description: Recalculated invoice and pending booking service rows } }
 * /api/v1/billing/invoices/{id}/upsell-services/{itemId}:
 *   delete:
 *     tags: [Billing]
 *     summary: Remove an upsold service before invoice finalization
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *       - { in: path, name: itemId, required: true, schema: { type: string, format: uuid } }
 *       - { in: header, name: Idempotency-Key, required: true, schema: { type: string } }
 *     responses: { 200: { description: Invoice totals recalculated and removal audited }, 409: { description: Invoice finalized } }
 * /api/v1/billing/upsell-recommendations:
 *   put:
 *     tags: [Billing]
 *     summary: Replace the salon's manually configured service recommendations
 *     security: [{ bearerAuth: [] }]
 *     requestBody: { required: true, content: { application/json: { schema: { type: object, required: [salonId, items] } } } }
 *     responses: { 200: { description: Recommendations saved } }
 * /api/v1/billing/upsell-history:
 *   get:
 *     tags: [Billing]
 *     summary: Get the audit history of upsold services on an invoice
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: query, name: invoiceId, required: true, schema: { type: string, format: uuid } }]
 *     responses: { 200: { description: Upsell additions and removals } }
 */
router.get("/upsell-services", allow("billing.view"), validate({ query: upsellServicesQuerySchema }), billingController.upsellServices);
router.get("/upsell-recommendations", allow("services.view"), requireFeature("service_management"), validate({ query: upsellRecommendationsQuerySchema }), billingController.getUpsellRecommendations);
router.put("/upsell-recommendations", allow("billing.invoice.edit"), requireFeature("service_management"), requirePermissionOrRoles("services.edit", "ADMIN", "SUPER_ADMIN", "VENDOR"), validate({ body: upsellRecommendationsSchema }), billingController.setUpsellRecommendations);
router.get("/upsell-history", allow("billing.view"), validate({ query: upsellHistoryQuerySchema }), billingController.upsellHistory);
router.get("/search-booking", allow("billing.view"), validate({ query: bookingSearchQuerySchema }), billingController.searchBookings);
router.get("/bookings/search", allow("billing.view"), validate({ query: bookingSearchQuerySchema }), billingController.searchBookings);
router.get("/services", allow("billing.view"), allow("services.view"), requireFeature("service_management"), validate({ query: billingCatalogQuerySchema }), billingController.serviceCatalog);
router.get("/products", allow("billing.view"), allow("inventory.view"), requireFeature("inventory_management"), validate({ query: billingCatalogQuerySchema }), billingController.productCatalog);
router.get("/staff", allow("billing.view"), allow("staff.view"), requireFeature("staff_management"), validate({ query: billingCatalogQuerySchema }), billingController.staffCatalog);
router.get("/search-customer", allow("billing.view"), validate({ query: customerSearchQuerySchema }), billingController.searchCustomers);
router.get("/customers/:customerId/history", allow("billing.view"), validate({ params: customerIdParamsSchema, query: customerHistoryQuerySchema }), billingController.customerHistory);
router.get("/customers/:customerId/summary", allow("billing.view"), validate({ params: customerIdParamsSchema, query: customerHistoryQuerySchema }), billingController.customerSummary);
router.get("/customers/:customerId/visits", allow("billing.view"), validate({ params: customerIdParamsSchema, query: customerHistoryQuerySchema }), billingController.customerVisits);
router.get("/dashboard", allow("billing.view"), validate({ query: billingDashboardQuerySchema }), billingController.dashboard);
router.get("/bookings/:bookingId", allow("billing.view"), validate({ params: bookingIdParamsSchema }), billingController.completedBooking);
router.post("/invoices", allow("billing.invoice.create"), validate({ body: createInvoiceSchema }), billingController.createInvoice);
router.get("/invoices", allow("billing.view"), validate({ query: invoiceListQuerySchema }), billingController.listInvoices);
router.get("/invoices/:id/pdf", allow("billing.invoice.download"), validate({ params: invoiceIdParamsSchema }), billingController.invoicePdf);
router.get("/invoices/:id/print", allow("billing.invoice.print"), validate({ params: invoiceIdParamsSchema }), billingController.printInvoice);
router.get("/invoices/:id/payments", allow("billing.view"), validate({ params: invoiceIdParamsSchema, query: invoicePaymentQuerySchema }), billingController.payments);
router.get("/invoices/:id/revisions", allow("billing.view"), validate({ params: invoiceIdParamsSchema }), billingController.invoiceRevisions);
router.patch("/invoices/:id", allow("billing.invoice.edit"), validate({ params: invoiceIdParamsSchema }), billingController.reviseInvoice);
router.post("/invoices/:id/payments", allow("billing.payment.collect"), validate({ params: invoiceIdParamsSchema }), billingController.addPayment);
router.post("/invoices/:id/add-services", allow("billing.invoice.edit"), validate({ params: invoiceIdParamsSchema, body: addUpsellServicesSchema }), billingController.addUpsellServices);
router.post("/:id/add-services", allow("billing.invoice.edit"), validate({ params: invoiceIdParamsSchema, body: addUpsellServicesSchema }), billingController.addUpsellServices);
router.delete("/invoices/:id/upsell-services/:itemId", allow("billing.invoice.edit"), validate({ params: upsellInvoiceItemParamsSchema }), billingController.removeUpsellService);
router.post("/invoices/:id/refund", allow("billing.payment.refund"), validate({ params: invoiceIdParamsSchema }), billingController.refund);
router.get("/invoices/:id", allow("billing.view"), validate({ params: invoiceIdParamsSchema }), billingController.getInvoice);
router.put("/invoices/:id", allow("billing.invoice.edit"), validate({ params: invoiceIdParamsSchema, body: updateInvoiceSchema }), billingController.updateInvoice);
router.get("/reports/summary", allow("billing.reports.view"), validate({ query: billingReportQuerySchema }), billingController.report);
router.get("/reports/revenue", allow("billing.reports.view"), validate({ query: billingReportQuerySchema }), billingController.revenue);
router.get("/reports/payment-methods", allow("billing.reports.view"), validate({ query: billingReportQuerySchema }), billingController.paymentMethods);
router.get("/reports/outstanding", allow("billing.reports.view"), validate({ query: billingReportQuerySchema }), billingController.outstanding);

export default router;
