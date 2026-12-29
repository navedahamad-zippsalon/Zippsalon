import { z } from "zod";
import { UserRole } from "../../generated/prisma/enums.ts";

const safeNameRegex = /^[\p{L}\p{N}\s.'\x2D]+$/u;

export const registerSchema = z.object({
  body: z.object({
    name: z
      .string({ error: "Name, email, mobile, and password are required" })
      .trim()
      .min(1, { error: "Name, email, mobile, and password are required" })
      .max(100, { error: "Name must be 100 characters or less" })
      .refine((val) => !/[<>\x00-\x1F\x7F]/.test(val), {
        message: "Name cannot contain HTML or control characters",
      })
      .refine((val) => safeNameRegex.test(val), {
        message: "Name contains invalid characters",
      })
      .transform((val) => val.replace(/\s+/g, " ")),
    email: z
      .string({ error: "Name, email, mobile, and password are required" })
      .trim()
      .min(1, { error: "Name, email, mobile, and password are required" }),
    mobile: z
      .string({ error: "Name, email, mobile, and password are required" })
      .trim()
      .min(1, { error: "Name, email, mobile, and password are required" }),
    password: z
      .string({ error: "Name, email, mobile, and password are required" })
      .min(4, { error: "Password must be at least 4 characters" }),
    role: z.nativeEnum(UserRole, { error: "Invalid user role" }).optional(),
  }),
});

export const loginSchema = z.object({
  body: z
    .object({
      email: z.string().trim().optional(),
      emailOrMobile: z.string().trim().optional(),
      password: z
        .string({ error: "Email or mobile and password are required" })
        .min(1, { error: "Email or mobile and password are required" }),
    })
    .refine((b) => !!(b.email || b.emailOrMobile), {
      message: "Email or mobile and password are required",
    }),
});

export const refreshSchema = z.object({
  body: z.object({
    refreshToken: z
      .string({ error: "Refresh token is required" })
      .min(1, { error: "Refresh token is required" }),
  }),
});

export const logoutSchema = z.object({
  body: z.object({
    refreshToken: z
      .string({ error: "Refresh token is required" })
      .min(1, { error: "Refresh token is required" }),
  }),
});

export const forgotPasswordSchema = z.object({
  body: z.object({
    email: z
      .string({ error: "Email is required" })
      .trim()
      .min(1, { error: "Email is required" }),
  }),
});

export const resetPasswordSchema = z
  .object({
    params: z
      .object({
        token: z.string().optional(),
      })
      .optional(),
    body: z.object({
      token: z.string().optional(),
      password: z.string().optional(),
      newPassword: z.string().optional(),
    }),
  })
  .refine(
    (data) => {
      const token = data.params?.token || data.body?.token;
      const pw = data.body?.newPassword ?? data.body?.password;
      return !!(token && typeof token === "string" && pw && typeof pw === "string");
    },
    { message: "Token and newPassword are required" }
  );
