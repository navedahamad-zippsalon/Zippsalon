// Master Router for Founder Command Center
import express from "express";
import authMiddleware from "../../middlewares/authMiddleware.js";
import authRoles from "../../middlewares/authRole.js";
import { cacheMiddleware } from "../../middlewares/cache.middleware.js";
import { sendSuccess } from "../../lib/response.js";
import { CACHE_TTL_MS } from "../../config/founder.config.js";

// Submodule routes
import founderDashboardRoutes from "../founder-dashboard.route.js";
import founderSalesRoutes from "../founder-sales.route.js";
import founderAcquisitionRoutes from "../founder-acquisition.route.js";
import founderCsRoutes from "../founder-cs.route.js";
import founderFinanceRoutes from "../founder-finance.route.js";
import founderMarketplaceRoutes from "../founder-marketplace.route.js";
import founderProductRoutes from "../founder-product.route.js";
import founderReportsRoutes from "../founder-reports.route.js";
import founderQuickActionsRoutes from "../founder-quick-actions.route.js";

const router = express.Router();

// 1. Founder authentication and RBAC lock
router.use(authMiddleware);
router.use(authRoles("FOUNDER"));

// 2. 60-second in-memory caching for aggregate endpoints (bypass with ?refresh=true)
router.use(cacheMiddleware(CACHE_TTL_MS));

// 3. Ping probe endpoint (Phase 0 verification)
router.get("/ping", (req, res) => {
  return sendSuccess(res, { ping: "pong" });
});

// 4. Sub-module routes
router.use("/dashboard", founderDashboardRoutes);
router.use("/sales", founderSalesRoutes);
router.use("/acquisition", founderAcquisitionRoutes);
router.use("/cs", founderCsRoutes);
router.use("/finance", founderFinanceRoutes);
router.use("/marketplace", founderMarketplaceRoutes);
router.use("/product", founderProductRoutes);
router.use("/reports", founderReportsRoutes);
// router.use("/", founderQuickActionsRoutes);

// Direct mounts for calendar and summary shortcuts
router.use("/", founderDashboardRoutes);

export default router;

