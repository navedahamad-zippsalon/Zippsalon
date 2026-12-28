import { CalendarDays, Check, FileText, Plus, ReceiptText, TrendingDown, TrendingUp, UserRound, Wallet } from 'lucide-react'
import { Link } from 'react-router-dom'
import { usePermissionContext } from '@/components/PermissionGuard'
import { Button } from '@/components/ui/button'
import { useAuthStore } from '@/store/useAuthStore'
import { useLanguage } from '@/i18n/useLanguage'
import type { SupportedLanguage } from '@/i18n/i18n'
import { getExpenseCategoryTranslationKey } from '@/utils/expense-category'
import type { DashboardFilters, DashboardSummary } from '@/services/dashboard.service'

function localeFor(language: SupportedLanguage) {
  if (language === 'hi') return 'hi-IN'
  return 'en-IN'
}

function numberFormat(value: number, locale: string) {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(value)
}

function amount(value: number | null, currency: string, locale: string) {
  if (value === null) return '—'
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency, maximumFractionDigits: 0 }).format(value)
  } catch {
    return `${currency} ${numberFormat(value, locale)}`
  }
}

function greetingKeyFor(timezone: string) {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: timezone }).format(new Date()))
  if (hour < 12) return 'morning'
  if (hour < 17) return 'afternoon'
  return 'evening'
}

function businessDateLabel(date: string, timezone: string, locale: string) {
  const parsed = new Date(`${date}T12:00:00Z`)
  if (Number.isNaN(parsed.getTime())) return date
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: timezone }).format(parsed)
}

function actionHref(path: string, filters: DashboardFilters, admin: boolean, action?: string) {
  const params = new URLSearchParams()
  if (admin && filters.vendorId && filters.vendorId !== 'all' && filters.vendorId !== '__all__') params.set('vendorId', filters.vendorId)
  if (filters.salonId && filters.salonId !== 'all' && filters.salonId !== '__all__') params.set('salonId', filters.salonId)
  if (filters.branchId && filters.branchId !== 'all' && filters.branchId !== '__all__') params.set('branchId', filters.branchId)
  if (action) params.set('action', action)
  const query = params.toString()
  return query ? `${path}?${query}` : path
}

function Metric({
  label,
  value,
  icon,
}: {
  label: string
  value: string
  icon: typeof Wallet
}) {
  const Icon = icon
  return (
    <div className="min-w-0 rounded-xl bg-white/10 px-3 py-2.5">
      <div className="flex items-center gap-2 text-xs text-white/80">
        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="truncate">{label}</span>
      </div>
      <div className="mt-1 truncate text-base font-semibold text-white sm:text-lg">{value}</div>
    </div>
  )
}

function SummaryCard({
  title,
  value,
  description,
  icon: Icon,
  loading,
  loadingLabel,
}: {
  title: string
  value: string
  description: string
  icon: typeof Wallet
  loading: boolean
  loadingLabel: string
}) {
  return (
    <section className="min-w-0 rounded-2xl border border-border bg-card p-4 shadow-sm dark:bg-[#171e2a]">
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-sm font-medium text-muted-foreground">{title}</h2>
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-100 text-violet-700 dark:bg-violet-500/10 dark:text-violet-300">
          <Icon className="h-4 w-4" aria-hidden="true" />
        </span>
      </div>
      {loading ? (
        <div className="mt-3 h-7 w-28 animate-pulse rounded-md bg-muted" aria-label={loadingLabel} />
      ) : (
        <div className="mt-3 truncate text-xl font-bold tracking-tight text-foreground sm:text-2xl" title={value}>{value}</div>
      )}
      <p className="mt-2 min-h-5 text-xs text-muted-foreground">{loading ? <span className="inline-block h-3 w-36 animate-pulse rounded bg-muted" /> : description}</p>
    </section>
  )
}

export function DashboardSummarySection({
  summary,
  filters,
  loading,
  error,
  onRetry,
}: {
  summary?: DashboardSummary
  filters: DashboardFilters
  loading: boolean
  error: boolean
  onRetry: () => void
}) {
  const user = useAuthStore((state) => state.user)
  const { language, t } = useLanguage()
  const { hasPermission, hasModuleAccess } = usePermissionContext()
  const roles = user?.roles ?? []
  const isAdmin = roles.some((role) => role === 'ADMIN' || role === 'SUPER_ADMIN')
  const canSeeRevenue = hasModuleAccess('billing') && (isAdmin || hasPermission('dashboard.revenue.view') || hasPermission('dashboard.view'))
  const canSeeExpenses = hasModuleAccess('expenses') && hasPermission('expenses.view')
  const canSeeBookings = hasModuleAccess('bookings') && hasPermission('bookings.view')
  const canSeeCustomers = hasModuleAccess('customers') && hasPermission('customers.view')
  const canCreateAppointments = canSeeBookings && hasPermission('bookings.create')
  const canCreateCustomers = canSeeCustomers && hasPermission('customers.create')
  const canOpenInvoices = hasModuleAccess('billing') && (hasPermission('billing.view') || hasPermission('billing.invoice.create'))
  const invoiceHref = hasPermission('billing.invoice.create') ? '/billing/create' : '/billing'
  const timezone = summary?.timezone || 'Asia/Kolkata'
  const locale = localeFor(language)
  const displayName = summary?.greeting.displayName.trim()
    || `${user?.firstName ?? ''} ${user?.lastName ?? ''}`.trim()
  const dateLabel = summary ? businessDateLabel(summary.greeting.businessDate, timezone, locale) : ''
  const greetingKey = greetingKeyFor(timezone)

  if (loading || (!summary && !error)) {
    return (
      <section className="mb-5 animate-pulse rounded-3xl bg-gradient-to-r from-[#7138F5] to-[#C51DD8] p-5 sm:p-6" aria-label={t('common.dashboard_summary.loading')}>
        <div className="h-6 w-56 rounded bg-white/20" />
        <div className="mt-2 h-4 w-40 rounded bg-white/15" />
        <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
          {Array.from({ length: 5 }, (_, index) => <div key={index} className="h-16 rounded-xl bg-white/10" />)}
        </div>
        <div className="mt-4 h-10 w-48 rounded-lg bg-white/15" />
        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }, (_, index) => <div key={index} className="h-32 rounded-2xl bg-white/50 dark:bg-white/5" />)}
        </div>
      </section>
    )
  }

  if (error || !summary) {
    return (
      <section className="mb-5 flex flex-col items-start justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200 sm:flex-row sm:items-center">
        <span>{t('common.dashboard_summary.states.error')}</span>
        <Button type="button" variant="outline" size="sm" onClick={onRetry}>{t('common.dashboard_summary.states.retry')}</Button>
      </section>
    )
  }

  const salesComparison = summary.month.salesChangePercentage
  const selectedPeriod = Boolean(filters.startDate || filters.endDate || (filters.period && !['month', 'this_month'].includes(filters.period)))
  const salesTitle = selectedPeriod
    ? t('common.dashboard_summary.metrics.selectedPeriodSales')
    : t('common.dashboard_summary.metrics.monthlySales')
  const expensesTitle = selectedPeriod
    ? t('common.dashboard_summary.metrics.selectedPeriodExpenses')
    : t('common.dashboard_summary.metrics.monthlyExpenses')
  const profitTitle = selectedPeriod
    ? t('common.dashboard_summary.metrics.selectedPeriodProfit')
    : t('common.dashboard_summary.metrics.monthlyProfit')
  const salesComparisonDescription = summary.month.salesAmount === null || summary.month.previousComparableSalesAmount === null
    ? t('common.dashboard_summary.metrics.salesComparisonUnavailable')
    : salesComparison === null
      ? t('common.dashboard_summary.metrics.noComparableSales')
      : t(salesComparison >= 0
        ? 'common.dashboard_summary.metrics.salesComparisonPositive'
        : 'common.dashboard_summary.metrics.salesComparisonNegative', {
        percentage: new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(Math.abs(salesComparison)),
      })
  const expenseCategories = summary.month.expenseCategories ?? []
  const expenseDescription = expenseCategories.length
    ? expenseCategories
      .map((category) => {
        const translationKey = getExpenseCategoryTranslationKey(category)
        return translationKey ? t(`modules.expenses.${translationKey}`) : category
      })
      .join(' · ')
    : t(selectedPeriod
      ? 'common.dashboard_summary.metrics.recordedExpensesSelectedPeriod'
      : 'common.dashboard_summary.metrics.recordedExpenses')
  const inactiveCustomers = summary.month.inactiveCustomerCount

  return (
    <section className="mb-5 space-y-3" aria-label={t('common.dashboard_summary.ariaLabel')}>
      <div className="overflow-hidden rounded-3xl bg-gradient-to-r from-[#7138F5] to-[#C51DD8] p-4 text-white shadow-md sm:p-6">
        <div className="flex flex-col gap-5">
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
            <div className="min-w-0">
              <h2 className="truncate text-xl font-semibold sm:text-2xl">
                {displayName
                  ? t(`common.dashboard_summary.greeting.${greetingKey}`, { name: displayName })
                  : t(`common.dashboard_summary.greeting.${greetingKey}NoName`)} <span aria-hidden="true">👋</span>
              </h2>
              <p className="mt-1 text-sm text-white/80">{t('common.dashboard_summary.todaySummary', { date: dateLabel })}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {canOpenInvoices && (
                <Link
                  to={actionHref(invoiceHref, filters, isAdmin)}
                  title={t('common.dashboard_summary.actions.newBillTitle')}
                  className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-white px-3 py-2 text-sm font-semibold text-violet-700 transition hover:bg-violet-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                >
                  <FileText className="h-4 w-4" aria-hidden="true" /> {t('common.dashboard_summary.actions.newBill')}
                </Link>
              )}
              {canCreateAppointments && (
                <Link
                  to={actionHref('/bookings', filters, isAdmin, 'create')}
                  className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-white/50 bg-white/10 px-3 py-2 text-sm font-semibold text-white transition hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                >
                  <CalendarDays className="h-4 w-4" aria-hidden="true" /> {t('common.dashboard_summary.actions.appointment')}
                </Link>
              )}
              {canCreateCustomers && (
                <Link
                  to={actionHref('/customers', filters, isAdmin, 'create')}
                  className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-white/50 bg-white/10 px-3 py-2 text-sm font-semibold text-white transition hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" /> {t('common.dashboard_summary.actions.newCustomer')}
                </Link>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
            {canSeeRevenue && (
              <>
                <Metric label={t('common.dashboard_summary.todaySales')} value={amount(summary.today.salesAmount, summary.currency, locale)} icon={ReceiptText} />
                <Metric label={t('common.dashboard_summary.cashCollection')} value={amount(summary.today.cashCollected, summary.currency, locale)} icon={Wallet} />
                <Metric label={t('common.dashboard_summary.upiCollection')} value={amount(summary.today.upiCollected, summary.currency, locale)} icon={Wallet} />
              </>
            )}
            {canSeeBookings && (
              <>
                <Metric label={t('common.dashboard_summary.appointments')} value={summary.today.appointmentCount === null ? '—' : t(`common.dashboard_summary.appointmentCount.${summary.today.appointmentCount === 1 ? 'one' : 'other'}`, { count: numberFormat(summary.today.appointmentCount, locale) })} icon={CalendarDays} />
                <Metric label={t('common.dashboard_summary.completedAppointments')} value={summary.today.completedAppointmentCount === null ? '—' : t('common.dashboard_summary.completedAppointmentCount', { count: numberFormat(summary.today.completedAppointmentCount, locale) })} icon={Check} />
              </>
            )}
          </div>
          {canSeeRevenue && (
            <p className="text-xs text-white/75">
              {summary.today.billCount === null
                ? t('common.dashboard_summary.invoiceCountUnavailable')
                : t('common.dashboard_summary.todaySalesBills', { count: numberFormat(summary.today.billCount, locale) })}
            </p>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {canSeeRevenue && (
          <SummaryCard
            title={salesTitle}
            value={amount(summary.month.salesAmount, summary.currency, locale)}
            description={salesComparisonDescription}
            icon={salesComparison !== null && salesComparison < 0 ? TrendingDown : TrendingUp}
            loading={false}
            loadingLabel={t('common.dashboard_summary.loading')}
          />
        )}
        {canSeeExpenses && (
          <SummaryCard
            title={expensesTitle}
            value={amount(summary.month.expenseAmount, summary.currency, locale)}
            description={expenseDescription}
            icon={Wallet}
            loading={false}
            loadingLabel={t('common.dashboard_summary.loading')}
          />
        )}
        {canSeeRevenue && canSeeExpenses && (
          <SummaryCard
            title={profitTitle}
            value={amount(summary.month.approximateProfit, summary.currency, locale)}
            description={summary.month.approximateProfit === null
              ? t('common.dashboard_summary.metrics.profitUnavailable')
              : t('common.dashboard_summary.metrics.salesMinusExpenses')}
            icon={TrendingUp}
            loading={false}
            loadingLabel={t('common.dashboard_summary.loading')}
          />
        )}
        {canSeeCustomers && (
          <SummaryCard
            title={t('common.dashboard_summary.metrics.totalCustomers')}
            value={summary.month.customerCount === null ? '—' : numberFormat(summary.month.customerCount, locale)}
            description={inactiveCustomers === null
              ? t('common.dashboard_summary.metrics.inactiveCustomersUnavailable')
              : t(`common.dashboard_summary.metrics.inactiveCustomers.${inactiveCustomers === 1 ? 'one' : 'other'}`, {
                count: numberFormat(inactiveCustomers, locale),
                days: numberFormat(45, locale),
              })}
            icon={UserRound}
            loading={false}
            loadingLabel={t('common.dashboard_summary.loading')}
          />
        )}
      </div>
    </section>
  )
}
