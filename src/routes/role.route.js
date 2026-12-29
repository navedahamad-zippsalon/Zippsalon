import express from "express";
import authMiddleware from "../middlewares/authMiddleware.js";
import authRoles from "../middlewares/authRole.js";
import { validate } from "../middlewares/validate.js";
import { updateRolePermissionsSchema } from "../schemas/role.schema.js";

import {
  getAllRoles,
  updateRolePermissions,
} from "../controllers/role.controller.js";

const router = express.Router();

router.use(authMiddleware);

// GET /api/roles
router.get("/", authRoles("permissions.read"), getAllRoles);

// PUT /api/roles/:id/permissions
router.put(
  "/:id/permissions",
  authRoles("permissions.manage"),
  validate(updateRolePermissionsSchema),
  updateRolePermissions,
);

export default router;
