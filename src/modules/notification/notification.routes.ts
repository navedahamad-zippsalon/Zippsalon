import { Router, Response, NextFunction } from "express";
import { authenticate, AuthRequest } from "../../common/middleware/auth.middleware";
import { validate } from "../../common/middleware/validate.middleware";
import { z } from "zod";
import { notificationService } from "./notification.service";

const router = Router();
const listSchema = z.object({
  unreadOnly: z.enum(["true", "false"]).optional().transform((value) => value === "true"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
const idSchema = z.object({ id: z.string().uuid() });
const pushSchema = z.object({
  token: z.string().trim().min(1).max(500),
  platform: z.enum(["ANDROID", "IOS", "WEB"]),
  appVariant: z.literal("partner"),
});

router.use(authenticate);

/**
 * @swagger
 * /api/v1/notifications:
 *   get:
 *     summary: List notifications
 *     tags: [Notifications]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: unreadOnly, schema: { type: boolean } }
 *       - { in: query, name: page, schema: { type: integer, minimum: 1, default: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 100, default: 20 } }
 *     responses:
 *       200: { description: Notification data and unread count }
 *       401: { description: Authentication required }
 */
router.get("/", validate({ query: listSchema }), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const query = req.query as unknown as z.infer<typeof listSchema>;
    res.json({ success: true, message: "Notifications loaded successfully.", messageKey: "notifications.loaded", data: await notificationService.list(req.user!.userId, query.unreadOnly, query.page, query.limit) });
  } catch (error) { next(error); }
});

/** @swagger
 * /api/v1/notifications/unread-count:
 *   get:
 *     summary: Get unread notification count
 *     tags: [Notifications]
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200: { description: Unread notification count }
 *       401: { description: Authentication required }
 */
router.get("/unread-count", async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const result = await notificationService.list(req.user!.userId, true, 1, 1);
    res.json({ success: true, message: "Unread notification count loaded.", messageKey: "notifications.unread_count_loaded", data: { unreadCount: result.unreadCount } });
  } catch (error) { next(error); }
});

/** @swagger
 * /api/v1/notifications/read-all:
 *   patch:
 *     summary: Mark all notifications as read
 *     tags: [Notifications]
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200: { description: Notifications marked as read }
 *       401: { description: Authentication required }
 */
router.patch("/read-all", async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const result = await notificationService.markAllRead(req.user!.userId);
    res.json({ success: true, message: "Notifications marked as read.", messageKey: "notifications.read_all", data: result });
  } catch (error) { next(error); }
});

/** @swagger
 * /api/v1/notifications/{id}/read:
 *   patch:
 *     summary: Mark one notification as read
 *     tags: [Notifications]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Notification marked as read }
 *       401: { description: Authentication required }
 *       404: { description: Notification not found }
 */
router.patch("/:id/read", validate({ params: idSchema }), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const notification = await notificationService.markRead(req.user!.userId, String(req.params.id));
    res.json({ success: true, message: "Notification marked as read.", messageKey: "notifications.read", data: notification });
  } catch (error) { next(error); }
});

export default router;
