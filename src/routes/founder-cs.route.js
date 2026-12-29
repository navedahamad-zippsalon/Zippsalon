// Routes for Founder Customer Success (Module 5)
import express from "express";
import {
  getCsKpis,
  getNpsTrend,
  getTicketsTrend,
  getLowHealthAccounts,
  updateAccountAction,
} from "../controllers/founder-cs.controller.js";

const router = express.Router();

// 5.1 CS KPIs
router.get("/kpis", getCsKpis);

// 5.2 NPS Trend
router.get("/nps-trend", getNpsTrend);

// 5.3 Tickets & SLA Breaches Trend
router.get("/tickets-trend", getTicketsTrend);

// 5.4 Low Health Accounts (< 55)
router.get("/low-health-accounts", getLowHealthAccounts);

// 5.5 Set next outreach action
router.put("/accounts/:salonId/action", updateAccountAction);

export default router;

