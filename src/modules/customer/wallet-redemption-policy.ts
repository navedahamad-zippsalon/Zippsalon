import { Prisma } from "@prisma/client";
import { prisma } from "../../infrastructure/database/prisma";

type SettingsClient = typeof prisma | Prisma.TransactionClient;

export const defaultReferralSettings = {
  id: "default",
  walletRedemptionEnabled: true,
  minimumRedemptionAmount: 10,
  maximumRedemptionPerTransaction: 100,
  maximumDailyRedemption: 300,
  maximumMonthlyRedemption: 2000,
  maximumWalletUsagePercentage: 50,
  minimumOrderAmount: 100,
  eligibleTransactionTypes: ["BOOKING"],
  referralRewardEnabled: true,
  referredCustomerReward: 25,
  referrerReward: 0,
  rewardEligibilityCondition: "REGISTRATION_OTP" as const,
};

export function getWalletRedemptionSettings(db: SettingsClient = prisma) {
  return db.referralSettings.upsert({
    where: { id: "default" },
    create: defaultReferralSettings,
    update: {},
  });
}

const toCents = (amount: number) => Math.round(amount * 100);
const fromCents = (amount: number) => amount / 100;

export function calculateRedeemableAmount(input: {
  availableBalance: number;
  bookingBalance: number;
  eligibleOrderAmount: number;
  requestedAmount?: number;
  maximumPerTransaction: number;
  remainingDailyLimit: number;
  remainingMonthlyLimit: number;
  maximumWalletUsagePercentage: number;
}) {
  const percentageBasisPoints = Math.round(input.maximumWalletUsagePercentage * 100);
  const walletUsageLimit = Math.floor(toCents(input.eligibleOrderAmount) * percentageBasisPoints / 10_000);
  const requestedLimit = input.requestedAmount === undefined
    ? Number.MAX_SAFE_INTEGER
    : toCents(input.requestedAmount);
  const cents = Math.min(
    toCents(input.availableBalance),
    toCents(input.bookingBalance),
    requestedLimit,
    toCents(input.maximumPerTransaction),
    toCents(input.remainingDailyLimit),
    toCents(input.remainingMonthlyLimit),
    walletUsageLimit,
  );
  return fromCents(Math.max(0, cents));
}

export function getIndiaRedemptionPeriods(now = new Date()) {
  const indiaTime = new Date(now.getTime() + 330 * 60_000);
  const year = indiaTime.getUTCFullYear();
  const month = indiaTime.getUTCMonth();
  const day = indiaTime.getUTCDate();
  const offsetMs = 330 * 60_000;
  const dayStart = new Date(Date.UTC(year, month, day) - offsetMs);
  const monthStart = new Date(Date.UTC(year, month, 1) - offsetMs);
  const nextMonthStart = new Date(Date.UTC(year, month + 1, 1) - offsetMs);
  return {
    day: { gte: dayStart, lt: new Date(dayStart.getTime() + 24 * 60 * 60_000) },
    month: { gte: monthStart, lt: nextMonthStart },
  };
}
