import {
  Prisma,
  ReferralStatus,
  RewardStatus,
  WalletTransactionStatus,
  WalletTransactionType,
} from "@prisma/client";
import { z } from "zod";
import { getEffectivePermissions } from "../rbac/rbac.service";
import { prisma } from "../../infrastructure/database/prisma";
import { userSearchWhere } from "../booking/payment-wallet.helpers";
import * as referrals from "../customer/referral.service";
import {
  referralSettingsSchema,
  walletAdjustmentSchema,
  walletRedemptionHistoryQuerySchema,
  referralWalletQuerySchema,
  walletTransactionHistoryQuerySchema,
} from "./referral-management.validation";
import {
  defaultReferralSettings,
  getWalletRedemptionSettings,
} from "../customer/wallet-redemption-policy";

type ReferralSettingsInput = z.infer<typeof referralSettingsSchema>;
type WalletAdjustmentInput = z.infer<typeof walletAdjustmentSchema>;
type ReferralWalletQuery = z.infer<typeof referralWalletQuerySchema>;
type WalletTransactionHistoryQuery = z.infer<typeof walletTransactionHistoryQuerySchema>;
type WalletRedemptionHistoryQuery = z.infer<typeof walletRedemptionHistoryQuerySchema>;

const personName = (firstName: string, lastName?: string | null) =>
  [firstName, lastName].filter(Boolean).join(" ");

const money = (value: Prisma.Decimal | number | null | undefined) => Number(value ?? 0);
const toCents = (value: number) => Math.round(value * 100);
const fromCents = (value: number) => value / 100;

function fail(status: number, code: string, message: string, messageKey: string): never {
  throw Object.assign(new Error(message), { status, code, messageKey });
}

async function assertAdminPermission(actorId: string, permission: string) {
  const [user, permissions] = await Promise.all([
    prisma.user.findUnique({
      where: { id: actorId },
      select: { roles: { where: { role: { isActive: true } }, select: { role: { select: { name: true } } } } },
    }),
    getEffectivePermissions(actorId),
  ]);
  const isAdmin = user?.roles.some(({ role }) => role.name === "ADMIN" || role.name === "SUPER_ADMIN");
  if (!isAdmin) fail(403, "FORBIDDEN", "Administrator access is required.", "errors.forbidden");
  if (!permissions.includes(permission)) fail(403, "PERMISSION_DENIED", "You do not have permission to perform this action.", "errors.forbidden");
}

export async function getReferralSettings(actorId: string) {
  await assertAdminPermission(actorId, "referral.manage_redemption");
  const settings = await getWalletRedemptionSettings();
  return {
    ...settings,
    minimumRedemptionAmount: money(settings.minimumRedemptionAmount),
    maximumRedemptionPerTransaction: money(settings.maximumRedemptionPerTransaction),
    maximumDailyRedemption: money(settings.maximumDailyRedemption),
    maximumMonthlyRedemption: money(settings.maximumMonthlyRedemption),
    maximumWalletUsagePercentage: money(settings.maximumWalletUsagePercentage),
    minimumOrderAmount: money(settings.minimumOrderAmount),
    referredCustomerReward: money(settings.referredCustomerReward),
    referrerReward: money(settings.referrerReward),
    eligibleTransactionTypes: [...settings.eligibleTransactionTypes],
  };
}

export async function updateReferralSettings(actorId: string, input: ReferralSettingsInput) {
  await assertAdminPermission(actorId, "referral.manage_redemption");
  const currentCampaign = await prisma.referralConfig.findFirst({
    where: { campaignActive: true, deletedAt: null },
    select: { id: true, minimumQualifyingAmount: true, maximumRewardBudget: true, budgetUsed: true },
  });
  if (currentCampaign
    && Number(currentCampaign.minimumQualifyingAmount) > 0
    && input.rewardEligibilityCondition !== "FIRST_COMPLETED_PAID_BOOKING") {
    fail(409, "REFERRAL_SETTINGS_CONFLICT", "The active campaign requires completed paid booking eligibility.", "referral.settings_conflict");
  }
  if (currentCampaign?.maximumRewardBudget !== null
    && currentCampaign
    && Number(currentCampaign.maximumRewardBudget) - Number(currentCampaign.budgetUsed) < input.referredCustomerReward + input.referrerReward) {
    fail(409, "CAMPAIGN_BUDGET_EXCEEDED", "The active campaign budget cannot cover the configured future rewards.", "referral.budget_exceeded");
  }

  const updated = await prisma.$transaction(async (tx) => {
    const settings = await tx.referralSettings.upsert({
      where: { id: "default" },
      create: {
        ...defaultReferralSettings,
        ...input,
        minimumRedemptionAmount: new Prisma.Decimal(input.minimumRedemptionAmount),
        maximumRedemptionPerTransaction: new Prisma.Decimal(input.maximumRedemptionPerTransaction),
        maximumDailyRedemption: new Prisma.Decimal(input.maximumDailyRedemption),
        maximumMonthlyRedemption: new Prisma.Decimal(input.maximumMonthlyRedemption),
        maximumWalletUsagePercentage: new Prisma.Decimal(input.maximumWalletUsagePercentage),
        minimumOrderAmount: new Prisma.Decimal(input.minimumOrderAmount),
        referredCustomerReward: new Prisma.Decimal(input.referredCustomerReward),
        referrerReward: new Prisma.Decimal(input.referrerReward),
        updatedById: actorId,
      },
      update: {
        ...input,
        minimumRedemptionAmount: new Prisma.Decimal(input.minimumRedemptionAmount),
        maximumRedemptionPerTransaction: new Prisma.Decimal(input.maximumRedemptionPerTransaction),
        maximumDailyRedemption: new Prisma.Decimal(input.maximumDailyRedemption),
        maximumMonthlyRedemption: new Prisma.Decimal(input.maximumMonthlyRedemption),
        maximumWalletUsagePercentage: new Prisma.Decimal(input.maximumWalletUsagePercentage),
        minimumOrderAmount: new Prisma.Decimal(input.minimumOrderAmount),
        referredCustomerReward: new Prisma.Decimal(input.referredCustomerReward),
        referrerReward: new Prisma.Decimal(input.referrerReward),
        updatedById: actorId,
      },
    });

    if (currentCampaign) {
      await tx.referralConfig.update({
        where: { id: currentCampaign.id },
        data: {
          rewardAmount: input.referredCustomerReward,
          referrerRewardAmount: input.referrerReward,
          eligibilityCondition: input.rewardEligibilityCondition,
        },
      });
    }

    await tx.subscriptionAuditLog.create({
      data: {
        actorId,
        action: "REFERRAL_SETTINGS_UPDATED",
        targetType: "REFERRAL_SETTINGS",
        targetId: settings.id,
        details: {
          walletRedemptionEnabled: input.walletRedemptionEnabled,
          referredCustomerReward: input.referredCustomerReward,
          referrerReward: input.referrerReward,
          rewardEligibilityCondition: input.rewardEligibilityCondition,
        },
      },
    });
    return settings;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  return {
    ...updated,
    minimumRedemptionAmount: money(updated.minimumRedemptionAmount),
    maximumRedemptionPerTransaction: money(updated.maximumRedemptionPerTransaction),
    maximumDailyRedemption: money(updated.maximumDailyRedemption),
    maximumMonthlyRedemption: money(updated.maximumMonthlyRedemption),
    maximumWalletUsagePercentage: money(updated.maximumWalletUsagePercentage),
    minimumOrderAmount: money(updated.minimumOrderAmount),
    referredCustomerReward: money(updated.referredCustomerReward),
    referrerReward: money(updated.referrerReward),
  };
}

export async function listReferralWallets(actorId: string, query: ReferralWalletQuery) {
  await assertAdminPermission(actorId, "referral.manage_wallet");
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
  const where: Prisma.UserWhereInput = {
    roles: { some: { role: { name: "CUSTOMER" } } },
    ...(query.status ? { isActive: query.status === "ACTIVE" } : {}),
    ...(query.search ? {
      OR: [...(userSearchWhere(query.search).OR ?? []), { id: query.search }],
    } : {}),
  };
  const [users, total] = await Promise.all([
    prisma.user.findMany({
      where,
      select: {
        id: true,
        firstName: true,
        lastName: true,
        phone: true,
        email: true,
        isActive: true,
        wallet: {
          select: {
            id: true,
            balance: true,
            currency: true,
            updatedAt: true,
            transactions: {
              orderBy: { createdAt: "desc" },
              take: 1,
              select: { id: true, amount: true, type: true, status: true, createdAt: true },
            },
          },
        },
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.user.count({ where }),
  ]);
  const customerIds = users.map(({ id }) => id);
  const [ledger, referrerPending, referredPending] = await Promise.all([
    customerIds.length ? prisma.walletTransaction.groupBy({
      by: ["customerId", "type", "status", "referenceType"],
      where: { customerId: { in: customerIds }, status: WalletTransactionStatus.COMPLETED },
      _sum: { amount: true },
    }) : [],
    customerIds.length ? prisma.customerReferralRedemption.groupBy({
      by: ["referrerCustomerId"],
      where: { referrerCustomerId: { in: customerIds }, status: { in: [ReferralStatus.PENDING, ReferralStatus.QUALIFIED] } },
      _sum: { referrerRewardAmount: true },
    }) : [],
    customerIds.length ? prisma.customerReferralRedemption.groupBy({
      by: ["referredCustomerId"],
      where: { referredCustomerId: { in: customerIds }, status: { in: [ReferralStatus.PENDING, ReferralStatus.QUALIFIED] } },
      _sum: { referredRewardAmount: true },
    }) : [],
  ]);
  const aggregates = new Map<string, { credits: number; debits: number; referralRewards: number; redeemed: number }>();
  for (const row of ledger) {
    const current = aggregates.get(row.customerId) ?? { credits: 0, debits: 0, referralRewards: 0, redeemed: 0 };
    const amount = money(row._sum.amount);
    if (new Set<WalletTransactionType>([
      WalletTransactionType.CREDIT,
      WalletTransactionType.REFUND,
      WalletTransactionType.REFERRAL_REWARD,
      WalletTransactionType.PROMOTIONAL_REWARD,
    ]).has(row.type)) {
      current.credits += amount;
    } else {
      current.debits += amount;
    }
    if (row.type === WalletTransactionType.REFERRAL_REWARD) current.referralRewards += amount;
    if (row.type === WalletTransactionType.DEBIT && row.referenceType === "BOOKING_PAYMENT") current.redeemed += amount;
    aggregates.set(row.customerId, current);
  }
  const pending = new Map<string, number>();
  for (const row of referrerPending) pending.set(row.referrerCustomerId, money(row._sum.referrerRewardAmount));
  for (const row of referredPending) pending.set(row.referredCustomerId, (pending.get(row.referredCustomerId) ?? 0) + money(row._sum.referredRewardAmount));

  return {
    items: users.map((user) => {
      const totals = aggregates.get(user.id) ?? { credits: 0, debits: 0, referralRewards: 0, redeemed: 0 };
      return {
        customerId: user.id,
        customerName: personName(user.firstName, user.lastName),
        mobile: user.phone,
        email: user.email,
        balance: money(user.wallet?.balance),
        currency: user.wallet?.currency ?? "INR",
        totalWalletCredits: totals.credits,
        totalWalletDebits: totals.debits,
        totalReferralRewards: totals.referralRewards,
        totalRedeemedAmount: totals.redeemed,
        pendingReferralRewards: pending.get(user.id) ?? 0,
        lastWalletTransaction: user.wallet?.transactions[0]
          ? { ...user.wallet.transactions[0], amount: money(user.wallet.transactions[0].amount) }
          : null,
        accountStatus: user.isActive ? "ACTIVE" : "INACTIVE",
        walletStatus: user.wallet ? "OPEN" : "NOT_INITIALIZED",
      };
    }),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
      hasNextPage: page * limit < total,
      hasPreviousPage: page > 1,
    },
  };
}

export async function getReferralWallet(actorId: string, customerId: string) {
  await assertAdminPermission(actorId, "referral.manage_wallet");
  const user = await prisma.user.findFirst({
    where: { id: customerId, roles: { some: { role: { name: "CUSTOMER" } } } },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      phone: true,
      email: true,
      isActive: true,
      wallet: { select: { id: true, balance: true, currency: true, updatedAt: true } },
    },
  });
  if (!user) fail(404, "CUSTOMER_NOT_FOUND", "Customer was not found.", "errors.not_found");
  const [totals, pendingAsReferrer, pendingAsReferred, lastTransaction] = await Promise.all([
    prisma.walletTransaction.groupBy({
      by: ["type", "status", "referenceType"],
      where: { customerId, status: WalletTransactionStatus.COMPLETED },
      _sum: { amount: true },
    }),
    prisma.customerReferralRedemption.aggregate({
      where: { referrerCustomerId: customerId, status: { in: [ReferralStatus.PENDING, ReferralStatus.QUALIFIED] } },
      _sum: { referrerRewardAmount: true },
    }),
    prisma.customerReferralRedemption.aggregate({
      where: { referredCustomerId: customerId, status: { in: [ReferralStatus.PENDING, ReferralStatus.QUALIFIED] } },
      _sum: { referredRewardAmount: true },
    }),
    prisma.walletTransaction.findFirst({
      where: { customerId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { id: true, type: true, amount: true, status: true, createdAt: true },
    }),
  ]);
  let credits = 0;
  let debits = 0;
  let referralRewards = 0;
  let redeemed = 0;
  for (const row of totals) {
    const amount = money(row._sum.amount);
    if (new Set<WalletTransactionType>([
      WalletTransactionType.CREDIT,
      WalletTransactionType.REFUND,
      WalletTransactionType.REFERRAL_REWARD,
      WalletTransactionType.PROMOTIONAL_REWARD,
    ]).has(row.type)) credits += amount;
    else debits += amount;
    if (row.type === WalletTransactionType.REFERRAL_REWARD) referralRewards += amount;
    if (row.type === WalletTransactionType.DEBIT && row.referenceType === "BOOKING_PAYMENT") redeemed += amount;
  }
  return {
    customerId: user.id,
    customerName: personName(user.firstName, user.lastName),
    mobile: user.phone,
    email: user.email,
    walletId: user.wallet?.id ?? null,
    balance: money(user.wallet?.balance),
    currency: user.wallet?.currency ?? "INR",
    totalWalletCredits: credits,
    totalWalletDebits: debits,
    totalReferralRewards: referralRewards,
    totalRedeemedAmount: redeemed,
    pendingReferralRewards: money(pendingAsReferrer._sum.referrerRewardAmount) + money(pendingAsReferred._sum.referredRewardAmount),
    lastWalletTransaction: lastTransaction ? { ...lastTransaction, amount: money(lastTransaction.amount) } : null,
    accountStatus: user.isActive ? "ACTIVE" : "INACTIVE",
    walletStatus: user.wallet ? "OPEN" : "NOT_INITIALIZED",
  };
}

export async function listReferralWalletTransactions(actorId: string, customerId: string, query: WalletTransactionHistoryQuery) {
  await assertAdminPermission(actorId, "referral.manage_wallet");
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
  const customer = await prisma.user.findFirst({
    where: { id: customerId, roles: { some: { role: { name: "CUSTOMER" } } } },
    select: { id: true },
  });
  if (!customer) fail(404, "CUSTOMER_NOT_FOUND", "Customer was not found.", "errors.not_found");
  const where: Prisma.WalletTransactionWhereInput = {
    customerId,
    ...(query.status ? { status: query.status as WalletTransactionStatus } : {}),
    ...(query.startAt || query.endAt ? {
      createdAt: { ...(query.startAt ? { gte: query.startAt } : {}), ...(query.endAt ? { lte: query.endAt } : {}) },
    } : {}),
  };
  const [rows, total] = await Promise.all([
    prisma.walletTransaction.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * limit,
      take: limit,
      select: {
        id: true,
        walletId: true,
        customerId: true,
        type: true,
        amount: true,
        previousBalance: true,
        updatedBalance: true,
        paymentMethod: true,
        referenceType: true,
        referenceId: true,
        description: true,
        status: true,
        createdAt: true,
      },
    }),
    prisma.walletTransaction.count({ where }),
  ]);
  return {
    items: rows.map((row) => ({
      ...row,
      amount: money(row.amount),
      previousBalance: money(row.previousBalance),
      updatedBalance: money(row.updatedBalance),
    })),
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
}

export async function createWalletAdjustment(actorId: string, customerId: string, input: WalletAdjustmentInput) {
  await assertAdminPermission(actorId, "referral.manage_wallet");
  const customer = await prisma.user.findFirst({
    where: { id: customerId, roles: { some: { role: { name: "CUSTOMER" } } } },
    select: { id: true },
  });
  if (!customer) fail(404, "CUSTOMER_NOT_FOUND", "Customer was not found.", "errors.not_found");
  const amountCents = toCents(input.amount);
  if (amountCents <= 0) fail(400, "INVALID_WALLET_ADJUSTMENT", "Adjustment amount must be greater than zero.", "wallet.invalid_adjustment");

  return prisma.$transaction(async (tx) => {
    if (input.idempotencyKey) {
      const previous = await tx.walletAdminAdjustment.findUnique({
        where: { idempotencyKey: input.idempotencyKey },
        include: { walletTransaction: true },
      });
      if (previous) {
        const sameOperation = previous.customerId === customerId
          && previous.walletTransaction.type === (input.direction === "CREDIT" ? WalletTransactionType.CREDIT : WalletTransactionType.DEBIT)
          && toCents(money(previous.walletTransaction.amount)) === amountCents
          && previous.reason === input.reason
          && previous.remarks === (input.adminRemarks ?? null)
          && previous.referenceId === (input.referenceId ?? null);
        if (!sameOperation) {
          fail(409, "IDEMPOTENCY_KEY_CONFLICT", "This idempotency key was already used.", "errors.record_conflict");
        }
        return {
          transactionId: previous.walletTransaction.id,
          balance: money(previous.walletTransaction.updatedBalance),
          adjustmentId: previous.id,
          idempotent: true,
        };
      }
    }
    const wallet = await tx.customerWallet.upsert({
      where: { customerId },
      update: {},
      create: { customerId, balance: 0, currency: "INR" },
    });
    await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "CustomerWallet" WHERE "id" = ${wallet.id} FOR UPDATE`);
    const lockedWallet = await tx.customerWallet.findUniqueOrThrow({ where: { id: wallet.id } });
    const previousCents = toCents(money(lockedWallet.balance));
    const updatedCents = input.direction === "CREDIT" ? previousCents + amountCents : previousCents - amountCents;
    if (updatedCents < 0) fail(409, "INSUFFICIENT_WALLET_BALANCE", "Adjustment cannot make the wallet balance negative.", "wallet.insufficient_balance");
    const previousBalance = fromCents(previousCents);
    const updatedBalance = fromCents(updatedCents);
    await tx.customerWallet.update({ where: { id: wallet.id }, data: { balance: updatedBalance } });
    const transaction = await tx.walletTransaction.create({
      data: {
        walletId: wallet.id,
        customerId,
        type: input.direction === "CREDIT" ? WalletTransactionType.CREDIT : WalletTransactionType.DEBIT,
        amount: fromCents(amountCents),
        previousBalance,
        updatedBalance,
        paymentMethod: "WALLET",
        referenceType: "ADMIN_ADJUSTMENT",
        referenceId: input.referenceId ?? null,
        description: input.reason,
        status: WalletTransactionStatus.COMPLETED,
      },
    });
    const adjustment = await tx.walletAdminAdjustment.create({
      data: {
        walletTransactionId: transaction.id,
        customerId,
        actorId,
        reason: input.reason,
        remarks: input.adminRemarks ?? null,
        referenceId: input.referenceId ?? null,
        idempotencyKey: input.idempotencyKey ?? null,
      },
    });
    await tx.subscriptionAuditLog.create({
      data: {
        actorId,
        action: `CUSTOMER_WALLET_${input.direction}`,
        targetType: "CUSTOMER_WALLET",
        targetId: customerId,
        details: {
          transactionId: transaction.id,
          adjustmentId: adjustment.id,
          amount: fromCents(amountCents),
          reason: input.reason,
          referenceId: input.referenceId ?? null,
        },
      },
    });
    return {
      transactionId: transaction.id,
      adjustmentId: adjustment.id,
      amount: fromCents(amountCents),
      direction: input.direction,
      previousBalance,
      balance: updatedBalance,
      idempotent: false,
    };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

function redemptionWhere(query: WalletRedemptionHistoryQuery): Prisma.WalletTransactionWhereInput {
  return {
    type: WalletTransactionType.DEBIT,
    referenceType: "BOOKING_PAYMENT",
    ...(query.customerId ? { customerId: query.customerId } : {}),
    ...(query.status ? { status: query.status as WalletTransactionStatus } : {}),
    ...(query.startAt || query.endAt ? {
      createdAt: { ...(query.startAt ? { gte: query.startAt } : {}), ...(query.endAt ? { lte: query.endAt } : {}) },
    } : {}),
    ...(query.minimumAmount !== undefined || query.maximumAmount !== undefined ? {
      amount: {
        ...(query.minimumAmount !== undefined ? { gte: Number(query.minimumAmount) } : {}),
        ...(query.maximumAmount !== undefined ? { lte: Number(query.maximumAmount) } : {}),
      },
    } : {}),
    ...(query.search ? {
      customer: { OR: [
        { firstName: { contains: query.search, mode: "insensitive" } },
        { lastName: { contains: query.search, mode: "insensitive" } },
        { phone: { contains: query.search } },
      ] },
    } : {}),
  };
}

export async function listWalletRedemptions(actorId: string, query: WalletRedemptionHistoryQuery) {
  await assertAdminPermission(actorId, "referral.manage_wallet");
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
  const where = redemptionWhere(query);
  const [rows, total] = await Promise.all([
    prisma.walletTransaction.findMany({
      where,
      include: { customer: { select: { id: true, firstName: true, lastName: true, phone: true } } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.walletTransaction.count({ where }),
  ]);
  const bookingIds = [...new Set(rows.flatMap((row) => row.referenceId ? [row.referenceId] : []))];
  const bookings = bookingIds.length ? await prisma.booking.findMany({
    where: { id: { in: bookingIds } },
    select: { id: true, createdAt: true },
  }) : [];
  const bookingNumbers = new Map(bookings.map((booking) => [
    booking.id,
    `BOOK-${booking.createdAt.getUTCFullYear()}-${booking.id.replace(/-/g, "").slice(0, 8).toUpperCase()}`,
  ]));
  return {
    items: rows.map((row) => ({
      id: row.id,
      transactionId: row.id,
      customerId: row.customerId,
      customerName: personName(row.customer.firstName, row.customer.lastName),
      mobile: row.customer.phone,
      amount: money(row.amount),
      originalWalletBalance: money(row.previousBalance),
      remainingWalletBalance: money(row.updatedBalance),
      bookingId: row.referenceId,
      bookingNumber: row.referenceId ? bookingNumbers.get(row.referenceId) ?? null : null,
      transactionDate: row.createdAt,
      status: row.status,
      rejectionReason: row.status === WalletTransactionStatus.FAILED ? row.description : null,
      createdAt: row.createdAt,
    })),
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
}

export async function referralManagementSummary(actorId: string, query: Parameters<typeof referrals.referralReports>[1]) {
  await assertAdminPermission(actorId, "referral.view_reports");
  const report = await referrals.referralReports(actorId, query);
  const where: Prisma.CustomerReferralRedemptionWhereInput = {
    ...(query.campaignId ? { campaignId: query.campaignId } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.startAt || query.endAt ? {
      createdAt: { ...(query.startAt ? { gte: query.startAt } : {}), ...(query.endAt ? { lte: query.endAt } : {}) },
    } : {}),
  };
  const monthlyConditions = [
    Prisma.sql`"createdAt" >= ${query.startAt ?? new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() - 11, 1))}`,
  ];
  if (query.endAt) monthlyConditions.push(Prisma.sql`"createdAt" <= ${query.endAt}`);
  if (query.campaignId) monthlyConditions.push(Prisma.sql`"campaignId" = ${query.campaignId}`);
  if (query.status) monthlyConditions.push(Prisma.sql`"status" = ${query.status}::"ReferralStatus"`);
  const [referrerIds, referredIds, referralCodes, redeemed, monthlyRows] = await Promise.all([
    prisma.customerReferralRedemption.groupBy({ by: ["referrerCustomerId"], where }),
    prisma.customerReferralRedemption.groupBy({ by: ["referredCustomerId"], where }),
    prisma.customerReferral.count({ where: { isPrimary: true } }),
    prisma.walletTransaction.aggregate({
      where: {
        type: WalletTransactionType.DEBIT,
        referenceType: "BOOKING_PAYMENT",
        status: WalletTransactionStatus.COMPLETED,
        ...(query.startAt || query.endAt ? { createdAt: { ...(query.startAt ? { gte: query.startAt } : {}), ...(query.endAt ? { lte: query.endAt } : {}) } } : {}),
      },
      _sum: { amount: true },
    }),
    prisma.$queryRaw<Array<{ month: Date; count: number }>>(Prisma.sql`
      SELECT date_trunc('month', "createdAt") AS month, COUNT(*)::int AS count
      FROM "CustomerReferralRedemption"
      WHERE ${Prisma.join(monthlyConditions, " AND ")}
      GROUP BY 1
      ORDER BY 1
    `),
  ]);
  const participants = new Set([
    ...referrerIds.map(({ referrerCustomerId }) => referrerCustomerId),
    ...referredIds.map(({ referredCustomerId }) => referredCustomerId),
  ]);
  const monthCounts = new Map<string, number>();
  for (const row of monthlyRows) {
    const month = `${row.month.getUTCFullYear()}-${String(row.month.getUTCMonth() + 1).padStart(2, "0")}`;
    monthCounts.set(month, row.count);
  }
  const now = new Date();
  const monthlyReferrals = Array.from({ length: 12 }, (_, index) => {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11 + index, 1));
    const month = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
    return { month, count: monthCounts.get(month) ?? 0 };
  });
  return {
    ...report,
    totalParticipatingCustomers: participants.size,
    totalReferralCodesGenerated: referralCodes,
    totalWalletRedemptionAmount: money(redeemed._sum.amount),
    averageRewardPerReferral: report.totalReferrals
      ? Math.round((report.totalWalletRewardsCredited / report.totalReferrals) * 100) / 100
      : 0,
    topReferringCustomers: [...report.referrerBreakdown]
      .sort((left, right) => right.referralCount - left.referralCount)
      .slice(0, 10),
    monthlyReferrals,
  };
}

const csv = (value: unknown) => `"${String(value ?? "").replace(/"/g, '""')}"`;

export async function exportAdminReferrals(
  actorId: string,
  query: Parameters<typeof referrals.listAdminReferrals>[1],
) {
  await assertAdminPermission(actorId, "referral.view");
  const pageSize = 100;
  const firstPage = await referrals.listAdminReferrals(actorId, { ...query, page: 1, limit: pageSize });
  const pageCount = Math.min(100, firstPage.pagination.pages);
  const pages = await Promise.all(Array.from({ length: Math.max(0, pageCount - 1) }, (_, index) =>
    referrals.listAdminReferrals(actorId, { ...query, page: index + 2, limit: pageSize }),
  ));
  const rows = [...firstPage.items, ...pages.flatMap((page) => page.items)];
  const header = [
    "referralId", "referralCode", "referrerCustomerId", "referrerName", "referrerMobile",
    "referredCustomerId", "referredName", "referredMobile", "campaignId", "campaignName",
    "createdAt", "acceptedAt", "status", "referrerRewardAmount", "referredRewardAmount",
    "referrerRewardStatus", "referredRewardStatus", "walletTransactionIds", "creditedAt", "rejectionReason",
  ];
  const lines = rows.map((row: any) => [
    row.id, row.referral.referralCode, row.referrerCustomerId,
    personName(row.referrer.firstName, row.referrer.lastName), row.referrer.phone,
    row.referredCustomerId, personName(row.referred.firstName, row.referred.lastName), row.referred.phone,
    row.campaign.id, row.campaign.name, row.createdAt?.toISOString(), row.acceptedAt?.toISOString(),
    row.status, money(row.referrerRewardAmount), money(row.referredRewardAmount),
    row.referrerRewardStatus, row.referredRewardStatus,
    row.walletTransactions.map((transaction: { id: string }) => transaction.id).join("|"),
    row.eligibleAt?.toISOString(), row.rejectionReason,
  ].map(csv).join(","));
  return [header.map(csv).join(","), ...lines].join("\r\n");
}

