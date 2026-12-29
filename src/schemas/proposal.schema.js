import { z } from "zod";

const PROPOSAL_STATUSES = ["DRAFT", "SENT", "VIEWED", "NEGOTIATION", "SIGNED"];
const PROPOSAL_CHANNELS = ["email", "whatsapp"];

export const createProposalSchema = z.object({
  body: z
    .object({
      leadId: z.string({ error: "leadId is required" }).uuid({ error: "leadId is required" }),
      planId: z.string().uuid({ error: "planId must be a valid id" }).optional().nullable(),
      amount: z.coerce
        .number({ error: "amount must be a positive number" })
        .positive({ message: "amount must be a positive number" }),
      discount: z.coerce
        .number({ error: "discount must be a number 0 or more" })
        .nonnegative({ message: "discount must be a number 0 or more" })
        .default(0),
      terms: z.string().trim().optional().nullable(),
      validTill: z.string().optional().nullable(),
    })
    .refine((b) => !(b.discount !== undefined && b.amount !== undefined && b.discount > b.amount), {
      message: "discount cannot be more than the amount",
    }),
});

export const updateProposalSchema = z.object({
  body: z
    .object({
      planId: z.string().uuid({ error: "planId must be a valid id" }).optional().nullable(),
      amount: z.coerce
        .number({ error: "amount must be a positive number" })
        .positive({ message: "amount must be a positive number" })
        .optional(),
      discount: z.coerce
        .number({ error: "discount must be a number 0 or more" })
        .nonnegative({ message: "discount must be a number 0 or more" })
        .optional(),
      status: z
        .enum(PROPOSAL_STATUSES, {
          error: `status must be one of: ${PROPOSAL_STATUSES.join(", ")}`,
        })
        .optional(),
      terms: z.string().trim().optional().nullable(),
      validTill: z.string().optional().nullable(),
    })
    .refine(
      (b) => !(b.discount !== undefined && b.amount !== undefined && b.discount > b.amount),
      {
        message: "discount cannot be more than the amount",
      }
    ),
});

export const sendProposalSchema = z.object({
  body: z.object({
    channel: z.enum(PROPOSAL_CHANNELS, {
      error: `channel must be one of: ${PROPOSAL_CHANNELS.join(", ")}`,
    }),
  }),
});

export const signProposalSchema = z.object({
  body: z.object({
    signerName: z
      .string({ error: "signerName is required" })
      .trim()
      .min(1, { error: "signerName is required" })
      .max(100, { error: "signerName must be 100 characters or less" })
      .refine((val) => !/[<>\x00-\x1F\x7F]/.test(val), {
        message: "signerName cannot contain HTML or control characters",
      }),
    signatureImage: z
      .string({ error: "signatureImage is required (base64 PNG)" })
      .min(1, { error: "signatureImage is required (base64 PNG)" }),
  }),
});
