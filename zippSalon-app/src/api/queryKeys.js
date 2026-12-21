// All wallet and referral query keys live here so every screen uses the same ones.
// "wallet" is the parent of "transactions", so refreshing wallet refreshes both.
export const queryKeys = {
  wallet: ["customer", "wallet"],
  walletTransactions: ["customer", "wallet", "transactions"],
  // Summary and history sit under "referrals", so refreshing "referrals" refreshes both.
  referrals: ["customer", "referral"],
  referralSummary: ["customer", "referral", "summary"],
  referralHistory: ["customer", "referral", "history"],
  home: ["customer", "home"],
  profileDashboard: ["customer", "profile", "dashboard"],
  myReviews: ["customer", "reviews"],
};
