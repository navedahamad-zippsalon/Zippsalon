import express from "express";
import authMiddleware from "../middlewares/authMiddleware.js";
import authRoles from "../middlewares/authRole.js";
import { validate } from "../middlewares/validate.js";
import {
  getMastersSchema,
  createMasterSchema,
  updateMasterSchema,
} from "../schemas/master.schema.js";

import {
  getMasters,
  createMaster,
  updateMaster,
  deleteMaster,
} from "../controllers/master.controller.js";

const router = express.Router();

router.use(authMiddleware);

// GET /api/masters/:type
router.get("/:type", authRoles("masters.read"), validate(getMastersSchema), getMasters);

// POST /api/masters/:type
router.post("/:type", authRoles("masters.manage"), validate(createMasterSchema), createMaster);

// PUT /api/masters/:type/:id
router.put("/:type/:id", authRoles("masters.manage"), validate(updateMasterSchema), updateMaster);

// DELETE /api/masters/:type/:id
router.delete("/:type/:id", authRoles("masters.manage"), deleteMaster);

export default router;
