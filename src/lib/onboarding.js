// Both applications use these stage names through the API response.
export const ONBOARDING_LABELS = {
  WAITING: "Waiting",
  KYC_PENDING: "KYC Pending",
  AGREEMENT_PENDING: "Agreement Pending",
  QC_PENDING: "Final Verification",
  GO_LIVE: "Go Live Pending",
  LIVE: "Live",
};

export const ONBOARDING_STAGES = Object.entries(ONBOARDING_LABELS).map(([value, label]) => ({ value, label }));

// Keep older genuinely-live salons visible while new salons use the explicit LIVE stage.
export const LIVE_SALON_WHERE = {
  OR: [{ onboardingStage: "LIVE" }, { onboardingStage: "GO_LIVE", goLiveAt: { not: null } }],
};
