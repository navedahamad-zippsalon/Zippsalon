import { useId } from 'react';
import { Globe } from 'lucide-react';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useLanguage } from '@/i18n/useLanguage';
import { supportedLanguages, isSupportedLanguage } from '@/i18n/i18n';

export function LanguageSelector({ compact = false }: { compact?: boolean }) {
  const { language, t, changeLanguage } = useLanguage();
  const selectorId = `language-${useId()}`;

  return (
    <div className={compact ? 'flex items-center' : 'space-y-2'}>
      {!compact && (
        <Label htmlFor={selectorId} className="flex items-center gap-2">
          <Globe className="h-4 w-4" />
          {t('common.language')}
        </Label>
      )}
      <Select
        value={language}
        onValueChange={(value) => {
          if (isSupportedLanguage(value)) void changeLanguage(value);
        }}
      >
        <SelectTrigger
          id={selectorId}
          aria-label={t('common.language')}
          className={compact ? 'h-9 w-[132px]' : 'w-full max-w-sm'}
        >
          {compact && <Globe className="mr-2 h-4 w-4 shrink-0" />}
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {supportedLanguages.map((option) => (
            <SelectItem key={option.code} value={option.code}>
              {option.nativeName}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
