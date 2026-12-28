export type BillingCycle = 'MONTHLY' | 'ANNUAL'
export type SubscriptionStatus = 'ACTIVE' | 'TRIALING' | 'PENDING' | 'EXPIRED' | 'CANCELLED' | 'PAST_DUE' | 'INACTIVE' | 'UNKNOWN'
export type PaymentState = 'IDLE' | 'CREATING_CHECKOUT' | 'CHECKOUT_OPEN' | 'VERIFYING_PAYMENT' | 'SUCCESS' | 'FAILED' | 'CANCELLED' | 'UNKNOWN'

export interface PlanFeature {
  id?: string
  featureId?: string
  feature?: string | { key?: string; name?: string; displayName?: string }
  key?: string
  name?: string
  displayName?: string
  enabled?: boolean
  limits?: Record<string, unknown> | null
  sortOrder?: number
  description?: string | null
}

export interface SubscriptionPlan {
  id: string
  code?: string | null
  name: string
  slug?: string | null
  description?: string | null
  shortDescription?: string | null
  monthlyPrice?: number | null
  annualPrice?: number | null
  currency?: string | null
  monthlyEnabled?: boolean
  annualEnabled?: boolean
  badge?: string | null
  badgeText?: string | null
  highlight?: boolean
  promotionalText?: string | null
  ctaText?: string | null
  featureTitle?: string | null
  featureDescription?: string | null
  monthlyDescription?: string | null
  annualDescription?: string | null
  trialDays?: number | null
  maxBranches?: number | null
  maxStaff?: number | null
  maxCustomers?: number | null
  maxBookings?: number | null
  maxStorage?: number | string | null
  maxBookingsPerMonth?: number | null
  renewalText?: string | null
  termsText?: string | null
  features?: PlanFeature[]
  isActive?: boolean
  displayOrder?: number
}

export interface Subscription {
  id?: string
  status?: SubscriptionStatus | string | null
  billingCycle?: BillingCycle | string | null
  amount?: number | null
  currency?: string | null
  startsAt?: string | null
  renewsAt?: string | null
  expiresAt?: string | null
  cancelledAt?: string | null
  cancellationReason?: string | null
  isManual?: boolean
  plan?: SubscriptionPlan | null
}

export interface FeatureAccess {
  key?: string
  feature?: string | { key?: string; name?: string; displayName?: string }
  name?: string
  enabled?: boolean
  limit?: number | null
  usage?: number | null
  limits?: Record<string, number | null | undefined>
  [key: string]: unknown
}

export interface CheckoutResponse {
  free?: boolean
  keyId?: string
  orderId?: string
  amount?: number
  currency?: string
  paymentId?: string
  subscriptionId?: string
  plan?: Pick<SubscriptionPlan, 'id' | 'name'>
  subscription?: Subscription | null
}

export interface PaymentRecord {
  id?: string
  plan?: SubscriptionPlan | null
  planName?: string | null
  amount?: number | null
  currency?: string | null
  billingCycle?: string | null
  status?: string | null
  paymentId?: string | null
  razorpayPaymentId?: string | null
  orderId?: string | null
  failureReason?: string | null
  paidAt?: string | null
  createdAt?: string | null
  invoiceUrl?: string | null
  vendor?: { id?: string; name?: string; email?: string } | null
  salon?: { name?: string } | null
}

export interface InvoiceRecord {
  id?: string
  invoiceNumber?: string | null
  plan?: SubscriptionPlan | null
  planName?: string | null
  amount?: number | null
  currency?: string | null
  status?: string | null
  issuedAt?: string | null
  paidAt?: string | null
  createdAt?: string | null
  subscriptionId?: string | null
  downloadUrl?: string | null
  vendor?: { id?: string; name?: string; email?: string } | null
}

export interface SubscriptionDashboardMetrics {
  totalVendors?: number
  activeSubscriptions?: number
  expiredSubscriptions?: number
  cancelledSubscriptions?: number
  monthlySubscribers?: number
  annualSubscribers?: number
  successfulPayments?: number
  failedPayments?: number
  mrr?: number
  arr?: number
}

export interface AdminFeature {
  id: string
  key: string
  displayName: string
  description?: string | null
  featureText?: string | null
  isActive?: boolean
  displayOrder?: number
}

export interface AdminSubscriber extends Subscription {
  vendor?: { id?: string; name?: string; email?: string } | null
  salon?: { name?: string } | null
}

export interface AuditLog {
  id?: string
  actor?: { name?: string; email?: string } | null
  action?: string
  targetType?: string
  targetId?: string
  details?: unknown
  createdAt?: string
  timestamp?: string
}

export interface PageResult<T> {
  data: T[]
  meta: { page: number; limit: number; pages: number; total: number }
}

export interface AdminPlanPayload extends Partial<Omit<SubscriptionPlan, 'id' | 'features'>> {
  features?: Array<{ featureId: string; enabled: boolean; limits?: Record<string, unknown>; sortOrder?: number }>
}
