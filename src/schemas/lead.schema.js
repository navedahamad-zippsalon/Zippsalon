import { z } from "zod";
import { parseFlexibleDate } from "../lib/helpers.js";

const flexibleDateField = (fieldName) =>
  z
    .any()
    .optional()
    .nullable()
    .transform((val, ctx) => {
      if (val === undefined) return undefined;
      if (val === null) return null;
      if (typeof val === "string" && (val.trim() === "" || val.trim().toLowerCase() === "null")) {
        return null;
      }
      const parsed = parseFlexibleDate(val);
      if (!parsed) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${fieldName} must be a valid date`,
        });
        return z.NEVER;
      }
      return parsed;
    });

const PRIORITIES = ["HIGH", "MEDIUM", "LOW"];
const LEAD_STATUSES = ["ACTIVE", "ARCHIVED"];
const RISK_LEVELS = ["LOW", "MEDIUM", "HIGH"];
const TIMELINE_TYPES = [
  "call",
  "visit",
  "demo",
  "meeting",
  "whatsapp",
  "email",
  "note",
  "other",
];
const CHECKLIST_KEYS = [
  "gst",
  "pan",
  "agreement",
  "payment",
  "documents",
  "menu",
  "staff",
  "brandAssets",
  "googleBusinessProfile",
];

export const createLeadSchema = z.object({
  body: z.object({
    salon: z
      .string({ required_error: "salon is required" })
      .trim()
      .min(1, "salon cannot be empty")
      .max(150, "salon must be 150 characters or less")
      .refine((val) => !/[<>\x00-\x1F\x7F]/.test(val), {
        message: "salon cannot contain HTML or control characters",
      }),
    owner: z
      .string({ required_error: "owner is required" })
      .trim()
      .min(1, "owner cannot be empty")
      .max(100, "owner must be 100 characters or less")
      .refine((val) => !/[<>\x00-\x1F\x7F]/.test(val), {
        message: "owner cannot contain HTML or control characters",
      }),
    mobile: z
      .string({ required_error: "mobile is required" })
      .trim()
      .min(1, "mobile cannot be empty")
      .regex(/^\+?[0-9\s-]{7,15}$/, "Mobile number is not valid"),
    email: z
      .string()
      .trim()
      .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Email is not valid")
      .optional()
      .nullable(),
    state: z.string().trim().optional().nullable(),
    address: z.string().trim().optional().nullable(),
    gst: z.string().trim().toUpperCase().optional().nullable(),
    pan: z.string().trim().toUpperCase().optional().nullable(),
    salonType: z.string().trim().optional().nullable(),
    currentSoftware: z.string().trim().optional().nullable(),
    competitor: z.string().trim().optional().nullable(),
    painPoints: z.string().trim().optional().nullable(),
    requirements: z.string().trim().optional().nullable(),
    cityId: z.string().uuid("cityId must be a valid id").optional().nullable(),
    sourceId: z.string().uuid("sourceId must be a valid id").optional().nullable(),
    staff: z
      .number({ invalid_type_error: "staff must be a whole number (0 or more)" })
      .int("staff must be a whole number (0 or more)")
      .nonnegative("staff must be a whole number (0 or more)")
      .optional()
      .nullable(),
    branches: z
      .number({ invalid_type_error: "branches must be a whole number (0 or more)" })
      .int("branches must be a whole number (0 or more)")
      .nonnegative("branches must be a whole number (0 or more)")
      .optional()
      .nullable(),
    expectedRevenue: z
      .number({ invalid_type_error: "expectedRevenue must be a number (0 or more)" })
      .nonnegative("expectedRevenue must be a number (0 or more)")
      .optional()
      .nullable(),
    monthlyRevenue: z
      .number({ invalid_type_error: "monthlyRevenue must be a number (0 or more)" })
      .nonnegative("monthlyRevenue must be a number (0 or more)")
      .optional()
      .nullable(),
    priority: z
      .enum(PRIORITIES, {
        errorMap: () => ({ message: `priority must be one of: ${PRIORITIES.join(", ")}` }),
      })
      .optional(),
    status: z
      .enum(LEAD_STATUSES, {
        errorMap: () => ({ message: `status must be one of: ${LEAD_STATUSES.join(", ")}` }),
      })
      .optional(),
    riskLevel: z
      .enum(RISK_LEVELS, {
        errorMap: () => ({ message: `riskLevel must be one of: ${RISK_LEVELS.join(", ")}` }),
      })
      .optional()
      .nullable(),
    nextFollowup: flexibleDateField("nextFollowup"),
    expectedCloseDate: flexibleDateField("expectedCloseDate"),
  }),
});

export const updateLeadSchema = z.object({
  body: z.object({
    salon: z
      .string()
      .trim()
      .min(1, "salon cannot be empty")
      .max(150, "salon must be 150 characters or less")
      .refine((val) => !/[<>\x00-\x1F\x7F]/.test(val), {
        message: "salon cannot contain HTML or control characters",
      })
      .optional(),
    owner: z
      .string()
      .trim()
      .min(1, "owner cannot be empty")
      .max(100, "owner must be 100 characters or less")
      .refine((val) => !/[<>\x00-\x1F\x7F]/.test(val), {
        message: "owner cannot contain HTML or control characters",
      })
      .optional(),
    mobile: z
      .string()
      .trim()
      .min(1, "mobile cannot be empty")
      .regex(/^\+?[0-9\s-]{7,15}$/, "Mobile number is not valid")
      .optional(),
    email: z
      .string()
      .trim()
      .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Email is not valid")
      .optional()
      .nullable(),
    state: z.string().trim().optional().nullable(),
    address: z.string().trim().optional().nullable(),
    gst: z.string().trim().toUpperCase().optional().nullable(),
    pan: z.string().trim().toUpperCase().optional().nullable(),
    salonType: z.string().trim().optional().nullable(),
    currentSoftware: z.string().trim().optional().nullable(),
    competitor: z.string().trim().optional().nullable(),
    painPoints: z.string().trim().optional().nullable(),
    requirements: z.string().trim().optional().nullable(),
    cityId: z.string().uuid("cityId must be a valid id").optional().nullable(),
    sourceId: z.string().uuid("sourceId must be a valid id").optional().nullable(),
    staff: z
      .number({ invalid_type_error: "staff must be a whole number (0 or more)" })
      .int("staff must be a whole number (0 or more)")
      .nonnegative("staff must be a whole number (0 or more)")
      .optional()
      .nullable(),
    branches: z
      .number({ invalid_type_error: "branches must be a whole number (0 or more)" })
      .int("branches must be a whole number (0 or more)")
      .nonnegative("branches must be a whole number (0 or more)")
      .optional()
      .nullable(),
    expectedRevenue: z
      .number({ invalid_type_error: "expectedRevenue must be a number (0 or more)" })
      .nonnegative("expectedRevenue must be a number (0 or more)")
      .optional()
      .nullable(),
    monthlyRevenue: z
      .number({ invalid_type_error: "monthlyRevenue must be a number (0 or more)" })
      .nonnegative("monthlyRevenue must be a number (0 or more)")
      .optional()
      .nullable(),
    priority: z
      .enum(PRIORITIES, {
        errorMap: () => ({ message: `priority must be one of: ${PRIORITIES.join(", ")}` }),
      })
      .optional(),
    status: z
      .enum(LEAD_STATUSES, {
        errorMap: () => ({ message: `status must be one of: ${LEAD_STATUSES.join(", ")}` }),
      })
      .optional(),
    riskLevel: z
      .enum(RISK_LEVELS, {
        errorMap: () => ({ message: `riskLevel must be one of: ${RISK_LEVELS.join(", ")}` }),
      })
      .optional()
      .nullable(),
    nextFollowup: flexibleDateField("nextFollowup"),
    expectedCloseDate: flexibleDateField("expectedCloseDate"),
  }),
});

export const updateStageSchema = z.object({
  body: z.object({
    stageId: z.string({ required_error: "stageId is required" }).uuid("stageId is required"),
    lostReasonId: z.string().uuid("lostReasonId must be a valid id").optional().nullable(),
    comment: z.string({ invalid_type_error: "comment must be text" }).trim().optional().nullable(),
  }),
});

export const assignLeadSchema = z.object({
  body: z.object({
    execId: z.string({ required_error: "execId is required" }).uuid("execId is required"),
  }),
});

export const addTimelineSchema = z.object({
  body: z.object({
    type: z.enum(TIMELINE_TYPES, {
      errorMap: () => ({ message: `type must be one of: ${TIMELINE_TYPES.join(", ")}` }),
    }),
    text: z.string({ required_error: "text is required" }).trim().min(1, "text is required"),
    sub: z.string().trim().optional().nullable(),
  }),
});

export const updateChecklistSchema = z.object({
  body: z.object({
    key: z.enum(CHECKLIST_KEYS, {
      errorMap: () => ({ message: `key must be one of: ${CHECKLIST_KEYS.join(", ")}` }),
    }),
    done: z.boolean({
      required_error: "done must be true or false",
      invalid_type_error: "done must be true or false",
    }),
  }),
});

export const noteSchema = z.object({
  body: z.object({
    text: z
      .string({ required_error: "text is required" })
      .trim()
      .min(1, "text is required")
      .max(5000, "text is too long (max 5000 characters)"),
  }),
});
