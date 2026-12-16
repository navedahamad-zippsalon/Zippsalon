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
  staffApplicationApproveSchema,
  staffApplicationDocumentParamsSchema,
  staffApplicationListSchema,
  staffApplicationReviewReasonSchema,
  staffInvitationResendSchema,
} from "../../validators/staff-onboarding";
import { staffOnboardingService } from "./staff-onboarding.service";
import { APP_CONSTANTS } from "../../common/constants/app.constants";

const sendError = (res: Response, error: any) => {
  const status = Number(error?.status);
  if (status >= 400 && status < 500) {
    return res.status(status).json({
      success: false,
      code: typeof error?.code === "string" ? error.code : "STAFF_ONBOARDING_REQUEST_REJECTED",
      message: error.message || "Unable to complete staff onboarding.",
      data: null,
    });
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
    data: null,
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
  try { res.status(201).json({ success: true, message: "Staff application submitted successfully and is pending approval", data: await staffOnboardingService.submitGuestOnboarding(req.body.inviteCode) }); } catch (error) { sendError(res, error); }
};
const revokeInvitationHandler = async (req: any, res: Response) => {
  try { res.json({ success: true, data: await staffOnboardingService.revokeInvitation(req.user, String(req.params.id)) }); } catch (error) { sendError(res, error); }
};

/**
 * @swagger
 * /api/v1/staff/invitations:
 *   post:
 *     summary: Create a staff invitation and generate its link and code
 *     tags: [Staff Invitations]
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               salonId: { type: string, format: uuid }
 *               branchId: { type: string, format: uuid }
 *               staffName: { type: string }
 *               email: { type: string, format: email }
 *               phone: { type: string }
 *               expiresInHours: { type: integer, minimum: 1, maximum: 720 }
 *               sendEmail: { type: boolean, default: false }
 *               sendWhatsApp: { type: boolean, default: false }
 *               whatsAppConnectionId: { type: string, format: uuid }
 *               whatsAppTemplateId: { type: string, format: uuid }
 *     responses:
 *       201: { description: Invitation link, code, copy link, and channel delivery statuses }
 *       400: { description: Invalid salon or branch details }
 *       403: { description: Staff invitation permission required }
 */
staffInvitationRouter.post("/", authorizeRoles("VENDOR", "STAFF", "ADMIN", "SUPER_ADMIN"), generatePermission(), validate({ body: staffInvitationCreateSchema }), generateInvitationHandler);
staffInvitationRouter.get("/", invitationManagerRoles(), readPermission(), validate({ query: staffInvitationListSchema }), listInvitationsHandler);
staffInvitationRouter.get("/:id", invitationManagerRoles(), readPermission(), validate({ params: uuidParam("id") }), async (req: any, res: Response) => {
  try { res.json({ success: true, data: await staffOnboardingService.getInvitation(req.user, String(req.params.id)) }); } catch (error) { sendError(res, error); }
});
staffInvitationRouter.post("/:id/resend", invitationManagerRoles(), requirePermissionOrRoles("staff.edit", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN"), validate({ params: uuidParam("id"), body: staffInvitationResendSchema }), async (req: any, res: Response) => {
  try { res.json({ success: true, data: await staffOnboardingService.resendInvitation(req.user, String(req.params.id), req.body) }); } catch (error) { sendError(res, error); }
});
staffInvitationRouter.delete("/:id", invitationManagerRoles(), revokePermission(), validate({ params: uuidParam("id") }), revokeInvitationHandler);

export const staffApplicationRouter = Router();
staffApplicationRouter.use(authenticate, authorizeRoles("VENDOR", "ADMIN", "SUPER_ADMIN"));
const applicationReadPermission = () => requirePermissionOrRoles("staff.view", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN");
const applicationEditPermission = () => requirePermissionOrRoles("staff.edit", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN");
const applicationApprovePermission = () => requirePermissionOrRoles("staff.create", APP_CONSTANTS.ROLES.ADMIN, "SUPER_ADMIN");

/**
 * @swagger
 * /api/v1/staff-applications:
 *   get:
 *     summary: List staff applications for salons owned by the authenticated user
 *     tags: [Staff Applications]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: salonId, schema: { type: string, format: uuid } }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid } }
 *       - { in: query, name: status, schema: { type: string, enum: [DRAFT, SUBMITTED, PENDING_APPROVAL, CHANGES_REQUESTED, APPROVED, REJECTED] } }
 *       - { in: query, name: page, schema: { type: integer, minimum: 1, default: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 100, default: 20 } }
 *     responses:
 *       200: { description: Staff applications and pagination metadata }
 *       401: { description: Authentication required }
 *       403: { description: Staff application review permission required }
 */
staffApplicationRouter.get("/", applicationReadPermission(), validate({ query: staffApplicationListSchema }), async (req: any, res: Response) => {
  try { res.json({ success: true, data: await staffOnboardingService.listApplications(req.user, req.query) }); } catch (error) { sendError(res, error); }
});

/**
 * @swagger
 * /api/v1/staff-applications/{id}:
 *   get:
 *     summary: Get a staff application with its submission history and documents
 *     tags: [Staff Applications]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Complete application details }
 *       403: { description: Application belongs to another salon }
 *       404: { description: Application not found }
 */
staffApplicationRouter.get("/:id", applicationReadPermission(), validate({ params: uuidParam("id") }), async (req: any, res: Response) => {
  try { res.json({ success: true, data: await staffOnboardingService.getApplication(req.user, String(req.params.id)) }); } catch (error) { sendError(res, error); }
});

staffApplicationRouter.get("/:id/documents/:documentId", applicationReadPermission(), validate({ params: staffApplicationDocumentParamsSchema }), async (req: any, res: Response) => {
  try {
    const file = await staffOnboardingService.getApplicationDocument(req.user, String(req.params.id), String(req.params.documentId));
    res.type(file.mimeType).download(file.filePath, file.fileName, (error) => {
      if (error && !res.headersSent) sendError(res, error);
    });
  } catch (error) { sendError(res, error); }
});

/**
 * @swagger
 * /api/v1/staff-applications/{id}/approve:
 *   post:
 *     summary: Approve an application and activate the staff member atomically
 *     tags: [Staff Applications]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               staffRoleId: { type: string, format: uuid }
 *     responses:
 *       200: { description: Application approved and staff activated }
 *       400: { description: Invalid application data or staff role }
 *       409: { description: Application is not awaiting approval }
 */
staffApplicationRouter.post("/:id/approve", applicationApprovePermission(), validate({ params: uuidParam("id"), body: staffApplicationApproveSchema }), async (req: any, res: Response) => {
  try {
    res.json({
      success: true,
      message: "Staff application approved successfully",
      data: await staffOnboardingService.reviewApplication(req.user, String(req.params.id), "APPROVE", req.body),
    });
  } catch (error) { sendError(res, error); }
});

/**
 * @swagger
 * /api/v1/staff-applications/{id}/reject:
 *   post:
 *     summary: Reject a staff application with a mandatory reason
 *     tags: [Staff Applications]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [reason]
 *             properties:
 *               reason: { type: string, minLength: 1, maxLength: 2000 }
 *     responses:
 *       200: { description: Application rejected }
 *       400: { description: Rejection reason is required }
 */
staffApplicationRouter.post("/:id/reject", applicationEditPermission(), validate({ params: uuidParam("id"), body: staffApplicationReviewReasonSchema }), async (req: any, res: Response) => {
  try {
    res.json({
      success: true,
      message: "Staff application rejected",
      data: await staffOnboardingService.reviewApplication(req.user, String(req.params.id), "REJECT", req.body),
    });
  } catch (error) { sendError(res, error); }
});

/**
 * @swagger
 * /api/v1/staff-applications/{id}/request-changes:
 *   post:
 *     summary: Request changes to a staff application with a mandatory explanation
 *     tags: [Staff Applications]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [reason]
 *             properties:
 *               reason: { type: string, minLength: 1, maxLength: 2000 }
 *     responses:
 *       200: { description: Application reopened for corrections }
 *       400: { description: Explanation is required }
 */
staffApplicationRouter.post("/:id/request-changes", applicationEditPermission(), validate({ params: uuidParam("id"), body: staffApplicationReviewReasonSchema }), async (req: any, res: Response) => {
  try {
    res.json({
      success: true,
      message: "Changes requested from applicant",
      data: await staffOnboardingService.reviewApplication(req.user, String(req.params.id), "REQUEST_CHANGES", req.body),
    });
  } catch (error) { sendError(res, error); }
});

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
  try { res.status(201).json({ success: true, message: "Staff application submitted successfully and is pending approval", data: await staffOnboardingService.submitGuestOnboarding(String(req.params.token)) }); } catch (error) { sendError(res, error); }
});
