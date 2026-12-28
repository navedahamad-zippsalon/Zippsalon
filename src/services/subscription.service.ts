import apiClient from '@/lib/api-client'
import type {
  AdminFeature,
  AdminPlanPayload,
  AdminSubscriber,
  AuditLog,
  BillingCycle,
  CheckoutResponse,
  FeatureAccess,
  InvoiceRecord,
  PageResult,
  PaymentRecord,
  Subscription,
  SubscriptionDashboardMetrics,
  SubscriptionPlan,
} from '@/types/subscription'
import { normalizeBillingCycle, normalizeSubscriptionStatus } from '@/lib/subscription-utils'

export interface PlanAccessPermission {
  id: string
  action?: string
  label?: string
  enabled: boolean
}

export interface PlanAccessModule {
  id: string
  label: string
  enabled: boolean
  permissions?: PlanAccessPermission[]
  children?: PlanAccessModule[]
}

export interface PlanAccessMenu {
  id: string
  label: string
  enabled: boolean
  modules?: PlanAccessModule[]
  children?: PlanAccessModule[]
}

export interface PlanAccessScope {
  menus: PlanAccessMenu[]
  modules: Array<{ menuId: string; moduleId: string; enabled: boolean }>
}

export interface PlanAccessConfiguration {
  vendor: PlanAccessScope
  staff: PlanAccessScope
}

export interface PlanAccessWriteScope {
  menus: Array<{ menuId: string; enabled: boolean }>
  modules: Array<{ menuId: string; moduleId: string; enabled: boolean }>
  permissions: Array<{ menuId: string; moduleId: string; permissionId: string; enabled: boolean }>
}

type ApiEnvelope<T> = { data?: T; items?: T; results?: T; plans?: T; features?: T; subscribers?: T; payments?: T; invoices?: T; auditLogs?: T; pagination?: Partial<PageResult<unknown>['meta']>; meta?: PageResult<unknown>['meta'] }

const unwrap = <T>(response: { data: ApiEnvelope<T> }) => {
  const body = response.data as ApiEnvelope<T> & { subscription?: T; current?: T; plan?: T }
  return (body.data ?? body.subscription ?? body.current ?? body.plan) as T
}

const list = <T>(response: { data: ApiEnvelope<T[]> }, keys: Array<'items' | 'results' | 'plans' | 'features' | 'subscribers' | 'payments' | 'invoices' | 'auditLogs'> = []) => {
  const body = response.data as ApiEnvelope<T[]> & { data?: T[] | { items?: T[]; results?: T[]; plans?: T[]; features?: T[] } }
  if (Array.isArray(body.data)) return body.data
  if (body.data && typeof body.data === 'object') {
    const nested = body.data
    for (const key of keys) if (Array.isArray(nested[key as keyof typeof nested])) return nested[key as keyof typeof nested] as T[]
  }
  for (const key of keys) if (Array.isArray(body[key])) return body[key] as T[]
  return []
}

const normalizePlanCode = (plan: SubscriptionPlan) => String(plan.code || plan.slug || plan.name || '').trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_')

const normalizePlans = (plans: SubscriptionPlan[]) => {
  const order = ['FREE', 'BASIC', 'ADVANCE', 'ENTERPRISE']
  const unique = new Map<string, SubscriptionPlan>()
  for (const plan of plans) {
    const key = normalizePlanCode(plan)
    if (key && !unique.has(key)) unique.set(key, { ...plan, code: key })
  }
  return [...unique.values()].sort((left, right) => {
    const leftIndex = order.indexOf(normalizePlanCode(left))
    const rightIndex = order.indexOf(normalizePlanCode(right))
    if (leftIndex !== -1 && rightIndex !== -1) return leftIndex - rightIndex
    if (leftIndex !== -1) return -1
    if (rightIndex !== -1) return 1
    return (left.displayOrder ?? Number.MAX_SAFE_INTEGER) - (right.displayOrder ?? Number.MAX_SAFE_INTEGER)
  })
}

const normalizeSubscription = (subscription: Subscription | null) => subscription
  ? {
      ...subscription,
      status: normalizeSubscriptionStatus(subscription.status),
      billingCycle: normalizeBillingCycle(subscription.billingCycle),
    }
  : null

const unwrapCurrentSubscription = (response: { data: ApiEnvelope<Subscription | null> }) => {
  const body = response.data as ApiEnvelope<Subscription | null> & {
    subscription?: Subscription | null
    current?: Subscription | null
    data?: Subscription | null | { subscription?: Subscription | null; current?: Subscription | null }
  }
  if (body.data && typeof body.data === 'object' && !Array.isArray(body.data) && ('subscription' in body.data || 'current' in body.data)) {
    return body.data.subscription ?? body.data.current ?? null
  }
  return body.data ?? body.subscription ?? body.current ?? null
}

const page = async <T>(request: Promise<{ data: ApiEnvelope<T[]> }>, keys: Array<'items' | 'results' | 'subscribers' | 'payments' | 'invoices' | 'auditLogs'>) => {
  const response = await request
  const records = list<T>(response, keys)
  const nested = response.data.data as unknown as { items?: T[]; results?: T[]; pagination?: PageResult<T>['meta']; meta?: PageResult<T>['meta'] } | undefined
  const meta = nested?.pagination || nested?.meta || response.data.pagination || response.data.meta
  return { data: records, meta: meta ? { page: meta.page || 1, limit: meta.limit || 20, pages: meta.pages || 1, total: meta.total || records.length } : { page: 1, limit: records.length || 20, pages: 1, total: records.length } }
}

const asRecord = (value: unknown): Record<string, unknown> => value && typeof value === 'object' ? value as Record<string, unknown> : {}
const asArray = (value: unknown): unknown[] => Array.isArray(value) ? value : []
const accessId = (value: Record<string, unknown>, fallback: string) => String(value.id ?? value.menuId ?? value.moduleId ?? value.key ?? fallback)
const accessLabel = (value: Record<string, unknown>, fallback: string) => String(value.label ?? value.name ?? value.title ?? value.displayName ?? fallback)

const normalizeAccessPermission = (value: unknown, index: number): PlanAccessPermission => {
  const item = asRecord(value)
  return {
    id: accessId(item, `permission-${index}`),
    action: typeof item.action === 'string' ? item.action : undefined,
    label: typeof item.label === 'string' ? item.label : typeof item.name === 'string' ? item.name : undefined,
    enabled: item.enabled === true,
  }
}

const normalizeAccessModule = (value: unknown, index: number): PlanAccessModule => {
  const item = asRecord(value)
  const children = asArray(item.children ?? item.modules).map(normalizeAccessModule)
  const permissions = asArray(item.permissions).map(normalizeAccessPermission)
  return {
    id: accessId(item, `module-${index}`),
    label: accessLabel(item, `Module ${index + 1}`),
    enabled: item.enabled === true,
    ...(permissions.length ? { permissions } : {}),
    ...(children.length ? { children } : {}),
  }
}

const normalizeAccessScope = (value: unknown): PlanAccessScope => {
  const source = asRecord(value)
  const menus = asArray(source.menus ?? source.menuAccess ?? source.items).map((entry, index) => {
    const item = asRecord(entry)
    const modules = asArray(item.modules ?? item.children).map(normalizeAccessModule)
    return {
      id: accessId(item, `menu-${index}`),
      label: accessLabel(item, `Menu ${index + 1}`),
      enabled: item.enabled === true,
      ...(modules.length ? { modules } : {}),
      ...(modules.length ? { children: modules } : {}),
    }
  })
  const modules = asArray(source.modules).map((entry) => {
    const item = asRecord(entry)
    return { menuId: String(item.menuId ?? ''), moduleId: String(item.moduleId ?? item.id ?? ''), enabled: item.enabled === true }
  }).filter((item) => item.menuId && item.moduleId)
  return { menus, modules }
}

const normalizePlanAccess = (value: unknown): PlanAccessConfiguration => {
  const outer = asRecord(value)
  const payload = asRecord(outer.data ?? outer.access ?? outer)
  return {
    vendor: normalizeAccessScope(payload.vendor ?? payload.VENDOR),
    staff: normalizeAccessScope(payload.staff ?? payload.STAFF),
  }
}

const writeScope = (scope: PlanAccessScope): PlanAccessWriteScope => {
  const modules: PlanAccessWriteScope['modules'] = []
  const permissions: PlanAccessWriteScope['permissions'] = []
  const visit = (menuId: string, module: PlanAccessModule) => {
    modules.push({ menuId, moduleId: module.id, enabled: module.enabled })
    module.permissions?.forEach((permission) => permissions.push({ menuId, moduleId: module.id, permissionId: permission.id, enabled: permission.enabled }))
    module.children?.forEach((child) => visit(menuId, child))
  }
  scope.menus.forEach((menu) => (menu.modules || menu.children || []).forEach((module) => visit(menu.id, module)))
  return { menus: scope.menus.map((menu) => ({ menuId: menu.id, enabled: menu.enabled })), modules, permissions }
}

export const subscriptionErrorMessage = (error: unknown, fallback = 'Unable to complete the subscription request.') => {
  const response = (error as { response?: { status?: number; data?: { message?: string; code?: string } } })?.response
  const code = response?.data?.code
  const messages: Record<string, string> = {
    PLAN_NOT_FOUND: 'This plan is no longer available.',
    INVALID_PLAN: 'This subscription plan is not available.',
    DUPLICATE_ACTIVE_SUBSCRIPTION: 'Unable to change the subscription plan right now. Please try again.',
    CHECKOUT_REQUIRED: 'Please complete checkout before continuing.',
    PAYMENT_PROVIDER_UNAVAILABLE: 'Payments are temporarily unavailable. Please try again later.',
    PAYMENT_GATEWAY_UNAVAILABLE: 'Payments are temporarily unavailable. Please try again later.',
    PAYMENT_FAILED: 'The payment failed. Your subscription was not changed.',
    INVALID_PAYMENT: 'The payment could not be processed.',
    PAYMENT_VERIFICATION_FAILED: 'Payment verification failed. Your subscription was not activated.',
    SUBSCRIPTION_FEATURE_NOT_AVAILABLE: 'This module is not available on your current subscription plan.',
    INVALID_ACCESS_CONFIGURATION: 'The subscription access configuration is invalid. Please review it and try again.',
    SUBSCRIPTION_REQUIRED: 'An active subscription is required for this action.',
  }
  if (code && messages[code]) return messages[code]
  if (response?.status === 401) return 'Your session expired. Please sign in again.'
  if (response?.status === 403) return 'You are not authorized to manage subscriptions.'
  if (response?.status === 404) return 'The requested subscription record was not found.'
  if (response?.status === 409) return 'This subscription change conflicts with an existing record.'
  if (response?.status === 422) return response.data?.message || 'Please check the submitted subscription details.'
  if (response?.status && response.status >= 500) return 'The subscription service is temporarily unavailable.'
  return response?.data?.message || fallback
}

export const subscriptionService = {
  getCurrentSubscription: async () => normalizeSubscription(unwrapCurrentSubscription(await apiClient.get('/subscriptions/current'))),
  getPlans: async () => normalizePlans(list<SubscriptionPlan>(await apiClient.get('/subscriptions/plans'), ['plans', 'items', 'results'])),
  getFeatureAccess: async () => list<FeatureAccess>(await apiClient.get('/subscriptions/features'), ['features', 'items', 'results']),
  checkout: async (planId: string, billingCycle: BillingCycle): Promise<CheckoutResponse> => {
    const response = await apiClient.post('/subscriptions/checkout', { planId, billingCycle })
    const data = unwrap<CheckoutResponse>(response)
    if (data && typeof data === 'object' && 'subscription' in data && data.subscription) {
      data.subscription = normalizeSubscription(data.subscription as Subscription) as any
    }
    return data
  },
  verifyPayment: async (payload: { razorpayOrderId: string; razorpayPaymentId: string; razorpaySignature: string }) => {
    const response = await apiClient.post('/subscriptions/verify-payment', payload)
    return normalizeSubscription(unwrapCurrentSubscription(response)) as Subscription
  },
  cancelSubscription: async (reason?: string) => {
    const response = await apiClient.post('/subscriptions/cancel', { reason: reason || undefined })
    return normalizeSubscription(unwrapCurrentSubscription(response)) as Subscription
  },
  getPayments: async () => page<PaymentRecord>(apiClient.get('/subscriptions/payments'), ['payments', 'items', 'results']),
  getInvoices: async () => page<InvoiceRecord>(apiClient.get('/subscriptions/invoices'), ['invoices', 'items', 'results']),

  getAdminDashboard: async () => unwrap<SubscriptionDashboardMetrics>(await apiClient.get('/admin/subscriptions/dashboard')),
  getAdminPlans: async () => list<SubscriptionPlan>(await apiClient.get('/admin/subscriptions/plans'), ['plans', 'items', 'results']),
  getAdminPlanAccess: async (planId: string): Promise<PlanAccessConfiguration> => {
    const response = await apiClient.get(`/admin/subscription-plans/${planId}/access`)
    return normalizePlanAccess(response.data)
  },
  updateAdminPlanAccess: async (planId: string, access: PlanAccessConfiguration) => {
    const response = await apiClient.put(`/admin/subscription-plans/${planId}/access`, { vendor: writeScope(access.vendor), staff: writeScope(access.staff) })
    return normalizePlanAccess(response.data)
  },
  getAdminPlan: async (id: string) => unwrap<SubscriptionPlan>(await apiClient.get(`/admin/subscriptions/plans/${id}`)),
  createAdminPlan: async (payload: AdminPlanPayload) => unwrap<SubscriptionPlan>(await apiClient.post('/admin/subscriptions/plans', payload)),
  updateAdminPlan: async (id: string, payload: AdminPlanPayload) => unwrap<SubscriptionPlan>(await apiClient.put(`/admin/subscriptions/plans/${id}`, payload)),
  updateAdminPlanStatus: async (id: string, isActive: boolean) => unwrap<SubscriptionPlan>(await apiClient.patch(`/admin/subscriptions/plans/${id}/status`, { isActive })),
  deleteAdminPlan: async (id: string) => unwrap<SubscriptionPlan>(await apiClient.delete(`/admin/subscriptions/plans/${id}`)),
  getAdminFeatures: async () => list<AdminFeature>(await apiClient.get('/admin/subscriptions/features'), ['features', 'items', 'results']),
  createAdminFeature: async (payload: Partial<AdminFeature>) => unwrap<AdminFeature>(await apiClient.post('/admin/subscriptions/features', payload)),
  updateAdminFeature: async (id: string, payload: Partial<AdminFeature>) => unwrap<AdminFeature>(await apiClient.put(`/admin/subscriptions/features/${id}`, payload)),
  getAdminSubscribers: async (params: Record<string, string | number | undefined> = {}) => page<AdminSubscriber>(apiClient.get('/admin/subscriptions/subscribers', { params }), ['subscribers', 'items', 'results']),
  getAdminSubscriber: async (id: string) => unwrap<AdminSubscriber>(await apiClient.get(`/admin/subscriptions/subscribers/${id}`)),
  assignAdminSubscription: async (id: string, payload: Record<string, unknown>) => unwrap<AdminSubscriber>(await apiClient.post(`/admin/subscriptions/subscribers/${id}/assign`, payload)),
  cancelAdminSubscription: async (id: string, reason?: string) => unwrap<AdminSubscriber>(await apiClient.post(`/admin/subscriptions/subscribers/${id}/cancel`, { reason: reason || undefined })),
  extendAdminSubscription: async (id: string, expiresAt: string) => unwrap<AdminSubscriber>(await apiClient.post(`/admin/subscriptions/subscribers/${id}/extend`, { expiresAt })),
  getAdminPayments: async (params: Record<string, string | number | undefined> = {}) => page<PaymentRecord>(apiClient.get('/admin/subscriptions/payments', { params }), ['payments', 'items', 'results']),
  getAdminInvoices: async (params: Record<string, string | number | undefined> = {}) => page<InvoiceRecord>(apiClient.get('/admin/subscriptions/invoices', { params }), ['invoices', 'items', 'results']),
  getAdminAuditLogs: async (params: Record<string, string | number | undefined> = {}) => page<AuditLog>(apiClient.get('/admin/subscriptions/audit-logs', { params }), ['auditLogs', 'items', 'results']),
}
