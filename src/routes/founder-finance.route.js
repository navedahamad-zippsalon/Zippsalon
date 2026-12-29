// Routes for Founder Finance (Module 7)
import express from "express";
import {
  getFinanceKpis,
  getFinancePnl,
  getRunwayProjection,
  getFinanceSummary,
  createInvoice,
} from "../controllers/founder-finance.controller.js";

const router = express.Router();

// 7.1 Finance KPIs
router.get("/kpis", getFinanceKpis);

// 7.2 Revenue vs Expense vs Profit bars
router.get("/pnl", getFinancePnl);

// 7.3 Cash Runway Projection (12 months)
router.get("/runway-projection", getRunwayProjection);

// 7.4 Monthly Financial Summary table
router.get("/summary", getFinanceSummary);

// 7.5 Create Invoice quick action
router.post("/invoices", createInvoice);

export default router;

