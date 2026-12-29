import express from "express";
import authMiddleware from "../middlewares/authMiddleware.js";
import authRoles from "../middlewares/authRole.js";

import {
  getSalesKpis,
  getSalesFunnel,
  getForecastVsWon,
  getSalesLeaderboard,
} from "../controllers/founder-sales.controller.js";

const router = express.Router();

router.use(authMiddleware);
router.use(authRoles("FOUNDER", "ADMIN"));

// Get /api/founder/sales/kpis?period=year
router.get("/kpis",  getSalesKpis); // 3.1
router.get("/funnel",  getSalesFunnel); // 3.2
router.get("/forecast-vs-won", getForecastVsWon); // 3.3
router.get("/leaderboard", getSalesLeaderboard); // 3.4

export default router;