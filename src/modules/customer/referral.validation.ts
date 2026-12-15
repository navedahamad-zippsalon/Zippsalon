import { z } from "zod";

const nonNegativeAmount = z.coerce.number().finite().min(0);
const positiveLimit = z.coerce.number().int().min(1).nullable().optional();
const referralCode = z.string().trim().toUpperCase().regex(/^[A-Z0-9]{8}$/);

export const referralCodeInputSchema = z.object({
  referralCode: referralCode.optional(),
  code: referralCode.optional(),
}).strict().refine((value) => Boolean(value.referralCode || value.code), {
  path: ["referralCode"],
  message: "Referral code is required.",
});

export const referralHistoryQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
}).strict();

export const customerWalletRedemptionHistoryQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
}).strict();

export const customerWalletRedeemSchema = z.object({
  amount: z.coerce.number().finite().positive().max(9999999999.99)
    .refine((value) => Math.abs(Math.round(value * 100) - value * 100) < 0.000001),
  bookingId: z.string().uuid(),
}).strict();

export const referralCampaignSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(2000).nullable().optional(),
  referredCustomerRewardAmount: nonNegativeAmount.default(25),
  referrerRewardAmount: nonNegativeAmount.default(0),
  currency: z.literal("INR").default("INR"),
  isActive: z.boolean().default(false),
  startAt: z.coerce.date().nullable().optional(),
  endAt: z.coerce.date().nullable().optional(),
  eligibilityCondition: z.enum(["REGISTRATION_OTP", "FIRST_BOOKING", "FIRST_COMPLETED_PAID_BOOKING"]).default("REGISTRATION_OTP"),
  minimumQualifyingAmount: nonNegativeAmount.default(0),
  maximumReferralsPerCustomer: positiveLimit,
  maximumRewardBudget: nonNegativeAmount.positive().nullable().optional(),
  perCustomerRewardLimit: nonNegativeAmount.positive().nullable().optional(),
  termsAndConditions: z.string().trim().max(10000).nullable().optional(),
}).strict().superRefine((value, context) => {
  if (value.startAt && value.endAt && value.startAt >= value.endAt) {
    context.addIssue({ code: "custom", path: ["endAt"], message: "Campaign end date must be after its start date." });
  }
  if (value.eligibilityCondition !== "FIRST_COMPLETED_PAID_BOOKING" && value.minimumQualifyingAmount > 0) {
    context.addIssue({ code: "custom", path: ["minimumQualifyingAmount"], message: "A minimum qualifying amount requires completed paid booking eligibility." });
  }
});

export const referralCampaignStatusSchema = z.object({
  isActive: z.boolean().optional(),
  status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
}).strict().refine((value) => value.isActive !== undefined || value.status !== undefined, {
  message: "Campaign status is required.",
});

export const referralCampaignListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
}).strict();

export const adminReferralQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  name: z.string().trim().max(120).optional(),
  referralCode: z.string().trim().max(30).optional(),
  referrerCustomerId: z.string().uuid().optional(),
  referredCustomerId: z.string().uuid().optional(),
  mobile: z.string().trim().max(20).optional(),
  campaignId: z.string().uuid().optional(),
  status: z.enum(["PENDING", "QUALIFIED", "REWARDED", "EXPIRED", "CANCELLED"]).optional(),
  rewardStatus: z.enum(["PENDING", "PAID", "CANCELLED"]).optional(),
  minimumRewardAmount: nonNegativeAmount.optional(),
  maximumRewardAmount: nonNegativeAmount.optional(),
  startAt: z.coerce.date().optional(),
  endAt: z.coerce.date().optional(),
}).strict().superRefine((value, context) => {
  if (value.startAt && value.endAt && value.startAt > value.endAt) {
    context.addIssue({ code: "custom", path: ["endAt"], message: "End date must be after start date." });
  }
  if (value.minimumRewardAmount !== undefined && value.maximumRewardAmount !== undefined
    && value.minimumRewardAmount > value.maximumRewardAmount) {
    context.addIssue({ code: "custom", path: ["maximumRewardAmount"], message: "Maximum reward amount must be greater than or equal to the minimum." });
  }
});

export const referralCustomerQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional(),
}).strict();

export const referralWalletTransactionsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  customerId: z.string().uuid().optional(),
  campaignId: z.string().uuid().optional(),
  status: z.enum(["PENDING", "COMPLETED", "FAILED", "REVERSED"]).optional(),
  startAt: z.coerce.date().optional(),
  endAt: z.coerce.date().optional(),
}).strict().superRefine((value, context) => {
  if (value.startAt && value.endAt && value.startAt > value.endAt) {
    context.addIssue({ code: "custom", path: ["endAt"], message: "End date must be after start date." });
  }
});

export const rejectReferralSchema = z.object({
  reason: z.string().trim().min(3).max(500),
}).strict();
