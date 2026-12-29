// Routes for Founder Marketplace (Module 8)
import express from "express";
import {
  getMarketplaceKpis,
  getMarketplaceGmvTrend,
  getMarketplaceCategories,
  getMarketplaceVendors,
} from "../controllers/founder-marketplace.controller.js";

const router = express.Router();

// 8.1 Marketplace KPIs
router.get("/kpis", getMarketplaceKpis);

// 8.2 GMV Trend
router.get("/gmv-trend", getMarketplaceGmvTrend);

// 8.3 Categories breakdown
router.get("/categories", getMarketplaceCategories);

// 8.4 Vendors table
router.get("/vendors", getMarketplaceVendors);

export default router;

