import apiClient from '@/lib/api-client';
import { normalizeLanguageCode, type SupportedLanguage } from '@/i18n/i18n';

export const languageService = {
  getMyLanguage: async (): Promise<SupportedLanguage> => {
    const response = await apiClient.get('/settings/language');
    const language: unknown = response.data?.data?.language;
    const normalizedLanguage = normalizeLanguageCode(language);
    if (!normalizedLanguage) {
      throw new Error('The language preference response contained an unsupported language.');
    }
    return normalizedLanguage;
  },

  updateMyLanguage: async (language: SupportedLanguage): Promise<void> => {
    await apiClient.put('/settings/language', { language });
  },
};
