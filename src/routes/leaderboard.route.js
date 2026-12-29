import express from "express";
import authMiddleware from "../middlewares/authMiddleware.js";
import authRoles from "../middlewares/authRole.js";

import {
  getLeaderboard,
  getHighlights,
} from "../controllers/leaderboard.controller.js";

const router = express.Router();

router.use(authMiddleware);

router.get("/", authRoles("leaderboard.read"), getLeaderboard); // 8.1
router.get("/highlights", authRoles("leaderboard.read"), getHighlights); // 8.2

export default router;