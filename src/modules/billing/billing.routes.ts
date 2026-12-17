import { NextFunction, Request, Response, Router } from "express";
import { AuthRequest, authenticate, rejectCustomerAccount } from "../../common/middleware/auth.middleware";
import { requireAnyPermissionOrRoles, requirePermission } from "../../common/middleware/permission.middleware";
import { requirePermissionOrRoles } from "../../common/middleware/permission.middleware";
import { validate } from "../../common/middleware/validate.middleware";
import { requireFeature } from "../subscription/entitlement.middleware";
import { checkModuleAccess } from "../subscription/module-access.middleware";
import { billingController } from "./billing.controller";
import {
  billingDashboardQuerySchema,
  billingBookingsQuerySchema,
  bookingBillingSearchQuerySchema,
  couponValidationSchema,
  billingReportQuerySchema,
  bookingSearchQuerySchema,
  pendingBookingsQuerySchema,
  customerSearchQuerySchema,
  customerHistoryQuerySchema,
  customerBookingsQuerySchema,
  customerIdParamsSchema,
  bookingIdParamsSchema,
  createInvoiceSchema,
  invoiceIdParamsSchema,
  invoiceListQuerySchema,
  invoicePaymentQuerySchema,
  invoiceRefundSchema,
  invoiceCreditNoteSchema,
  invoiceRevisionSchema,
  invoiceApplyCouponSchema,
  invoiceRemoveCouponSchema,
  updateInvoiceSchema,
  addUpsellServicesSchema,
  addInvoiceServicesSchema,
  addInvoiceProductsSchema,
  upsellServicesQuerySchema,
  upsellRecommendationsQuerySchema,
  upsellRecommendationsSchema,
  upsellHistoryQuerySchema,
  upsellInvoiceItemParamsSchema,
  billingCatalogQuerySchema,
  invoiceWhatsAppShareSchema,
} from "./billing.validation";
import couponManagementRouter from "./coupon-management.routes";

const router = Router();
const couponAccessWhenPreviewing = (req: Request, res: Response, next: NextFunction) => {
  const code = typeof req.body?.couponCode === "string"
    ? req.body.couponCode.trim()
    : typeof req.body?.coupon?.code === "string" ? req.body.coupon.code.trim() : "";
  if (!code) return next();
  return checkModuleAccess("coupons")(req, res, () =>
    requireAnyPermissionOrRoles(["billing.coupon.apply", "coupons.manage"], "ADMIN", "SUPER_ADMIN")(req, res, next));
};
const allow = (permission: string) => {
  const checkPermission = requirePermission(permission);
  return (req: Request, res: Response, next: NextFunction) => {
    const roles = (req as AuthRequest).user?.roles ?? [];
    if (roles.some((role) => role === "ADMIN" || role === "SUPER_ADMIN")) return next();
    return checkPermission(req, res, next);
  };
};

router.get("/invoices/shared/:token/pdf", billingController.sharedInvoicePdf);
router.use(authenticate, rejectCustomerAccount, requireFeature("billing"));
router.use("/coupons", couponManagementRouter);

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
 *             discountPercent: { type: number, minimum: 0, maximum: 100 }
 *             notes: { type: string, maxLength: 1000 }
 *             couponCode: { type: string, description: Validated and applied atomically against the invoice's current services and products }
 *             taxType: { type: string, enum: [CGST_SGST, IGST], description: Optional override is checked against configured registration and place-of-supply state codes }
 *             gstEnabled: { type: boolean, description: Backward-compatible GST checkbox field; normalized to applyGst }
 *             applyGst: { type: boolean, description: Applies configured salon rates, or default rates of 9% CGST + 9% SGST (18%) if unavailable; requires invoice creation permission to override the default }
 *             finalize: { type: boolean, description: Issue the invoice immediately, including when no payment is collected }
 *             payment: { $ref: '#/components/schemas/BillingInvoicePayment' }
 *             additionalServices:
 *               type: array
 *               items:
 *                 type: object
 *                 required: [serviceId, quantity]
 *                 properties:
 *                   serviceId: { type: string, format: uuid }
 *                   quantity: { type: integer, minimum: 1 }
 *                   staffId: { type: string, format: uuid }
 *                   discountAmount: { type: number, minimum: 0 }
 *                   discountPercent: { type: number, minimum: 0, maximum: 100 }
 *             additionalProducts:
 *               type: array
 *               items:
 *                 type: object
 *                 required: [variantId, quantity]
 *                 properties:
 *                   variantId: { type: string, format: uuid }
 *                   quantity: { type: integer, minimum: 1 }
 *                   discountAmount: { type: number, minimum: 0 }
 *                   discountPercent: { type: number, minimum: 0, maximum: 100 }
 *         - type: object
 *           required: [source, customer, items]
 *           properties:
 *             source: { type: string, enum: [INDEPENDENT] }
 *             customer:
 *               type: object
 *               description: Existing customers may be identified by customerId alone. For new walk-ins, provide name and mobile.
 *               properties:
 *                 customerId: { type: string, format: uuid }
 *                 name: { type: string }
 *                 mobile: { type: string }
 *                 email: { type: string, format: email }
 *                 address: { type: string }
 *             items:
 *               type: array
 *               minItems: 1
 *               items:
 *                 type: object
 *                 required: [quantity]
 *                 properties:
 *                   name: { type: string }
 *                   category: { type: string }
 *                   itemType: { type: string, enum: [SERVICE, PRODUCT], default: SERVICE }
 *                   serviceId: { type: string, format: uuid, description: Resolves the active salon service name, price, category, and image }
 *                   productId: { type: string, format: uuid, description: Optional snapshot reference; inventory is not required }
 *                   variantId: { type: string, format: uuid, description: Use an active inventory variant to price and deduct a retail product on invoice finalization }
 *                   staffId: { type: string, format: uuid, description: Active staff member assigned to this line item }
 *                   sku: { type: string }
 *                   quantity: { type: integer, minimum: 1 }
 *                   unitPrice: { type: number, minimum: 0 }
 *                   discountAmount: { type: number, minimum: 0 }
 *                   discountPercent: { type: number, minimum: 0, maximum: 100 }
 *             discountAmount: { type: number, minimum: 0, multipleOf: 0.01 }
 *             discountPercent: { type: number, minimum: 0, maximum: 100 }
 *             notes: { type: string, maxLength: 1000 }
 *             taxType: { type: string, enum: [CGST_SGST, IGST], description: Optional override is checked against configured registration and place-of-supply state codes }
 *             gstEnabled: { type: boolean, description: Backward-compatible GST checkbox field; normalized to applyGst }
 *             applyGst: { type: boolean, description: Applies configured salon rates, or default rates of 9% CGST + 9% SGST (18%) if unavailable; requires invoice creation permission to override the default }
 *             finalize: { type: boolean, description: Issue the invoice immediately, including when no payment is collected }
 *             payment: { $ref: '#/components/schemas/BillingInvoicePayment' }
 *     BillingInvoicePayment:
 *       type: object
 *       required: [amount, method]
 *       properties:
 *         amount: { type: number, exclusiveMinimum: 0, example: 1000 }
 *         method: { type: string, enum: [CASH, UPI, GOOGLE_PAY, PHONEPE, PAYTM, AMAZON_PAY, CARD, BANK_TRANSFER, OTHER], description: These are manually recorded methods; they do not imply gateway verification }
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
 *         paymentStatus: { type: string, enum: [UNPAID, PARTIALLY_PAID, PAID, REFUNDED, PARTIALLY_REFUNDED, CANCELLED] }
 *         taxMode: { type: string, enum: [GST, NON_GST] }
 *         taxType: { type: string, enum: [CGST_SGST, IGST], nullable: true }
 *         taxPricingMode: { type: string, enum: [INCLUSIVE, EXCLUSIVE] }
 *         gstEnabled: { type: boolean }
 *         gstName: { type: string, nullable: true }
 *         gstNumber: { type: string, nullable: true }
 *         gstPercentage: { type: number, nullable: true }
 *         gstAmount: { type: string, example: "90.00" }
 *         totalAmount: { type: string, example: "1000.00" }
 *         discountAmount: { type: number, example: 0 }
 *         finalAmount: { type: string, example: "1090.00" }
 *         gstSnapshot: { type: object, nullable: true, additionalProperties: true }
 *         placeOfSupplyStateCode: { type: string, nullable: true }
 *         customerGstProfileId: { type: string, format: uuid, nullable: true }
 *         customerGstin: { type: string, nullable: true }
 *         customerBusinessName: { type: string, nullable: true }
 *         customerGstAddress: { type: string, nullable: true }
 *         customerGstSnapshot: { $ref: '#/components/schemas/CustomerGSTInvoiceSnapshot' }
 *         customer:
 *           type: object
 *           properties:
 *             name: { type: string }
 *             mobile: { type: string }
 *             email: { type: string, nullable: true }
 *             address: { type: string, nullable: true }
 *             gstin: { type: string, nullable: true }
 *             businessName: { type: string, nullable: true }
 *             gstAddress: { type: string, nullable: true }
 *             gstProfile: { $ref: '#/components/schemas/CustomerGSTInvoiceSnapshot' }
 *         grandTotal: { type: string, example: "2000.00" }
 *         originalGrandTotal: { type: string, example: "2000.00" }
 *         revisionNumber: { type: integer, example: 1 }
 *         amountPaid: { type: string, example: "1000.00" }
 *         balanceDue: { type: string, example: "1000.00" }
 * /api/v1/billing/bookings/{bookingId}:
 *   get:
 *     tags: [Billing]
 *     summary: Get salon-scoped booking and billing details
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: bookingId, required: true, schema: { type: string, format: uuid } }]
 *     responses:
 *       200: { description: Booking details including appointment date, start/end times and duration, service snapshots and amounts, customer billing statistics, booking payments, eligibility, and full existing invoice details }
 *       404: { description: Booking is outside the authorized salon or branch scope }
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
 * /api/v1/billing/pending-bookings:
 *   get:
 *     tags: [Billing]
 *     summary: List completed bookings that are ready for billing
 *     description: Salon-scoped notification feed. Includes completed bookings regardless of their scheduled appointment time, while excluding cancelled and already-invoiced bookings. Responses include customer, service, price, staff, and ready-for-billing details.
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: search, schema: { type: string } }
 *       - { in: query, name: mobile, schema: { type: string } }
 *       - { in: query, name: appointmentDate, schema: { type: string, format: date } }
 *       - { in: query, name: startDate, schema: { type: string, format: date } }
 *       - { in: query, name: endDate, schema: { type: string, format: date } }
 *       - { in: query, name: salonId, schema: { type: string, format: uuid } }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *       - { in: query, name: page, schema: { type: integer, minimum: 1, default: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 100, default: 20 } }
 *     responses:
 *       200: { description: Paginated ready-to-bill bookings with notification content }
 *       403: { description: Missing Billing access or requested salon/branch is unauthorized }
 * /api/v1/billing/bookings:
 *   get:
 *     tags: [Billing]
 *     summary: List salon bookings and billing details
 *     description: Returns all booking statuses, including CANCELLED and NO_SHOW history, newest first. Cancelled and no-show bookings are visible but are not eligible for invoice generation.
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: customerId, schema: { type: string, format: uuid } }
 *       - { in: query, name: bookingId, schema: { type: string } }
 *       - { in: query, name: bookingNumber, schema: { type: string } }
 *       - { in: query, name: phone, schema: { type: string } }
 *       - { in: query, name: mobile, schema: { type: string } }
 *       - { in: query, name: name, schema: { type: string } }
 *       - { in: query, name: customerName, schema: { type: string } }
 *       - { in: query, name: email, schema: { type: string, format: email } }
 *       - { in: query, name: search, schema: { type: string } }
 *       - { in: query, name: bookingDate, schema: { type: string, format: date } }
 *       - { in: query, name: startDate, schema: { type: string, format: date } }
 *       - { in: query, name: endDate, schema: { type: string, format: date } }
 *       - { in: query, name: staffId, schema: { type: string, format: uuid } }
 *       - { in: query, name: status, schema: { type: string, enum: [PENDING, CONFIRMED, CHECKED_IN, IN_PROGRESS, DONE, COMPLETED, CANCELLED, NO_SHOW], description: COMPLETED is an alias for the stored DONE status } }
 *       - { in: query, name: bookingStatus, schema: { type: string, enum: [PENDING, CONFIRMED, CHECKED_IN, IN_PROGRESS, DONE, COMPLETED, CANCELLED, NO_SHOW], description: COMPLETED is an alias for the stored DONE status } }
 *       - { in: query, name: billingStatus, schema: { type: string, enum: [NOT_BILLED, DRAFT, UNPAID, PARTIALLY_PAID, PAID, CANCELLED] } }
 *       - { in: query, name: period, schema: { type: string, enum: [TODAY, YESTERDAY, THIS_WEEK] }, description: Uses the configured timezone }
 *       - { in: query, name: paymentStatus, schema: { type: string, enum: [UNPAID, PARTIALLY_PAID, PAID, REFUNDED, PARTIALLY_REFUNDED] }, description: Booking-payment status; independent of invoice payment status }
 *       - { in: query, name: invoiceStatus, schema: { type: string, enum: [DRAFT, ISSUED, CANCELLED] } }
 *       - { in: query, name: sortBy, schema: { type: string, enum: [appointmentDate, createdAt], default: appointmentDate } }
 *       - { in: query, name: sortOrder, schema: { type: string, enum: [asc, desc], default: desc } }
 *       - { in: query, name: page, schema: { type: integer, minimum: 1, default: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 100, default: 20 } }
 *       - { in: query, name: salonId, schema: { type: string, format: uuid } }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *     responses:
 *       200:
 *         description: Paginated salon-scoped bookings with existing invoice details. Amounts come from Booking or BillingInvoice snapshots.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean }
 *                 data:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *                       bookingId: { type: string, format: uuid }
 *                       salonId: { type: string, format: uuid }
 *                       bookingNumber: { type: string, nullable: true }
 *                       bookingStatus: { type: string, enum: [PENDING, CONFIRMED, CHECKED_IN, IN_PROGRESS, DONE, CANCELLED, NO_SHOW] }
 *                       bookingSource: { type: string, nullable: true }
 *                       appointmentDate: { type: string, format: date-time }
 *                       appointmentLocalDate: { type: string, format: date }
 *                       startTime: { type: string, format: date-time }
 *                       endTime: { type: string, format: date-time }
 *                       createdAt: { type: string, format: date-time }
 *                       customer:
 *                         type: object
 *                         properties:
 *                           id: { type: string, format: uuid }
 *                           name: { type: string }
 *                           mobile: { type: string }
 *                           email: { type: string, nullable: true }
 *                       staff: { type: object, nullable: true, additionalProperties: true }
 *                       services:
 *                         type: array
 *                         items:
 *                           type: object
 *                           properties:
 *                             serviceId: { type: string, format: uuid, nullable: true }
 *                             serviceName: { type: string }
 *                             imageUrl: { type: string, nullable: true }
 *                             quantity: { type: integer }
 *                             originalUnitPrice: { oneOf: [{ type: number }, { type: string }] }
 *                             discountAmount: { oneOf: [{ type: number }, { type: string }], nullable: true }
 *                             total: { type: number }
 *                             totalAmount: { oneOf: [{ type: number }, { type: string }] }
 *                             staffId: { type: string, format: uuid, nullable: true }
 *                             staffName: { type: string, nullable: true }
 *                       products:
 *                         type: array
 *                         items:
 *                           type: object
 *                           properties:
 *                             productId: { type: string, format: uuid, nullable: true }
 *                             name: { type: string }
 *                             imageUrl: { type: string, nullable: true }
 *                             quantity: { type: integer }
 *                             unitPrice: { oneOf: [{ type: number }, { type: string }] }
 *                             total: { oneOf: [{ type: number }, { type: string }] }
 *                       inventoryUsage:
 *                         type: object
 *                         description: Inventory consumed or added for services in this booking; distinct from invoice product line items.
 *                         additionalProperties: true
 *                       amountSummary:
 *                         type: object
 *                         properties:
 *                           originalSubtotal: { type: number }
 *                           subtotal: { oneOf: [{ type: number }, { type: string }] }
 *                           discount: { type: number }
 *                           taxableAmount: { oneOf: [{ type: number }, { type: string }] }
 *                           tax: { oneOf: [{ type: number }, { type: string }] }
 *                           grandTotal: { oneOf: [{ type: number }, { type: string }] }
 *                           amountPaid: { oneOf: [{ type: number }, { type: string }] }
 *                           amountDue: { oneOf: [{ type: number }, { type: string }] }
 *                       billingStatus: { type: string, enum: [NOT_BILLED, DRAFT, UNPAID, PARTIALLY_PAID, PAID, CANCELLED] }
 *                       existingInvoiceId: { type: string, format: uuid, nullable: true }
 *                       invoice: { type: object, nullable: true, additionalProperties: true }
 *                 pagination:
 *                   type: object
 *                   properties:
 *                     page: { type: integer }
 *                     limit: { type: integer }
 *                     total: { type: integer }
 *                     totalPages: { type: integer }
 *                     hasNextPage: { type: boolean }
 *                     hasPreviousPage: { type: boolean }
 *       400: { description: Invalid date range, status, sorting, or filter combination }
 *       403: { description: Missing Billing or Booking access or requested salon/branch is unauthorized }
 * /api/v1/billing/recent-bookings:
 *   get:
 *     tags: [Billing]
 *     summary: List recent bookings for quick billing selection
 *     description: Returns bookings in every status, including CANCELLED and NO_SHOW history. Cancelled and no-show bookings cannot be invoiced.
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: search, schema: { type: string } }
 *       - { in: query, name: phone, schema: { type: string } }
 *       - { in: query, name: customerName, schema: { type: string } }
 *       - { in: query, name: bookingDate, schema: { type: string, format: date } }
 *       - { in: query, name: mobile, schema: { type: string } }
 *       - { in: query, name: bookingStatus, schema: { type: string, enum: [PENDING, CONFIRMED, CHECKED_IN, IN_PROGRESS, DONE, COMPLETED, CANCELLED, NO_SHOW] } }
 *       - { in: query, name: billingStatus, schema: { type: string, enum: [NOT_BILLED, DRAFT, UNPAID, PARTIALLY_PAID, PAID, CANCELLED] } }
 *       - { in: query, name: paymentStatus, schema: { type: string, enum: [UNPAID, PARTIALLY_PAID, PAID, REFUNDED, PARTIALLY_REFUNDED] } }
 *       - { in: query, name: invoiceStatus, schema: { type: string, enum: [DRAFT, ISSUED, CANCELLED] } }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *       - { in: query, name: page, schema: { type: integer, minimum: 1, default: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 100, default: 20 } }
 *     responses:
 *       200: { description: Paginated recent bookings with customer, service, staff, payment, invoice, appointmentLocalDate, startTime, durationMinutes, and duration-derived endTime details }
 *       403: { description: Missing Billing or Booking access or requested branch is unauthorized }
 * /api/v1/billing/coupons:
 *   get:
 *     tags: [Billing]
 *     summary: List coupons owned by the salon
 *     description: Requires billing.coupon.view (or legacy coupons.view) and the Coupons subscription module.
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: salonId, schema: { type: string, format: uuid } }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *       - { in: query, name: status, schema: { type: string, enum: [ACTIVE, INACTIVE, ARCHIVED] } }
 *       - { in: query, name: page, schema: { type: integer, minimum: 1, default: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 100, default: 20 } }
 *     responses:
 *       200: { description: Paginated salon coupons and usage counts }
 *       403: { description: Missing coupon permission, module entitlement, or salon access }
 *   post:
 *     tags: [Billing]
 *     summary: Create a salon coupon
 *     description: Requires billing.coupon.create (or legacy coupons.create/manage). Coupon codes are normalized to uppercase.
 *     security: [{ bearerAuth: [] }]
 *     requestBody: { required: true, content: { application/json: { schema: { $ref: '#/components/schemas/CouponManagementInput' } } } }
 *     responses:
 *       201: { description: Coupon created }
 *       400: { description: Invalid coupon details or assignments }
 *       403: { description: Missing permission, module entitlement, or salon ownership }
 *       409: { description: Coupon code already exists }
 * /api/v1/billing/coupons/{id}:
 *   get:
 *     tags: [Billing]
 *     summary: Get coupon details
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *       - { in: query, name: salonId, schema: { type: string, format: uuid } }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Coupon details and assignments }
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
 *       400: { description: Invalid coupon details or assignments }
 *       404: { description: Coupon not found in the salon scope }
 *   delete:
 *     tags: [Billing]
 *     summary: Archive a salon coupon safely
 *     description: Requires billing.coupon.delete (or legacy coupons.delete/manage). Historical invoices keep their coupon snapshots.
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }]
 *     responses:
 *       200: { description: Coupon archived; historical billing records are preserved }
 *       404: { description: Coupon not found in the salon scope }
 * /api/v1/billing/coupons/{id}/status:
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
 *       404: { description: Coupon not found in the salon scope }
 * /api/v1/billing/coupons/validate:
 *   post:
 *     tags: [Billing]
 *     summary: Validate a coupon against a bill or catalogue items
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               code: { type: string }
 *               couponCode: { type: string }
 *               customerId: { type: string, format: uuid }
 *               billId: { type: string, format: uuid }
 *               bookingId: { type: string, format: uuid }
 *               branchId: { type: string, format: uuid }
 *               subtotal: { type: number, minimum: 0, description: Optional consistency check; the backend recomputes the authoritative subtotal }
 *               discountAmount: { type: number, minimum: 0 }
 *               discountPercent: { type: number, minimum: 0, maximum: 100 }
 *               applyGst: { type: boolean }
 *               taxType: { type: string, enum: [CGST_SGST, IGST] }
 *               services: { type: array, items: { type: object, properties: { serviceId: { type: string, format: uuid }, quantity: { type: integer, minimum: 1 }, discountAmount: { type: number }, discountPercent: { type: number, maximum: 100 } } } }
 *               products: { type: array, items: { type: object, properties: { variantId: { type: string, format: uuid }, quantity: { type: integer, minimum: 1 }, discountAmount: { type: number }, discountPercent: { type: number, maximum: 100 } } } }
 *     responses: { 200: { description: Valid coupon with eligible subtotal, discount, taxable amount, GST, and final payable amount }, 400: { description: Invalid coupon, bill/customer mismatch, or submitted subtotal mismatch } }
 * /api/v1/billing/{id}/apply-coupon:
 *   post:
 *     tags: [Billing]
 *     summary: Apply a validated coupon to an editable invoice
 *     description: Recalculates eligible item discounts and GST, and records an invoice revision. Requires billing.invoice.edit and billing.coupon.apply (or legacy coupons.manage), plus an Idempotency-Key header.
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }, { in: header, name: Idempotency-Key, required: true, schema: { type: string, minLength: 8, maxLength: 120 } }]
 *     requestBody: { required: true, content: { application/json: { schema: { type: object, required: [code, reason], properties: { code: { type: string, example: SAVE10 }, reason: { type: string, minLength: 3, maxLength: 500 } } } } } }
 *     responses: { 200: { description: Updated invoice with coupon snapshot, eligible subtotal, recalculated taxes, and payable total }, 400: { description: Coupon validation failed }, 403: { description: Missing invoice-edit or coupon-apply permission }, 409: { description: Invoice is not editable or coupon limit is reached } }
 * /api/v1/billing/{id}/remove-coupon:
 *   delete:
 *     tags: [Billing]
 *     summary: Remove the coupon from an editable invoice
 *     description: Recalculates the invoice and releases its coupon usage when finalized. Requires billing.invoice.edit and billing.coupon.remove (or legacy coupons.manage), plus an Idempotency-Key header.
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }, { in: header, name: Idempotency-Key, required: true, schema: { type: string, minLength: 8, maxLength: 120 } }]
 *     requestBody: { required: true, content: { application/json: { schema: { type: object, required: [reason], properties: { reason: { type: string, minLength: 3, maxLength: 500 } } } } } }
 *     responses: { 200: { description: Updated invoice without the coupon }, 403: { description: Missing invoice-edit permission }, 409: { description: Invoice is not editable } }
 * /api/v1/billing/bookings/search:
 *   get:
 *     tags: [Billing]
 *     summary: Search bookings by customer, mobile, booking number, or customer ID
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: search, schema: { type: string } }
 *       - { in: query, name: phone, schema: { type: string } }
 *       - { in: query, name: mobile, schema: { type: string } }
 *       - { in: query, name: customerName, schema: { type: string } }
 *       - { in: query, name: bookingId, schema: { type: string } }
 *       - { in: query, name: bookingNumber, schema: { type: string } }
 *       - { in: query, name: customerId, schema: { type: string, format: uuid } }
 *       - { in: query, name: bookingStatus, schema: { type: string, enum: [PENDING, CONFIRMED, CHECKED_IN, IN_PROGRESS, DONE, COMPLETED, CANCELLED, NO_SHOW] } }
 *       - { in: query, name: billingStatus, schema: { type: string, enum: [NOT_BILLED, DRAFT, UNPAID, PARTIALLY_PAID, PAID, CANCELLED] } }
 *       - { in: query, name: invoiceStatus, schema: { type: string, enum: [DRAFT, ISSUED, CANCELLED] } }
 *       - { in: query, name: page, schema: { type: integer, minimum: 1, default: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 100, default: 20 } }
 *     responses: { 200: { description: Paginated matching bookings grouped by customer with latest and previous bookings, including invoice status } }
 * /api/v1/billing/search-customer:
 *   get:
 *     tags: [Billing]
 *     summary: Search customers by name, mobile, email, booking number, or customer ID
 *     description: Search in salon-scoped customer records using search, name, mobile, or customerId. The search term matches names, email, customer ID, mobile, or any accessible booking number, regardless of booking status.
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: search, schema: { type: string, minLength: 1 }, description: Searches customer name, email, ID, mobile, and booking number }
 *       - { in: query, name: customerId, schema: { type: string, format: uuid } }
 *       - { in: query, name: name, schema: { type: string, minLength: 1 } }
 *       - { in: query, name: email, schema: { type: string, format: email } }
 *       - { in: query, name: bookingNumber, schema: { type: string } }
 *       - { in: query, name: mobile, schema: { type: string, minLength: 5 } }
 *       - { in: query, name: salonId, schema: { type: string, format: uuid } }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *       - { in: query, name: page, schema: { type: integer, minimum: 1, default: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 100, default: 20 } }
 *     responses: { 200: { description: Paginated customers with matching booking history across all booking statuses } }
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
 *     responses: { 200: { description: Paginated finalized invoices with items, staff, payments, refunds, and invoice status }, 404: { description: Customer is outside the accessible salon scope } }
 * /api/v1/billing/customers/search:
 *   get:
 *     tags: [Billing]
 *     summary: Search customers by name or full/partial mobile number
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: q, schema: { type: string, minLength: 1 } }
 *       - { in: query, name: page, schema: { type: integer, minimum: 1, default: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 100, default: 20 } }
 *     responses: { 200: { description: Salon-scoped customer results and billing statistics } }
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
 * /api/v1/billing/customers/{customerId}/statistics:
 *   get:
 *     tags: [Billing]
 *     summary: Get salon-scoped customer visits and net billing statistics
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: customerId, required: true, schema: { type: string, format: uuid } }
 *       - { in: query, name: salonId, schema: { type: string, format: uuid } }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *     responses: { 200: { description: Customer visit, spending, discount, and item statistics } }
 * /api/v1/billing/customers/{customerId}/initialize:
 *   get:
 *     tags: [Billing]
 *     summary: Initialize billing context for an existing salon customer
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: customerId, required: true, schema: { type: string, format: uuid } }
 *       - { in: query, name: salonId, schema: { type: string, format: uuid } }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *       - { in: query, name: page, schema: { type: integer, minimum: 1, default: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 100, default: 20 } }
 *     responses: { 200: { description: Customer profile, statistics, billing history, eligible unbilled bookings, and billing readiness } }
 * /api/v1/billing/customers/{customerId}/bookings:
 *   get:
 *     tags: [Billing]
 *     summary: Get a customer's salon-scoped booking history
 *     description: Returns all booking statuses with service, staff, inventory usage, invoice, and payment details. Invoice eligibility is identified separately; cancelled and no-show bookings remain visible as history.
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: customerId, required: true, schema: { type: string, format: uuid } }
 *       - { in: query, name: salonId, schema: { type: string, format: uuid } }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *       - { in: query, name: startDate, schema: { type: string, format: date } }
 *       - { in: query, name: endDate, schema: { type: string, format: date } }
 *       - { in: query, name: status, schema: { type: string, enum: [PENDING, CONFIRMED, CHECKED_IN, IN_PROGRESS, DONE, CANCELLED, NO_SHOW] } }
 *       - { in: query, name: page, schema: { type: integer, minimum: 1, default: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 100, default: 20 } }
 *     responses: { 200: { description: Paginated customer bookings with booking-time services, assigned staff, inventory usage, invoice state, and payment status } }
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
 * /api/v1/billing:
 *   post:
 *     tags: [Billing]
 *     summary: Create an invoice (compatibility route)
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: header, name: Idempotency-Key, required: false, schema: { type: string, minLength: 8, maxLength: 120 } }]
 *     requestBody: { required: true, content: { application/json: { schema: { $ref: '#/components/schemas/BillingInvoiceCreate' } } } }
 *     responses: { 200: { description: Existing booking invoice returned without creating a duplicate }, 201: { description: Salon-scoped invoice created transactionally } }
 * /api/v1/billing/{id}:
 *   get:
 *     tags: [Billing]
 *     summary: Get the complete invoice, tax snapshot, payments, refunds, and credit notes
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }]
 *     responses: { 200: { description: Salon-scoped invoice details } }
 *   put:
 *     tags: [Billing]
 *     summary: Revise invoice items, coupon, tax settings, and totals
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *       - { in: header, name: Idempotency-Key, required: true, schema: { type: string, minLength: 8, maxLength: 120 } }
 *     requestBody: { required: true, content: { application/json: { schema: { type: object, required: [reason] } } } }
 *     responses: { 200: { description: Invoice revised with an audit snapshot }, 409: { description: Revision conflict or invoice credit required } }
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
 *       200: { description: Existing booking invoice returned without creating a duplicate }
 *       201: { description: Invoice calculated and snapshotted from completed services, configured taxes, and authorized additions or discounts }
 *       409: { description: Booking is not eligible for billing or payment exceeds the invoice total }
 *   get:
 *     tags: [Billing]
 *     summary: List invoices by booking date and time descending; walk-in invoices use invoice date
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: page, schema: { type: integer, minimum: 1, default: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 100, default: 20 } }
 *       - { in: query, name: search, schema: { type: string } }
 *       - { in: query, name: salonId, schema: { type: string, format: uuid } }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *       - { in: query, name: status, schema: { type: string, enum: [DRAFT, ISSUED, CANCELLED] } }
 *       - { in: query, name: paymentStatus, schema: { type: string, enum: [UNPAID, PARTIALLY_PAID, PAID, REFUNDED, PARTIALLY_REFUNDED, CANCELLED] } }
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
 *     summary: Revise a draft or issued invoice with an immutable audit snapshot
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }]
 *     requestBody: { required: true, content: { application/json: { schema: { type: object } } } }
 *     responses: { 200: { description: Invoice updated }, 409: { description: Invoice is finalized } }
 *   patch:
 *     tags: [Billing]
 *     summary: Revise an issued invoice with an immutable audit snapshot
 *     description: Requires an Idempotency-Key header. Draft revisions do not deduct inventory; issued invoice revisions update inventory transactionally. GST pricing mode is preserved; reductions below collected payments require refund or credit handling.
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
 * /api/v1/billing/invoices/shared/{token}/pdf:
 *   get:
 *     tags: [Billing]
 *     summary: Download a finalized invoice using a signed, expiring share token
 *     parameters: [{ in: path, name: token, required: true, schema: { type: string } }]
 *     responses: { 200: { description: Shared PDF, content: { application/pdf: { schema: { type: string, format: binary } } } }, 404: { description: Invalid, expired, or revoked share link } }
 * /api/v1/billing/invoices/{id}/whatsapp:
 *   post:
 *     tags: [Billing]
 *     summary: Share a finalized invoice through WhatsApp Cloud API or WhatsApp Web
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *       - { in: header, name: Idempotency-Key, required: false, description: Required when sending directly through the WhatsApp Cloud API, schema: { type: string, minLength: 8, maxLength: 120 } }
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               templateId: { type: string, format: uuid, description: Optional approved document-header template }
 *               variables: { type: object, description: Approved template body parameters }
 *     responses: { 200: { description: WhatsApp queue details or WhatsApp Web share URL } }
 * /api/v1/billing/invoices/{id}/whatsapp-status:
 *   get:
 *     tags: [Billing]
 *     summary: Get WhatsApp delivery statuses for an invoice
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }]
 *     responses: { 200: { description: Message IDs, recipient numbers, and delivery timestamps } }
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
 *     responses:
 *       201: { description: Payment recorded with updated bill totals and payment status }
 *       409: { description: Amount exceeds balance or an idempotency key conflicts }
 *       500: { description: Payment processing failed; response code is PAYMENT_PROCESSING_FAILED }
 *       503: { description: Database schema requires migration; response code is DATABASE_SCHEMA_OUT_OF_SYNC }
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
 * /api/v1/billing/gst/configuration:
 *   get:
 *     tags: [Billing]
 *     summary: Get the authenticated salon's effective GST configuration
 *     security: [{ bearerAuth: [] }]
 *     responses: { 200: { description: Effective branch or salon GST configuration } }
 * /api/v1/billing/{id}/gst:
 *   get:
 *     tags: [Billing]
 *     summary: Get the invoice's immutable GST treatment and revisions
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }]
 *     responses: { 200: { description: Invoice tax snapshot and revision history } }
 *   put:
 *     tags: [Billing]
 *     summary: Revise GST treatment on an editable invoice
 *     description: Requires billing.invoice.edit and an Idempotency-Key header. Historical tax snapshots remain in the revision audit.
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }]
 *     requestBody: { required: true, content: { application/json: { schema: { type: object, required: [reason], properties: { gstEnabled: { type: boolean }, applyGst: { type: boolean }, reason: { type: string } } } } } }
 *     responses: { 200: { description: GST treatment revised and audited }, 422: { description: GST configuration or legal treatment is invalid } }
 * /api/v1/billing/{id}/refund:
 *   post:
 *     tags: [Billing Payments]
 *     summary: Refund an invoice payment with original invoice tax adjustments
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }]
 *     requestBody: { required: true, content: { application/json: { schema: { type: object, required: [paymentId, reason, idempotencyKey] } } } }
 *     responses: { 201: { description: Refund transaction with GST adjustment snapshot } }
 * /api/v1/billing/{id}/credit-notes:
 *   post:
 *     tags: [Billing Payments]
 *     summary: Issue a separate credit note against an invoice
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }]
 *     requestBody: { required: true, content: { application/json: { schema: { type: object, required: [reason, idempotencyKey] } } } }
 *     responses: { 201: { description: Credit note with original invoice and tax references } }
 */
router.get("/upsell-services", allow("billing.view"), validate({ query: upsellServicesQuerySchema }), billingController.upsellServices);
router.get("/upsell-recommendations", allow("services.view"), requireFeature("service_management"), validate({ query: upsellRecommendationsQuerySchema }), billingController.getUpsellRecommendations);
router.put("/upsell-recommendations", allow("billing.invoice.edit"), requireFeature("service_management"), requirePermissionOrRoles("services.edit", "ADMIN", "SUPER_ADMIN", "VENDOR"), validate({ body: upsellRecommendationsSchema }), billingController.setUpsellRecommendations);
router.get("/upsell-history", allow("billing.view"), validate({ query: upsellHistoryQuerySchema }), billingController.upsellHistory);
router.get("/search-booking", allow("billing.view"), validate({ query: bookingSearchQuerySchema }), billingController.searchBookings);
router.get("/bookings/search", allow("billing.view"), validate({ query: bookingBillingSearchQuerySchema }), billingController.searchBillingBookings);
router.get("/bookings", allow("billing.view"), validate({ query: billingBookingsQuerySchema }), billingController.listBookings);
router.get("/recent-bookings", allow("billing.view"), validate({ query: billingBookingsQuerySchema }), billingController.recentBookings);
/**
 * @swagger
 * /api/v1/billing/coupons/available:
 *   get:
 *     tags: [Coupons]
 *     summary: List coupons available for a saved or unsaved bill
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: customerId, schema: { type: string, format: uuid } }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *       - { in: query, name: billId, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Eligible and ineligible coupons sorted for the billing screen }
 *       400: { description: Invalid bill or cart input }
 *       401: { description: Authentication required }
 *       403: { description: Coupon apply permission or salon scope denied }
 *   post:
 *     tags: [Coupons]
 *     summary: List coupons available for an unsaved cart
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200: { description: Eligible and ineligible coupons sorted for the billing screen }
 *       400: { description: Invalid cart input }
 *       401: { description: Authentication required }
 *       403: { description: Coupon apply permission or salon scope denied }
 */
/**
 * @swagger
 * /api/v1/billing/invoices/preview:
 *   post:
 *     tags: [Billing]
 *     summary: Preview invoice totals without saving; coupons are validated and calculated server-side
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               customerId: { type: string, format: uuid }
 *               billId: { type: string, format: uuid }
 *               bookingId: { type: string, format: uuid, description: Includes the booking's stored service snapshots; items supplies only additions }
 *               branchId: { type: string, format: uuid }
 *               subtotal: { type: number, description: Optional consistency check; coupon validation recomputes catalog/invoice prices }
 *               discountAmount: { type: number }
 *               discountPercent: { type: number }
 *               discountReason: { type: string }
 *               applyGst: { type: boolean, description: Uses configured GST rates; changing the configured setting requires invoice creation permission }
 *               taxType: { type: string, enum: [CGST_SGST, IGST], description: Must match configured registration and place of supply }
 *               couponCode: { type: string, description: Coupon discount amounts are ignored; the code is validated and calculated server-side }
 *               services: { type: array, items: { type: object, properties: { serviceId: { type: string, format: uuid }, quantity: { type: integer, minimum: 1 } } } }
 *               items: { type: array, items: { type: object, properties: { serviceId: { type: string, format: uuid }, variantId: { type: string, format: uuid }, quantity: { type: integer, minimum: 1 }, discountAmount: { type: number }, discountPercent: { type: number, minimum: 0, maximum: 100 } } } }
 *     responses:
 *       200: { description: Complete calculated invoice totals }
 *       400: { description: DISCOUNT_EXCEEDS_TOTAL or invalid discount reason }
 *       401: { description: Authentication required }
 *       403: { description: Discount or coupon permission denied }
 */
router.post("/invoices/preview", allow("billing.invoice.create"), couponAccessWhenPreviewing, billingController.previewInvoice);
router.get("/coupons/available", allow("billing.coupon.apply"), checkModuleAccess("coupons"), billingController.availableCoupons);
router.post("/coupons/available", allow("billing.coupon.apply"), checkModuleAccess("coupons"), billingController.availableCoupons);
router.post("/coupons/validate", allow("billing.view"), checkModuleAccess("coupons"), validate({ body: couponValidationSchema }), billingController.validateCoupon);
router.post("/:id/apply-coupon", allow("billing.invoice.edit"), requireAnyPermissionOrRoles(["billing.coupon.apply", "coupons.manage"], "ADMIN", "SUPER_ADMIN"), validate({ params: invoiceIdParamsSchema, body: invoiceApplyCouponSchema }), billingController.applyCoupon);
router.delete("/:id/remove-coupon", allow("billing.invoice.edit"), requireAnyPermissionOrRoles(["billing.coupon.remove", "coupons.manage"], "ADMIN", "SUPER_ADMIN"), validate({ params: invoiceIdParamsSchema, body: invoiceRemoveCouponSchema }), billingController.removeCoupon);
router.get("/pending-bookings", allow("billing.view"), validate({ query: pendingBookingsQuerySchema }), billingController.pendingBookings);
router.get("/services", allow("billing.view"), allow("services.view"), requireFeature("service_management"), validate({ query: billingCatalogQuerySchema }), billingController.serviceCatalog);
router.get("/products", allow("billing.view"), allow("inventory.view"), requireFeature("inventory_management"), validate({ query: billingCatalogQuerySchema }), billingController.productCatalog);
router.get("/staff", allow("billing.view"), allow("staff.view"), requireFeature("staff_management"), validate({ query: billingCatalogQuerySchema }), billingController.staffCatalog);
router.get("/search-customer", allow("billing.view"), validate({ query: customerSearchQuerySchema }), billingController.searchCustomers);
router.get("/customers/search", allow("billing.view"), validate({ query: customerSearchQuerySchema }), billingController.searchCustomers);
router.get("/customers/:customerId/history", allow("billing.view"), validate({ params: customerIdParamsSchema, query: customerHistoryQuerySchema }), billingController.customerHistory);
router.get("/customers/:customerId/summary", allow("billing.view"), validate({ params: customerIdParamsSchema, query: customerHistoryQuerySchema }), billingController.customerSummary);
router.get("/customers/:customerId/statistics", allow("billing.view"), validate({ params: customerIdParamsSchema, query: customerHistoryQuerySchema }), billingController.customerStatistics);
router.get("/customers/:customerId/initialize", allow("billing.view"), validate({ params: customerIdParamsSchema, query: customerHistoryQuerySchema }), billingController.initializeCustomerBilling);
router.get("/customers/:customerId/bookings", allow("billing.view"), validate({ params: customerIdParamsSchema, query: customerBookingsQuerySchema }), billingController.customerBookings);
router.get("/customers/:customerId/visits", allow("billing.view"), validate({ params: customerIdParamsSchema, query: customerHistoryQuerySchema }), billingController.customerVisits);
router.get("/dashboard", allow("billing.view"), validate({ query: billingDashboardQuerySchema }), billingController.dashboard);
router.get("/bookings/:bookingId", allow("billing.view"), validate({ params: bookingIdParamsSchema }), billingController.completedBooking);
router.post("/", allow("billing.invoice.create"), validate({ body: createInvoiceSchema }), billingController.createInvoice);
router.post("/invoices", allow("billing.invoice.create"), validate({ body: createInvoiceSchema }), billingController.createInvoice);
router.get("/invoices", allow("billing.view"), validate({ query: invoiceListQuerySchema }), billingController.listInvoices);
router.get("/invoices/:id/pdf", allow("billing.invoice.download"), validate({ params: invoiceIdParamsSchema }), billingController.invoicePdf);
router.get("/invoices/:id/print", allow("billing.invoice.print"), validate({ params: invoiceIdParamsSchema }), billingController.printInvoice);
router.post("/invoices/:id/whatsapp", allow("billing.invoice.share"), validate({ params: invoiceIdParamsSchema, body: invoiceWhatsAppShareSchema }), billingController.shareInvoiceWhatsApp);
router.get("/invoices/:id/whatsapp-status", allow("billing.view"), validate({ params: invoiceIdParamsSchema }), billingController.invoiceWhatsAppStatus);
router.get("/invoices/:id/payments", allow("billing.view"), validate({ params: invoiceIdParamsSchema, query: invoicePaymentQuerySchema }), billingController.payments);
router.get("/invoices/:id/revisions", allow("billing.view"), validate({ params: invoiceIdParamsSchema }), billingController.invoiceRevisions);
router.get("/gst/configuration", allow("billing.view"), billingController.gstConfiguration);
router.get("/:id/gst", allow("billing.view"), validate({ params: invoiceIdParamsSchema }), billingController.invoiceGST);
router.put("/:id/gst", allow("billing.invoice.edit"), validate({ params: invoiceIdParamsSchema, body: invoiceRevisionSchema }), billingController.updateInvoiceGST);
router.patch("/invoices/:id", allow("billing.invoice.edit"), validate({ params: invoiceIdParamsSchema }), billingController.reviseInvoice);
router.put("/:id", allow("billing.invoice.edit"), validate({ params: invoiceIdParamsSchema }), billingController.reviseInvoice);
router.post("/invoices/:id/payments", allow("billing.payment.collect"), validate({ params: invoiceIdParamsSchema }), billingController.addPayment);
/**
 * @swagger
 * /api/v1/billing/invoices/{id}/services:
 *   post:
 *     summary: Add catalogue-priced services to an existing invoice
 *     tags: [Billing]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *       - { in: header, name: Idempotency-Key, required: true, schema: { type: string, minLength: 8, maxLength: 120 } }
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
 *                   required: [serviceId]
 *                   properties:
 *                     serviceId: { type: string, format: uuid }
 *                     quantity: { type: integer, minimum: 1, default: 1 }
 *                     staffId: { type: string, format: uuid }
 *     responses:
 *       200: { description: Services added and invoice totals recalculated }
 *       409: { description: Invoice is not editable or idempotency key was reused }
 */
router.post(
  "/invoices/:id/services",
  requireAnyPermissionOrRoles(["billing.add_services", "billing.invoice.edit"], "ADMIN", "SUPER_ADMIN"),
  validate({ params: invoiceIdParamsSchema, body: addInvoiceServicesSchema }),
  billingController.addInvoiceServices,
);
/**
 * @swagger
 * /api/v1/billing/invoices/{id}/products:
 *   post:
 *     summary: Add inventory products to an existing invoice
 *     tags: [Billing]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *       - { in: header, name: Idempotency-Key, required: true, schema: { type: string, minLength: 8, maxLength: 120 } }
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
 *                   required: [variantId]
 *                   properties:
 *                     variantId: { type: string, format: uuid }
 *                     quantity: { type: integer, minimum: 1, default: 1 }
 *                     staffId: { type: string, format: uuid }
 *     responses:
 *       200: { description: Products added with stock and invoice changes committed together }
 *       409: { description: Insufficient stock, invoice is not editable, or idempotency key was reused }
 */
router.post(
  "/invoices/:id/products",
  requireFeature("inventory_management"),
  requireAnyPermissionOrRoles(["billing.add_products", "billing.invoice.edit"], "ADMIN", "SUPER_ADMIN"),
  validate({ params: invoiceIdParamsSchema, body: addInvoiceProductsSchema }),
  billingController.addInvoiceProducts,
);
router.post("/invoices/:id/add-services", allow("billing.invoice.edit"), validate({ params: invoiceIdParamsSchema, body: addUpsellServicesSchema }), billingController.addUpsellServices);
router.post("/:id/add-services", allow("billing.invoice.edit"), validate({ params: invoiceIdParamsSchema, body: addUpsellServicesSchema }), billingController.addUpsellServices);
router.delete("/invoices/:id/upsell-services/:itemId", allow("billing.invoice.edit"), validate({ params: upsellInvoiceItemParamsSchema }), billingController.removeUpsellService);
router.post("/invoices/:id/refund", allow("billing.payment.refund"), validate({ params: invoiceIdParamsSchema, body: invoiceRefundSchema }), billingController.refund);
router.post("/:id/refund", allow("billing.payment.refund"), validate({ params: invoiceIdParamsSchema, body: invoiceRefundSchema }), billingController.refund);
router.post("/:id/credit-notes", allow("billing.payment.refund"), validate({ params: invoiceIdParamsSchema, body: invoiceCreditNoteSchema }), billingController.creditNote);
router.get("/invoices/:id", allow("billing.view"), validate({ params: invoiceIdParamsSchema }), billingController.getInvoice);
router.put("/invoices/:id", allow("billing.invoice.edit"), validate({ params: invoiceIdParamsSchema, body: updateInvoiceSchema }), billingController.updateInvoice);
router.get("/reports/summary", allow("billing.reports.view"), validate({ query: billingReportQuerySchema }), billingController.report);
router.get("/reports/revenue", allow("billing.reports.view"), validate({ query: billingReportQuerySchema }), billingController.revenue);
router.get("/reports/payment-methods", allow("billing.reports.view"), validate({ query: billingReportQuerySchema }), billingController.paymentMethods);
router.get("/reports/outstanding", allow("billing.reports.view"), validate({ query: billingReportQuerySchema }), billingController.outstanding);
router.get("/:id", allow("billing.view"), validate({ params: invoiceIdParamsSchema }), billingController.getInvoice);

export default router;
