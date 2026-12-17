import { Router } from "express";
import { authenticate, authorizeRoles } from "../../common/middleware/auth.middleware";
import { requirePermission } from "../../common/middleware/permission.middleware";
import { validate } from "../../common/middleware/validate.middleware";
import { requireCompletedProfileExceptOnboarding } from "../customer/customer-profile.middleware";
import * as controller from "./review-management.controller";
import {
  adminModerationRequestQuerySchema,
  adminReviewExportQuerySchema,
  adminReviewListQuerySchema,
  adminReviewSalonQuerySchema,
  adminReviewServiceQuerySchema,
  adminReviewSummaryQuerySchema,
  adminReviewStatusSchema,
  bookingIdParamsSchema,
  customerReviewCreateSchema,
  customerReviewListQuerySchema,
  customerReviewUpdateSchema,
  publicReviewListQuerySchema,
  publicReviewSalonParamsSchema,
  publicReviewServiceParamsSchema,
  reviewIdParamsSchema,
  reviewModerationDecisionSchema,
  reviewModerationRequestDecisionSchema,
  reviewModerationRequestIdParamsSchema,
  reviewModerationRequestSchema,
  reviewVisibilitySchema,
} from "./review-management.validation";

export const customerReviewRouter = Router();
export const customerBookingReviewRouter = Router();
export const adminReviewRouter = Router();
export const vendorReviewRouter = Router();
export const publicReviewRouter = Router();

customerReviewRouter.use(authenticate, authorizeRoles("CUSTOMER"), requireCompletedProfileExceptOnboarding);
customerReviewRouter.get("/", validate({ query: customerReviewListQuerySchema }), controller.listCustomerReviews);
customerReviewRouter.post("/", validate({ body: customerReviewCreateSchema }), controller.createCustomerReview);
customerReviewRouter.get("/:id", validate({ params: reviewIdParamsSchema }), controller.getCustomerReview);
customerReviewRouter.put(
  "/:id",
  validate({ params: reviewIdParamsSchema, body: customerReviewUpdateSchema }),
  controller.updateCustomerReview,
);
customerReviewRouter.delete("/:id", validate({ params: reviewIdParamsSchema }), controller.deleteCustomerReview);

customerBookingReviewRouter.get(
  "/:bookingId/review-eligibility",
  authenticate,
  authorizeRoles("CUSTOMER"),
  requireCompletedProfileExceptOnboarding,
  requirePermission("customer.bookings.view"),
  validate({ params: bookingIdParamsSchema }),
  controller.getBookingReviewEligibility,
);
customerBookingReviewRouter.get(
  "/:bookingId/reviews",
  authenticate,
  authorizeRoles("CUSTOMER"),
  requireCompletedProfileExceptOnboarding,
  requirePermission("customer.bookings.view"),
  validate({ params: bookingIdParamsSchema }),
  controller.getBookingReviews,
);

const adminAccess = (permission: string) => [
  authenticate,
  authorizeRoles("ADMIN", "SUPER_ADMIN"),
  requirePermission(permission),
];

adminReviewRouter.get("/salons", ...adminAccess("review-manage.view"),
  validate({ query: adminReviewSalonQuerySchema }), controller.listAdminReviewSalons);
adminReviewRouter.get("/services", ...adminAccess("review-manage.view"),
  validate({ query: adminReviewServiceQuerySchema }), controller.listAdminReviewServices);
adminReviewRouter.get("/summary", ...adminAccess("review-manage.view"),
  validate({ query: adminReviewSummaryQuerySchema }), controller.getAdminReviewSummary);
adminReviewRouter.get("/moderation-requests", ...adminAccess("review-manage.view"),
  validate({ query: adminModerationRequestQuerySchema }), controller.listAdminModerationRequests);
adminReviewRouter.patch(
  "/moderation-requests/:requestId/approve",
  ...adminAccess("review-manage.edit"),
  validate({ params: reviewModerationRequestIdParamsSchema, body: reviewModerationRequestDecisionSchema }),
  controller.decideModerationRequest("APPROVED"),
);
adminReviewRouter.patch(
  "/moderation-requests/:requestId/reject",
  ...adminAccess("review-manage.edit"),
  validate({ params: reviewModerationRequestIdParamsSchema, body: reviewModerationRequestDecisionSchema }),
  controller.decideModerationRequest("REJECTED"),
);
adminReviewRouter.get("/", ...adminAccess("review-manage.view"),
  validate({ query: adminReviewListQuerySchema }), controller.listAdminReviews);
adminReviewRouter.get("/export", ...adminAccess("review-manage.view"),
  validate({ query: adminReviewExportQuerySchema }), controller.exportAdminReviews);
adminReviewRouter.get("/:id", ...adminAccess("review-manage.view"),
  validate({ params: reviewIdParamsSchema }), controller.getAdminReview);
adminReviewRouter.patch(
  "/:id/status",
  ...adminAccess("review-manage.edit"),
  validate({ params: reviewIdParamsSchema, body: adminReviewStatusSchema }),
  controller.updateAdminReviewStatus,
);
adminReviewRouter.delete(
  "/:id",
  ...adminAccess("review-manage.delete"),
  validate({ params: reviewIdParamsSchema }),
  controller.deleteAdminReview,
);
adminReviewRouter.patch("/:id/approve", ...adminAccess("review-manage.edit"),
  validate({ params: reviewIdParamsSchema, body: reviewModerationDecisionSchema }), controller.moderateReview("APPROVE"));
adminReviewRouter.patch("/:id/hide", ...adminAccess("review-manage.edit"),
  validate({ params: reviewIdParamsSchema, body: reviewModerationDecisionSchema }), controller.moderateReview("HIDE"));
adminReviewRouter.patch("/:id/reject", ...adminAccess("review-manage.edit"),
  validate({ params: reviewIdParamsSchema, body: reviewModerationDecisionSchema }), controller.moderateReview("REJECT"));
adminReviewRouter.patch("/:id/restore", ...adminAccess("review-manage.edit"),
  validate({ params: reviewIdParamsSchema, body: reviewModerationDecisionSchema }), controller.moderateReview("RESTORE"));
adminReviewRouter.patch("/:id/visibility", ...adminAccess("review-manage.edit"),
  validate({ params: reviewIdParamsSchema, body: reviewVisibilitySchema }), controller.updateReviewVisibility);

publicReviewRouter.get(
  "/salons/:salonId/reviews",
  validate({ params: publicReviewSalonParamsSchema, query: publicReviewListQuerySchema }),
  controller.getPublicSalonReviews,
);
publicReviewRouter.get(
  "/services/:serviceId/reviews",
  validate({ params: publicReviewServiceParamsSchema, query: publicReviewListQuerySchema }),
  controller.getPublicServiceReviews,
);

vendorReviewRouter.use(authenticate, authorizeRoles("VENDOR"));
vendorReviewRouter.post(
  "/:id/moderation-request",
  validate({ params: reviewIdParamsSchema, body: reviewModerationRequestSchema }),
  controller.createModerationRequest,
);
vendorReviewRouter.get(
  "/:id/moderation-requests",
  validate({ params: reviewIdParamsSchema }),
  controller.listVendorModerationRequests,
);
