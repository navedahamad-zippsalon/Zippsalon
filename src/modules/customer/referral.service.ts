import crypto from "crypto";
import {
  Prisma,
  ReferralRewardEligibility,
  ReferralStatus,
  RewardStatus,
  WalletTransactionStatus,
  WalletTransactionType,
} from "@prisma/client";
import { env } from "../../config/env";
import { prisma } from "../../infrastructure/database/prisma";
import { isPureCustomerUser } from "../../common/utils/role.util";
import { getEffectivePermissions } from "../rbac/rbac.service";
import { getWalletRedemptionSettings } from "./wallet-redemption-policy";

type ReferralDb = typeof prisma | Prisma.TransactionClient;
type ReferralTrigger = "REGISTRATION_OTP" | "BOOKING_CREATED" | "BOOKING_COMPLETED_PAID";
type CampaignInput = {
  name: string;
  description?: string | null;
  referredCustomerRewardAmount: number;
  referrerRewardAmount: number;
  currency?: string;
  isActive?: boolean;
  startAt?: Date | null;
  endAt?: Date | null;
  eligibilityCondition: ReferralRewardEligibility;
  minimumQualifyingAmount?: number;
  maximumReferralsPerCustomer?: number | null;
  maximumRewardBudget?: number | null;
  perCustomerRewardLimit?: number | null;
  termsAndConditions?: string | null;
};

const referralMessageKeys: Record<string, string> = {
  REFERRAL_CAMPAIGN_INACTIVE: "referral.campaign_inactive",
  REFERRAL_CODE_INVALID: "referral.code_invalid",
  REFERRAL_SELF_USE: "referral.self_referral",
  REFERRAL_ALREADY_USED: "referral.already_used",
  REFERRAL_LIMIT_REACHED: "referral.limit_reached",
  CAMPAIGN_BUDGET_EXCEEDED: "referral.budget_exceeded",
  REFERRAL_SETTINGS_CONFLICT: "referral.settings_conflict",
};

function fail(status: number, code: string, message: string, messageKey = referralMessageKeys[code] ?? "errors.request_failed"): never {
  throw Object.assign(new Error(message), { status, code, messageKey });
}
const normalizeCode = (code: string) => code.trim().toUpperCase();
const randomCode = () => Array.from({ length: 8 }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[crypto.randomInt(32)]).join("");
const publicUrl = () => (process.env.PUBLIC_APP_URL || env.APP_BASE_URL || env.APP_PUBLIC_URL).replace(/\/+$/, "");
const referralUrl = (code: string) => `${publicUrl()}/register?ref=${encodeURIComponent(code)}`;

async function assertReferralAdmin(actorId: string, permission: string) {
  const [user, permissions] = await Promise.all([
    prisma.user.findUnique({
      where: { id: actorId },
      select: { roles: { where: { role: { isActive: true } }, select: { role: { select: { name: true } } } } },
    }),
    getEffectivePermissions(actorId),
  ]);
  if (!user?.roles.some(({ role }) => role.name === "ADMIN" || role.name === "SUPER_ADMIN")) {
    fail(403, "FORBIDDEN", "Administrator access is required.", "errors.forbidden");
  }
  if (!permissions.includes(permission)) {
    fail(403, "PERMISSION_DENIED", "You do not have permission to perform this action.", "errors.forbidden");
  }
}
const campaignIsInDateAndConfigured = (campaign: {
  name: string;
  rewardAmount: number;
  referrerRewardAmount: number;
  currency: string;
  minimumQualifyingAmount: number;
  campaignActive: boolean;
  startAt: Date | null;
  endAt: Date | null;
  deletedAt: Date | null;
}, now = new Date()) =>
  campaign.campaignActive
  && !campaign.deletedAt
  && (!campaign.startAt || campaign.startAt <= now)
  && (!campaign.endAt || campaign.endAt > now)
  && campaign.rewardAmount >= 0
  && campaign.referrerRewardAmount >= 0
  && campaign.minimumQualifyingAmount >= 0
  && campaign.currency === "INR";

const isValidCampaign = (campaign: {
  name: string;
  rewardAmount: number;
  referrerRewardAmount: number;
  currency: string;
  minimumQualifyingAmount: number;
  campaignActive: boolean;
  startAt: Date | null;
  endAt: Date | null;
  deletedAt: Date | null;
  maximumRewardBudget: number | null;
  budgetUsed: number;
}, now = new Date()) =>
  campaignIsInDateAndConfigured(campaign, now)
  && (campaign.maximumRewardBudget === null
    || campaign.maximumRewardBudget - campaign.budgetUsed >= campaign.rewardAmount + campaign.referrerRewardAmount);

const campaignSelect = {
  id: true,
  name: true,
  description: true,
  rewardAmount: true,
  referrerRewardAmount: true,
  currency: true,
  campaignActive: true,
  eligibilityCondition: true,
  minimumQualifyingAmount: true,
  maximumReferralsPerCustomer: true,
  maximumRewardBudget: true,
  budgetUsed: true,
  perCustomerRewardLimit: true,
  termsAndConditions: true,
  startAt: true,
  endAt: true,
  expiresAt: true,
  deletedAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.ReferralConfigSelect;

function campaignView<T extends Prisma.ReferralConfigGetPayload<{ select: typeof campaignSelect }>>(campaign: T) {
  const now = new Date();
  return {
    ...campaign,
    status: campaign.deletedAt
      ? "DELETED"
      : !campaign.campaignActive
        ? "INACTIVE"
        : campaign.startAt && campaign.startAt > now
          ? "SCHEDULED"
          : campaign.endAt && campaign.endAt <= now
            ? "EXPIRED"
            : "ACTIVE",
    isActive: isValidCampaign(campaign, now),
    referredCustomerRewardAmount: Number(campaign.rewardAmount ?? 0),
    referrerRewardAmount: Number(campaign.referrerRewardAmount ?? 0),
    minimumQualifyingAmount: Number(campaign.minimumQualifyingAmount ?? 0),
    budgetRemaining: campaign.maximumRewardBudget === null
      ? null
      : Math.max(0, Number(campaign.maximumRewardBudget) - Number(campaign.budgetUsed ?? 0)),
  };
}

async function activeCampaign(db: ReferralDb = prisma, rewardEstimate?: number) {
  const settings = await getWalletRedemptionSettings(db);
  if (!settings.referralRewardEnabled) {
    fail(409, "REFERRAL_CAMPAIGN_INACTIVE", "Referral rewards are currently disabled.");
  }
  const campaigns = await db.referralConfig.findMany({
    where: { campaignActive: true, deletedAt: null },
    orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }],
  });
  const campaign = campaigns.find((candidate) => campaignIsInDateAndConfigured(candidate));
  if (!campaign) {
    fail(409, "REFERRAL_CAMPAIGN_INACTIVE", "Referral campaign is currently unavailable.");
  }
  if (campaign.maximumRewardBudget !== null) {
    const remaining = Number(campaign.maximumRewardBudget) - Number(campaign.budgetUsed ?? 0);
    const requiredBudget = rewardEstimate ?? Number(campaign.rewardAmount ?? 0) + Number(campaign.referrerRewardAmount ?? 0);
    if (remaining < requiredBudget) {
      fail(409, "CAMPAIGN_BUDGET_EXCEEDED", "Referral campaign reward budget has been exhausted.");
    }
  }
  return campaign;
}

async function campaignForDisplay(db: ReferralDb = prisma) {
  const settings = await getWalletRedemptionSettings(db);
  if (!settings.referralRewardEnabled) return null;
  const now = new Date();
  const candidates = await db.referralConfig.findMany({
    where: { deletedAt: null },
    orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }],
  });
  return candidates.find((candidate) => isValidCampaign(candidate, now)) ?? candidates[0] ?? null;
}

async function getReferralCode(customerId: string, db: ReferralDb = prisma) {
  const existing = await db.customerReferral.findFirst({
    where: { referrerCustomerId: customerId, isPrimary: true },
    orderBy: { createdAt: "asc" },
  });
  if (existing) return existing;

  const user = await db.user.findUnique({
    where: { id: customerId },
    select: { id: true, isActive: true, roles: { select: { role: { select: { name: true } } } } },
  });
  if (!user || !user.isActive || !isPureCustomerUser(user.roles.map(({ role }) => role.name))) {
    fail(403, "FORBIDDEN", "Only an active customer can generate a referral code.", "errors.forbidden");
  }

  for (let attempt = 0; attempt < 8; attempt += 1) {
    try {
      return await db.customerReferral.create({
        data: {
          referrerCustomerId: customerId,
          referralCode: randomCode(),
          rewardAmount: 0,
          status: ReferralStatus.PENDING,
        },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        const concurrent = await db.customerReferral.findFirst({ where: { referrerCustomerId: customerId, isPrimary: true } });
        if (concurrent) return concurrent;
        continue;
      }
      throw error;
    }
  }
  fail(503, "REFERRAL_CODE_UNAVAILABLE", "Unable to generate a referral code. Please try again.");
}

function normalizeRewards(campaign: {
  rewardAmount: number;
  referrerRewardAmount: number;
  perCustomerRewardLimit: number | null;
}) {
  return {
    referrer: Number(campaign.referrerRewardAmount ?? 0),
    referred: Number(campaign.rewardAmount ?? 0),
    limit: campaign.perCustomerRewardLimit === null ? null : Number(campaign.perCustomerRewardLimit),
  };
}

async function cumulativeRewards(db: ReferralDb, customerId: string) {
  const [asReferrer, asReferred] = await Promise.all([
    db.customerReferralRedemption.aggregate({
      where: { referrerCustomerId: customerId, status: { not: ReferralStatus.CANCELLED } },
      _sum: { referrerRewardAmount: true },
    }),
    db.customerReferralRedemption.aggregate({
      where: { referredCustomerId: customerId, status: { not: ReferralStatus.CANCELLED } },
      _sum: { referredRewardAmount: true },
    }),
  ]);
  return Number(asReferrer._sum.referrerRewardAmount ?? 0) + Number(asReferred._sum.referredRewardAmount ?? 0);
}

async function reserveCampaignBudget(
  db: ReferralDb,
  campaign: Awaited<ReturnType<typeof activeCampaign>>,
  amount: number,
) {
  const now = new Date();
  const updated = await db.referralConfig.updateMany({
    where: {
      id: campaign.id,
      campaignActive: true,
      deletedAt: null,
      AND: [
        { OR: [{ startAt: null }, { startAt: { lte: now } }] },
        { OR: [{ endAt: null }, { endAt: { gt: now } }] },
        ...(campaign.maximumRewardBudget === null
          ? []
          : [{ budgetUsed: { lte: Number(campaign.maximumRewardBudget) - amount } }]),
      ],
    },
    data: { budgetUsed: { increment: amount } },
  });
  if (updated.count !== 1) {
    const current = await db.referralConfig.findUnique({
      where: { id: campaign.id },
      select: { maximumRewardBudget: true, budgetUsed: true },
    });
    if (current?.maximumRewardBudget !== null
      && current
      && Number(current.maximumRewardBudget) - Number(current.budgetUsed ?? 0) < amount) {
      fail(409, "CAMPAIGN_BUDGET_EXCEEDED", "Referral campaign reward budget has been exhausted.");
    }
    fail(409, "REFERRAL_CAMPAIGN_INACTIVE", "Referral campaign is currently unavailable.");
  }
}

async function createRedemption(
  db: ReferralDb,
  referredCustomerId: string,
  code: string,
) {
  const normalized = normalizeCode(code);
  const referral = await db.customerReferral.findUnique({
    where: { referralCode: normalized },
    include: {
      referrer: {
        select: {
          id: true,
          isActive: true,
          roles: { select: { role: { select: { name: true } } } },
        },
      },
    },
  });
  if (!referral || !referral.referrer.isActive
    || !isPureCustomerUser(referral.referrer.roles.map(({ role }) => role.name))) {
    fail(404, "REFERRAL_CODE_INVALID", "Referral code is invalid or unavailable.");
  }
  if (referral.referrerCustomerId === referredCustomerId) {
    fail(400, "SELF_REFERRAL_NOT_ALLOWED", "You cannot use your own referral code.");
  }
  if (referral.referredCustomerId) {
    fail(409, "REFERRAL_CODE_INVALID", "This referral code is no longer available.");
  }
  const existing = await db.customerReferralRedemption.findUnique({
    where: { referredCustomerId },
    select: { id: true },
  });
  if (existing) fail(409, "REFERRAL_ALREADY_USED", "A referral code has already been applied to this customer.");

  await db.$queryRaw(Prisma.sql`SELECT "id" FROM "CustomerReferral" WHERE "id" = ${referral.id} FOR UPDATE`);
  const campaign = await activeCampaign(db);

  const limit = campaign.maximumReferralsPerCustomer;
  if (limit !== null) {
    const referralsCount = await db.customerReferralRedemption.count({
      where: { referrerCustomerId: referral.referrerCustomerId, status: { not: ReferralStatus.CANCELLED } },
    });
    if (referralsCount >= limit) {
      fail(409, "REFERRAL_LIMIT_REACHED", "The referral limit for this customer has been reached.");
    }
  }

  const rewards = normalizeRewards(campaign);
  let referrerRewardAmount = rewards.referrer;
  let referredRewardAmount = rewards.referred;
  if (rewards.limit !== null) {
    const [referrerEarned, referredEarned] = await Promise.all([
      cumulativeRewards(db, referral.referrerCustomerId),
      cumulativeRewards(db, referredCustomerId),
    ]);
    referrerRewardAmount = Math.min(referrerRewardAmount, Math.max(0, rewards.limit - referrerEarned));
    referredRewardAmount = Math.min(referredRewardAmount, Math.max(0, rewards.limit - referredEarned));
  }
  const reservedBudget = referrerRewardAmount + referredRewardAmount;
  await reserveCampaignBudget(db, campaign, reservedBudget);

  try {
    return await db.customerReferralRedemption.create({
      data: {
        referralId: referral.id,
        campaignId: campaign.id,
        referrerCustomerId: referral.referrerCustomerId,
        referredCustomerId,
        status: ReferralStatus.PENDING,
        referrerRewardAmount,
        referredRewardAmount,
        eligibilityCondition: campaign.eligibilityCondition,
      },
      include: { campaign: { select: { id: true, name: true, currency: true } } },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      fail(409, "REFERRAL_ALREADY_USED", "A referral code has already been applied to this customer.");
    }
    throw error;
  }
}

async function creditReferralReward(
  db: Prisma.TransactionClient,
  redemptionId: string,
  customerId: string,
  amount: number,
) {
  if (amount <= 0) return null;
  const existing = await db.walletTransaction.findFirst({
    where: {
      referralRedemptionId: redemptionId,
      customerId,
      type: WalletTransactionType.REFERRAL_REWARD,
      status: WalletTransactionStatus.COMPLETED,
    },
  });
  if (existing) return existing;

  const wallet = await db.customerWallet.upsert({
    where: { customerId },
    update: {},
    create: { customerId, balance: 0, currency: "INR" },
  });
  await db.$queryRaw(Prisma.sql`SELECT "id" FROM "CustomerWallet" WHERE "id" = ${wallet.id} FOR UPDATE`);
  const currentWallet = await db.customerWallet.findUniqueOrThrow({ where: { id: wallet.id } });
  const previousBalance = Number(currentWallet.balance ?? 0);
  const updatedBalance = Math.round((previousBalance + amount) * 100) / 100;
  await db.customerWallet.update({ where: { id: wallet.id }, data: { balance: updatedBalance } });
  return db.walletTransaction.create({
    data: {
      walletId: wallet.id,
      customerId,
      type: WalletTransactionType.REFERRAL_REWARD,
      amount,
      previousBalance,
      updatedBalance,
      paymentMethod: "WALLET",
      referenceType: "REFERRAL",
      referenceId: redemptionId,
      referralRedemptionId: redemptionId,
      description: "Customer referral reward",
      status: WalletTransactionStatus.COMPLETED,
    },
  });
}

export async function processReferralRewardsForCustomer(
  db: Prisma.TransactionClient,
  customerId: string,
  trigger: ReferralTrigger,
  qualifyingAmount = 0,
  paidAmount = 0,
) {
  const settings = await getWalletRedemptionSettings(db);
  if (!settings.referralRewardEnabled) return 0;
  const redemptions = await db.customerReferralRedemption.findMany({
    where: { referredCustomerId: customerId, status: ReferralStatus.PENDING },
    orderBy: { createdAt: "asc" },
  });
  let processed = 0;
  for (const redemption of redemptions) {
    const eligible = redemption.eligibilityCondition === "REGISTRATION_OTP"
      ? trigger === "REGISTRATION_OTP"
      : redemption.eligibilityCondition === "FIRST_BOOKING"
        ? trigger === "BOOKING_CREATED" && qualifyingAmount >= 0
        : trigger === "BOOKING_COMPLETED_PAID"
          && qualifyingAmount >= 0
          && paidAmount >= qualifyingAmount;
    if (!eligible) continue;

    const campaign = await db.referralConfig.findUnique({
      where: { id: redemption.campaignId },
      select: {
        name: true,
        minimumQualifyingAmount: true,
        campaignActive: true,
        startAt: true,
        endAt: true,
        deletedAt: true,
        rewardAmount: true,
        referrerRewardAmount: true,
        currency: true,
      },
    });
    if (!campaign
      || !campaignIsInDateAndConfigured(campaign)
      || qualifyingAmount < Number(campaign.minimumQualifyingAmount ?? 0)) continue;

    const referrerTransaction = await creditReferralReward(
      db,
      redemption.id,
      redemption.referrerCustomerId,
      Number(redemption.referrerRewardAmount ?? 0),
    );
    const referredTransaction = await creditReferralReward(
      db,
      redemption.id,
      redemption.referredCustomerId,
      Number(redemption.referredRewardAmount ?? 0),
    );
    await db.customerReferralRedemption.update({
      where: { id: redemption.id },
      data: {
        status: ReferralStatus.REWARDED,
        eligibleAt: new Date(),
        referrerRewardStatus: RewardStatus.PAID,
        referredRewardStatus: RewardStatus.PAID,
      },
    });
    if (referrerTransaction || referredTransaction || redemption.referrerRewardAmount <= 0 && redemption.referredRewardAmount <= 0) {
      processed += 1;
    }
  }
  return processed;
}

export async function applyReferralForRegistration(
  db: Prisma.TransactionClient,
  referredCustomerId: string,
  code: string,
) {
  return createRedemption(db, referredCustomerId, code);
}

export async function createCustomerReferralCode(customerId: string) {
  const [code, campaign] = await Promise.all([getReferralCode(customerId), campaignForDisplay()]);
  const isActive = Boolean(campaign && isValidCampaign(campaign));
  return {
    referralCode: code.referralCode,
    referralUrl: referralUrl(code.referralCode),
    isActive,
    currency: campaign?.currency ?? "INR",
    referredCustomerReward: Number(campaign?.rewardAmount ?? 0),
    referrerReward: Number(campaign?.referrerRewardAmount ?? 0),
    ...(campaign ? { campaignId: campaign.id, campaignName: campaign.name } : { setupRequired: true }),
  };
}

export async function validateCustomerReferral(code: string, customerId?: string) {
  const referral = await prisma.customerReferral.findUnique({
    where: { referralCode: normalizeCode(code) },
    include: { referrer: { select: { id: true, isActive: true, roles: { select: { role: { select: { name: true } } } } } } },
  });
  if (!referral || !referral.referrer.isActive
    || !isPureCustomerUser(referral.referrer.roles.map(({ role }) => role.name))
    || referral.referredCustomerId) {
    fail(404, "REFERRAL_CODE_INVALID", "Referral code is invalid or unavailable.");
  }
  if (customerId && referral.referrerCustomerId === customerId) {
    fail(400, "SELF_REFERRAL_NOT_ALLOWED", "You cannot use your own referral code.");
  }
  if (customerId && await prisma.customerReferralRedemption.findUnique({
    where: { referredCustomerId: customerId },
    select: { id: true },
  })) fail(409, "REFERRAL_ALREADY_USED", "A referral code has already been applied to this customer.");

  const campaign = await activeCampaign();
  const outstanding = Number(campaign.referrerRewardAmount ?? 0) + Number(campaign.rewardAmount ?? 0);
  if (campaign.maximumRewardBudget !== null
    && Number(campaign.maximumRewardBudget) - Number(campaign.budgetUsed ?? 0) < outstanding) {
    fail(409, "CAMPAIGN_BUDGET_EXCEEDED", "Referral campaign reward budget has been exhausted.");
  }
  if (campaign.maximumReferralsPerCustomer !== null) {
    const count = await prisma.customerReferralRedemption.count({
      where: { referrerCustomerId: referral.referrerCustomerId, status: { not: ReferralStatus.CANCELLED } },
    });
    if (count >= campaign.maximumReferralsPerCustomer) {
      fail(409, "REFERRAL_LIMIT_REACHED", "The referral limit for this customer has been reached.");
    }
  }
  return {
    valid: true,
    campaign: {
      id: campaign.id,
      name: campaign.name,
      referredCustomerReward: Number(campaign.rewardAmount ?? 0),
      referrerReward: Number(campaign.referrerRewardAmount ?? 0),
      currency: campaign.currency,
      eligibilityCondition: campaign.eligibilityCondition,
    },
  };
}

export async function applyCustomerReferral(customerId: string, code: string) {
  const customer = await prisma.user.findUnique({
    where: { id: customerId },
    select: { id: true, isActive: true, roles: { select: { role: { select: { name: true } } } } },
  });
  if (!customer || !customer.isActive || !isPureCustomerUser(customer.roles.map(({ role }) => role.name))) {
    fail(403, "FORBIDDEN", "An active customer account is required to apply a referral code.", "errors.forbidden");
  }
  return prisma.$transaction(async (tx) => {
    const redemption = await createRedemption(tx, customerId, code);
    await processReferralRewardsForCustomer(tx, customerId, "REGISTRATION_OTP");
    return tx.customerReferralRedemption.findUniqueOrThrow({
      where: { id: redemption.id },
      include: { campaign: { select: { id: true, name: true, currency: true } } },
    });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function referralSummary(customerId: string) {
  const [code, campaign, referrals] = await Promise.all([
    getReferralCode(customerId),
    campaignForDisplay(),
    prisma.customerReferralRedemption.findMany({
      where: { OR: [{ referrerCustomerId: customerId }, { referredCustomerId: customerId }] },
      select: {
        id: true,
        status: true,
        referrerCustomerId: true,
        referredCustomerId: true,
        referrerRewardAmount: true,
        referredRewardAmount: true,
        referrerRewardStatus: true,
        referredRewardStatus: true,
      },
    }),
  ]);
  const isActive = Boolean(campaign && isValidCampaign(campaign));
  const myReferrals = referrals.filter(({ referrerCustomerId }) => referrerCustomerId === customerId);
  const totalRewardsEarned = referrals.reduce((sum, item) => {
    if (item.referrerCustomerId === customerId && item.referrerRewardStatus === RewardStatus.PAID) return sum + Number(item.referrerRewardAmount ?? 0);
    if (item.referredCustomerId === customerId && item.referredRewardStatus === RewardStatus.PAID) return sum + Number(item.referredRewardAmount ?? 0);
    return sum;
  }, 0);
  const pendingRewardAmount = referrals.reduce((sum, item) => {
    if (item.referrerCustomerId === customerId && item.referrerRewardStatus === RewardStatus.PENDING) return sum + Number(item.referrerRewardAmount ?? 0);
    if (item.referredCustomerId === customerId && item.referredRewardStatus === RewardStatus.PENDING) return sum + Number(item.referredRewardAmount ?? 0);
    return sum;
  }, 0);
  return {
    referralCode: code.referralCode,
    referralUrl: referralUrl(code.referralCode),
    totalInvitations: myReferrals.length,
    totalSuccessfulReferrals: myReferrals.filter(({ status }) => status === ReferralStatus.REWARDED).length,
    pendingReferrals: myReferrals.filter(({ status }) => status === ReferralStatus.PENDING).length,
    completedReferrals: referrals.filter(({ status }) => status === ReferralStatus.REWARDED).length,
    totalRewardsEarned,
    totalRewardsCredited: totalRewardsEarned,
    pendingRewardAmount,
    campaign: campaign ? {
      id: campaign.id,
      name: campaign.name,
      isActive,
      referredCustomerReward: Number(campaign.rewardAmount ?? 0),
      referrerReward: Number(campaign.referrerRewardAmount ?? 0),
      currency: campaign.currency,
      eligibilityCondition: campaign.eligibilityCondition,
    } : { isActive: false, setupRequired: true, referredCustomerReward: 0, referrerReward: 0, currency: "INR" },
  };
}

export async function referralHistory(customerId: string, page = 1, limit = 20) {
  const safePage = Math.max(1, Number(page) || 1);
  const safeLimit = Math.min(100, Math.max(1, Number(limit) || 20));
  const where: Prisma.CustomerReferralRedemptionWhereInput = {
    OR: [{ referrerCustomerId: customerId }, { referredCustomerId: customerId }],
  };
  const [rows, total] = await Promise.all([
    prisma.customerReferralRedemption.findMany({
      where,
      include: {
        campaign: { select: { id: true, name: true, currency: true } },
        referrer: { select: { id: true, firstName: true, lastName: true } },
        referred: { select: { id: true, firstName: true, lastName: true } },
        walletTransactions: {
          where: { customerId },
          select: { id: true, amount: true, status: true, createdAt: true, referenceType: true, referenceId: true },
          orderBy: { createdAt: "desc" },
        },
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (safePage - 1) * safeLimit,
      take: safeLimit,
    }),
    prisma.customerReferralRedemption.count({ where }),
  ]);
  return {
    items: rows.map((row) => ({
      id: row.id,
      role: row.referrerCustomerId === customerId ? "REFERRER" : "REFERRED",
      referredCustomer: row.referrerCustomerId === customerId
        ? { id: row.referred.id, firstName: row.referred.firstName, lastName: row.referred.lastName }
        : null,
      referredBy: row.referredCustomerId === customerId
        ? { id: row.referrer.id, firstName: row.referrer.firstName, lastName: row.referrer.lastName }
        : null,
      referralDate: row.createdAt,
      status: row.status,
      campaign: row.campaign,
      referrerRewardAmount: Number(row.referrerRewardAmount ?? 0),
      referredCustomerRewardAmount: Number(row.referredRewardAmount ?? 0),
      rewardStatus: row.referrerCustomerId === customerId ? row.referrerRewardStatus : row.referredRewardStatus,
      walletTransactions: row.walletTransactions.map((transaction) => ({
        ...transaction,
        amount: Number(transaction.amount ?? 0),
      })),
    })),
    pagination: { page: safePage, limit: safeLimit, total, pages: Math.ceil(total / safeLimit) },
  };
}

function validateCampaignInput(input: CampaignInput) {
  const values = [input.referredCustomerRewardAmount, input.referrerRewardAmount, input.minimumQualifyingAmount ?? 0];
  if (values.some((value) => !Number.isFinite(value) || value < 0)) {
    fail(400, "INVALID_REFERRAL_CAMPAIGN", "Referral reward amounts must be valid non-negative values.");
  }
  if (input.currency && input.currency !== "INR") {
    fail(400, "INVALID_REFERRAL_CAMPAIGN", "Only INR is currently supported for customer referral rewards.");
  }
  if (input.startAt && input.endAt && input.startAt >= input.endAt) {
    fail(400, "INVALID_REFERRAL_CAMPAIGN", "Campaign end date must be after its start date.");
  }
  if (input.maximumReferralsPerCustomer !== undefined && input.maximumReferralsPerCustomer !== null
    && (!Number.isInteger(input.maximumReferralsPerCustomer) || input.maximumReferralsPerCustomer < 1)) {
    fail(400, "INVALID_REFERRAL_CAMPAIGN", "Maximum referrals per customer must be a positive integer.");
  }
  for (const amount of [input.maximumRewardBudget, input.perCustomerRewardLimit]) {
    if (amount !== undefined && amount !== null && (!Number.isFinite(amount) || amount <= 0)) {
      fail(400, "INVALID_REFERRAL_CAMPAIGN", "Campaign reward limits must be positive values.");
    }
  }
  if (input.eligibilityCondition !== "FIRST_COMPLETED_PAID_BOOKING" && Number(input.minimumQualifyingAmount ?? 0) > 0) {
    fail(400, "INVALID_REFERRAL_CAMPAIGN", "A minimum qualifying transaction amount requires completed paid booking eligibility.");
  }
}

const campaignData = (input: CampaignInput) => ({
  name: input.name.trim(),
  description: input.description ?? null,
  rewardAmount: input.referredCustomerRewardAmount,
  referrerRewardAmount: input.referrerRewardAmount,
  currency: input.currency ?? "INR",
  campaignActive: input.isActive ?? false,
  startAt: input.startAt ?? null,
  endAt: input.endAt ?? null,
  expiresAt: input.endAt ?? null,
  eligibilityCondition: input.eligibilityCondition,
  minimumQualifyingAmount: input.minimumQualifyingAmount ?? 0,
  maximumReferralsPerCustomer: input.maximumReferralsPerCustomer ?? null,
  maximumRewardBudget: input.maximumRewardBudget ?? null,
  perCustomerRewardLimit: input.perCustomerRewardLimit ?? null,
  termsAndConditions: input.termsAndConditions ?? null,
});

async function writeReferralAudit(actorId: string, action: string, campaignId: string, details?: Prisma.InputJsonValue) {
  await prisma.subscriptionAuditLog.create({
    data: {
      actorId,
      action,
      targetType: "REFERRAL_CAMPAIGN",
      targetId: campaignId,
      details,
    },
  });
}

export async function listReferralCampaigns(actorId: string, page = 1, limit = 20) {
  await assertReferralAdmin(actorId, "referral.view");
  const safePage = Math.max(1, Number(page) || 1);
  const safeLimit = Math.min(100, Math.max(1, Number(limit) || 20));
  const [campaigns, total] = await Promise.all([
    prisma.referralConfig.findMany({
      where: { deletedAt: null },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (safePage - 1) * safeLimit,
      take: safeLimit,
      select: campaignSelect,
    }),
    prisma.referralConfig.count({ where: { deletedAt: null } }),
  ]);
  return {
    items: campaigns.map((campaign) => campaignView(campaign)),
    pagination: { page: safePage, limit: safeLimit, total, pages: Math.ceil(total / safeLimit) },
  };
}

export async function getReferralCampaign(actorId: string, id: string) {
  await assertReferralAdmin(actorId, "referral.view");
  const campaign = await prisma.referralConfig.findFirst({ where: { id, deletedAt: null }, select: campaignSelect });
  if (!campaign) fail(404, "REFERRAL_CAMPAIGN_NOT_FOUND", "Referral campaign not found.", "errors.not_found");
  return campaignView(campaign);
}

export async function createReferralCampaign(actorId: string, input: CampaignInput) {
  await assertReferralAdmin(actorId, "referral.create");
  validateCampaignInput(input);
  const data = campaignData(input);
  if (input.isActive && !isValidCampaign({
    ...data,
    budgetUsed: 0,
    deletedAt: null,
  })) fail(400, "INVALID_REFERRAL_CAMPAIGN", "Campaign configuration is not eligible for activation.");
  const campaign = await prisma.$transaction(async (tx) => {
    if (input.isActive) {
      await tx.referralConfig.updateMany({ where: { campaignActive: true, deletedAt: null }, data: { campaignActive: false } });
    }
    return tx.referralConfig.create({ data, select: campaignSelect });
  });
  await writeReferralAudit(actorId, "REFERRAL_CAMPAIGN_CREATED", campaign.id, {
    isActive: campaign.campaignActive,
    rewardAmount: campaign.rewardAmount,
    referrerRewardAmount: campaign.referrerRewardAmount,
  });
  return campaignView(campaign);
}

export async function updateReferralCampaign(actorId: string, id: string, input: CampaignInput) {
  await assertReferralAdmin(actorId, "referral.edit");
  validateCampaignInput(input);
  const data = campaignData(input);
  const campaign = await prisma.$transaction(async (tx) => {
    const current = await tx.referralConfig.findFirst({ where: { id, deletedAt: null } });
    if (!current) fail(404, "REFERRAL_CAMPAIGN_NOT_FOUND", "Referral campaign not found.", "errors.not_found");
    if (data.maximumRewardBudget !== null && data.maximumRewardBudget < current.budgetUsed) {
      fail(409, "CAMPAIGN_BUDGET_EXCEEDED", "Campaign budget cannot be lower than rewards already reserved.");
    }
    if (input.isActive && !isValidCampaign({ ...data, budgetUsed: current.budgetUsed, deletedAt: null })) {
      fail(400, "INVALID_REFERRAL_CAMPAIGN", "Campaign configuration is not eligible for activation.");
    }
    if (input.isActive && data.maximumRewardBudget !== null && current.budgetUsed >= data.maximumRewardBudget) {
      fail(409, "CAMPAIGN_BUDGET_EXCEEDED", "Campaign cannot be activated because its reward budget is exhausted.");
    }
    if (input.isActive) {
      await tx.referralConfig.updateMany({ where: { id: { not: id }, campaignActive: true, deletedAt: null }, data: { campaignActive: false } });
    }
    return tx.referralConfig.update({ where: { id }, data, select: campaignSelect });
  });
  await writeReferralAudit(actorId, "REFERRAL_CAMPAIGN_UPDATED", campaign.id, {
    isActive: campaign.campaignActive,
    rewardAmount: campaign.rewardAmount,
    referrerRewardAmount: campaign.referrerRewardAmount,
  });
  return campaignView(campaign);
}

export async function setReferralCampaignStatus(actorId: string, id: string, isActive: boolean) {
  await assertReferralAdmin(actorId, "referral.manage_campaign");
  const campaign = await prisma.$transaction(async (tx) => {
    const current = await tx.referralConfig.findFirst({ where: { id, deletedAt: null } });
    if (!current) fail(404, "REFERRAL_CAMPAIGN_NOT_FOUND", "Referral campaign not found.", "errors.not_found");
    if (isActive) {
      if (!isValidCampaign({ ...current, campaignActive: true })) {
        fail(400, "INVALID_REFERRAL_CAMPAIGN", "Campaign configuration is not eligible for activation.");
      }
      if (current.maximumRewardBudget !== null && current.budgetUsed >= current.maximumRewardBudget) {
        fail(409, "CAMPAIGN_BUDGET_EXCEEDED", "Campaign cannot be activated because its reward budget is exhausted.");
      }
      await tx.referralConfig.updateMany({ where: { id: { not: id }, campaignActive: true, deletedAt: null }, data: { campaignActive: false } });
    }
    return tx.referralConfig.update({ where: { id }, data: { campaignActive: isActive }, select: campaignSelect });
  });
  await writeReferralAudit(actorId, isActive ? "REFERRAL_CAMPAIGN_ACTIVATED" : "REFERRAL_CAMPAIGN_DEACTIVATED", id, { isActive });
  return campaignView(campaign);
}

export async function deleteReferralCampaign(actorId: string, id: string) {
  await assertReferralAdmin(actorId, "referral.delete");
  const existing = await prisma.referralConfig.findFirst({ where: { id, deletedAt: null }, select: { id: true } });
  if (!existing) fail(404, "REFERRAL_CAMPAIGN_NOT_FOUND", "Referral campaign not found.", "errors.not_found");
  await prisma.referralConfig.update({ where: { id }, data: { campaignActive: false, deletedAt: new Date() } });
  await writeReferralAudit(actorId, "REFERRAL_CAMPAIGN_DELETED", id);
  return { id, deleted: true };
}

const adminReferralWhere = (query: {
  referralCode?: string; referrerCustomerId?: string; referredCustomerId?: string;
  mobile?: string; name?: string; campaignId?: string; status?: ReferralStatus; rewardStatus?: RewardStatus;
  minimumRewardAmount?: number; maximumRewardAmount?: number;
  startAt?: Date; endAt?: Date;
}): Prisma.CustomerReferralRedemptionWhereInput => {
  const and: Prisma.CustomerReferralRedemptionWhereInput[] = [];
  if (query.mobile) and.push({
    OR: [
      { referrer: { phone: { contains: query.mobile } } },
      { referred: { phone: { contains: query.mobile } } },
    ],
  });
  if (query.rewardStatus) and.push({
    OR: [
      { referrerRewardStatus: query.rewardStatus },
      { referredRewardStatus: query.rewardStatus },
    ],
  });
  if (query.name) and.push({
    OR: [
      { referrer: { firstName: { contains: query.name, mode: "insensitive" } } },
      { referrer: { lastName: { contains: query.name, mode: "insensitive" } } },
      { referred: { firstName: { contains: query.name, mode: "insensitive" } } },
      { referred: { lastName: { contains: query.name, mode: "insensitive" } } },
    ],
  });
  if (query.minimumRewardAmount !== undefined || query.maximumRewardAmount !== undefined) {
    const rewardRange = {
      ...(query.minimumRewardAmount !== undefined ? { gte: query.minimumRewardAmount } : {}),
      ...(query.maximumRewardAmount !== undefined ? { lte: query.maximumRewardAmount } : {}),
    };
    and.push({
      OR: [
        { referrerRewardAmount: rewardRange },
        { referredRewardAmount: rewardRange },
      ],
    });
  }
  return {
    ...(query.referrerCustomerId ? { referrerCustomerId: query.referrerCustomerId } : {}),
    ...(query.referredCustomerId ? { referredCustomerId: query.referredCustomerId } : {}),
    ...(query.campaignId ? { campaignId: query.campaignId } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.startAt || query.endAt ? {
      createdAt: { ...(query.startAt ? { gte: query.startAt } : {}), ...(query.endAt ? { lte: query.endAt } : {}) },
    } : {}),
    ...(query.referralCode ? { referral: { referralCode: { contains: query.referralCode, mode: "insensitive" } } } : {}),
    ...(and.length ? { AND: and } : {}),
  };
};

export async function listAdminReferrals(actorId: string, query: Parameters<typeof adminReferralWhere>[0] & { page?: number; limit?: number }) {
  await assertReferralAdmin(actorId, "referral.view");
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
  const where = adminReferralWhere(query);
  const [items, total] = await Promise.all([
    prisma.customerReferralRedemption.findMany({
      where,
      include: {
        referral: { select: { referralCode: true } },
        campaign: { select: { id: true, name: true, currency: true } },
        referrer: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } },
        referred: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } },
        walletTransactions: { select: { id: true, customerId: true, amount: true, status: true, createdAt: true } },
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.customerReferralRedemption.count({ where }),
  ]);
  return {
  items: items.map((item) => ({
    ...item,
    referrerRewardAmount: Number(item.referrerRewardAmount ?? 0),
    referredRewardAmount: Number(item.referredRewardAmount ?? 0),
    walletTransactions: item.walletTransactions.map((transaction) => ({
      ...transaction,
      amount: Number(transaction.amount ?? 0),
      creditedAt: transaction.status === WalletTransactionStatus.COMPLETED ? transaction.createdAt : null,
    })),
    creditedAt: item.walletTransactions
      .filter((transaction) => transaction.status === WalletTransactionStatus.COMPLETED)
      .reduce<Date | null>((latest, transaction) =>
        latest === null || transaction.createdAt > latest ? transaction.createdAt : latest, null),
  })),
  pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  };
}

export async function getAdminReferral(actorId: string, id: string) {
  await assertReferralAdmin(actorId, "referral.view");
  const referral = await prisma.customerReferralRedemption.findUnique({
    where: { id },
    include: {
      referral: { select: { referralCode: true } },
      campaign: { select: { id: true, name: true, currency: true } },
      referrer: { select: { id: true, firstName: true, lastName: true, email: true, phone: true, createdAt: true } },
      referred: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          phone: true,
          createdAt: true,
          wallet: { select: { balance: true, currency: true } },
        },
      },
      walletTransactions: { orderBy: { createdAt: "desc" } },
    },
  });
  if (!referral) fail(404, "REFERRAL_NOT_FOUND", "Referral record not found.", "errors.not_found");
  const referrerSummary = await prisma.customerReferralRedemption.aggregate({
    where: {
      referrerCustomerId: referral.referrerCustomerId,
      status: ReferralStatus.REWARDED,
      referrerRewardStatus: RewardStatus.PAID,
    },
    _count: { _all: true },
    _sum: { referrerRewardAmount: true },
  });
  return {
    ...referral,
    referrerSummary: {
      successfulReferrals: referrerSummary._count._all,
      totalRewardsEarned: Number(referrerSummary._sum.referrerRewardAmount ?? 0),
    },
    referred: {
      ...referral.referred,
      currentWalletBalance: Number(referral.referred.wallet?.balance ?? 0),
      walletCurrency: referral.referred.wallet?.currency ?? "INR",
    },
    referrerRewardAmount: Number(referral.referrerRewardAmount ?? 0),
    referredRewardAmount: Number(referral.referredRewardAmount ?? 0),
    walletTransactions: referral.walletTransactions.map((transaction) => ({
      ...transaction,
      amount: Number(transaction.amount ?? 0),
      creditedAt: transaction.status === WalletTransactionStatus.COMPLETED ? transaction.createdAt : null,
    })),
    creditedAt: referral.walletTransactions
      .filter((transaction) => transaction.status === WalletTransactionStatus.COMPLETED)
      .reduce<Date | null>((latest, transaction) =>
        latest === null || transaction.createdAt > latest ? transaction.createdAt : latest, null),
  };
}

export async function referralReports(actorId: string, query: Parameters<typeof adminReferralWhere>[0]) {
  await assertReferralAdmin(actorId, "referral.view_reports");
  const where = adminReferralWhere(query);
  const [total, byStatus, rewardSums, campaignStats, credited, pendingRewards, referrerStats, referredStats] = await Promise.all([
    prisma.customerReferralRedemption.count({ where }),
    prisma.customerReferralRedemption.groupBy({ by: ["status"], where, _count: { _all: true } }),
    prisma.customerReferralRedemption.aggregate({
      where,
      _sum: { referrerRewardAmount: true, referredRewardAmount: true },
    }),
    prisma.customerReferralRedemption.groupBy({
      by: ["campaignId", "status"],
      where,
      _count: { _all: true },
      _sum: { referrerRewardAmount: true, referredRewardAmount: true },
    }),
    prisma.walletTransaction.aggregate({
      where: {
        referralRedemption: where,
        status: WalletTransactionStatus.COMPLETED,
      },
      _sum: { amount: true },
      _count: { _all: true },
    }),
    prisma.customerReferralRedemption.aggregate({
      where: { ...where, status: { in: [ReferralStatus.PENDING, ReferralStatus.QUALIFIED] } },
      _sum: { referrerRewardAmount: true, referredRewardAmount: true },
    }),
    prisma.customerReferralRedemption.groupBy({
      by: ["referrerCustomerId"],
      where,
      _count: { _all: true },
      _sum: { referrerRewardAmount: true },
    }),
    prisma.customerReferralRedemption.groupBy({
      by: ["referredCustomerId"],
      where,
      _count: { _all: true },
      _sum: { referredRewardAmount: true },
    }),
  ]);
  const counts = Object.fromEntries(byStatus.map((row) => [row.status, row._count._all]));
  const [campaigns, referrers, referredCustomers] = await Promise.all([
    prisma.referralConfig.findMany({
    where: { id: { in: [...new Set(campaignStats.map(({ campaignId }) => campaignId))] } },
    select: { id: true, name: true, currency: true },
    }),
    prisma.user.findMany({
      where: { id: { in: referrerStats.map(({ referrerCustomerId }) => referrerCustomerId) } },
      select: { id: true, firstName: true, lastName: true },
    }),
    prisma.user.findMany({
      where: { id: { in: referredStats.map(({ referredCustomerId }) => referredCustomerId) } },
      select: { id: true, firstName: true, lastName: true },
    }),
  ]);
  const campaignNames = new Map(campaigns.map(({ id, name }) => [id, name]));
  const referrerNames = new Map(referrers.map(({ id, firstName, lastName }) => [id, `${firstName} ${lastName ?? ""}`.trim()]));
  const referredNames = new Map(referredCustomers.map(({ id, firstName, lastName }) => [id, `${firstName} ${lastName ?? ""}`.trim()]));
  return {
    totalReferrals: total,
    successfulReferrals: counts[ReferralStatus.REWARDED] ?? 0,
    pendingReferrals: counts[ReferralStatus.PENDING] ?? 0,
    rejectedReferrals: counts[ReferralStatus.CANCELLED] ?? 0,
    expiredReferrals: counts[ReferralStatus.EXPIRED] ?? 0,
    totalRewardLiability: Number(rewardSums._sum.referrerRewardAmount ?? 0) + Number(rewardSums._sum.referredRewardAmount ?? 0),
    pendingRewardAmount: Number(pendingRewards._sum.referrerRewardAmount ?? 0) + Number(pendingRewards._sum.referredRewardAmount ?? 0),
    totalWalletRewardsCredited: Number(credited._sum.amount ?? 0),
    totalWalletTransactions: credited._count._all,
    referrerBreakdown: referrerStats.map((row) => ({
      customerId: row.referrerCustomerId,
      customerName: referrerNames.get(row.referrerCustomerId) ?? null,
      referralCount: row._count._all,
      rewardAmount: Number(row._sum.referrerRewardAmount ?? 0),
    })),
    referredCustomerBreakdown: referredStats.map((row) => ({
      customerId: row.referredCustomerId,
      customerName: referredNames.get(row.referredCustomerId) ?? null,
      referralCount: row._count._all,
      rewardAmount: Number(row._sum.referredRewardAmount ?? 0),
    })),
    byCampaign: campaignStats.map((row) => ({
      campaignId: row.campaignId,
      campaignName: campaignNames.get(row.campaignId) ?? "Deleted campaign",
      status: row.status,
      count: row._count._all,
      rewardLiability: Number(row._sum.referrerRewardAmount ?? 0) + Number(row._sum.referredRewardAmount ?? 0),
    })),
  };
}

export async function referralCustomers(actorId: string, page = 1, limit = 20, search?: string) {
  await assertReferralAdmin(actorId, "referral.view");
  const safePage = Math.max(1, Number(page) || 1);
  const safeLimit = Math.min(100, Math.max(1, Number(limit) || 20));
  const where: Prisma.UserWhereInput = {
    AND: [
      ...(search ? [{
        OR: [
          { id: search },
          { firstName: { contains: search, mode: "insensitive" as const } },
          { lastName: { contains: search, mode: "insensitive" as const } },
          { email: { contains: search, mode: "insensitive" as const } },
          { phone: { contains: search } },
          { referralsSent: { some: { referralCode: { contains: search, mode: "insensitive" as const } } } },
        ],
      }] : []),
      { OR: [
        { referralsSent: { some: {} } },
        { referralRedemptionsSent: { some: {} } },
        { referralRedemptionsReceived: { some: {} } },
      ] },
    ],
  };
  const [items, total] = await Promise.all([
    prisma.user.findMany({
      where,
      select: {
        id: true, firstName: true, lastName: true, email: true, phone: true, createdAt: true,
        referralsSent: { select: { referralCode: true } },
        _count: { select: { referralRedemptionsSent: true, referralRedemptionsReceived: true } },
      },
      orderBy: { createdAt: "desc" },
      skip: (safePage - 1) * safeLimit,
      take: safeLimit,
    }),
    prisma.user.count({ where }),
  ]);
  const successfulReferrals = items.length ? await prisma.customerReferralRedemption.groupBy({
    by: ["referrerCustomerId"],
    where: {
      referrerCustomerId: { in: items.map(({ id }) => id) },
      status: ReferralStatus.REWARDED,
    },
    _count: { _all: true },
  }) : [];
  const successfulCounts = new Map(successfulReferrals.map((row) => [row.referrerCustomerId, row._count._all]));
  return {
    items: items.map((item) => ({
      ...item,
      successfulReferrals: successfulCounts.get(item.id) ?? 0,
    })),
    pagination: { page: safePage, limit: safeLimit, total, pages: Math.ceil(total / safeLimit) },
  };
}

export async function referralWalletTransactions(actorId: string, query: {
  page?: number; limit?: number; customerId?: string; campaignId?: string; status?: WalletTransactionStatus;
  startAt?: Date; endAt?: Date;
}) {
  await assertReferralAdmin(actorId, "referral.manage_wallet");
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
  const where: Prisma.WalletTransactionWhereInput = {
    referralRedemptionId: { not: null },
    ...(query.customerId ? { customerId: query.customerId } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.startAt || query.endAt ? {
      createdAt: { ...(query.startAt ? { gte: query.startAt } : {}), ...(query.endAt ? { lte: query.endAt } : {}) },
    } : {}),
    ...(query.campaignId ? { referralRedemption: { campaignId: query.campaignId } } : {}),
  };
  const [items, total] = await Promise.all([
    prisma.walletTransaction.findMany({
      where,
      include: {
        customer: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } },
        referralRedemption: { include: { campaign: { select: { id: true, name: true } }, referral: { select: { referralCode: true } } } },
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.walletTransaction.count({ where }),
  ]);
  return {
    items: items.map((item) => ({ ...item, amount: Number(item.amount ?? 0), previousBalance: Number(item.previousBalance ?? 0), updatedBalance: Number(item.updatedBalance ?? 0) })),
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  };
}

export async function cancelReferralRedemption(actorId: string, id: string, reason: string) {
  await assertReferralAdmin(actorId, "referral.manage_rewards");
  const redemption = await prisma.$transaction(async (tx) => {
    const current = await tx.customerReferralRedemption.findUnique({ where: { id } });
    if (!current) fail(404, "REFERRAL_NOT_FOUND", "Referral record not found.", "errors.not_found");
    if (current.status !== ReferralStatus.PENDING) fail(409, "REFERRAL_NOT_ELIGIBLE", "Only pending referrals can be rejected.");
    const updated = await tx.customerReferralRedemption.update({
      where: { id },
      data: {
        status: ReferralStatus.CANCELLED,
        rejectionReason: reason.trim(),
        referrerRewardStatus: RewardStatus.CANCELLED,
        referredRewardStatus: RewardStatus.CANCELLED,
      },
    });
    const reservedAmount = Number(current.referrerRewardAmount ?? 0) + Number(current.referredRewardAmount ?? 0);
    if (reservedAmount > 0) {
      const campaign = await tx.referralConfig.findUnique({
        where: { id: current.campaignId },
        select: { budgetUsed: true },
      });
      if (campaign) {
        await tx.referralConfig.update({
          where: { id: current.campaignId },
          data: { budgetUsed: Math.max(0, Number(campaign.budgetUsed ?? 0) - reservedAmount) },
        });
      }
    }
    await tx.bookingFinanceAuditLog.create({
      data: {
        actorId,
        targetType: "CUSTOMER_REFERRAL",
        targetId: id,
        action: "REFERRAL_REJECTED",
        fromStatus: current.status,
        toStatus: updated.status,
        reason: reason.trim(),
      },
    });
    return updated;
  });
  return redemption;
}
