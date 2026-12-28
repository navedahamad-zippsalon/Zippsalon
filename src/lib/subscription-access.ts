import { normalizeRole, type User } from '@/store/useAuthStore'
import type { Subscription } from '@/types/subscription'
import { isSubscriptionActive } from '@/lib/subscription-utils'

export const SUBSCRIPTION_ROLES = {
  vendor: 'VENDOR',
  admin: ['ADMIN', 'SUPER_ADMIN'],
} as const

export const hasRole = (user: Pick<User, 'roles'> | null | undefined, role: string) => Boolean(user?.roles?.some((candidate) => normalizeRole(candidate) === normalizeRole(role)))

export const canAccessAdminSubscription = (user: Pick<User, 'roles'> | null | undefined) => Boolean(user?.roles?.some((role) => SUBSCRIPTION_ROLES.admin.includes(role as (typeof SUBSCRIPTION_ROLES.admin)[number])))

export const canAccessVendorSubscription = (user: Pick<User, 'roles'> | null | undefined) => hasRole(user, SUBSCRIPTION_ROLES.vendor) && !canAccessAdminSubscription(user)

export const canAccessSubscription = (user: Pick<User, 'roles'> | null | undefined) => canAccessVendorSubscription(user) || canAccessAdminSubscription(user)

export const canAccessPortal = (user: Pick<User, 'roles'> | null | undefined, subscription?: Subscription | null) => !canAccessVendorSubscription(user) || isSubscriptionActive(subscription)

export const isVendorSubscriptionPath = (path?: string | null) => Boolean(path && /^\/subscriptions?(\/|$)/.test(path) && !path.startsWith('/admin/'))

export const isAdminSubscriptionPath = (path?: string | null) => Boolean(path && path.startsWith('/admin/subscriptions'))

export const isAdminPaymentPath = (path?: string | null) => Boolean(path && path.startsWith('/admin/settings/payment-gateway'))
