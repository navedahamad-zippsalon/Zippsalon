// Configuration for ZippSalon Founder Dashboard

export const STAGE_SLA = {
  WAITING: 2,
  KYC_PENDING: 3,
  AGREEMENT_PENDING: 4,
  QC_PENDING: 2,
  GO_LIVE: 2,
};

export const HEALTH_CONFIG = {
  weights: {
    booking: 0.35,
    feature: 0.25,
    support: 0.20,
    nps: 0.10,
    payment: 0.10,
  },
  threshold: 55, // Accounts with healthScore below 55 need CS outreach
};

export const RUNWAY_SCENARIOS = {
  base: { revenueGrowth: 1.0, expenseGrowth: 1.0 }, // 3-month trailing avg
  best: { revenueGrowth: 1.15, expenseGrowth: 1.0 }, // +15% revenue, flat expenses
  worst: { revenueGrowth: 0.90, expenseGrowth: 1.10 }, // -10% revenue, +10% expenses
};

export const CACHE_TTL_MS = 60 * 1000; // 60 seconds aggregate cache
export const TIMEZONE = "Asia/Kolkata"; // IST (+05:30)

