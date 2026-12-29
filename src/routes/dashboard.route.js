import express from "express";
import authMiddleware from "../middlewares/authMiddleware.js";
import authRoles from "../middlewares/authRole.js";

import {
    getKpis,
    getFunnel,
    getRevenueVsTarget,
    getLeadSources,
    getInsights,
} from "../controllers/dashboard.controller.js";

const router = express.Router();

router.use(authMiddleware);

router.get("/kpis", authRoles("dashboard.read"), getKpis); // 6.1
router.get("/funnel", authRoles("dashboard.read"), getFunnel); // 6.2
router.get("/revenue-vs-target", authRoles("dashboard.read"), getRevenueVsTarget); // 6.3
router.get("/lead-sources", authRoles("dashboard.read"), getLeadSources); // 6.4
router.get("/insights", authRoles("dashboard.read"), getInsights); // 6.5

export default router;