import apiClient from '@/lib/api-client';

export type SmtpConfigPayload = {
  provider: string; host: string; port: number; username?: string; password?: string;
  security: 'none' | 'ssl' | 'tls' | 'starttls'; fromEmail: string; fromName: string;
  replyToEmail?: string; timeout?: number; enabled: boolean;
};
export type SmtpConfigView = SmtpConfigPayload & {
  id?: string; passwordConfigured?: boolean; hasPassword?: boolean; verified?: boolean;
  lastTested?: string | null; lastTestStatus?: string | null; status?: string; connectionStatus?: string;
};

const unwrap = (response: { data?: unknown }) => {
  // APIs in this project have returned both `{ data: config }` and
  // `{ data: { success, data: config } }`.  Resolve envelopes without
  // changing the authenticated axios client or exposing secret values.
  let payload: unknown = response.data;
  for (let depth = 0; depth < 3 && payload && typeof payload === 'object' && 'data' in payload; depth += 1) {
    payload = (payload as { data?: unknown }).data;
  }
  return payload;
};

const record = (value: unknown): Record<string, unknown> | null => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
const stringValue = (value: unknown, fallback = '') => typeof value === 'string' ? value : fallback;
const numberValue = (value: unknown, fallback: number) => typeof value === 'number' && Number.isFinite(value) ? value : typeof value === 'string' && Number.isFinite(Number(value)) ? Number(value) : fallback;
const booleanValue = (value: unknown, fallback = false) => typeof value === 'boolean' ? value : fallback;

const normalizeSmtpConfiguration = (value: unknown): SmtpConfigView | null => {
  const config = record(value);
  if (!config) return null;
  const encryption = String(config.security ?? config.encryption ?? config.secureProtocol ?? 'tls').toLowerCase().replace('ssl/tls', 'ssl');
  return {
    ...config,
    provider: stringValue(config.provider, 'SMTP'),
    host: stringValue(config.host ?? config.smtpHost ?? config.smtp_host),
    port: numberValue(config.port ?? config.smtpPort ?? config.smtp_port, 587),
    username: stringValue(config.username ?? config.smtpUsername ?? config.smtp_username),
    security: ['none', 'ssl', 'tls', 'starttls'].includes(encryption) ? encryption as SmtpConfigPayload['security'] : 'tls',
    fromEmail: stringValue(config.fromEmail ?? config.from_email ?? config.senderEmail),
    fromName: stringValue(config.fromName ?? config.from_name ?? config.senderName),
    enabled: booleanValue(config.enabled ?? config.isActive ?? config.active),
    passwordConfigured: booleanValue(config.passwordConfigured ?? config.hasPassword ?? config.passwordSet),
    verified: booleanValue(config.verified ?? config.isVerified) || String(config.status ?? '').toUpperCase() === 'VERIFIED',
    lastTested: stringValue(config.lastTested ?? config.lastTestedAt ?? config.lastValidationAt) || null,
    lastTestStatus: stringValue(config.lastTestStatus ?? config.testStatus ?? config.connectionStatus ?? config.status) || null,
  };
};

const normalizeWhatsappConfiguration = (value: unknown) => {
  const config = record(value);
  if (!config) return value;
  return {
    ...config,
    phoneNumberId: config.phoneNumberId ?? config.phone_number_id ?? config.phoneId ?? '',
    businessAccountId: config.businessAccountId ?? config.business_account_id ?? config.wabaId ?? '',
    metaAppId: config.metaAppId ?? config.appId ?? config.meta_app_id ?? '',
    webhookVerifyToken: config.webhookVerifyToken ?? config.verifyToken ?? '',
    webhookUrl: config.webhookUrl ?? config.webhookURL ?? '',
    enabled: config.enabled ?? config.isActive ?? config.active ?? false,
    accessTokenConfigured: config.accessTokenConfigured ?? config.hasAccessToken ?? config.accessTokenSet ?? false,
    verified: config.verified ?? config.isVerified ?? String(config.status ?? '').toUpperCase() === 'VERIFIED',
    lastTested: config.lastTested ?? config.lastTestedAt ?? config.lastValidationAt ?? null,
    lastTestStatus: config.lastTestStatus ?? config.testStatus ?? config.connectionStatus ?? config.status ?? null,
  };
};

export type WhatsAppConfigPayload = {
  provider: string; phoneNumberId: string; businessAccountId: string; accessToken?: string;
  metaAppId?: string; webhookVerifyToken?: string; webhookUrl?: string; otpTemplateName?: string; templateLanguage?: string; enabled: boolean;
};

type Scope = { salonId?: string };
const scope = (value?: Scope) => value?.salonId ? { params: { salonId: value.salonId } } : undefined;
const smtpRequest = (data: SmtpConfigPayload) => {
  const { security, ...rest } = data;
  const payload: Record<string, unknown> = { ...rest, encryption: security };
  if (typeof payload.password === 'string' && payload.password.trim() === '') delete payload.password;
  for (const key of ['provider', 'username', 'fromEmail', 'fromName', 'replyToEmail']) {
    if (typeof payload[key] === 'string' && payload[key].trim() === '') delete payload[key];
  }
  return payload;
};

export const communicationSettingsService = {
  getSmtpConfiguration: async (value?: Scope): Promise<SmtpConfigView | null> => normalizeSmtpConfiguration(unwrap(await apiClient.get('/settings/smtp', scope(value)))),
  createSmtpConfiguration: async (data: SmtpConfigPayload, value?: Scope) => unwrap(await apiClient.post('/settings/smtp', smtpRequest(data), scope(value))),
  updateSmtpConfiguration: async (data: SmtpConfigPayload, value?: Scope) => unwrap(await apiClient.put('/settings/smtp', smtpRequest(data), scope(value))),
  deleteSmtpConfiguration: async (value?: Scope) => unwrap(await apiClient.delete('/settings/smtp', scope(value))),
  testSmtpConfiguration: async (value?: Scope) => unwrap(await apiClient.post('/settings/smtp/test', undefined, scope(value))),
  sendSmtpTestEmail: async (email: string, value?: Scope) => unwrap(await apiClient.post('/settings/smtp/test-email', { email }, scope(value))),
  toggleSmtpConfiguration: async (enabled: boolean, value?: Scope) => unwrap(await apiClient.patch('/settings/smtp/status', { isActive: enabled }, scope(value))),
  getWhatsappConfiguration: async (value?: Scope) => normalizeWhatsappConfiguration(unwrap(await apiClient.get('/settings/whatsapp', scope(value)))),
  createWhatsappConfiguration: async (data: WhatsAppConfigPayload, value?: Scope) => unwrap(await apiClient.post('/settings/whatsapp', data, scope(value))),
  updateWhatsappConfiguration: async (data: WhatsAppConfigPayload, value?: Scope) => unwrap(await apiClient.put('/settings/whatsapp', data, scope(value))),
  deleteWhatsappConfiguration: async (value?: Scope) => unwrap(await apiClient.delete('/settings/whatsapp', scope(value))),
  testWhatsappConfiguration: async (value?: Scope) => unwrap(await apiClient.post('/settings/whatsapp/test', undefined, scope(value))),
  sendTestWhatsapp: async (phone: string, messageOrScope?: string | Scope, explicitScope?: Scope) => {
    const message = typeof messageOrScope === 'string' ? messageOrScope : undefined;
    const value = typeof messageOrScope === 'string' ? explicitScope : messageOrScope;
    return unwrap(await apiClient.post('/settings/whatsapp/test-message', { phone, ...(message ? { message } : {}) }, scope(value)));
  },
  toggleWhatsappConfiguration: async (enabled: boolean, value?: Scope) => unwrap(await apiClient.patch('/settings/whatsapp/status', { enabled }, scope(value))),
  // Legacy aliases retain compatibility with the original admin configuration API callers.
  getSmtpConfig: async () => unwrap(await apiClient.get('/settings/smtp')),
  saveSmtpConfig: async (data: SmtpConfigPayload) => unwrap(await apiClient.put('/settings/smtp', smtpRequest(data))),
  testSmtpConnection: async () => unwrap(await apiClient.post('/settings/smtp/test')),
  getWhatsAppConfig: async () => unwrap(await apiClient.get('/settings/whatsapp')),
  saveWhatsAppConfig: async (data: WhatsAppConfigPayload) => unwrap(await apiClient.put('/settings/whatsapp', data)),
  testWhatsAppConnection: async () => unwrap(await apiClient.post('/settings/whatsapp/test')),
  sendWhatsAppTestMessage: async (phone: string) => unwrap(await apiClient.post('/settings/whatsapp/test-message', { phone })),
};

// Keep the two configuration domains explicit at call sites.  Both clients use
// the authenticated API client above and accept only the salon scope selected
// for the current session; server-side authorization remains authoritative.
export const smtpConfigurationApi = {
  getSmtpConfiguration: communicationSettingsService.getSmtpConfiguration,
  createSmtpConfiguration: communicationSettingsService.createSmtpConfiguration,
  updateSmtpConfiguration: communicationSettingsService.updateSmtpConfiguration,
  deleteSmtpConfiguration: communicationSettingsService.deleteSmtpConfiguration,
  testSmtpConfiguration: communicationSettingsService.testSmtpConfiguration,
  toggleSmtpConfiguration: communicationSettingsService.toggleSmtpConfiguration,
  sendTestEmail: communicationSettingsService.sendSmtpTestEmail,
};

export const whatsappConfigurationApi = {
  getWhatsappConfiguration: communicationSettingsService.getWhatsappConfiguration,
  createWhatsappConfiguration: communicationSettingsService.createWhatsappConfiguration,
  updateWhatsappConfiguration: communicationSettingsService.updateWhatsappConfiguration,
  deleteWhatsappConfiguration: communicationSettingsService.deleteWhatsappConfiguration,
  testWhatsappConfiguration: communicationSettingsService.testWhatsappConfiguration,
  sendTestWhatsapp: communicationSettingsService.sendTestWhatsapp,
  toggleWhatsappConfiguration: communicationSettingsService.toggleWhatsappConfiguration,
};
