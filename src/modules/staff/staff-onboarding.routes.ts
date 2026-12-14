import { NextFunction, Request, Response, Router } from "express";
import multer from "multer";
import redis, { redisReady } from "../../infrastructure/redis/redis";
import { authenticate, authorizeRoles } from "../../common/middleware/auth.middleware";
import { requirePermissionOrRoles } from "../../common/middleware/permission.middleware";
import { validate } from "../../common/middleware/validate.middleware";
import { uuidParam } from "../../validators/common";
import logger from "../../infrastructure/logger/logger";
import {
  staffInvitationCreateSchema,
  staffInvitationListSchema,
  staffInvitationDraftSchema,
  staffInvitationDraftSchema as staffOnboardingDraftSchema,
  inviteCodeRequestSchema,
} from "../../validators/staff-onboarding";
import { staffOnboardingService } from "./staff-onboarding.service";
import { APP_CONSTANTS } from "../../common/constants/app.constants";

const sendError = (res: Response, error: any) => {
  const status = Number(error?.status);
  if (status >= 400 && status < 500 && typeof error?.code === "string") {
    return res.status(status).json({ success: false, code: error.code, message: error.message || "Unable to complete staff onboarding." });
  }
  logger.error("staff_onboarding_request_failed", {
    code: error?.code,
    message: error instanceof Error ? error.message : String(error),
    stack: error instanceof Error ? error.stack : undefined,
  });
  return res.status(500).json({
    success: false,
    code: "STAFF_ONBOARDING_FAILED",
    message: "Unable to complete staff onboarding.",
  });
};

const publicMemory = new Map<string, { count: number; expiresAt: number }>();
const incrementPublicMemoryLimit = (key: string, now: number) => {
  const existing = publicMemory.get(key);
  if (!existing || existing.expiresAt <= now) {
    publicMemory.set(key, { count: 1, expiresAt: now + 60000 });
    return 1;
  }
  existing.count += 1;
  publicMemory.set(key, existing);
  return existing.count;
};

export const staffOnboardingPublicRateLimiter = async (req: Request, res: Response, next: NextFunction) => {
  const key = `rate_limit:staff_onboarding:${req.ip}:${req.originalUrl.split("?")[0]}`;
  try {
    let count: number;
    if (redisReady()) {
      count = await redis.incr(key);
      if (count === 1) await redis.expire(key, 60);
    } else {
      count = incrementPublicMemoryLimit(key, Date.now());
    }
    if (count > 60) return res.status(429).json({ success: false, code: "STAFF_ONBOARDING_RATE_LIMITED", message: "Too many onboarding requests. Please try again shortly." });
    next();
  } catch (error) {
    logger.warn("staff_onboarding_redis_rate_limit_fallback", {
      message: error instanceof Error ? error.message : String(error),
    });
    const count = incrementPublicMemoryLimit(key, Date.now());
    if (count > 60) return res.status(429).json({ success: false, code: "STAFF_ONBOARDING_RATE_LIMITED", message: "Too many onboarding requests. Please try again shortly." });
    next();
  }
};

const documentUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
});

export const staffInvitationRouter = Router();
staffInvitationRouter.use(authenticate);
const invitationManagerRoles = () => authorizeRoles("VENDOR", "STAFF", "ADMIN", "SUPER_ADMIN");
const generatePermission = () => requirePermissionOrRoles("staff.create", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN");
const readPermission = () => requirePermissionOrRoles("staff.view", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN");
const revokePermission = () => requirePermissionOrRoles("staff.delete", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN");
const generateInvitationHandler = async (req: any, res: Response) => {
  try { res.status(201).json({ success: true, message: "Staff invitation generated successfully", data: await staffOnboardingService.generateInvitation(req.user, req.body) }); } catch (error) { sendError(res, error); }
};
const listInvitationsHandler = async (req: any, res: Response) => {
  try { res.json({ success: true, data: await staffOnboardingService.listInvitations(req.user, req.query) }); } catch (error) { sendError(res, error); }
};
const validateInviteCodeHandler = async (req: any, res: Response) => {
  try { res.json({ success: true, message: "Invitation code is valid", data: await staffOnboardingService.validateGuestInvitation(req.body.inviteCode) }); } catch (error) { sendError(res, error); }
};
const acceptInviteCodeHandler = async (req: any, res: Response) => {
  try { res.status(201).json({ success: true, message: "Invitation accepted successfully", data: await staffOnboardingService.submitGuestOnboarding(req.body.inviteCode) }); } catch (error) { sendError(res, error); }
};
const revokeInvitationHandler = async (req: any, res: Response) => {
  try { res.json({ success: true, data: await staffOnboardingService.revokeInvitation(req.user, String(req.params.id)) }); } catch (error) { sendError(res, error); }
};

staffInvitationRouter.post("/", authorizeRoles("VENDOR", "STAFF", "ADMIN", "SUPER_ADMIN"), generatePermission(), validate({ body: staffInvitationCreateSchema }), generateInvitationHandler);
staffInvitationRouter.get("/", invitationManagerRoles(), readPermission(), validate({ query: staffInvitationListSchema }), listInvitationsHandler);
staffInvitationRouter.get("/:id", invitationManagerRoles(), readPermission(), validate({ params: uuidParam("id") }), async (req: any, res: Response) => {
  try { res.json({ success: true, data: await staffOnboardingService.getInvitation(req.user, String(req.params.id)) }); } catch (error) { sendError(res, error); }
});
staffInvitationRouter.post("/:id/resend", invitationManagerRoles(), requirePermissionOrRoles("staff.edit", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN"), validate({ params: uuidParam("id") }), async (req: any, res: Response) => {
  try { res.json({ success: true, data: await staffOnboardingService.resendInvitation(req.user, String(req.params.id)) }); } catch (error) { sendError(res, error); }
});
staffInvitationRouter.delete("/:id", invitationManagerRoles(), revokePermission(), validate({ params: uuidParam("id") }), revokeInvitationHandler);

export const inviteRouter = Router();
inviteRouter.post("/generate", authenticate, authorizeRoles("VENDOR", "STAFF", "ADMIN", "SUPER_ADMIN"), generatePermission(), validate({ body: staffInvitationCreateSchema }), generateInvitationHandler);
inviteRouter.get("/", authenticate, invitationManagerRoles(), readPermission(), validate({ query: staffInvitationListSchema }), listInvitationsHandler);
inviteRouter.post("/validate", staffOnboardingPublicRateLimiter, validate({ body: inviteCodeRequestSchema }), validateInviteCodeHandler);
inviteRouter.post("/accept", staffOnboardingPublicRateLimiter, validate({ body: inviteCodeRequestSchema }), acceptInviteCodeHandler);
inviteRouter.patch("/:id/revoke", authenticate, invitationManagerRoles(), revokePermission(), validate({ params: uuidParam("id") }), revokeInvitationHandler);

export const staffOnboardingPublicRouter = Router();
staffOnboardingPublicRouter.use(staffOnboardingPublicRateLimiter);
staffOnboardingPublicRouter.get("/:token", async (req, res) => {
  try { res.json({ success: true, data: await staffOnboardingService.validateGuestInvitation(String(req.params.token)) }); } catch (error) { sendError(res, error); }
});
staffOnboardingPublicRouter.get("/:token/config", async (req, res) => {
  try { res.json({ success: true, data: await staffOnboardingService.getGuestConfig(String(req.params.token)) }); } catch (error) { sendError(res, error); }
});
staffOnboardingPublicRouter.put("/:token/draft", validate({ body: staffOnboardingDraftSchema }), async (req, res) => {
  try { res.json({ success: true, data: await staffOnboardingService.saveDraft(String(req.params.token), req.body) }); } catch (error) { sendError(res, error); }
});
staffOnboardingPublicRouter.post("/:token/documents", documentUpload.single("file"), async (req, res) => {
  try {
    if (!req.file) throw { status: 400, code: "STAFF_DOCUMENT_REQUIRED", message: "A document file is required." };
    const allowed = ["AADHAAR", "PAN", "ADDRESS_PROOF", "PROFESSIONAL_CERTIFICATE", "EXPERIENCE_LETTER", "BANK_PROOF", "EMPLOYMENT_AGREEMENT", "OTHER"];
    const documentType = String(req.body.documentType);
    if (!allowed.includes(documentType)) throw { status: 400, code: "INVALID_STAFF_DOCUMENT_TYPE", message: "Invalid staff document type." };
    const data = await staffOnboardingService.uploadGuestDocument(
      String(req.params.token),
      { documentType, documentNumber: req.body.documentNumber || undefined, expiryDate: req.body.expiryDate || undefined },
      req.file,
    );
    res.status(201).json({ success: true, data });
  } catch (error) { sendError(res, error); }
});
staffOnboardingPublicRouter.post("/:token/submit", async (req, res) => {
  try { res.status(201).json({ success: true, message: "Staff onboarding completed successfully", data: await staffOnboardingService.submitGuestOnboarding(String(req.params.token)) }); } catch (error) { sendError(res, error); }
});
