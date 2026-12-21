// Turns raw backend rows into simple objects the screens can show.
// Every rule about direction, title and rounding lives in this one file.

// Money values come from the server as floats. Round to 2 decimals.
export const roundMoney = (value) => Math.round((Number(value) || 0) * 100) / 100;

// "in" = money added, "out" = money spent, "unknown" = we are not sure.
const DIRECTION_BY_TYPE = {
  CREDIT: "in",
  REFUND: "in",
  REFERRAL_REWARD: "in",
  PROMOTIONAL_REWARD: "in",
  DEBIT: "out",
};

const TITLE_BY_TYPE = {
  CREDIT: "Wallet Credit",
  DEBIT: "Wallet Payment",
  REFUND: "Booking Refund",
  REFERRAL_REWARD: "Referral Reward",
  PROMOTIONAL_REWARD: "Promotional Reward",
  BOOKING_ADJUSTMENT: "Booking Adjustment",
};

export function toTransaction(row) {
  const type = String(row?.type || "").toUpperCase();
  // Only a booking payment points at the booking id. A refund points at a payment id.
  const isBookingPayment = String(row?.referenceType || "").toUpperCase() === "BOOKING_PAYMENT";

  return {
    id: row?.id,
    type,
    direction: DIRECTION_BY_TYPE[type] || "unknown",
    amount: roundMoney(Math.abs(Number(row?.amount ?? 0))),
    title: row?.description || TITLE_BY_TYPE[type] || "Wallet Transaction",
    status: String(row?.status || "COMPLETED").toUpperCase(),
    createdAt: row?.createdAt,
    bookingId: isBookingPayment && row?.referenceId ? String(row.referenceId) : null,
  };
}

export function toWallet(data) {
  return {
    balance: roundMoney(data?.balance),
    transactions: Array.isArray(data?.transactions) ? data.transactions.map(toTransaction) : [],
  };
}

// When the reward is paid, as set by the campaign.
const REWARD_TIMING = {
  REGISTRATION_OTP: "right after the code is applied",
  FIRST_BOOKING: "after the first booking is made",
  FIRST_COMPLETED_PAID_BOOKING: "after the first booking is completed and paid",
};

export const rewardTiming = (condition) =>
  REWARD_TIMING[condition] || "once the campaign condition is met";

// Summary of the customer's own code and what the campaign pays.
export function toReferralSummary(data) {
  const campaign = data?.campaign || {};

  return {
    code: data?.referralCode || "",
    link: data?.referralUrl || "",
    successfulReferrals: Number(data?.totalSuccessfulReferrals ?? 0),
    pendingReferrals: Number(data?.pendingReferrals ?? 0),
    totalEarned: roundMoney(data?.totalRewardsEarned),
    pendingReward: roundMoney(data?.pendingRewardAmount),
    campaign: {
      isActive: Boolean(campaign.isActive),
      friendReward: roundMoney(campaign.referredCustomerReward),
      myReward: roundMoney(campaign.referrerReward),
      condition: campaign.eligibilityCondition || null,
    },
  };
}

const fullName = (person) =>
  [person?.firstName, person?.lastName].filter(Boolean).join(" ") || "A friend";

// One row of referral history. "REFERRER" means I invited a friend.
export function toReferralHistoryItem(row) {
  const iInvited = row?.role === "REFERRER";

  return {
    id: row?.id,
    iInvited,
    friendName: fullName(iInvited ? row?.referredCustomer : row?.referredBy),
    date: row?.referralDate,
    status: String(row?.status || "PENDING").toUpperCase(),
    reward: roundMoney(iInvited ? row?.referrerRewardAmount : row?.referredCustomerRewardAmount),
    rewardStatus: String(row?.rewardStatus || "PENDING").toUpperCase(),
  };
}

// Answer of "is this code usable". Only the reward the friend would get matters here.
export function toCodeCheck(data) {
  return {
    friendReward: roundMoney(data?.campaign?.referredCustomerReward),
    condition: data?.campaign?.eligibilityCondition || null,
  };
}

// Result of applying a code. "REWARDED" means the money is already in the wallet.
export function toAppliedReferral(data) {
  return {
    rewardPaid: data?.status === "REWARDED",
    reward: roundMoney(data?.referredRewardAmount),
    condition: data?.eligibilityCondition || null,
  };
}
