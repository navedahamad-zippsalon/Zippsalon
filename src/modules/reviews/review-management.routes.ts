import { Router } from "express";
import { authenticate, authorizeRoles } from "../../common/middleware/auth.middleware";
import { requirePermission } from "../../common/middleware/permission.middleware";
import { validate } from "../../common/middleware/validate.middleware";
import { requireCompletedProfileExceptOnboarding } from "../customer/customer-profile.middleware";
import * as controller from "./review-management.controller";
import {
  adminModerationRequestQuerySchema,
  adminReviewListQuerySchema,
  adminReviewSalonQuerySchema,
  adminReviewSummaryQuerySchema,
  customerReviewCreateSchema,
  customerReviewListQuerySchema,
  customerReviewUpdateSchema,
  reviewIdParamsSchema,
  reviewModerationDecisionSchema,
  reviewModerationRequestDecisionSchema,
  reviewModerationRequestIdParamsSchema,
  reviewModerationRequestSchema,
  reviewVisibilitySchema,
} from "./review-management.validation";

export const customerReviewRouter = Router();
export const adminReviewRouter = Router();
export const vendorReviewRouter = Router();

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

const adminAccess = (permission: string) => [
  authenticate,
  authorizeRoles("ADMIN", "SUPER_ADMIN"),
  requirePermission(permission),
];

adminReviewRouter.get("/salons", ...adminAccess("review-manage.view"),
  validate({ query: adminReviewSalonQuerySchema }), controller.listAdminReviewSalons);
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
adminReviewRouter.get("/:id", ...adminAccess("review-manage.view"),
  validate({ params: reviewIdParamsSchema }), controller.getAdminReview);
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
