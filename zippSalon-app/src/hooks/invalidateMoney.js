import { queryKeys } from "../api/queryKeys";

// Call this after anything that can change money: pay, cancel, refund, apply a referral.
// It refreshes every screen that shows the wallet or referral numbers.
export function invalidateMoney(queryClient) {
  queryClient.invalidateQueries({ queryKey: queryKeys.wallet });
  queryClient.invalidateQueries({ queryKey: queryKeys.referrals });
  queryClient.invalidateQueries({ queryKey: queryKeys.home });
  queryClient.invalidateQueries({ queryKey: queryKeys.profileDashboard });
}
