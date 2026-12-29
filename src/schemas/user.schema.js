import { z } from "zod";
import { UserRole } from "../../generated/prisma/enums.ts";

const safeNameRegex = /^[\p{L}\p{N}\s.'\x2D]+$/u;

export const createUserSchema = z.object({
  body: z.object({
    name: z
      .string({ error: "Name, email, role, and password are required" })
      .trim()
      .min(1, { error: "Name, email, role, and password are required" })
      .max(100, { error: "Name must be 100 characters or less" })
      .refine((val) => !/[<>\x00-\x1F\x7F]/.test(val), {
        message: "Name cannot contain HTML or control characters",
      })
      .refine((val) => safeNameRegex.test(val), {
        message: "Name contains invalid characters",
      })
      .transform((val) => val.replace(/\s+/g, " ")),
    email: z
      .string({ error: "Name, email, role, and password are required" })
      .trim()
      .min(1, { error: "Name, email, role, and password are required" }),
    role: z.nativeEnum(UserRole, { error: "Name, email, role, and password are required" }),
    password: z
      .string({ error: "Name, email, role, and password are required" })
      .min(1, { error: "Name, email, role, and password are required" }),
    mobile: z.string().trim().optional().nullable(),
    region: z.string().trim().optional().nullable(),
    city: z.string().trim().optional().nullable(),
  }).transform((b) => ({
    ...b,
    region: b.region ?? b.city ?? null,
  })),
});

export const updateUserSchema = z.object({
  body: z.object({
    name: z
      .string({ error: "Name must be text" })
      .trim()
      .min(1, { error: "Name cannot be empty" })
      .max(100, { error: "Name must be 100 characters or less" })
      .refine((val) => !/[<>\x00-\x1F\x7F]/.test(val), {
        message: "Name cannot contain HTML or control characters",
      })
      .refine((val) => safeNameRegex.test(val), {
        message: "Name contains invalid characters",
      })
      .transform((val) => val.replace(/\s+/g, " "))
      .optional(),
    email: z.string().trim().min(1).optional(),
    role: z.nativeEnum(UserRole, { error: "Invalid user role" }).optional(),
    mobile: z.string().trim().optional().nullable(),
    region: z.string().trim().optional().nullable(),
    city: z.string().trim().optional().nullable(),
    password: z.string().optional(),
  }).transform((b) => ({
    ...b,
    region: b.region !== undefined ? b.region : (b.city !== undefined ? b.city : undefined),
  })),
});
