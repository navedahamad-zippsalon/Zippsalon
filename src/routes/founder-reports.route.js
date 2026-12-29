// Routes for Founder Reports (Module 9)
import express from "express";
import {
  getReports,
  downloadReport,
  generateReport,
  getReportJobStatus,
  emailReport,
} from "../controllers/founder-reports.controller.js";

const router = express.Router();

// 9.1 Report catalogue & history
router.get("/", getReports);

// 9.2 Download or export report
router.get("/:type/download", downloadReport);

// 9.3 Async report generation (202 Accepted)
router.post("/generate", generateReport);

// 9.4 Poll job status
router.get("/jobs/:jobId", getReportJobStatus);

// 9.5 Email report dispatch
router.post("/email", emailReport);

export default router;

