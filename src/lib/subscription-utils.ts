import type { FeatureAccess, Subscription, SubscriptionStatus } from '@/types/subscription'

export const normalizeSubscriptionStatus = (status?: string | null): SubscriptionStatus => {
  const normalized = String(status || '').trim().toUpperCase().replace(/[\s-]+/g, '_')
  const aliases: Record<string, SubscriptionStatus> = {
    ACTIVE_SUBSCRIPTION: 'ACTIVE',
    ACTIVE: 'ACTIVE',
    TRIAL: 'TRIALING',
    TRIALING: 'TRIALING',
    PENDING: 'PENDING',
    PAYMENT_PENDING: 'PENDING',
    EXPIRED: 'EXPIRED',
    CANCELLED: 'CANCELLED',
    CANCELED: 'CANCELLED',
    PAST_DUE: 'PAST_DUE',
    INACTIVE: 'INACTIVE',
  }
  return aliases[normalized] || 'UNKNOWN'
}

export const normalizeBillingCycle = (cycle?: string | null): 'MONTHLY' | 'ANNUAL' | string => {
  const normalized = String(cycle || '').trim().toUpperCase()
  if (normalized === 'YEARLY' || normalized === 'ANNUALLY') return 'ANNUAL'
  return normalized === 'MONTHLY' || normalized === 'ANNUAL' ? normalized : cycle || ''
}

export const formatSubscriptionCurrency = (amount: number | null | undefined, currency = 'INR', fromPaise = false) => {
  if (amount === null || amount === undefined || Number.isNaN(Number(amount))) return '—'
  const value = fromPaise ? Number(amount) / 100 : Number(amount)
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 2 }).format(value)
  } catch {
    return `${currency} ${value.toLocaleString()}`
  }
}

export const formatSubscriptionDate = (value?: string | null) => {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(date)
}

export const statusConfig = (status?: string | null) => {
  const normalized = normalizeSubscriptionStatus(status)
  const config: Record<string, { label: string; variant: 'default' | 'secondary' | 'destructive' | 'outline'; description: string }> = {
    ACTIVE: { label: 'Active', variant: 'default', description: 'Your plan is active.' },
    TRIALING: { label: 'Trial', variant: 'default', description: 'Your trial is active.' },
    PENDING: { label: 'Payment Pending', variant: 'outline', description: 'Your payment is being processed.' },
    PAST_DUE: { label: 'Past due', variant: 'destructive', description: 'Payment attention is required.' },
    EXPIRED: { label: 'Expired', variant: 'destructive', description: 'This subscription has expired.' },
    CANCELLED: { label: 'Cancelled', variant: 'secondary', description: 'This subscription is cancelled.' },
    INACTIVE: { label: 'Inactive', variant: 'outline', description: 'There is no active subscription.' },
  }
  return config[normalized] || { label: 'Unknown', variant: 'outline' as const, description: 'The subscription status is not recognized.' }
}

export const hasSubscriptionFeature = (features: FeatureAccess[] | undefined, feature: string) => {
  const wanted = feature.toLowerCase()
  return Boolean(features?.find((item) => {
    const nested = typeof item.feature === 'object' && item.feature !== null ? item.feature : null
    const label = item.key || item.name || (typeof item.feature === 'string' ? item.feature : nested?.key || nested?.name || nested?.displayName) || ''
    return label.toLowerCase() === wanted
  })?.enabled)
}

export const getSubscriptionLimit = (features: FeatureAccess[] | undefined, limit: string) => {
  const direct = features?.find((item) => Object.prototype.hasOwnProperty.call(item.limits || {}, limit))
  const value = direct?.limits?.[limit]
  return typeof value === 'number' ? value : null
}

export const isSubscriptionActive = (subscription?: Subscription | null) => ['ACTIVE', 'TRIALING'].includes(normalizeSubscriptionStatus(subscription?.status))

export const formatUnknownDetails = (value: unknown) => {
  if (value === null || value === undefined) return '—'
  if (typeof value === 'string') return value
  try { return JSON.stringify(value, null, 2) } catch { return 'Unable to display details' }
}
