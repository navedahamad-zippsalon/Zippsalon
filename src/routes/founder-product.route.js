// Routes for Founder Product & Technology (Module 6)
import express from "express";
import {
  getProductKpis,
  getDauMauTrend,
  getBookingsSplit,
  getEngineeringHealth,
} from "../controllers/founder-product.controller.js";

const router = express.Router();

// 6.1 Product KPIs
router.get("/kpis", getProductKpis);

// 6.2 DAU and MAU Trend
router.get("/dau-mau", getDauMauTrend);

// 6.3 Stacked Bookings Split (App vs CRM)
router.get("/bookings-split", getBookingsSplit);

// 6.4 Engineering Health Block
router.get("/engineering-health", getEngineeringHealth);

export default router;

