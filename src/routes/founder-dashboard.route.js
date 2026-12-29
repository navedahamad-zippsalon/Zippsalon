// Routes for Founder Dashboard Home & Calendar (Module 2)
import express from "express";
import {
  getSummary,
  getKpis,
  getRevenueVsTarget,
  getMrrTrend,
  getGrowthTrend,
  getRevenueMix,
  getFunnel,
  getRenewalForecast,
  getInsights,
  getAlerts,
  getCalendar,
  createCalendarEvent,
  updateCalendarEvent,
  deleteCalendarEvent,
} from "../controllers/founder-dashboard.controller.js";

const router = express.Router();

// 2.1 Summary for first paint
router.get("/summary", getSummary);

// 2.2 18 KPI cards in 3 groups
router.get("/kpis", getKpis);

// 2.3 Monthly Revenue vs Target
router.get("/revenue-vs-target", getRevenueVsTarget);

// 2.4 MRR Trend
router.get("/mrr-trend", getMrrTrend);

// 2.5 Salons vs Customers growth
router.get("/growth-trend", getGrowthTrend);

// 2.6 Revenue mix by line of business
router.get("/revenue-mix", getRevenueMix);

// 2.7 Quarterly funnel
router.get("/funnel", getFunnel);

// 2.8 Renewal forecast
router.get("/renewal-forecast", getRenewalForecast);

// 2.9 Insights
router.get("/insights", getInsights);

// 2.10 Alerts
router.get("/alerts", getAlerts);

// 2.11 - 2.14 Calendar CRUD
router.get("/calendar", getCalendar);
router.post("/calendar", createCalendarEvent);
router.put("/calendar/:id", updateCalendarEvent);
router.delete("/calendar/:id", deleteCalendarEvent);

export default router;

