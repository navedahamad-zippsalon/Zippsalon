import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, Gift, Loader2, RefreshCw, Share2, Users } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { customerReferralApi, type ReferralRecord } from '@/services/customerReferralApi';
import { useLanguage } from '@/i18n/useLanguage';
import { formatWalletAmount } from '@/utils/wallet-currency';

type RecordValue = Record<string, unknown>;

const recordOf = (value: unknown): RecordValue =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as RecordValue : {};

const listOf = (value: unknown): ReferralRecord[] => {
  if (Array.isArray(value)) return value.filter((row): row is ReferralRecord => Boolean(row) && typeof row === 'object');
  const record = recordOf(value);
  const rows = record.items ?? record.referrals ?? record.history ?? record.results ?? record.rows ?? record.data;
  return Array.isArray(rows)
    ? rows.filter((row): row is ReferralRecord => Boolean(row) && typeof row === 'object')
    : rows && typeof rows === 'object'
      ? listOf(rows)
      : [];
};

const firstValue = (record: RecordValue, ...keys: string[]) => {
  for (const key of keys) {
    const value = record[key];
    if (value !== null && value !== undefined && value !== '') return value;
  }
  return undefined;
};

const safeText = (value: unknown, fallback = '—') =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : fallback;

const currencyValue = (value: unknown) => formatWalletAmount(value);

const dateValue = (value: unknown, language: string) => {
  if (typeof value !== 'string' && typeof value !== 'number') return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(language === 'hi' ? 'hi-IN' : 'en-IN');
};

const responseStatus = (error: unknown) =>
  (error as { response?: { status?: number } } | null)?.response?.status;

const errorText = (error: unknown, t: ReturnType<typeof useLanguage>['t']) => {
  const response = (error as { response?: { status?: number; data?: RecordValue } } | null)?.response;
  const body = recordOf(response?.data);
  const nested = recordOf(body.error);
  const code = safeText(body.code ?? nested.code ?? body.errorCode, '').toUpperCase();
  const status = response?.status;
  const known: Record<string, string> = {
    REFERRAL_CAMPAIGN_INACTIVE: 'campaignInactive',
    CAMPAIGN_INACTIVE: 'campaignInactive',
    REFERRAL_CODE_INVALID: 'codeInvalid',
    INVALID_REFERRAL_CODE: 'codeInvalid',
    REFERRAL_CODE_ALREADY_USED: 'codeUsed',
    REFERRAL_ALREADY_USED: 'codeUsed',
    REFERRAL_SELF_USE_NOT_ALLOWED: 'selfReferral',
    SELF_REFERRAL_NOT_ALLOWED: 'selfReferral',
    REFERRAL_CODE_EXPIRED: 'codeExpired',
    REFERRAL_EXPIRED: 'codeExpired',
    REFERRAL_LIMIT_REACHED: 'limitReached',
    REFERRAL_LIMIT_EXCEEDED: 'limitReached',
  };
  if (known[code]) return t(`customerReferrals.errors.${known[code]}`);
  if (!response) {
    return t('customerReferrals.errors.network');
  }
  if (status === 401) return t('customerReferrals.errors.unauthorized');
  if (status === 403) return t('customerReferrals.errors.forbidden');
  if (status === 404) return t('customerReferrals.errors.notFound');
  if (status === 400) return t('customerReferrals.errors.badRequest');
  if (status === 409) return t('customerReferrals.errors.conflict');
  if (status && status >= 500) return t('customerReferrals.errors.server');
  return t('customerReferrals.errors.generic');
};

function StatusBadge({ status, t }: { status: unknown; t: ReturnType<typeof useLanguage>['t'] }) {
  const normalized = safeText(status, '').toUpperCase();
  const positive = /complete|success|credited|approved/i.test(normalized);
  const negative = /reject|expire|fail/i.test(normalized);
  const statusLabels: Record<string, string> = {
    PENDING: 'pending', QUALIFIED: 'qualified', REWARDED: 'rewarded', REJECTED: 'rejected',
    EXPIRED: 'expired', CANCELLED: 'cancelled', PAID: 'paid', COMPLETED: 'completed',
    FAILED: 'failed', REVERSED: 'reversed',
  };
  const labelKey = statusLabels[normalized];
  const label = labelKey ? t(`referralManagement.statuses.${labelKey}`) : t('referralManagement.unknown');
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${positive ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : negative ? 'bg-destructive/10 text-destructive' : 'bg-amber-500/10 text-amber-700 dark:text-amber-300'}`}>{label}</span>;
}

export default function CustomerReferrals() {
  const { t, language } = useLanguage();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [codeInput, setCodeInput] = useState('');
  const [validatedCode, setValidatedCode] = useState('');
  const pageSize = 10;

  const referral = useQuery({
    queryKey: ['customer-referral'],
    queryFn: ({ signal }) => customerReferralApi.get(signal),
    retry: 1,
  });
  const history = useQuery({
    queryKey: ['customer-referral-history', page, pageSize],
    queryFn: ({ signal }) => customerReferralApi.history({ page, limit: pageSize }, signal),
    retry: 1,
  });

  const generate = useMutation({
    mutationFn: customerReferralApi.generate,
    onSuccess: async (result) => {
      if (result.success === false) {
        toast.error(errorText({ response: { status: 409, data: result } }, t));
        return;
      }
      toast.success(t('customerReferrals.messages.codeReady'));
      await queryClient.invalidateQueries({ queryKey: ['customer-referral'] });
    },
    onError: (error) => toast.error(errorText(error, t)),
  });
  const validate = useMutation({
    mutationFn: customerReferralApi.validate,
    onSuccess: (result, code) => {
      if (result.valid === false || result.isValid === false || result.success === false) {
        setValidatedCode('');
        toast.error(t('customerReferrals.messages.invalidCode'));
        return;
      }
      setValidatedCode(code);
      toast.success(t('customerReferrals.messages.codeValid'));
    },
    onError: (error) => {
      setValidatedCode('');
      toast.error(errorText(error, t));
    },
  });
  const apply = useMutation({
    mutationFn: customerReferralApi.apply,
    onSuccess: async (result) => {
      if (result.success === false) {
        toast.error(errorText({ response: { status: 409, data: result } }, t));
        return;
      }
      toast.success(t('customerReferrals.messages.codeApplied'));
      setCodeInput('');
      setValidatedCode('');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['customer-referral'] }),
        queryClient.invalidateQueries({ queryKey: ['customer-referral-history'] }),
        queryClient.invalidateQueries({ queryKey: ['customer-wallet'] }),
        queryClient.invalidateQueries({ queryKey: ['customer-wallet-transactions'] }),
      ]);
    },
    onError: (error) => toast.error(errorText(error, t)),
  });

  const data = recordOf(referral.data);
  const campaign = recordOf(data.campaign);
  const code = safeText(firstValue(data, 'code', 'referralCode', 'referral_code'), '');
  const link = safeText(firstValue(data, 'referralUrl', 'referralLink', 'shareUrl', 'url'), '');
  const friendReward = firstValue(data, 'referredCustomerReward', 'friendReward', 'customerReward', 'newCustomerReward')
    ?? firstValue(campaign, 'referredCustomerReward', 'customerReward', 'newCustomerReward');
  const referrerReward = firstValue(data, 'referrerReward', 'myReward', 'rewardAmount')
    ?? firstValue(campaign, 'referrerReward');
  const rows = useMemo(() => listOf(history.data).sort((left, right) => {
    const leftDate = Date.parse(safeText(firstValue(left, 'createdAt', 'referredAt', 'date'), ''));
    const rightDate = Date.parse(safeText(firstValue(right, 'createdAt', 'referredAt', 'date'), ''));
    return (Number.isFinite(rightDate) ? rightDate : 0) - (Number.isFinite(leftDate) ? leftDate : 0);
  }), [history.data]);
  const historyMeta = recordOf(recordOf(history.data).meta ?? recordOf(history.data).pagination);
  const pageTotal = Number(historyMeta.totalPages ?? historyMeta.pages);
  const rowTotal = Number(historyMeta.total);
  const totalPages = Math.max(1, Number.isFinite(pageTotal) && pageTotal > 0
    ? pageTotal
    : Number.isFinite(rowTotal) && rowTotal > 0
      ? Math.ceil(rowTotal / pageSize)
      : 1);
  const totalReferrals = firstValue(data, 'totalInvitations', 'totalReferrals', 'invitationCount');
  const successfulReferrals = firstValue(data, 'totalSuccessfulReferrals', 'successfulReferrals', 'completedReferrals');
  const pendingReferrals = firstValue(data, 'pendingReferrals');
  const rewardsEarned = firstValue(data, 'totalRewardsEarned', 'earnedRewards');
  const rewardsCredited = firstValue(data, 'totalRewardsCredited', 'creditedRewards');
  const formattedFriendReward = currencyValue(friendReward);

  const copy = async (value: string, label: string) => {
    if (!value) {
      toast.error(t('customerReferrals.messages.codeMissing', { field: label.toLowerCase() }));
      return;
    }
    try {
      if (!navigator.clipboard?.writeText) throw new Error(t('customerReferrals.messages.clipboardMissing'));
      await navigator.clipboard.writeText(value);
      toast.success(t('customerReferrals.messages.copied', { label }));
    } catch {
      toast.error(t('customerReferrals.messages.clipboardUnavailable'));
    }
  };

  const shareText = t('customerReferrals.invite.shareMessage', {
    code,
    reward: formattedFriendReward,
    link,
  });

  const shareNative = async () => {
    if (!code || !link) {
      toast.error(t('customerReferrals.messages.shareRequirements'));
      return;
    }
    if (!navigator.share) {
      toast.error(t('customerReferrals.messages.nativeShareUnavailable'));
      return;
    }
    try {
      await navigator.share({ title: t('customerReferrals.invite.nativeTitle'), text: shareText, url: link });
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return;
      toast.error(t('customerReferrals.messages.shareFailed'));
    }
  };

  const shareWhatsApp = () => {
    if (!code || !link) {
      toast.error(t('customerReferrals.messages.shareRequirements'));
      return;
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(shareText)}`, '_blank', 'noopener,noreferrer');
  };

  const applyReferralCode = (event: React.FormEvent) => {
    event.preventDefault();
    const normalized = codeInput.trim();
    if (!normalized) {
      toast.error(t('customerReferrals.messages.enterCode'));
      return;
    }
    if (validatedCode === normalized) {
      apply.mutate(normalized);
      return;
    }
    validate.mutate(normalized);
  };

  const eligibilityLabels: Record<string, string> = {
    REGISTRATION_OTP: 'registrationOtp',
    FIRST_BOOKING: 'firstBooking',
    FIRST_COMPLETED_PAID_BOOKING: 'firstCompletedBooking',
  };
  const eligibilityKey = eligibilityLabels[safeText(data.eligibilityCondition, '').toUpperCase()];

  return <div className="space-y-6 p-4 md:p-8">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold">{t('customerReferrals.title')}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t('customerReferrals.subtitle')}</p>
      </div>
      <Button variant="outline" onClick={() => { void referral.refetch(); void history.refetch(); }} disabled={referral.isFetching || history.isFetching}>
        <RefreshCw className={`mr-2 h-4 w-4 ${referral.isFetching || history.isFetching ? 'animate-spin' : ''}`} />{t('customerReferrals.refresh')}
      </Button>
    </header>

    {referral.isLoading ? <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" role="status" aria-label={t('customerReferrals.loadingSummary')}>{Array.from({ length: 4 }, (_, index) => <div key={index} className="h-28 animate-pulse rounded-xl bg-muted" />)}</div>
      : referral.isError ? <Card><CardContent className="space-y-3 p-5"><p role="alert" className="text-sm text-destructive">{errorText(referral.error, t)}</p><div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => void referral.refetch()}>{t('referralManagement.retry')}</Button>{responseStatus(referral.error) === 404 && <Button onClick={() => generate.mutate()} disabled={generate.isPending}>{generate.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{t('customerReferrals.invite.generate')}</Button>}</div></CardContent></Card>
        : <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard title={t('customerReferrals.metrics.invitations')} value={safeText(totalReferrals)} icon={<Users className="h-5 w-5" />} />
          <MetricCard title={t('customerReferrals.metrics.successful')} value={safeText(successfulReferrals)} icon={<Check className="h-5 w-5" />} />
          <MetricCard title={t('customerReferrals.metrics.pending')} value={safeText(pendingReferrals)} icon={<RefreshCw className="h-5 w-5" />} />
          <MetricCard title={t('customerReferrals.metrics.credited')} value={currencyValue(rewardsCredited)} icon={<Gift className="h-5 w-5" />} />
        </div>}

    {!referral.isError && !referral.isLoading && <div className="grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
      <Card className="overflow-hidden border-primary/20">
        <CardHeader className="bg-gradient-to-br from-primary/10 via-background to-background">
          <CardTitle>{t('customerReferrals.invite.title')}</CardTitle>
          <CardDescription>{t('customerReferrals.invite.description')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5 p-5">
          {code ? <div className="rounded-xl border bg-muted/30 p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{t('customerReferrals.invite.code')}</p>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
              <p className="break-all font-mono text-xl font-bold tracking-wider">{code}</p>
              <Button size="sm" variant="outline" onClick={() => void copy(code, t('customerReferrals.invite.code'))}><Copy className="mr-2 h-4 w-4" />{t('customerReferrals.invite.copyCode')}</Button>
            </div>
          </div> : <div className="rounded-xl border border-dashed p-4">
            <p className="text-sm text-muted-foreground">{t('customerReferrals.invite.missingCode')}</p>
            <Button className="mt-3" onClick={() => generate.mutate()} disabled={generate.isPending}>
              {generate.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Gift className="mr-2 h-4 w-4" />}
              {generate.isPending ? t('customerReferrals.invite.generating') : t('customerReferrals.invite.generate')}
            </Button>
          </div>}
          {link && <div className="space-y-2"><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{t('customerReferrals.invite.link')}</p><div className="flex flex-col gap-2 sm:flex-row"><Input readOnly value={link} aria-label={t('customerReferrals.invite.link')} /><Button variant="outline" onClick={() => void copy(link, t('customerReferrals.invite.link'))}><Copy className="mr-2 h-4 w-4" />{t('customerReferrals.invite.copyLink')}</Button></div></div>}
          <div className="grid gap-3 sm:grid-cols-2">
            <RewardCard label={t('customerReferrals.invite.friendReward')} amount={friendReward} />
            <RewardCard label={t('customerReferrals.invite.yourReward')} amount={referrerReward} />
          </div>
          {Boolean(data.eligibilityCondition) && <p className="text-sm text-muted-foreground">{t('customerReferrals.invite.eligibility')}: {eligibilityKey ? t(`referralManagement.eligibility.${eligibilityKey}`) : t('referralManagement.unknown')}</p>}
          <div className="flex flex-wrap gap-2">
            <Button onClick={shareWhatsApp} disabled={!code || !link}>{t('customerReferrals.invite.whatsApp')}</Button>
            <Button variant="outline" onClick={() => void shareNative()} disabled={!code || !link}><Share2 className="mr-2 h-4 w-4" />{t('customerReferrals.invite.share')}</Button>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>{t('customerReferrals.rewards.title')}</CardTitle><CardDescription>{t('customerReferrals.rewards.description')}</CardDescription></CardHeader>
        <CardContent className="space-y-4">
          <RewardSummary label={t('customerReferrals.rewards.earned')} value={currencyValue(rewardsEarned)} />
          <RewardSummary label={t('customerReferrals.rewards.credited')} value={currencyValue(rewardsCredited)} />
          <div className="rounded-lg bg-muted/50 p-3 text-xs text-muted-foreground">{t('customerReferrals.rewards.backendNote')}</div>
        </CardContent>
      </Card>
    </div>}

    <Card>
      <CardHeader><CardTitle>{t('customerReferrals.apply.title')}</CardTitle><CardDescription>{t('customerReferrals.apply.description')}</CardDescription></CardHeader>
      <CardContent>
        <form onSubmit={applyReferralCode} className="flex flex-col gap-2 sm:flex-row">
          <Input value={codeInput} onChange={(event) => { setCodeInput(event.target.value); setValidatedCode(''); }} placeholder={t('customerReferrals.apply.placeholder')} aria-label={t('customerReferrals.apply.placeholder')} />
          <Button type="submit" disabled={!codeInput.trim() || validate.isPending || apply.isPending}>
            {validate.isPending || apply.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            {validatedCode === codeInput.trim() ? t('customerReferrals.apply.apply') : t('customerReferrals.apply.validate')}
          </Button>
        </form>
        {validatedCode && <p className="mt-2 text-sm text-emerald-700 dark:text-emerald-300">{t('customerReferrals.apply.verified')}</p>}
      </CardContent>
    </Card>

    <Card>
      <CardHeader><CardTitle>{t('customerReferrals.history.title')}</CardTitle><CardDescription>{t('customerReferrals.history.description')}</CardDescription></CardHeader>
      <CardContent>
        {history.isLoading ? <div className="space-y-2" role="status" aria-label={t('customerReferrals.loadingHistory')}>{Array.from({ length: 3 }, (_, index) => <div key={index} className="h-12 animate-pulse rounded bg-muted" />)}</div>
          : history.isError ? <div className="space-y-3"><p role="alert" className="text-sm text-destructive">{errorText(history.error, t)}</p><Button variant="outline" onClick={() => void history.refetch()}>{t('referralManagement.retry')}</Button></div>
            : rows.length ? <>
              <div className="overflow-x-auto rounded-lg border"><table className="w-full min-w-[640px] text-left text-sm">
                <thead className="bg-muted/60 text-xs uppercase text-muted-foreground"><tr><th className="p-3">{t('customerReferrals.history.referral')}</th><th className="p-3">{t('customerReferrals.history.date')}</th><th className="p-3">{t('customerReferrals.history.status')}</th><th className="p-3">{t('customerReferrals.history.reward')}</th><th className="p-3">{t('customerReferrals.history.rewardStatus')}</th></tr></thead>
                <tbody className="divide-y">{rows.map((row, index) => {
                  const role = safeText(row.role, '').toUpperCase();
                  const person = recordOf(role === 'REFERRER' ? row.referredCustomer : row.referredBy);
                  const personName = [person.firstName, person.lastName].filter((part) => typeof part === 'string').join(' ');
                  const reward = role === 'REFERRER'
                    ? firstValue(row, 'referrerRewardAmount', 'rewardAmount', 'reward')
                    : firstValue(row, 'referredCustomerRewardAmount', 'rewardAmount', 'reward');
                  return <tr key={safeText(row.id, `${page}-${index}`)}>
                  <td className="p-3">{safeText(personName || firstValue(row, 'referredCustomerName', 'customerName', 'name', 'referralCode'))}</td>
                  <td className="p-3">{dateValue(firstValue(row, 'referralDate', 'createdAt', 'referredAt', 'date'), language)}</td>
                  <td className="p-3"><StatusBadge status={firstValue(row, 'status', 'referralStatus')} t={t} /></td>
                  <td className="p-3 font-medium tabular-nums">{currencyValue(reward)}</td>
                  <td className="p-3"><StatusBadge status={firstValue(row, 'rewardStatus', 'creditStatus')} t={t} /></td>
                </tr>;
                })}</tbody>
              </table></div>
              <div className="mt-4 flex items-center justify-between gap-3 text-sm"><span className="text-muted-foreground">{t('referralManagement.pageOf', { page, pages: totalPages })}</span><div className="flex gap-2"><Button variant="outline" size="sm" disabled={page <= 1 || history.isFetching} onClick={() => setPage((value) => value - 1)}>{t('referralManagement.previous')}</Button><Button variant="outline" size="sm" disabled={page >= totalPages || history.isFetching} onClick={() => setPage((value) => value + 1)}>{t('referralManagement.next')}</Button></div></div>
            </> : <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">{t('customerReferrals.history.empty')}</p>}
      </CardContent>
    </Card>
  </div>;
}

function MetricCard({ title, value, icon }: { title: string; value: string; icon: React.ReactNode }) {
  return <Card><CardContent className="flex items-start gap-3 p-5"><span className="rounded-lg bg-primary/10 p-2 text-primary">{icon}</span><div><p className="text-xs text-muted-foreground">{title}</p><p className="mt-1 text-lg font-semibold tabular-nums">{value}</p></div></CardContent></Card>;
}

function RewardCard({ label, amount }: { label: string; amount: unknown }) {
  return <div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 text-lg font-semibold tabular-nums">{currencyValue(amount)}</p></div>;
}

function RewardSummary({ label, value }: { label: string; value: string }) {
  return <div className="flex items-center justify-between gap-3 border-b pb-3 last:border-0"><span className="text-sm text-muted-foreground">{label}</span><span className="font-semibold tabular-nums">{value}</span></div>;
}
