import { useRef, useState, type FormEvent } from 'react';
import { useLocation, useNavigate, useSearchParams, Navigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowDownLeft, ArrowUpRight, BadgeCheck, ChartNoAxesCombined, Clock3, Download,
  Eye, Gift, Loader2, Pencil, Plus, Search, Settings2, Users, Wallet, XCircle,
  type LucideIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import { usePermissionContext } from '@/components/PermissionGuard';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useLanguage } from '@/i18n/useLanguage';
import { formatWalletAmount } from '@/utils/wallet-currency';
import { referralAdminApi, type ReferralAdminParams, type ReferralCampaignPayload } from '@/services/referralAdminApi';

type DataRecord = Record<string, unknown>;
type ReferralSection = 'dashboard' | 'referrals' | 'campaigns' | 'customers' | 'wallets' | 'redemptions' | 'settings' | 'reports';
type CampaignForm = {
  name: string;
  description: string;
  referredCustomerRewardAmount: string;
  referrerRewardAmount: string;
  startAt: string;
  endAt: string;
  eligibilityCondition: string;
  minimumQualifyingAmount: string;
  maximumReferralsPerCustomer: string;
  maximumRewardBudget: string;
  perCustomerRewardLimit: string;
  termsAndConditions: string;
};
type WalletAdjustment = { direction: 'CREDIT' | 'DEBIT'; amount: string; reason: string; adminRemarks: string; referenceId: string };

const emptyCampaign: CampaignForm = {
  name: '',
  description: '',
  referredCustomerRewardAmount: '',
  referrerRewardAmount: '',
  startAt: '',
  endAt: '',
  eligibilityCondition: 'REGISTRATION_OTP',
  minimumQualifyingAmount: '0',
  maximumReferralsPerCustomer: '',
  maximumRewardBudget: '',
  perCustomerRewardLimit: '',
  termsAndConditions: '',
};

const emptyAdjustment: WalletAdjustment = {
  direction: 'CREDIT',
  amount: '',
  reason: '',
  adminRemarks: '',
  referenceId: '',
};

const objectOf = (value: unknown): DataRecord =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as DataRecord : {};

const arrayOf = (value: unknown): DataRecord[] => {
  if (Array.isArray(value)) return value.filter((item): item is DataRecord => Boolean(item) && typeof item === 'object');
  const record = objectOf(value);
  const items = record.items ?? record.rows ?? record.results ?? record.data;
  return Array.isArray(items) ? arrayOf(items) : [];
};

const stringValue = (value: unknown, fallback = '') =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : fallback;

const numberValue = (value: unknown) => {
  const parsed = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : 0;
  return Number.isFinite(parsed) ? parsed : 0;
};

const fullName = (value: unknown) => {
  const person = objectOf(value);
  const name = [person.firstName, person.lastName].filter((part) => typeof part === 'string' && part.trim()).join(' ');
  return name || stringValue(person.name, '—');
};

const paginationOf = (value: unknown) => {
  const record = objectOf(value);
  const pagination = objectOf(record.pagination ?? record.meta);
  return {
    page: Math.max(1, numberValue(pagination.page) || 1),
    pages: Math.max(1, numberValue(pagination.pages ?? pagination.totalPages) || 1),
    total: Math.max(0, numberValue(pagination.total)),
  };
};

const dateInputValue = (value: unknown) => {
  if (typeof value !== 'string' && typeof value !== 'number') return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
};

const statusKey: Record<string, string> = {
  PENDING: 'pending',
  QUALIFIED: 'qualified',
  REWARDED: 'rewarded',
  REJECTED: 'rejected',
  EXPIRED: 'expired',
  CANCELLED: 'cancelled',
  PAID: 'paid',
  COMPLETED: 'completed',
  FAILED: 'failed',
  REVERSED: 'reversed',
  ACTIVE: 'active',
  INACTIVE: 'inactive',
  SCHEDULED: 'scheduled',
  DELETED: 'deleted',
  OPEN: 'open',
  NOT_INITIALIZED: 'notInitialized',
};

function statusText(value: unknown, t: ReturnType<typeof useLanguage>['t']) {
  const status = stringValue(value, 'UNKNOWN').toUpperCase();
  const key = statusKey[status];
  return key ? t(`referralManagement.statuses.${key}`) : stringValue(value, t('referralManagement.unknown'));
}

function transactionTypeText(value: unknown, t: ReturnType<typeof useLanguage>['t']) {
  const keys: Record<string, string> = {
    CREDIT: 'credit',
    DEBIT: 'debit',
    REFUND: 'refund',
    REFERRAL_REWARD: 'referralReward',
    PROMOTIONAL_REWARD: 'promotionalReward',
    BOOKING_ADJUSTMENT: 'bookingAdjustment',
  };
  const key = keys[stringValue(value).toUpperCase()];
  return key ? t(`referralManagement.transactionTypes.${key}`) : stringValue(value, t('referralManagement.unknown'));
}

function paymentMethodText(value: unknown, t: ReturnType<typeof useLanguage>['t']) {
  const keys: Record<string, string> = {
    CASH: 'cash',
    UPI: 'upi',
    GOOGLE_PAY: 'googlePay',
    PHONEPE: 'phonePe',
    PAYTM: 'paytm',
    AMAZON_PAY: 'amazonPay',
    CARD: 'card',
    BANK_TRANSFER: 'bankTransfer',
    OTHER: 'other',
    RAZORPAY: 'razorpay',
    WALLET: 'wallet',
  };
  const key = keys[stringValue(value).toUpperCase()];
  return key ? t(`referralManagement.paymentMethods.${key}`) : stringValue(value, '—');
}

function eligibilityText(value: unknown, t: ReturnType<typeof useLanguage>['t']) {
  const keys: Record<string, string> = {
    REGISTRATION_OTP: 'registrationOtp',
    FIRST_BOOKING: 'firstBooking',
    FIRST_COMPLETED_PAID_BOOKING: 'firstCompletedBooking',
  };
  const key = keys[stringValue(value).toUpperCase()];
  return key ? t(`referralManagement.eligibility.${key}`) : stringValue(value, '—');
}

function errorText(error: unknown, t: ReturnType<typeof useLanguage>['t']) {
  const response = (error as { response?: { status?: number; data?: unknown } } | null)?.response;
  const status = response?.status;
  const body = objectOf(response?.data);
  const nested = objectOf(body.error);
  const message = stringValue(body.message ?? nested.message).trim();
  if (status === 401) return t('referralManagement.errors.unauthorized');
  if (status === 403) return t('referralManagement.errors.forbidden');
  if (status === 404) return t('referralManagement.errors.notFound');
  if (status === 409) return message && !/stack|prisma|internal server/i.test(message) ? message : t('referralManagement.errors.conflict');
  if (status === 400 && message && !/stack|prisma|internal server/i.test(message)) return message;
  if (status && status >= 500) return t('referralManagement.errors.server');
  if (!response) {
    const raw = error instanceof Error ? error.message : '';
    if (raw && !/network error|timeout|axios/i.test(raw)) return raw;
    return t('referralManagement.errors.network');
  }
  return message && !/stack|prisma|internal server/i.test(message)
    ? message
    : t('referralManagement.errors.generic');
}

function dateText(value: unknown, language: string) {
  if (typeof value !== 'string' && typeof value !== 'number' && !(value instanceof Date)) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  const locale = language === 'hi' ? 'hi-IN' : 'en-IN';
  return date.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
}

function StatusBadge({ value, t }: { value: unknown; t: ReturnType<typeof useLanguage>['t'] }) {
  const status = stringValue(value, 'UNKNOWN').toUpperCase();
  const positive = ['ACTIVE', 'COMPLETED', 'REWARDED', 'PAID', 'OPEN'].includes(status);
  const negative = ['INACTIVE', 'REJECTED', 'CANCELLED', 'EXPIRED', 'FAILED', 'REVERSED'].includes(status);
  return (
    <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${
      positive ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
        : negative ? 'bg-muted text-muted-foreground'
          : 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
    }`}>
      {statusText(status, t)}
    </span>
  );
}

function ErrorState({ error, retry, t }: { error: unknown; retry: () => void; t: ReturnType<typeof useLanguage>['t'] }) {
  return (
    <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-6 text-center">
      <XCircle className="mx-auto mb-2 h-6 w-6 text-destructive" />
      <h3 className="font-semibold">{t('referralManagement.errorTitle')}</h3>
      <p className="mt-1 text-sm text-muted-foreground">{errorText(error, t)}</p>
      <p className="mt-1 text-xs text-muted-foreground">{t('referralManagement.errorDescription')}</p>
      <Button className="mt-4" variant="outline" onClick={retry}>{t('referralManagement.retry')}</Button>
    </div>
  );
}

function TableSkeleton({ columns = 6 }: { columns?: number }) {
  const { t } = useLanguage();
  return (
    <div role="status" aria-label={t('referralManagement.loadingRecords')} className="space-y-3 p-4">
      {Array.from({ length: 5 }, (_, row) => (
        <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${columns}, minmax(5rem, 1fr))` }} key={row}>
          {Array.from({ length: columns }, (_, column) => <div key={column} className="h-8 animate-pulse rounded bg-muted" />)}
        </div>
      ))}
    </div>
  );
}

function Pager({ page, pages, total, onPage, t }: {
  page: number; pages: number; total: number; onPage: (page: number) => void; t: ReturnType<typeof useLanguage>['t'];
}) {
  if (pages <= 1) return <p className="text-xs text-muted-foreground">{total}</p>;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3">
      <span className="text-sm text-muted-foreground">{t('referralManagement.pageOf', { page, pages })} · {total}</span>
      <div className="flex gap-2">
        <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => onPage(page - 1)}>{t('referralManagement.previous')}</Button>
        <Button size="sm" variant="outline" disabled={page >= pages} onClick={() => onPage(page + 1)}>{t('referralManagement.next')}</Button>
      </div>
    </div>
  );
}

function DataTable({ children, minWidth = 'min-w-[850px]' }: { children: React.ReactNode; minWidth?: string }) {
  return <div className="overflow-x-auto"><table className={`w-full ${minWidth} text-left text-sm`}>{children}</table></div>;
}

function TableHead({ labels }: { labels: string[] }) {
  return <thead className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground"><tr>{labels.map((label, index) => <th key={`${label}-${index}`} className="px-4 py-3 font-medium">{label}</th>)}</tr></thead>;
}

function MetricCard({ label, value, icon: Icon, monetary = false }: {
  label: string; value: unknown; icon: LucideIcon; monetary?: boolean;
}) {
  return (
    <Card>
      <CardContent className="flex items-start justify-between gap-4 p-5">
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground">{label}</p>
          <p className="mt-2 truncate text-2xl font-semibold tracking-tight">{monetary ? formatWalletAmount(value) : numberValue(value).toLocaleString()}</p>
        </div>
        <div className="rounded-lg bg-primary/10 p-2.5 text-primary"><Icon className="h-5 w-5" /></div>
      </CardContent>
    </Card>
  );
}

function BarChart({ title, labels, values, formatValue }: {
  title: string; labels: string[]; values: number[]; formatValue?: (value: number) => string;
}) {
  const maximum = Math.max(1, ...values);
  if (!values.length) return <Card><CardHeader><CardTitle className="text-base">{title}</CardTitle></CardHeader><CardContent className="text-sm text-muted-foreground">—</CardContent></Card>;
  return (
    <Card>
      <CardHeader><CardTitle className="text-base">{title}</CardTitle></CardHeader>
      <CardContent>
        <div role="img" aria-label={title} className="flex h-48 items-end gap-2 overflow-x-auto border-b pb-2">
          {values.map((value, index) => (
            <div key={`${labels[index]}-${index}`} title={`${labels[index]}: ${formatValue ? formatValue(value) : value}`} className="flex h-full min-w-8 flex-1 flex-col items-center justify-end gap-1">
              <span className="max-w-16 truncate text-[10px] text-muted-foreground">{formatValue ? formatValue(value) : value}</span>
              <div className="w-full rounded-t bg-primary/75" style={{ height: `${Math.max(3, (value / maximum) * 70)}%` }} />
              <span className="max-w-16 truncate text-[10px] text-muted-foreground">{labels[index]}</span>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

function PageTitle({ title, subtitle, icon: Icon = ChartNoAxesCombined }: { title: string; subtitle?: string; icon?: LucideIcon }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 rounded-lg bg-primary/10 p-2.5 text-primary"><Icon className="h-5 w-5" /></span>
        <div><h1 className="text-2xl font-semibold tracking-tight">{title}</h1>{subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}</div>
      </div>
    </div>
  );
}

function useCampaignList(enabled: boolean, page = 1, limit = 100) {
  return useQuery({
    queryKey: ['admin-referral-management', 'campaigns', page, limit],
    queryFn: ({ signal }) => referralAdminApi.campaigns({ page, limit }, signal),
    enabled,
    staleTime: 30_000,
    retry: 1,
  });
}

function DashboardPage({ reports = false }: { reports?: boolean }) {
  const { t } = useLanguage();
  const { hasPermission } = usePermissionContext();
  const canView = hasPermission('referral.view');
  const campaignsQuery = useCampaignList(canView);
  const reportQuery = useQuery({
    queryKey: ['admin-referral-management', reports ? 'reports' : 'summary'],
    queryFn: ({ signal }) => reports ? referralAdminApi.reports({}, signal) : referralAdminApi.summary({}, signal),
    retry: 1,
  });
  const summary = objectOf(reportQuery.data);
  const campaignItems = arrayOf(campaignsQuery.data);
  const monthly = arrayOf(summary.monthlyReferrals);
  const byCampaign = arrayOf(summary.byCampaign);
  const campaignEntries = new Map<string, { name: string; count: number }>();
  byCampaign.forEach((row) => {
    const id = stringValue(row.campaignId, stringValue(row.campaignName));
    const current = campaignEntries.get(id) ?? { name: stringValue(row.campaignName, '—'), count: 0 };
    current.count += numberValue(row.count);
    campaignEntries.set(id, current);
  });
  const campaignRollup = [...campaignEntries.values()].slice(0, 8);
  const referrers = arrayOf(summary.topReferringCustomers ?? summary.referrerBreakdown).slice(0, 8);
  const referralTotal = numberValue(summary.totalReferrals);
  const successful = numberValue(summary.successfulReferrals);
  const conversionRate = referralTotal ? Math.round((successful / referralTotal) * 100) : 0;
  const activeCampaignCount = campaignItems.filter((campaign) => campaign.isActive === true || campaign.status === 'ACTIVE').length;
  const loading = reportQuery.isLoading || (!reports && campaignsQuery.isLoading);
  const errorQuery = reportQuery.isError ? reportQuery : campaignsQuery.isError && !reports ? campaignsQuery : null;
  if (loading) return <div className="space-y-4"><div className="h-10 w-64 animate-pulse rounded bg-muted" /><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{Array.from({ length: 8 }, (_, index) => <div key={index} className="h-28 animate-pulse rounded-xl bg-muted" />)}</div></div>;
  if (errorQuery) return <ErrorState error={errorQuery.error} retry={() => void errorQuery.refetch()} t={t} />;

  const cards = reports
    ? [
      [t('referralManagement.reports.totalRewards'), summary.totalWalletRewardsCredited, Gift, true],
      [t('referralManagement.reports.pendingRewards'), summary.pendingRewardAmount, Clock3, true],
      [t('referralManagement.reports.redemptions'), summary.totalWalletRedemptionAmount, Wallet, true],
      [t('referralManagement.reports.participatingCustomers'), summary.totalParticipatingCustomers, Users, false],
    ] as const
    : [
      [t('referralManagement.dashboard.totalReferrals'), summary.totalReferrals, Users, false],
      [t('referralManagement.dashboard.successfulReferrals'), summary.successfulReferrals, BadgeCheck, false],
      [t('referralManagement.dashboard.pendingReferrals'), summary.pendingReferrals, Clock3, false],
      [t('referralManagement.dashboard.rejectedReferrals'), summary.rejectedReferrals, XCircle, false],
      [t('referralManagement.dashboard.rewardsCredited'), summary.totalWalletRewardsCredited, Gift, true],
      [t('referralManagement.dashboard.pendingRewardAmount'), summary.pendingRewardAmount, Clock3, true],
      [t('referralManagement.dashboard.totalRedemptions'), summary.totalWalletRedemptionAmount, Wallet, true],
      [t('referralManagement.dashboard.activeCampaigns'), activeCampaignCount, ChartNoAxesCombined, false],
    ] as const;

  return (
    <div className="space-y-6">
      <PageTitle title={reports ? t('referralManagement.reports.title') : t('referralManagement.pages.dashboard')} subtitle={t('referralManagement.subtitle')} />
      <div className={`grid gap-4 sm:grid-cols-2 ${reports ? 'xl:grid-cols-4' : 'xl:grid-cols-4'}`}>
        {cards.map(([label, value, Icon, monetary]) => <MetricCard key={label} label={label} value={value} icon={Icon} monetary={monetary} />)}
      </div>
      {!reports && (
        <>
          <div className="grid gap-4 xl:grid-cols-2">
            <BarChart title={t('referralManagement.dashboard.monthlyReferrals')} labels={monthly.map((item) => stringValue(item.month).slice(5))} values={monthly.map((item) => numberValue(item.count))} />
            <BarChart
              title={t('referralManagement.dashboard.rewardDistribution')}
              labels={[t('referralManagement.dashboard.rewards'), t('referralManagement.dashboard.pendingRewardAmount'), t('referralManagement.dashboard.totalRedemptions')]}
              values={[numberValue(summary.totalWalletRewardsCredited), numberValue(summary.pendingRewardAmount), numberValue(summary.totalWalletRedemptionAmount)]}
              formatValue={formatWalletAmount}
            />
          </div>
          <div className="grid gap-4 xl:grid-cols-2">
            <Card>
              <CardHeader><CardTitle className="text-base">{t('referralManagement.dashboard.campaignPerformance')}</CardTitle></CardHeader>
              <CardContent>
                {campaignRollup.length ? <DataTable minWidth="min-w-[380px]"><TableHead labels={[t('referralManagement.campaign'), t('referralManagement.dashboard.referrals')]} /><tbody>{campaignRollup.map((row) => <tr key={row.name} className="border-t"><td className="px-4 py-3">{row.name}</td><td className="px-4 py-3">{row.count.toLocaleString()}</td></tr>)}</tbody></DataTable> : <p className="text-sm text-muted-foreground">{t('referralManagement.noResults')}</p>}
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle className="text-base">{t('referralManagement.dashboard.topReferrers')}</CardTitle><CardDescription>{t('referralManagement.dashboard.conversionRate')}: {conversionRate}%</CardDescription></CardHeader>
              <CardContent>
                {referrers.length ? <ol className="space-y-3">{referrers.map((row, index) => (
                  <li key={stringValue(row.customerId, String(index))} className="flex items-center justify-between gap-3 border-b pb-2 last:border-0">
                    <span className="min-w-0 truncate"><span className="mr-2 text-muted-foreground">{index + 1}.</span>{stringValue(row.customerName, '—')}</span>
                    <span className="whitespace-nowrap text-sm text-muted-foreground">{numberValue(row.referralCount).toLocaleString()} · {formatWalletAmount(row.rewardAmount)}</span>
                  </li>
                ))}</ol> : <p className="text-sm text-muted-foreground">{t('referralManagement.noResults')}</p>}
              </CardContent>
            </Card>
          </div>
        </>
      )}
      {reports && (
        <div className="grid gap-4 xl:grid-cols-2">
          <BarChart title={t('referralManagement.dashboard.campaignPerformance')} labels={campaignRollup.map((item) => item.name)} values={campaignRollup.map((item) => item.count)} />
          <Card><CardHeader><CardTitle className="text-base">{t('referralManagement.dashboard.topReferrers')}</CardTitle></CardHeader><CardContent>
            {referrers.length ? <ol className="space-y-3">{referrers.map((row, index) => <li key={stringValue(row.customerId, String(index))} className="flex justify-between gap-3 border-b pb-2 last:border-0"><span>{stringValue(row.customerName, '—')}</span><span>{numberValue(row.referralCount).toLocaleString()} · {formatWalletAmount(row.rewardAmount)}</span></li>)}</ol> : <p className="text-sm text-muted-foreground">{t('referralManagement.noResults')}</p>}
          </CardContent></Card>
        </div>
      )}
    </div>
  );
}

function ReferralDetailDialog({ id, onClose, onOpenWallet }: { id: string; onClose: () => void; onOpenWallet: (customerId: string) => void }) {
  const { t, language } = useLanguage();
  const detail = useQuery({
    queryKey: ['admin-referral-management', 'referral', id],
    queryFn: ({ signal }) => referralAdminApi.referral(id, signal),
    enabled: Boolean(id),
    retry: 1,
  });
  const record = objectOf(detail.data);
  const referrer = objectOf(record.referrer);
  const referred = objectOf(record.referred);
  const campaign = objectOf(record.campaign);
  const referral = objectOf(record.referral);
  const summary = objectOf(record.referrerSummary);
  const transactions = arrayOf(record.walletTransactions);
  const timeline = [
    { date: record.createdAt, text: t('referralManagement.referrals.createdAt') },
    { date: record.acceptedAt, text: t('referralManagement.referrals.acceptedDate') },
    { date: record.eligibleAt, text: t('referralManagement.referrals.eligibility') },
    ...transactions.map((transaction) => ({ date: transaction.creditedAt ?? transaction.createdAt, text: t('referralManagement.referrals.creditedDate') })),
  ].filter((event) => Boolean(event.date)).sort((left, right) => new Date(String(left.date)).getTime() - new Date(String(right.date)).getTime());
  return (
    <Dialog open={Boolean(id)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader><DialogTitle>{t('referralManagement.referrals.title')}</DialogTitle><DialogDescription>{stringValue(record.id, id)}</DialogDescription></DialogHeader>
        {detail.isLoading ? <TableSkeleton columns={3} /> : detail.isError ? <ErrorState error={detail.error} retry={() => void detail.refetch()} t={t} /> : (
          <div className="space-y-5">
            <div className="grid gap-4 md:grid-cols-2">
              <Card><CardHeader><CardTitle className="text-base">{t('referralManagement.referrals.referrerInfo')}</CardTitle></CardHeader><CardContent className="space-y-2 text-sm">
                <p><b>{t('referralManagement.customer')}:</b> {fullName(referrer)}</p>
                <p><b>{t('referralManagement.customerId')}:</b> {stringValue(referrer.id, '—')}</p>
                <p><b>{t('referralManagement.mobile')}:</b> {stringValue(referrer.phone, '—')}</p>
                <p><b>{t('referralManagement.referralCode')}:</b> {stringValue(referral.referralCode, '—')}</p>
                <p><b>{t('referralManagement.customers.successfulReferrals')}:</b> {numberValue(summary.successfulReferrals)}</p>
                <p><b>{t('referralManagement.referrals.referrerReward')}:</b> {formatWalletAmount(summary.totalRewardsEarned)}</p>
              </CardContent></Card>
              <Card><CardHeader><CardTitle className="text-base">{t('referralManagement.referrals.referredInfo')}</CardTitle></CardHeader><CardContent className="space-y-2 text-sm">
                <p><b>{t('referralManagement.customer')}:</b> {fullName(referred)}</p>
                <p><b>{t('referralManagement.customerId')}:</b> {stringValue(referred.id, '—')}</p>
                <p><b>{t('referralManagement.mobile')}:</b> {stringValue(referred.phone, '—')}</p>
                <p><b>{t('referralManagement.referrals.registrationDate')}:</b> {dateText(referred.createdAt, language)}</p>
                <p><b>{t('referralManagement.availableBalance')}:</b> {formatWalletAmount(referred.currentWalletBalance)}</p>
                {typeof referred.id === 'string' && <Button size="sm" variant="outline" onClick={() => onOpenWallet(referred.id as string)}><Wallet className="mr-2 h-4 w-4" />{t('referralManagement.referrals.viewWallet')}</Button>}
              </CardContent></Card>
            </div>
            <Card><CardHeader><CardTitle className="text-base">{t('referralManagement.referrals.rewardInfo')}</CardTitle></CardHeader><CardContent className="grid gap-3 text-sm sm:grid-cols-2">
              <p><b>{t('referralManagement.campaign')}:</b> {stringValue(campaign.name, '—')}</p>
              <p><b>{t('referralManagement.status')}:</b> <StatusBadge value={record.status} t={t} /></p>
              <p><b>{t('referralManagement.referrals.referrerReward')}:</b> {formatWalletAmount(record.referrerRewardAmount)}</p>
              <p><b>{t('referralManagement.referrals.customerReward')}:</b> {formatWalletAmount(record.referredRewardAmount)}</p>
              <p><b>{t('referralManagement.referrals.creditedStatus')}:</b> {statusText(record.referrerRewardStatus, t)} / {statusText(record.referredRewardStatus, t)}</p>
              <p><b>{t('referralManagement.referrals.creditedDate')}:</b> {dateText(record.creditedAt, language)}</p>
              <p><b>{t('referralManagement.referrals.eligibility')}:</b> {eligibilityText(record.eligibilityCondition, t)}</p>
              <p><b>{t('referralManagement.transactionId')}:</b> {transactions.map((item) => stringValue(item.id)).filter(Boolean).join(', ') || '—'}</p>
            </CardContent></Card>
            <Card><CardHeader><CardTitle className="text-base">{t('referralManagement.referrals.timeline')}</CardTitle></CardHeader><CardContent>
              {timeline.length ? <ol className="space-y-3">{timeline.map((event, index) => <li key={`${event.text}-${index}`} className="flex items-center gap-3 text-sm"><span className="h-2 w-2 rounded-full bg-primary" /><span className="flex-1">{event.text}</span><time className="text-muted-foreground">{dateText(event.date, language)}</time></li>)}</ol> : <p className="text-sm text-muted-foreground">{t('referralManagement.referrals.noTimeline')}</p>}
            </CardContent></Card>
            <Card><CardHeader><CardTitle className="text-base">{t('referralManagement.referrals.viewTransactions')}</CardTitle></CardHeader><CardContent className="space-y-3">
              {transactions.length ? <DataTable minWidth="min-w-[950px]"><TableHead labels={[t('referralManagement.transactionId'), t('referralManagement.type'), t('referralManagement.description'), t('referralManagement.amount'), t('referralManagement.paymentMethod'), t('referralManagement.updatedBalance'), t('referralManagement.status'), t('referralManagement.dateTime')]} /><tbody>{transactions.map((item) => <tr key={stringValue(item.id)} className="border-t"><td className="px-4 py-3">{stringValue(item.id)}</td><td className="px-4 py-3">{transactionTypeText(item.type, t)}</td><td className="px-4 py-3">{stringValue(item.description, '—')}</td><td className="px-4 py-3">{formatWalletAmount(item.amount)}</td><td className="px-4 py-3">{paymentMethodText(item.paymentMethod, t)}</td><td className="px-4 py-3">{formatWalletAmount(item.updatedBalance)}</td><td className="px-4 py-3"><StatusBadge value={item.status} t={t} /></td><td className="px-4 py-3">{dateText(item.createdAt, language)}</td></tr>)}</tbody></DataTable> : <p className="text-sm text-muted-foreground">{t('referralManagement.noResults')}</p>}
            </CardContent></Card>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function ReferralsPage({ onOpenWallet }: { onOpenWallet: (id: string) => void }) {
  const { t, language } = useLanguage();
  const [page, setPage] = useState(1);
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [code, setCode] = useState('');
  const [campaignId, setCampaignId] = useState('');
  const [status, setStatus] = useState('');
  const [rewardStatus, setRewardStatus] = useState('');
  const [startAt, setStartAt] = useState('');
  const [endAt, setEndAt] = useState('');
  const [minimum, setMinimum] = useState('');
  const [maximum, setMaximum] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const campaignsQuery = useCampaignList(true);
  const params: ReferralAdminParams = {
    page,
    limit: 10,
    name: name.trim() || undefined,
    mobile: mobile.trim() || undefined,
    referralCode: code.trim() || undefined,
    campaignId: campaignId || undefined,
    status: status || undefined,
    rewardStatus: rewardStatus || undefined,
    startAt: startAt || undefined,
    endAt: endAt || undefined,
    minimumRewardAmount: minimum || undefined,
    maximumRewardAmount: maximum || undefined,
  };
  const filterError = startAt && endAt && startAt > endAt
    ? t('referralManagement.validation.endDate')
    : minimum.trim() && maximum.trim() && Number(minimum) > Number(maximum)
      ? t('referralManagement.validation.invalidRange')
      : '';
  const query = useQuery({
    queryKey: ['admin-referral-management', 'referrals', params],
    queryFn: ({ signal }) => referralAdminApi.referrals(params, signal),
    enabled: !filterError,
    retry: 1,
  });
  const rows = arrayOf(query.data);
  const paging = paginationOf(query.data);
  const exportMutation = useMutation({
    mutationFn: () => referralAdminApi.exportReferrals(params),
    onSuccess: (blob) => {
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'referrals.csv';
      link.click();
      URL.revokeObjectURL(url);
      toast.success(t('referralManagement.notifications.exported'));
    },
    onError: (error) => toast.error(errorText(error, t)),
  });
  const clear = () => {
    setPage(1); setName(''); setMobile(''); setCode(''); setCampaignId(''); setStatus('');
    setRewardStatus(''); setStartAt(''); setEndAt(''); setMinimum(''); setMaximum('');
  };
  return (
    <div className="space-y-5">
      <PageTitle title={t('referralManagement.referrals.title')} icon={Users} />
      <Card>
        <CardContent className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="space-y-1 text-xs text-muted-foreground">{t('referralManagement.name')}<Input value={name} onChange={(event) => { setPage(1); setName(event.target.value); }} /></label>
          <label className="space-y-1 text-xs text-muted-foreground">{t('referralManagement.mobile')}<Input value={mobile} onChange={(event) => { setPage(1); setMobile(event.target.value); }} /></label>
          <label className="space-y-1 text-xs text-muted-foreground">{t('referralManagement.referralCode')}<Input value={code} onChange={(event) => { setPage(1); setCode(event.target.value); }} /></label>
          <label className="space-y-1 text-xs text-muted-foreground">{t('referralManagement.filters.campaign')}
            <select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={campaignId} onChange={(event) => { setPage(1); setCampaignId(event.target.value); }}>
              <option value="">{t('referralManagement.filters.allStatuses')}</option>{arrayOf(campaignsQuery.data).map((campaign) => <option key={stringValue(campaign.id)} value={stringValue(campaign.id)}>{stringValue(campaign.name)}</option>)}
            </select>
          </label>
          <FilterSelect label={t('referralManagement.filters.referralStatus')} value={status} onChange={(value) => { setPage(1); setStatus(value); }} options={['PENDING', 'QUALIFIED', 'REWARDED', 'EXPIRED', 'CANCELLED']} t={t} />
          <FilterSelect label={t('referralManagement.filters.rewardStatus')} value={rewardStatus} onChange={(value) => { setPage(1); setRewardStatus(value); }} options={['PENDING', 'PAID', 'CANCELLED']} t={t} />
          <label className="space-y-1 text-xs text-muted-foreground">{t('referralManagement.filters.dateFrom')}<Input type="date" value={startAt} onChange={(event) => { setPage(1); setStartAt(event.target.value); }} /></label>
          <label className="space-y-1 text-xs text-muted-foreground">{t('referralManagement.filters.dateTo')}<Input type="date" value={endAt} onChange={(event) => { setPage(1); setEndAt(event.target.value); }} /></label>
          <label className="space-y-1 text-xs text-muted-foreground">{t('referralManagement.filters.minimumAmount')}<Input type="number" min="0" step="0.01" value={minimum} onChange={(event) => { setPage(1); setMinimum(event.target.value); }} /></label>
          <label className="space-y-1 text-xs text-muted-foreground">{t('referralManagement.filters.maximumAmount')}<Input type="number" min="0" step="0.01" value={maximum} onChange={(event) => { setPage(1); setMaximum(event.target.value); }} /></label>
          <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-4">
            <Button variant="outline" onClick={clear}>{t('referralManagement.clearFilters')}</Button>
            <Button variant="outline" disabled={exportMutation.isPending || query.isLoading} onClick={() => exportMutation.mutate()}><Download className="mr-2 h-4 w-4" />{exportMutation.isPending ? t('referralManagement.loading') : t('referralManagement.exportCsv')}</Button>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="p-0">
          {filterError ? <p role="alert" className="p-6 text-center text-sm text-destructive">{filterError}</p> : query.isLoading ? <TableSkeleton columns={9} /> : query.isError ? <div className="p-4"><ErrorState error={query.error} retry={() => void query.refetch()} t={t} /></div> : rows.length ? (
            <DataTable minWidth="min-w-[1250px]">
              <TableHead labels={[t('referralManagement.referrals.referralId'), t('referralManagement.referralCode'), t('referralManagement.referrals.referrer'), t('referralManagement.mobile'), t('referralManagement.referrals.referredCustomer'), t('referralManagement.campaign'), t('referralManagement.referrals.referrerReward'), t('referralManagement.referrals.customerReward'), t('referralManagement.status'), t('referralManagement.referrals.rewardStatus'), t('referralManagement.referrals.createdAt'), t('referralManagement.actions')]} />
              <tbody>{rows.map((row) => {
                const referral = objectOf(row.referral);
                const referrer = objectOf(row.referrer);
                const referred = objectOf(row.referred);
                const campaign = objectOf(row.campaign);
                return <tr key={stringValue(row.id)} className="border-t align-top hover:bg-muted/30">
                  <td className="px-4 py-3 font-mono text-xs">{stringValue(row.id)}</td>
                  <td className="px-4 py-3">{stringValue(referral.referralCode, '—')}</td>
                  <td className="px-4 py-3">{fullName(referrer)}</td>
                  <td className="px-4 py-3">{stringValue(referrer.phone, '—')}</td>
                  <td className="px-4 py-3">{fullName(referred)}<div className="text-xs text-muted-foreground">{stringValue(referred.phone, '—')}</div></td>
                  <td className="px-4 py-3">{stringValue(campaign.name, '—')}</td>
                  <td className="px-4 py-3">{formatWalletAmount(row.referrerRewardAmount)}</td>
                  <td className="px-4 py-3">{formatWalletAmount(row.referredRewardAmount)}</td>
                  <td className="px-4 py-3"><StatusBadge value={row.status} t={t} /></td>
                  <td className="px-4 py-3">{statusText(row.referrerRewardStatus, t)} / {statusText(row.referredRewardStatus, t)}</td>
                  <td className="px-4 py-3">{dateText(row.createdAt, language)}</td>
                  <td className="px-4 py-3"><Button size="sm" variant="outline" onClick={() => setSelectedId(stringValue(row.id))}><Eye className="mr-2 h-4 w-4" />{t('referralManagement.referrals.viewDetails')}</Button></td>
                </tr>;
              })}</tbody>
            </DataTable>
          ) : <p className="p-8 text-center text-sm text-muted-foreground">{t('referralManagement.noResults')}</p>}
        </CardContent>
        {!query.isError && <Pager page={paging.page} pages={paging.pages} total={paging.total} onPage={setPage} t={t} />}
      </Card>
      {selectedId && <ReferralDetailDialog id={selectedId} onClose={() => setSelectedId('')} onOpenWallet={(id) => { setSelectedId(''); onOpenWallet(id); }} />}
    </div>
  );
}

function FilterSelect({ label, value, onChange, options, t }: {
  label: string; value: string; onChange: (value: string) => void; options: string[]; t: ReturnType<typeof useLanguage>['t'];
}) {
  return (
    <label className="space-y-1 text-xs text-muted-foreground">{label}
      <select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">{t('referralManagement.filters.allStatuses')}</option>
        {options.map((option) => <option value={option} key={option}>{statusText(option, t)}</option>)}
      </select>
    </label>
  );
}

function CampaignFormDialog({ open, onClose, campaign }: { open: boolean; onClose: () => void; campaign: DataRecord | null }) {
  const queryClient = useQueryClient();
  const { t } = useLanguage();
  const [form, setForm] = useState<CampaignForm>(() => campaign ? campaignToForm(campaign) : emptyCampaign);
  const mutation = useMutation({
    mutationFn: (payload: ReferralCampaignPayload) => campaign?.id
      ? referralAdminApi.updateCampaign(stringValue(campaign.id), payload)
      : referralAdminApi.createCampaign(payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['admin-referral-management'] });
      toast.success(t(campaign ? 'referralManagement.campaigns.updated' : 'referralManagement.campaigns.created'));
      onClose();
    },
    onError: (error) => toast.error(errorText(error, t)),
  });
  const setField = (field: keyof CampaignForm, value: string) => setForm((current) => ({ ...current, [field]: value }));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!form.name.trim()) return toast.error(t('referralManagement.validation.required'));
    if (form.startAt && form.endAt && form.startAt >= form.endAt) return toast.error(t('referralManagement.validation.endDate'));
    if (form.eligibilityCondition !== 'FIRST_COMPLETED_PAID_BOOKING' && numberValue(form.minimumQualifyingAmount) > 0) {
      return toast.error(t('referralManagement.validation.qualifyingCondition'));
    }
    if (form.maximumReferralsPerCustomer.trim() && (!Number.isInteger(Number(form.maximumReferralsPerCustomer)) || Number(form.maximumReferralsPerCustomer) < 1)) {
      return toast.error(t('referralManagement.validation.positiveLimit'));
    }
    if ([form.maximumRewardBudget, form.perCustomerRewardLimit].some((value) => value.trim() && Number(value) <= 0)) {
      return toast.error(t('referralManagement.validation.invalidAmount'));
    }
    const moneyField = (value: string, required = false) => {
      if (!value.trim()) return required ? 0 : undefined;
      const parsed = Number(value);
      if (!Number.isFinite(parsed) || parsed < 0) throw new Error(t('referralManagement.validation.invalidAmount'));
      return parsed;
    };
    try {
      const payload: ReferralCampaignPayload = {
        name: form.name.trim(),
        description: form.description.trim() || null,
        isActive: campaign ? Boolean(campaign.campaignActive ?? campaign.isActive) : false,
        eligibilityCondition: form.eligibilityCondition || 'REGISTRATION_OTP',
        minimumQualifyingAmount: moneyField(form.minimumQualifyingAmount, true),
        termsAndConditions: form.termsAndConditions.trim() || null,
        ...(form.referredCustomerRewardAmount.trim() ? { referredCustomerRewardAmount: moneyField(form.referredCustomerRewardAmount, true) } : {}),
        ...(form.referrerRewardAmount.trim() ? { referrerRewardAmount: moneyField(form.referrerRewardAmount, true) } : {}),
        ...(form.startAt ? { startAt: new Date(`${form.startAt}T00:00:00.000Z`).toISOString() } : { startAt: null }),
        ...(form.endAt ? { endAt: new Date(`${form.endAt}T23:59:59.999Z`).toISOString() } : { endAt: null }),
        ...(form.maximumReferralsPerCustomer.trim() ? { maximumReferralsPerCustomer: Number(form.maximumReferralsPerCustomer) } : { maximumReferralsPerCustomer: null }),
        ...(form.maximumRewardBudget.trim() ? { maximumRewardBudget: moneyField(form.maximumRewardBudget, true) } : { maximumRewardBudget: null }),
        ...(form.perCustomerRewardLimit.trim() ? { perCustomerRewardLimit: moneyField(form.perCustomerRewardLimit, true) } : { perCustomerRewardLimit: null }),
      };
      mutation.mutate(payload);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('referralManagement.errors.generic'));
    }
  };
  return (
    <Dialog open={open} onOpenChange={(next) => !next && !mutation.isPending && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader><DialogTitle>{t(campaign ? 'referralManagement.campaigns.editCampaign' : 'referralManagement.campaigns.createCampaign')}</DialogTitle><DialogDescription>{t('referralManagement.campaigns.title')}</DialogDescription></DialogHeader>
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={submit}>
          <Field label={t('referralManagement.campaigns.campaignName')} value={form.name} onChange={(value) => setField('name', value)} />
          <Field label={t('referralManagement.campaigns.startDate')} type="date" value={form.startAt} onChange={(value) => setField('startAt', value)} />
          <Field label={t('referralManagement.campaigns.endDate')} type="date" value={form.endAt} onChange={(value) => setField('endAt', value)} />
          <Field label={t('referralManagement.campaigns.customerReward')} type="number" min="0" step="0.01" value={form.referredCustomerRewardAmount} onChange={(value) => setField('referredCustomerRewardAmount', value)} />
          <Field label={t('referralManagement.campaigns.referrerReward')} type="number" min="0" step="0.01" value={form.referrerRewardAmount} onChange={(value) => setField('referrerRewardAmount', value)} />
          <label className="space-y-1 text-sm"><span>{t('referralManagement.campaigns.eligibility')}</span><select className="h-10 w-full rounded-md border border-input bg-background px-3" value={form.eligibilityCondition} onChange={(event) => setField('eligibilityCondition', event.target.value)}>
            <option value="REGISTRATION_OTP">{t('referralManagement.eligibility.registrationOtp')}</option><option value="FIRST_BOOKING">{t('referralManagement.eligibility.firstBooking')}</option><option value="FIRST_COMPLETED_PAID_BOOKING">{t('referralManagement.eligibility.firstCompletedBooking')}</option>
          </select></label>
          <Field label={t('referralManagement.campaigns.minimumQualifyingAmount')} type="number" min="0" step="0.01" value={form.minimumQualifyingAmount} onChange={(value) => setField('minimumQualifyingAmount', value)} />
          <Field label={t('referralManagement.campaigns.maximumReferrals')} type="number" min="1" step="1" value={form.maximumReferralsPerCustomer} onChange={(value) => setField('maximumReferralsPerCustomer', value)} />
          <Field label={t('referralManagement.campaigns.campaignBudget')} type="number" min="0.01" step="0.01" value={form.maximumRewardBudget} onChange={(value) => setField('maximumRewardBudget', value)} />
          <Field label={t('referralManagement.campaigns.perCustomerLimit')} type="number" min="0.01" step="0.01" value={form.perCustomerRewardLimit} onChange={(value) => setField('perCustomerRewardLimit', value)} />
          <div className="sm:col-span-2"><Label>{t('referralManagement.campaigns.campaignDescription')}</Label><Textarea value={form.description} onChange={(event) => setField('description', event.target.value)} maxLength={2000} /></div>
          <div className="sm:col-span-2"><Label>{t('referralManagement.campaigns.terms')}</Label><Textarea value={form.termsAndConditions} onChange={(event) => setField('termsAndConditions', event.target.value)} maxLength={10000} /></div>
          <div className="flex justify-end gap-2 sm:col-span-2"><Button type="button" variant="outline" onClick={onClose} disabled={mutation.isPending}>{t('referralManagement.cancel')}</Button><Button type="submit" disabled={mutation.isPending}>{mutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{t('referralManagement.save')}</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function campaignToForm(campaign: DataRecord): CampaignForm {
  return {
    name: stringValue(campaign.name),
    description: stringValue(campaign.description),
    referredCustomerRewardAmount: campaign.referredCustomerRewardAmount == null ? '' : String(campaign.referredCustomerRewardAmount),
    referrerRewardAmount: campaign.referrerRewardAmount == null ? '' : String(campaign.referrerRewardAmount),
    startAt: dateInputValue(campaign.startAt),
    endAt: dateInputValue(campaign.endAt),
    eligibilityCondition: stringValue(campaign.eligibilityCondition, 'REGISTRATION_OTP'),
    minimumQualifyingAmount: campaign.minimumQualifyingAmount == null ? '0' : String(campaign.minimumQualifyingAmount),
    maximumReferralsPerCustomer: campaign.maximumReferralsPerCustomer == null ? '' : String(campaign.maximumReferralsPerCustomer),
    maximumRewardBudget: campaign.maximumRewardBudget == null ? '' : String(campaign.maximumRewardBudget),
    perCustomerRewardLimit: campaign.perCustomerRewardLimit == null ? '' : String(campaign.perCustomerRewardLimit),
    termsAndConditions: stringValue(campaign.termsAndConditions),
  };
}

function Field({ label, value, onChange, type = 'text', min, step, disabled }: {
  label: string; value: string; onChange: (value: string) => void; type?: string; min?: string; step?: string; disabled?: boolean;
}) {
  return <label className="space-y-1 text-sm"><span>{label}</span><Input type={type} min={min} step={step} disabled={disabled} value={value} onChange={(event) => onChange(event.target.value)} /></label>;
}

function CampaignsPage() {
  const { t, language } = useLanguage();
  const queryClient = useQueryClient();
  const { hasPermission } = usePermissionContext();
  const [page, setPage] = useState(1);
  const query = useCampaignList(true, page, 10);
  const reports = useQuery({
    queryKey: ['admin-referral-management', 'campaign-performance'],
    queryFn: ({ signal }) => referralAdminApi.reports({}, signal),
    enabled: hasPermission('referral.view_reports'),
    retry: 1,
  });
  const [formCampaign, setFormCampaign] = useState<DataRecord | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [detailCampaign, setDetailCampaign] = useState('');
  const [confirmCampaign, setConfirmCampaign] = useState<DataRecord | null>(null);
  const [deleteCampaign, setDeleteCampaign] = useState<DataRecord | null>(null);
  const canCreate = hasPermission('referral.create');
  const canEdit = hasPermission('referral.edit');
  const canStatus = hasPermission('referral.manage_campaign');
  const canDelete = hasPermission('referral.delete');
  const campaigns = arrayOf(query.data);
  const paging = paginationOf(query.data);
  const performance = arrayOf(objectOf(reports.data).byCampaign);
  const statusMutation = useMutation({
    mutationFn: (campaign: DataRecord) => referralAdminApi.setCampaignStatus(stringValue(campaign.id), (campaign.campaignActive ?? campaign.isActive) ? 'INACTIVE' : 'ACTIVE'),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['admin-referral-management'] });
      setConfirmCampaign(null);
      toast.success(t('referralManagement.campaigns.statusUpdated'));
    },
    onError: (error) => toast.error(errorText(error, t)),
  });
  const deleteMutation = useMutation({
    mutationFn: (id: string) => referralAdminApi.deleteCampaign(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['admin-referral-management'] });
      setDeleteCampaign(null);
      toast.success(t('referralManagement.campaigns.deleted'));
    },
    onError: (error) => toast.error(errorText(error, t)),
  });
  if (query.isLoading) return <TableSkeleton columns={6} />;
  if (query.isError) return <ErrorState error={query.error} retry={() => void query.refetch()} t={t} />;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3"><PageTitle title={t('referralManagement.campaigns.title')} icon={Gift} />
        {canCreate && <Button onClick={() => { setFormCampaign(null); setFormOpen(true); }}><Plus className="mr-2 h-4 w-4" />{t('referralManagement.campaigns.createCampaign')}</Button>}
      </div>
      <Card><CardContent className="p-0">
        {campaigns.length ? <DataTable minWidth="min-w-[1050px]">
          <TableHead labels={[t('referralManagement.campaigns.campaignName'), t('referralManagement.campaigns.customerReward'), t('referralManagement.campaigns.referrerReward'), t('referralManagement.campaigns.startDate'), t('referralManagement.campaigns.endDate'), t('referralManagement.status'), t('referralManagement.campaigns.performance'), t('referralManagement.actions')]} />
          <tbody>{campaigns.map((campaign) => {
            const matching = performance.filter((row) => row.campaignId === campaign.id);
            const count = matching.reduce((total, row) => total + numberValue(row.count), 0);
            const active = Boolean(campaign.campaignActive ?? campaign.isActive);
            return <tr key={stringValue(campaign.id)} className="border-t">
              <td className="px-4 py-3 font-medium">{stringValue(campaign.name, '—')}</td>
              <td className="px-4 py-3">{formatWalletAmount(campaign.referredCustomerRewardAmount)}</td>
              <td className="px-4 py-3">{formatWalletAmount(campaign.referrerRewardAmount)}</td>
              <td className="px-4 py-3">{dateText(campaign.startAt, language)}</td>
              <td className="px-4 py-3">{dateText(campaign.endAt, language)}</td>
              <td className="px-4 py-3"><StatusBadge value={campaign.status ?? (active ? 'ACTIVE' : 'INACTIVE')} t={t} /></td>
              <td className="px-4 py-3">{count.toLocaleString()}</td>
              <td className="flex gap-1 px-4 py-3">
                <Button size="icon" variant="ghost" aria-label={t('referralManagement.details')} onClick={() => setDetailCampaign(stringValue(campaign.id))}><Eye className="h-4 w-4" /></Button>
                {canEdit && <Button size="icon" variant="ghost" aria-label={t('referralManagement.campaigns.editCampaign')} onClick={() => { setFormCampaign(campaign); setFormOpen(true); }}><Pencil className="h-4 w-4" /></Button>}
                {canStatus && <Button size="sm" variant="outline" disabled={statusMutation.isPending} onClick={() => setConfirmCampaign(campaign)}>{t(active ? 'referralManagement.campaigns.deactivate' : 'referralManagement.campaigns.activate')}</Button>}
                {canDelete && <Button size="sm" variant="destructive" disabled={deleteMutation.isPending} onClick={() => setDeleteCampaign(campaign)}>{t('referralManagement.campaigns.deleteCampaign')}</Button>}
              </td>
            </tr>;
          })}</tbody>
        </DataTable> : <p className="p-8 text-center text-sm text-muted-foreground">{t('referralManagement.noResults')}</p>}
      </CardContent><Pager page={paging.page} pages={paging.pages} total={paging.total} onPage={setPage} t={t} /></Card>
      {formOpen && <CampaignFormDialog key={stringValue(formCampaign?.id, 'new')} open={formOpen} onClose={() => setFormOpen(false)} campaign={formCampaign} />}
      <CampaignDetailDialog id={detailCampaign} onClose={() => setDetailCampaign('')} />
      <AlertDialog open={Boolean(confirmCampaign)} onOpenChange={(open) => !open && setConfirmCampaign(null)}>
        <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>{t('referralManagement.campaigns.confirmStatus')}</AlertDialogTitle><AlertDialogDescription>{stringValue(confirmCampaign?.name)}</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>{t('referralManagement.cancel')}</AlertDialogCancel><AlertDialogAction disabled={statusMutation.isPending} onClick={() => confirmCampaign && statusMutation.mutate(confirmCampaign)}>{t('referralManagement.confirm')}</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={Boolean(deleteCampaign)} onOpenChange={(open) => !open && !deleteMutation.isPending && setDeleteCampaign(null)}>
        <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>{t('referralManagement.campaigns.confirmDelete')}</AlertDialogTitle><AlertDialogDescription>{stringValue(deleteCampaign?.name)}</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel disabled={deleteMutation.isPending}>{t('referralManagement.cancel')}</AlertDialogCancel><AlertDialogAction disabled={deleteMutation.isPending} onClick={() => deleteCampaign && deleteMutation.mutate(stringValue(deleteCampaign.id))}>{deleteMutation.isPending ? t('referralManagement.loading') : t('referralManagement.confirm')}</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function CampaignDetailDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const { t, language } = useLanguage();
  const detail = useQuery({
    queryKey: ['admin-referral-management', 'campaign', id],
    queryFn: ({ signal }) => referralAdminApi.campaign(id, signal),
    enabled: Boolean(id),
    retry: 1,
  });
  const campaign = objectOf(detail.data);
  return (
    <Dialog open={Boolean(id)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader><DialogTitle>{stringValue(campaign.name, t('referralManagement.campaigns.title'))}</DialogTitle><DialogDescription>{t('referralManagement.campaigns.performance')}</DialogDescription></DialogHeader>
        {detail.isLoading ? <TableSkeleton columns={2} /> : detail.isError ? <ErrorState error={detail.error} retry={() => void detail.refetch()} t={t} /> : (
          <div className="grid gap-3 sm:grid-cols-2">
            {[
              [t('referralManagement.campaigns.customerReward'), formatWalletAmount(campaign.referredCustomerRewardAmount)],
              [t('referralManagement.campaigns.referrerReward'), formatWalletAmount(campaign.referrerRewardAmount)],
              [t('referralManagement.campaigns.startDate'), dateText(campaign.startAt, language)],
              [t('referralManagement.campaigns.endDate'), dateText(campaign.endAt, language)],
              [t('referralManagement.campaigns.eligibility'), eligibilityText(campaign.eligibilityCondition, t)],
              [t('referralManagement.campaigns.campaignBudget'), formatWalletAmount(campaign.maximumRewardBudget)],
              [t('referralManagement.status'), statusText(campaign.status, t)],
              [t('referralManagement.campaigns.maximumReferrals'), stringValue(campaign.maximumReferralsPerCustomer, '—')],
            ].map(([label, value]) => <div key={label} className="rounded-lg border p-3"><div className="text-xs text-muted-foreground">{label}</div><div className="mt-1 text-sm font-medium">{value}</div></div>)}
            <div className="sm:col-span-2 rounded-lg border p-3"><div className="text-xs text-muted-foreground">{t('referralManagement.campaigns.terms')}</div><p className="mt-1 whitespace-pre-wrap text-sm">{stringValue(campaign.termsAndConditions, '—')}</p></div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function CustomersPage() {
  const { t, language } = useLanguage();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const query = useQuery({
    queryKey: ['admin-referral-management', 'customers', page, search],
    queryFn: ({ signal }) => referralAdminApi.customers({ page, limit: 10, search: search.trim() || undefined }, signal),
    retry: 1,
  });
  const rows = arrayOf(query.data);
  const paging = paginationOf(query.data);
  return (
    <div className="space-y-5">
      <PageTitle title={t('referralManagement.customers.title')} icon={Users} />
      <div className="relative max-w-md"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input className="pl-9" placeholder={t('referralManagement.searchPlaceholder')} value={search} onChange={(event) => { setPage(1); setSearch(event.target.value); }} /></div>
      <Card><CardContent className="p-0">
        {query.isLoading ? <TableSkeleton columns={6} /> : query.isError ? <div className="p-4"><ErrorState error={query.error} retry={() => void query.refetch()} t={t} /></div> : rows.length ? <DataTable minWidth="min-w-[850px]">
          <TableHead labels={[t('referralManagement.customer'), t('referralManagement.customerId'), t('referralManagement.mobile'), t('referralManagement.referralCode'), t('referralManagement.customers.totalReferrals'), t('referralManagement.customers.successfulReferrals'), t('referralManagement.date')]} />
          <tbody>{rows.map((row) => {
            const counts = objectOf(row._count);
            const codes = arrayOf(row.referralsSent).map((referral) => stringValue(referral.referralCode)).filter(Boolean);
            return <tr key={stringValue(row.id)} className="border-t">
              <td className="px-4 py-3">{fullName(row)}</td><td className="px-4 py-3 font-mono text-xs">{stringValue(row.id)}</td><td className="px-4 py-3">{stringValue(row.phone, '—')}</td>
              <td className="px-4 py-3">{codes.length ? codes.join(', ') : '—'}</td>
              <td className="px-4 py-3">{numberValue(counts.referralRedemptionsSent) + numberValue(counts.referralRedemptionsReceived)}</td>
              <td className="px-4 py-3">{numberValue(row.successfulReferrals)}</td><td className="px-4 py-3">{dateText(row.createdAt, language)}</td>
            </tr>;
          })}</tbody>
        </DataTable> : <p className="p-8 text-center text-sm text-muted-foreground">{t('referralManagement.noResults')}</p>}
      </CardContent>{!query.isError && <Pager page={paging.page} pages={paging.pages} total={paging.total} onPage={setPage} t={t} />}</Card>
    </div>
  );
}

function WalletsPage() {
  const { t, language } = useLanguage();
  const queryClient = useQueryClient();
  const { hasPermission } = usePermissionContext();
  const canAdjust = hasPermission('referral.manage_wallet');
  const [searchParams] = useSearchParams();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState(searchParams.get('customerId') || '');
  const [adjustment, setAdjustment] = useState<WalletAdjustment>(emptyAdjustment);
  const [confirmAdjustment, setConfirmAdjustment] = useState<WalletAdjustment | null>(null);
  const idempotencyKey = useRef('');
  const idempotencySignature = useRef('');
  const list = useQuery({
    queryKey: ['admin-referral-management', 'wallets', page, search],
    queryFn: ({ signal }) => referralAdminApi.wallets({ page, limit: 10, search: search.trim() || undefined }, signal),
    retry: 1,
  });
  const wallet = useQuery({
    queryKey: ['admin-referral-management', 'wallet', selectedId],
    queryFn: ({ signal }) => referralAdminApi.wallet(selectedId, signal),
    enabled: Boolean(selectedId),
    retry: 1,
  });
  const transactions = useQuery({
    queryKey: ['admin-referral-management', 'wallet-transactions', selectedId],
    queryFn: ({ signal }) => referralAdminApi.walletTransactionsForCustomer(selectedId, { page: 1, limit: 20 }, signal),
    enabled: Boolean(selectedId),
    retry: 1,
  });
  const rows = arrayOf(list.data);
  const paging = paginationOf(list.data);
  const customer = objectOf(wallet.data);
  const transactionRows = arrayOf(transactions.data);
  const mutation = useMutation({
    mutationFn: (values: WalletAdjustment) => {
      const signature = `${selectedId}:${JSON.stringify(values)}`;
      if (!idempotencyKey.current || idempotencySignature.current !== signature) {
        idempotencyKey.current = globalThis.crypto?.randomUUID?.() ?? `${selectedId}-${Date.now()}`;
        idempotencySignature.current = signature;
      }
      return referralAdminApi.adjustWallet(selectedId, {
        direction: values.direction,
        amount: Number(values.amount),
        reason: values.reason.trim(),
        ...(values.adminRemarks.trim() ? { adminRemarks: values.adminRemarks.trim() } : {}),
        ...(values.referenceId.trim() ? { referenceId: values.referenceId.trim() } : {}),
        idempotencyKey: idempotencyKey.current,
      });
    },
    onSuccess: async () => {
      idempotencyKey.current = '';
      idempotencySignature.current = '';
      setConfirmAdjustment(null);
      setAdjustment(emptyAdjustment);
      await queryClient.invalidateQueries({ queryKey: ['admin-referral-management', 'wallets'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-referral-management', 'wallet', selectedId] });
      await queryClient.invalidateQueries({ queryKey: ['admin-referral-management', 'wallet-transactions', selectedId] });
      toast.success(t('referralManagement.wallets.adjusted'));
    },
    onError: (error) => toast.error(errorText(error, t)),
  });
  const submitAdjustment = (event: FormEvent) => {
    event.preventDefault();
    const amount = Number(adjustment.amount);
    if (!Number.isFinite(amount) || amount <= 0 || Math.abs(Math.round(amount * 100) - amount * 100) > 0.000001) {
      return toast.error(t('referralManagement.validation.invalidAmount'));
    }
    if (adjustment.reason.trim().length < 3) return toast.error(t('referralManagement.validation.reason'));
    setConfirmAdjustment(adjustment);
  };
  const confirm = () => { if (confirmAdjustment) mutation.mutate(confirmAdjustment); };
  return (
    <div className="space-y-5">
      <PageTitle title={t('referralManagement.wallets.title')} icon={Wallet} />
      <div className="relative max-w-md"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input className="pl-9" placeholder={t('referralManagement.searchPlaceholder')} value={search} onChange={(event) => { setPage(1); setSearch(event.target.value); }} /></div>
      <Card><CardContent className="p-0">
        {list.isLoading ? <TableSkeleton columns={8} /> : list.isError ? <div className="p-4"><ErrorState error={list.error} retry={() => void list.refetch()} t={t} /></div> : rows.length ? <DataTable minWidth="min-w-[1000px]">
          <TableHead labels={[t('referralManagement.customer'), t('referralManagement.mobile'), t('referralManagement.customerId'), t('referralManagement.availableBalance'), t('referralManagement.totalCredits'), t('referralManagement.totalDebits'), t('referralManagement.totalReferralRewards'), t('referralManagement.totalRedeemed'), t('referralManagement.pendingRewards'), t('referralManagement.lastTransaction'), t('referralManagement.actions')]} />
          <tbody>{rows.map((row) => <tr key={stringValue(row.customerId)} className="border-t">
            <td className="px-4 py-3">{stringValue(row.customerName, '—')}</td><td className="px-4 py-3">{stringValue(row.mobile, '—')}</td><td className="px-4 py-3 font-mono text-xs">{stringValue(row.customerId)}</td>
            <td className="px-4 py-3 font-medium">{formatWalletAmount(row.balance)}</td><td className="px-4 py-3">{formatWalletAmount(row.totalWalletCredits)}</td><td className="px-4 py-3">{formatWalletAmount(row.totalWalletDebits)}</td>
            <td className="px-4 py-3">{formatWalletAmount(row.totalReferralRewards)}</td><td className="px-4 py-3">{formatWalletAmount(row.totalRedeemedAmount)}</td><td className="px-4 py-3">{formatWalletAmount(row.pendingReferralRewards)}</td>
            <td className="px-4 py-3">{transactionTypeText(objectOf(row.lastWalletTransaction).type, t)}<div className="text-xs text-muted-foreground">{formatWalletAmount(objectOf(row.lastWalletTransaction).amount)} · {dateText(objectOf(row.lastWalletTransaction).createdAt, language)}</div></td>
            <td className="px-4 py-3"><Button size="sm" variant="outline" onClick={() => setSelectedId(stringValue(row.customerId))}><Eye className="mr-2 h-4 w-4" />{t('referralManagement.wallets.openWallet')}</Button></td>
          </tr>)}</tbody>
        </DataTable> : <p className="p-8 text-center text-sm text-muted-foreground">{t('referralManagement.noResults')}</p>}
      </CardContent>{!list.isError && <Pager page={paging.page} pages={paging.pages} total={paging.total} onPage={setPage} t={t} />}</Card>
      {selectedId && (
        <div className="space-y-4">
          {wallet.isLoading ? <TableSkeleton columns={4} /> : wallet.isError ? <ErrorState error={wallet.error} retry={() => void wallet.refetch()} t={t} /> : (
            <><div className="flex flex-wrap items-center justify-between gap-3"><PageTitle title={`${stringValue(customer.customerName, t('referralManagement.customer'))} · ${t('referralManagement.availableBalance')}`} icon={Wallet} /><Button variant="outline" onClick={() => setSelectedId('')}>{t('referralManagement.close')}</Button></div>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                <MetricCard label={t('referralManagement.availableBalance')} value={customer.balance} icon={Wallet} monetary />
                <MetricCard label={t('referralManagement.totalCredits')} value={customer.totalWalletCredits} icon={ArrowDownLeft} monetary />
                <MetricCard label={t('referralManagement.totalDebits')} value={customer.totalWalletDebits} icon={ArrowUpRight} monetary />
                <MetricCard label={t('referralManagement.totalReferralRewards')} value={customer.totalReferralRewards} icon={Gift} monetary />
                <MetricCard label={t('referralManagement.totalRedeemed')} value={customer.totalRedeemedAmount} icon={ArrowUpRight} monetary />
                <MetricCard label={t('referralManagement.pendingRewards')} value={customer.pendingReferralRewards} icon={Clock3} monetary />
              </div>
              <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)]">
                <Card><CardHeader><CardTitle className="text-base">{t('referralManagement.wallets.transactions')}</CardTitle></CardHeader><CardContent className="p-0">
                  {transactions.isLoading ? <TableSkeleton columns={6} /> : transactions.isError ? <div className="p-4"><ErrorState error={transactions.error} retry={() => void transactions.refetch()} t={t} /></div> : transactionRows.length ? <DataTable minWidth="min-w-[800px]">
                    <TableHead labels={[t('referralManagement.transactionId'), t('referralManagement.type'), t('referralManagement.description'), t('referralManagement.amount'), t('referralManagement.paymentMethod'), t('referralManagement.updatedBalance'), t('referralManagement.status'), t('referralManagement.dateTime')]} />
                    <tbody>{transactionRows.map((row) => <tr key={stringValue(row.id)} className="border-t"><td className="px-4 py-3 font-mono text-xs">{stringValue(row.id)}</td><td className="px-4 py-3">{transactionTypeText(row.type, t)}</td><td className="px-4 py-3">{stringValue(row.description, '—')}</td><td className="px-4 py-3">{formatWalletAmount(row.amount)}</td><td className="px-4 py-3">{paymentMethodText(row.paymentMethod, t)}</td><td className="px-4 py-3">{formatWalletAmount(row.updatedBalance)}</td><td className="px-4 py-3"><StatusBadge value={row.status} t={t} /></td><td className="px-4 py-3">{dateText(row.createdAt, language)}</td></tr>)}</tbody>
                  </DataTable> : <p className="p-8 text-center text-sm text-muted-foreground">{t('referralManagement.noResults')}</p>}
                </CardContent></Card>
                {canAdjust && <Card><CardHeader><CardTitle className="text-base">{t('referralManagement.wallets.adjustment')}</CardTitle></CardHeader><CardContent>
                  <form className="space-y-3" onSubmit={submitAdjustment}>
                    <label className="block space-y-1 text-sm"><span>{t('referralManagement.wallets.direction')}</span><select className="h-10 w-full rounded-md border border-input bg-background px-3" value={adjustment.direction} onChange={(event) => setAdjustment((current) => ({ ...current, direction: event.target.value as WalletAdjustment['direction'] }))}><option value="CREDIT">{t('referralManagement.wallets.credit')}</option><option value="DEBIT">{t('referralManagement.wallets.debit')}</option></select></label>
                    <Field label={t('referralManagement.amount')} type="number" min="0.01" step="0.01" value={adjustment.amount} onChange={(amount) => setAdjustment((current) => ({ ...current, amount }))} />
                    <Field label={t('referralManagement.wallets.reason')} value={adjustment.reason} onChange={(reason) => setAdjustment((current) => ({ ...current, reason }))} />
                    <Field label={t('referralManagement.wallets.remarks')} value={adjustment.adminRemarks} onChange={(adminRemarks) => setAdjustment((current) => ({ ...current, adminRemarks }))} />
                    <Field label={t('referralManagement.wallets.reference')} value={adjustment.referenceId} onChange={(referenceId) => setAdjustment((current) => ({ ...current, referenceId }))} />
                    <Button type="submit" disabled={mutation.isPending} className="w-full">{mutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{t('referralManagement.wallets.adjustWallet')}</Button>
                  </form>
                </CardContent></Card>}
              </div>
            </>
          )}
        </div>
      )}
      <AlertDialog open={Boolean(confirmAdjustment)} onOpenChange={(open) => !open && !mutation.isPending && setConfirmAdjustment(null)}>
        <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>{t('referralManagement.wallets.confirmAdjustment')}</AlertDialogTitle><AlertDialogDescription>{confirmAdjustment && `${confirmAdjustment.direction} · ${formatWalletAmount(confirmAdjustment.amount)} · ${confirmAdjustment.reason}`}</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel disabled={mutation.isPending}>{t('referralManagement.cancel')}</AlertDialogCancel><AlertDialogAction disabled={mutation.isPending} onClick={confirm}>{mutation.isPending ? t('referralManagement.loading') : t('referralManagement.confirm')}</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function RedemptionsPage() {
  const { t, language } = useLanguage();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [status, setStatus] = useState('');
  const [startAt, setStartAt] = useState('');
  const [endAt, setEndAt] = useState('');
  const [minimum, setMinimum] = useState('');
  const [maximum, setMaximum] = useState('');
  const params: ReferralAdminParams = {
    page, limit: 10,
    search: search.trim() || undefined,
    customerId: customerId.trim() || undefined,
    status: status || undefined,
    startAt: startAt || undefined,
    endAt: endAt || undefined,
    minimumAmount: minimum || undefined,
    maximumAmount: maximum || undefined,
  };
  const filterError = startAt && endAt && startAt > endAt
    ? t('referralManagement.validation.endDate')
    : minimum.trim() && maximum.trim() && Number(minimum) > Number(maximum)
      ? t('referralManagement.validation.invalidRange')
      : '';
  const query = useQuery({
    queryKey: ['admin-referral-management', 'redemptions', params],
    queryFn: ({ signal }) => referralAdminApi.walletRedemptions(params, signal),
    enabled: !filterError,
    retry: 1,
  });
  const rows = arrayOf(query.data);
  const paging = paginationOf(query.data);
  const clear = () => { setPage(1); setSearch(''); setCustomerId(''); setStatus(''); setStartAt(''); setEndAt(''); setMinimum(''); setMaximum(''); };
  return (
    <div className="space-y-5">
      <PageTitle title={t('referralManagement.redemptions.title')} icon={Wallet} />
      <Card><CardContent className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="space-y-1 text-xs text-muted-foreground">{t('referralManagement.filters.customer')}<Input value={search} onChange={(event) => { setPage(1); setSearch(event.target.value); }} /></label>
        <label className="space-y-1 text-xs text-muted-foreground">{t('referralManagement.customerId')}<Input value={customerId} onChange={(event) => { setPage(1); setCustomerId(event.target.value); }} /></label>
        <FilterSelect label={t('referralManagement.status')} value={status} onChange={(value) => { setPage(1); setStatus(value); }} options={['PENDING', 'COMPLETED', 'FAILED', 'REVERSED']} t={t} />
        <label className="space-y-1 text-xs text-muted-foreground">{t('referralManagement.filters.dateFrom')}<Input type="date" value={startAt} onChange={(event) => { setPage(1); setStartAt(event.target.value); }} /></label>
        <label className="space-y-1 text-xs text-muted-foreground">{t('referralManagement.filters.dateTo')}<Input type="date" value={endAt} onChange={(event) => { setPage(1); setEndAt(event.target.value); }} /></label>
        <label className="space-y-1 text-xs text-muted-foreground">{t('referralManagement.filters.minimumAmount')}<Input type="number" min="0" step="0.01" value={minimum} onChange={(event) => { setPage(1); setMinimum(event.target.value); }} /></label>
        <label className="space-y-1 text-xs text-muted-foreground">{t('referralManagement.filters.maximumAmount')}<Input type="number" min="0" step="0.01" value={maximum} onChange={(event) => { setPage(1); setMaximum(event.target.value); }} /></label>
        <div className="flex items-end"><Button variant="outline" onClick={clear}>{t('referralManagement.clearFilters')}</Button></div>
      </CardContent></Card>
      <Card><CardContent className="p-0">
        {filterError ? <p role="alert" className="p-6 text-center text-sm text-destructive">{filterError}</p> : query.isLoading ? <TableSkeleton columns={8} /> : query.isError ? <div className="p-4"><ErrorState error={query.error} retry={() => void query.refetch()} t={t} /></div> : rows.length ? <DataTable minWidth="min-w-[1000px]">
          <TableHead labels={[t('referralManagement.customer'), t('referralManagement.mobile'), t('referralManagement.amount'), t('referralManagement.redemptions.previousBalance'), t('referralManagement.redemptions.remainingBalance'), t('referralManagement.redemptions.bookingReference'), t('referralManagement.redemptions.transactionDate'), t('referralManagement.status')]} />
          <tbody>{rows.map((row) => <tr key={stringValue(row.id)} className="border-t">
            <td className="px-4 py-3">{stringValue(row.customerName, '—')}</td><td className="px-4 py-3">{stringValue(row.mobile, '—')}</td><td className="px-4 py-3 font-medium">{formatWalletAmount(row.amount)}</td>
            <td className="px-4 py-3">{formatWalletAmount(row.originalWalletBalance)}</td><td className="px-4 py-3">{formatWalletAmount(row.remainingWalletBalance)}</td>
            <td className="px-4 py-3">{stringValue(row.bookingNumber ?? row.bookingId, '—')}</td><td className="px-4 py-3">{dateText(row.transactionDate, language)}</td><td className="px-4 py-3"><StatusBadge value={row.status} t={t} /></td>
          </tr>)}</tbody>
        </DataTable> : <p className="p-8 text-center text-sm text-muted-foreground">{t('referralManagement.noResults')}</p>}
      </CardContent>{!query.isError && <Pager page={paging.page} pages={paging.pages} total={paging.total} onPage={setPage} t={t} />}</Card>
    </div>
  );
}

type SettingsRecord = {
  walletRedemptionEnabled: boolean;
  minimumRedemptionAmount: number;
  maximumRedemptionPerTransaction: number;
  maximumDailyRedemption: number;
  maximumMonthlyRedemption: number;
  maximumWalletUsagePercentage: number;
  minimumOrderAmount: number;
  eligibleTransactionTypes: string[];
  referralRewardEnabled: boolean;
  referredCustomerReward: number;
  referrerReward: number;
  rewardEligibilityCondition: string;
};

function settingsFormOf(value: DataRecord): SettingsRecord {
  return {
    walletRedemptionEnabled: Boolean(value.walletRedemptionEnabled),
    minimumRedemptionAmount: numberValue(value.minimumRedemptionAmount),
    maximumRedemptionPerTransaction: numberValue(value.maximumRedemptionPerTransaction),
    maximumDailyRedemption: numberValue(value.maximumDailyRedemption),
    maximumMonthlyRedemption: numberValue(value.maximumMonthlyRedemption),
    maximumWalletUsagePercentage: numberValue(value.maximumWalletUsagePercentage),
    minimumOrderAmount: numberValue(value.minimumOrderAmount),
    eligibleTransactionTypes: Array.isArray(value.eligibleTransactionTypes) ? value.eligibleTransactionTypes.filter((item): item is string => typeof item === 'string') : [],
    referralRewardEnabled: Boolean(value.referralRewardEnabled),
    referredCustomerReward: numberValue(value.referredCustomerReward),
    referrerReward: numberValue(value.referrerReward),
    rewardEligibilityCondition: stringValue(value.rewardEligibilityCondition, 'REGISTRATION_OTP'),
  };
}

function SettingsForm({ initial }: { initial: DataRecord }) {
  const { t } = useLanguage();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<SettingsRecord>(() => settingsFormOf(initial));
  const [confirmDisable, setConfirmDisable] = useState(false);
  const mutation = useMutation({
    mutationFn: (payload: ReferralCampaignPayload) => referralAdminApi.updateSettings(payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['admin-referral-management'] });
      toast.success(t('referralManagement.settings.saved'));
    },
    onError: (error) => toast.error(errorText(error, t)),
  });
  const set = <K extends keyof SettingsRecord>(key: K, value: SettingsRecord[K]) => setForm((current) => ({ ...current, [key]: value }));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const numeric = [form.minimumRedemptionAmount, form.maximumRedemptionPerTransaction, form.maximumDailyRedemption, form.maximumMonthlyRedemption, form.maximumWalletUsagePercentage, form.minimumOrderAmount, form.referredCustomerReward, form.referrerReward];
    if (numeric.some((value) => !Number.isFinite(value) || value < 0)) return toast.error(t('referralManagement.validation.invalidAmount'));
    if (form.minimumRedemptionAmount <= 0) return toast.error(t('referralManagement.validation.invalidAmount'));
    if (form.maximumDailyRedemption < form.minimumRedemptionAmount) return toast.error(t('referralManagement.validation.minimumDaily'));
    if (form.maximumMonthlyRedemption < form.maximumDailyRedemption) return toast.error(t('referralManagement.validation.minimumMonthly'));
    if (form.maximumRedemptionPerTransaction < form.minimumRedemptionAmount) return toast.error(t('referralManagement.validation.minimumPerTransaction'));
    if (form.maximumWalletUsagePercentage < 0 || form.maximumWalletUsagePercentage > 100) return toast.error(t('referralManagement.validation.percentage'));
    if (!form.eligibleTransactionTypes.includes('BOOKING')) return toast.error(t('referralManagement.validation.required'));
    mutation.mutate({ ...form, eligibleTransactionTypes: ['BOOKING'] });
  };
  const setEnabled = (enabled: boolean) => {
    if (!enabled && form.walletRedemptionEnabled) { setConfirmDisable(true); return; }
    set('walletRedemptionEnabled', enabled);
  };
  const numberField = (key: Exclude<keyof SettingsRecord, 'eligibleTransactionTypes' | 'walletRedemptionEnabled' | 'referralRewardEnabled' | 'rewardEligibilityCondition'>, label: string, min = '0') => (
    <label className="space-y-1 text-sm"><span>{label}</span><Input type="number" min={min} step="0.01" value={form[key]} disabled={mutation.isPending} onChange={(event) => set(key, event.target.value === '' ? 0 : Number(event.target.value))} /></label>
  );
  return (
    <>
      <form className="space-y-5" onSubmit={submit}>
        <Card><CardHeader><CardTitle className="text-base">{t('referralManagement.settings.title')}</CardTitle></CardHeader><CardContent className="space-y-4">
          <label className="flex items-center justify-between gap-4 rounded-lg border p-3 text-sm"><span>{t('referralManagement.settings.walletRedemptionEnabled')}</span><input type="checkbox" checked={form.walletRedemptionEnabled} disabled={mutation.isPending} onChange={(event) => setEnabled(event.target.checked)} /></label>
          <p className="rounded-lg bg-muted/60 p-3 text-sm leading-relaxed">{t('referralManagement.settings.explanation')}</p>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {numberField('minimumRedemptionAmount', t('referralManagement.settings.minimumRedemption'), '0.01')}
            {numberField('maximumRedemptionPerTransaction', t('referralManagement.settings.maximumPerTransaction'), '0.01')}
            {numberField('maximumDailyRedemption', t('referralManagement.settings.maximumDaily'), '0.01')}
            {numberField('maximumMonthlyRedemption', t('referralManagement.settings.maximumMonthly'), '0.01')}
            {numberField('maximumWalletUsagePercentage', t('referralManagement.settings.maximumUsagePercentage'))}
            {numberField('minimumOrderAmount', t('referralManagement.settings.minimumOrder'))}
          </div>
          <label className="block space-y-1 text-sm"><span>{t('referralManagement.settings.eligibleTypes')}</span><select className="h-10 w-full rounded-md border border-input bg-background px-3" value={form.eligibleTransactionTypes[0] ?? ''} disabled={mutation.isPending} onChange={(event) => set('eligibleTransactionTypes', event.target.value ? [event.target.value] : [])}><option value="BOOKING">{t('referralManagement.eligibility.firstBooking')}</option></select></label>
        </CardContent></Card>
        <Card><CardHeader><CardTitle className="text-base">{t('referralManagement.settings.referralRewardEnabled')}</CardTitle></CardHeader><CardContent className="space-y-4">
          <label className="flex items-center justify-between gap-4 rounded-lg border p-3 text-sm"><span>{t('referralManagement.settings.referralRewardEnabled')}</span><input type="checkbox" checked={form.referralRewardEnabled} disabled={mutation.isPending} onChange={(event) => set('referralRewardEnabled', event.target.checked)} /></label>
          <div className="grid gap-4 sm:grid-cols-2">
            {numberField('referredCustomerReward', t('referralManagement.settings.customerReward'))}
            {numberField('referrerReward', t('referralManagement.settings.referrerReward'))}
          </div>
          <label className="block space-y-1 text-sm"><span>{t('referralManagement.settings.rewardEligibility')}</span><select className="h-10 w-full rounded-md border border-input bg-background px-3" value={form.rewardEligibilityCondition} disabled={mutation.isPending} onChange={(event) => set('rewardEligibilityCondition', event.target.value)}><option value="REGISTRATION_OTP">{t('referralManagement.eligibility.registrationOtp')}</option><option value="FIRST_BOOKING">{t('referralManagement.eligibility.firstBooking')}</option><option value="FIRST_COMPLETED_PAID_BOOKING">{t('referralManagement.eligibility.firstCompletedBooking')}</option></select></label>
        </CardContent></Card>
        <div className="flex justify-end"><Button type="submit" disabled={mutation.isPending}>{mutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{t('referralManagement.save')}</Button></div>
      </form>
      <AlertDialog open={confirmDisable} onOpenChange={setConfirmDisable}>
        <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>{t('referralManagement.settings.disableTitle')}</AlertDialogTitle><AlertDialogDescription>{t('referralManagement.settings.disableDescription')}</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>{t('referralManagement.cancel')}</AlertDialogCancel><AlertDialogAction onClick={() => { set('walletRedemptionEnabled', false); setConfirmDisable(false); }}>{t('referralManagement.settings.confirmDisable')}</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function SettingsPage() {
  const { t } = useLanguage();
  const query = useQuery({
    queryKey: ['admin-referral-management', 'settings'],
    queryFn: ({ signal }) => referralAdminApi.settings(signal),
    retry: 1,
  });
  if (query.isLoading) return <TableSkeleton columns={3} />;
  if (query.isError) return <ErrorState error={query.error} retry={() => void query.refetch()} t={t} />;
  return <SettingsForm key={stringValue(query.data?.updatedAt, String(query.data?.referralRewardEnabled))} initial={objectOf(query.data)} />;
}

export default function AdminReferrals() {
  const { t } = useLanguage();
  const { hasPermission, menus, isLoading } = usePermissionContext();
  const location = useLocation();
  const navigate = useNavigate();
  const canView = hasPermission('referral.view');
  const canReports = hasPermission('referral.view_reports');
  const canWallet = hasPermission('referral.manage_wallet');
  const canSettings = hasPermission('referral.manage_redemption');
  const sectionPermissions: Record<ReferralSection, boolean> = {
    dashboard: canReports,
    referrals: canView,
    campaigns: canView,
    customers: canView,
    wallets: canWallet,
    redemptions: canWallet,
    settings: canSettings,
    reports: canReports,
  };
  const path = location.pathname.replace(/\/+$/, '');
  const segment = path.split('/').pop() || '';
  const requested = (['dashboard', 'referrals', 'campaigns', 'customers', 'wallets', 'redemptions', 'settings', 'reports'] as string[]).includes(segment)
    ? segment as ReferralSection
    : null;
  const referralMenu = menus.find((menu) => menu.path === '/referral-management');
  const authorizedChild = referralMenu?.children?.find((menu) => menu.path && Object.entries(sectionPermissions).some(([section, allowed]) => allowed && menu.path === `/referral-management/${section}`));
  const defaultPath = authorizedChild?.path
    ?? (canReports ? '/referral-management/dashboard' : canView ? '/referral-management/referrals' : canWallet ? '/referral-management/wallets' : canSettings ? '/referral-management/redemption-settings' : '/403');
  if ((path === '/referral-management' || path === '/referral-management/') && isLoading) return <div className="p-8 text-center text-muted-foreground">{t('referralManagement.loading')}</div>;
  if (path === '/referral-management' || path === '/referral-management/') return <Navigate to={defaultPath} replace />;
  if (segment === 'redemption-settings') return sectionPermissions.settings ? <SettingsPage /> : <Navigate to="/403" replace />;
  if (!requested || !sectionPermissions[requested]) return <Navigate to="/403" replace />;

  const openWallet = (customerId: string) => navigate(`/referral-management/wallets?customerId=${encodeURIComponent(customerId)}`);
  const title = t(`referralManagement.pages.${requested}`);
  return (
    <main className="mx-auto w-full max-w-[1600px] space-y-6 p-4 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-xl font-semibold">{t('referralManagement.title')}</h1><p className="text-sm text-muted-foreground">{t('referralManagement.subtitle')}</p></div>
        <div className="flex items-center gap-2 text-xs text-muted-foreground"><Settings2 className="h-4 w-4" />{title}</div>
      </header>
      {requested === 'dashboard' && <DashboardPage />}
      {requested === 'reports' && <DashboardPage reports />}
      {requested === 'referrals' && <ReferralsPage onOpenWallet={openWallet} />}
      {requested === 'campaigns' && <CampaignsPage />}
      {requested === 'customers' && <CustomersPage />}
      {requested === 'wallets' && <WalletsPage />}
      {requested === 'redemptions' && <RedemptionsPage />}
      {requested === 'settings' && <SettingsPage />}
    </main>
  );
}
