// Routes for Founder Quick Actions (Module 11)
import express from "express";
import {
  getQuickActions,
  addSalon,
  launchFeature,
} from "../controllers/founder-quick-actions.controller.js";

const router = express.Router();

// 11.1 GET /founder/quick-actions
router.get("/quick-actions", getQuickActions);

// 11.2 POST /salons
router.post("/salons", addSalon);

// 11.4 POST /founder/product/launches
router.post("/product/launches", launchFeature);

export default router;

