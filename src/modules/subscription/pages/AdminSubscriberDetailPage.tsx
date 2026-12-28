import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { subscriptionService } from '@/services/subscription.service'
import { formatSubscriptionCurrency, formatSubscriptionDate } from '@/lib/subscription-utils'

export default function AdminSubscriberDetailPage() {
  const { id } = useParams<{ id: string }>()
  const query = useQuery({ queryKey: ['admin-subscription-subscriber', id], queryFn: () => subscriptionService.getAdminSubscriber(id || ''), enabled: Boolean(id) })
  const subscriber = query.data
  return <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-8"><Button asChild variant="ghost"><Link to="/admin/subscriptions/subscribers"><ArrowLeft className="h-4 w-4" /> Back to subscribers</Link></Button>{query.isLoading && <p className="text-muted-foreground">Loading subscriber...</p>}{query.isError && <p className="text-destructive">Unable to load subscriber details.</p>}{subscriber && <><header><h1 className="text-3xl font-bold">Subscriber details</h1><p className="mt-2 text-muted-foreground">{subscriber.vendor?.name || subscriber.vendor?.email || 'Vendor'}</p></header><Card><CardHeader className="flex-row items-center justify-between"><CardTitle>{subscriber.plan?.name || 'No plan'}</CardTitle><Badge variant={subscriber.status === 'ACTIVE' ? 'default' : 'outline'}>{subscriber.status || 'Unknown'}</Badge></CardHeader><CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"><Detail label="Vendor" value={subscriber.vendor?.email || subscriber.vendor?.name} /><Detail label="Salon" value={subscriber.salon?.name} /><Detail label="Billing cycle" value={subscriber.billingCycle} /><Detail label="Amount" value={formatSubscriptionCurrency(subscriber.amount, subscriber.currency || undefined)} /><Detail label="Starts" value={formatSubscriptionDate(subscriber.startsAt)} /><Detail label="Renews" value={formatSubscriptionDate(subscriber.renewsAt)} /><Detail label="Expires" value={formatSubscriptionDate(subscriber.expiresAt)} /><Detail label="Cancelled" value={formatSubscriptionDate(subscriber.cancelledAt)} /><Detail label="Manual subscription" value={subscriber.isManual ? 'Yes' : 'No'} /></CardContent></Card></>}</div>
}

function Detail({ label, value }: { label: string; value?: string | null }) { return <div><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 font-medium">{value || '—'}</p></div> }
