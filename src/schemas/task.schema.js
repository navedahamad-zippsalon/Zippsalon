import { z } from "zod";

const PRIORITIES = ["HIGH", "MEDIUM", "LOW"];
const TASK_STATUSES = ["TODO", "IN_PROGRESS", "DONE"];

export const createTaskSchema = z.object({
  body: z.object({
    title: z
      .string({ error: "title is required" })
      .trim()
      .min(1, { error: "title is required" })
      .max(200, { error: "title must be 200 characters or less" }),
    leadId: z.string().uuid({ error: "leadId must be a valid id" }).optional().nullable(),
    assigneeId: z.string().uuid({ error: "assigneeId must be a valid user id" }).optional().nullable(),
    priority: z
      .enum(PRIORITIES, { error: `priority must be one of: ${PRIORITIES.join(", ")}` })
      .default("MEDIUM"),
    dueDate: z.string().optional().nullable(),
  }),
});

export const updateTaskSchema = z.object({
  body: z.object({
    title: z
      .string()
      .trim()
      .min(1, { error: "title is required" })
      .max(200, { error: "title must be 200 characters or less" })
      .optional(),
    leadId: z.string().uuid({ error: "leadId must be a valid id" }).optional().nullable(),
    assigneeId: z.string().uuid({ error: "assigneeId must be a valid user id" }).optional().nullable(),
    priority: z
      .enum(PRIORITIES, { error: `priority must be one of: ${PRIORITIES.join(", ")}` })
      .optional(),
    dueDate: z.string().optional().nullable(),
    status: z
      .enum(TASK_STATUSES, { error: `status must be one of: ${TASK_STATUSES.join(", ")}` })
      .optional(),
  }),
});

export const updateTaskStatusSchema = z.object({
  body: z.object({
    status: z.enum(TASK_STATUSES, {
      error: `status must be one of: ${TASK_STATUSES.join(", ")}`,
    }),
  }),
});
