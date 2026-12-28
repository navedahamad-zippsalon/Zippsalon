import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { Check, Loader2, RefreshCw, ShieldCheck, X, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { subscriptionErrorMessage, subscriptionService } from '@/services/subscription.service'
import { formatSubscriptionCurrency, formatSubscriptionDate, isSubscriptionActive, statusConfig } from '@/lib/subscription-utils'
import type { BillingCycle, SubscriptionPlan } from '@/types/subscription'
import { SubscriptionFeatureList } from '@/modules/subscription/components/SubscriptionFeatureList'
import { SubscriptionPlanLimits } from '@/modules/subscription/components/SubscriptionPlanLimits'
import { useAuthStore } from '@/store/useAuthStore'
import { normalizeBillingCycle } from '@/lib/subscription-utils'
import { refreshSubscriptionState, subscriptionFeaturesQueryKey, subscriptionPlansQueryKey, subscriptionQueryKey, useSubscription } from '@/modules/subscription/hooks/useSubscription'

const getPlanFeatures = (plan: SubscriptionPlan) => plan.features || []
const planKey = (plan?: SubscriptionPlan | null) => String(plan?.code || plan?.slug || plan?.name || '').trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_')
const planRank = (plan?: SubscriptionPlan | null) => {
  const rank = ['FREE', 'BASIC', 'ADVANCE', 'ENTERPRISE'].indexOf(planKey(plan))
  return rank === -1 ? Number.MAX_SAFE_INTEGER : rank
}

export default function SubscriptionPage() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [billingCycle, setBillingCycle] = useState<BillingCycle>('MONTHLY')
  const [cancelOpen, setCancelOpen] = useState(false)
  const [cancelReason, setCancelReason] = useState('')
  const [checkoutPlan, setCheckoutPlan] = useState<string | null>(null)
  const [selectedPlan, setSelectedPlan] = useState<SubscriptionPlan | null>(null)
  const user = useAuthStore((state) => state.user)

  const current = useSubscription()
  const plans = useQuery({ queryKey: [...subscriptionPlansQueryKey, user?.id, user?.salonId], queryFn: subscriptionService.getPlans, staleTime: 60_000, enabled: Boolean(user) })
  const features = useQuery({ queryKey: [...subscriptionFeaturesQueryKey, user?.id, user?.salonId], queryFn: subscriptionService.getFeatureAccess, staleTime: 60_000, enabled: Boolean(user) })
  const cancel = useMutation({
    mutationFn: () => subscriptionService.cancelSubscription(cancelReason.trim() || 'Vendor cancelled subscription'),
    onSuccess: async () => {
      await refreshSubscriptionState(queryClient)
      setCancelOpen(false)
      setCancelReason('')
      toast.success('Your subscription has been cancelled. You are now on the Free plan.')
    },
    onError: (error) => toast.error(subscriptionErrorMessage(error)),
  })

  const availablePlans = plans.data || []
  const monthlyEnabled = availablePlans.some((plan) => plan.monthlyEnabled !== false && plan.monthlyPrice !== null && plan.monthlyPrice !== undefined)
  const annualEnabled = availablePlans.some((plan) => plan.annualEnabled === true && plan.annualPrice !== null && plan.annualPrice !== undefined)
  const selectedBillingCycle: BillingCycle = billingCycle === 'MONTHLY' && !monthlyEnabled && annualEnabled ? 'ANNUAL' : billingCycle === 'ANNUAL' && !annualEnabled && monthlyEnabled ? 'MONTHLY' : billingCycle

  const activeStatus = statusConfig(current.data?.status)
  const refreshAll = () => { void refreshSubscriptionState(queryClient) }

  const startCheckout = async (plan: SubscriptionPlan) => {
    if (checkoutPlan) return
    setCheckoutPlan(plan.id)
    try {
      await queryClient.fetchQuery({ queryKey: [...subscriptionQueryKey, user?.id, user?.salonId], queryFn: subscriptionService.getCurrentSubscription, staleTime: 0 })
      const checkout = await subscriptionService.checkout(plan.id, selectedBillingCycle)
      if (checkout.free) {
        await queryClient.invalidateQueries({ queryKey: subscriptionQueryKey })
        const subscription = await queryClient.fetchQuery({ queryKey: [...subscriptionQueryKey, user?.id, user?.salonId], queryFn: subscriptionService.getCurrentSubscription, staleTime: 0 })
        setCheckoutPlan(null)
        setSelectedPlan(null)
        if (isSubscriptionActive(subscription)) {
          toast.success('Your free plan is now active.')
          navigate('/dashboard', { replace: true })
        } else {
          toast.info('Your free plan is being activated. Refresh your subscription status shortly.')
        }
        return
      }
      if (!checkout.keyId || !checkout.orderId || !checkout.amount) throw new Error('The payment session was incomplete.')
      setCheckoutPlan(null)
      navigate('/subscriptions/payment', { state: { checkout, planName: checkout.plan?.name || plan.name, billingCycle: selectedBillingCycle } })
    } catch (error) {
      setCheckoutPlan(null)
      toast.error(subscriptionErrorMessage(error, 'Unable to start checkout.'))
      if ((error as { response?: { status?: number } }).response?.status === 409) refreshAll()
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-8 p-4 sm:p-8">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div><p className="text-sm font-medium text-primary">Account billing</p><h1 className="mt-1 text-3xl font-bold">Subscription</h1><p className="mt-2 text-muted-foreground">Choose the plan that fits your salon today.</p>{user && <p className="mt-2 text-sm text-muted-foreground">{user.firstName} {user.lastName} · {user.email}</p>}</div>
        <Button variant="outline" onClick={refreshAll}><RefreshCw className="h-4 w-4" /> Refresh</Button>
      </header>

      {current.isLoading && <Card><CardContent className="p-5 text-muted-foreground">Loading your current subscription...</CardContent></Card>}
      {current.isError && <Card className="border-destructive/40"><CardContent className="flex items-center gap-3 p-5 text-destructive"><XCircle className="h-5 w-5" />Unable to load your current subscription. Plans remain available below.<Button variant="link" onClick={() => void current.refetch()}>Retry</Button></CardContent></Card>}
      {current.data && <Card><CardHeader className="flex-row items-start justify-between gap-4"><div><CardTitle className="flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-primary" />Current subscription</CardTitle><CardDescription className="mt-2">{activeStatus.description}</CardDescription></div><Badge variant={activeStatus.variant}>{activeStatus.label}</Badge></CardHeader><CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"><div><p className="text-xs text-muted-foreground">Plan</p><p className="font-semibold">{current.data.plan?.name || 'Free Plan'}</p></div><div><p className="text-xs text-muted-foreground">Billing</p><p className="font-semibold">{normalizeBillingCycle(current.data.billingCycle) || 'MONTHLY'}</p></div><div><p className="text-xs text-muted-foreground">Amount</p><p className="font-semibold">{formatSubscriptionCurrency(current.data.amount ?? 0, current.data.currency || undefined)}</p></div><div><p className="text-xs text-muted-foreground">Start date</p><p className="font-semibold">{formatSubscriptionDate(current.data.startsAt)}</p></div><div><p className="text-xs text-muted-foreground">Renewal / expiry</p><p className="font-semibold">{formatSubscriptionDate(current.data.renewsAt || current.data.expiresAt)}</p></div>{current.data.cancellationReason && <div className="sm:col-span-2 text-sm text-muted-foreground">Cancellation reason: {current.data.cancellationReason}</div>}{isSubscriptionActive(current.data) && planKey(current.data.plan) !== 'FREE' && <div className="sm:col-span-2 lg:col-span-4"><Button variant="outline" onClick={() => setCancelOpen(true)}>Cancel subscription</Button></div>}</CardContent></Card>}

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"><div><h2 className="text-2xl font-semibold">Available plans</h2><p className="text-sm text-muted-foreground">Prices and features are provided by your subscription service.</p></div><div className="inline-flex w-fit rounded-lg border bg-muted p-1"><Button size="sm" variant={selectedBillingCycle === 'MONTHLY' ? 'default' : 'ghost'} disabled={!monthlyEnabled} onClick={() => setBillingCycle('MONTHLY')}>Monthly</Button><Button size="sm" variant={selectedBillingCycle === 'ANNUAL' ? 'default' : 'ghost'} disabled={!annualEnabled} onClick={() => setBillingCycle('ANNUAL')}>Annual</Button></div></div>
      {plans.isLoading && <div className="flex justify-center p-12"><Loader2 className="h-7 w-7 animate-spin text-primary" /></div>}
      {plans.isError && <Card><CardContent className="p-8 text-center text-destructive">Unable to load plans. <Button variant="link" onClick={() => void plans.refetch()}>Try again</Button></CardContent></Card>}
      {!plans.isLoading && !plans.isError && availablePlans.length === 0 && <Card><CardContent className="p-8 text-center text-muted-foreground">No plans are available right now.</CardContent></Card>}
      <div className="grid gap-5 lg:grid-cols-2 xl:grid-cols-4">{availablePlans.map((plan) => {
        const isCurrentPlan = Boolean(current.data?.plan && planKey(current.data.plan) === planKey(plan))
        return <PlanCard key={plan.code || plan.id} plan={plan} currentPlan={current.data?.plan} billingCycle={selectedBillingCycle} busy={checkoutPlan === plan.id} isCurrentPlan={isCurrentPlan} disabled={Boolean(checkoutPlan) || plan.isActive === false || isCurrentPlan} onSelect={() => setSelectedPlan(plan)} />
      })}</div>
      {features.data && features.data.length > 0 && <Card><CardHeader><CardTitle>Current feature access</CardTitle><CardDescription>Access reflects the backend entitlement service.</CardDescription></CardHeader><CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{features.data.map((feature, index) => { const nested = typeof feature.feature === 'object' && feature.feature !== null ? feature.feature : null; const label = feature.name || feature.key || (typeof feature.feature === 'string' ? feature.feature : nested?.displayName || nested?.name || nested?.key) || 'Feature'; return <div key={`${label}-${index}`} className="flex items-center gap-2 text-sm">{feature.enabled ? <Check className="h-4 w-4 text-emerald-600" /> : <X className="h-4 w-4 text-muted-foreground" />}<span>{label}</span></div> })}</CardContent></Card>}
      <Dialog open={Boolean(selectedPlan)} onOpenChange={(open) => { if (!open && !checkoutPlan) setSelectedPlan(null) }}><DialogContent><DialogHeader><DialogTitle>Selected plan</DialogTitle><DialogDescription>The final amount is created and confirmed by the backend checkout service.</DialogDescription></DialogHeader>{selectedPlan && <div className="space-y-3 rounded-lg bg-muted/50 p-4"><div className="flex justify-between gap-4"><span>Plan</span><strong>{selectedPlan.name}</strong></div><div className="flex justify-between gap-4"><span>Billing</span><strong>{selectedBillingCycle}</strong></div><div className="flex justify-between gap-4"><span>Displayed amount</span><strong>{formatSubscriptionCurrency(selectedBillingCycle === 'ANNUAL' ? selectedPlan.annualPrice : selectedPlan.monthlyPrice, selectedPlan.currency || undefined)}</strong></div></div>}<DialogFooter><Button variant="outline" disabled={Boolean(checkoutPlan)} onClick={() => setSelectedPlan(null)}>Back to plans</Button><Button disabled={!selectedPlan || Boolean(checkoutPlan)} onClick={() => { if (selectedPlan) void startCheckout(selectedPlan) }}>{checkoutPlan ? <Loader2 className="h-4 w-4 animate-spin" /> : null}{checkoutPlan ? 'Creating checkout...' : 'Continue to payment'}</Button></DialogFooter></DialogContent></Dialog>
      <Dialog open={cancelOpen} onOpenChange={(open) => { if (!cancel.isPending) setCancelOpen(open) }}><DialogContent><DialogHeader><DialogTitle>Are you sure you want to cancel your subscription?</DialogTitle><DialogDescription>Your account will immediately move to the Free plan. Paid-plan features and menus will no longer be available.</DialogDescription></DialogHeader><Input placeholder="Optional cancellation reason" value={cancelReason} maxLength={500} onChange={(event) => setCancelReason(event.target.value)} /><DialogFooter><Button variant="outline" disabled={cancel.isPending} onClick={() => setCancelOpen(false)}>Keep subscription</Button><Button variant="destructive" disabled={cancel.isPending} onClick={() => cancel.mutate()}>{cancel.isPending && <Loader2 className="h-4 w-4 animate-spin" />}Cancel subscription</Button></DialogFooter></DialogContent></Dialog>
    </div>
  )
}

function PlanCard({ plan, currentPlan, billingCycle, busy, isCurrentPlan, disabled, onSelect }: { plan: SubscriptionPlan; currentPlan?: SubscriptionPlan | null; billingCycle: BillingCycle; busy: boolean; isCurrentPlan: boolean; disabled: boolean; onSelect: () => void }) {
  const amount = billingCycle === 'ANNUAL' ? plan.annualPrice : plan.monthlyPrice
  const description = billingCycle === 'ANNUAL' ? plan.annualDescription : plan.monthlyDescription
  const features = useMemo(() => getPlanFeatures(plan), [plan])
  const monthlyLabel = formatSubscriptionCurrency(plan.monthlyPrice, plan.currency || undefined)
  const annualLabel = formatSubscriptionCurrency(plan.annualPrice, plan.currency || undefined)
  const cycleEnabled = billingCycle === 'ANNUAL' ? plan.annualEnabled === true && plan.annualPrice !== null && plan.annualPrice !== undefined : plan.monthlyEnabled !== false && plan.monthlyPrice !== null && plan.monthlyPrice !== undefined
  const actionLabel = isCurrentPlan ? 'Current Plan' : currentPlan && planRank(plan) < planRank(currentPlan) ? 'Change Plan' : 'Upgrade'
  return <Card className={plan.highlight ? 'border-primary shadow-lg' : ''}><CardHeader>{(plan.badge || plan.badgeText) && <Badge className="w-fit">{plan.badge || plan.badgeText}</Badge>}<CardTitle className="flex items-center justify-between gap-2">{plan.name}{plan.highlight && <span className="text-xs font-normal text-primary">Recommended</span>}</CardTitle><CardDescription>{plan.shortDescription || plan.description || 'Subscription plan'}</CardDescription><div className="space-y-1 pt-3"><div className="text-3xl font-bold">{formatSubscriptionCurrency(amount, plan.currency || undefined)}<span className="text-sm font-normal text-muted-foreground"> / {billingCycle.toLowerCase()}</span></div><p className="text-sm text-muted-foreground">{billingCycle === 'MONTHLY' ? `${monthlyLabel} / month` : `${annualLabel} / year`}</p>{billingCycle === 'MONTHLY' && plan.annualEnabled && plan.annualPrice !== null && plan.annualPrice !== undefined && <p className="text-xs text-muted-foreground">Annual: {annualLabel} / year</p>}{billingCycle === 'ANNUAL' && plan.monthlyEnabled !== false && plan.monthlyPrice !== null && plan.monthlyPrice !== undefined && <p className="text-xs text-muted-foreground">Monthly: {monthlyLabel} / month</p>}</div>{description && <p className="text-sm text-muted-foreground">{description}</p>}{plan.promotionalText && <p className="text-sm font-medium text-primary">{plan.promotionalText}</p>}</CardHeader><CardContent className="space-y-5"><SubscriptionPlanLimits plan={plan} /><SubscriptionFeatureList features={features} /><Button className="w-full" disabled={disabled || !cycleEnabled} onClick={onSelect}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}{busy ? 'Processing...' : isCurrentPlan ? 'Current Plan' : plan.ctaText || actionLabel}</Button>{plan.trialDays ? <p className="text-center text-xs text-muted-foreground">{plan.trialDays}-day trial</p> : null}<p className="text-xs text-muted-foreground">{plan.renewalText || 'Renewal details are provided at checkout.'}</p></CardContent></Card>
}
