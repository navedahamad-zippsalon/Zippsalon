import { NextFunction, Request, Response, Router } from "express";
import { authenticate, authorizeRoles } from "../../common/middleware/auth.middleware";
import { requirePermission, requirePermissionOrRoles } from "../../common/middleware/permission.middleware";
import * as c from "./customer-api.controller";
import { requireCompletedProfileExceptOnboarding } from "./customer-profile.middleware";
import { walletRedemptionRateLimiter } from "../../common/middleware/rate-limiter.middleware";
import { validate } from "../../common/middleware/validate.middleware";
import {
  customerAvailabilityQuerySchema,
  nearbySalonQuerySchema,
  topRatedSalonQuerySchema,
} from "../../validators/customer-discovery";
import { nearbySalons } from "./customer-discovery.controller";
import { uuidParam } from "../../validators/common";
import {
  customerBookingCancellationSchema,
  customerBookingCreateSchema,
  customerBookingPaymentInitiateSchema,
  customerBookingPaymentVerifySchema,
} from "../../validators/bookings";
import { isPureCustomerUser } from "../../common/utils/role.util";
import {
  customerWalletRedemptionHistoryQuerySchema,
  customerWalletRedeemSchema,
  referralCodeInputSchema,
  referralHistoryQuerySchema,
} from "./referral.validation";
import {
  customerCouponApplySchema,
  customerCouponRemoveSchema,
  customerCouponValidationSchema,
  customerCouponsQuerySchema,
} from "./customer-commerce.validation";

const router = Router();
export const customerReferralPublicRouter = Router();
const referralValidationRequests = new Map<string, number[]>();
const referralValidationRateLimit = (req: Request, res: Response, next: NextFunction) => {
  const now = Date.now();
  const key = req.ip ?? req.socket.remoteAddress ?? "unknown";
  const recent = (referralValidationRequests.get(key) ?? []).filter((timestamp) => timestamp > now - 60_000);
  if (recent.length >= 30) {
    return res.status(429).json({
      success: false,
      code: "REFERRAL_RATE_LIMITED",
      message: "Too many referral validation requests. Please try again shortly.",
      messageKey: "errors.request_failed",
    });
  }
  recent.push(now);
  referralValidationRequests.set(key, recent);
  next();
};
const bookingDetailPermission = (req: import("express").Request, res: import("express").Response, next: import("express").NextFunction) => {
  const roles = ((req as any).user?.roles ?? []) as string[];
  if (isPureCustomerUser(roles)) {
    return requireCompletedProfileExceptOnboarding(req, res, (error?: unknown) => {
      if (error) return next(error);
      return requirePermission("customer.bookings.view")(req, res, next);
    });
  }
  return requirePermissionOrRoles("bookings.view", "ADMIN", "SUPER_ADMIN")(req, res, next);
};
/**
 * @swagger
 * /api/v1/customer/bookings/{id}:
 *   get:
 *     summary: Get an authorized booking's details
 *     tags: [Customer]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200:
 *         description: Booking, salon, customer id/name/firstName/lastName/phone/email, services, staff, payment totals, and only the authenticated customer's published review (or null).
 *         content:
 *           application/json:
 *             example:
 *               success: true
 *               data:
 *                 id: "BOOKING_ID"
 *                 status: "CONFIRMED"
 *                 customer:
 *                   id: "CUSTOMER_ID"
 *                   name: "Rahul Sharma"
 *                   firstName: "Rahul"
 *                   lastName: "Sharma"
 *                   phone: "9876543210"
 *                   email: "rahul@example.com"
 *                 bookingDate: "2026-12-01T03:30:00.000Z"
 *                 appointmentLocalDate: "2026-12-01"
 *                 startTime: "2026-12-01T03:30:00.000Z"
 *                 endTime: "2026-12-01T04:45:00.000Z"
 *                 durationMinutes: 75
 *                 subtotal: 1000
 *                 discount: 100
 *                 gstAmount: 162
 *                 finalAmount: 1062
 *                 totalPaid: 300
 *                 walletPaid: 300
 *                 razorpayPaid: 0
 *                 remainingAmount: 762
 *                 paymentStatus: "PARTIALLY_PAID"
 *                 review: { id: "REVIEW_ID", rating: 5, comment: "Excellent service!", createdAt: "2026-12-01T10:00:00.000Z" }
 *       401: { description: Authentication required }
 *       400: { description: Invalid booking ID }
 *       404: { description: Booking not found or not accessible }
 *       500: { description: Unable to load booking details }
 */
router.get("/bookings/:id", authenticate, bookingDetailPermission, validate({ params: uuidParam() }), c.bookingDetails);
/**
 * @swagger
 * /api/v1/customer/referrals/validate:
 *   post:
 *     summary: Validate a platform customer referral code
 *     description: Publicly validates the current active admin campaign, referrer eligibility, campaign dates, campaign budget, and configured referral limits. Validation never credits wallet rewards.
 *     tags: [Customer]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [referralCode]
 *             properties:
 *               referralCode: { type: string, pattern: '^[A-Z0-9]{8}$' }
 *     responses:
 *       200: { description: Valid referral code and current campaign reward amounts }
 *       400: { description: Self-referral or invalid input }
 *       404: { description: Invalid or unavailable referral code }
 *       409: { description: Inactive campaign, prior redemption, referral limit, or exhausted reward budget }
 */
customerReferralPublicRouter.post(
  "/validate",
  referralValidationRateLimit,
  validate({ body: referralCodeInputSchema }),
  c.validateCustomerReferral,
);
router.use(authenticate, authorizeRoles("CUSTOMER"), requireCompletedProfileExceptOnboarding);
/**
 * @swagger
 * /api/v1/customer/salons/nearby:
 *   get:
 *     summary: Discover nearby salons and branches
 *     description: Uses saved salon GPS coordinates, active public salons, current subscriptions, and the vendor's branch-module entitlement. A cursor continues the same filter/sort and automatically advances through empty radius bands.
 *     tags: [Customer]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: latitude, required: true, schema: { type: number, minimum: -90, maximum: 90 } }
 *       - { in: query, name: longitude, required: true, schema: { type: number, minimum: -180, maximum: 180 } }
 *       - { in: query, name: radius, schema: { type: number, default: 5, maximum: 100 } }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 50, default: 20 } }
 *       - { in: query, name: cursor, schema: { type: string, minLength: 1, maxLength: 4096, description: Opaque cursor returned by the previous response } }
 *       - { in: query, name: search, schema: { type: string, maxLength: 120 } }
 *       - { in: query, name: city, schema: { type: string, maxLength: 120 } }
 *       - { in: query, name: categoryId, schema: { type: string, format: uuid } }
 *       - { in: query, name: category, schema: { type: string, maxLength: 120 } }
 *       - { in: query, name: serviceIds, schema: { type: string, example: "uuid1,uuid2" } }
 *       - { in: query, name: minRating, schema: { type: number, minimum: 0, maximum: 5 } }
 *       - { in: query, name: isOpen, schema: { type: boolean } }
 *       - { in: query, name: sortBy, schema: { type: string, enum: [distance, rating, popularity], default: distance } }
 *       - { in: query, name: sortOrder, schema: { type: string, enum: [asc, desc], default: asc } }
 *     responses:
 *       200:
 *         description: Nearby salon results with distances, radius expansion, total, hasMore, and nextCursor.
 *         content:
 *           application/json:
 *             example:
 *               success: true
 *               message: Nearby salons fetched successfully
 *               data:
 *                 customerLocation: { latitude: 28.6139, longitude: 77.209 }
 *                 searchRadius: 5
 *                 nextRadius: 10
 *                 hasMore: true
 *                 total: 40
 *                 nextCursor: opaque-cursor
 *                 salons:
 *                   - salonId: "SALON_ID"
 *                     branchId: null
 *                     salonName: Royal Hair Studio
 *                     address: Connaught Place, New Delhi
 *                     latitude: 28.6315
 *                     longitude: 77.2167
 *                     distanceKm: 2.15
 *                     distanceText: 2.2 km away
 *                     coverImage: "https://example.test/cover.jpg"
 *                     logo: "https://example.test/logo.jpg"
 *                     rating: 4.5
 *                     reviewCount: 12
 *                     isOpen: true
 *                     popularity: 30
 *       400:
 *         description: Invalid coordinates, filters, or cursor.
 *       401:
 *         description: Authentication required.
 *       403:
 *         description: Customer role or completed profile required.
 */
router.get("/salons/nearby", validate({ query: nearbySalonQuerySchema }), nearbySalons);
/** @swagger
 * /api/v1/customer/home:
 *   get:
 *     summary: Get the customer mobile home feed
 *     tags: [Customer]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: lat, schema: { type: number } }
 *       - { in: query, name: lng, schema: { type: number } }
 *       - { in: query, name: radius, schema: { type: number } }
 *       - { in: query, name: city, schema: { type: string } }
 *       - { in: query, name: search, schema: { type: string } }
 *       - { in: query, name: page, schema: { type: integer, default: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, default: 20 } }
 *     responses:
 *       200:
 *         description: Existing customer home payload, including active service categories with descriptions, accessible image URLs, display order, and timestamps.
 *         content:
 *           application/json:
 *             example:
 *               success: true
 *               data:
 *                 categories:
 *                   - id: "CATEGORY_ID"
 *                     name: "Hair"
 *                     slug: "hair"
 *                     description: "Hair care and styling services"
 *                     imageUrl: "https://example.com/public/uploads/categories/hair.jpg"
 *                     image: "https://example.com/public/uploads/categories/hair.jpg"
 *                     status: "ACTIVE"
 *                     displayOrder: 1
 *                     createdAt: "2026-12-22T10:00:00.000Z"
 *                     updatedAt: "2026-12-22T10:00:00.000Z"
 *                 topRatedSalons:
 *                   - id: "SALON_ID"
 *                     name: "Premium Beauty Salon"
 *                     rating: 4.9
 *                     reviewCount: 125
 *                     subscriptionType: "Premium"
 *                     distance: 2.5
 *                 nearbySalons:
 *                   - id: "NEARBY_SALON_ID"
 *                     name: "Nearby Salon"
 *                     rating: 4.5
 *                     reviewCount: 42
 *       401: { description: Authentication required }
 *       500: { description: Unable to load the customer home feed }
 */
router.get("/home", c.home);
/**
 * @swagger
 * /api/v1/customer/salons/top-rated:
 *   get:
 *     summary: List top-rated salons with active paid subscriptions
 *     description: Returns active root salons with at least one published review and an active, unexpired, non-free owner subscription. Results are ordered by average rating then review count.
 *     tags: [Customer]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: page, schema: { type: integer, minimum: 1, default: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 100, default: 10 } }
 *       - { in: query, name: search, schema: { type: string, maxLength: 120 } }
 *       - { in: query, name: categoryId, schema: { type: string, format: uuid } }
 *       - { in: query, name: category, schema: { type: string, maxLength: 120 } }
 *       - { in: query, name: latitude, schema: { type: number, minimum: -90, maximum: 90 } }
 *       - { in: query, name: longitude, schema: { type: number, minimum: -180, maximum: 180 } }
 *     responses:
 *       200:
 *         description: Paginated top-rated salons with actual published review ratings.
 *         content:
 *           application/json:
 *             example:
 *               success: true
 *               data:
 *                 salons:
 *                   - id: "SALON_ID"
 *                     name: "Luxury Hair Studio"
 *                     rating: 4.9
 *                     reviewCount: 150
 *                     distance: null
 *                 pagination: { page: 1, limit: 10, total: 25, totalPages: 3, hasNextPage: true, hasPreviousPage: false }
 *       400: { description: Invalid pagination or service category filter }
 *       401: { description: Authentication required }
 *       500: { description: Unable to load top-rated salons }
 */
router.get("/salons/top-rated", validate({ query: topRatedSalonQuerySchema }), c.topRatedSalons);
/** @swagger
 * /api/v1/customer/salons/{salonId}:
 *   get:
 *     summary: Get salon details for a customer
 *     tags: [Customer]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: salonId, required: true, schema: { type: string, format: uuid } }
 *       - { in: query, name: page, schema: { type: integer, minimum: 1, default: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 100, default: 20 } }
 *       - { in: query, name: sort, schema: { type: string, enum: [newest, oldest], default: newest } }
 *     responses:
 *       200:
 *         description: Existing salon payload extended with public salon/service review summaries and paginated reviews
 *         content:
 *           application/json:
 *             example:
 *               success: true
 *               data:
 *                 salonReviews:
 *                   averageRating: 4.5
 *                   totalReviews: 120
 *                   ratingDistribution: { "1": 2, "2": 5, "3": 10, "4": 35, "5": 68 }
 *                   reviews: []
 *                 serviceReviews:
 *                   totalReviews: 45
 *                   reviews: []
 *       404: { description: Salon not found }
 */
router.get("/salons/:salonId", c.salonDetails);
/** @swagger
 * /api/v1/customer/salons/{salonId}/availability:
 *   get:
 *     summary: Get staff-wise available booking slots for a salon
 *     description: Unpaid pending bookings reserve only their assigned staff for 15 minutes; confirmed and in-progress bookings remain reserved. Confirmation does not release a reservation; cancellation, no-show, and completion release it.
 *     tags: [Customer]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: salonId, required: true, schema: { type: string, format: uuid } }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *       - { in: query, name: serviceIds, schema: { type: string, example: "uuid1,uuid2" } }
 *       - { in: query, name: staffId, schema: { type: string, example: ANY_AVAILABLE } }
 *       - { in: query, name: includeStaffAvailability, schema: { type: boolean, default: false } }
 *       - { in: query, name: date, schema: { type: string, format: date } }
 *       - { in: query, name: appointmentDate, schema: { type: string, format: date, description: Alias for date } }
 *     responses: { 200: { description: Available time slots calculated using service duration, staff schedules, attendance, and salon or branch hours. Set includeStaffAvailability=true to include per-staff slot statuses. Public responses do not include customer details. } }
 */
router.get(
  "/salons/:salonId/availability",
  validate({ query: customerAvailabilityQuerySchema }),
  c.availability,
);
/** @swagger /api/v1/customer/favorites: { get: { summary: List favorite salons, tags: [Customer], security: [{ bearerAuth: [] }], responses: { 200: { description: Favorite salons } } } } */
router.get("/favorites", c.favorites);
/** @swagger /api/v1/customer/favorites/{salonId}: { post: { summary: Favorite a salon, tags: [Customer], security: [{ bearerAuth: [] }], parameters: [{ in: path, name: salonId, required: true, schema: { type: string, format: uuid } }], responses: { 201: { description: Favorite created } } }, delete: { summary: Remove a favorite salon, tags: [Customer], security: [{ bearerAuth: [] }], parameters: [{ in: path, name: salonId, required: true, schema: { type: string, format: uuid } }], responses: { 200: { description: Favorite removed } } } } */
router.post("/favorites/:salonId", c.addFavorite);
router.delete("/favorites/:salonId", c.removeFavorite);
/** @swagger /api/v1/customer/profile/dashboard: { get: { summary: Get customer profile dashboard, tags: [Customer], security: [{ bearerAuth: [] }], responses: { 200: { description: Customer profile and booking summary } } } } */
router.get("/profile/dashboard", c.profileDashboard);
/** @swagger /api/v1/customer/coupons: { get: { summary: List coupons applicable to the selected booking context, tags: [Customer], security: [{ bearerAuth: [] }], parameters: [{ in: query, name: salonId, schema: { type: string, format: uuid } }, { in: query, name: branchId, schema: { type: string, format: uuid } }, { in: query, name: serviceIds, schema: { type: string, example: "uuid1,uuid2" } }, { in: query, name: vendorId, schema: { type: string, format: uuid } }, { in: query, name: bookingAmount, schema: { type: number, minimum: 0 } }, { in: query, name: search, schema: { type: string } }, { in: query, name: page, schema: { type: integer, minimum: 1 } }, { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 100 } }], responses: { 200: { description: Active coupons applicable to this customer and salon, with eligibility and pagination details } } } } */
router.get("/coupons", validate({ query: customerCouponsQuerySchema }), c.customerCoupons);
/** @swagger /api/v1/customer/coupons/validate: { post: { summary: Validate and calculate a coupon for a booking, tags: [Customer], security: [{ bearerAuth: [] }], requestBody: { required: true, content: { application/json: { schema: { type: object, required: [couponCode, salonId, bookingAmount], properties: { code: { type: string }, couponCode: { type: string }, salonId: { type: string, format: uuid }, branchId: { type: string, format: uuid }, serviceIds: { type: array, items: { type: string, format: uuid } }, bookingAmount: { type: number, minimum: 0 }, bookingType: { type: string, description: "Defaults to APP for existing customer-app callers." }, paymentMethod: { type: string } } } } } }, responses: { 200: { description: Calculated coupon discount }, 400: { description: Invalid or ineligible coupon }, 403: { description: Coupons module is disabled for this salon (MODULE_DISABLED) } } } } */
router.post("/coupons/validate", validate({ body: customerCouponValidationSchema }), c.validateCoupon);
/** @swagger /api/v1/customer/coupons/apply: { post: { summary: Apply a coupon to an unpaid booking owned by the authenticated customer, tags: [Customer], security: [{ bearerAuth: [] }], requestBody: { required: true, content: { application/json: { schema: { type: object, required: [bookingId, couponCode], properties: { bookingId: { type: string, format: uuid }, code: { type: string }, couponCode: { type: string } } } } } }, responses: { 200: { description: Coupon and payable total recalculated from booking data }, 404: { description: Booking not found }, 409: { description: Booking has payment or invoice and cannot be changed } } } } */
router.post("/coupons/apply", validate({ body: customerCouponApplySchema }), c.applyCustomerCoupon);
/** @swagger /api/v1/customer/coupons/remove: { delete: { summary: Remove a coupon from an unpaid customer-owned booking, tags: [Customer], security: [{ bearerAuth: [] }], requestBody: { required: true, content: { application/json: { schema: { type: object, required: [bookingId], properties: { bookingId: { type: string, format: uuid } } } } } }, responses: { 200: { description: Coupon removed and original amount restored }, 404: { description: Booking not found }, 409: { description: Booking has payment or invoice and cannot be changed } } } } */
router.delete("/coupons/remove", validate({ body: customerCouponRemoveSchema }), c.removeCustomerCoupon);
router.get("/salons/:salonId/reviews", c.customerReviews);
router.get("/staff/:staffId/reviews", c.customerReviews);
router.get("/wallet", c.customerWallet);
router.get("/wallet/transactions", c.customerWalletTransactions);
/**
 * @swagger
 * /api/v1/customer/wallet/redeem:
 *   post:
 *     summary: Redeem wallet funds against an eligible booking
 *     description: The requested amount is only an upper bound. The server applies wallet balance, transaction, daily and monthly limits, minimums, and booking percentage rules.
 *     tags: [Customer]
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [amount, bookingId]
 *             properties:
 *               amount: { type: number, exclusiveMinimum: 0 }
 *               bookingId: { type: string, format: uuid }
 *     responses:
 *       200: { description: Redeemed amount and remaining wallet balance }
 *       400: { description: Invalid redemption input }
 *       409: { description: Redemption disabled, ineligible booking, insufficient balance, or a configured limit is exceeded }
 */
router.post("/wallet/redeem", walletRedemptionRateLimiter, validate({ body: customerWalletRedeemSchema }), c.redeemCustomerWallet);
/**
 * @swagger
 * /api/v1/customer/wallet/redemptions:
 *   get:
 *     summary: List the authenticated customer's wallet redemptions
 *     tags: [Customer]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: page, schema: { type: integer, minimum: 1, default: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 100, default: 20 } }
 *     responses: { 200: { description: Paginated wallet redemption ledger } }
 */
router.get("/wallet/redemptions", validate({ query: customerWalletRedemptionHistoryQuerySchema }), c.customerWalletRedemptions);
router.get("/referral", c.customerReferral);
router.get("/referral/history", c.customerReferral);
router.post("/referral", c.createCustomerReferral);
router.post("/referral/validate", validate({ body: referralCodeInputSchema }), c.validateCustomerReferral);
router.post("/referral/apply", c.applyCustomerReferral);
/**
 * @swagger
 * /api/v1/customer/referrals/generate:
 *   post:
 *     summary: Generate or retrieve the authenticated customer's referral code
 *     tags: [Customer]
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       201: { description: Referral code, share URL, campaign rewards, and currency }
 *       401: { description: Authentication required }
 */
router.post("/referrals/generate", c.createCustomerReferral);
/**
 * @swagger
 * /api/v1/customer/referrals/summary:
 *   get:
 *     summary: Get the authenticated customer's referral dashboard
 *     tags: [Customer]
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200: { description: Referral totals, pending wallet rewards, personal code, and active campaign configuration }
 */
router.get("/referrals/summary", c.customerReferralSummary);
/**
 * @swagger
 * /api/v1/customer/referrals/history:
 *   get:
 *     summary: List the authenticated customer's referral history
 *     tags: [Customer]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: page, schema: { type: integer, minimum: 1, default: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 100, default: 20 } }
 *     responses:
 *       200: { description: Paginated private referral history and wallet transaction references }
 */
router.get("/referrals/history", validate({ query: referralHistoryQuerySchema }), c.customerReferralHistory);
/**
 * @swagger
 * /api/v1/customer/referrals/apply:
 *   post:
 *     summary: Apply a referral code to the authenticated customer
 *     tags: [Customer]
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [referralCode]
 *             properties:
 *               referralCode: { type: string, pattern: '^[A-Z0-9]{8}$' }
 *     responses:
 *       200: { description: Referral relationship created; wallet rewards follow the campaign's configured eligibility condition }
 *       409: { description: Referral already used, limit reached, or reward budget exhausted }
 */
router.post("/referrals/apply", validate({ body: referralCodeInputSchema }), c.applyCustomerReferral);
router.get("/advertisements", c.customerAdvertisements);
router.get("/addresses", c.customerAddresses);
router.post("/addresses", c.createCustomerAddress);
router.put("/addresses/:id", c.updateCustomerAddress);
router.delete("/addresses/:id", c.deleteCustomerAddress);
router.patch("/addresses/:id/default", c.defaultCustomerAddress);
/**
 * @swagger
 * /api/v1/customer/me:
 *   get:
 *     summary: Get customer profile and onboarding status
 *     tags: [Customer]
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200:
 *         description: >-
 *           Customer profile, primaryAddress, passwordConfigured, profileCompleted,
 *           missingFields, and profileCompletedAt. No password hash is returned.
 *       401: { description: Unauthorized }
 *       403: { description: Forbidden }
 */
router.get("/me", requirePermission("customer.profile.view"), c.me);
/**
 * @swagger
 * /api/v1/customer/me:
 *   put:
 *     summary: Update the authenticated customer's profile
 *     tags: [Customer]
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               firstName: { type: string, minLength: 2, maxLength: 50 }
 *               lastName: { type: string, nullable: true }
 *               gender:
 *                 type: string
 *                 nullable: true
 *                 enum: [MALE, FEMALE, OTHER, PREFER_NOT_TO_SAY]
 *               dob: { type: string, format: date, nullable: true }
 *     responses:
 *       200: { description: Updated customer profile including gender }
 *       400: { description: Invalid gender or profile data }
 */
router.put("/me", requirePermission("customer.profile.update"), c.updateMe);
router.get("/me/permissions", c.permissions);
router.get("/me/menu", c.menu);
router.get("/salons", c.salons);
router.get("/branches", c.branches);
router.get("/services", requirePermission("customer.services.view"), c.services);
router.get("/products", requirePermission("customer.products.view"), c.products);
/**
 * @swagger
 * /api/v1/customer/bookings:
 *   get:
 *     summary: List the authenticated customer's bookings and personal reviews
 *     tags: [Customer]
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200:
 *         description: Booking list with the current customer's published review for each booking, or null when not reviewed.
 *         content:
 *           application/json:
 *             example:
 *               success: true
 *               data:
 *                 - id: "BOOKING_ID"
 *                   status: "DONE"
 *                   customer:
 *                     id: "CUSTOMER_ID"
 *                     name: "Rahul Sharma"
 *                     firstName: "Rahul"
 *                     lastName: "Sharma"
 *                     phone: "9876543210"
 *                     email: "rahul@example.com"
 *                   review: { id: "REVIEW_ID", rating: 5, comment: "Excellent service!", createdAt: "2026-12-01T10:00:00.000Z" }
 *       401: { description: Authentication required }
 *       500: { description: Unable to load customer bookings }
 */
router.get("/bookings", requirePermission("customer.bookings.view"), c.bookings);
/**
 * @swagger
 * /api/v1/customer/bookings/billing-preview:
 *   post:
 *     summary: Preview customer booking billing and authoritative GST totals
 *     tags: [Customer]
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
 *               branchId: { type: string, format: uuid, nullable: true }
 *               couponCode: { type: string }
 *               items:
 *                 type: array
 *                 minItems: 1
 *                 items:
 *                   type: object
 *                   properties:
 *                     serviceId: { type: string, format: uuid }
 *                     comboId: { type: string, format: uuid }
 *                     quantity: { type: integer, minimum: 1 }
 *     responses:
 *       200:
 *         description: Billing preview
 *         content:
 *           application/json:
 *             example:
 *               success: true
 *               data:
 *                 gst:
 *                   enabled: true
 *                   gstPercentage: 5
 *                   gstType: CGST_SGST
 *                   taxableAmount: 1000
 *                   cgstAmount: 25
 *                   sgstAmount: 25
 *                   totalGstAmount: 50
 *                 billing:
 *                   subtotal: 1000
 *                   couponDiscount: 0
 *                   gstAmount: 50
 *                   grandTotal: 1050
 *                   finalPayableAmount: 1050
 *       400: { description: Invalid salon, branch, items, or coupon }
 *       401: { description: Authentication required }
 */
router.post("/bookings/billing-preview", requirePermission("customer.bookings.view"), c.bookingBillingPreview);
/**
 * @swagger
 * /api/v1/customer/bookings:
 *   post:
 *     summary: Create a booking from the customer app
 *     description: Booking medium and customer identity are assigned server-side. Payment amounts submitted by clients are ignored; all pricing is recalculated from salon services, coupon eligibility, and GST configuration.
 *     tags: [Customer]
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           example:
 *             salonId: "SALON_UUID"
 *             bookingDate: "2026-12-02T15:00:00.000Z"
 *             items: [{ serviceId: "SERVICE_UUID", quantity: 1 }]
 *             couponCode: "SAVE10"
 *           schema:
 *             type: object
 *             required: [salonId, bookingDate, items]
 *             properties:
 *               salonId: { type: string, format: uuid }
 *               branchId: { type: string, format: uuid, nullable: true }
 *               bookingDate: { type: string, format: date-time }
 *               items: { type: array, items: { type: object, properties: { serviceId: { type: string, format: uuid }, comboId: { type: string, format: uuid }, quantity: { type: integer, minimum: 1 } } } }
 *               couponCode: { type: string }
 *     responses:
 *       201:
 *         description: Booking created with authoritative pricing and payment totals.
 *         content:
 *           application/json:
 *             example:
 *               success: true
 *               data:
 *                 bookingId: "BOOKING_UUID"
 *                 subtotal: 1000
 *                 discount: 100
 *                 gstAmount: 162
 *                 finalAmount: 1062
 *                 totalPaid: 0
 *                 walletPaid: 0
 *                 razorpayPaid: 0
 *                 remainingAmount: 1062
 *                 paymentStatus: "PENDING"
 *       400: { description: Invalid booking input, coupon, or past booking time }
 *       401: { description: Authentication required }
 *       403: { description: Customer is not authorized to create a booking }
 *       404: { description: Salon or service not found }
 *       500: { description: Unable to create the booking }
 *     x-note: A client-supplied payment object is ignored and cannot mark the booking as paid.
 */
router.post("/bookings", requirePermission("customer.bookings.create"), validate({ body: customerBookingCreateSchema }), c.createBooking);
/**
 * @swagger
 * /api/v1/customer/bookings/{id}/payments:
 *   post:
 *     summary: Initiate payment for the authenticated customer's booking
 *     description: Calculates the outstanding balance server-side and optionally applies available ZippCash before creating or reusing a Razorpay order.
 *     tags: [Customer]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           example: { useWallet: true }
 *           schema:
 *             type: object
 *             properties: { useWallet: { type: boolean, default: false } }
 *     responses:
 *       200:
 *         description: Payment and booking balance, wallet deduction, and Razorpay checkout details.
 *         content:
 *           application/json:
 *             example:
 *               success: true
 *               data:
 *                 bookingId: "BOOKING_UUID"
 *                 finalAmount: 1062
 *                 totalPaid: 300
 *                 walletDeducted: 300
 *                 walletPaid: 300
 *                 razorpayPaid: 0
 *                 remainingAmount: 762
 *                 paymentStatus: "PARTIALLY_PAID"
 *                 checkout: { keyId: "rzp_test_xxxxx", orderId: "order_xxxxx", amount: 76200, currency: "INR" }
 *       400: { description: Invalid payment request }
 *       401: { description: Authentication required }
 *       403: { description: Forbidden }
 *       404: { description: Booking not found or not owned by the customer }
 *       409: { description: Booking cancelled, fully paid, or wallet balance changed concurrently }
 *       502: { description: Razorpay order creation failed; the wallet deduction is rolled back }
 */
router.post("/bookings/:id/payments", requirePermission("customer.bookings.view"), validate({ params: uuidParam(), body: customerBookingPaymentInitiateSchema }), c.initiateBookingPayment);
/**
 * @swagger
 * /api/v1/customer/bookings/{id}/payments/verify:
 *   post:
 *     summary: Verify Razorpay payment for the authenticated customer's booking
 *     tags: [Customer]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           example: { razorpayOrderId: "order_xxxxx", razorpayPaymentId: "pay_xxxxx", razorpaySignature: "64-character-hex-signature" }
 *           schema:
 *             type: object
 *             required: [razorpayOrderId, razorpayPaymentId, razorpaySignature]
 *             properties:
 *               razorpayOrderId: { type: string }
 *               razorpayPaymentId: { type: string }
 *               razorpaySignature: { type: string, pattern: "^[a-fA-F0-9]{64}$" }
 *     responses:
 *       200:
 *         description: Verified payment and latest booking payment totals.
 *         content:
 *           application/json:
 *             example:
 *               success: true
 *               data:
 *                 payment: { id: "PAYMENT_UUID", method: "RAZORPAY", status: "COMPLETED", transactionId: "pay_xxxxx", amount: 762 }
 *                 booking: { id: "BOOKING_UUID", finalAmount: 1062, totalPaid: 1062, remainingAmount: 0, paymentStatus: "COMPLETED", status: "CONFIRMED" }
 *       400: { description: Invalid or mismatched Razorpay signature }
 *       401: { description: Authentication required }
 *       403: { description: Forbidden }
 *       404: { description: Booking or payment not found }
 *       409: { description: Booking is cancelled }
 *       500: { description: Unable to verify Razorpay payment }
 */
router.post("/bookings/:id/payments/verify", requirePermission("customer.bookings.view"), validate({ params: uuidParam(), body: customerBookingPaymentVerifySchema }), c.verifyBookingPayment);
/**
 * @swagger
 * /api/v1/customer/bookings/{id}/cancel:
 *   post:
 *     summary: Cancel the authenticated customer's booking
 *     description: Cancellation reason is optional and is saved without replacing existing booking notes. Completed Razorpay payments are refunded to the original source; wallet payments are returned to ZippCash.
 *     tags: [Customer]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           example: { reason: "Change of plans" }
 *           schema:
 *             type: object
 *             properties: { reason: { type: string, minLength: 1, maxLength: 500 } }
 *     responses:
 *       200:
 *         description: Booking cancelled with refund destination and status details.
 *         content:
 *           application/json:
 *             example:
 *               success: true
 *               data:
 *                 status: "CANCELLED"
 *                 refundStatus: "PENDING"
 *                 refundExpectedBusinessDays: "5-7"
 *                 refunds: [{ method: "RAZORPAY", destination: "Original payment source", amount: 700, status: "PENDING" }, { method: "WALLET", destination: "ZippCash", amount: 300, status: "PROCESSED" }]
 *       400: { description: Invalid cancellation reason }
 *       401: { description: Authentication required }
 *       403: { description: Customer is not authorized to cancel this booking }
 *       404: { description: Booking not found or not owned by the customer }
 *       409: { description: Booking cannot be cancelled in its current state }
 *       500: { description: Unable to cancel booking }
 */
router.post("/bookings/:id/cancel", requirePermission("customer.bookings.cancel"), validate({ params: uuidParam(), body: customerBookingCancellationSchema }), c.cancelBooking);
export default router;
