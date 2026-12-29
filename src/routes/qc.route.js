import express from "express";
import authMiddleware from "../middlewares/authMiddleware.js";
import authRoles from "../middlewares/authRole.js";
import { validate } from "../middlewares/validate.js";
import { qcDecisionSchema, onboardingStageSchema } from "../schemas/qc.schema.js";
import { getQcSubmissions, getQcDetails, decideQc, changeOnboardingStage } from "../controllers/qc.controller.js";

const router = express.Router();
router.use(authMiddleware);
router.use(authRoles("qc.read"));
router.get("/", getQcSubmissions);
router.put("/salons/:id/stage", authRoles("qc.onboarding"), validate(onboardingStageSchema), changeOnboardingStage);
router.get("/:id", getQcDetails);
router.put("/:id/decision", validate(qcDecisionSchema), (req, res, next) => {
  const permission = req.body.decision === "approve" ? "qc.approve" : "qc.decline";
  return authRoles(permission)(req, res, next);
}, decideQc);
export default router;
