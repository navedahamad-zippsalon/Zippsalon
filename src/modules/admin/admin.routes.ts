import { Router } from "express";
import { adminCreateSalon, getAllSalons, getSalonById, updateSalon, deleteSalon, exportSalons, adminCustomers, exportCustomers, adminBookings, exportBookings, adminServices, exportServices, importDemoData } from "./admin.controller";
import { authenticate, authorizeRoles } from "../../common/middleware/auth.middleware";
import { requireAnyPermissionOrRoles, requirePermission, requirePermissionOrRoles } from "../../common/middleware/permission.middleware";
import { APP_CONSTANTS } from "../../common/constants/app.constants";
import { feedAdminRouter } from "../feed/feed.routes";
import { validate } from "../../common/middleware/validate.middleware";
import { adminCreateSalonSchema, adminSalonFilterQuerySchema, adminBooleanStatusListQuerySchema, adminBookingListQuerySchema } from "../../validators/admin";
import { updateSalonSchema } from "../../validators/salons";
import { uuidParam } from "../../validators/common";
import * as commerce from "../customer/customer-commerce.service";
import { advertisementQuerySchema, advertisementSchema, advertisementStatusSchema, reorderAdvertisementsSchema, updateAdvertisementSchema } from "../../validators/advertisements";
import { registerUserManagementRoutes } from "../user-management/user-management.routes";
import { getGlobalSlotConfiguration, updateGlobalSlotConfiguration } from "./slot-configuration.service";
import { globalSlotConfigurationSchema } from "../../validators/global-slot-configuration";
import {
  couponIdParamsSchema,
  couponListQuerySchema,
  couponManagementSchema,
  couponStatusSchema,
  adminCouponUsageQuerySchema,
} from "../customer/customer-commerce.validation";
import * as referrals from "../customer/referral.service";
import * as referralManagement from "./referral-management.service";
import {
  referralSettingsSchema,
  referralWalletQuerySchema,
  walletAdjustmentSchema,
  walletRedemptionHistoryQuerySchema,
  walletTransactionHistoryQuerySchema,
} from "./referral-management.validation";
import {
  adminReferralQuerySchema,
  referralCampaignListQuerySchema,
  referralCampaignSchema,
  referralCampaignStatusSchema,
  referralCustomerQuerySchema,
  referralWalletTransactionsQuerySchema,
  rejectReferralSchema,
} from "../customer/referral.validation";

const router = Router();
const adminCouponAccess = (...permissions: string[]) => [
    authenticate,
    authorizeRoles("ADMIN", "SUPER_ADMIN"),
    requireAnyPermissionOrRoles(permissions),
];
const referralAdminAccess = (permission: string) => [
  authenticate,
  authorizeRoles("ADMIN", "SUPER_ADMIN"),
  requirePermission(permission),
];
registerUserManagementRoutes(router, "ADMIN", "/users");
router.get("/slot-configuration", authenticate, authorizeRoles("SUPER_ADMIN"), async (_req: any, res, next) => {
    try {
        res.json({ success: true, data: await getGlobalSlotConfiguration() });
    } catch (error) {
        next(error);
    }
});
router.patch("/slot-configuration", authenticate, authorizeRoles("SUPER_ADMIN"), validate({ body: globalSlotConfigurationSchema }), async (req: any, res, next) => {
    try {
        res.json({
            success: true,
            message: "Global slot configuration updated successfully.",
            data: await updateGlobalSlotConfiguration(req.body, req.user.userId),
        });
    } catch (error) {
        next(error);
    }
});
/** @swagger
 * /api/v1/admin/coupons:
 *   get: { summary: List admin coupons, tags: [Admin], security: [{ bearerAuth: [] }], responses: { 200: { description: Coupon list } } }
 *   post: { summary: Create an admin coupon, tags: [Admin], security: [{ bearerAuth: [] }], requestBody: { required: true, content: { application/json: { schema: { $ref: '#/components/schemas/CouponManagementInput' } } } }, responses: { 201: { description: Coupon created } } }
 * /api/v1/admin/coupons/{id}:
 *   get: { summary: Get an admin coupon, tags: [Admin], security: [{ bearerAuth: [] }], parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }], responses: { 200: { description: Coupon details } } }
 *   put: { summary: Update an admin coupon, tags: [Admin], security: [{ bearerAuth: [] }], parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }], requestBody: { required: true, content: { application/json: { schema: { $ref: '#/components/schemas/CouponManagementInput' } } } }, responses: { 200: { description: Coupon updated } } }
 *   delete: { summary: Archive an admin coupon, tags: [Admin], security: [{ bearerAuth: [] }], parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }], responses: { 200: { description: Coupon archived } } }
 * /api/v1/admin/coupons/{id}/status:
 *   patch: { summary: Activate or deactivate an admin coupon, tags: [Admin], security: [{ bearerAuth: [] }], parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }], responses: { 200: { description: Coupon status updated } } }
 * /api/v1/admin/coupons/{id}/usage:
 *   get:
 *     summary: Get paginated coupon redemption history and discount totals
 *     tags: [Admin]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *       - { in: query, name: from, schema: { type: string, format: date-time } }
 *       - { in: query, name: to, schema: { type: string, format: date-time } }
 *       - { in: query, name: page, schema: { type: integer, minimum: 1, default: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 100, default: 20 } }
 *     responses:
 *       200: { description: Paginated coupon usage with booking/invoice references and summary totals }
 *       403: { description: Coupon view permission required }
 *       404: { description: Coupon not found }
 * /api/v1/admin/coupons/{id}/customers:
 *   get:
 *     summary: Get paginated customer-wise coupon usage
 *     tags: [Admin]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *       - { in: query, name: from, schema: { type: string, format: date-time } }
 *       - { in: query, name: to, schema: { type: string, format: date-time } }
 *       - { in: query, name: page, schema: { type: integer, minimum: 1, default: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 100, default: 20 } }
 *     responses:
 *       200: { description: Customer-wise coupon redemption count and discount amount }
 *       403: { description: Coupon view permission required }
 *       404: { description: Coupon not found }
 * /api/v1/admin/advertisements:
 *   get: { summary: List admin advertisements, tags: [Admin], security: [{ bearerAuth: [] }], responses: { 200: { description: Advertisement list } } }
 *   post:
 *     summary: Create an advertisement
 *     description: Calendar durations are calculated in UTC; month/year arithmetic clamps to the target month's last day (for example, January 31 plus one month becomes February 28 or 29).
 *     tags: [Admin]
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               targetingMode: { type: string, enum: [ALL, PINCODE], default: ALL }
 *               pincodes: { type: array, items: { type: string, pattern: '^[0-9]{6}$' } }
 *               durationValue: { type: integer, minimum: 1 }
 *               durationUnit: { type: string, enum: [DAYS, MONTHS, YEARS] }
 *               startAt: { type: string, format: date-time }
 *     responses: { 201: { description: Advertisement created } }
 * /api/v1/admin/advertisements/{id}:
 *   put: { summary: Update an advertisement (including pincode targeting and duration), tags: [Admin], security: [{ bearerAuth: [] }], parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }], responses: { 200: { description: Advertisement updated } } }
 *   delete: { summary: Archive an advertisement, tags: [Admin], security: [{ bearerAuth: [] }], parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }], responses: { 200: { description: Advertisement archived } } }
 * /api/v1/admin/advertisements/{id}/status:
 *   patch: { summary: Change advertisement status, tags: [Admin], security: [{ bearerAuth: [] }], parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }], responses: { 200: { description: Advertisement status updated } } }
 */
router.get("/coupons", ...adminCouponAccess("coupons.view", "coupons.manage"), validate({ query: couponListQuerySchema }), async (req: any, res, next) => { try { res.json({ success: true, data: await commerce.listOwnedCoupons(undefined, "ADMIN", req.query) }); } catch (e) { next(e); } });
router.post("/coupons", ...adminCouponAccess("coupons.create", "coupons.manage"), validate({ body: couponManagementSchema }), async (req: any, res, next) => { try { res.status(201).json({ success: true, data: await commerce.saveCoupon(req.user.userId, "ADMIN", req.body) }); } catch (e) { next(e); } });
router.get("/coupons/:id", ...adminCouponAccess("coupons.view", "coupons.manage"), validate({ params: couponIdParamsSchema }), async (req: any, res, next) => { try { res.json({ success: true, data: await commerce.getOwnedCoupon(undefined, String(req.params.id), "ADMIN") }); } catch (e) { next(e); } });
router.put("/coupons/:id", ...adminCouponAccess("coupons.update", "coupons.manage"), validate({ params: couponIdParamsSchema, body: couponManagementSchema }), async (req: any, res, next) => { try { res.json({ success: true, data: await commerce.saveCoupon(req.user.userId, "ADMIN", req.body, String(req.params.id)) }); } catch (e) { next(e); } });
router.patch("/coupons/:id/status", ...adminCouponAccess("coupons.status", "coupons.manage"), validate({ params: couponIdParamsSchema, body: couponStatusSchema }), async (req: any, res, next) => { try { const isActive = req.body.isActive ?? req.body.status === "ACTIVE"; res.json({ success: true, data: await commerce.setCouponStatus(req.user.userId, String(req.params.id), isActive, "ADMIN") }); } catch (e) { next(e); } });
router.delete("/coupons/:id", ...adminCouponAccess("coupons.delete", "coupons.manage"), validate({ params: couponIdParamsSchema }), async (req: any, res, next) => { try { res.json({ success: true, data: await commerce.deleteCoupon(req.user.userId, String(req.params.id), "ADMIN") }); } catch (e) { next(e); } });
router.get("/coupons/:id/usage", ...adminCouponAccess("coupons.view", "coupons.manage"), validate({ params: couponIdParamsSchema, query: adminCouponUsageQuerySchema }), async (req: any, res, next) => {
    try { res.json({ success: true, data: await commerce.listCouponUsage(undefined, String(req.params.id), "ADMIN", req.query) }); } catch (e) { next(e); }
});
router.get("/coupons/:id/customers", ...adminCouponAccess("coupons.view", "coupons.manage"), validate({ params: couponIdParamsSchema, query: adminCouponUsageQuerySchema }), async (req: any, res, next) => {
    try { res.json({ success: true, data: await commerce.listCouponCustomers(undefined, String(req.params.id), "ADMIN", req.query) }); } catch (e) { next(e); }
});
/**
 * @swagger
 * /api/v1/admin/referral-campaigns:
 *   get:
 *     summary: List customer referral campaigns
 *     tags: [Admin]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: page, schema: { type: integer, minimum: 1, default: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 100, default: 20 } }
 *     responses:
 *       200: { description: Campaign configurations, statuses, budget usage, and pagination }
 *   post:
 *     summary: Create a customer referral campaign
 *     tags: [Admin]
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name, referredCustomerRewardAmount, referrerRewardAmount]
 *             properties:
 *               name: { type: string }
 *               description: { type: string, nullable: true }
 *               referredCustomerRewardAmount: { type: number, minimum: 0, default: 25 }
 *               referrerRewardAmount: { type: number, minimum: 0, default: 0 }
 *               currency: { type: string, enum: [INR], default: INR }
 *               isActive: { type: boolean, default: false }
 *               startAt: { type: string, format: date-time, nullable: true }
 *               endAt: { type: string, format: date-time, nullable: true }
 *               eligibilityCondition: { type: string, enum: [REGISTRATION_OTP, FIRST_BOOKING, FIRST_COMPLETED_PAID_BOOKING] }
 *               minimumQualifyingAmount: { type: number, minimum: 0 }
 *               maximumReferralsPerCustomer: { type: integer, minimum: 1, nullable: true }
 *               maximumRewardBudget: { type: number, exclusiveMinimum: 0, nullable: true }
 *               perCustomerRewardLimit: { type: number, exclusiveMinimum: 0, nullable: true }
 *               termsAndConditions: { type: string, nullable: true }
 *     responses:
 *       201: { description: Campaign created }
 *       400: { description: Invalid campaign configuration }
 *       401: { description: Authentication required }
 *       403: { description: Admin role required }
 * /api/v1/admin/referral-campaigns/{id}:
 *   get:
 *     summary: Get a customer referral campaign
 *     tags: [Admin]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }]
 *     responses: { 200: { description: Campaign details }, 404: { description: Campaign not found } }
 *   put:
 *     summary: Replace customer referral campaign configuration
 *     tags: [Admin]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }]
 *     requestBody: { required: true, content: { application/json: { schema: { type: object, required: [name, referredCustomerRewardAmount, referrerRewardAmount], properties: { name: { type: string }, referredCustomerRewardAmount: { type: number, minimum: 0 }, referrerRewardAmount: { type: number, minimum: 0 }, isActive: { type: boolean }, eligibilityCondition: { type: string, enum: [REGISTRATION_OTP, FIRST_BOOKING, FIRST_COMPLETED_PAID_BOOKING] }, maximumRewardBudget: { type: number, nullable: true }, maximumReferralsPerCustomer: { type: integer, nullable: true } } } } } }
 *     responses: { 200: { description: Campaign updated; previously accepted referral rewards remain unchanged }, 400: { description: Invalid configuration }, 409: { description: Budget is below rewards already reserved } }
 *   delete:
 *     summary: Archive a customer referral campaign without deleting its history
 *     tags: [Admin]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }]
 *     responses: { 200: { description: Campaign archived }, 404: { description: Campaign not found } }
 * /api/v1/admin/referral-campaigns/{id}/status:
 *   patch:
 *     summary: Activate or deactivate a customer referral campaign
 *     tags: [Admin]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }]
 *     requestBody: { required: true, content: { application/json: { schema: { type: object, properties: { isActive: { type: boolean }, status: { type: string, enum: [ACTIVE, INACTIVE] } } } } } }
 *     responses: { 200: { description: Campaign status updated }, 409: { description: Reward budget exhausted } }
 * /api/v1/admin/referrals:
 *   get:
 *     summary: List and filter all customer referrals
 *     tags: [Admin]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: referralCode, schema: { type: string } }
 *       - { in: query, name: referrerCustomerId, schema: { type: string, format: uuid } }
 *       - { in: query, name: referredCustomerId, schema: { type: string, format: uuid } }
 *       - { in: query, name: mobile, schema: { type: string } }
 *       - { in: query, name: campaignId, schema: { type: string, format: uuid } }
 *       - { in: query, name: status, schema: { type: string, enum: [PENDING, QUALIFIED, REWARDED, EXPIRED, CANCELLED] } }
 *       - { in: query, name: rewardStatus, schema: { type: string, enum: [PENDING, PAID, CANCELLED] } }
 *       - { in: query, name: startAt, schema: { type: string, format: date-time } }
 *       - { in: query, name: endAt, schema: { type: string, format: date-time } }
 *     responses: { 200: { description: Paginated referral records and both customer reward statuses } }
 * /api/v1/admin/referrals/summary:
 *   get:
 *     summary: Get filtered referral summary statistics
 *     tags: [Admin]
 *     security: [{ bearerAuth: [] }]
 *     responses: { 200: { description: Referral counts and reward totals for the requested period } }
 * /api/v1/admin/referrals/export:
 *   get:
 *     summary: Export filtered customer referral history as CSV
 *     tags: [Admin]
 *     security: [{ bearerAuth: [] }]
 *     responses: { 200: { description: UTF-8 CSV referral export, content: { text/csv: {} } } }
 * /api/v1/admin/referrals/{id}:
 *   get:
 *     summary: Get referral and wallet reward transaction details
 *     tags: [Admin]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }]
 *     responses: { 200: { description: Referral detail }, 404: { description: Referral not found } }
 * /api/v1/admin/referrals/{id}/reject:
 *   post:
 *     summary: Reject a pending referral and record the admin reason
 *     tags: [Admin]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string, format: uuid } }]
 *     requestBody: { required: true, content: { application/json: { schema: { type: object, required: [reason], properties: { reason: { type: string, minLength: 3, maxLength: 500 } } } } } }
 *     responses: { 200: { description: Referral rejected }, 409: { description: Referral is no longer pending } }
 * /api/v1/admin/referral-reports:
 *   get:
 *     summary: Get customer referral performance, liability, and reward reports
 *     tags: [Admin]
 *     security: [{ bearerAuth: [] }]
 *     responses: { 200: { description: Campaign, referrer, referred-customer, status, liability, pending reward, and credited wallet summaries } }
 * /api/v1/admin/referral-customers:
 *   get:
 *     summary: List customers who have referral codes or referral activity
 *     tags: [Admin]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: search, schema: { type: string } }
 *       - { in: query, name: page, schema: { type: integer, minimum: 1, default: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 100, default: 20 } }
 *     responses: { 200: { description: Paginated referral customer records } }
 * /api/v1/admin/referral-wallet-transactions:
 *   get:
 *     summary: List wallet ledger transactions created by customer referrals
 *     tags: [Admin]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: customerId, schema: { type: string, format: uuid } }
 *       - { in: query, name: campaignId, schema: { type: string, format: uuid } }
 *       - { in: query, name: status, schema: { type: string, enum: [PENDING, COMPLETED, FAILED, REVERSED] } }
 *     responses: { 200: { description: Paginated referral wallet ledger entries } }
 */
router.get("/referral-campaigns", ...referralAdminAccess("referral.view"), validate({ query: referralCampaignListQuerySchema }), async (req: any, res, next) => {
  try { res.json({ success: true, data: await referrals.listReferralCampaigns(req.user.userId, req.query.page, req.query.limit) }); } catch (e) { next(e); }
});
router.post("/referral-campaigns", ...referralAdminAccess("referral.create"), validate({ body: referralCampaignSchema }), async (req: any, res, next) => {
  try {
    const messageKey = "referral.campaign_created";
    res.status(201).json({ success: true, message: req.t(messageKey), messageKey, data: await referrals.createReferralCampaign(req.user.userId, req.body) });
  } catch (e) { next(e); }
});
router.get("/referral-campaigns/:id", ...referralAdminAccess("referral.view"), validate({ params: uuidParam("id") }), async (req: any, res, next) => {
  try { res.json({ success: true, data: await referrals.getReferralCampaign(req.user.userId, String(req.params.id)) }); } catch (e) { next(e); }
});
router.put("/referral-campaigns/:id", ...referralAdminAccess("referral.edit"), validate({ params: uuidParam("id"), body: referralCampaignSchema }), async (req: any, res, next) => {
  try {
    const messageKey = "referral.campaign_updated";
    res.json({ success: true, message: req.t(messageKey), messageKey, data: await referrals.updateReferralCampaign(req.user.userId, String(req.params.id), req.body) });
  } catch (e) { next(e); }
});
router.patch("/referral-campaigns/:id/status", ...referralAdminAccess("referral.manage_campaign"), validate({ params: uuidParam("id"), body: referralCampaignStatusSchema }), async (req: any, res, next) => {
  try {
    const isActive = req.body.isActive ?? req.body.status === "ACTIVE";
    const messageKey = "referral.campaign_status_updated";
    res.json({ success: true, message: req.t(messageKey), messageKey, data: await referrals.setReferralCampaignStatus(req.user.userId, String(req.params.id), isActive) });
  } catch (e) { next(e); }
});
router.delete("/referral-campaigns/:id", ...referralAdminAccess("referral.delete"), validate({ params: uuidParam("id") }), async (req: any, res, next) => {
  try { res.json({ success: true, data: await referrals.deleteReferralCampaign(req.user.userId, String(req.params.id)) }); } catch (e) { next(e); }
});
router.get("/referrals", ...referralAdminAccess("referral.view"), validate({ query: adminReferralQuerySchema }), async (req: any, res, next) => {
  try { res.json({ success: true, data: await referrals.listAdminReferrals(req.user.userId, req.query) }); } catch (e) { next(e); }
});
router.get("/referrals/summary", ...referralAdminAccess("referral.view_reports"), validate({ query: adminReferralQuerySchema }), async (req: any, res, next) => {
  try { res.json({ success: true, data: await referralManagement.referralManagementSummary(req.user.userId, req.query) }); } catch (e) { next(e); }
});
router.get("/referrals/export", ...referralAdminAccess("referral.view"), validate({ query: adminReferralQuerySchema }), async (req: any, res, next) => {
  try {
    const csv = await referralManagement.exportAdminReferrals(req.user.userId, req.query);
    res.type("text/csv").attachment("referrals.csv").send(csv);
  } catch (e) { next(e); }
});
router.get("/referrals/:id", ...referralAdminAccess("referral.view"), validate({ params: uuidParam("id") }), async (req: any, res, next) => {
  try { res.json({ success: true, data: await referrals.getAdminReferral(req.user.userId, String(req.params.id)) }); } catch (e) { next(e); }
});
router.post("/referrals/:id/reject", ...referralAdminAccess("referral.manage_rewards"), validate({ params: uuidParam("id"), body: rejectReferralSchema }), async (req: any, res, next) => {
  try {
    const messageKey = "referral.rejected";
    res.json({ success: true, message: req.t(messageKey), messageKey, data: await referrals.cancelReferralRedemption(req.user.userId, String(req.params.id), req.body.reason) });
  } catch (e) { next(e); }
});
router.get("/referral-reports", ...referralAdminAccess("referral.view_reports"), validate({ query: adminReferralQuerySchema }), async (req: any, res, next) => {
  try { res.json({ success: true, data: await referralManagement.referralManagementSummary(req.user.userId, req.query) }); } catch (e) { next(e); }
});
router.get("/referral-customers", ...referralAdminAccess("referral.view"), validate({ query: referralCustomerQuerySchema }), async (req: any, res, next) => {
  try { res.json({ success: true, data: await referrals.referralCustomers(req.user.userId, req.query.page, req.query.limit, req.query.search) }); } catch (e) { next(e); }
});
router.get("/referral-wallet-transactions", ...referralAdminAccess("referral.manage_wallet"), validate({ query: referralWalletTransactionsQuerySchema }), async (req: any, res, next) => {
  try { res.json({ success: true, data: await referrals.referralWalletTransactions(req.user.userId, req.query) }); } catch (e) { next(e); }
});
/**
 * @swagger
 * /api/v1/admin/referral-settings:
 *   get:
 *     summary: Get referral rewards and wallet redemption rules
 *     tags: [Admin]
 *     security: [{ bearerAuth: [] }]
 *     responses: { 200: { description: Current configuration; monetary values are numeric and default to zero where absent } }
 *   put:
 *     summary: Update referral rewards and wallet redemption rules
 *     tags: [Admin]
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [walletRedemptionEnabled, minimumRedemptionAmount, maximumRedemptionPerTransaction, maximumDailyRedemption, maximumMonthlyRedemption, maximumWalletUsagePercentage, minimumOrderAmount, eligibleTransactionTypes, referralRewardEnabled, referredCustomerReward, referrerReward, rewardEligibilityCondition]
 *             properties:
 *               walletRedemptionEnabled: { type: boolean }
 *               minimumRedemptionAmount: { type: number, minimum: 0.01 }
 *               maximumRedemptionPerTransaction: { type: number, minimum: 0.01 }
 *               maximumDailyRedemption: { type: number, minimum: 0.01 }
 *               maximumMonthlyRedemption: { type: number, minimum: 0.01 }
 *               maximumWalletUsagePercentage: { type: number, minimum: 0, maximum: 100 }
 *               minimumOrderAmount: { type: number, minimum: 0 }
 *               eligibleTransactionTypes: { type: array, items: { type: string, enum: [BOOKING] } }
 *               referralRewardEnabled: { type: boolean }
 *               referredCustomerReward: { type: number, minimum: 0 }
 *               referrerReward: { type: number, minimum: 0 }
 *               rewardEligibilityCondition: { type: string, enum: [REGISTRATION_OTP, FIRST_BOOKING, FIRST_COMPLETED_PAID_BOOKING] }
 *     responses: { 200: { description: Configuration updated }, 400: { description: Invalid limits } }
 * /api/v1/admin/referral-wallets:
 *   get:
 *     summary: List customer wallets and referral reward totals
 *     tags: [Admin]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: query, name: search, schema: { type: string } }, { in: query, name: page, schema: { type: integer } }, { in: query, name: limit, schema: { type: integer } }]
 *     responses: { 200: { description: Wallets with zero-safe balances, referral credits and pagination } }
 * /api/v1/admin/referral-wallets/{customerId}:
 *   get:
 *     summary: Get one customer's wallet and reward totals
 *     tags: [Admin]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: customerId, required: true, schema: { type: string, format: uuid } }]
 *     responses: { 200: { description: Customer wallet details }, 404: { description: Customer not found } }
 * /api/v1/admin/referral-wallets/{customerId}/transactions:
 *   get:
 *     summary: Get a customer's wallet ledger
 *     tags: [Admin]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: customerId, required: true, schema: { type: string, format: uuid } }]
 *     responses: { 200: { description: Paginated wallet ledger; monetary values are numeric } }
 * /api/v1/admin/referral-wallets/{customerId}/adjustment:
 *   post:
 *     summary: Create an audited wallet credit or debit adjustment
 *     tags: [Admin]
 *     security: [{ bearerAuth: [] }]
 *     requestBody: { required: true, content: { application/json: { schema: { type: object, required: [direction, amount, reason], properties: { direction: { type: string, enum: [CREDIT, DEBIT] }, amount: { type: number, exclusiveMinimum: 0 }, reason: { type: string }, adminRemarks: { type: string }, referenceId: { type: string }, idempotencyKey: { type: string } } } } } }
 *     responses: { 201: { description: Wallet transaction and audit record created }, 409: { description: Insufficient balance or reused idempotency key } }
 * /api/v1/admin/wallet-redemptions:
 *   get:
 *     summary: List wallet redemptions across customers
 *     tags: [Admin]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: query, name: customerId, schema: { type: string, format: uuid } }, { in: query, name: status, schema: { type: string } }, { in: query, name: page, schema: { type: integer } }, { in: query, name: limit, schema: { type: integer } }]
 *     responses: { 200: { description: Paginated redemptions with original and remaining balances } }
 */
router.get("/referral-settings", ...referralAdminAccess("referral.manage_redemption"), async (req: any, res, next) => {
  try { res.json({ success: true, data: await referralManagement.getReferralSettings(req.user.userId) }); } catch (e) { next(e); }
});
router.put("/referral-settings", ...referralAdminAccess("referral.manage_redemption"), validate({ body: referralSettingsSchema }), async (req: any, res, next) => {
  try {
    const messageKey = "wallet.redemption_settings_updated";
    res.json({ success: true, message: req.t(messageKey), messageKey, data: await referralManagement.updateReferralSettings(req.user.userId, req.body) });
  } catch (e) { next(e); }
});
router.get("/referral-wallets", ...referralAdminAccess("referral.manage_wallet"), validate({ query: referralWalletQuerySchema }), async (req: any, res, next) => {
  try { res.json({ success: true, data: await referralManagement.listReferralWallets(req.user.userId, req.query) }); } catch (e) { next(e); }
});
router.get("/referral-wallets/:customerId/transactions", ...referralAdminAccess("referral.manage_wallet"), validate({ params: uuidParam("customerId"), query: walletTransactionHistoryQuerySchema }), async (req: any, res, next) => {
  try { res.json({ success: true, data: await referralManagement.listReferralWalletTransactions(req.user.userId, String(req.params.customerId), req.query) }); } catch (e) { next(e); }
});
router.post("/referral-wallets/:customerId/adjustment", ...referralAdminAccess("referral.manage_wallet"), validate({ params: uuidParam("customerId"), body: walletAdjustmentSchema }), async (req: any, res, next) => {
  try {
    const result = await referralManagement.createWalletAdjustment(req.user.userId, String(req.params.customerId), req.body);
    res.status(result.idempotent ? 200 : 201).json({ success: true, message: req.t("wallet.adjustment_created"), messageKey: "wallet.adjustment_created", data: result });
  } catch (e) { next(e); }
});
router.get("/referral-wallets/:customerId", ...referralAdminAccess("referral.manage_wallet"), validate({ params: uuidParam("customerId") }), async (req: any, res, next) => {
  try { res.json({ success: true, data: await referralManagement.getReferralWallet(req.user.userId, String(req.params.customerId)) }); } catch (e) { next(e); }
});
router.get("/wallet-redemptions", ...referralAdminAccess("referral.manage_wallet"), validate({ query: walletRedemptionHistoryQuerySchema }), async (req: any, res, next) => {
  try { res.json({ success: true, data: await referralManagement.listWalletRedemptions(req.user.userId, req.query) }); } catch (e) { next(e); }
});
router.get("/advertisements", authenticate, requireAnyPermissionOrRoles(["advertisement.view"], APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN"), validate({ query: advertisementQuerySchema }), async (req: any, res, next) => { try { const result = await commerce.listOwnedAdvertisements(req.user.userId, req.query); res.json({ success: true, data: result.items, pagination: result.pagination, meta: result.pagination }); } catch (e) { next(e); } });
router.get("/advertisements/:id", authenticate, requireAnyPermissionOrRoles(["advertisement.view"], APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN"), async (req: any, res, next) => { try { res.json({ success: true, data: await commerce.getAdvertisement(String(req.params.id)) }); } catch (e) { next(e); } });
router.post("/advertisements", authenticate, requireAnyPermissionOrRoles(["advertisement.create"], APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN"), validate({ body: advertisementSchema }), async (req: any, res, next) => { try { res.status(201).json({ success: true, message: "Advertisement created successfully", data: await commerce.saveAdvertisement(req.user.userId, req.body) }); } catch (e) { next(e); } });
router.put("/advertisements/reorder", authenticate, requireAnyPermissionOrRoles(["advertisement.reorder"], APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN"), validate({ body: reorderAdvertisementsSchema }), async (req: any, res, next) => { try { res.json({ success: true, message: "Advertisements reordered successfully", data: await commerce.reorderAdvertisements(req.user.userId, req.body.items) }); } catch (e) { next(e); } });
router.put("/advertisements/:id", authenticate, requireAnyPermissionOrRoles(["advertisement.update"], APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN"), validate({ body: updateAdvertisementSchema }), async (req: any, res, next) => { try { res.json({ success: true, message: "Advertisement updated successfully", data: await commerce.saveAdvertisement(req.user.userId, req.body, String(req.params.id)) }); } catch (e) { next(e); } });
router.patch("/advertisements/:id/status", authenticate, requireAnyPermissionOrRoles(["advertisement.status"], APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN"), validate({ body: advertisementStatusSchema }), async (req: any, res, next) => { try { res.json({ success: true, message: "Advertisement status updated successfully", data: await commerce.setAdvertisementStatus(req.user.userId, String(req.params.id), req.body.status) }); } catch (e) { next(e); } });
router.delete("/advertisements/:id", authenticate, requireAnyPermissionOrRoles(["advertisement.delete"], APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN"), async (req: any, res, next) => { try { res.json({ success: true, message: "Advertisement deleted successfully", data: await commerce.deleteAdvertisement(req.user.userId, String(req.params.id)) }); } catch (e) { next(e); } });
router.use("/feed", feedAdminRouter);

/**
 * @swagger
 * tags:
 *   name: Admin
 *   description: Admin operations
 */

/**
 * @swagger
 * /api/v1/admin/salons:
 *   get:
 *     summary: Admin gets all salons paginated
 *     tags: [Admin]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *       - in: query
 *         name: search
 *         schema:
 *           type: string
 *       - in: query
 *         name: parentId
 *         schema:
 *           type: string
 *         description: Filter by Head Office ID
 *       - in: query
 *         name: filter
 *         schema:
 *           type: string
 *           enum: [only_head_offices, only_branches]
 *         description: Filter by salon type
 *       - { in: query, name: country, schema: { type: string } }
 *       - { in: query, name: state, schema: { type: string } }
 *       - { in: query, name: city, schema: { type: string } }
 *       - { in: query, name: status, schema: { type: string, enum: [ACTIVE, INACTIVE] } }
 *     responses:
 *       200:
 *         description: Success
 */
router.get("/salons", authenticate, requirePermissionOrRoles("branch.view", "ADMIN", "SUPER_ADMIN"), validate({ query: adminSalonFilterQuerySchema }), getAllSalons);
/** @swagger
 * /api/v1/admin/salons/export:
 *   get:
 *     summary: Export filtered salons as CSV
 *     tags: [Admin]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: search, schema: { type: string } }
 *       - { in: query, name: country, schema: { type: string } }
 *       - { in: query, name: state, schema: { type: string } }
 *       - { in: query, name: city, schema: { type: string } }
 *       - { in: query, name: status, schema: { type: string, enum: [ACTIVE, INACTIVE] } }
 *     responses: { 200: { description: UTF-8 CSV export, content: { text/csv: {} } } }
 */
router.get("/salons/export", authenticate, authorizeRoles(APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN"), validate({ query: adminSalonFilterQuerySchema }), exportSalons);
/**
 * @swagger
 * /api/v1/admin/customers:
 *   get:
 *     summary: Filtered Admin customer list
 *     tags: [Admin]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: search, schema: { type: string } }
 *       - { in: query, name: country, schema: { type: string } }
 *       - { in: query, name: state, schema: { type: string } }
 *       - { in: query, name: city, schema: { type: string } }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *       - { in: query, name: status, schema: { type: string } }
 *       - { in: query, name: page, schema: { type: integer } }
 *       - { in: query, name: limit, schema: { type: integer } }
 *     responses: { 200: { description: Filtered paginated customers } }
 */
router.get("/customers", authenticate, authorizeRoles(APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN"), validate({ query: adminBooleanStatusListQuerySchema }), adminCustomers);
/** @swagger
 * /api/v1/admin/customers/export:
 *   get:
 *     summary: Export filtered Admin customers as CSV
 *     tags: [Admin]
 *     security: [{ bearerAuth: [] }]
 *     responses: { 200: { description: UTF-8 CSV export, content: { text/csv: {} } } }
 */
router.get("/customers/export", authenticate, authorizeRoles(APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN"), validate({ query: adminBooleanStatusListQuerySchema }), exportCustomers);
/** @swagger
 * /api/v1/admin/bookings:
 *   get:
 *     summary: Filtered Admin booking list
 *     tags: [Admin]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: search, schema: { type: string } }
 *       - { in: query, name: country, schema: { type: string } }
 *       - { in: query, name: state, schema: { type: string } }
 *       - { in: query, name: city, schema: { type: string } }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *       - { in: query, name: vendorId, schema: { type: string, format: uuid } }
 *       - { in: query, name: status, schema: { type: string, enum: [PENDING, CONFIRMED, CHECKED_IN, IN_PROGRESS, DONE, CANCELLED, NO_SHOW] } }
 *       - { in: query, name: dateFrom, schema: { type: string, format: date-time } }
 *       - { in: query, name: dateTo, schema: { type: string, format: date-time } }
 *       - { in: query, name: page, schema: { type: integer } }
 *       - { in: query, name: limit, schema: { type: integer } }
 *     responses: { 200: { description: Filtered paginated bookings } }
 */
router.get("/bookings", authenticate, authorizeRoles(APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN"), validate({ query: adminBookingListQuerySchema }), adminBookings);
/** @swagger
 * /api/v1/admin/bookings/export:
 *   get:
 *     summary: Export bookings using the same filters as the booking list
 *     tags: [Admin]
 *     security: [{ bearerAuth: [] }]
 *     responses: { 200: { description: UTF-8 CSV export, content: { text/csv: {} } } }
 */
router.get("/bookings/export", authenticate, authorizeRoles(APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN"), validate({ query: adminBookingListQuerySchema }), exportBookings);
/** @swagger
 * /api/v1/admin/services:
 *   get:
 *     summary: Filtered Admin service list
 *     tags: [Admin]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: search, schema: { type: string } }
 *       - { in: query, name: country, schema: { type: string } }
 *       - { in: query, name: state, schema: { type: string } }
 *       - { in: query, name: city, schema: { type: string } }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *       - { in: query, name: vendorId, schema: { type: string, format: uuid } }
 *       - { in: query, name: status, schema: { type: string, enum: [ACTIVE, INACTIVE] } }
 *       - { in: query, name: page, schema: { type: integer } }
 *       - { in: query, name: limit, schema: { type: integer } }
 *     responses: { 200: { description: Filtered paginated services } }
 */
router.get("/services", authenticate, authorizeRoles(APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN", APP_CONSTANTS.ROLES.VENDOR), validate({ query: adminBooleanStatusListQuerySchema }), adminServices);
/** @swagger
 * /api/v1/admin/services/export:
 *   get:
 *     summary: Export services using the same filters as the service list
 *     tags: [Admin]
 *     security: [{ bearerAuth: [] }]
 *     responses: { 200: { description: UTF-8 CSV export, content: { text/csv: {} } } }
 */
router.get("/services/export", authenticate, authorizeRoles(APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN", APP_CONSTANTS.ROLES.VENDOR), validate({ query: adminBooleanStatusListQuerySchema }), exportServices);

/**
 * @swagger
 * /api/v1/admin/salons:
 *   post:
 *     summary: Admin creates a salon (and optionally a user)
 *     tags: [Admin]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               user:
 *                 type: object
 *                 properties:
 *                   id:
 *                     type: string
 *                     description: Optional user ID if assigning to existing user
 *                   firstName:
 *                     type: string
 *                   lastName:
 *                     type: string
 *                   email:
 *                     type: string
 *                   phone:
 *                     type: string
 *                   countryCode:
 *                     type: string
 *                   password:
 *                     type: string
 *               salon:
 *                 type: object
 *                 properties:
 *                   name:
 *                     type: string
 *                   description:
 *                     type: string
 *                   avgPrice:
 *                     type: number
 *                   avgWaitTime:
 *                     type: number
 *                   timings:
 *                     type: object
 *                   isActive:
 *                     type: boolean
 *                   contacts:
 *                     type: array
 *                     items:
 *                       type: object
 *                       properties:
 *                         phone:
 *                           type: string
 *                         countryCode:
 *                           type: string
 *                         email:
 *                           type: string
 *                         isPrimary:
 *                           type: boolean
 *                         isWhatsapp:
 *                           type: boolean
 *                   address:
 *                     type: object
 *                     properties:
 *                       line1:
 *                         type: string
 *                       line2:
 *                         type: string
 *                       city:
 *                         type: string
 *                       state:
 *                         type: string
 *                       pincode:
 *                         type: string
 *                       country:
 *                         type: string
 *     responses:
 *       200:
 *         description: Success
 *       400:
 *         description: Validation error
 *       403:
 *         description: Forbidden
 */
router.post("/salons", authenticate, authorizeRoles(APP_CONSTANTS.ROLES.ADMIN), validate({ body: adminCreateSalonSchema }), adminCreateSalon);

/**
 * @swagger
 * /api/v1/admin/salons/{id}:
 *   get:
 *     summary: Admin gets a salon by ID
 *     tags: [Admin]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Success
 *   put:
 *     summary: Admin updates a salon
 *     tags: [Admin]
 *     security:
 *       - bearerAuth: []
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
 *             properties:
 *               name:
 *                 type: string
 *               description:
 *                 type: string
 *               avgPrice:
 *                 type: number
 *               avgWaitTime:
 *                 type: number
 *               timings:
 *                 type: object
 *               isActive:
 *                 type: boolean
 *               contacts:
 *                 type: array
 *                 items:
 *                   type: object
 *               address:
 *                 type: object
 *     responses:
 *       200:
 *         description: Success
 *   delete:
 *     summary: Admin deletes a salon
 *     tags: [Admin]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Success
 */
router.get("/salons/:id", authenticate, requirePermissionOrRoles("branch.view", "ADMIN", "SUPER_ADMIN"), validate({ params: uuidParam("id") }), getSalonById);
router.put("/salons/:id", authenticate, requirePermissionOrRoles("branch.edit", "ADMIN", "SUPER_ADMIN"), validate({ params: uuidParam("id"), body: updateSalonSchema }), updateSalon);
router.delete("/salons/:id", authenticate, requirePermissionOrRoles("branch.delete", "ADMIN", "SUPER_ADMIN"), validate({ params: uuidParam("id") }), deleteSalon);

/**
 * @swagger
 * /api/v1/admin/users:
 *   get:
 *     summary: Get all users for admin dropdown
 *     tags: [Admin]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: List of users
 *       403:
 *         description: Forbidden
 */
router.post("/demo-data/import", authenticate, authorizeRoles(APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN"), importDemoData);

export default router;
