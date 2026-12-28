import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, CheckCircle2, CreditCard, Loader2, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { formatSubscriptionCurrency, isSubscriptionActive } from '@/lib/subscription-utils'
import { subscriptionErrorMessage, subscriptionService } from '@/services/subscription.service'
import type { BillingCycle, CheckoutResponse } from '@/types/subscription'
import { useAuthStore } from '@/store/useAuthStore'
import { refreshSubscriptionState, subscriptionQueryKey } from '@/modules/subscription/hooks/useSubscription'

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void; on: (event: string, callback: (response: Record<string, string>) => void) => void }
  }
}

const loadRazorpay = () => new Promise<boolean>((resolve) => {
  if (window.Razorpay) return resolve(true)
  const script = document.createElement('script')
  script.src = 'https://checkout.razorpay.com/v1/checkout.js'
  script.onload = () => resolve(true)
  script.onerror = () => resolve(false)
  document.body.appendChild(script)
})

interface PaymentLocationState {
  checkout: CheckoutResponse
  planName: string
  billingCycle: BillingCycle
}

export default function SubscriptionPaymentPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const queryClient = useQueryClient()
  const user = useAuthStore((state) => state.user)
  const state = location.state as PaymentLocationState | null
  const [paymentState, setPaymentState] = useState<'IDLE' | 'OPENING' | 'VERIFYING' | 'FAILED' | 'CANCELLED' | 'PENDING'>('IDLE')

  if (!state?.checkout?.keyId || !state.checkout.orderId || !state.checkout.amount) {
    return <div className="mx-auto max-w-2xl p-4 sm:p-8"><Card><CardContent className="space-y-4 p-8 text-center"><XCircle className="mx-auto h-10 w-10 text-destructive" /><h1 className="text-2xl font-bold">Payment session unavailable</h1><p className="text-muted-foreground">Start checkout again from the subscription plans.</p><Button onClick={() => navigate('/subscriptions')}>Back to plans</Button></CardContent></Card></div>
  }

  const { checkout, planName, billingCycle } = state
  const refreshCurrentSubscription = async () => {
    await refreshSubscriptionState(queryClient)
    return queryClient.fetchQuery({ queryKey: [...subscriptionQueryKey, user?.id, user?.salonId], queryFn: subscriptionService.getCurrentSubscription, staleTime: 0 })
  }

  const openPayment = async () => {
    if (paymentState === 'OPENING' || paymentState === 'VERIFYING') return
    setPaymentState('OPENING')
    const loaded = await loadRazorpay()
    if (!loaded || !window.Razorpay) {
      setPaymentState('FAILED')
      toast.error('Payment checkout is unavailable right now.')
      return
    }
    const razorpay = new window.Razorpay({
      key: checkout.keyId,
      amount: checkout.amount,
      currency: checkout.currency || 'INR',
      order_id: checkout.orderId,
      name: 'ZippSalon',
      description: planName,
      handler: async (response: Record<string, string>) => {
        setPaymentState('VERIFYING')
        try {
          const activated = await subscriptionService.verifyPayment({
            razorpayOrderId: response.razorpay_order_id,
            razorpayPaymentId: response.razorpay_payment_id,
            razorpaySignature: response.razorpay_signature,
          })
          console.log('Subscription activated:', activated)
          await refreshSubscriptionState(queryClient)
          const subscription = activated && isSubscriptionActive(activated)
            ? activated
            : await refreshCurrentSubscription()
          if (isSubscriptionActive(subscription)) {
            toast.success(`Payment successful. ${subscription?.plan?.name || planName || 'Your subscription'} is now active.`)
            navigate('/dashboard', { replace: true })
          } else {
            setPaymentState('PENDING')
            toast.info('Payment received. Subscription activation is still pending backend confirmation.')
          }
        } catch (error) {
          setPaymentState('FAILED')
          try {
            const subscription = await refreshCurrentSubscription()
            if (isSubscriptionActive(subscription) && subscription?.plan?.code !== 'FREE') navigate('/dashboard', { replace: true })
          } catch { setPaymentState('FAILED') }
          toast.error(subscriptionErrorMessage(error, 'Payment verification failed. Your subscription was not activated.'))
        }
      },
      modal: { ondismiss: () => { setPaymentState('CANCELLED'); void refreshSubscriptionState(queryClient); toast.info('Payment cancelled. No subscription was activated.') } },
    })
    razorpay.on('payment.failed', () => { setPaymentState('FAILED'); void refreshSubscriptionState(queryClient); toast.error('Payment failed. Your subscription has not been activated.') })
    razorpay.open()
    setPaymentState('OPENING')
  }

  return <div className="mx-auto max-w-2xl space-y-6 p-4 sm:p-8"><Button variant="ghost" onClick={() => navigate('/subscriptions')}><ArrowLeft className="h-4 w-4" /> Back to plans</Button><Card><CardHeader><CardTitle className="flex items-center gap-2"><CreditCard className="h-5 w-5 text-primary" />Complete payment</CardTitle><CardDescription>Payment is processed by Razorpay using the backend-created order.</CardDescription></CardHeader><CardContent className="space-y-5"><div className="grid gap-4 rounded-lg bg-muted/50 p-4 sm:grid-cols-2"><div><p className="text-xs text-muted-foreground">Plan</p><p className="font-semibold">{planName}</p></div><div><p className="text-xs text-muted-foreground">Billing</p><p className="font-semibold">{billingCycle}</p></div><div><p className="text-xs text-muted-foreground">Amount</p><p className="font-semibold">{formatSubscriptionCurrency(checkout.amount, checkout.currency || undefined, true)}</p></div><div><p className="text-xs text-muted-foreground">Order</p><p className="break-all font-mono text-xs">{checkout.orderId}</p></div></div>{paymentState === 'PENDING' && <div className="rounded-lg border border-amber-500/40 bg-amber-50 p-4 text-sm text-amber-900">Payment verification is pending. Check your subscription status before trying again.</div>}{paymentState === 'FAILED' && <div className="rounded-lg border border-destructive/40 p-4 text-sm text-destructive">Payment failed. Your subscription has not been activated.</div>}{paymentState === 'CANCELLED' && <div className="rounded-lg border p-4 text-sm text-muted-foreground">Payment cancelled. No subscription was activated.</div>}{paymentState === 'VERIFYING' && <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Verifying payment with the backend...</div>}{paymentState === 'IDLE' || paymentState === 'OPENING' || paymentState === 'FAILED' || paymentState === 'CANCELLED' ? <Button className="w-full" disabled={paymentState === 'OPENING'} onClick={() => void openPayment()}>{paymentState === 'OPENING' && <Loader2 className="h-4 w-4 animate-spin" />}{paymentState === 'FAILED' || paymentState === 'CANCELLED' ? 'Try again' : 'Pay with Razorpay'}</Button> : null}{paymentState === 'PENDING' && <Button variant="outline" className="w-full" onClick={() => void refreshCurrentSubscription().then((subscription) => { if (isSubscriptionActive(subscription)) navigate('/dashboard', { replace: true }) })}><CheckCircle2 className="h-4 w-4" /> Check subscription status</Button>}</CardContent></Card></div>
}
