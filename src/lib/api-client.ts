import axios from 'axios';
import { useAuthStore } from '@/store/useAuthStore';
import { useLanguageStore } from '@/store/useLanguageStore';

const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000/api/v1',
  timeout: 15000,
  headers: { 'Content-Type': 'application/json' },
});

const publicAuthPaths = new Set([
  '/auth/email/request-otp',
  '/auth/email/verify-otp',
  '/auth/whatsapp/request-otp',
  '/auth/whatsapp/verify-otp',
  '/customer/referrals/validate',
  '/public/booking',
  '/staff/onboarding',
]);

apiClient.interceptors.request.use(
  (config) => {
    const token = useAuthStore.getState().token;
    const language = useLanguageStore.getState().language;
    const path = config.url?.split('?')[0] || '';
    config.headers['Accept-Language'] = language;
    config.headers['X-Language'] = language;
    const isPublicPath = publicAuthPaths.has(path) || path.startsWith('/public/booking/') || path.startsWith('/staff/onboarding/');
    if (token && !config.headers.Authorization && !isPublicPath) {
      config.headers.Authorization = `Bearer ${token}`;
    } else if (isPublicPath) {
      delete config.headers.Authorization;
    }
    return config;
  },
  (error) => Promise.reject(error),
);

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const path = error.config?.url?.split('?')[0] || '';
    const method = error.config?.method?.toLowerCase();
    const isBackgroundTrackingWrite = method === 'post'
      && (path === '/tracking/activity' || path === '/tracking/heartbeat');
    const isPublicPath = publicAuthPaths.has(path) || path.startsWith('/public/booking/') || path.startsWith('/staff/onboarding/');
    if (error.response?.status === 401 && !isPublicPath && !isBackgroundTrackingWrite) {
      useAuthStore.getState().logout();
    }
    return Promise.reject(error);
  },
);

export default apiClient;
