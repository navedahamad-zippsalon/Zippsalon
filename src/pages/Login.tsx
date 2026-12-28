import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useNavigate, Link } from 'react-router-dom';
import { useAuthStore } from '@/store/useAuthStore';
import { authService, type LoginCredentials } from '@/services/auth.service';
import { trackingService } from '@/services/tracking.service';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Scissors } from 'lucide-react';
import axios from 'axios';
import { useLanguage } from '@/i18n/useLanguage';
import { LanguageSelector } from '@/components/i18n/LanguageSelector';
import type { TranslationFunction } from '@/i18n/i18n';

const createLoginSchema = (t: TranslationFunction) => z.object({
  email: z.string().email({ message: t('auth.valid_email') }),
  password: z.string().min(1, { message: t('auth.password_required') }),
});

export default function LoginPage() {
  const navigate = useNavigate();
  const login = useAuthStore((state) => state.login);
  const { t } = useLanguage();
  const loginSchema = useMemo(() => createLoginSchema(t), [t]);
  const [error, setError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    clearErrors,
  } = useForm<LoginCredentials>({
    resolver: zodResolver(loginSchema),
  });

  const emailField = register('email');
  const passwordField = register('password');

  const onSubmit = async (data: LoginCredentials) => {
    setError(null);
    try {
      const response = await authService.login(data);
      if (!response.success) {
        setError(response.message || t('auth.unable_to_sign_in'));
        return;
      }
      const currentUser = await authService.getCurrentUser(response.data.token);
      login(currentUser, response.data.token);
      void trackingService.recordActivity({ eventType: 'LOGIN', route: '/dashboard' });
      navigate('/dashboard', { replace: true });
    } catch (err) {
      if (axios.isAxiosError(err) && err.response) {
        const messageKey = err.response.data?.messageKey;
        setError(typeof messageKey === 'string'
          ? t(messageKey, err.response.data?.message || t('auth.invalid_credentials'))
          : err.response.data?.message || t('auth.invalid_credentials'));
      } else {
        setError(err instanceof Error ? err.message : t('auth.unexpected_error'));
      }
    }
  };

  return (
    <div className="min-h-screen bg-background flex flex-col justify-center items-center p-4">
      <div className="fixed right-4 top-4">
        <LanguageSelector compact />
      </div>
      <div className="w-full max-w-md bg-card border border-border rounded-xl p-8">
        <div className="flex flex-col items-center mb-8">
          <div className="w-12 h-12 bg-primary/10 rounded-full flex items-center justify-center mb-4">
            <Scissors className="h-6 w-6 text-primary" />
          </div>
          <h1 className="text-2xl font-bold text-foreground">{t('auth.welcome_back')}</h1>
          <p className="text-muted-foreground text-sm mt-1">{t('auth.sign_in_description')}</p>
        </div>

        {error && (
          <div className="bg-destructive/10 text-destructive text-sm p-3 rounded-md mb-6 border border-destructive/20 text-center">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="email">{t('auth.email')}</Label>
            <Input
              id="email"
              type="email"
              placeholder={t('auth.email_placeholder')}
              {...emailField}
              onChange={(e) => {
                emailField.onChange(e);
                clearErrors('email');
                setError(null);
              }}
              className={errors.email ? 'border-destructive focus-visible:ring-destructive' : ''}
            />
            {errors.email && (
              <p className="text-destructive text-xs mt-1">{errors.email.message}</p>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="password">{t('auth.password')}</Label>
              <Link to="/forgot-password" className="text-xs text-primary hover:underline">
                {t('auth.forgot_password')}
              </Link>
            </div>
            <Input
              id="password"
              type="password"
              {...passwordField}
              onChange={(e) => {
                passwordField.onChange(e);
                clearErrors('password');
                setError(null);
              }}
              placeholder={t('auth.password_placeholder')}
              className={errors.password ? 'border-destructive focus-visible:ring-destructive' : ''}
            />
            {errors.password && (
              <p className="text-destructive text-xs mt-1">{errors.password.message}</p>
            )}
          </div>

          <Button type="submit" className="w-full mt-6" disabled={isSubmitting}>
            {isSubmitting ? t('auth.signing_in') : t('auth.sign_in')}
          </Button>
        </form>
      </div>
    </div>
  );
}
