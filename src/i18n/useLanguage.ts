import { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { languageService } from '@/services/language.service';
import { useAuthStore } from '@/store/useAuthStore';
import { useLanguageStore } from '@/store/useLanguageStore';
import { translate, type SupportedLanguage, type TranslationVariables } from './i18n';

export function useLanguage() {
  const language = useLanguageStore((state) => state.language);
  const setLanguage = useLanguageStore((state) => state.setLanguage);
  const token = useAuthStore((state) => state.token);
  const queryClient = useQueryClient();
  const t = useCallback(
    (key: string, fallbackOrVariables?: string | TranslationVariables, variables?: TranslationVariables) =>
      translate(language, key, fallbackOrVariables, variables),
    [language],
  );

  const changeLanguage = useCallback(async (nextLanguage: SupportedLanguage) => {
    setLanguage(nextLanguage);
    if (token) {
      try {
        await languageService.updateMyLanguage(nextLanguage);
      } catch (error) {
        console.error('Unable to sync the language preference to the account.', error);
        toast.error(translate(nextLanguage, 'common.language_sync_failed'));
        return;
      }
      await queryClient.invalidateQueries({ queryKey: ['authorized-menus'] });
    }
    toast.success(translate(nextLanguage, 'common.language_changed'));
  }, [queryClient, setLanguage, token]);

  return { language, t, changeLanguage };
}
