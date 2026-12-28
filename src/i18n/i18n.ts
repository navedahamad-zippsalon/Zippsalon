export const supportedLanguages = [
  { code: 'en', name: 'English', nativeName: 'English' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिंदी' },
  { code: 'hi-Latn', name: 'Hinglish', nativeName: 'Hinglish' },
] as const;

export type SupportedLanguage = typeof supportedLanguages[number]['code'];
export type TranslationVariables = Record<string, string | number | null | undefined>;
export type TranslationFunction = (
  key: string,
  fallbackOrVariables?: string | TranslationVariables,
  variables?: TranslationVariables,
) => string;
type TranslationTree = Record<string, unknown>;

const localeFiles = import.meta.glob('../locales/*/*.json', {
  eager: true,
  import: 'default',
}) as Record<string, TranslationTree>;
const missingKeys = new Set<string>();

export const isSupportedLanguage = (value: unknown): value is SupportedLanguage =>
  typeof value === 'string' && supportedLanguages.some((language) => language.code === value);

export const normalizeLanguageCode = (value: unknown): SupportedLanguage | undefined => {
  if (typeof value !== 'string') return undefined;
  const language = value.trim().toLowerCase();
  if (language === 'en' || language.startsWith('en-')) return 'en';
  if (language === 'hi-latn' || language.startsWith('hi-latn-') || language === 'hi-en' || language === 'hi_en') {
    return 'hi-Latn';
  }
  if (language === 'hi' || language.startsWith('hi-')) return 'hi';
  return undefined;
};

const localeDirectory = (language: SupportedLanguage): string =>
  language === 'hi-Latn' ? 'hi-en' : language;

const lookup = (language: SupportedLanguage, key: string): string | undefined => {
  const [namespace, ...segments] = key.split('.');
  const dictionary = localeFiles[`../locales/${localeDirectory(language)}/${namespace}.json`];
  let value: unknown = dictionary;
  for (const segment of segments) {
    if (!value || typeof value !== 'object') return undefined;
    value = (value as TranslationTree)[segment];
  }
  return typeof value === 'string' ? value : undefined;
};

const flattenKeys = (tree: TranslationTree, prefix = ''): string[] =>
  Object.entries(tree).flatMap(([key, value]) => {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    return typeof value === 'string'
      ? [fullKey]
      : value && typeof value === 'object'
        ? flattenKeys(value as TranslationTree, fullKey)
        : [];
  });

export const getTranslationCoverage = (language: SupportedLanguage) => {
  const englishKeys = Object.entries(localeFiles)
    .filter(([path]) => path.startsWith('../locales/en/'))
    .flatMap(([, dictionary]) => flattenKeys(dictionary));
  const missingKeys = englishKeys.filter((key) => lookup(language, key) === undefined);
  return {
    total: englishKeys.length,
    translated: englishKeys.length - missingKeys.length,
    missingKeys,
    missingTranslationReport: missingKeys.map((key) => ({
      key,
      marker: language === 'hi-Latn' ? `MISSING_HINGLISH_TRANSLATION: ${key}` : `MISSING_TRANSLATION: ${language}:${key}`,
    })),
    percentage: englishKeys.length === 0
      ? 100
      : Math.round(((englishKeys.length - missingKeys.length) / englishKeys.length) * 100),
  };
};

export const hasTranslation = (language: SupportedLanguage, key: string): boolean =>
  lookup(language, key) !== undefined;

export const translate = (
  language: SupportedLanguage,
  key: string,
  fallbackOrVariables?: string | TranslationVariables,
  variables: TranslationVariables = {},
): string => {
  const fallback = typeof fallbackOrVariables === 'string' ? fallbackOrVariables : undefined;
  const interpolationVariables = typeof fallbackOrVariables === 'object' && fallbackOrVariables !== null
    ? fallbackOrVariables
    : variables;
  const selected = lookup(language, key);
  if (selected !== undefined) return interpolate(selected, interpolationVariables);

  if (import.meta.env.DEV) {
    const warningKey = `${language}:${key}`;
    if (!missingKeys.has(warningKey)) {
      missingKeys.add(warningKey);
      console.warn(language === 'hi-Latn'
        ? `MISSING_HINGLISH_TRANSLATION: ${key}`
        : `Missing translation: ${warningKey}`);
    }
  }
  return interpolate(language === 'en'
    ? fallback ?? 'Translation unavailable'
    : lookup('en', key) ?? fallback ?? 'Translation unavailable', interpolationVariables);
};

const interpolate = (message: string, variables: TranslationVariables): string =>
  message.replace(/\{\{([a-zA-Z0-9_.-]+)\}\}/g, (placeholder, name: string) => {
    const value = variables[name];
    return value === undefined || value === null ? placeholder : String(value);
  });

export const translatePlural = (
  language: SupportedLanguage,
  key: string,
  count: number,
  variables: TranslationVariables = {},
): string => translate(language, `${key}.${count === 1 ? 'one' : 'other'}`, { ...variables, count });
