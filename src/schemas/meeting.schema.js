import { z } from "zod";

const MEETING_TYPES = ["OFFLINE_VISIT", "GOOGLE_MEET", "ZOOM"];
const MEETING_STATUSES = ["SCHEDULED", "COMPLETED", "NO_SHOW", "CANCELLED"];

export const createMeetingSchema = z.object({
  body: z.object({
    leadId: z.string({ error: "leadId is required" }).uuid({ error: "leadId is required" }),
    date: z
      .string({ error: "date must be in YYYY-MM-DD format" })
      .regex(/^\d{4}-\d{2}-\d{2}$/, { message: "date must be in YYYY-MM-DD format" }),
    time: z
      .string({ error: "time must be in HH:mm format" })
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/, { message: "time must be in HH:mm format" }),
    type: z.enum(MEETING_TYPES, {
      error: `type must be one of: ${MEETING_TYPES.join(", ")}`,
    }),
    linkOrLocation: z.string().trim().optional().nullable(),
    notes: z.string().trim().optional().nullable(),
    execId: z.string().uuid({ error: "execId must be a valid user id" }).optional().nullable(),
  }),
});

export const updateMeetingSchema = z.object({
  body: z.object({
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, { message: "date must be in YYYY-MM-DD format" })
      .optional(),
    time: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/, { message: "time must be in HH:mm format" })
      .optional(),
    type: z
      .enum(MEETING_TYPES, {
        error: `type must be one of: ${MEETING_TYPES.join(", ")}`,
      })
      .optional(),
    linkOrLocation: z.string().trim().optional().nullable(),
    notes: z.string().trim().optional().nullable(),
    execId: z.string().uuid({ error: "execId must be a valid user id" }).optional().nullable(),
  }),
});

export const updateMeetingStatusSchema = z.object({
  body: z.object({
    status: z.enum(MEETING_STATUSES, {
      error: `status must be one of: ${MEETING_STATUSES.join(", ")}`,
    }),
    outcome: z.string({ invalid_type_error: "outcome must be text" }).trim().optional().nullable(),
  }),
});

