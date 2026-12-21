import { useQuery } from "@tanstack/react-query";
import { commerceApi } from "../api/commerce";
import { queryKeys } from "../api/queryKeys";

// Balance plus the latest transactions that came with it.
export function useWallet() {
  return useQuery({
    queryKey: queryKeys.wallet,
    queryFn: commerceApi.getWallet,
    staleTime: 30 * 1000,
  });
}

// Full transaction list (latest 100).
export function useWalletTransactions() {
  return useQuery({
    queryKey: queryKeys.walletTransactions,
    queryFn: commerceApi.getWalletTransactions,
    staleTime: 30 * 1000,
  });
}
