import { z } from "zod";

const money = z.coerce.number().finite().min(0).max(9999999999.99)
  .refine((value) => Math.abs(Math.round(value * 100) - value * 100) < 0.000001);
const positiveMoney = money.refine((value) => value > 0);

export const referralSettingsSchema = z.object({
  walletRedemptionEnabled: z.boolean(),
  minimumRedemptionAmount: positiveMoney,
  maximumRedemptionPerTransaction: positiveMoney,
  maximumDailyRedemption: positiveMoney,
  maximumMonthlyRedemption: positiveMoney,
  maximumWalletUsagePercentage: z.coerce.number().finite().min(0).max(100),
  minimumOrderAmount: money,
  eligibleTransactionTypes: z.array(z.enum(["BOOKING"])).min(1).max(1),
  referralRewardEnabled: z.boolean(),
  referredCustomerReward: money,
  referrerReward: money,
  rewardEligibilityCondition: z.enum(["REGISTRATION_OTP", "FIRST_BOOKING", "FIRST_COMPLETED_PAID_BOOKING"]),
}).strict().superRefine((value, context) => {
  if (value.maximumDailyRedemption < value.minimumRedemptionAmount) {
    context.addIssue({ code: "custom", path: ["maximumDailyRedemption"], message: "Daily limit cannot be below the minimum redemption." });
  }
  if (value.maximumMonthlyRedemption < value.maximumDailyRedemption) {
    context.addIssue({ code: "custom", path: ["maximumMonthlyRedemption"], message: "Monthly limit cannot be below the daily limit." });
  }
  if (value.maximumRedemptionPerTransaction < value.minimumRedemptionAmount) {
    context.addIssue({ code: "custom", path: ["maximumRedemptionPerTransaction"], message: "Per-transaction limit cannot be below the minimum redemption." });
  }
});

export const referralWalletQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional(),
  status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
}).strict();

export const walletAdjustmentSchema = z.object({
  direction: z.enum(["CREDIT", "DEBIT"]),
  amount: positiveMoney,
  reason: z.string().trim().min(3).max(500),
  adminRemarks: z.string().trim().max(1000).optional(),
  referenceId: z.string().trim().max(120).optional(),
  idempotencyKey: z.string().trim().min(8).max(120).optional(),
}).strict();

export const walletTransactionHistoryQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  startAt: z.coerce.date().optional(),
  endAt: z.coerce.date().optional(),
  status: z.enum(["PENDING", "COMPLETED", "FAILED", "REVERSED"]).optional(),
}).strict().superRefine((value, context) => {
  if (value.startAt && value.endAt && value.startAt > value.endAt) {
    context.addIssue({ code: "custom", path: ["endAt"], message: "End date must be after start date." });
  }
});

export const walletRedemptionHistoryQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  customerId: z.string().uuid().optional(),
  search: z.string().trim().max(100).optional(),
  status: z.enum(["PENDING", "COMPLETED", "FAILED", "REVERSED"]).optional(),
  startAt: z.coerce.date().optional(),
  endAt: z.coerce.date().optional(),
  minimumAmount: money.optional(),
  maximumAmount: money.optional(),
}).strict().superRefine((value, context) => {
  if (value.startAt && value.endAt && value.startAt > value.endAt) {
    context.addIssue({ code: "custom", path: ["endAt"], message: "End date must be after start date." });
  }
  if (value.minimumAmount !== undefined && value.maximumAmount !== undefined && value.minimumAmount > value.maximumAmount) {
    context.addIssue({ code: "custom", path: ["maximumAmount"], message: "Maximum amount cannot be below the minimum amount." });
  }
});

