import { z } from "zod";

const validTypes = ["stages", "sources", "cities", "lost-reasons", "plans"];

export const getMastersSchema = z.object({
  params: z.object({
    type: z.enum(validTypes, {
      error: `Type must be one of: ${validTypes.join(", ")}`,
    }),
  }),
});

export const createMasterSchema = z.object({
  params: z.object({
    type: z.enum(validTypes, {
      error: `Type must be one of: ${validTypes.join(", ")}`,
    }),
  }),
  body: z.object({
    label: z
      .string({ error: "Label is required" })
      .trim()
      .min(1, { error: "Label is required" }),
    sortOrder: z
      .number({ error: "sortOrder must be a whole number" })
      .int({ message: "sortOrder must be a whole number" })
      .optional(),
  }),
});

export const updateMasterSchema = z.object({
  params: z.object({
    type: z.enum(validTypes, {
      error: `Type must be one of: ${validTypes.join(", ")}`,
    }),
    id: z.string().uuid({ error: "Master value not found" }),
  }),
  body: z.object({
    label: z.string().trim().min(1, { error: "Label cannot be empty" }).optional(),
    sortOrder: z
      .number({ error: "sortOrder must be a whole number" })
      .int({ message: "sortOrder must be a whole number" })
      .optional(),
    active: z.boolean({ invalid_type_error: "active must be true or false" }).optional(),
  }),
});

