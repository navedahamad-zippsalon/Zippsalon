import express from "express";
import authMiddleware from "../middlewares/authMiddleware.js";
import authRoles from "../middlewares/authRole.js";

import {
    getCityRevenue,
    getLostReasons,
    downloadReport,
    emailReport,
} from "../controllers/reports.controller.js";

const router = express.Router();

router.use(authMiddleware);

router.get("/city-revenue", authRoles("reports.read"), getCityRevenue); // 7.1
router.get("/lost-reasons", authRoles("reports.read"), getLostReasons); // 7.2
router.get("/:type/download", authRoles("reports.download"), downloadReport); // 7.3
router.post("/email", authRoles("reports.email"), emailReport); // 7.4

export default router;
