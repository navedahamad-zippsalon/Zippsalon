import { useQuery } from '@tanstack/react-query'
import { Lock, ArrowUpRight } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { subscriptionService } from '@/services/subscription.service'
import { hasSubscriptionFeature } from '@/lib/subscription-utils'
import { subscriptionFeaturesQueryKey, useSubscription } from '@/modules/subscription/hooks/useSubscription'
import { useAuthStore } from '@/store/useAuthStore'

export function FeatureGate({ feature, children }: { feature: string; children: React.ReactNode }) {
  const navigate = useNavigate()
  const normalizedFeature = feature.trim().toUpperCase().replace(/[-\s]/g, '_')
  const user = useAuthStore((state) => state.user)
  const subscription = useSubscription()
  const access = useQuery({
    queryKey: [...subscriptionFeaturesQueryKey, user?.id, user?.salonId, subscription.subscription?.plan?.id],
    queryFn: subscriptionService.getFeatureAccess,
    enabled: subscription.isVendor,
    staleTime: 60_000,
  })
  // Stories are available on every subscription plan; existing feed permissions still apply.
  if (['STORY', 'STORIES', 'FEED_STORIES'].includes(normalizedFeature)) return <>{children}</>
  if (!subscription.isVendor) return <>{children}</>
  if (access.isLoading || subscription.isLoading) return <div className="animate-pulse rounded-lg border p-6 text-sm text-muted-foreground">Checking feature access...</div>
  if (subscription.isError || access.isError) return <div className="rounded-lg border border-destructive/40 p-6 text-sm text-destructive">Unable to verify subscription access. Please try again.</div>
  if (!subscription.hasActiveSubscription) return <div className="rounded-lg border border-dashed p-6 text-center"><Lock className="mx-auto mb-3 h-7 w-7 text-muted-foreground" /><p className="font-medium">An active subscription is required.</p><Button className="mt-4" onClick={() => navigate('/subscriptions')}><ArrowUpRight className="h-4 w-4" /> View plans</Button></div>
  if (access.isError || hasSubscriptionFeature(access.data, feature)) return <>{children}</>
  return (
    <div className="rounded-xl border border-dashed p-8 text-center">
      <Lock className="mx-auto mb-3 h-8 w-8 text-muted-foreground" />
      <h3 className="font-semibold">Feature unavailable</h3>
      <p className="mt-1 text-sm text-muted-foreground">Upgrade your plan to unlock this feature.</p>
      <Button className="mt-4" onClick={() => navigate('/subscriptions')}><ArrowUpRight className="h-4 w-4" /> View plans</Button>
    </div>
  )
}
