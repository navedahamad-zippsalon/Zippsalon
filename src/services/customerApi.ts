import apiClient from '@/lib/api-client';

export type CustomerParams = Record<string, unknown>;

export const unwrapCustomerResponse = <T = unknown>(response: { data?: unknown }): T => {
  const payload = response?.data as { data?: unknown } | undefined;
  return (payload && typeof payload === 'object' && 'data' in payload ? payload.data : response?.data) as T;
};

export const customerApi = {
  get: <T = unknown>(path: string, params?: CustomerParams, signal?: AbortSignal) =>
    apiClient.get(path, { ...(params ? { params } : {}), ...(signal ? { signal } : {}) }).then(unwrapCustomerResponse<T>),
  post: <T = unknown>(path: string, data?: CustomerParams) =>
    apiClient.post(path, data).then(unwrapCustomerResponse<T>),
  patch: <T = unknown>(path: string, data?: CustomerParams) =>
    apiClient.patch(path, data).then(unwrapCustomerResponse<T>),
  put: <T = unknown>(path: string, data?: CustomerParams) =>
    apiClient.put(path, data).then(unwrapCustomerResponse<T>),
  delete: <T = unknown>(path: string) =>
    apiClient.delete(path).then(unwrapCustomerResponse<T>),
};
