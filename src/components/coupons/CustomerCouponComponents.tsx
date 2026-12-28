import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, Copy, Loader2, Search, TicketPercent } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useLanguage } from '@/i18n/useLanguage';
import { customerCouponApi, type CustomerCoupon, type CustomerCouponContext, type CustomerCouponValidation } from '@/services/customerCouponApi';

type CouponFilter = 'all' | 'applicable' | 'expiring' | 'used';
type CouponQueryContext = {
  salonId?: string;
  branchId?: string;
  vendorId?: string;
  serviceIds?: string[];
  amount?: number;
  bookingType?: string;
  paymentMethod?: string;
};

const couponReasonKeys: Record<string, string> = {
  COUPON_MINIMUM_NOT_MET: 'coupons.reason_minimum',
  COUPON_USAGE_LIMIT: 'coupons.reason_usage',
  COUPON_CUSTOMER_LIMIT: 'coupons.reason_customer_limit',
  COUPON_SALON_LIMIT: 'coupons.reason_salon_limit',
  COUPON_BOOKING_TYPE_INELIGIBLE: 'coupons.reason_booking_type',
  COUPON_PAYMENT_METHOD_REQUIRED: 'coupons.reason_payment_required',
  COUPON_PAYMENT_METHOD_INELIGIBLE: 'coupons.reason_payment_method',
  COUPON_CUSTOMER_INELIGIBLE: 'coupons.reason_customer',
};

const asCurrency = (amount: number, language: string) =>
  new Intl.NumberFormat(language === 'hi' ? 'hi-IN' : 'en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(amount);

const asDate = (value: string, language: string) => {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return value;
  return new Intl.DateTimeFormat(language === 'hi' ? 'hi-IN' : 'en-IN', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
};

const errorText = (error: unknown, fallback: string) => {
  const value = error as {
    response?: { data?: { message?: unknown; error?: { message?: unknown } } };
    message?: string;
  };
  const message = value.response?.data?.message || value.response?.data?.error?.message;
  return typeof message === 'string' && message.trim()
    ? message
    : value.message || fallback;
};

function useDebouncedValue(value: string, delay = 250) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

function CouponCard({
  coupon,
  salonName,
  action,
  disabled,
}: {
  coupon: CustomerCoupon;
  salonName?: string;
  action: React.ReactNode;
  disabled?: boolean;
}) {
  const { t, language } = useLanguage();
  const discount = coupon.discountType === 'PERCENTAGE'
    ? `${coupon.discountValue}% ${t('coupons.off')}`
    : `${t('coupons.flat')} ${asCurrency(Number(coupon.discountValue), language)} ${t('coupons.off')}`;
  const reasonKey = coupon.ineligibilityReason ? couponReasonKeys[coupon.ineligibilityReason] : undefined;

  return (
    <Card className="overflow-hidden">
      <CardContent className="space-y-3 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-semibold">{coupon.title || coupon.code}</p>
            <p className="mt-1 inline-flex rounded-md border border-dashed px-2 py-1 font-mono text-sm font-bold tracking-wide">
              {coupon.code}
            </p>
          </div>
          <span className="rounded-full bg-primary/10 px-2.5 py-1 text-sm font-semibold text-primary">{discount}</span>
        </div>
        {coupon.description && <p className="text-sm text-muted-foreground">{coupon.description}</p>}
        <div className="grid gap-x-4 gap-y-1 text-xs text-muted-foreground sm:grid-cols-2">
          <p>{t('coupons.minimum_booking', { amount: asCurrency(Number(coupon.minimumOrderAmount || 0), language) })}</p>
          {coupon.maximumDiscount != null && <p>{t('coupons.maximum_discount', { amount: asCurrency(Number(coupon.maximumDiscount), language) })}</p>}
          <p>{t('coupons.valid_until', { date: asDate(coupon.endAt, language) })}</p>
          <p>{t('coupons.applicable_salon', { salon: salonName || t('coupons.eligible_salons') })}</p>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
          <span className={`text-xs font-medium ${coupon.eligible ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300'}`}>
            {coupon.eligible ? t('coupons.eligible') : t('coupons.ineligible')}
            {!coupon.eligible && reasonKey && <span className="ml-1 font-normal">{t(reasonKey)}</span>}
          </span>
          <div>{action}</div>
        </div>
        {disabled && !coupon.eligible && !reasonKey && coupon.ineligibilityReason && (
          <p className="text-xs text-muted-foreground">{coupon.ineligibilityReason}</p>
        )}
      </CardContent>
    </Card>
  );
}

function CouponFilters({
  value,
  onChange,
  hasUsedCoupons,
}: {
  value: CouponFilter;
  onChange: (value: CouponFilter) => void;
  hasUsedCoupons: boolean;
}) {
  const { t } = useLanguage();
  return (
    <Tabs value={value} onValueChange={(next) => onChange(next as CouponFilter)}>
      <TabsList className="w-full">
        <TabsTrigger value="all">{t('coupons.all')}</TabsTrigger>
        <TabsTrigger value="applicable">{t('coupons.applicable')}</TabsTrigger>
        <TabsTrigger value="expiring">{t('coupons.expiring_soon')}</TabsTrigger>
        {hasUsedCoupons && <TabsTrigger value="used">{t('coupons.used')}</TabsTrigger>}
      </TabsList>
    </Tabs>
  );
}

function filterCoupons(items: CustomerCoupon[], filter: CouponFilter) {
  if (filter === 'applicable') return items.filter((coupon) => coupon.eligible);
  if (filter === 'used') return items.filter((coupon) => coupon.used);
  if (filter === 'expiring') {
    const now = Date.now();
    const week = now + 7 * 24 * 60 * 60 * 1000;
    return items.filter((coupon) => {
      const expiry = Date.parse(coupon.endAt);
      return Number.isFinite(expiry) && expiry >= now && expiry <= week;
    });
  }
  return items;
}

export function CustomerCouponSection({
  context = {},
  salonName,
}: {
  context?: CouponQueryContext;
  salonName?: string;
}) {
  const { t } = useLanguage();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<CouponFilter>('all');
  const [page, setPage] = useState(1);
  const debouncedSearch = useDebouncedValue(search);
  const serviceIds = context.serviceIds?.join(',');
  const { amount, ...contextParams } = context;
  const params = {
    ...contextParams,
    serviceIds,
    ...(amount !== undefined ? { bookingAmount: amount } : {}),
    ...(debouncedSearch.trim() ? { search: debouncedSearch.trim() } : {}),
    page,
    limit: 8,
  };
  const query = useQuery({
    queryKey: ['customer-coupons', context.salonId, context.branchId, context.vendorId, serviceIds, context.amount, context.bookingType, context.paymentMethod, debouncedSearch, page],
    queryFn: ({ signal }) => customerCouponApi.list(params, signal),
  });
  const items = filterCoupons(query.data?.items || [], filter);
  const hasUsedCoupons = Boolean(query.data?.items.some((coupon) => coupon.used));
  const totalPages = query.data?.pagination.totalPages || 1;

  const copyCode = async (coupon: CustomerCoupon) => {
    if (!coupon.eligible) return;
    try {
      await navigator.clipboard.writeText(coupon.code);
      toast.success(t('coupons.code_copied'));
    } catch {
      toast.error(t('coupons.copy_failed'));
    }
  };

  return (
    <section className="mt-6 space-y-3">
      <div>
        <h2 className="text-lg font-semibold">{t('coupons.available_coupons')}</h2>
        <p className="text-sm text-muted-foreground">{t('coupons.section_description')}</p>
      </div>
      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative min-w-0 flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input className="pl-9" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder={t('coupons.search')} />
        </div>
        <CouponFilters value={filter} onChange={(value) => { setFilter(value); setPage(1); }} hasUsedCoupons={hasUsedCoupons} />
      </div>
      {query.isLoading ? (
        <div className="grid gap-3 md:grid-cols-2">
          {[0, 1].map((item) => <div key={item} className="h-40 animate-pulse rounded-xl bg-muted" />)}
        </div>
      ) : query.isError ? (
        <div className="rounded-lg border border-destructive/30 p-5 text-sm text-destructive">
          {t('coupons.load_failed')}
          <Button className="ml-3" size="sm" variant="outline" onClick={() => void query.refetch()}>{t('coupons.retry')}</Button>
        </div>
      ) : items.length ? (
        <>
          <div className="grid gap-3 md:grid-cols-2">
            {items.map((coupon) => (
              <CouponCard
                key={coupon.id}
                coupon={coupon}
                salonName={salonName}
                action={<Button size="sm" variant="outline" disabled={!coupon.eligible} onClick={() => void copyCode(coupon)}><Copy className="mr-2 h-4 w-4" />{t('coupons.copy_code')}</Button>}
              />
            ))}
          </div>
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="text-muted-foreground">{t('coupons.page', { page, total: totalPages })}</span>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>{t('coupons.previous')}</Button>
              <Button size="sm" variant="outline" disabled={page >= totalPages} onClick={() => setPage((current) => current + 1)}>{t('coupons.next')}</Button>
            </div>
          </div>
        </>
      ) : <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">{t('coupons.no_coupons')}</p>}
    </section>
  );
}

export function CustomerCouponPicker({
  context,
  salonName,
  onApplied,
  disabled = false,
}: {
  context: CustomerCouponContext;
  salonName?: string;
  onApplied: (coupon: { code: string; validation: CustomerCouponValidation }) => void;
  disabled?: boolean;
}) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [manualCode, setManualCode] = useState('');
  const [filter, setFilter] = useState<CouponFilter>('all');
  const [page, setPage] = useState(1);
  const [applyingCode, setApplyingCode] = useState('');
  const [applyError, setApplyError] = useState('');
  const debouncedSearch = useDebouncedValue(search);
  const params = useMemo(() => ({
    salonId: context.salonId,
    branchId: context.branchId,
    serviceIds: context.serviceIds?.join(','),
    bookingAmount: context.amount,
    bookingType: context.bookingType,
    paymentMethod: context.paymentMethod,
    ...(debouncedSearch.trim() ? { search: debouncedSearch.trim() } : {}),
    page,
    limit: 10,
  }), [context, debouncedSearch, page]);
  const query = useQuery({
    queryKey: ['customer-coupons', 'picker', params],
    queryFn: ({ signal }) => customerCouponApi.list(params, signal),
    enabled: open,
  });
  const items = filterCoupons(query.data?.items || [], filter);
  const hasUsedCoupons = Boolean(query.data?.items.some((coupon) => coupon.used));
  const totalPages = query.data?.pagination.totalPages || 1;

  const apply = async (rawCode: string) => {
    const code = rawCode.trim();
    if (!code || applyingCode || disabled) return;
    setApplyError('');
    setApplyingCode(code);
    try {
      const validation = await customerCouponApi.validate(code, context);
      onApplied({ code, validation });
      toast.success(t('coupons.applied'));
      setOpen(false);
      setManualCode('');
    } catch (error) {
      const message = errorText(error, t('coupons.apply_failed'));
      setApplyError(message);
      toast.error(message);
    } finally {
      setApplyingCode('');
    }
  };

  return (
    <>
      <Button type="button" variant="outline" disabled={disabled} onClick={() => setOpen(true)}>
        <TicketPercent className="mr-2 h-4 w-4" />{t('coupons.apply_coupon')}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t('coupons.select_coupon')}</DialogTitle>
            <DialogDescription>{t('coupons.picker_description')}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); void apply(manualCode); }}>
              <Input value={manualCode} onChange={(event) => setManualCode(event.target.value)} placeholder={t('coupons.enter_code')} disabled={Boolean(applyingCode)} />
              <Button type="submit" disabled={!manualCode.trim() || Boolean(applyingCode)}>{applyingCode ? <Loader2 className="h-4 w-4 animate-spin" /> : t('coupons.apply_code')}</Button>
            </form>
            {applyError && <p role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">{applyError}</p>}
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input className="pl-9" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder={t('coupons.search')} />
            </div>
            <CouponFilters value={filter} onChange={(value) => { setFilter(value); setPage(1); }} hasUsedCoupons={hasUsedCoupons} />
            <div className="max-h-[45vh] space-y-3 overflow-y-auto pr-1">
              {query.isLoading ? <div className="flex items-center justify-center py-10 text-sm text-muted-foreground"><Loader2 className="mr-2 h-4 w-4 animate-spin" />{t('coupons.loading')}</div>
                : query.isError ? <div className="rounded-lg border border-destructive/30 p-4 text-sm text-destructive">{t('coupons.load_failed')} <Button size="sm" variant="outline" onClick={() => void query.refetch()}>{t('coupons.retry')}</Button></div>
                  : items.length ? items.map((coupon) => (
                    <CouponCard
                      key={coupon.id}
                      coupon={coupon}
                      salonName={salonName}
                      action={<Button size="sm" disabled={!coupon.eligible || Boolean(applyingCode) || disabled} onClick={() => void apply(coupon.code)}>{applyingCode === coupon.code ? <Loader2 className="h-4 w-4 animate-spin" /> : <><Check className="mr-2 h-4 w-4" />{t('coupons.apply')}</>}</Button>}
                      disabled={!coupon.eligible}
                    />
                  )) : <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">{t('coupons.no_coupons')}</p>}
            </div>
            {query.data && query.data.pagination.totalPages > 1 && <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">{t('coupons.page', { page, total: totalPages })}</span>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>{t('coupons.previous')}</Button>
                <Button size="sm" variant="outline" disabled={page >= totalPages} onClick={() => setPage((current) => current + 1)}>{t('coupons.next')}</Button>
              </div>
            </div>}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
