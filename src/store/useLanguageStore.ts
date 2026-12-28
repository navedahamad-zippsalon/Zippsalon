import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { normalizeLanguageCode, supportedLanguages, type SupportedLanguage } from '@/i18n/i18n';

interface LanguageState {
  language: SupportedLanguage;
  availableLanguages: typeof supportedLanguages;
  initialized: boolean;
  setLanguage: (language: SupportedLanguage) => void;
  setInitialized: (initialized: boolean) => void;
}

export const useLanguageStore = create<LanguageState>()(
  persist(
    (set) => ({
      language: 'en',
      availableLanguages: supportedLanguages,
      initialized: false,
      setLanguage: (language) => set({ language }),
      setInitialized: (initialized) => set({ initialized }),
    }),
    {
      name: 'language-storage',
      version: 1,
      migrate: (persistedState) => {
        const language = persistedState && typeof persistedState === 'object'
          ? (persistedState as { language?: unknown }).language
          : undefined;
        return { language: normalizeLanguageCode(language) ?? 'en' } as LanguageState;
      },
      partialize: (state) => ({ language: state.language }) as LanguageState,
    },
  ),
);
