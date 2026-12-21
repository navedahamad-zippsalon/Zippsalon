import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { commerceApi } from "../api/commerce";
import { queryKeys } from "../api/queryKeys";
import { REFERRAL_CODE_LENGTH } from "../navigation/ref";
import { invalidateMoney } from "./invalidateMoney";

const ONE_MINUTE = 60 * 1000;

// The customer's own code, what the campaign pays, and the totals.
export function useReferralSummary() {
  return useQuery({
    queryKey: queryKeys.referralSummary,
    queryFn: commerceApi.getReferralSummary,
    staleTime: 30 * 1000,
  });
}

// Referral history, loaded one page at a time.
export function useReferralHistory() {
  const query = useInfiniteQuery({
    queryKey: queryKeys.referralHistory,
    queryFn: ({ pageParam }) => commerceApi.getReferralHistory(pageParam),
    initialPageParam: 1,
    getNextPageParam: (lastPage, allPages) => (lastPage.hasMore ? allPages.length + 1 : undefined),
  });

  const items = (query.data?.pages || []).flatMap((page) => page.items);
  // The user joined with a friend's code if any row says they were invited.
  const hasJoinedWithCode = items.some((item) => !item.iInvited);

  return { ...query, items, hasJoinedWithCode };
}

// Checks a typed code. Waits until the code is complete, because shorter ones are always invalid.
export function useValidateReferral(code) {
  return useQuery({
    queryKey: [...queryKeys.referrals, "validate", code],
    queryFn: () => commerceApi.validateReferral(code),
    enabled: code.length === REFERRAL_CODE_LENGTH,
    retry: false,
    staleTime: ONE_MINUTE,
  });
}

export function useApplyReferral() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: commerceApi.applyReferral,
    onSuccess: () => invalidateMoney(queryClient),
  });
}
