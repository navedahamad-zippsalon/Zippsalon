import apiClient from '@/lib/api-client';

export type ReferralAdminParams = Record<string, string | number | undefined>;
export type ReferralCampaignPayload = Record<string, unknown>;

const unwrap = <T>(response: { data?: unknown }): T => {
  const payload = response?.data as { data?: unknown } | undefined;
  return (payload && typeof payload === 'object' && 'data' in payload ? payload.data : response?.data) as T;
};

export const referralAdminApi = {
  summary: (params: ReferralAdminParams = {}, signal?: AbortSignal) =>
    apiClient.get('/admin/referrals/summary', { params, signal }).then(unwrap<Record<string, unknown>>),
  campaigns: (params: ReferralAdminParams = {}, signal?: AbortSignal) =>
    apiClient.get('/admin/referral-campaigns', { params, signal }).then(unwrap<unknown>),
  campaign: (id: string, signal?: AbortSignal) =>
    apiClient.get(`/admin/referral-campaigns/${encodeURIComponent(id)}`, { signal }).then(unwrap<Record<string, unknown>>),
  createCampaign: (payload: ReferralCampaignPayload) =>
    apiClient.post('/admin/referral-campaigns', payload).then(unwrap<Record<string, unknown>>),
  updateCampaign: (id: string, payload: ReferralCampaignPayload) =>
    apiClient.put(`/admin/referral-campaigns/${encodeURIComponent(id)}`, payload).then(unwrap<Record<string, unknown>>),
  setCampaignStatus: (id: string, status: 'ACTIVE' | 'INACTIVE') =>
    apiClient.patch(`/admin/referral-campaigns/${encodeURIComponent(id)}/status`, { isActive: status === 'ACTIVE' }).then(unwrap<Record<string, unknown>>),
  deleteCampaign: (id: string) =>
    apiClient.delete(`/admin/referral-campaigns/${encodeURIComponent(id)}`).then(unwrap<unknown>),
  referrals: (params: ReferralAdminParams = {}, signal?: AbortSignal) =>
    apiClient.get('/admin/referrals', { params, signal }).then(unwrap<unknown>),
  referral: (id: string, signal?: AbortSignal) =>
    apiClient.get(`/admin/referrals/${encodeURIComponent(id)}`, { signal }).then(unwrap<Record<string, unknown>>),
  reports: (params: ReferralAdminParams = {}, signal?: AbortSignal) =>
    apiClient.get('/admin/referral-reports', { params, signal }).then(unwrap<Record<string, unknown>>),
  exportReferrals: async (params: ReferralAdminParams = {}) =>
    (await apiClient.get<Blob>('/admin/referrals/export', { params, responseType: 'blob' })).data,
  customers: (params: ReferralAdminParams = {}, signal?: AbortSignal) =>
    apiClient.get('/admin/referral-customers', { params, signal }).then(unwrap<unknown>),
  wallets: (params: ReferralAdminParams = {}, signal?: AbortSignal) =>
    apiClient.get('/admin/referral-wallets', { params, signal }).then(unwrap<unknown>),
  wallet: (customerId: string, signal?: AbortSignal) =>
    apiClient.get(`/admin/referral-wallets/${encodeURIComponent(customerId)}`, { signal }).then(unwrap<Record<string, unknown>>),
  walletTransactionsForCustomer: (customerId: string, params: ReferralAdminParams = {}, signal?: AbortSignal) =>
    apiClient.get(`/admin/referral-wallets/${encodeURIComponent(customerId)}/transactions`, { params, signal }).then(unwrap<unknown>),
  adjustWallet: (customerId: string, payload: ReferralCampaignPayload) =>
    apiClient.post(`/admin/referral-wallets/${encodeURIComponent(customerId)}/adjustment`, payload).then(unwrap<Record<string, unknown>>),
  walletTransactions: (params: ReferralAdminParams = {}, signal?: AbortSignal) =>
    apiClient.get('/admin/referral-wallet-transactions', { params, signal }).then(unwrap<unknown>),
  settings: (signal?: AbortSignal) =>
    apiClient.get('/admin/referral-settings', { signal }).then(unwrap<Record<string, unknown>>),
  updateSettings: (payload: ReferralCampaignPayload) =>
    apiClient.put('/admin/referral-settings', payload).then(unwrap<Record<string, unknown>>),
  walletRedemptions: (params: ReferralAdminParams = {}, signal?: AbortSignal) =>
    apiClient.get('/admin/wallet-redemptions', { params, signal }).then(unwrap<unknown>),
};
