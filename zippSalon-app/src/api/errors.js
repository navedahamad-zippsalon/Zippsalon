import { errorMessage } from "./client";

// Small helpers that read known failures from an API error.

const status = (e) => e?.response?.status;
const code = (e) => e?.response?.data?.code;

export const isNetworkError = (e) => !e?.response;

// The referral campaign is switched off.
export const isCampaignInactive = (e) => code(e) === "REFERRAL_CAMPAIGN_INACTIVE";

// Wallet balance changed while the payment was starting.
export const isBalanceChanged = (e) => status(e) === 409;

// Messages for referral errors. They are matched on the error code, because the
// server message for some of them is only "The request could not be completed."
const REFERRAL_MESSAGES = {
  SELF_REFERRAL_NOT_ALLOWED: "You can't use your own invite code. Ask a friend for theirs.",
  REFERRAL_ALREADY_USED: "You have already used a referral code.",
  REFERRAL_CODE_INVALID: "This code isn't valid. Check it and try again.",
  REFERRAL_LIMIT_REACHED: "This code has reached its referral limit.",
  REFERRAL_CAMPAIGN_INACTIVE: "Referral rewards are not available right now.",
  CAMPAIGN_BUDGET_EXCEEDED: "Referral rewards are not available right now.",
};

export function referralErrorMessage(e) {
  return REFERRAL_MESSAGES[code(e)] || errorMessage(e);
}

// Messages for review errors, matched on the error code.
const REVIEW_MESSAGES = {
  REVIEW_ALREADY_EXISTS: "You have already reviewed this visit.",
  REVIEW_BOOKING_INCOMPLETE: "You can review once your visit is complete.",
  REVIEW_BOOKING_NOT_FOUND: "We couldn't find this booking.",
  REVIEW_NOT_FOUND: "This review no longer exists.",
  REVIEW_MODIFICATION_CONFLICT: "This review just changed. Please try again.",
  REVIEW_SERVICE_NOT_IN_BOOKING: "That service wasn't part of this visit.",
  REVIEW_BOOKING_CANCELLED: "Cancelled bookings can't be reviewed.",
  REVIEW_NOT_AVAILABLE_UNTIL_PAYMENT_OR_BILL: "You can review once your payment is complete.",
};

export function reviewErrorMessage(e) {
  return REVIEW_MESSAGES[code(e)] || errorMessage(e);
}
