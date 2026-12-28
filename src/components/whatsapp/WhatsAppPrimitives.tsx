import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { DollarSign, MessageCircle, Send, Wifi } from 'lucide-react'
import type { ComponentType } from 'react'
import type { WhatsAppDashboardStats } from '@/types/whatsapp'

export function WhatsAppStatusBadge({ status }: { status?: string }) {
  const value = status || 'UNKNOWN'
  const tone = ['APPROVED', 'ACTIVE', 'CONNECTED', 'COMPLETED', 'OPTED_IN', 'DELIVERED', 'READ'].includes(value) ? 'default' : ['FAILED', 'REJECTED', 'INVALID', 'ERROR', 'OPTED_OUT'].includes(value) ? 'destructive' : 'secondary'
  return <Badge variant={tone}>{value.replaceAll('_', ' ')}</Badge>
}

export function WhatsAppStatsCards({ stats, admin = false }: { stats?: WhatsAppDashboardStats; admin?: boolean }) {
  const messageCount = (status: string) => {
    const rows = (stats?.messages || stats?.grouped)?.filter((item) => item.status === status) || []
    const counts = rows.map((row) => typeof row._count === 'number' ? row._count : row._count.id ?? row._count._all ?? 0)
    return counts.length ? counts.reduce((total, count) => total + count, 0) : undefined
  }
  const sentFromStatus = (messageCount('SENT') ?? 0) + (messageCount('DELIVERED') ?? 0) + (messageCount('READ') ?? 0)
  const deliveredFromStatus = (messageCount('DELIVERED') ?? 0) + (messageCount('READ') ?? 0)
  const cards: Array<[string, number | string | undefined, ComponentType<{ className?: string }>]> = admin ? [
    ['Campaigns', stats?.campaignCount, Send], ['Connected Numbers', stats?.connectedNumbers, Wifi], ['Active Campaigns', stats?.activeCampaigns, Send],
    ['Messages Today', stats?.messagesToday, MessageCircle], ['Messages Sent', stats?.messagesSent ?? sentFromStatus, MessageCircle], ['Delivered', stats?.delivered ?? deliveredFromStatus, MessageCircle], ['Read', stats?.read ?? messageCount('READ'), MessageCircle],
    ['Failed', stats?.failed ?? messageCount('FAILED'), MessageCircle], ['Vendor Charges', stats?.totalWhatsAppCharges ?? stats?.totalCost, DollarSign],
    ['Provider Cost', stats?.providerCost, DollarSign], ['Admin Margin', stats?.adminMargin, DollarSign],
  ] : [
    ['WhatsApp Number', stats?.connectedNumbers ?? stats?.connectedNumber, Wifi], ['Messages Today', stats?.messagesToday, MessageCircle],
    ['Messages Sent', stats?.messagesSent ?? sentFromStatus, MessageCircle], ['Delivered', stats?.delivered ?? deliveredFromStatus, MessageCircle], ['Read', stats?.read ?? messageCount('READ'), MessageCircle], ['Failed', stats?.failed ?? messageCount('FAILED'), MessageCircle],
    ['WhatsApp Charges', stats?.totalWhatsAppCharges ?? stats?.totalCost, DollarSign],
  ]
  return <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{cards.map(([label, value, Icon]) => { const IconComponent = Icon as typeof Wifi; return <Card key={String(label)}><CardContent className="flex items-center justify-between p-5"><div><p className="text-sm text-muted-foreground">{label}</p><p className="mt-1 text-2xl font-semibold">{value ?? '-'}</p></div><IconComponent className="h-5 w-5 text-primary" /></CardContent></Card> })}</div>
}

export function WhatsAppCostPreview({ recipients, category, unitCost, campaignCharge = 0, total, currency = 'INR', admin = false, providerCost, margin }: { recipients: number; category?: string; unitCost?: number; campaignCharge?: number; total?: number; currency?: string; admin?: boolean; providerCost?: number; margin?: number }) {
  return <Card><CardHeader><CardTitle className="text-base">Estimated WhatsApp charge</CardTitle></CardHeader><CardContent className="grid grid-cols-2 gap-4 text-sm"><div><p className="text-muted-foreground">Estimated messages</p><p className="font-medium">{recipients.toLocaleString()}</p></div><div><p className="text-muted-foreground">Category</p><p className="font-medium">{category || '-'}</p></div><div><p className="text-muted-foreground">Rate/message</p><p className="font-medium">{unitCost == null ? '-' : `${currency} ${unitCost.toFixed(2)}`}</p></div><div><p className="text-muted-foreground">Campaign charge</p><p className="font-medium">{currency} {campaignCharge.toFixed(2)}</p></div>{admin && <><div><p className="text-muted-foreground">Estimated provider cost</p><p className="font-medium">{providerCost == null ? '-' : `${currency} ${providerCost.toFixed(2)}`}</p></div><div><p className="text-muted-foreground">Estimated admin margin</p><p className="font-medium">{margin == null ? '-' : `${currency} ${margin.toFixed(2)}`}</p></div></>}<div className="col-span-2"><p className="text-muted-foreground">Estimated charge</p><p className="font-semibold">{total == null ? '-' : `${currency} ${total.toFixed(2)}`}</p></div></CardContent></Card>
}

export function WhatsAppLoading() { return <div className="space-y-4 animate-pulse"><div className="h-8 w-56 rounded bg-muted" /><div className="grid gap-4 sm:grid-cols-3"><div className="h-28 rounded bg-muted" /><div className="h-28 rounded bg-muted" /><div className="h-28 rounded bg-muted" /></div><div className="h-64 rounded bg-muted" /></div> }

export const WhatsAppConnectionCard = WhatsAppStatusBadge
export const WhatsAppCampaignProgress = WhatsAppStatsCards
export const WhatsAppUsageChart = WhatsAppStatsCards
export const WhatsAppTemplatePreview = WhatsAppCostPreview