/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Calendar, ChevronRight, Clock, Compass, Gift, Home, Loader2, MapPin, Package, Scissors, Search, Sparkles, Star, UserRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { PaginationControls } from '@/components/ui/pagination-controls';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { customerPortalService, type OtpChannel } from '@/services/customer-portal.service';
import { customerSalonApi } from '@/services/customerSalonApi';
import { CustomerCouponSection } from '@/components/coupons/CustomerCouponComponents';
import { customerWalletApi } from '@/services/customerWalletApi';
import { formatWalletAmount } from '@/utils/wallet-currency';
import { customerReferralApi } from '@/services/customerReferralApi';
import { customerProfileApi } from '@/services/customerProfileApi';
import { CustomerReviewSubmission } from '@/components/reviews/CustomerReviewSubmission';
import { reviewManagementService } from '@/services/reviewManagement.service';
import { advertisementService } from '@/services/advertisement.service';
import { AdvertisementCard } from '@/components/advertisements/AdvertisementCard';
import { feedService } from '@/services/feed.service';
import { trackingService } from '@/services/tracking.service';
import { mainCategoriesService } from '@/services/main-categories.service';
import { useAuthStore, normalizeRole } from '@/store/useAuthStore';
import { cn } from '@/lib/utils';
import { isValidPhoneNumber } from 'libphonenumber-js';
import { LanguageSelector } from '@/components/i18n/LanguageSelector';
import { LanguageSettings } from '@/components/i18n/LanguageSettings';
import { useLanguage } from '@/i18n/useLanguage';
import { toast } from 'sonner';
import categoryFallbackImage from '@/assets/hero.png';

let lastCustomerScreenKey = ''
let openedCustomerId = ''

const asList = (value: any): any[] => Array.isArray(value) ? value : value?.items || value?.data || [];
const walletRowText = (value: unknown, fallback = '—') => typeof value === 'string' || typeof value === 'number' ? String(value) : fallback;
const walletRowDirection = (type: unknown, direction?: unknown) => {
  const value = walletRowText(direction ?? type, '').toUpperCase();
  if (value.includes('CREDIT')) return 'Credit';
  if (value.includes('DEBIT')) return 'Debit';
  return walletRowText(type);
};
const walletRowDescription = (transaction: any) => {
  const type = [transaction?.type, transaction?.transactionType, transaction?.category, transaction?.source].map((value) => walletRowText(value, '')).join(' ').toUpperCase();
  return type.includes('REFERRAL')
    ? 'Referral Reward'
    : walletRowText(transaction?.description, walletRowText(transaction?.type, 'Wallet transaction'));
};
const referralRewardText = (value: unknown) => {
  const amount = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : Number.NaN;
  return Number.isFinite(amount) ? formatWalletAmount(amount) : '';
};
const reviewDateLabel = (value: unknown) => {
  if (typeof value !== 'string' && typeof value !== 'number') return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString();
};
const safeReferralMessage = (value: unknown, fallback: string) =>
  typeof value === 'string' && value.trim() && !/stack|prisma|internal server error|axios/i.test(value) ? value : fallback;
const errorMessage = (error: any) => {
  const status = error?.response?.status;
  const code = error?.response?.data?.code || error?.response?.data?.error?.code || error?.response?.data?.errorCode;
  const messages: Record<string, string> = {
    SMTP_NOT_CONFIGURED: 'Email login is currently unavailable. Please contact support.',
    WHATSAPP_NOT_CONFIGURED: 'WhatsApp login is currently unavailable. Please contact support.',
    OTP_EXPIRED: 'This OTP has expired. Please request a new OTP.',
    OTP_INVALID: 'The OTP is incorrect. Please try again.',
    INVALID_OTP: 'Invalid verification code.',
    OTP_MAX_ATTEMPTS: 'Too many incorrect attempts. Please request a new OTP.',
    OTP_RATE_LIMITED: 'Too many requests. Please wait before requesting another OTP.',
    CUSTOMER_ACCOUNT_CONFLICT: 'This email or phone belongs to another account. Please use the customer contact details registered with the salon.',
    ACCOUNT_CONFLICT: 'This email or phone belongs to another account. Please use the customer contact details registered with the salon.',
    REFERRAL_CAMPAIGN_INACTIVE: 'The referral campaign is currently unavailable.',
    CAMPAIGN_INACTIVE: 'The referral campaign is currently unavailable.',
    REFERRAL_CODE_INVALID: 'This referral code is invalid.',
    INVALID_REFERRAL_CODE: 'This referral code is invalid.',
    REFERRAL_CODE_ALREADY_USED: 'This referral code has already been used.',
    REFERRAL_ALREADY_USED: 'This referral code has already been used.',
    REFERRAL_SELF_USE_NOT_ALLOWED: 'You cannot use your own referral code.',
    SELF_REFERRAL_NOT_ALLOWED: 'You cannot use your own referral code.',
    REFERRAL_CODE_EXPIRED: 'This referral code has expired.',
    REFERRAL_EXPIRED: 'This referral code has expired.',
    REFERRAL_LIMIT_REACHED: 'The referral limit has been reached.',
    REFERRAL_LIMIT_EXCEEDED: 'The referral limit has been reached.',
  };
  const message = error?.response?.data?.message;
  if (code && messages[code]) return messages[code];
  if (code?.startsWith('REFERRAL') && message && !/axios|prisma|stack|internal server error/i.test(message)) return message;
  if (code?.startsWith('REFERRAL')) return 'Unable to apply this referral code. Please try again.';
  if (!error?.response) return error?.message || 'Unable to connect to the server. Please try again.';
  if (status === 401) return 'Your session has expired. Please sign in again.';
  if (status === 403) return "You don't have permission to access this feature.";
  if (status === 404) return 'We could not find that salon or booking.';
  if (status === 409) return 'This action conflicts with the latest booking state. Refresh and try again.';
  if (status === 422) return 'Please check the information and try again.';
  if (status >= 500) return 'The service is temporarily unavailable. Please try again shortly.';
  if (message && !/axios|prisma|unauthorized|stack|internal server error/i.test(message)) return message;
  return 'Unable to connect. Please try again.';
};

export function CustomerAuthCard() {
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useLanguage();
  const [channel, setChannel] = useState<OtpChannel | null>(null);
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [countryCode, setCountryCode] = useState('+91');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [referralCode, setReferralCode] = useState(() => {
    const params = new URLSearchParams(location.search);
    return params.get('referralCode') || params.get('referral') || params.get('ref') || params.get('code') || '';
  });
  const [validatedReferralCode, setValidatedReferralCode] = useState('');
  const [referralStatus, setReferralStatus] = useState('');
  const [validatingReferral, setValidatingReferral] = useState(false);
  const identifier = channel === 'email' ? email.trim().toLowerCase() : `${countryCode}${phone.replace(/\D/g, '')}`;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); setError('');
    if (!channel) return;
    if (referralCode.trim() && validatedReferralCode !== referralCode.trim()) { setError('Apply and validate your referral code before continuing.'); return; }
    if (channel === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(identifier)) { setError('Enter a valid email address.'); return; }
    if (channel === 'whatsapp' && !isValidPhoneNumber(identifier)) { setError('Enter a valid WhatsApp number.'); return; }
    setSubmitting(true);
    try {
      if (channel === 'email') await customerPortalService.requestEmailOtp(identifier);
      else await customerPortalService.requestWhatsAppOtp(identifier);
      navigate('/customer/verify-otp', { state: { channel, identifier, referralCode: validatedReferralCode || undefined } });
    } catch (err) { setError(errorMessage(err)); } finally { setSubmitting(false); }
  };
  const validateReferral = async () => {
    const code = referralCode.trim();
    if (!code || validatingReferral || submitting) return;
    setValidatingReferral(true); setReferralStatus(''); setValidatedReferralCode('');
    try {
      const result = await customerReferralApi.validate(code);
      if (result.valid === false || result.isValid === false || result.success === false) {
        setReferralStatus(safeReferralMessage(result.message, 'This referral code is invalid.'));
        return;
      }
      setValidatedReferralCode(code);
      const availableReward = referralRewardText(result.referredCustomerReward ?? result.customerReward ?? result.rewardAmount);
      setReferralStatus(safeReferralMessage(result.message,
        `Referral code verified${availableReward ? `. Available reward: ${availableReward}.` : '.'} It will be applied after you verify your OTP.`));
    } catch (err) { setReferralStatus(errorMessage(err)); } finally { setValidatingReferral(false); }
  };

  if (!channel) return <div className="min-h-screen bg-background flex items-center justify-center p-4"><div className="fixed right-4 top-4"><LanguageSelector compact /></div><Card className="w-full max-w-md"><CardHeader className="text-center"><div className="mx-auto mb-2 rounded-full bg-primary/10 p-3 text-primary w-fit"><Scissors /></div><CardTitle>{t('customer.welcome')}</CardTitle><CardDescription>{t('customer.continue_choice')}</CardDescription></CardHeader><CardContent className="space-y-3"><Button className="w-full" onClick={() => setChannel('email')}>{t('customer.continue_email')}</Button><Button className="w-full" variant="outline" onClick={() => setChannel('whatsapp')}>{t('customer.continue_whatsapp')}</Button></CardContent></Card></div>;

  return <div className="min-h-screen bg-background flex items-center justify-center p-4">
    <div className="fixed right-4 top-4"><LanguageSelector compact /></div>
    <Card className="w-full max-w-lg">
      <CardHeader><CardTitle>{channel === 'email' ? t('customer.email') : t('customer.whatsapp_number')}</CardTitle><CardDescription>{t('customer.otp_description')}</CardDescription></CardHeader>
      <CardContent><form onSubmit={submit} className="space-y-4">
        {channel === 'email' ? <Field label={t('customer.email')} type="email" value={email} onChange={setEmail} required placeholder={t('customer.enter_email')} /> : <div className="grid grid-cols-[110px_1fr] gap-2"><Field label={t('customer.country_code')} value={countryCode} onChange={setCountryCode} required /><Field label={t('customer.whatsapp_number')} value={phone} onChange={setPhone} required placeholder={t('customer.enter_number')} inputMode="tel" /></div>}
        <div className="space-y-2 rounded-lg border p-3">
          <Label htmlFor="customer-referral-code">Have a referral code?</Label>
          <div className="flex gap-2"><Input id="customer-referral-code" value={referralCode} onChange={(event) => { setReferralCode(event.target.value); setValidatedReferralCode(''); setReferralStatus(''); }} placeholder="Enter referral code" disabled={submitting} /><Button type="button" variant="outline" onClick={() => void validateReferral()} disabled={!referralCode.trim() || validatingReferral || submitting}>{validatingReferral ? 'Checking...' : validatedReferralCode ? 'Applied' : 'Apply'}</Button></div>
          {referralStatus && <p className={`text-xs ${validatedReferralCode ? 'text-emerald-700 dark:text-emerald-300' : 'text-muted-foreground'}`} role="status">{referralStatus}</p>}
        </div>
        {error && <p className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}<Button className="w-full" disabled={submitting}>{submitting ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />{channel === 'whatsapp' ? t('customer.sending_whatsapp_otp') : t('customer.sending_otp')}</> : t('customer.send_otp')}</Button>
        <button type="button" className="w-full text-sm text-primary hover:underline" onClick={() => { setChannel(null); setError(''); }}>← {channel === 'email' ? t('customer.change_email') : t('customer.change_whatsapp')}</button>
      </form></CardContent>
    </Card>
  </div>;
}

export function CustomerVerifyOtp() {
  const navigate = useNavigate(); const location = useLocation(); const login = useAuthStore((state) => state.login);
  const queryClient = useQueryClient();
  const state = (location.state || {}) as { channel?: OtpChannel; identifier?: string; countryCode?: string; referralCode?: string };
  const [otp, setOtp] = useState(''); const [seconds, setSeconds] = useState(30); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { if (!state.identifier) navigate('/customer/login', { replace: true }); }, [navigate, state.identifier]);
  useEffect(() => { if (seconds <= 0) return; const timer = window.setInterval(() => setSeconds((value) => value - 1), 1000); return () => window.clearInterval(timer); }, [seconds]);
  const verify = async (event?: React.FormEvent) => {
    event?.preventDefault();
    const verificationCode = otp.trim();
    if (!/^\d{6}$/.test(verificationCode)) { setError('Enter the 6-digit OTP.'); return; }
    setBusy(true); setError('');
    try {
      const result = state.channel === 'email'
        ? await customerPortalService.verifyEmailOtp(state.identifier || '', verificationCode)
        : await customerPortalService.verifyWhatsAppOtp(state.identifier || '', verificationCode);
      login(result.user as any, result.token, { refreshToken: result.refreshToken, accountType: result.accountType || 'CUSTOMER' });
      openedCustomerId = ''; lastCustomerScreenKey = '';
      void trackingService.recordActivity({ eventType: 'LOGIN', route: '/customer/dashboard' });
      if (state.referralCode) {
        try {
          const applied = await customerReferralApi.apply(state.referralCode);
          if (applied.success === false) {
            toast.error(errorMessage({ response: { status: 409, data: applied } }));
          } else {
            toast.success('Referral code applied successfully.');
            await Promise.all([
              queryClient.invalidateQueries({ queryKey: ['customer-referral'] }),
              queryClient.invalidateQueries({ queryKey: ['customer-referral-history'] }),
              queryClient.invalidateQueries({ queryKey: ['customer-wallet'] }),
              queryClient.invalidateQueries({ queryKey: ['customer-wallet-transactions'] }),
            ]);
          }
        } catch (referralError) {
          toast.error(errorMessage(referralError));
        }
      }
      navigate('/customer/dashboard', { replace: true });
    } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };
  const resend = async () => { if (seconds > 0 || busy) return; setBusy(true); setError(''); try { if (state.channel === 'email') await customerPortalService.requestEmailOtp(state.identifier || ''); else await customerPortalService.requestWhatsAppOtp(state.identifier || ''); setSeconds(30); } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); } };
  return <div className="min-h-screen bg-background flex items-center justify-center p-4"><Card className="w-full max-w-md"><CardHeader><CardTitle>Enter verification code</CardTitle><CardDescription>We've sent a 6-digit OTP to:<br /><strong className="text-foreground">{state.identifier}</strong></CardDescription></CardHeader><CardContent><form onSubmit={verify} className="space-y-5"><OtpInputs value={otp} onChange={setOtp} disabled={busy} /><p className="text-center text-sm text-muted-foreground">{seconds > 0 ? `Resend OTP in ${seconds}s` : 'Your code may have expired. Request a new OTP.'}</p>{error && <p className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}<Button className="w-full" disabled={busy}>{busy ? 'Verifying OTP...' : 'Verify OTP'}</Button><div className="flex justify-between text-sm"><button type="button" className="text-primary hover:underline disabled:opacity-50" onClick={resend} disabled={seconds > 0 || busy}>{busy ? 'Sending...' : 'Resend OTP'}</button><button type="button" className="text-primary hover:underline" onClick={() => navigate('/customer/login')}>← Change {state.channel === 'email' ? 'email' : 'WhatsApp number'}</button></div></form></CardContent></Card></div>;
}

function OtpInputs({ value, onChange, disabled }: { value: string; onChange: (value: string) => void; disabled: boolean }) {
  const setDigit = (index: number, digit: string) => {
    const next = value.split('');
    next[index] = digit;
    onChange(next.join('').slice(0, 6));
    if (digit && index < 5) document.querySelector<HTMLInputElement>(`[data-otp-index="${index + 1}"]`)?.focus();
  };
  return <div className="flex justify-center gap-2" onPaste={(event) => { const pasted = event.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6); if (pasted) { event.preventDefault(); onChange(pasted); document.querySelector<HTMLInputElement>('[data-otp-index="5"]')?.focus(); } }}>{Array.from({ length: 6 }, (_, index) => <Input key={index} data-otp-index={index} className="h-12 w-10 text-center text-lg" inputMode="numeric" maxLength={1} value={value[index] || ''} disabled={disabled} autoFocus={index === 0} onKeyDown={(event) => { if (event.key === 'Backspace' && !value[index] && index > 0) document.querySelector<HTMLInputElement>(`[data-otp-index="${index - 1}"]`)?.focus(); }} onChange={(event) => setDigit(index, event.target.value.replace(/\D/g, '').slice(-1))} />)}</div>;
}

function Field({ label, value = '', onChange, type = 'text', required = false, ...props }: { label: string; value?: string; onChange: (value: string) => void; type?: string; required?: boolean; [key: string]: unknown }) { return <div className="space-y-2"><Label>{label}</Label><Input type={type} value={value} onChange={(event) => onChange(event.target.value)} required={required} {...props} /></div>; }
function useCustomerAuthorization() {
  const user = useAuthStore((state) => state.user); const setAuthorization = useAuthStore((state) => state.setAuthorization);
  const permissionsQuery = useQuery({ queryKey: ['customer-permissions', user?.id], queryFn: customerPortalService.getCustomerPermissions, enabled: Boolean(user), staleTime: 5 * 60 * 1000 });
  const menuQuery = useQuery({ queryKey: ['customer-menu', user?.id], queryFn: customerPortalService.getCustomerMenu, enabled: Boolean(user), staleTime: 5 * 60 * 1000 });
  useEffect(() => { if (permissionsQuery.data || menuQuery.data) setAuthorization({ permissions: permissionsQuery.data, menu: menuQuery.data, accountType: 'CUSTOMER' }); }, [menuQuery.data, permissionsQuery.data, setAuthorization]);
  const permissions = permissionsQuery.data || [];
  return { permissions, menus: menuQuery.data || [], loading: permissionsQuery.isLoading || menuQuery.isLoading, can: (permission: string) => permissions.includes(permission.toLowerCase()), error: permissionsQuery.isError || menuQuery.isError };
}

export function CustomerRoute({ children, permission }: { children: React.ReactNode; permission?: string }) {
  const { isAuthenticated, hasHydrated, user, accountType } = useAuthStore(); const authorization = useCustomerAuthorization();
  if (!hasHydrated) return <Loading text="Restoring your session..." />;
  if (!isAuthenticated) return <Navigate to="/customer/login" replace />;
  if (normalizeRole(accountType || user?.accountType || user?.roles?.[0]) !== 'CUSTOMER') return <Navigate to="/403" replace />;
  if (authorization.loading) return <Loading text="Loading your customer portal..." />;
  if (authorization.error || (permission && !authorization.can(permission))) return <Navigate to="/403" replace />;
  return <CustomerShell>{children}</CustomerShell>;
}

function CustomerShell({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const user = useAuthStore((state) => state.user)
  const foreground = useRef(document.visibilityState === 'visible')
  useEffect(() => {
    if (!user?.id) return
    if (openedCustomerId !== user.id) {
      openedCustomerId = user.id
      void trackingService.recordActivity({ eventType: 'APP_OPEN', route: location.pathname })
    }
    const screenKey = `${user.id}:${location.pathname}`
    if (lastCustomerScreenKey !== screenKey) {
      lastCustomerScreenKey = screenKey
      void trackingService.recordActivity({ eventType: 'SCREEN_VIEW', route: location.pathname })
    }
  }, [location.pathname, user?.id])
  useEffect(() => {
    const trackVisibility = () => {
      const isVisible = document.visibilityState === 'visible'
      if (isVisible === foreground.current) return
      foreground.current = isVisible
      void trackingService.recordActivity({ eventType: isVisible ? 'APP_FOREGROUND' : 'APP_BACKGROUND', route: location.pathname })
    }
    const trackPageHide = () => {
      if (!foreground.current) return
      foreground.current = false
      void trackingService.recordActivity({ eventType: 'APP_BACKGROUND', route: location.pathname })
    }
    const heartbeat = () => {
      if (document.visibilityState === 'visible') void trackingService.heartbeat()
    }
    document.addEventListener('visibilitychange', trackVisibility)
    window.addEventListener('pagehide', trackPageHide)
    const timer = window.setInterval(heartbeat, 45000)
    return () => {
      document.removeEventListener('visibilitychange', trackVisibility)
      window.removeEventListener('pagehide', trackPageHide)
      window.clearInterval(timer)
    }
  }, [location.pathname])
  const tabs = [
    { label: 'Home', path: '/customer/dashboard', icon: Home },
    { label: 'Rewards', path: '/customer/referrals', icon: Gift },
    { label: 'Discover', path: '/customer/discover', icon: Compass },
    { label: 'AI Style', path: '/customer/ai-style', icon: Sparkles, featured: true },
    { label: 'Bookings', path: '/customer/bookings', icon: Calendar },
    { label: 'Profile', path: '/customer/profile', icon: UserRound },
  ];
  return <div className="min-h-screen bg-[#fbf6f1] text-foreground"><main className="mx-auto min-h-screen w-full max-w-2xl bg-background pb-24 shadow-sm">{children}</main><nav aria-label="Customer navigation" className="fixed inset-x-0 bottom-0 z-50 border-t bg-background/95 px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2 backdrop-blur"><div className="mx-auto flex max-w-2xl items-start justify-around">{tabs.map(({ label, path, icon: Icon, featured }) => { const active = location.pathname === path || (path !== '/customer/dashboard' && location.pathname.startsWith(`${path}/`)); return <Link key={path} to={path} className={cn('flex min-w-0 flex-1 flex-col items-center gap-1 px-1 text-[9px] font-semibold transition-colors sm:min-w-14 sm:flex-none sm:px-2 sm:text-[10px]', active ? 'text-primary' : 'text-muted-foreground hover:text-foreground', featured && '-mt-6')}><span className={cn('flex h-7 w-7 items-center justify-center rounded-full', featured && 'h-12 w-12 bg-gradient-to-br from-rose-400 to-primary text-primary-foreground shadow-lg')}><Icon className={cn('h-5 w-5', featured && 'h-6 w-6')} /></span><span>{label}</span></Link>; })}</div></nav></div>;
}
function Loading({ text }: { text: string }) { return <div className="flex min-h-screen items-center justify-center text-muted-foreground"><Loader2 className="mr-2 h-5 w-5 animate-spin" />{text}</div>; }

export function CustomerDashboardLegacy() { const user = useAuthStore((state) => state.user); const { data: bookings = [] } = useQuery({ queryKey: ['customer-bookings', 'upcoming'], queryFn: () => customerPortalService.getCustomerBookings({ upcoming: true }), }); const { data: services = [] } = useQuery({ queryKey: ['customer-services', 'summary'], queryFn: () => customerPortalService.getCustomerServices({ limit: 1 }) }); const { data: products = [] } = useQuery({ queryKey: ['customer-products', 'summary'], queryFn: () => customerPortalService.getCustomerProducts({ limit: 1 }) }); const booking = asList(bookings)[0]; return <Page title={`Welcome, ${user?.firstName || 'there'}`} subtitle="Your salon experience at a glance."><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"><SummaryCard icon={<Calendar />} title="Upcoming booking" value={booking ? `${booking.service?.name || 'Appointment'} · ${booking.bookingDate || booking.date || ''}` : 'None scheduled'} /><SummaryCard icon={<Calendar />} title="Total bookings" value={String(asList(bookings).length)} /><SummaryCard icon={<Scissors />} title="Available services" value={String(asList(services).length || services?.meta?.total || 0)} /><SummaryCard icon={<Package />} title="Available products" value={String(asList(products).length || products?.meta?.total || 0)} /></div><Card className="mt-6"><CardHeader><CardTitle>Current salon</CardTitle><CardDescription>Your selected salon and branch are applied to availability.</CardDescription></CardHeader><CardContent><p className="font-medium">{booking?.salon?.name || booking?.salonName || 'Your salon'}</p><p className="text-sm text-muted-foreground">{booking?.branch?.name || booking?.branchName || 'Branch selected by your account'}</p></CardContent></Card></Page>; }
type CustomerHomeLocation = { latitude: number; longitude: number };

const homeImage = (item: any) => item?.imageUrl || item?.image || item?.coverImageUrl || item?.coverImage || item?.bannerUrl || item?.thumbnailUrl;
const homeName = (item: any) => item?.name || item?.title || item?.salon?.name || item?.service?.name || '';
const homeRating = (item: any) => item?.rating ?? item?.averageRating ?? item?.salon?.rating;

/** The authenticated consumer landing page. Every card is driven by GET /customer/home. */
export function CustomerDashboard() {
  const user = useAuthStore((state) => state.user);
  const [location, setLocation] = useState<CustomerHomeLocation | null>(null);
  const [manualLocation, setManualLocation] = useState('');
  const [locationQuery, setLocationQuery] = useState('');
  const [locationError, setLocationError] = useState('');
  const home = useQuery({
    queryKey: ['customer-home', location?.latitude, location?.longitude, locationQuery],
    queryFn: () => customerPortalService.getCustomerHome({
      ...(location ? { latitude: location.latitude, longitude: location.longitude } : {}),
      ...(locationQuery ? { location: locationQuery } : {}),
    }),
  });
  const salonsFallback = useQuery({
    queryKey: ['customer-salons-fallback', location?.latitude, location?.longitude, locationQuery],
    queryFn: () => customerPortalService.getCustomerSalons(),
    enabled: home.isError,
  });
  const advertisements = useQuery({
    queryKey: ['customer-advertisements', location?.latitude, location?.longitude, locationQuery],
    queryFn: advertisementService.getPublicAdvertisements,
  });
  const mainCategories = useQuery({
    queryKey: ['customer-main-categories'],
    queryFn: () => mainCategoriesService.getCustomerHomeCategories(),
  });
  const data: any = home.data || {};
  const advertisementsData = asList(advertisements.data);
  const offers = asList(data.offers);
  const nearby = asList(data.nearbySalons || data.nearby || salonsFallback.data);
  const categories = asList(mainCategories.data);
  const stories = asList(data.stories);
  const trending = asList(data.trending || data.trendingSalons);
  const recommended = asList(data.recommendedSalons || data.recommendations);
  const posts = asList(data.latestPosts || data.posts);
  const useCurrentLocation = () => {
    setLocationError('');
    if (!navigator.geolocation) { setLocationError('Location is not available in this browser. Choose a location manually.'); return; }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => setLocation({ latitude: coords.latitude, longitude: coords.longitude }),
      () => setLocationError('Location permission was not granted. Choose a location manually to continue.'),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 300000 },
    );
  };
  const submitManualLocation = (event: React.FormEvent) => { event.preventDefault(); setLocationQuery(manualLocation.trim()); };
  if (home.isLoading) return <CustomerHomeSkeleton />;
  if (home.isError && salonsFallback.isLoading) return <CustomerHomeSkeleton />;
  if (home.isError && salonsFallback.isError) return <Page title="Home"><ErrorState error={home.error} /><Button className="mt-4" variant="outline" onClick={() => { void home.refetch(); void salonsFallback.refetch(); }}>Try again</Button></Page>;
  return <Page title={`Hello, ${user?.firstName || ''}`.replace(/, $/, '')} subtitle={data.location?.label || data.locationName || 'Discover salons, services, and inspiration near you.'}>
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center">
      <div className="flex flex-1 items-center gap-2 rounded-md border bg-card px-3 py-2 text-sm"><Search className="h-4 w-4 text-muted-foreground" /><span className="text-muted-foreground">Search is coming from your salon catalogue.</span></div>
      <Button variant="outline" onClick={useCurrentLocation}><MapPin className="h-4 w-4" />Use my current location</Button>
    </div>
    <form onSubmit={submitManualLocation} className="mb-6 flex gap-2"><Input value={manualLocation} onChange={(event) => setManualLocation(event.target.value)} placeholder="Choose location manually" /><Button type="submit" variant="outline">Update</Button></form>
    {locationError && <p className="mb-6 rounded-md bg-destructive/10 p-3 text-sm text-destructive">{locationError}</p>}
    {advertisements.isError ? <ModuleError message="Unable to load advertisements" onRetry={() => void advertisements.refetch()} /> : advertisements.isLoading ? <CustomerHomeSkeleton /> : <HomeSection title="Featured" items={advertisementsData} render={(item) => <AdvertisementCard advertisement={item} />} />}
    <HomeSection title="Offers" items={offers} render={(item) => <PromoCard item={item} />} />
    <CustomerCouponSection />
    <HomeSection title="Salons near you" items={nearby} render={(item) => <SalonPreview item={item} />} />
    {mainCategories.isLoading ? (
      <section className="mb-8"><h2 className="mb-3 text-lg font-semibold">Main Categories</h2><div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{Array.from({ length: 4 }, (_, index) => <div key={index} className="h-36 animate-pulse rounded-xl bg-muted" />)}</div></section>
    ) : mainCategories.isError ? (
      <ModuleError message="Unable to load main categories" onRetry={() => void mainCategories.refetch()} />
    ) : (
      <HomeSection title="Main Categories" action={<Link to="/customer/categories" className="text-sm font-medium text-primary hover:underline">View All</Link>} items={categories} render={(item) => (
        <Link to={`/customer/services?categoryId=${encodeURIComponent(item.id)}&category=${encodeURIComponent(item.slug || item.name)}`} className="block">
          <Card className="min-w-36 overflow-hidden transition-transform duration-200 hover:-translate-y-1">
            <CardContent className="p-0">
              {item.imageUrl ? <img src={item.imageUrl} alt={item.name} className="h-28 w-full object-cover" onError={(event) => { event.currentTarget.onerror = null; event.currentTarget.src = categoryFallbackImage }} /> : <img src={categoryFallbackImage} alt="" className="h-28 w-full object-cover" />}
              <div className="p-4"><p className="font-medium">{homeName(item)}</p>{item.description && <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{item.description}</p>}</div>
            </CardContent>
          </Card>
        </Link>
      )} />
    )}
    <HomeSection title="Active stories" items={stories} render={(item) => <PromoCard item={item} />} />
    <HomeSection title="Trending" items={trending} render={(item) => <SalonPreview item={item} />} />
    <HomeSection title="Recommended for you" items={recommended} render={(item) => <SalonPreview item={item} />} />
    <HomeSection title="Latest posts" items={posts} render={(item) => <PromoCard item={item} />} />
  </Page>;
}

function CustomerHomeSkeleton() { return <Page title="Home"><div className="space-y-6 animate-pulse"><div className="h-10 rounded bg-muted" /><div className="h-44 rounded-xl bg-muted" /><div className="grid gap-4 sm:grid-cols-3">{Array.from({ length: 3 }, (_, index) => <div key={index} className="h-40 rounded-xl bg-muted" />)}</div></div></Page>; }
function HomeSection({ title, action, items, render }: { title: string; action?: React.ReactNode; items: any[]; render: (item: any) => React.ReactNode }) { if (!items.length) return null; return <section className="mb-8"><div className="mb-3 flex items-center justify-between gap-3"><h2 className="text-lg font-semibold">{title}</h2>{action}</div><div className="flex gap-4 overflow-x-auto pb-2">{items.map((item, index) => <div key={item.id || item.slug || index} className="min-w-64">{render(item)}</div>)}</div></section>; }

export function CustomerCategories() {
  const categories = useQuery({
    queryKey: ['customer-main-categories-all'],
    queryFn: () => mainCategoriesService.getCustomerCategories(true),
  })
  const items = asList(categories.data)
  return <Page title="All Categories" subtitle="Explore all available main categories.">
    {categories.isLoading ? <Loading text="Loading categories..." /> : categories.isError ? <><ErrorState error={categories.error} /><RetryButton onRetry={() => void categories.refetch()} /></> : items.length ? (
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {items.map((item: any) => (
          <Link key={item.id} to={`/customer/services?categoryId=${encodeURIComponent(item.id)}&category=${encodeURIComponent(item.slug || item.name)}`} className="block">
            <Card className="h-full overflow-hidden transition-transform duration-200 hover:-translate-y-1">
              <CardContent className="p-0">
                <img src={item.imageUrl || categoryFallbackImage} alt={item.name} className="h-40 w-full object-cover" onError={(event) => { event.currentTarget.onerror = null; event.currentTarget.src = categoryFallbackImage }} />
                <div className="p-4"><p className="font-medium">{homeName(item)}</p>{item.description && <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{item.description}</p>}</div>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>
    ) : <EmptyState text="No categories are available yet." />}
  </Page>
}
function PromoCard({ item }: { item: any }) { const image = homeImage(item); return <Card className="overflow-hidden"><CardContent className="p-0">{image && <img src={image} alt="" className="h-36 w-full object-cover" />}<div className="p-4"><p className="font-medium">{homeName(item)}</p>{item.subtitle || item.description || item.caption ? <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{item.subtitle || item.description || item.caption}</p> : null}</div></CardContent></Card>; }
function SalonPreview({ item }: { item: any }) { const salon = item.salon || item; const image = homeImage(salon); const rating = homeRating(salon); return <Link to={`/customer/salons/${salon.id}`}><Card className="overflow-hidden"><CardContent className="p-0">{image && <img src={image} alt="" className="h-32 w-full object-cover" />}<div className="space-y-2 p-4"><p className="font-semibold">{homeName(salon)}</p><div className="flex flex-wrap gap-x-3 text-sm text-muted-foreground">{rating !== undefined && <span><Star className="mr-1 inline h-4 w-4 fill-current text-amber-500" />{rating}{salon.reviewCount !== undefined ? ` (${salon.reviewCount})` : ''}</span>}{salon.distance !== undefined && <span>{salon.distance}</span>}{salon.isOpen !== undefined && <span>{salon.isOpen ? 'Open' : 'Closed'}</span>}</div>{salon.categories?.length ? <p className="line-clamp-1 text-xs text-muted-foreground">{salon.categories.map((category: any) => category.name || category).join(' · ')}</p> : null}</div></CardContent></Card></Link>; }

export function CustomerDiscover() {
  const [tab, setTab] = useState<'for-you' | 'following' | 'nearby'>('for-you');
  const [currentTime] = useState(() => Date.now());
  const posts = useQuery({ queryKey: ['customer-discover', tab], queryFn: () => feedService.getPosts({ ...(tab === 'following' ? { following: true } : tab === 'nearby' ? { nearby: true } : {}) } as any) });
  const stories = useQuery({ queryKey: ['customer-discover-stories', tab], queryFn: () => feedService.getStories({ ...(tab === 'following' ? { following: true } : tab === 'nearby' ? { nearby: true } : {}) } as any) });
  return <Page title="Discover" subtitle="Fresh looks from salons and stylists."><div className="mb-5 grid grid-cols-3 rounded-lg bg-muted p-1">{([{ id: 'for-you', label: 'For You' }, { id: 'following', label: 'Following' }, { id: 'nearby', label: 'Nearby' }] as const).map((item) => <button key={item.id} onClick={() => setTab(item.id)} className={cn('rounded-md px-2 py-2 text-sm font-medium', tab === item.id ? 'bg-background text-primary shadow-sm' : 'text-muted-foreground')}>{item.label}</button>)}</div>{stories.isLoading || posts.isLoading ? <CustomerHomeSkeleton /> : stories.isError || posts.isError ? <><ErrorState error={stories.error || posts.error} /><Button className="mt-4" variant="outline" onClick={() => { void stories.refetch(); void posts.refetch(); }}>Try again</Button></> : <><HomeSection title="Stories" items={asList(stories.data).filter((story: any) => !story.expiresAt || new Date(story.expiresAt).getTime() > currentTime)} render={(story) => <button className="w-full text-left" onClick={() => void feedService.viewStory(story.id)}><PromoCard item={{ ...story, title: story.author?.name, imageUrl: story.media?.[0]?.url }} /></button>} /><section><h2 className="mb-3 text-lg font-semibold">Trending looks</h2><div className="space-y-4">{asList(posts.data).map((post: any) => <Card key={post.id} className="overflow-hidden"><CardContent className="p-0">{post.media?.[0]?.url && <img src={post.media[0].url} alt="" className="max-h-96 w-full object-cover" />}<div className="space-y-2 p-4"><p className="text-sm font-semibold">{post.author?.name}</p>{post.caption && <p className="text-sm text-muted-foreground">{post.caption}</p>}<div className="text-xs text-muted-foreground">{post.likeCount ?? 0} likes · {post.commentCount ?? 0} comments</div></div></CardContent></Card>)}</div>{!asList(posts.data).length && <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">No content is available for this view yet.</p>}</section></>}</Page>;
}

function SummaryCard({ icon, title, value }: { icon: React.ReactNode; title: string; value: string }) { return <Card><CardContent className="flex items-start gap-3 p-5"><span className="rounded-lg bg-primary/10 p-2 text-primary">{icon}</span><div><p className="text-xs text-muted-foreground">{title}</p><p className="mt-1 text-sm font-semibold">{value}</p></div></CardContent></Card>; }
function Page({ title, subtitle, children, showLanguageSelector = true }: { title: string; subtitle?: string; children: React.ReactNode; showLanguageSelector?: boolean }) { return <div className="p-4 md:p-8"><div className="mb-6 flex flex-wrap items-start justify-between gap-3"><div><h1 className="text-2xl font-bold">{title}</h1>{subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}</div>{showLanguageSelector && <LanguageSelector compact />}</div>{children}</div>; }

export function CustomerServices() { return <CustomerCatalog kind="services" />; }
export function CustomerProducts() { return <CustomerCatalog kind="products" />; }

export function CustomerSalonDetails() {
  const { id = '' } = useParams();
  const salon = useQuery({ queryKey: ['customer-salon', id], queryFn: () => customerSalonApi.get(id), enabled: Boolean(id) });
  const [reviewPage, setReviewPage] = useState(1);
  const [reviewRating, setReviewRating] = useState('');
  const [reviewServiceId, setReviewServiceId] = useState('');
  const reviews = useQuery({
    queryKey: ['public-salon-reviews', id, reviewPage, reviewRating, reviewServiceId],
    queryFn: ({ signal }) => reviewManagementService.getPublicSalonReviews(id, {
      page: reviewPage,
      limit: 10,
      ...(reviewRating ? { rating: Number(reviewRating) } : {}),
      ...(reviewServiceId ? { serviceId: reviewServiceId } : {}),
    }, signal),
    enabled: Boolean(id),
  });
  if (salon.isLoading) return <CustomerHomeSkeleton />;
  if (salon.isError) return <Page title="Salon unavailable"><ErrorState error={salon.error} /><RetryButton onRetry={() => void salon.refetch()} /></Page>;
  const salonPayload: any = salon.data || {};
  const item: any = salonPayload.salon || salonPayload;
  const reviewItems = reviews.data?.data || [];
  const reviewSummary = reviews.data?.summary;
  const serviceRatings = reviewSummary?.serviceRatings || [];
  const catalogServices: any[] = asList(salonPayload.services || item.services);
  const serviceRatingById = new Map(serviceRatings.map((service) => [service.serviceId, service]));
  const serviceItems = catalogServices.map((service) => {
    const summary = serviceRatingById.get(String(service.id));
    return {
      serviceId: String(service.id),
      serviceName: service.name || summary?.serviceName || 'Service',
      serviceImage: service.images?.[0]?.url || service.imageUrl || summary?.serviceImage || null,
      averageRating: summary?.averageRating ?? null,
      totalReviews: summary?.totalReviews ?? 0,
    };
  });
  const knownServiceIds = new Set(serviceItems.map((service) => service.serviceId));
  serviceItems.push(...serviceRatings.filter((service) => !knownServiceIds.has(service.serviceId)));
  const ratingDistribution = reviewSummary?.ratingDistribution || {};
  const totalSalonReviews = reviewSummary?.totalSalonReviews || 0;
  const maxSalonRatingCount = Math.max(1, ...[1, 2, 3, 4, 5].map((rating) => Number(ratingDistribution[rating]) || 0));
  return <Page title={item.name || 'Salon'} subtitle={item.address?.label || item.address || undefined}>
    {item.imageUrl || item.coverImageUrl || item.coverImage || item.logo ? <img src={item.imageUrl || item.coverImageUrl || item.coverImage || item.logo} alt={item.name || ''} className="mb-5 h-64 w-full rounded-xl object-cover" /> : null}
    <Card><CardContent className="space-y-3 p-5"><div className="flex flex-wrap gap-4 text-sm text-muted-foreground">{item.rating !== undefined && <span><Star className="mr-1 inline h-4 w-4 fill-current text-amber-500" />{item.rating}</span>}{item.reviewCount !== undefined && <span>{item.reviewCount} reviews</span>}{item.priceLevel && <span>{item.priceLevel}</span>}{item.isOpen !== undefined && <span>{item.isOpen ? 'Open now' : 'Closed'}</span>}</div>{item.description && <p className="text-sm text-muted-foreground">{item.description}</p>}</CardContent></Card>
    <CustomerCouponSection context={{ salonId: id }} salonName={item.name} />
    <section className="mt-6 space-y-4">
      <h2 className="text-lg font-semibold">Reviews</h2>
      <Card>
        <CardContent className="grid gap-5 p-5 md:grid-cols-[minmax(0,1fr)_minmax(260px,1fr)]">
          <div>
            <p className="text-sm font-medium text-muted-foreground">Salon rating</p>
            <p className="mt-2 flex items-center gap-2 text-3xl font-semibold">
              <Star className="h-6 w-6 fill-current text-amber-500" />
              {reviewSummary?.averageSalonRating == null ? '—' : Number(reviewSummary.averageSalonRating).toFixed(1)}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">{totalSalonReviews} salon reviews</p>
          </div>
          <div className="space-y-2" aria-label="Salon star distribution">
            {[5, 4, 3, 2, 1].map((stars) => {
              const count = Number(ratingDistribution[stars]) || 0;
              return <div key={stars} className="grid grid-cols-[48px_minmax(0,1fr)_32px] items-center gap-2 text-xs">
                <span>{stars} stars</span>
                <span className="h-2 overflow-hidden rounded-full bg-muted">
                  <span className="block h-full rounded-full bg-amber-500" style={{ width: `${Math.min(100, (count / maxSalonRatingCount) * 100)}%` }} />
                </span>
                <span className="text-right text-muted-foreground">{count}</span>
              </div>;
            })}
          </div>
        </CardContent>
      </Card>

      <div>
        <h3 className="mb-3 font-semibold">Service Reviews</h3>
        {serviceItems.length ? <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {serviceItems.map((service) => <Card key={service.serviceId} className="shadow-none">
            <CardContent className="flex items-center gap-3 p-4">
              {service.serviceImage
                ? <img src={service.serviceImage} alt="" className="h-14 w-14 rounded-md object-cover" />
                : <span className="flex h-14 w-14 items-center justify-center rounded-md bg-muted"><Scissors className="h-5 w-5 text-muted-foreground" /></span>}
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{service.serviceName}</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  <Star className="mr-1 inline h-3.5 w-3.5 fill-current text-amber-500" />
                  {service.averageRating == null ? '—' : Number(service.averageRating).toFixed(1)}
                  {' · '}{service.totalReviews} reviews
                </p>
                <Button type="button" size="sm" variant="link" className="h-auto p-0" onClick={() => { setReviewServiceId(service.serviceId); setReviewPage(1) }}>
                  View service reviews
                </Button>
              </div>
            </CardContent>
          </Card>)}
        </div> : <EmptyState text="No service reviews yet" />}
      </div>

      <Card>
        <CardContent className="space-y-4 p-4 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0 flex-1">
              <h3 className="font-semibold">{reviewServiceId ? 'Reviews for selected service' : 'Customer reviews'}</h3>
              <p className="text-sm text-muted-foreground">Salon and service ratings are calculated separately.</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="public-review-rating">Rating</Label>
                <Select value={reviewRating || 'all'} onValueChange={(value) => { setReviewRating(value === 'all' ? '' : value); setReviewPage(1) }}>
                  <SelectTrigger id="public-review-rating" className="w-full sm:w-36"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All reviews</SelectItem>
                    {[5, 4, 3, 2, 1].map((value) => <SelectItem key={value} value={String(value)}>{value} stars</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              {reviewServiceId && <Button type="button" variant="outline" onClick={() => { setReviewServiceId(''); setReviewPage(1) }}>Show all services</Button>}
            </div>
          </div>
          {reviews.isLoading ? <SkeletonRows /> : reviews.isError
            ? <ModuleError message="Unable to load reviews" onRetry={() => void reviews.refetch()} />
            : reviewItems.length
              ? <div className="space-y-3">{reviewItems.map((review) => {
                const service = review.service && typeof review.service === 'object' ? review.service : null;
                return <Card key={review.id} className="shadow-none"><CardContent className="p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline">{review.reviewType === 'SERVICE' ? 'Service review' : 'Salon review'}</Badge>
                      {service && <span className="text-sm text-muted-foreground">{String(service.name || 'Service')}</span>}
                    </div>
                    <span className="text-xs text-muted-foreground">{reviewDateLabel(review.createdAt)}</span>
                  </div>
                  <p className="mt-2 flex items-center gap-1 text-amber-500" aria-label={`${review.rating} out of 5 stars`}>
                    {Array.from({ length: 5 }, (_, index) => <Star key={index} className={`h-4 w-4 ${index < Number(review.rating) ? 'fill-current' : ''}`} />)}
                    <span className="ml-1 text-sm font-medium text-foreground">{review.rating}/5</span>
                  </p>
                  {review.reviewText && <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">{review.reviewText}</p>}
                </CardContent></Card>;
              })}</div>
              : <EmptyState text="No reviews match these filters yet" />}
          {reviews.data?.pagination && <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">{reviews.data.pagination.total} reviews</p>
            <PaginationControls page={reviewPage} pages={reviews.data.pagination.totalPages} setPage={setReviewPage} isFetching={reviews.isFetching} ariaLabel="Public review pages" />
          </div>}
        </CardContent>
      </Card>
    </section>
  </Page>;
}

export function CustomerAIStyle() {
  const query = useQuery({ queryKey: ['customer-ai-style'], queryFn: () => customerPortalService.getCustomerAIStyleStatus() });
  return <Page title="AI Style Finder" subtitle="Mirror Match">
    <Card>
      <CardContent className="space-y-4 p-6">
        <div className="flex h-56 items-center justify-center rounded-xl border border-dashed bg-muted/40 text-center">
          <div><Sparkles className="mx-auto mb-3 h-10 w-10 text-primary" /><p className="font-medium">Upload or take a photo</p><p className="mt-1 text-sm text-muted-foreground">Recommendations appear only after the style service analyzes your photo.</p></div>
        </div>
        {query.isLoading && <p className="text-sm text-muted-foreground">Checking AI Style availability...</p>}
        {query.isError && <ErrorState error={query.error} />}
        {!query.isLoading && !query.isError && query.data?.available !== true && <p className="rounded-md bg-muted p-3 text-sm text-muted-foreground">AI Style Finder is currently unavailable. Please try again later.</p>}
        {!query.isLoading && !query.isError && query.data?.available === true && <p className="text-sm text-muted-foreground">Photo analysis is ready.</p>}
      </CardContent>
    </Card>
  </Page>;
}

function CustomerCatalog({ kind }: { kind: 'services' | 'products' }) {
  const [searchParams] = useSearchParams();
  const categoryId = searchParams.get('categoryId') || undefined;
  const category = searchParams.get('category') || undefined;
  const [search, setSearch] = useState('');
  const query = useQuery({
    queryKey: [`customer-${kind}`, search, categoryId, category],
    queryFn: () => kind === 'services'
      ? customerPortalService.getCustomerServices({ search, ...(categoryId ? { categoryId } : {}), ...(category ? { category } : {}) })
      : customerPortalService.getCustomerProducts({ search }),
  });
  const items = asList(query.data);
  return <Page title={kind === 'services' ? 'Services' : 'Products'} subtitle={`Browse ${kind} available at your salon.`}><Input className="mb-5 max-w-md" placeholder={`Search ${kind}...`} value={search} onChange={(event) => setSearch(event.target.value)} />{query.isLoading ? <Loading text="Loading catalog..." /> : query.isError ? <ErrorState error={query.error} /> : items.length ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{items.map((item: any) => <Card key={item.id}><CardContent className="p-5">{item.imageUrl || item.image ? <img src={item.imageUrl || item.image} alt="" className="mb-4 h-36 w-full rounded-md object-cover" /> : <div className="mb-4 flex h-36 items-center justify-center rounded-md bg-muted text-muted-foreground">{kind === 'products' ? <Package /> : <Scissors />}</div>}<h2 className="font-semibold">{item.name}</h2><p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{item.description || 'No description available.'}</p><div className="mt-4 flex items-center justify-between text-sm"><span>{item.price || item.sellingPrice || item.basePrice ? `₹${item.price || item.sellingPrice || item.basePrice}` : ''}</span><Link className="text-primary hover:underline" to={`/customer/${kind}/${item.id}`}>View details <ChevronRight className="inline h-4 w-4" /></Link></div></CardContent></Card>)}</div> : <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">No services are available for this category yet.</div>}</Page>;
}

export function CustomerProductDetails({ kind = 'products' }: { kind?: 'products' | 'services' }) { const { id = '' } = useParams(); const query = useQuery({ queryKey: [`customer-${kind}`, id], queryFn: () => kind === 'products' ? customerPortalService.getCustomerProduct(id) : customerPortalService.getCustomerService(id) }); if (query.isLoading) return <Loading text="Loading details..." />; if (query.isError) return <Page title="Unable to load details"><ErrorState error={query.error} /></Page>; if (!query.data) return <Page title="Not found"><p>This item is no longer available.</p></Page>; const item = query.data; return <Page title={item.name} subtitle={item.brand || item.category?.name}><Card><CardContent className="grid gap-6 p-6 md:grid-cols-2"><div className="flex min-h-64 items-center justify-center rounded-lg bg-muted">{item.imageUrl || item.image ? <img src={item.imageUrl || item.image} alt={item.name} className="max-h-80 w-full object-contain" /> : kind === 'products' ? <Package className="h-16 w-16 text-muted-foreground" /> : <Scissors className="h-16 w-16 text-muted-foreground" />}</div><div><p className="text-muted-foreground">{item.description || 'No description available.'}</p><p className="mt-5 text-2xl font-bold">₹{item.price || item.sellingPrice || item.basePrice || 0}</p><p className="mt-2 text-sm">{item.isAvailable === false || item.stock === 0 ? 'Currently unavailable' : 'Available'}</p><p className="mt-5 text-sm text-muted-foreground">{item.salon?.name || item.salonName || ''} {item.branch?.name || item.branchName ? `· ${item.branch?.name || item.branchName}` : ''}</p></div></CardContent></Card></Page>; }

export function CustomerBookings() {
  const query = useQuery({
    queryKey: ['customer-bookings'],
    queryFn: () => customerPortalService.getCustomerBookings(),
  });
  const canCancel = useCustomerAuthorization().can('customer.bookings.cancel');
  const queryClient = useQueryClient();
  const [error, setError] = useState('');
  const cancel = async (id: string) => {
    try {
      await customerPortalService.cancelCustomerBooking(id);
      await queryClient.invalidateQueries({ queryKey: ['customer-bookings'] });
    } catch (err) {
      setError(errorMessage(err));
    }
  };
  const bookings = asList(query.data);

  return (
    <Page title="My bookings" subtitle="Only bookings belonging to your account are shown.">
      {query.isLoading ? <SkeletonRows /> : query.isError ? (
        <ModuleError message="Unable to load your bookings" onRetry={() => void query.refetch()} />
      ) : (
        <div className="space-y-4">
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {bookings.map((booking: any) => {
            const bookingStatus = booking.bookingStatus ?? booking.status;
            const normalizedStatus = String(bookingStatus || '').toUpperCase();
            const isCancelled = ['CANCELLED', 'CANCELED'].includes(normalizedStatus);
            return (
              <Card key={booking.id}>
                <CardContent className="p-5">
                  <div className="flex flex-col gap-3 md:flex-row md:items-center">
                    <Calendar className="h-5 w-5 text-primary" />
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{booking.service?.name || booking.serviceName || 'Appointment'}</p>
                      <p className="text-sm text-muted-foreground">
                        {booking.salon?.name || booking.salonName} · {booking.branch?.name || booking.branchName} · {booking.bookingDate || booking.date}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        <Clock className="mr-1 inline h-3 w-3" />{bookingStatus || '—'}
                      </p>
                    </div>
                    {canCancel && !['CANCELLED', 'COMPLETED', 'DONE'].includes(normalizedStatus) && (
                      <Button type="button" variant="outline" onClick={() => void cancel(booking.id)}>Cancel</Button>
                    )}
                  </div>
                  {!isCancelled && (
                    <CustomerReviewSubmission
                      bookingId={booking.id}
                      salonName={booking.salon?.name || booking.salonName}
                      salonImage={booking.salon?.image || booking.salon?.imageUrl}
                      bookingNumber={booking.bookingNumber}
                      bookingDate={booking.bookingDate || booking.date}
                      compact
                    />
                  )}
                </CardContent>
              </Card>
            );
          })}
          {bookings.length === 0 && <p className="py-8 text-center text-muted-foreground">No bookings found.</p>}
        </div>
      )}
    </Page>
  );
}

export function CustomerProfile() {
  const { t } = useLanguage();
  const profile = useQuery({ queryKey: ['customer-profile'], queryFn: customerProfileApi.get });
  const wallet = useQuery({ queryKey: ['customer-wallet'], queryFn: ({ signal }) => customerWalletApi.get(signal) });
  const walletTransactions = useQuery({ queryKey: ['customer-wallet-transactions'], queryFn: ({ signal }) => customerWalletApi.transactions(signal) });
  const addresses = useQuery({ queryKey: ['customer-addresses'], queryFn: customerProfileApi.addresses });
  const queryClient = useQueryClient();
  const updateUser = useAuthStore((state) => state.updateUser);
  const canUpdate = useCustomerAuthorization().can('customer.profile.update');
  const [form, setForm] = useState<Record<string, string>>({});
  const [address, setAddress] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('');
  const profileData: any = profile.data || {};
  const saveProfile = async (event: React.FormEvent) => { event.preventDefault(); try { const user = await customerProfileApi.update(form); updateUser(user as any); setMessage(t('customer.updated')); } catch (err) { setMessage(errorMessage(err)); } };
  const refreshAddresses = () => void queryClient.invalidateQueries({ queryKey: ['customer-addresses'] });
  const saveAddress = async (event: React.FormEvent) => { event.preventDefault(); try { if (address.id) await customerProfileApi.updateAddress(address.id, address); else await customerProfileApi.saveAddress(address); setAddress({}); refreshAddresses(); } catch (err) { setMessage(errorMessage(err)); } };
  const addressItems = asList(addresses.data);
  return <Page title={t('customer.my_profile')} subtitle={t('customer.description')} showLanguageSelector={false}>
    <LanguageSettings />
    {profile.isLoading ? <SkeletonRows /> : profile.isError ? <ModuleError message="Unable to load profile" onRetry={() => void profile.refetch()} /> : <Card><CardContent className="p-6"><form onSubmit={saveProfile} className="max-w-xl space-y-4"><Field label={t('customer.first_name')} value={form.firstName ?? profileData.firstName ?? ''} onChange={(value) => setForm({ ...form, firstName: value })} /><Field label={t('customer.last_name')} value={form.lastName ?? profileData.lastName ?? ''} onChange={(value) => setForm({ ...form, lastName: value })} /><Field label={t('customer.email')} value={form.email ?? profileData.email ?? ''} onChange={(value) => setForm({ ...form, email: value })} /><Field label={t('customer.phone')} value={form.phone ?? profileData.phone ?? ''} onChange={(value) => setForm({ ...form, phone: value })} />{message && <p className="text-sm text-muted-foreground">{message}</p>}{canUpdate && <Button>{t('customer.save_changes')}</Button>}</form></CardContent></Card>}
    <ProfileModule title="My Wallet" query={wallet} empty="Unable to load wallet" retry={() => void wallet.refetch()}>{(data) => {
      const transactionData = walletTransactions.data as any;
      const transactions = asList(transactionData?.transactions ?? transactionData).slice().sort((left: any, right: any) => {
        const leftTime = Date.parse(left?.createdAt || '');
        const rightTime = Date.parse(right?.createdAt || '');
        return (Number.isFinite(rightTime) ? rightTime : 0) - (Number.isFinite(leftTime) ? leftTime : 0);
      });
      return <>
        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Wallet balances">
          <Card><CardContent className="p-5"><p className="text-sm text-muted-foreground">Current Wallet Balance</p><p className="mt-2 text-2xl font-semibold tabular-nums">{formatWalletAmount(data?.balance ?? data?.zippCashBalance)}</p></CardContent></Card>
          <Card><CardContent className="p-5"><p className="text-sm text-muted-foreground">Available Balance</p><p className="mt-2 text-2xl font-semibold tabular-nums">{formatWalletAmount(data?.availableBalance ?? data?.balance ?? data?.zippCashBalance)}</p></CardContent></Card>
          <Card><CardContent className="p-5"><p className="text-sm text-muted-foreground">Total Credit</p><p className="mt-2 text-2xl font-semibold tabular-nums">{formatWalletAmount(data?.totalCredit)}</p></CardContent></Card>
          <Card><CardContent className="p-5"><p className="text-sm text-muted-foreground">Total Debit</p><p className="mt-2 text-2xl font-semibold tabular-nums">{formatWalletAmount(data?.totalDebit)}</p></CardContent></Card>
        </section>
        <section className="mt-5 space-y-3">
          <h3 className="text-base font-semibold">Recent Transactions</h3>
          {walletTransactions.isLoading ? <SkeletonRows /> : walletTransactions.isError
            ? <div><ErrorState error={walletTransactions.error} /><RetryButton onRetry={() => void walletTransactions.refetch()} /></div>
            : transactions.length
              ? <div className="overflow-x-auto rounded-lg border"><table className="w-full min-w-[760px] text-left text-sm">
                <thead className="bg-muted/60 text-xs uppercase text-muted-foreground"><tr><th className="p-3">Transaction ID</th><th className="p-3">Date and Time</th><th className="p-3">Description</th><th className="p-3">Transaction Type</th><th className="p-3">Credit / Debit</th><th className="p-3">Payment Method</th><th className="p-3">Status</th><th className="p-3">Amount</th><th className="p-3">Updated Balance</th></tr></thead>
                <tbody className="divide-y">{transactions.map((transaction: any, index: number) => <tr key={transaction?.id || transaction?.transactionReference || index}>
                  <td className="p-3 font-mono text-xs">{transaction?.transactionReference || transaction?.id || '—'}</td>
                  <td className="p-3">{typeof transaction?.createdAt === 'string' && Number.isFinite(Date.parse(transaction.createdAt)) ? new Date(transaction.createdAt).toLocaleString() : '—'}</td>
                  <td className="p-3">{walletRowDescription(transaction)}</td>
                  <td className="p-3">{walletRowText(transaction?.type)}</td>
                  <td className="p-3">{walletRowDirection(transaction?.type, transaction?.direction)}</td>
                  <td className="p-3">{walletRowText(transaction?.paymentMethod)}</td>
                  <td className="p-3">{walletRowText(transaction?.status)}</td>
                  <td className="p-3 font-medium tabular-nums">{formatWalletAmount(transaction?.amount)}</td>
                  <td className="p-3 font-medium tabular-nums">{formatWalletAmount(transaction?.balanceAfter)}</td>
                </tr>)}</tbody>
              </table></div>
              : <EmptyState text="No wallet transactions found." />}
        </section>
      </>;
    }}</ProfileModule>
    <section className="mt-6"><Card><CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between"><div><h2 className="font-semibold">Invite &amp; Earn</h2><p className="mt-1 text-sm text-muted-foreground">Share your referral code and track rewards from your account.</p></div><Button asChild><Link to="/customer/referrals"><Gift className="mr-2 h-4 w-4" />Open referrals</Link></Button></CardContent></Card></section>
    <CustomerCouponSection />
    <section className="mt-6"><h2 className="mb-3 text-lg font-semibold">Saved Addresses</h2>{addresses.isLoading ? <SkeletonRows /> : addresses.isError ? <ModuleError message="Unable to load saved addresses" onRetry={refreshAddresses} /> : <>{addressItems.length ? <div className="space-y-2">{addressItems.map((item: any) => <Card key={item.id}><CardContent className="flex items-center justify-between gap-3 p-4"><div><p className="font-medium">{item.label || item.addressLine || item.address || ''}</p><p className="text-sm text-muted-foreground">{item.city || ''} {item.isDefault ? '· Default' : ''}</p></div><div className="flex gap-2"><Button size="sm" variant="outline" onClick={() => setAddress(item)}>Edit</Button><Button size="sm" variant="outline" onClick={async () => { await customerProfileApi.deleteAddress(item.id); refreshAddresses(); }}>Delete</Button>{!item.isDefault && <Button size="sm" variant="outline" onClick={async () => { await customerProfileApi.setDefaultAddress(item.id); refreshAddresses(); }}>Set default</Button>}</div></CardContent></Card>)}</div> : <EmptyState text="No saved addresses" />}<form onSubmit={saveAddress} className="mt-4 space-y-3"><Field label="Address" value={address.addressLine || address.address || ''} onChange={(value) => setAddress({ ...address, addressLine: value })} required /><Field label="City" value={address.city || ''} onChange={(value) => setAddress({ ...address, city: value })} /><Button type="submit">{address.id ? 'Update address' : 'Add address'}</Button></form></>}</section>
  </Page>;
}

function ProfileModule({ title, query, empty, retry, children }: { title: string; query: any; empty: string; retry: () => void; children: (data: any) => React.ReactNode }) { const items = asList(query.data); return <section className="mt-6"><h2 className="mb-3 text-lg font-semibold">{title}</h2>{query.isLoading ? <SkeletonRows /> : query.isError ? <ModuleError message={empty} onRetry={retry} /> : (query.data && (items.length || typeof query.data === 'object' && Object.keys(query.data).length)) ? children(query.data) : <EmptyState text={empty} />}</section>; }
function SkeletonRows() { return <div className="space-y-2 animate-pulse"><div className="h-12 rounded bg-muted" /><div className="h-12 rounded bg-muted" /></div>; }
function EmptyState({ text }: { text: string }) { return <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">{text}</p>; }
function RetryButton({ onRetry }: { onRetry: () => void }) { return <Button className="mt-4" variant="outline" onClick={onRetry}>Retry</Button>; }
function ModuleError({ message, onRetry }: { message: string; onRetry: () => void }) { return <div><ErrorState error={new Error(message)} /><RetryButton onRetry={onRetry} /></div>; }
function ErrorState({ error }: { error: unknown }) { return <p className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">{errorMessage(error)}</p>; }
