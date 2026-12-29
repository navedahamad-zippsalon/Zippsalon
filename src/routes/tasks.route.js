import express from "express";
import authMiddleware from "../middlewares/authMiddleware.js";
import authRoles from "../middlewares/authRole.js";
import { validate } from "../middlewares/validate.js";
import {
    createTaskSchema,
    updateTaskSchema,
    updateTaskStatusSchema,
} from "../schemas/task.schema.js";

import {
    getTasks,
    getTaskBoard,
    getTaskById,
    createTask,
    updateTask,
    updateTaskStatus,
    deleteTask,
} from "../controllers/tasks.controller.js";

const router = express.Router();

router.use(authMiddleware);

router.get("/", authRoles("tasks.read"), getTasks); // 4.1
router.get("/kanban", authRoles("tasks.read"), getTaskBoard);
router.get("/board", authRoles("tasks.read"), getTaskBoard);
router.get("/:id", authRoles("tasks.read"), getTaskById); // 4.2
router.post("/", authRoles("tasks.create"), validate(createTaskSchema), createTask); // 4.3
router.put("/:id", authRoles("tasks.update"), validate(updateTaskSchema), updateTask); // 4.4
router.put("/:id/status", authRoles("tasks.update"), validate(updateTaskStatusSchema), updateTaskStatus); // 4.5
router.delete("/:id", authRoles("tasks.delete"), deleteTask); // 4.6

export default router;
