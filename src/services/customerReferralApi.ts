import apiClient from '@/lib/api-client';
import { customerApi } from './customerApi';

export type ReferralRecord = Record<string, unknown> & { id?: string };
export type ReferralListParams = Record<string, string | number | undefined>;

const unwrap = <T>(response: { data?: unknown }): T => {
  const payload = response?.data as { data?: unknown } | undefined;
  return (payload && typeof payload === 'object' && 'data' in payload ? payload.data : response?.data) as T;
};

const recordResponse = (value: unknown, action: string): ReferralRecord => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`The referral ${action} API returned an invalid response.`);
  }
  return value as ReferralRecord;
};

const historyResponse = (value: unknown) => {
  if (Array.isArray(value)) return value;
  if (!value || typeof value !== 'object') throw new Error('The referral history API returned an invalid response.');
  const record = value as Record<string, unknown>;
  const rows = record.items ?? record.referrals ?? record.history ?? record.results ?? record.data;
  if (Array.isArray(rows)) return value;
  if (rows && typeof rows === 'object' && !Array.isArray(rows)) return value;
  throw new Error('The referral history API returned an invalid response.');
};

export const customerReferralApi = {
  get: async (signal?: AbortSignal) =>
    recordResponse(await customerApi.get<unknown>('/customer/referrals/summary', undefined, signal), 'details'),
  generate: async () =>
    recordResponse(unwrap<unknown>(await apiClient.post('/customer/referrals/generate', {})), 'generation'),
  validate: async (code: string) =>
    recordResponse(unwrap<unknown>(await apiClient.post('/customer/referrals/validate', { code: code.trim() })), 'validation'),
  apply: async (code: string) =>
    recordResponse(unwrap<unknown>(await apiClient.post('/customer/referrals/apply', { code: code.trim() })), 'application'),
  history: async (params: ReferralListParams = {}, signal?: AbortSignal) =>
    historyResponse(await customerApi.get<unknown>('/customer/referrals/history', params, signal)),
};
