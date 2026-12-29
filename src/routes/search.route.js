import express from "express";
import authMiddleware from "../middlewares/authMiddleware.js";
import authRoles from "../middlewares/authRole.js";

import { globalSearch } from "../controllers/search.controller.js";

const router = express.Router();

router.use(authMiddleware);

router.get("/", authRoles("search.use"), globalSearch); // 12.1

export default router;