// Routes for Current User Preferences (/me)
import express from "express";
import authMiddleware from "../middlewares/authMiddleware.js";
import { getPreferences, updatePreferences } from "../controllers/me.controller.js";

const router = express.Router();

router.use(authMiddleware);

// 1.5 GET /me/preferences
router.get("/preferences", getPreferences);

// 1.6 PUT /me/preferences
router.put("/preferences", updatePreferences);

export default router;

