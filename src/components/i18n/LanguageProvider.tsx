import { useEffect, type ReactNode } from 'react';
import { languageService } from '@/services/language.service';
import { useAuthStore } from '@/store/useAuthStore';
import { useLanguageStore } from '@/store/useLanguageStore';
import { getTranslationCoverage } from '@/i18n/i18n';

export function LanguageProvider({ children }: { children: ReactNode }) {
  const language = useLanguageStore((state) => state.language);
  const setLanguage = useLanguageStore((state) => state.setLanguage);
  const setInitialized = useLanguageStore((state) => state.setInitialized);
  const userId = useAuthStore((state) => state.user?.id);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = 'ltr';
    if (import.meta.env.DEV) {
      const coverage = getTranslationCoverage(language);
      if (coverage.missingKeys.length > 0) {
        console.warn(
          `Translation coverage for ${language}: ${coverage.percentage}%`,
          coverage.missingKeys,
        );
      }
    }
  }, [language]);

  useEffect(() => {
    let active = true;
    if (!isAuthenticated || !userId) {
      setInitialized(true);
      return () => { active = false; };
    }

    void languageService.getMyLanguage()
      .then((savedLanguage) => {
        if (active) setLanguage(savedLanguage);
      })
      .catch((error: unknown) => {
        console.warn('Unable to load the account language preference; keeping the saved device language.', error);
      })
      .finally(() => {
        if (active) setInitialized(true);
      });

    return () => { active = false; };
  }, [isAuthenticated, setInitialized, setLanguage, userId]);

  return children;
}
