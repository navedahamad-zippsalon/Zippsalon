import express from "express";
import authMiddleware from "../middlewares/authMiddleware.js";
import authRoles from "../middlewares/authRole.js";
import { validate } from "../middlewares/validate.js";
import { createUserSchema, updateUserSchema } from "../schemas/user.schema.js";

import {
  getAllUsers,
  getUserById,
  createUser,
  updateUser,
  deactivateUser,
} from "../controllers/user.controller.js";

const router = express.Router();

router.use(authMiddleware);

// GET /api/user
router.get("/", authRoles("users.read"), getAllUsers);

// GET /api/user/:id
router.get("/:id", authRoles("users.read"), getUserById);

// POST /api/user/
router.post("/", authRoles("users.create"), validate(createUserSchema), createUser);

// PUT /api/user/:id
router.put("/:id", authRoles("users.update"), validate(updateUserSchema), updateUser);

// DELETE /api/user/:id (deactivate / soft delete)
router.delete("/:id", authRoles("users.delete"), deactivateUser);

// PATCH /api/user/:id or /api/user/:id/status (toggle active status flag)
router.patch("/:id", authRoles("users.delete"), deactivateUser);
router.patch("/:id/status", authRoles("users.delete"), deactivateUser);

export default router;
