import { useQuery, type QueryClient } from '@tanstack/react-query'
import { useAuthStore } from '@/store/useAuthStore'
import { subscriptionService } from '@/services/subscription.service'
import { isSubscriptionActive } from '@/lib/subscription-utils'
import { canAccessVendorSubscription } from '@/lib/subscription-access'
import type { Subscription } from '@/types/subscription'

export const subscriptionQueryKey = ['subscription-current'] as const
export const subscriptionPlansQueryKey = ['subscription-plans'] as const
export const subscriptionFeaturesQueryKey = ['subscription-features'] as const

const freePlan = {
  id: 'free',
  code: 'FREE',
  name: 'Free Plan',
  monthlyPrice: 0,
  annualPrice: 0,
  currency: 'INR',
  monthlyEnabled: true,
  annualEnabled: false,
  isActive: true,
  features: [],
}

const subscriptionWithFreeFallback = async (): Promise<Subscription | null> => {
  const current = await subscriptionService.getCurrentSubscription()
  if (current) return current
  const plans = await subscriptionService.getPlans()
  const backendFreePlan = plans.find((plan) => String(plan.code || plan.slug || plan.name).trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_') === 'FREE')
  return {
    status: 'ACTIVE',
    billingCycle: 'MONTHLY',
    amount: 0,
    currency: 'INR',
    plan: backendFreePlan || freePlan,
  }
}

export async function refreshSubscriptionState(queryClient: QueryClient) {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: subscriptionQueryKey }),
    queryClient.invalidateQueries({ queryKey: subscriptionFeaturesQueryKey }),
    queryClient.invalidateQueries({ queryKey: subscriptionPlansQueryKey }),
    queryClient.invalidateQueries({ queryKey: ['my-permissions'] }),
    queryClient.invalidateQueries({ queryKey: ['authorized-menus'] }),
    queryClient.invalidateQueries({ queryKey: ['sidebar-menus'] }),
    queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
    queryClient.invalidateQueries({ queryKey: ['dashboard-report-analytics'] }),
    queryClient.invalidateQueries({ queryKey: ['dashboard-filters'] }),
    queryClient.invalidateQueries({ queryKey: ['reports-analytics'] }),
    queryClient.invalidateQueries({ queryKey: ['reports-filters'] }),
    queryClient.invalidateQueries({ queryKey: ['expenses-list'] }),
    queryClient.invalidateQueries({ queryKey: ['expenses-overview'] }),
    queryClient.invalidateQueries({ queryKey: ['expense-filters'] }),
    queryClient.invalidateQueries({ queryKey: ['expense-categories'] }),
    queryClient.invalidateQueries({ queryKey: ['expense'] }),
    queryClient.invalidateQueries({ queryKey: ['subscription-payments'] }),
    queryClient.invalidateQueries({ queryKey: ['subscription-invoices'] }),
  ])
  await Promise.all([
    queryClient.refetchQueries({ queryKey: subscriptionQueryKey }),
    queryClient.refetchQueries({ queryKey: ['my-permissions'] }),
    queryClient.refetchQueries({ queryKey: ['authorized-menus'] }),
    queryClient.refetchQueries({ queryKey: ['sidebar-menus'] }),
  ])
}

export function useSubscription() {
  const user = useAuthStore((state) => state.user)
  const isVendor = canAccessVendorSubscription(user)
  const query = useQuery({
    queryKey: [...subscriptionQueryKey, user?.id, user?.salonId],
    queryFn: subscriptionWithFreeFallback,
    enabled: isVendor,
    retry: 1,
    staleTime: 60_000,
    refetchOnWindowFocus: true,
  })

  return {
    ...query,
    subscription: query.data || null,
    hasSubscription: Boolean(query.data),
    hasActiveSubscription: isSubscriptionActive(query.data),
    isVendor,
    isUnavailable: query.isError,
  }
}
