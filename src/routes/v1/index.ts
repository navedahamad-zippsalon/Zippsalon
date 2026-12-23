import { NextFunction, Request, Response, Router } from "express";
import { prisma } from "../../infrastructure/database/prisma";
import authRoutes from "../../modules/auth/auth.routes";
import { authenticate, authorizeRoles, rejectCustomerAccount } from "../../common/middleware/auth.middleware";
import salonRoutes, { branchDirectoryRouter } from "../../modules/salon/salon.routes";
import adminRoutes from "../../modules/admin/admin.routes";
import staffRoutes from "../../modules/staff/staff.routes";
import uploadRoutes from "../../modules/upload/upload.routes";
import serviceRoutes from "../../modules/service/service.routes";
import customerRoutes from "../../modules/customer/customer.routes";
import bookingRoutes from "../../modules/booking/booking.routes";
import { bookingCommissionAdminRouter, bookingFinanceAdminRouter, bookingFinanceVendorRouter, bookingVendorWalletRouter } from "../../modules/booking/booking-finance.routes";
import paymentWalletAdminRouter from "../../modules/booking/payment-wallet.routes";
import paymentWalletResourceRouter from "../../modules/booking/payment-wallet-resource.routes";
import generativeRoutes from "../../modules/generative/generative.routes";
import rbacRoutes, { accessControlRouter } from "../../modules/rbac/rbac.routes";
import userRoutes from "../../modules/user/user.routes";
import leadRoutes from "../../modules/lead/lead.routes";
import masterRoutes from "../../modules/master/master.routes";
import dashboardRoutes from "../../modules/dashboard/dashboard.routes";
import reportsRoutes from "../../modules/reports/reports.routes";
import gstRoutes, { vendorGSTSettingsRouter } from "../../modules/gst/gst.routes";
import inventoryRoutes from "../../modules/inventory/inventory.routes";
import billingRoutes from "../../modules/billing/billing.routes";
import couponManagementRoutes from "../../modules/billing/coupon-management.routes";
import feedRoutes from "../../modules/feed/feed.routes";
import vendorRoutes, { vendorDirectoryRouter } from "../../modules/vendor/vendor.routes";
import whatsappRoutes, { whatsappAdminRoutes } from "../../modules/whatsapp/whatsapp.routes";
import { subscriptionRoutes, subscriptionAdminRoutes, subscriptionPlanEntitlementRoutes } from "../../modules/subscription/subscription.routes";
import paymentGatewayRoutes, { vendorRazorpayRouter } from "../../modules/payment-gateway/razorpay.routes";
import customerAuthRoutes from "../../modules/customer-auth/customer-auth.routes";
import customerApiRoutes, { customerReferralPublicRouter } from "../../modules/customer/customer-api.routes";
import {
    requireCompletedCustomerProfile,
    requireCompletedProfileExceptOnboarding,
} from "../../modules/customer/customer-profile.middleware";
import { availability as customerAvailability } from "../../modules/customer/customer-api.controller";
import { audienceAdvertisements } from "../../modules/customer/customer-api.controller";
import deliveryConfigRoutes from "../../modules/delivery/delivery-config.routes";
import communicationConfigRoutes from "../../modules/config/communication-config.routes";
import { getUserPermissions } from "../../modules/rbac/rbac.service";
import { currentSubscription, ensureDefaultVendorSubscription } from "../../modules/subscription/subscription.service";
import * as subscriptionController from "../../modules/subscription/subscription.controller";
import trackingRoutes from "../../modules/tracking/tracking.routes";
import expensesRoutes from "../../modules/expenses/expenses.routes";
import { getLanguageConfiguration, getLanguageCoverage, getMyLanguage, listLanguages, updateMyLanguage } from "../../modules/i18n/i18n.controller";
import { languagePreferenceSchema } from "../../modules/i18n/i18n.validation";
import { validate } from "../../common/middleware/validate.middleware";
import { requireAnyPermissionOrRoles } from "../../common/middleware/permission.middleware";
import { customerAvailabilityAliasQuerySchema } from "../../validators/customer-discovery";
import { isPureCustomerUser } from "../../common/utils/role.util";
import { directBookingOwnerRouter, directBookingPublicRouter } from "../../modules/direct-booking/direct-booking.routes";
import { inviteRouter, staffApplicationRouter, staffInvitationRouter, staffOnboardingPublicRouter } from "../../modules/staff/staff-onboarding.routes";
import customerInvitationRoutes from "../../modules/customer-invitations/customer-invitations.routes";
import partnerOwnerRoutes from "../../modules/partner-owner/partner-owner.routes";
import partnerCustomersRoutes from "../../modules/partner-customers/partner-customers.routes";
import notificationRoutes from "../../modules/notification/notification.routes";
import deviceRoutes from "../../modules/notification/device.routes";
import partnerBookingRoutes from "../../modules/partner-booking/partner-booking.routes";
import paymentRoutes from "../../modules/payments/payment.routes";
import {
  adminReviewRouter,
  customerBookingReviewRouter,
  customerReviewRouter,
  publicReviewRouter,
  vendorReviewRouter,
} from "../../modules/reviews/review-management.routes";
import { mainCategoriesAdminRouter, mainCategoriesCustomerRouter } from "../../modules/main-categories/main-categories.routes";
import { mainCategoriesService } from "../../modules/main-categories/main-categories.service";
import { uuidParam } from "../../validators/common";

const router = Router();
const customerAvailabilityAccess = (req: Request, res: Response, next: NextFunction) => {
    const roles = ((req as any).user?.roles ?? []) as string[];
    if (isPureCustomerUser(roles)) {
        return requireCompletedProfileExceptOnboarding(req, res, next);
    }
    return requireAnyPermissionOrRoles(
        ["bookings.view", "bookings.create"],
        "ADMIN",
        "SUPER_ADMIN",
        "VENDOR",
    )(req, res, next);
};

router.use("/auth", authRoutes);
router.use("/tracking", trackingRoutes);
router.use("/partner/owner", partnerOwnerRoutes);
router.use("/partner/customers", partnerCustomersRoutes);
router.use("/notifications", notificationRoutes);
router.use("/devices", deviceRoutes);
router.use("/partner/booking", partnerBookingRoutes);
router.use("/invites", inviteRouter);
router.use("/staff/invitations", staffInvitationRouter);
router.use("/staff-applications", staffApplicationRouter);
router.use("/staff/onboarding", staffOnboardingPublicRouter);
router.use("/customer-invitations", customerInvitationRoutes);
router.use("/customer/auth", customerAuthRoutes);
router.use("/customer/referrals", customerReferralPublicRouter);
router.use("/customer/reviews", customerReviewRouter);
router.use("/customer/bookings", customerBookingReviewRouter);
router.use("/public", publicReviewRouter);
router.use("/", paymentRoutes);
/**
 * @swagger
 * /api/v1/customer/availability:
 *   get:
 *     summary: Get available appointment slots for a salon
 *     tags: [Customer]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: salonId, required: true, schema: { type: string, format: uuid } }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *       - { in: query, name: serviceIds, required: true, schema: { type: string, example: "uuid1,uuid2" } }
 *       - { in: query, name: staffId, schema: { type: string, example: ANY_AVAILABLE } }
 *       - { in: query, name: appointmentDate, schema: { type: string, format: date } }
 *       - { in: query, name: date, schema: { type: string, format: date, description: Alias for appointmentDate } }
 *     responses:
 *       200: { description: Dynamic appointment slots and applicable operating hours }
 *       400: { description: Invalid availability parameters }
 *       401: { description: Authentication required }
 *       403: { description: Booking availability permission required }
 */
router.get(
    "/customer/availability",
    authenticate,
    customerAvailabilityAccess,
    validate({ query: customerAvailabilityAliasQuerySchema }),
    customerAvailability,
);
router.get("/customer/main-categories", async (req, res, next) => {
    try {
        res.json({ success: true, message: "Main categories fetched successfully", data: await mainCategoriesService.customerList(undefined, String(req.query.all).toLowerCase() === "true") });
    } catch (error) {
        next(error);
    }
});
router.get("/customer/home/main-categories", async (_req, res, next) => {
    try {
        res.json({ success: true, message: "Customer home main categories fetched successfully", data: await mainCategoriesService.customerList() });
    } catch (error) {
        next(error);
    }
});
router.get("/customer/main-categories/:id", validate({ params: uuidParam("id") }), async (req, res, next) => {
    try {
        res.json({ success: true, data: await mainCategoriesService.customerGet(String(req.params.id)) });
    } catch (error) {
        next(error);
    }
});
router.use(mainCategoriesCustomerRouter);
router.use("/customer", customerApiRoutes);
router.use("/users", userRoutes);
router.use("/leads", leadRoutes);
router.use("/master", masterRoutes);

router.get("/languages", listLanguages);
router.get("/languages/coverage", getLanguageCoverage);
router.get("/me/language", authenticate, getMyLanguage);
router.put("/me/language", authenticate, validate({ body: languagePreferenceSchema }), updateMyLanguage);
router.get("/settings/languages", authenticate, getLanguageConfiguration);
router.get("/settings/language", authenticate, getMyLanguage);
router.put("/settings/language", authenticate, validate({ body: languagePreferenceSchema }), updateMyLanguage);

router.get("/advertisements", authenticate, authorizeRoles("CUSTOMER", "VENDOR"), requireCompletedCustomerProfile, audienceAdvertisements);

router.get("/me", authenticate, async (req, res) => {
    try {
        const userId = (req as any).user?.userId;
        if (!userId) {
            return res.status(200).json({
                success: true,
                message: req.t?.("auth.current_user_loaded") ?? "Current user fetched successfully.",
                messageKey: "auth.current_user_loaded",
                data: (req as any).user,
            });
        }

        const user = await prisma.user.findUnique({
            where: { id: userId },
            select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
                phone: true,
                countryCode: true,
                isActive: true,
                gender: true,
                dob: true,
                createdAt: true,
                updatedAt: true,
                roles: {
                    select: {
                        role: { select: { id: true, name: true } }
                    }
                },
                staffIn: {
                    select: {
                        id: true,
                        salonId: true,
                        role: true,
                        isActive: true,
                        staffRoleId: true,
                        salon: {
                            select: {
                                id: true,
                                name: true,
                                parentId: true,
                                timings: true,
                                address: true
                            }
                        },
                        staffRole: {
                            select: {
                                id: true,
                                name: true,
                                description: true
                            }
                        }
                    }
                },
                ownedSalons: {
                    where: { isActive: true },
                    select: { id: true, name: true, parentId: true }
                }
            }
        });

        if (!user) {
            return res.status(200).json({
                success: true,
                message: req.t?.("auth.current_user_loaded") ?? "Current user fetched successfully.",
                messageKey: "auth.current_user_loaded",
                data: (req as any).user,
            });
        }

        const roleNames = user.roles.map(r => r.role.name);
        const salonId = roleNames.includes("VENDOR")
            ? user.ownedSalons[0]?.id
            : user.staffIn.find((staff) => staff.isActive)?.salonId;
        if (roleNames.includes("VENDOR")) await ensureDefaultVendorSubscription(user.id, salonId);
        const [permissions, subscription] = await Promise.all([
            getUserPermissions(user.id, salonId),
            roleNames.includes("VENDOR") ? currentSubscription(user.id) : Promise.resolve(null),
        ]);
        return res.status(200).json({
            success: true,
            message: req.t?.("auth.current_user_loaded") ?? "Current user fetched successfully.",
            messageKey: "auth.current_user_loaded",
            data: {
                ...user,
                userId: user.id,
                roles: roleNames,
                role: roleNames[0] ?? null,
                permissions,
                vendorId: roleNames.includes("VENDOR") ? user.id : null,
                salonId: salonId ?? null,
                onboardingRequired: roleNames.includes("VENDOR") && !salonId,
                subscription,
            }
        });
    } catch (error) {
        // Never return a partial successful initialization payload.
        return res.status(500).json({
            success: false,
            message: req.t?.("errors.server_error") ?? "Something went wrong. Please try again later.",
            messageKey: "errors.server_error",
            error: (error as Error).message,
        });
    }
});

router.use("/salons", salonRoutes);
router.use("/branches", branchDirectoryRouter);
router.use("/admin", adminRoutes);
router.use("/admin/main-categories", mainCategoriesAdminRouter);
router.use("/admin/reviews", adminReviewRouter);
router.use("/staff", staffRoutes);
router.use("/upload", uploadRoutes);
router.use("/services", serviceRoutes);
router.use("/customers", customerRoutes);
router.use("/bookings", bookingRoutes);
router.use("/admin/booking-finance", bookingFinanceAdminRouter);
router.use("/admin/payment-wallet", paymentWalletAdminRouter);
router.use(paymentWalletResourceRouter);
router.use("/booking/commission", bookingCommissionAdminRouter);
router.use("/vendor/finance", bookingFinanceVendorRouter);
router.use("/vendor/wallet", bookingVendorWalletRouter);
router.use("/vendor/gst-settings", vendorGSTSettingsRouter);
router.use("/gst", gstRoutes);
router.use("/inventory", inventoryRoutes);
router.use("/billing", billingRoutes);
router.use("/coupons", authenticate, rejectCustomerAccount, couponManagementRoutes);
router.use("/feed", feedRoutes);
router.use("/vendor", vendorRoutes);
router.use("/vendor/reviews", vendorReviewRouter);
router.use("/vendors", vendorDirectoryRouter);
router.use("/vendor", vendorRazorpayRouter);
router.use("/generate", generativeRoutes);
router.use("/rbac", rbacRoutes);
router.use("/access-control", accessControlRouter);
router.use("/dashboard", dashboardRoutes);
router.use("/reports", reportsRoutes);
router.use("/expenses", expensesRoutes);
router.use("/whatsapp", whatsappRoutes);
router.use("/admin/whatsapp", whatsappAdminRoutes);
router.use("/subscriptions", subscriptionRoutes);
router.use("/admin/subscriptions", subscriptionAdminRoutes);
router.use("/admin/subscription-plans", subscriptionPlanEntitlementRoutes);
router.get("/admin/access-control", authenticate, authorizeRoles("ADMIN", "SUPER_ADMIN"), subscriptionController.adminAccessControl);
router.put("/admin/access-control", authenticate, authorizeRoles("ADMIN", "SUPER_ADMIN"), subscriptionController.adminUpdateAccessControl);
router.get("/subscription-plans", authenticate, authorizeRoles("ADMIN", "SUPER_ADMIN"), subscriptionController.adminPlans);
router.use("/admin/payment-gateway", paymentGatewayRoutes);
router.use("/admin/settings", deliveryConfigRoutes);
router.use("/settings", communicationConfigRoutes);
// Backwards-compatible alias; it uses the same Settings permission model and services.
router.use("/config", communicationConfigRoutes);
router.use("/direct-booking-links", directBookingOwnerRouter);
router.use("/public/booking", directBookingPublicRouter);

export default router;
