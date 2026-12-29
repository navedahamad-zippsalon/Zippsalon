import express from "express";
import authMiddleware from "../middlewares/authMiddleware.js";
import authRoles from "../middlewares/authRole.js";
import { getQcSubmissions, getQcDetails } from "../controllers/qc.controller.js";
import { decideFounder } from "../controllers/qc.controller.js";
import { qcDecisionSchema } from "../schemas/qc.schema.js";
import { validate } from "../middlewares/validate.js";

import {
  getAcquisitionKpis,
  getAcquisitionFunnel,
  getAcquisitionOnboardingTime,
  getAcquisitionSalons,
} from "../controllers/founder-acquisition.controller.js";

const router = express.Router();

router.use(authMiddleware);
router.use(authRoles("FOUNDER", "ADMIN"));

// QC-approved submissions await a separate Founder decision. No go-live transition here.
router.get("/qc-submissions", (req, res, next) => { req.founderQc = true; next(); }, getQcSubmissions);
router.get("/qc-submissions/:id", (req, res, next) => { req.founderQc = true; next(); }, getQcDetails);

// 4.1 Salons Waiting, KYC Pending, Agreement Pending, QC Pending, Go Live Pending, Avg Onboarding Time
router.get("/kpis", getAcquisitionKpis);

// 4.2 Onboarding Stage Breakdown (count of salons now in each stage)
router.get("/funnel", getAcquisitionFunnel);

// 4.3 Avg days spent in each stage vs target SLA
router.get("/onboarding-time", getAcquisitionOnboardingTime);

// 4.4 Salons in Pipeline table (stage, status, city, owner, page, limit)
router.get("/salons", getAcquisitionSalons);

// 4.5 Approve QC quick action (strictly FOUNDER and ADMIN)
router.put("/salons/:id/qc", authRoles("FOUNDER"), validate(qcDecisionSchema), decideFounder);

export default router;
