import express from "express";
import authMiddleware from "../middlewares/authMiddleware.js";
import authRoles from "../middlewares/authRole.js";

import {
  getNotifications,
  markAllRead,
  markRead,
  deleteNotification,
} from "../controllers/notification.controller.js";

const router = express.Router();

router.use(authMiddleware);

// Everyone with "notifications.read" can read, mark and dismiss THEIR OWN
// notifications. The controller only ever touches the logged-in user's rows.
router.get("/", authRoles("notifications.read"), getNotifications); // 9.1
router.put("/read-all", authRoles("notifications.read"), markAllRead); // 9.2  (must stay above /:id)
router.put("/:id/read", authRoles("notifications.read"), markRead); // 9.3
router.delete("/:id", authRoles("notifications.read"), deleteNotification); // 9.4

export default router;