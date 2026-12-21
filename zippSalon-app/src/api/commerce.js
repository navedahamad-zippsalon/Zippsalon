import { api } from "./client";
import {
  toTransaction,
  toWallet,
  toReferralSummary,
  toReferralHistoryItem,
  toCodeCheck,
  toAppliedReferral,
} from "./mappers";

const HISTORY_PAGE_SIZE = 20;

const cleanCode = (code) => String(code || "").trim().toUpperCase();

export const commerceApi = {
  getWallet: async () => {
    const res = await api.get("/customer/wallet");
    return toWallet(res.data?.data);
  },

  getWalletTransactions: async () => {
    const res = await api.get("/customer/wallet/transactions");
    const data = res.data?.data;
    return Array.isArray(data) ? data.map(toTransaction) : [];
  },

  getCoupons: async (params = {}) => {
    const res = await api.get("/customer/coupons", { params });
    const data = res.data?.data;
    return Array.isArray(data) ? data : [];
  },

  getAdvertisements: async () => {
    const res = await api.get("/customer/advertisements");
    const data = res.data?.data;
    return Array.isArray(data) ? data : [];
  },

  // Also creates the customer's code on the first call.
  getReferralSummary: async () => {
    const res = await api.get("/customer/referrals/summary");
    return toReferralSummary(res.data?.data);
  },

  getReferralHistory: async (page = 1) => {
    const res = await api.get("/customer/referrals/history", {
      params: { page, limit: HISTORY_PAGE_SIZE },
    });
    const data = res.data?.data;
    return {
      items: (data?.items || []).map(toReferralHistoryItem),
      hasMore: page < Number(data?.pagination?.pages ?? 1),
    };
  },

  // Checks a code without using it.
  validateReferral: async (code) => {
    const res = await api.post("/customer/referral/validate", { code: cleanCode(code) });
    return toCodeCheck(res.data?.data);
  },

  applyReferral: async (code) => {
    const res = await api.post("/customer/referrals/apply", { code: cleanCode(code) });
    return toAppliedReferral(res.data?.data);
  },
};
