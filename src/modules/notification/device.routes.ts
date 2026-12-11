import { Router, Response, NextFunction } from "express";
import { z } from "zod";
import { authenticate, AuthRequest } from "../../common/middleware/auth.middleware";
import { validate } from "../../common/middleware/validate.middleware";
import { notificationService } from "./notification.service";

const router = Router();
const pushSchema = z.object({
  token: z.string().trim().min(1).max(500),
  platform: z.enum(["ANDROID", "IOS", "WEB"]),
  appVariant: z.literal("partner"),
});
const deleteSchema = z.object({ token: z.string().trim().min(1).max(500) });

router.use(authenticate);
/** @swagger
 * /api/v1/devices/push-token:
 *   post:
 *     summary: Register or update a Partner App push token
 *     tags: [Notifications]
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [token, platform, appVariant]
 *             properties:
 *               token: { type: string }
 *               platform: { type: string, enum: [ANDROID, IOS, WEB] }
 *               appVariant: { type: string, enum: [partner] }
 *     responses:
 *       200: { description: Push token registered }
 *       400: { description: Invalid push token payload }
 *       401: { description: Authentication required }
 *   delete:
 *     summary: Remove a Partner App push token
 *     tags: [Notifications]
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [token]
 *             properties:
 *               token: { type: string }
 *     responses:
 *       200: { description: Push token removed }
 *       401: { description: Authentication required }
 */
router.post("/push-token", validate({ body: pushSchema }), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const data = pushSchema.parse(req.body);
    const token = await notificationService.pushTokenUpsert(req.user!.userId, data.token, data.platform);
    res.json({ success: true, message: "Push token registered.", messageKey: "notifications.push_token_registered", data: token });
  } catch (error) { next(error); }
});
router.delete("/push-token", validate({ body: deleteSchema }), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const data = deleteSchema.parse(req.body);
    await notificationService.pushTokenDelete(req.user!.userId, data.token);
    res.json({ success: true, message: "Push token removed.", messageKey: "notifications.push_token_removed", data: null });
  } catch (error) { next(error); }
});

export default router;
