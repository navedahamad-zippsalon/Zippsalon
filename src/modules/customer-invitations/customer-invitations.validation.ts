import { z } from "zod";

const inviteCodeSchema = z.string().trim().toUpperCase().regex(/^CUST-[A-Z0-9]{6}$/);

export const generateCustomerInvitationSchema = z.object({
  salonId: z.string().uuid(),
  customerName: z.string().trim().min(1).max(120).optional(),
  mobile: z.string().trim().min(5).max(20).optional(),
  email: z.string().trim().email().max(254).optional(),
  expiresAt: z.coerce.date().nullable().optional(),
  sendWhatsApp: z.boolean().optional().default(false),
  whatsAppConnectionId: z.string().uuid().optional(),
  whatsAppTemplateId: z.string().uuid().optional(),
}).strict().superRefine((value, context) => {
  if (value.expiresAt && value.expiresAt <= new Date()) {
    context.addIssue({ code: "custom", path: ["expiresAt"], message: "Expiration must be in the future." });
  }
});

export const customerInvitationCodeSchema = z.object({
  inviteCode: inviteCodeSchema,
  inviteToken: z.string().trim().min(32).max(256).optional(),
  mobile: z.string().trim().min(5).max(20).optional(),
  email: z.string().trim().email().max(254).optional(),
}).strict();

export const acceptCustomerInvitationSchema = z.object({
  inviteCode: inviteCodeSchema,
  inviteToken: z.string().trim().min(32).max(256).optional(),
}).strict();

export const customerInvitationListSchema = z.object({
  salonId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional(),
  status: z.enum(["PENDING", "ACCEPTED", "EXPIRED", "REVOKED"]).optional(),
}).strict();
