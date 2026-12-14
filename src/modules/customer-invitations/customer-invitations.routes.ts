import { NextFunction, Request, Response, Router } from "express";
import { authenticate, authorizeRoles, AuthRequest } from "../../common/middleware/auth.middleware";
import { isPureCustomerUser } from "../../common/utils/role.util";
import { requirePermissionOrRoles } from "../../common/middleware/permission.middleware";
import { checkModuleAccess } from "../subscription/module-access.middleware";
import { validate } from "../../common/middleware/validate.middleware";
import { uuidParam } from "../../validators/common";
import {
  acceptCustomerInvitationSchema,
  customerInvitationCodeSchema,
  customerInvitationListSchema,
  generateCustomerInvitationSchema,
} from "./customer-invitations.validation";
import { customerInvitationsService } from "./customer-invitations.service";

const router = Router();
const customerModule = checkModuleAccess("customer_management");
const rateLimitWindowMs = 60_000;
const publicRequests = new Map<string, number[]>();

const customerInvitationRateLimit = (req: Request, res: Response, next: NextFunction) => {
  const now = Date.now();
  const key = req.ip ?? req.socket.remoteAddress ?? "unknown";
  const recent = (publicRequests.get(key) ?? []).filter((timestamp) => timestamp > now - rateLimitWindowMs);
  if (recent.length >= 30) {
    return res.status(429).json({
      success: false,
      code: "CUSTOMER_INVITATION_RATE_LIMITED",
      message: "Too many invitation requests. Please try again shortly.",
    });
  }
  recent.push(now);
  publicRequests.set(key, recent);
  for (const [ip, timestamps] of publicRequests) {
    if (!timestamps.some((timestamp) => timestamp > now - rateLimitWindowMs)) publicRequests.delete(ip);
  }
  next();
};

const customerOnly = (req: AuthRequest, res: Response, next: NextFunction) => {
  if (!isPureCustomerUser(req.user?.roles ?? [])) {
    return res.status(403).json({
      success: false,
      code: "CUSTOMER_ACCOUNT_REQUIRED",
      message: "A customer account is required to accept this invitation.",
    });
  }
  next();
};

router.post(
  "/generate",
  authenticate,
  validate({ body: generateCustomerInvitationSchema }),
  customerModule,
  requirePermissionOrRoles("customers.create", "ADMIN", "SUPER_ADMIN"),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const data = await customerInvitationsService.generateInvitation(req.user!, req.body);
      res.status(201).json({ success: true, message: "Customer invitation generated successfully.", data });
    } catch (error) {
      next(error);
    }
  },
);

router.get(
  "/",
  authenticate,
  validate({ query: customerInvitationListSchema }),
  customerModule,
  requirePermissionOrRoles("customers.view", "ADMIN", "SUPER_ADMIN"),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const data = await customerInvitationsService.listInvitations(req.user!, req.query);
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  },
);

router.post(
  "/validate",
  customerInvitationRateLimit,
  validate({ body: customerInvitationCodeSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { inviteCode, inviteToken, mobile, email } = req.body;
      const data = await customerInvitationsService.validateInvitation(inviteCode, inviteToken, { mobile, email });
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  },
);

router.post(
  "/accept",
  authenticate,
  authorizeRoles("CUSTOMER"),
  customerOnly,
  validate({ body: acceptCustomerInvitationSchema }),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const data = await customerInvitationsService.acceptInvitation(
        req.user!,
        req.body.inviteCode,
        req.body.inviteToken,
      );
      res.json({ success: true, message: "Customer invitation accepted successfully.", data });
    } catch (error) {
      next(error);
    }
  },
);

router.post(
  "/:id/resend",
  authenticate,
  validate({ params: uuidParam("id") }),
  customerModule,
  requirePermissionOrRoles("customers.edit", "ADMIN", "SUPER_ADMIN"),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const data = await customerInvitationsService.resendInvitation(req.user!, String(req.params.id));
      res.json({ success: true, message: "Customer invitation resent successfully.", data });
    } catch (error) {
      next(error);
    }
  },
);

router.patch(
  "/:id/revoke",
  authenticate,
  validate({ params: uuidParam("id") }),
  customerModule,
  requirePermissionOrRoles("customers.delete", "ADMIN", "SUPER_ADMIN"),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const data = await customerInvitationsService.revokeInvitation(req.user!, String(req.params.id));
      res.json({ success: true, message: "Customer invitation revoked successfully.", data });
    } catch (error) {
      next(error);
    }
  },
);

export default router;
