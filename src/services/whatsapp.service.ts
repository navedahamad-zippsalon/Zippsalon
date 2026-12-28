import apiClient from '@/lib/api-client'
import type { WhatsAppBillingPage, WhatsAppCampaign, WhatsAppCampaignPreview, WhatsAppCampaignRecipient, WhatsAppCampaignStats, WhatsAppConfiguration, WhatsAppConnection, WhatsAppContact, WhatsAppDashboard, WhatsAppListParams, WhatsAppMessage, WhatsAppPricing, WhatsAppPricingEstimate, WhatsAppTemplate, WhatsAppUsage, WhatsAppWebhookEvent, WhatsAppAutomationSetting } from '@/types/whatsapp'

type Envelope<T> = { success?: boolean; data?: T | { data?: T; items?: T[]; meta?: WhatsAppPageMeta }; meta?: WhatsAppPageMeta }
type WhatsAppPageMeta = { total?: number; page?: number; limit?: number; pages?: number }
const unwrap = <T>(response: { data: Envelope<T> }): T => {
  const root = response.data
  const value = root.data
  if (value && typeof value === 'object' && !Array.isArray(value) && 'data' in value) return (value as { data?: T }).data as T
  return value as T
}
const page = async <T>(request: Promise<{ data: Envelope<T[]> }>) => {
  const response = await request
  const root = response.data
  const nested = root.data && typeof root.data === 'object' && !Array.isArray(root.data) ? root.data as { data?: T[]; items?: T[]; meta?: WhatsAppPageMeta } : undefined
  const rows = Array.isArray(root.data) ? root.data : nested?.data || nested?.items || []
  const source = nested?.meta || root.meta || {}
  const result = rows as T[] & { meta?: WhatsAppPageMeta }
  result.meta = { total: source.total ?? rows.length, page: source.page ?? 1, limit: source.limit ?? (rows.length || 20), pages: source.pages ?? 1 }
  return result
}
const headers = (key?: string) => key ? { 'Idempotency-Key': key } : undefined

export const whatsappErrorMessage = (error: unknown) => {
  const response = (error as { response?: { status?: number; data?: { code?: string; message?: string } } })?.response
  const code = response?.data?.code
  const byCode: Record<string, string> = { WHATSAPP_NOT_CONFIGURED: 'WhatsApp is not configured yet.', WHATSAPP_CONNECTION_NOT_FOUND: 'WhatsApp connection was not found.', WHATSAPP_INVALID_TOKEN: 'The WhatsApp credentials are invalid.', WHATSAPP_TEMPLATE_NOT_APPROVED: 'This template is not approved by Meta.', WHATSAPP_CONTACT_NOT_OPTED_IN: 'This contact has not opted in.', WHATSAPP_INVALID_PHONE: 'Enter a valid phone number.', WHATSAPP_CAMPAIGN_NOT_FOUND: 'Campaign was not found.', WHATSAPP_DUPLICATE_REQUEST: 'This operation has already been processed.', WHATSAPP_RATE_LIMITED: 'Too many requests. Please try again shortly.', WHATSAPP_PROVIDER_ERROR: 'The WhatsApp provider returned an error.' }
  if (code && byCode[code]) return byCode[code]
  if (response?.status === 401) return 'Your session expired. Please sign in again.'
  if (response?.status === 403) return 'You do not have permission for this action.'
  if (response?.status === 404) return 'The requested WhatsApp record was not found.'
  if (response?.status === 409) return 'This operation has already been processed.'
  if (response?.status === 422) return response.data?.message || 'Please check the submitted values.'
  if (response?.status === 429) return 'Too many requests. Please try again shortly.'
  if (response?.status && response.status >= 500) return 'WhatsApp is temporarily unavailable.'
  return 'Unable to complete the WhatsApp request.'
}

export const whatsappService = {
  getDashboard: async () => unwrap<WhatsAppDashboard>(await apiClient.get('/whatsapp/dashboard')),
  getAdminDashboard: async () => unwrap<WhatsAppDashboard>(await apiClient.get('/admin/whatsapp/dashboard')),
  getReadiness: async () => unwrap<Record<string, unknown>>(await apiClient.get('/whatsapp/readiness')),
  getAdminReadiness: async () => unwrap<Record<string, unknown>>(await apiClient.get('/admin/whatsapp/status')),
  getAnalytics: async (params?: WhatsAppListParams) => unwrap<Record<string, unknown>>(await apiClient.get('/whatsapp/analytics', { params })),
  getAdminAnalytics: async (params?: WhatsAppListParams) => unwrap<Record<string, unknown>>(await apiClient.get('/admin/whatsapp/analytics', { params })),
  getConfiguration: async () => unwrap<WhatsAppConfiguration>(await apiClient.get('/admin/whatsapp/config')),
  getAdminConfig: async () => unwrap<WhatsAppConfiguration>(await apiClient.get('/admin/whatsapp/config')),
  createConfiguration: async (payload: Record<string, unknown>, key?: string) => unwrap<WhatsAppConfiguration>(await apiClient.post('/admin/whatsapp/config', payload, { headers: headers(key) })),
  updateConfiguration: async (payload: Record<string, unknown>, key?: string) => unwrap<WhatsAppConfiguration>(await apiClient.put('/admin/whatsapp/config', payload, { headers: headers(key) })),
  updateAdminConfig: async (payload: Record<string, unknown>, key?: string) => unwrap<WhatsAppConfiguration>(await apiClient.put('/admin/whatsapp/config', payload, { headers: headers(key) })),
  testConfiguration: async () => unwrap<{ valid: boolean }>(await apiClient.post('/admin/whatsapp/config/test')),
  validateConfiguration: async () => unwrap<{ valid: boolean }>(await apiClient.post('/admin/whatsapp/config/validate')),
  getConnections: (params?: WhatsAppListParams) => page<WhatsAppConnection>(apiClient.get('/whatsapp/connections', { params })),
  getAdminConnections: (params?: WhatsAppListParams) => page<WhatsAppConnection>(apiClient.get('/admin/whatsapp/connections', { params })),
  getConnection: async (id: string) => unwrap<WhatsAppConnection>(await apiClient.get(`/whatsapp/connections/${id}`)),
  createConnection: async (payload: Record<string, unknown>, key?: string) => unwrap<WhatsAppConnection>(await apiClient.post('/whatsapp/connections', payload, { headers: headers(key) })),
  updateConnection: async (id: string, payload: Record<string, unknown>) => unwrap<WhatsAppConnection>(await apiClient.put(`/whatsapp/connections/${id}`, payload)),
  deleteConnection: async (id: string) => apiClient.delete(`/whatsapp/connections/${id}`),
  connectConnection: async (id: string) => unwrap<WhatsAppConnection>(await apiClient.post(`/whatsapp/connections/${id}/connect`)),
  disconnectConnection: async (id: string) => unwrap<WhatsAppConnection>(await apiClient.post(`/whatsapp/connections/${id}/disconnect`)),
  testConnection: async (id: string) => unwrap<{ valid: boolean }>(await apiClient.post(`/whatsapp/connections/${id}/test`)),
  getTemplates: (params?: WhatsAppListParams) => page<WhatsAppTemplate>(apiClient.get('/whatsapp/templates', { params })),
  getAdminTemplates: (params?: WhatsAppListParams) => page<WhatsAppTemplate>(apiClient.get('/admin/whatsapp/templates', { params })),
  getTemplate: async (id: string) => unwrap<WhatsAppTemplate>(await apiClient.get(`/whatsapp/templates/${id}`)),
  createTemplate: async (payload: Record<string, unknown>, key?: string) => unwrap<WhatsAppTemplate>(await apiClient.post('/whatsapp/templates', payload, { headers: headers(key) })),
  createAdminTemplate: async (payload: Record<string, unknown>, key?: string) => unwrap<WhatsAppTemplate>(await apiClient.post('/admin/whatsapp/templates', payload, { headers: headers(key) })),
  updateTemplate: async (id: string, payload: Record<string, unknown>) => unwrap<WhatsAppTemplate>(await apiClient.put(`/whatsapp/templates/${id}`, payload)),
  deleteTemplate: async (id: string) => apiClient.delete(`/whatsapp/templates/${id}`),
  syncTemplates: async () => unwrap<{ synced: boolean }>(await apiClient.post('/whatsapp/templates/sync')),
  syncAdminTemplates: async () => unwrap<{ synced: boolean }>(await apiClient.post('/admin/whatsapp/templates/sync')),
  getContacts: (params?: WhatsAppListParams) => page<WhatsAppContact>(apiClient.get('/whatsapp/contacts', { params })),
  getContact: async (id: string) => unwrap<WhatsAppContact>(await apiClient.get(`/whatsapp/contacts/${id}`)),
  createContact: async (payload: Record<string, unknown>, key?: string) => unwrap<WhatsAppContact>(await apiClient.post('/whatsapp/contacts', payload, { headers: headers(key) })),
  updateContact: async (id: string, payload: Record<string, unknown>) => unwrap<WhatsAppContact>(await apiClient.put(`/whatsapp/contacts/${id}`, payload)),
  deleteContact: async (id: string) => apiClient.delete(`/whatsapp/contacts/${id}`),
  importContacts: async (contacts: Record<string, unknown>[]) => unwrap<WhatsAppContact[]>(await apiClient.post('/whatsapp/contacts/import', { contacts })),
  optInContact: async (id: string) => unwrap<WhatsAppContact>(await apiClient.post(`/whatsapp/contacts/${id}/opt-in`)),
  optOutContact: async (id: string) => unwrap<WhatsAppContact>(await apiClient.post(`/whatsapp/contacts/${id}/opt-out`)),
  getCampaigns: (params?: WhatsAppListParams) => page<WhatsAppCampaign>(apiClient.get('/whatsapp/campaigns', { params })),
  getAdminCampaigns: (params?: WhatsAppListParams) => page<WhatsAppCampaign>(apiClient.get('/admin/whatsapp/campaigns', { params })),
  getCampaign: async (id: string) => unwrap<WhatsAppCampaign>(await apiClient.get(`/whatsapp/campaigns/${id}`)),
  getAdminCampaign: async (id: string) => unwrap<WhatsAppCampaign>(await apiClient.get(`/admin/whatsapp/campaigns/${id}`)),
  createCampaign: async (payload: Record<string, unknown>, key?: string) => unwrap<WhatsAppCampaign>(await apiClient.post('/whatsapp/campaigns', payload, { headers: headers(key) })),
  updateCampaign: async (id: string, payload: Record<string, unknown>) => unwrap<WhatsAppCampaign>(await apiClient.put(`/whatsapp/campaigns/${id}`, payload)),
  deleteCampaign: async (id: string) => apiClient.delete(`/whatsapp/campaigns/${id}`),
  previewCampaign: async (payload: Record<string, unknown>) => unwrap<WhatsAppCampaignPreview>(await apiClient.post('/whatsapp/campaigns/preview', payload)),
  sendCampaign: async (id: string, key?: string) => unwrap<WhatsAppCampaign>(await apiClient.post(`/whatsapp/campaigns/${id}/send`, {}, { headers: headers(key) })),
  scheduleCampaign: async (id: string, payload: { scheduledAt: string; timezone: string }, key?: string) => unwrap<WhatsAppCampaign>(await apiClient.post(`/whatsapp/campaigns/${id}/schedule`, payload, { headers: headers(key) })),
  pauseCampaign: async (id: string) => unwrap<WhatsAppCampaign>(await apiClient.post(`/whatsapp/campaigns/${id}/pause`)),
  resumeCampaign: async (id: string) => unwrap<WhatsAppCampaign>(await apiClient.post(`/whatsapp/campaigns/${id}/resume`)),
  cancelCampaign: async (id: string) => unwrap<WhatsAppCampaign>(await apiClient.post(`/whatsapp/campaigns/${id}/cancel`)),
  retryFailedCampaign: async (id: string) => unwrap<WhatsAppCampaign>(await apiClient.post(`/whatsapp/campaigns/${id}/retry-failed`)),
  duplicateCampaign: async (id: string, key?: string) => unwrap<WhatsAppCampaign>(await apiClient.post(`/whatsapp/campaigns/${id}/duplicate`, {}, { headers: headers(key) })),
  getCampaignStats: async (id: string) => unwrap<WhatsAppCampaignStats>(await apiClient.get(`/whatsapp/campaigns/${id}/stats`)),
  getCampaignRecipients: (id: string, params?: WhatsAppListParams) => page<WhatsAppCampaignRecipient>(apiClient.get(`/whatsapp/campaigns/${id}/recipients`, { params })),
  getMessages: (params?: WhatsAppListParams) => page<WhatsAppMessage>(apiClient.get('/whatsapp/messages', { params })),
  getAdminMessages: (params?: WhatsAppListParams) => page<WhatsAppMessage>(apiClient.get('/admin/whatsapp/messages', { params })),
  getMessage: async (id: string) => unwrap<WhatsAppMessage>(await apiClient.get(`/whatsapp/messages/${id}`)),
  getPricing: (params?: WhatsAppListParams) => page<WhatsAppPricing>(apiClient.get('/admin/whatsapp/pricing', { params })),
  getAdminPricing: async () => { const rows = await page<WhatsAppPricing>(apiClient.get('/admin/whatsapp/pricing', { params: {} })); return rows.map((row) => ({ ...row, category: row.messageCategory, unitCost: row.costPerMessage, status: row.active ? 'ACTIVE' : 'INACTIVE' })) },
  createPricing: async (payload: Record<string, unknown>) => unwrap<WhatsAppPricing>(await apiClient.post('/admin/whatsapp/pricing', payload)),
  updatePricing: (id: string, payload: Record<string, unknown>) => unwrap<WhatsAppPricing>(apiClient.put(`/admin/whatsapp/pricing/${id}`, payload) as never),
  activatePricing: (id: string) => apiClient.post(`/admin/whatsapp/pricing/${id}/activate`),
  deactivatePricing: (id: string) => apiClient.post(`/admin/whatsapp/pricing/${id}/deactivate`),
  getPricingEstimate: async (params: { category: string; recipients: number }) => unwrap<WhatsAppPricingEstimate>(await apiClient.get('/whatsapp/pricing/estimate', { params })),
  getVendorBilling: async (params?: WhatsAppListParams) => (await apiClient.get('/whatsapp/billing', { params })).data.data as WhatsAppBillingPage,
  getAdminBilling: async (params?: WhatsAppListParams) => (await apiClient.get('/admin/whatsapp/billing', { params })).data.data as WhatsAppBillingPage,
  getUsage: (params?: WhatsAppListParams) => page<WhatsAppUsage>(apiClient.get('/admin/whatsapp/usage', { params })),
  getUsageSummary: (params?: WhatsAppListParams) => page<WhatsAppUsage>(apiClient.get('/admin/whatsapp/usage', { params })),
  getUsageByVendor: (params?: WhatsAppListParams) => page<WhatsAppUsage>(apiClient.get('/admin/whatsapp/usage', { params })),
  getUsageBySalon: (params?: WhatsAppListParams) => page<WhatsAppUsage>(apiClient.get('/admin/whatsapp/usage', { params })),
  getUsageByBranch: (params?: WhatsAppListParams) => page<WhatsAppUsage>(apiClient.get('/admin/whatsapp/usage', { params })),
  getWebhookStatus: async () => unwrap<WhatsAppConfiguration>(await apiClient.get('/admin/whatsapp/config')),
  getWebhookEvents: (params?: WhatsAppListParams) => page<WhatsAppWebhookEvent>(apiClient.get('/admin/whatsapp/webhooks', { params })),
  getWebhookLogs: () => page<WhatsAppWebhookEvent>(apiClient.get('/admin/whatsapp/webhooks', { params: {} })),
  getWebhookEvent: async (id: string) => unwrap<WhatsAppWebhookEvent>(await apiClient.get(`/admin/whatsapp/webhooks/${id}`)),
  retryWebhook: async (id: string) => unwrap<WhatsAppWebhookEvent>(await apiClient.post(`/admin/whatsapp/webhooks/${id}/retry`)),
  getAutomationSettings: async () => unwrap<WhatsAppAutomationSetting[]>(await apiClient.get('/whatsapp/automation')),
  updateAutomationSettings: async (payload: WhatsAppAutomationSetting[]) => unwrap<WhatsAppAutomationSetting[]>(await apiClient.put('/whatsapp/automation', payload)),
}
