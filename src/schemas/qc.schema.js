import { z } from "zod";
import { ONBOARDING_STAGES } from "../lib/onboarding.js";

export const qcDecisionSchema = z.object({
  body: z.object({
    decision: z.enum(["approve", "decline"]),
    reason: z.string().trim().max(2000, "Use no more than 2000 characters")
      .refine((value) => !/[<>\x00-\x1F\x7F]/.test(value.replace(/[\t\n\r]/g, '')) &&
        !/\b(?:javascript|vbscript|data)\s*:/i.test(value), "Use plain text for the reason")
      .optional(),
  }).refine((body) => body.decision !== "decline" || Boolean(body.reason), {
    message: "A reason is required when declining a lead", path: ["reason"],
  }),
});

export const onboardingStageSchema = z.object({
  body: z.object({
    stage: z.enum(ONBOARDING_STAGES.map((item) => item.value)),
    expectedStage: z.enum(ONBOARDING_STAGES.map((item) => item.value)),
  }),
});
