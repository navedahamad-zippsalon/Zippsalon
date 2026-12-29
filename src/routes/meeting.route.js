import express from "express";
import authMiddleware from "../middlewares/authMiddleware.js";
import authRoles from "../middlewares/authRole.js";
import { validate } from "../middlewares/validate.js";
import {
  createMeetingSchema,
  updateMeetingSchema,
  updateMeetingStatusSchema,
} from "../schemas/meeting.schema.js";

import {
  getMeetings,
  getMeetingStats,
  getMeetingById,
  createMeeting,
  updateMeeting,
  updateMeetingStatus,
  deleteMeeting,
} from "../controllers/meeting.controller.js";

const router = express.Router();

router.use(authMiddleware);

// /stats must stay ABOVE /:id, or "stats" is treated as an id
router.get("/", authRoles("meetings.read"), getMeetings);
router.get("/stats", authRoles("meetings.read"), getMeetingStats);
router.get("/:id", authRoles("meetings.read"), getMeetingById);
router.post("/", authRoles("meetings.create"), validate(createMeetingSchema), createMeeting);
router.put("/:id", authRoles("meetings.update"), validate(updateMeetingSchema), updateMeeting);
router.put("/:id/outcome", authRoles("meetings.update"), validate(updateMeetingStatusSchema), updateMeetingStatus);
router.delete("/:id", authRoles("meetings.delete"), deleteMeeting);

export default router;
