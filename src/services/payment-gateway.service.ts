import apiClient from '@/lib/api-client'

export interface RazorpayConfig {
  keyId?: string
  environment?: 'TEST' | 'LIVE'
  enabled?: boolean
  keySecretConfigured?: boolean
  webhookSecretConfigured?: boolean
  webhookUrl?: string
  webhookEvents?: string[]
}
type Scope = 'admin' | 'vendor'

const paths = (scope: Scope) => scope === 'vendor' ? '/vendor/me/payment-gateway/razorpay' : '/admin/payment-gateway/razorpay'
const unwrap = <T>(response: { data: { data?: T } }) => {
  const value = response.data.data
  if (value && typeof value === 'object' && !Array.isArray(value) && 'data' in value) return (value as { data?: T }).data as T
  return value as T
}

export const paymentGatewayService = {
  getConfig: async (scope: Scope) => unwrap<RazorpayConfig>(await apiClient.get(paths(scope))),
  updateConfig: async (scope: Scope, payload: Record<string, unknown>) => unwrap<RazorpayConfig>(await apiClient.put(paths(scope), payload)),
  testConfig: async (scope: Scope, payload: Record<string, unknown>) => unwrap<{ connected: boolean }>(await apiClient.post(`${paths(scope)}/test`, payload)),
}

export const paymentGatewayError = (error: unknown) => {
  const response = (error as { response?: { status?: number; data?: { code?: string; message?: string } } })?.response
  const code = response?.data?.code
  if (code === 'RAZORPAY_INVALID_CREDENTIALS') return 'Razorpay credentials are invalid. Please check your Key ID and Key Secret.'
  if (code === 'RAZORPAY_SECRET_REQUIRED') return 'Razorpay credentials are incomplete. Please check your Key ID and Key Secret.'
  if (response?.status === 401) return 'Your session expired. Please sign in again.'
  if (response?.status === 403) return 'You do not have permission to manage the payment gateway.'
  if (response?.status === 404) return 'Razorpay configuration was not found.'
  if (response?.status === 422) return response.data?.message || 'Please check the configuration values.'
  if (response?.status === 429) return 'Too many payment gateway requests. Please try again shortly.'
  if (response?.status === 503) return 'Razorpay is temporarily unavailable.'
  if (response?.status && response.status >= 500) return 'The payment gateway service is temporarily unavailable.'
  return response?.data?.message || 'Unable to save Razorpay configuration.'
}