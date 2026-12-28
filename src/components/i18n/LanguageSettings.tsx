import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useLanguage } from '@/i18n/useLanguage';
import { LanguageSelector } from './LanguageSelector';

export function LanguageSettings({ admin = false }: { admin?: boolean }) {
  const { t } = useLanguage();

  return (
    <Card>
      <CardHeader>
        <CardTitle>{admin ? t('settings.language_localization') : t('settings.language')}</CardTitle>
        <CardDescription>{t('settings.language_description')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <LanguageSelector />
        <p className="text-sm text-muted-foreground">{t('settings.language_applies_to')}</p>
      </CardContent>
    </Card>
  );
}
