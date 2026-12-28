import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router-dom'
import { format, isValid, parseISO } from 'date-fns'
import { AlertCircle, BadgeCheck, Ban, CalendarDays, CalendarRange, ChevronDown, Clock3, CreditCard, Filter, Loader2, Package, Receipt, RefreshCw, Star, TrendingUp, UserPlus, Users, WalletCards, X, type LucideIcon } from 'lucide-react'
import { dashboardService, type DashboardFilters, type DashboardPayload, type DashboardRecord } from '@/services/dashboard.service'
import { DashboardSummarySection } from '@/components/dashboard/DashboardSummary'
import { useAuthStore } from '@/store/useAuthStore'
import { usePermissionContext } from '@/components/PermissionGuard'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Calendar } from '@/components/ui/calendar'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import SearchableSelect from '@/components/filters/SearchableSelect'
import { normalizeFilters } from '@/lib/filter-utils'
import { staffService } from '@/services/staff.service'
import { useLanguage } from '@/i18n/useLanguage'

type Option = { id: string; name: string; parentId?: string }
type DashboardMetric = {
  title: string
  value: unknown
  icon: LucideIcon
  module: string
  permission: string
  formatter: 'number' | 'currency' | 'percent'
  trend?: number
  trendLabel?: string
}
const filterKeys: Array<keyof DashboardFilters> = ['country', 'city', 'vendorId', 'salonId', 'branchId', 'staffId', 'status', 'bookingStatus', 'startDate', 'endDate', 'period', 'search']

const readUrlFilters = (params: URLSearchParams): DashboardFilters => Object.fromEntries(filterKeys.map((key) => [key, params.get(key) || undefined]).filter(([, value]) => value)) as DashboardFilters
const serializeFilters = (filters: DashboardFilters) => JSON.stringify(Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== undefined && value !== null && value !== '')))
const statusOf = (error: unknown) => (error as { response?: { status?: number } })?.response?.status
const messageOf = (error: unknown) => (error as { response?: { data?: { message?: string } } })?.response?.data?.message

const asNumber = (value: unknown): number => {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '') {
    const numericValue = Number(value.replace(/[^0-9.-]/g, ''))
    return Number.isFinite(numericValue) ? numericValue : 0
  }
  return 0
}

const getValue = (record: DashboardRecord | undefined, ...keys: string[]): unknown => {
  if (!record || typeof record !== 'object') return undefined
  const seen = new Set<unknown>()
  const queue = [record]
  while (queue.length) {
    const current = queue.shift()
    if (!current || typeof current !== 'object' || seen.has(current)) continue
    seen.add(current)
    for (const key of keys) {
      const direct = (current as Record<string, unknown>)[key]
      if (direct !== undefined) return direct
      const snake = key.replace(/[A-Z]/g, (match) => `_${match.toLowerCase()}`)
      if (snake !== key && (current as Record<string, unknown>)[snake] !== undefined) return (current as Record<string, unknown>)[snake]
      const camel = key.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase())
      if (camel !== key && (current as Record<string, unknown>)[camel] !== undefined) return (current as Record<string, unknown>)[camel]
    }
    queue.push(...Object.values(current as Record<string, unknown>).filter((item): item is DashboardRecord => !!item && typeof item === 'object'))
  }
  return undefined
}

const listAt = (payload: DashboardRecord | undefined, ...keys: string[]): DashboardRecord[] => {
  const value = getValue(payload, ...keys)
  return Array.isArray(value)
    ? value.filter((item): item is DashboardRecord => !!item && typeof item === 'object')
    : []
}

const asOptions = (value: unknown): Option[] => {
  if (!Array.isArray(value)) return []
  return value.map((rawItem: unknown) => {
    const item = rawItem as Record<string, unknown>
    const id = String(item.id ?? item.value ?? item.code ?? item.name ?? item.label ?? item.slug ?? '')
    const name = String(item.name ?? item.label ?? item.title ?? item.city ?? item.country ?? item.value ?? '')
    const parentId = item.parentId ?? item.parent_id
    return { id, name, parentId: parentId ? String(parentId) : undefined }
  }).filter((item) => item.id && item.name)
}

const formatNumber = (value: unknown) => {
  const numeric = Number(value ?? 0)
  if (!Number.isFinite(numeric)) return '0'
  return numeric.toLocaleString('en-IN')
}

const formatCurrency = (value: unknown) => {
  const numeric = Number(value ?? 0)
  if (!Number.isFinite(numeric)) return '₹0'
  return `₹${numeric.toLocaleString('en-IN')}`
}

const formatPercent = (value: unknown) => {
  const numeric = Number(value ?? 0)
  if (!Number.isFinite(numeric)) return '0%'
  return `${numeric.toFixed(0)}%`
}

const periodName = (period?: string) => {
  const labels: Record<string, string> = {
    today: 'Today',
    yesterday: 'Yesterday',
    this_week: 'This Week',
    last_week: 'Last Week',
    this_month: 'This Month',
    last_month: 'Last Month',
    last_3_months: 'Last 3 Months',
    last_6_months: 'Last 6 Months',
    this_year: 'This Year',
    last_year: 'Last Year',
    custom: 'Custom Date Range',
  }
  return labels[period || 'this_month'] || 'This Month'
}

const formatDateLabel = (value: unknown) => {
  if (!value) return '—'
  const date = typeof value === 'string' ? new Date(value) : value instanceof Date ? value : null
  if (!date || Number.isNaN(date.getTime())) return String(value)
  return format(date, 'dd MMM')
}

const formatTimeValue = (value: unknown) => {
  if (!value) return '—'
  if (typeof value === 'string') {
    const parsed = new Date(value)
    if (!Number.isNaN(parsed.getTime())) return format(parsed, 'hh:mm a')
    return value
  }
  return String(value)
}

const getPercent = (value: number, total: number) => {
  if (!total || !Number.isFinite(value) || !Number.isFinite(total)) return 0
  return (value / total) * 100
}

const getAvatarInitials = (name?: string) => {
  if (!name) return '?'
  return name.split(' ').filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('') || '?'
}

export default function DashboardPage() {
  const { user } = useAuthStore()
  const { hasPermission, hasModuleAccess, isLoading: permissionsLoading } = usePermissionContext()
  const isAdmin = Boolean(user?.roles?.some((role) => ['ADMIN', 'SUPER_ADMIN'].includes(role)))
  const isVendor = Boolean(user?.roles?.includes('VENDOR'))
  const hasBranchAccess = hasModuleAccess('branches')
  const hasBillingAccess = hasModuleAccess('billing')
  const hasBookingAccess = hasModuleAccess('bookings')
  const hasCustomerAccess = hasModuleAccess('customers')
  const hasInventoryAccess = hasModuleAccess('inventory')
  const hasStaffAccess = hasModuleAccess('staff')
  const hasReviewAccess = hasPermission('review.view') || hasPermission('reviews.view') || (isAdmin && hasPermission('review-manage.view'))
  const canManageReviews = isAdmin && hasPermission('review-manage.view')
  const hasServiceAccess = hasModuleAccess('services')
  const hasExpenseAccess = hasModuleAccess('expenses')
  const [urlParams, setUrlParams] = useSearchParams()
  const initialFilters = readUrlFilters(urlParams)
  const initial = { ...initialFilters, period: initialFilters.period || (initialFilters.startDate || initialFilters.endDate ? 'custom' : 'this_month') }
  const [draft, setDraft] = useState<DashboardFilters>(initial)
  const [applied, setApplied] = useState<DashboardFilters>(initial)

  const filterScope = { country: draft.country, city: draft.city, vendorId: draft.vendorId, salonId: draft.salonId, branchId: hasBranchAccess ? draft.branchId : undefined, staffId: draft.staffId }
  const effectiveApplied = hasBranchAccess ? applied : { ...applied, branchId: undefined }
  const filterScopeKey = useMemo(() => serializeFilters(filterScope), [filterScope.country, filterScope.city, filterScope.vendorId, filterScope.salonId, filterScope.branchId, filterScope.staffId])
  const appliedKey = useMemo(() => serializeFilters(effectiveApplied), [effectiveApplied.country, effectiveApplied.city, effectiveApplied.vendorId, effectiveApplied.salonId, effectiveApplied.branchId, effectiveApplied.staffId, effectiveApplied.startDate, effectiveApplied.endDate, effectiveApplied.status, effectiveApplied.bookingStatus, effectiveApplied.period, effectiveApplied.search])
  const filtersQuery = useQuery<DashboardPayload>({ queryKey: ['dashboard-filters', filterScopeKey], queryFn: ({ signal }) => dashboardService.getFilters(filterScope, signal), staleTime: 30000, retry: false })
  const statsQuery = useQuery<DashboardPayload>({
    queryKey: ['dashboard', appliedKey],
    queryFn: ({ signal }) => dashboardService.getStats(effectiveApplied, signal),
    staleTime: 15000,
    refetchInterval: 60000,
    refetchOnWindowFocus: true,
    retry: false,
  })
  const filterData = (filtersQuery.isFetching ? {} : filtersQuery.data || {}) as DashboardRecord
  const countries = asOptions(getValue(filterData, 'countries', 'country'))
  const cities = asOptions(getValue(filterData, 'cities', 'city'))
  const salons = asOptions(getValue(filterData, 'salons', 'salon'))
  const branches = asOptions(getValue(filterData, 'branches', 'branch'))
  const vendors = asOptions(getValue(filterData, 'vendors', 'vendor'))
  const staff = asOptions(getValue(filterData, 'staff', 'staffMembers', 'staff_members'))
  const rawStatuses = getValue(filterData, 'statuses', 'status')
  const statuses = asOptions(rawStatuses).length ? asOptions(rawStatuses) : (Array.isArray(rawStatuses) ? rawStatuses.map((item) => ({ id: String(item), name: String(item) })) : [])

  const filterPayload = (filtersQuery.data as DashboardRecord | undefined)?.filters as DashboardRecord | undefined
  const normalizedCountries = countries.length ? countries : asOptions(filterPayload?.countries)
  const normalizedCities = cities.length ? cities : asOptions(filterPayload?.cities)
  const normalizedSalons = salons.length ? salons : asOptions(filterPayload?.salons)
  const normalizedBranches = branches.length ? branches : asOptions(filterPayload?.branches)
  const normalizedVendors = vendors.length ? vendors : asOptions(filterPayload?.vendors)
  const normalizedStaff = staff.length ? staff : asOptions(filterPayload?.staff)
  const normalizedStatuses = statuses.length ? statuses : asOptions(filterPayload?.statuses)
  const can = (permission: string) => Boolean(hasPermission(permission) || (!permission && true) || isAdmin || isVendor)

  const updateDraft = (key: keyof DashboardFilters, value: string) => {
    setDraft((current) => {
      const next = { ...current, [key]: value || undefined }
      const dependents: Record<string, string[]> = { country: ['city', 'vendorId', 'salonId', 'branchId', 'staffId'], city: ['vendorId', 'salonId', 'branchId', 'staffId'], vendorId: ['salonId', 'branchId', 'staffId'], salonId: ['branchId', 'staffId'], branchId: ['staffId'] }
      dependents[key]?.forEach((dependent) => { next[dependent as keyof DashboardFilters] = undefined })
      if (key === 'period') {
        if (value !== 'custom' || current.period !== 'custom') {
          next.startDate = undefined
          next.endDate = undefined
        }
      }
      return next
    })
  }

  const apply = () => {
    const normalized = normalizeFilters(hasBranchAccess ? draft : { ...draft, branchId: undefined }) as DashboardFilters
    const next = new URLSearchParams()
    filterKeys.forEach((key) => { if (normalized[key]) next.set(key, String(normalized[key])) })
    setApplied(normalized)
    setUrlParams(next)
  }

  useEffect(() => {
    if (permissionsLoading || hasBranchAccess) return
    if (draft.branchId) setDraft((current) => ({ ...current, branchId: undefined }))
    if (applied.branchId) setApplied((current) => ({ ...current, branchId: undefined }))
    if (urlParams.has('branchId')) {
      const next = new URLSearchParams(urlParams)
      next.delete('branchId')
      setUrlParams(next, { replace: true })
    }
  }, [applied.branchId, draft.branchId, hasBranchAccess, permissionsLoading, setUrlParams, urlParams])

  const reset = () => {
    const defaults: DashboardFilters = { period: 'this_month' }
    setDraft(defaults)
    setApplied(defaults)
    setUrlParams(defaults)
  }

  const summary = (getValue(statsQuery.data, 'summary', 'stats', 'dashboardSummary', 'overview') as DashboardRecord | undefined) || {}
  const charts = statsQuery.data?.charts || {}
  const bookingAnalytics = statsQuery.data?.bookingAnalytics || {}
  const revenueAnalytics = statsQuery.data?.revenueAnalytics || {}
  const customerAnalytics = statsQuery.data?.customerAnalytics || {}
  const staffAnalytics = statsQuery.data?.staffAnalytics || {}
  const serviceAnalytics = statsQuery.data?.serviceAnalytics || {}
  const inventoryAnalytics = statsQuery.data?.inventoryAnalytics || {}
  const expenseAnalytics = statsQuery.data?.expenseAnalytics || {}
  const reviewAnalytics = statsQuery.data?.reviewAnalytics || {}
  const comparisons = statsQuery.data?.comparisons || {}
  const revenueTrend = listAt(charts, 'revenueTrends')
  const bookingTrend = listAt(charts, 'bookingTrends')
  const customerGrowth = listAt(charts, 'customerGrowth')
  const bookingStatus = listAt(charts, 'bookingStatusDistribution')
  const paymentMethods = listAt(charts, 'paymentMethodDistribution')
  const monthlyRevenue = listAt(charts, 'monthlyRevenueComparison')
  const expenseTrend = listAt(charts, 'expenseTrends').length ? listAt(charts, 'expenseTrends') : listAt(expenseAnalytics, 'trend')
  const customerRetention = listAt(charts, 'customerRetention')
  const topServices = listAt(charts, 'topServices').length ? listAt(charts, 'topServices') : listAt(serviceAnalytics, 'mostBooked')
  const topStaff = listAt(charts, 'staffPerformance')
  const todaySchedule = listAt(statsQuery.data, 'todaySchedule', 'today_schedule', 'schedule', 'appointments', 'appointmentSchedule', 'bookings', 'recentBookings', 'recent_bookings')
  const recentCustomers = listAt(statsQuery.data, 'recentCustomers', 'recent_customers', 'customerActivity', 'customer_activity', 'customers', 'latestCustomers', 'customerList', 'recentCustomersList')
  const recentBookings = listAt(statsQuery.data, 'recentBookings', 'recent_bookings', 'bookings', 'appointments', 'todaySchedule', 'today_schedule', 'schedule')
  const recentActivities = listAt(statsQuery.data, 'recentActivities', 'recent_activities')
  const branchPerformance = listAt(statsQuery.data, 'branchPerformance', 'branch_performance', 'branches', 'branchAnalytics', 'branch_analytics', 'branchSummary', 'branch_summary')
  const comparisonPercent = (key: string) => {
    const comparison = getValue(comparisons, key) as DashboardRecord | undefined
    const percentage = getValue(comparison, 'growthPercentage')
    return percentage === null || percentage === undefined || !Number.isFinite(Number(percentage)) ? undefined : Number(percentage)
  }
  const metric = (title: string, value: unknown, icon: LucideIcon, module: string, permission: string, formatter: 'number' | 'currency' | 'percent' = 'number', trend?: number): DashboardMetric => ({
    title, value: value ?? 0, icon, module, permission, formatter, trend, trendLabel: 'vs previous period',
  })
  const metricsByGroup: Array<{ title: string; metrics: DashboardMetric[] }> = [
    { title: 'Bookings', metrics: [
      metric('Total Bookings', getValue(bookingAnalytics, 'total'), CalendarRange, 'bookings', 'bookings.view', 'number', comparisonPercent('bookings')),
      metric('Completed', getValue(bookingAnalytics, 'completed'), BadgeCheck, 'bookings', 'bookings.view'),
      metric('Pending', getValue(bookingAnalytics, 'pending'), Clock3, 'bookings', 'bookings.view'),
      metric('Confirmed', getValue(bookingAnalytics, 'confirmed'), CalendarDays, 'bookings', 'bookings.view'),
      metric('Cancelled', getValue(bookingAnalytics, 'cancelled'), Ban, 'bookings', 'bookings.view'),
      metric('Upcoming', getValue(bookingAnalytics, 'upcoming'), CalendarRange, 'bookings', 'bookings.view'),
      metric('No Show', getValue(bookingAnalytics, 'noShow'), Users, 'bookings', 'bookings.view'),
    ] },
    { title: 'Revenue', metrics: [
      metric('Total Revenue', getValue(revenueAnalytics, 'revenue'), WalletCards, 'billing', 'dashboard.revenue.view', 'currency', comparisonPercent('revenue')),
      metric("Today's Revenue", getValue(summary, 'todayRevenue'), WalletCards, 'billing', 'dashboard.revenue.view', 'currency'),
      metric('Monthly Revenue', getValue(summary, 'monthlyRevenue'), WalletCards, 'billing', 'dashboard.revenue.view', 'currency'),
      metric('Previous Period Revenue', getValue(getValue(revenueAnalytics, 'comparison') as DashboardRecord, 'previous'), TrendingUp, 'billing', 'dashboard.revenue.view', 'currency'),
      metric('Paid Amount', getValue(revenueAnalytics, 'paid'), CreditCard, 'billing', 'dashboard.revenue.view', 'currency'),
      metric('Pending Amount', getValue(revenueAnalytics, 'pending'), Clock3, 'billing', 'dashboard.revenue.view', 'currency'),
      metric('Refunds', getValue(revenueAnalytics, 'refunded'), RefreshCw, 'billing', 'dashboard.revenue.view', 'currency'),
      metric('Average Bill', getValue(revenueAnalytics, 'averageBillAmount'), Receipt, 'billing', 'dashboard.revenue.view', 'currency'),
    ] },
    { title: 'Customers', metrics: [
      metric('Total Customers', getValue(customerAnalytics, 'total'), Users, 'customers', 'customers.view'),
      metric('New Customers', getValue(customerAnalytics, 'new'), UserPlus, 'customers', 'customers.view', 'number', comparisonPercent('newCustomers')),
      metric('Returning Customers', getValue(customerAnalytics, 'returning'), Users, 'customers', 'customers.view'),
      metric('Active Customers', getValue(customerAnalytics, 'active'), BadgeCheck, 'customers', 'customers.view'),
    ] },
    { title: 'Staff', metrics: [
      metric('Total Staff', getValue(staffAnalytics, 'total'), Users, 'staff', 'staff.view'),
      metric('Active Staff', getValue(staffAnalytics, 'active'), BadgeCheck, 'staff', 'staff.view'),
    ] },
    { title: 'Inventory', metrics: [
      metric('Total Products', getValue(inventoryAnalytics, 'totalProducts'), Package, 'inventory', 'inventory.view'),
      metric('Low Stock', getValue(inventoryAnalytics, 'lowStock'), Package, 'inventory', 'inventory.view'),
      metric('Out of Stock', getValue(inventoryAnalytics, 'outOfStock'), Package, 'inventory', 'inventory.view'),
    ] },
    { title: 'Reviews', metrics: [
      metric('Total Reviews', getValue(reviewAnalytics, 'total'), Star, 'reviews', 'reviews.view'),
      metric('Average Rating', getValue(reviewAnalytics, 'averageRating'), Star, 'reviews', 'reviews.view', 'number'),
      metric('Published Reviews', getValue(reviewAnalytics, 'published'), BadgeCheck, 'reviews', 'reviews.view'),
      metric('Pending Reviews', getValue(reviewAnalytics, 'pending'), Clock3, 'reviews', 'reviews.view'),
    ] },
  ]
  const periodLabel = effectiveApplied.period === 'custom' && effectiveApplied.startDate && effectiveApplied.endDate
    ? `${format(parseISO(effectiveApplied.startDate), 'dd MMM yyyy')} - ${format(parseISO(effectiveApplied.endDate), 'dd MMM yyyy')}`
    : periodName(effectiveApplied.period)

  return (
    <div className="min-h-screen bg-[#f5f6f8] text-foreground dark:bg-[#0f1115] dark:text-foreground">
      <div className="mx-auto max-w-[1600px] px-3 py-4 md:px-5 xl:px-6">
        <div className="rounded-2xl border border-border/60 bg-white/90 p-3 shadow-[0_1px_0_rgba(15,23,42,0.04)] backdrop-blur-sm dark:bg-[#151a23]/90">
          {/* <header className="mb-4 flex flex-col gap-3 border-b border-border/70 pb-3 xl:flex-row xl:items-center xl:justify-between">
            <div className="flex items-center gap-3">
              <div>
                <div className="rounded-xl bg-gradient-to-br from-violet-600 to-violet-500 px-3 py-2 text-sm font-semibold text-white shadow-sm">{dashboardTitle}</div>
                <p className="mt-2 text-xs text-muted-foreground">{t('application.dashboard.welcome_description')}</p>
              </div>
            </div>

            <div className="flex w-full max-w-xl items-center gap-3 xl:justify-end"> */}
              {/* <div className="relative w-full max-w-md">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  aria-label="Search dashboard"
                  placeholder="Search customer, service, staff..."
                  className="h-11 w-full rounded-xl border border-border bg-background pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-violet-200 dark:focus:ring-violet-900"
                />
              </div> */}
              {/* <Button variant="outline" size="icon" aria-label="Change portal" className="h-11 w-11 rounded-xl border border-border bg-background text-muted-foreground">
                <RefreshCw className="h-4 w-4" />
              </Button>
              <Button variant="outline" size="icon" aria-label="Theme" className="h-11 w-11 rounded-xl border border-border bg-background text-muted-foreground">
                <Moon className="h-4 w-4" />
              </Button>
              <Button variant="outline" size="icon" aria-label="Notifications" className="h-11 w-11 rounded-xl border border-border bg-background text-muted-foreground">
                <LogOut className="h-4 w-4 rotate-180" />
              </Button> */}
              {/* <div className="flex items-center gap-3 rounded-xl border border-border bg-background px-2 py-1.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-violet-500 to-violet-700 text-xs font-semibold text-white">
                  {getAvatarInitials(`${user?.firstName || 'P'} ${user?.lastName || 'S'}`)}
                </div>
                <div className="hidden text-left sm:block">
                  <p className="text-sm font-semibold leading-none">{user?.firstName || 'Priya'} {user?.lastName || 'Sharma'}</p>
                  <p className="text-[11px] text-muted-foreground">{user?.email || 'gla...'}</p>
                </div>
              </div>
            </div>
          </header> */}

          {(isAdmin || isVendor) && (
            <DashboardSummarySection
              summary={statsQuery.data?.dashboardSummary}
              filters={effectiveApplied}
              loading={statsQuery.isLoading}
              error={statsQuery.isError}
              onRetry={() => { void statsQuery.refetch() }}
            />
          )}

          {isVendor && <VendorAdvertisements />}
          {statsQuery.isFetching && !statsQuery.isLoading && <div className="mb-3 flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" />Refreshing dashboard data…</div>}

          <div className="mb-5">
            <DashboardFilterBar
              draft={draft}
              applied={applied}
              isAdmin={isAdmin}
              isVendor={isVendor}
              canViewSalons={can('salons.view')}
              canViewBranches={hasBranchAccess}
              canViewStaff={can('staff.view')}
              options={{ countries: normalizedCountries, cities: normalizedCities, vendors: normalizedVendors, salons: normalizedSalons, branches: normalizedBranches, staff: normalizedStaff, statuses: normalizedStatuses }}
              loading={filtersQuery.isFetching}
              dashboardLoading={statsQuery.isFetching}
              filterError={Boolean(filtersQuery.error)}
              onChange={updateDraft}
              onApply={apply}
              onReset={reset}
              onRemove={(key) => {
                const next = { ...applied, [key]: undefined }
                if (key === 'startDate' || key === 'endDate') {
                  next.startDate = undefined
                  next.endDate = undefined
                }
                const dependents: Record<string, string[]> = { country: ['city', 'vendorId', 'salonId', 'branchId', 'staffId'], city: ['vendorId', 'salonId', 'branchId', 'staffId'], vendorId: ['salonId', 'branchId', 'staffId'], salonId: ['branchId', 'staffId'], branchId: ['staffId'] }
                dependents[key]?.forEach((dependent) => { next[dependent as keyof DashboardFilters] = undefined })
                setDraft(next)
                setApplied(next)
                const params = new URLSearchParams()
                filterKeys.forEach((filterKey) => { if (next[filterKey]) params.set(filterKey, String(next[filterKey])) })
                setUrlParams(params)
              }}
            />
          </div>

          {statsQuery.isError ? (
            <ErrorState status={statusOf(statsQuery.error)} message={messageOf(statsQuery.error)} retry={() => statsQuery.refetch()} />
          ) : (
            <>
              <div className="space-y-5">
                {metricsByGroup.map((group) => {
                  const visibleMetrics = group.metrics.filter((item) => (item.module === 'reviews' ? hasReviewAccess : hasModuleAccess(item.module)) && can(item.permission))
                  if (!visibleMetrics.length) return null
                  return (
                    <section key={group.title}>
                      <h2 className="mb-2 text-sm font-semibold text-foreground">{group.title}</h2>
                      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                        {visibleMetrics.map((item) => (
                          <DashboardMetricCard
                            key={item.title}
                            title={item.title}
                            value={item.value}
                            icon={item.icon}
                            trend={item.trend}
                            trendLabel={item.trendLabel}
                            loading={statsQuery.isLoading}
                            formatter={(value) => item.formatter === 'currency'
                              ? formatCurrency(value)
                              : item.formatter === 'percent'
                                ? formatPercent(value)
                                : formatNumber(value)}
                          />
                        ))}
                      </div>
                    </section>
                  )
                })}
              </div>

              <div className="mt-5 grid gap-3 lg:grid-cols-2">
                {hasBillingAccess && <AnalyticsTrendChart title="Revenue Trends" data={revenueTrend} valueKey="revenue" loading={statsQuery.isLoading} periodLabel={periodLabel} currency />}
                {hasBookingAccess && <AnalyticsTrendChart title="Booking Trends" data={bookingTrend} valueKey="bookings" loading={statsQuery.isLoading} periodLabel={periodLabel} />}
                {hasCustomerAccess && <AnalyticsTrendChart title="Customer Growth" data={customerGrowth} valueKey="customers" loading={statsQuery.isLoading} periodLabel={periodLabel} />}
                {hasBookingAccess && <AnalyticsBarChart title="Booking Status" data={bookingStatus} labelKey="status" valueKey="count" loading={statsQuery.isLoading} />}
                {hasBillingAccess && <AnalyticsBarChart title="Payment Methods" data={paymentMethods} labelKey="method" valueKey="amount" loading={statsQuery.isLoading} currency />}
                {hasServiceAccess && <AnalyticsBarChart title="Top Services" data={topServices} labelKey="serviceName" valueKey="bookingCount" loading={statsQuery.isLoading} />}
                {hasServiceAccess && hasBillingAccess && <ServiceRevenueChart data={topServices} loading={statsQuery.isLoading} periodLabel={periodLabel} />}
                {hasStaffAccess && <AnalyticsBarChart title="Staff Performance" data={topStaff} labelKey="staffName" valueKey="completedBookings" loading={statsQuery.isLoading} />}
                {hasBillingAccess && <MonthlyRevenueChart data={monthlyRevenue} loading={statsQuery.isLoading} />}
                {hasExpenseAccess && <AnalyticsTrendChart title="Expense Trends" data={expenseTrend} valueKey="amount" loading={statsQuery.isLoading} periodLabel={periodLabel} currency />}
                {hasCustomerAccess && <AnalyticsBarChart title="Customer Retention" data={customerRetention} labelKey="segment" valueKey="count" loading={statsQuery.isLoading} />}
              </div>

              <div className="mt-4 grid gap-3 xl:grid-cols-[1.7fr_0.8fr]">
                {hasBillingAccess && <RevenueOverviewChart data={revenueTrend} loading={statsQuery.isLoading} periodLabel={periodLabel} />}
                <QuickActions />
              </div>

              <div className="mt-4 grid gap-3 xl:grid-cols-[1.7fr_1fr_1.2fr]">
                {hasBookingAccess && <TodaySchedule data={todaySchedule} loading={statsQuery.isLoading} />}
                {hasStaffAccess && hasBillingAccess && <TopPerformers data={topStaff} loading={statsQuery.isLoading} periodLabel={periodLabel} />}
                {hasCustomerAccess && <RecentCustomers data={recentCustomers} loading={statsQuery.isLoading} />}
              </div>

              <div className="mt-4 grid gap-3 xl:grid-cols-[1.7fr_1.1fr]">
                <div className="space-y-5">
                  {hasBranchAccess && branchPerformance.length > 0 && <BranchPerformance data={branchPerformance} loading={statsQuery.isLoading} />}
                  {hasBookingAccess && <RecentBookingsTable data={recentBookings} loading={statsQuery.isLoading} />}
                </div>
                <div className="space-y-5">
                  {hasInventoryAccess && <InventoryOverview data={inventoryAnalytics} loading={statsQuery.isLoading} />}
                  {hasReviewAccess && <RecentReviews data={listAt(statsQuery.data, 'recentReviews', 'recent_reviews')} loading={statsQuery.isLoading} canManage={canManageReviews} />}
                  {(hasBookingAccess || hasReviewAccess) && <RecentActivityPanel data={recentActivities.filter((activity) => String(getValue(activity, 'type') || '').toUpperCase() === 'BOOKING' ? hasBookingAccess : hasReviewAccess)} loading={statsQuery.isLoading} />}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

function DashboardMetricCard({
  title,
  value,
  icon: Icon,
  trend,
  trendLabel,
  loading,
  formatter,
}: {
  title: string
  value: unknown
  icon: LucideIcon
  trend?: number
  trendLabel?: string
  loading: boolean
  formatter?: (value: unknown) => string
}) {
  const hasTrend = trend !== undefined && Number.isFinite(trend)
  const isPositive = Number(trend ?? 0) >= 0
  const formattedValue = formatter ? formatter(value) : String(value ?? 0)

  return (
    <div className="rounded-2xl border border-border bg-card p-3 shadow-sm transition-all hover:shadow-md dark:bg-[#171e2a]">
      <div className="mb-2 flex items-center justify-between">
        <p className="text-xs font-semibold uppercase tracking-wide text-foreground/80">{title}</p>
        <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-violet-100 text-violet-700 dark:bg-violet-500/10 dark:text-violet-300">
          <Icon className="h-4 w-4" />
        </div>
      </div>

      {loading ? (
        <div className="h-7 w-20 animate-pulse rounded-lg bg-muted" />
      ) : (
        <div className="text-xl font-bold tracking-tight text-foreground">{formattedValue}</div>
      )}

      {hasTrend && <div className="mt-2 flex items-center gap-2 text-[10px]">
        <span className={`inline-flex items-center rounded-full px-1.5 py-0.5 font-medium ${isPositive ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300' : 'bg-rose-100 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300'}`}>
          {isPositive ? '+' : '-'}{Math.abs(trend).toFixed(0)}%
        </span>
        <span className="text-muted-foreground">{trendLabel || 'vs previous period'}</span>
      </div>}
    </div>
  )
}

function RevenueOverviewChart({ data, loading, periodLabel }: { data: DashboardRecord[]; loading: boolean; periodLabel: string }) {
  const { t } = useLanguage()
  if (loading) return <ChartSkeleton />
  if (!data.length) return <EmptyChartState title={t('application.dashboard.revenue_overview')} message={t('application.dashboard.revenue_empty')} />

  const values = data.map((item) => asNumber(getValue(item, 'revenue', 'amount', 'paid', 'total')))
  const maxValue = Math.max(...values, 1)
  const minValue = Math.min(...values, 0)
  const width = 760
  const height = 260
  const padding = 26
  const points = values.map((value, index) => {
    const x = padding + (index * (width - padding * 2)) / Math.max(values.length - 1, 1)
    const ratio = (value - minValue) / Math.max(maxValue - minValue, 1)
    const y = height - padding - ratio * (height - padding * 2)
    return { x, y, value }
  })
  const linePath = points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`).join(' ')
  const areaPath = `${linePath} L ${points[points.length - 1]?.x ?? width - padding} ${height - padding} L ${points[0]?.x ?? padding} ${height - padding} Z`

  return (
    <section className="rounded-2xl border border-border bg-card p-2.5 shadow-sm dark:bg-[#171e2a]">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-foreground">{t('application.dashboard.revenue_overview')}</h2>
        <span className="rounded-md border border-border bg-background px-1.5 py-0.5 text-[10px] text-muted-foreground">{periodLabel}</span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="h-48 w-full overflow-visible">
        {[0, 1, 2, 3].map((tick) => {
          const y = padding + ((height - padding * 2) / 3) * tick
          return <line key={tick} x1={padding} y1={y} x2={width - padding} y2={y} stroke="rgba(148,163,184,0.25)" strokeDasharray="4 4" />
        })}
        <path d={areaPath} fill="url(#revenue-area-gradient)" opacity="0.8" />
        <path d={linePath} fill="none" stroke="#7c3aed" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        {points.map((point, index) => (
          <g key={`${point.x}-${index}`}>
            <circle cx={point.x} cy={point.y} r="4" fill="#fff" stroke="#7c3aed" strokeWidth="2" />
            <text x={point.x} y={height - 8} textAnchor="middle" fill="currentColor" fontSize="8" className="fill-muted-foreground">{formatDateLabel(data[index]?.date ?? data[index]?.label ?? data[index]?.period ?? '')}</text>
          </g>
        ))}
        <defs>
          <linearGradient id="revenue-area-gradient" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#8b5cf6" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#8b5cf6" stopOpacity="0.02" />
          </linearGradient>
        </defs>
      </svg>
    </section>
  )
}

function ServiceRevenueChart({ data, loading, periodLabel }: { data: DashboardRecord[]; loading: boolean; periodLabel: string }) {
  const { t } = useLanguage()
  if (loading) return <ChartSkeleton />
  if (!data.length) return <EmptyChartState title={t('application.dashboard.service_revenue')} message={t('application.dashboard.service_revenue_empty')} />

  const services = data.map((item) => ({
    name: String(getValue(item, 'serviceName', 'name', 'label') ?? 'Service'),
    value: asNumber(getValue(item, 'revenue', 'amount', 'total', 'sales')),
    percent: Number(getValue(item, 'percentage', 'share', 'percent')) || 0,
  }))
  const total = services.reduce((sum, item) => sum + item.value, 0)
  const palette = ['#7c3aed', '#22c55e', '#f59e0b', '#38bdf8', '#f472b6', '#a78bfa']

  return (
    <section className="rounded-2xl border border-border bg-card p-2.5 shadow-sm dark:bg-[#171e2a]">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-foreground">{t('application.dashboard.service_revenue')}</h2>
        <span className="rounded-md border border-border bg-background px-1.5 py-0.5 text-[10px] text-muted-foreground">{periodLabel}</span>
      </div>
      <div className="flex items-start gap-3">
        <div className="relative h-28 w-28 shrink-0">
          <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
            <circle cx="60" cy="60" r="42" fill="none" stroke="rgba(148,163,184,0.15)" strokeWidth="18" />
            {services.map((service, index) => {
              const segment = total ? (service.value / total) * 100 : 0
              const dash = (segment / 100) * 264
              const offset = services.slice(0, index).reduce((sum, previous) => sum + (total ? (previous.value / total) * 264 : 0), 0)
              return (
                <circle
                  key={service.name}
                  cx="60"
                  cy="60"
                  r="42"
                  fill="none"
                  stroke={palette[index % palette.length]}
                  strokeWidth="18"
                  strokeLinecap="round"
                  strokeDasharray={`${dash} 264`}
                  strokeDashoffset={-offset}
                />
              )
            })}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <div className="text-lg text-sm font-bold text-foreground">{formatCurrency(total)}</div>
            <div className="text-[10px] text-muted-foreground">{t('application.dashboard.total_revenue')}</div>
          </div>
        </div>

        <div className="flex-1 min-w-0">
          <div className="max-h-32 space-y-1.5 overflow-y-auto pr-1 text-[10px]">
            {services.map((service, index) => {
              const percentage = service.percent || getPercent(service.value, total)
              return (
                <div key={service.name} className="flex items-center justify-between gap-2 rounded-md bg-muted/50 px-1.5 py-1 dark:bg-white/5">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: palette[index % palette.length] }} />
                    <span className="truncate font-medium text-foreground">{service.name}</span>
                  </div>
                  <span className="shrink-0 text-muted-foreground">{percentage.toFixed(0)}%</span>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </section>
  )
}

function AnalyticsTrendChart({ title, data, valueKey, loading, periodLabel, currency = false }: { title: string; data: DashboardRecord[]; valueKey: string; loading: boolean; periodLabel: string; currency?: boolean }) {
  if (loading) return <ChartSkeleton />
  if (!data.length) return <EmptyChartState title={title} message="No data available for the selected period." />

  const values = data.map((item) => asNumber(getValue(item, valueKey)))
  const max = Math.max(...values, 0)
  const min = Math.min(...values, 0)
  const range = Math.max(max - min, 1)
  const width = 720
  const height = 220
  const padding = 22
  const points = values.map((value, index) => ({
    x: padding + index * (width - padding * 2) / Math.max(values.length - 1, 1),
    y: height - padding - (value - min) / range * (height - padding * 2),
    value,
  }))
  const path = points.map((point, index) => `${index ? 'L' : 'M'} ${point.x} ${point.y}`).join(' ')
  const labelStep = Math.max(1, Math.ceil(data.length / 7))

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-sm dark:bg-[#171e2a]">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-foreground">{title}</h2>
        <span className="rounded-md border border-border bg-background px-2 py-1 text-[10px] text-muted-foreground">{periodLabel}</span>
      </div>
      <div className="overflow-x-auto">
        <svg viewBox={`0 0 ${width} ${height}`} className="h-52 min-w-[460px] w-full">
          {[0, 1, 2, 3].map((tick) => {
            const y = padding + (height - padding * 2) * tick / 3
            return <line key={tick} x1={padding} y1={y} x2={width - padding} y2={y} stroke="rgba(148,163,184,0.22)" strokeDasharray="4 4" />
          })}
          <path d={path} fill="none" stroke="#7c3aed" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          {points.map((point, index) => (
            <g key={`${point.x}-${index}`}>
              <circle cx={point.x} cy={point.y} r="4" fill="white" stroke="#7c3aed" strokeWidth="2">
                <title>{`${formatChartLabel(data[index])}: ${currency ? formatCurrency(point.value) : formatNumber(point.value)}`}</title>
              </circle>
              {index % labelStep === 0 && <text x={point.x} y={height - 4} textAnchor="middle" className="fill-muted-foreground" fontSize="9">{formatChartLabel(data[index])}</text>}
            </g>
          ))}
        </svg>
      </div>
    </section>
  )
}

function AnalyticsBarChart({ title, data, labelKey, valueKey, loading, currency = false }: { title: string; data: DashboardRecord[]; labelKey: string; valueKey: string; loading: boolean; currency?: boolean }) {
  if (loading) return <ChartSkeleton />
  if (!data.length) return <EmptyChartState title={title} message="No data available for the selected filters." />
  const rows = data.map((item) => ({
    label: String(getValue(item, labelKey, 'name', 'label', 'status', 'method', 'segment') ?? 'Other'),
    value: asNumber(getValue(item, valueKey)),
  }))
  const max = Math.max(...rows.map((row) => row.value), 0)
  const palette = ['bg-violet-500', 'bg-sky-500', 'bg-emerald-500', 'bg-amber-500', 'bg-pink-500', 'bg-indigo-500']

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-sm dark:bg-[#171e2a]">
      <h2 className="mb-4 text-sm font-semibold text-foreground">{title}</h2>
      <div className="space-y-3">
        {rows.map((row, index) => {
          const width = max > 0 ? row.value / max * 100 : 0
          return (
            <div key={`${row.label}-${index}`}>
              <div className="mb-1 flex items-center justify-between gap-3 text-xs">
                <span className="truncate font-medium text-foreground">{row.label.replace(/_/g, ' ')}</span>
                <span className="shrink-0 text-muted-foreground">{currency ? formatCurrency(row.value) : formatNumber(row.value)}</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-muted dark:bg-white/5">
                <div className={`h-full rounded-full ${palette[index % palette.length]}`} style={{ width: `${width}%` }} />
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}

function MonthlyRevenueChart({ data, loading }: { data: DashboardRecord[]; loading: boolean }) {
  if (loading) return <ChartSkeleton />
  if (!data.length) return <EmptyChartState title="Monthly Revenue" message="No monthly revenue data is available." />
  const rows = data.map((item) => ({
    label: formatChartLabel(item, 'month'),
    current: asNumber(getValue(item, 'currentRevenue')),
    previous: asNumber(getValue(item, 'previousYearRevenue')),
  }))
  const max = Math.max(...rows.flatMap((row) => [row.current, row.previous]), 0)

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-sm dark:bg-[#171e2a]">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-foreground">Monthly Revenue</h2>
        <div className="flex items-center gap-3 text-[10px] text-muted-foreground">
          <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-violet-500" />Current year</span>
          <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-sky-400" />Previous year</span>
        </div>
      </div>
      <div className="grid grid-cols-6 gap-x-2 gap-y-3 sm:grid-cols-12">
        {rows.map((row, index) => (
          <div key={`${row.label}-${index}`} className="flex min-w-0 flex-col items-center gap-1" title={`${row.label}: ${formatCurrency(row.current)} current / ${formatCurrency(row.previous)} previous`}>
            <div className="flex h-28 w-full items-end justify-center gap-1 rounded-t bg-muted/40 px-1 dark:bg-white/5">
              <div className="w-2/5 rounded-t bg-violet-500" style={{ height: `${max ? row.current / max * 100 : 0}%` }} />
              <div className="w-2/5 rounded-t bg-sky-400" style={{ height: `${max ? row.previous / max * 100 : 0}%` }} />
            </div>
            <span className="truncate text-[9px] text-muted-foreground">{row.label}</span>
          </div>
        ))}
      </div>
    </section>
  )
}

function formatChartLabel(item: DashboardRecord, key = 'date') {
  const raw = getValue(item, key, 'label', 'period')
  if (!raw) return ''
  const value = String(raw)
  const date = value.match(/^\d{4}-\d{2}$/) ? parseISO(`${value}-01`) : parseISO(value)
  if (isValid(date)) return format(date, value.match(/^\d{4}-\d{2}$/) ? 'MMM yy' : 'dd MMM')
  return value
}

function QuickActions() {
  const { t } = useLanguage()
  const { hasPermission, hasMenuAccess, hasModuleAccess } = usePermissionContext()
  const actions = [
    { title: t('application.dashboard.new_customer'), permission: 'customers.create', module: 'customers', href: '/customers' },
    { title: t('application.dashboard.book_appointment'), permission: 'bookings.create', module: 'bookings', href: '/bookings' },
    { title: t('application.dashboard.create_invoice'), permission: 'billing.invoice.create', module: 'billing', href: '/billing/create' },
    { title: t('application.dashboard.send_campaign'), permission: 'marketing.campaigns.create', module: 'whatsapp', href: '/whatsapp/campaigns' },
  ].filter((action) => hasModuleAccess(action.module)
    && hasPermission(action.permission)
    && (action.module !== 'billing' || hasMenuAccess('/billing')))

  return (
    <section className="rounded-2xl border border-border bg-card p-2.5 shadow-sm dark:bg-[#171e2a]">
      <h2 className="mb-2 text-sm font-semibold text-foreground">{t('application.dashboard.quick_actions')}</h2>
      <div className="space-y-2">
        {actions.map((action) => (
          <Link key={action.title} to={action.href} className="flex items-center gap-2 rounded-lg bg-violet-50 px-2.5 py-2 text-xs font-medium text-violet-700 transition hover:bg-violet-100 dark:bg-violet-500/10 dark:text-violet-200 dark:hover:bg-violet-500/15">
            <span className="flex h-6 w-6 items-center justify-center rounded-md bg-white text-sm text-violet-600 dark:bg-[#0f172a]">+</span>
            <span>{action.title}</span>
          </Link>
        ))}
      </div>
    </section>
  )
}

function TodaySchedule({ data, loading }: { data: DashboardRecord[]; loading: boolean }) {
  const { t } = useLanguage()
  if (loading) return <TableSkeleton />
  const list = data.slice(0, 3)

  return (
    <section className="rounded-2xl border border-border bg-card p-2.5 shadow-sm dark:bg-[#171e2a]">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-foreground">{t('application.dashboard.today_schedule')}</h2>
        <Link to="/bookings" className="text-[11px] font-medium text-violet-600">{t('application.dashboard.view_all')} →</Link>
      </div>
      <div className="space-y-2.5">
        {list.length ? list.map((item, index) => {
          const customer = String(getValue(item, 'customerName', 'name', 'userName') || 'Customer')
          const service = String(getValue(item, 'serviceName', 'service', 'title') || 'Service')
          const staff = String(getValue(item, 'staffName', 'staff', 'employeeName') || 'Staff')
          const time = formatTimeValue(getValue(item, 'time', 'appointmentTime', 'startTime', 'slot'))
          const amount = formatCurrency(getValue(item, 'amount', 'revenue', 'totalAmount'))
          const status = String(getValue(item, 'status', 'bookingStatus', 'paymentStatus') || 'Pending')
          const initials = getAvatarInitials(customer)
          return (
            <div key={`${customer}-${index}`} className="flex items-center justify-between gap-2 border-b border-border pb-2 last:border-0 last:pb-0">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-violet-100 text-[10px] font-semibold text-violet-700 dark:bg-violet-500/10 dark:text-violet-300">{initials}</div>
                <div>
                  <div className="text-xs font-semibold text-foreground">{customer}</div>
                  <div className="text-[10px] text-muted-foreground">{service} · {staff}</div>
                </div>
              </div>
              <div className="text-right">
                <div className="text-[10px] font-medium text-foreground">{time}</div>
                <div className="text-[10px] text-muted-foreground">{amount}</div>
              </div>
              <Badge className={`text-[10px] ${status.toLowerCase().includes('cancel') ? 'bg-rose-100 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300' : status.toLowerCase().includes('pending') ? 'bg-amber-100 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300' : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300'}`}>{status}</Badge>
            </div>
          )
        }) : <EmptyState message={t('application.dashboard.appointments_empty')} />}
      </div>
    </section>
  )
}

function TopPerformers({ data, loading, periodLabel }: { data: DashboardRecord[]; loading: boolean; periodLabel: string }) {
  const { t } = useLanguage()
  if (loading) return <TableSkeleton />
  const list = [...data].sort((a, b) => asNumber(getValue(b, 'revenue', 'amount', 'totalRevenue')) - asNumber(getValue(a, 'revenue', 'amount', 'totalRevenue'))).slice(0, 3)
  return (
    <section className="rounded-2xl border border-border bg-card p-2.5 shadow-sm dark:bg-[#171e2a]">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-foreground">{t('application.dashboard.top_performers')}</h2>
        <span className="rounded-md border border-border bg-background px-1.5 py-0.5 text-[10px] text-muted-foreground">{periodLabel}</span>
      </div>
      <div className="space-y-2.5">
        {list.length ? list.map((item, index) => {
          const name = String(getValue(item, 'staffName', 'name', 'employeeName') || 'Staff')
          const role = String(getValue(item, 'role', 'designation', 'title') || 'Staff')
          const revenue = formatCurrency(getValue(item, 'revenue', 'amount', 'totalRevenue'))
          const rating = Number(getValue(item, 'rating', 'averageRating') || 0)
          return (
            <div key={`${name}-${index}`} className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-md bg-violet-100 text-[10px] font-semibold text-violet-700 dark:bg-violet-500/10 dark:text-violet-300">{index + 1}</div>
              <div className="flex-1 min-w-0">
                <div className="text-xs font-semibold text-foreground">{name}</div>
                <div className="text-[10px] text-muted-foreground">{role}</div>
              </div>
              <div className="text-right">
                <div className="text-[10px] font-semibold text-foreground">{revenue}</div>
                <div className="text-[10px] text-amber-500">★ {rating.toFixed(1)}</div>
              </div>
            </div>
          )
        }) : <EmptyState message={t('application.dashboard.staff_empty')} />}
      </div>
    </section>
  )
}

function RecentCustomers({ data, loading }: { data: DashboardRecord[]; loading: boolean }) {
  const { t } = useLanguage()
  if (loading) return <TableSkeleton />
  const customers = data.map((item) => ({
    name: String(getValue(item, 'customerName', 'name', 'customer') || 'Customer'),
    service: String(getValue(item, 'serviceName', 'service', 'title') || 'Service'),
    date: formatDateLabel(getValue(item, 'date', 'bookingDate', 'createdAt')),
    status: String(getValue(item, 'status', 'customerStatus', 'label') || 'Regular'),
  })).slice(0, 5)

  return (
    <section className="rounded-2xl border border-border bg-card p-2.5 shadow-sm dark:bg-[#171e2a]">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-foreground">{t('application.dashboard.recent_customers')}</h2>
        <Link to="/customers" className="text-[11px] font-medium text-violet-600">{t('application.dashboard.view_all')} →</Link>
      </div>
      <div className="space-y-2">
        {customers.length ? customers.map((customer, index) => (
          <div key={`${customer.name}-${index}`} className="flex items-center justify-between gap-2 rounded-lg bg-muted/50 px-2 py-1.5 dark:bg-white/5">
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-violet-100 text-[10px] font-semibold text-violet-700 dark:bg-violet-500/10 dark:text-violet-300">{getAvatarInitials(customer.name)}</div>
              <div>
                <div className="text-[11px] font-medium text-foreground">{customer.name}</div>
                <div className="text-[10px] text-muted-foreground">{customer.service}</div>
              </div>
            </div>
            <div className="text-right">
              <div className="text-[10px] text-muted-foreground">{customer.date}</div>
              <div className="mt-0.5 inline-flex rounded-full bg-violet-100 px-1.5 py-0.5 text-[9px] font-medium text-violet-700 dark:bg-violet-500/10 dark:text-violet-200">{customer.status}</div>
            </div>
          </div>
        )) : <EmptyState message={t('application.dashboard.no_recent_customers')} />}
      </div>
    </section>
  )
}

function RecentReviews({ data, loading, canManage }: { data: DashboardRecord[]; loading: boolean; canManage: boolean }) {
  if (loading) return <TableSkeleton />
  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-sm dark:bg-[#171e2a]">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-foreground">Recent Reviews</h2>
        {canManage && <Link to="/admin/reviews" className="text-[11px] font-medium text-violet-600">View all →</Link>}
      </div>
      {data.length ? <div className="space-y-3">
        {data.slice(0, 4).map((review, index) => {
          const customer = String(getValue(review, 'customerName') || 'Customer')
          const salon = String(getValue(review, 'salonName') || 'Salon')
          const rating = asNumber(getValue(review, 'rating'))
          const description = String(getValue(review, 'comment', 'review', 'description') || 'No written comment')
          return (
            <div key={String(getValue(review, 'id') || `${customer}-${index}`)} className="border-b border-border pb-2 last:border-0 last:pb-0">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-xs font-medium text-foreground">{customer} · {salon}</span>
                <span className="shrink-0 text-xs text-amber-500">★ {rating.toFixed(1)}</span>
              </div>
              <p className="mt-1 truncate text-[11px] text-muted-foreground">{description}</p>
            </div>
          )
        })}
      </div> : <EmptyState message="No reviews for the selected period." />}
    </section>
  )
}

function RecentActivityPanel({ data, loading }: { data: DashboardRecord[]; loading: boolean }) {
  if (loading) return <TableSkeleton />
  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-sm dark:bg-[#171e2a]">
      <h2 className="mb-3 text-sm font-semibold text-foreground">Recent Activity</h2>
      {data.length ? <div className="space-y-3">
        {data.slice(0, 6).map((activity, index) => {
          const type = String(getValue(activity, 'type') || 'Activity')
          const title = String(getValue(activity, 'title') || type)
          const description = String(getValue(activity, 'description') || '')
          const timestamp = getValue(activity, 'timestamp')
          const date = timestamp && isValid(new Date(String(timestamp))) ? format(new Date(String(timestamp)), 'dd MMM, hh:mm a') : '—'
          return (
            <div key={String(getValue(activity, 'id') || `${type}-${index}`)} className="flex items-start gap-3">
              <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-violet-500" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium text-foreground">{title}</p>
                <p className="truncate text-[11px] text-muted-foreground">{description}</p>
              </div>
              <time className="shrink-0 text-[10px] text-muted-foreground">{date}</time>
            </div>
          )
        })}
      </div> : <EmptyState message="No recent activity for the selected period." />}
    </section>
  )
}

function BranchPerformance({ data, loading }: { data: DashboardRecord[]; loading: boolean }) {
  const { t } = useLanguage()
  if (loading) return <ChartSkeleton />
  if (!data.length) return null
  const totalRevenue = data.reduce((sum, item) => sum + asNumber(getValue(item, 'revenue', 'amount', 'totalRevenue')), 0)
  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-sm dark:bg-[#171e2a]">
      <h2 className="mb-4 text-xl font-semibold text-foreground">{t('application.dashboard.branch_performance')}</h2>
      <div className="space-y-3">
        {data.slice(0, 4).map((branch) => {
          const name = String(getValue(branch, 'branchName', 'name', 'branch') || 'Branch')
          const revenue = asNumber(getValue(branch, 'revenue', 'amount', 'totalRevenue'))
          const width = totalRevenue ? (revenue / totalRevenue) * 100 : 0
          return (
            <div key={name}>
              <div className="mb-1 flex items-center justify-between text-sm">
                <span className="font-medium text-foreground">{name}</span>
                <span className="text-muted-foreground">{formatCurrency(revenue)}</span>
              </div>
              <div className="h-2.5 rounded-full bg-muted dark:bg-white/5">
                <div className="h-2.5 rounded-full bg-gradient-to-r from-violet-500 to-violet-400" style={{ width: `${width}%` }} />
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}

function RecentBookingsTable({ data, loading }: { data: DashboardRecord[]; loading: boolean }) {
  const { t } = useLanguage()
  if (loading) return <TableSkeleton />
  if (!data.length) return <EmptyState message={t('application.dashboard.bookings_empty')} />

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-sm dark:bg-[#171e2a]">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-xl font-semibold text-foreground">{t('application.dashboard.recent_bookings')}</h2>
        <Link to="/bookings" className="text-sm font-medium text-violet-600">{t('application.dashboard.view_all')}</Link>
      </div>
      <div className="overflow-x-auto">
        <table className="min-w-full text-left text-sm">
          <thead>
            <tr className="border-b border-border text-muted-foreground">
              <th className="pb-2 pr-2 font-medium">{t('navigation.bookings')}</th>
              <th className="pb-2 pr-2 font-medium">{t('application.customer.customer')}</th>
              <th className="pb-2 pr-2 font-medium">{t('navigation.services')}</th>
              <th className="pb-2 pr-2 font-medium">{t('application.dashboard.date')}</th>
              <th className="pb-2 pr-2 font-medium">{t('application.dashboard.amount')}</th>
              <th className="pb-2 font-medium">{t('application.dashboard.status')}</th>
            </tr>
          </thead>
          <tbody>
            {data.slice(0, 5).map((booking, index) => {
              const bookingNumber = String(getValue(booking, 'bookingNumber', 'id', 'booking_id') || `#${index + 1}`)
              const customer = String(getValue(booking, 'customerName', 'customer') || 'Customer')
              const service = String(getValue(booking, 'serviceName', 'service', 'title') || 'Service')
              const date = formatDateLabel(getValue(booking, 'date', 'bookingDate', 'createdAt'))
              const amount = formatCurrency(getValue(booking, 'amount', 'totalAmount', 'revenue'))
              const status = String(getValue(booking, 'status', 'bookingStatus') || 'Pending')
              return (
                <tr key={`${bookingNumber}-${index}`} className="border-b border-border last:border-0">
                  <td className="py-3 pr-2 font-medium">{bookingNumber}</td>
                  <td className="py-3 pr-2">{customer}</td>
                  <td className="py-3 pr-2">{service}</td>
                  <td className="py-3 pr-2">{date}</td>
                  <td className="py-3 pr-2 font-medium">{amount}</td>
                  <td className="py-3"><Badge variant="outline" className="rounded-full">{status}</Badge></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function InventoryOverview({ data, loading }: { data: DashboardRecord; loading: boolean }) {
  const { t } = useLanguage()
  if (loading) return <ChartSkeleton />
  const totalProducts = Number(getValue(data, 'totalProducts', 'products', 'total') || 0)
  const lowStock = Number(getValue(data, 'lowStock', 'low_stock') || 0)
  const outOfStock = Number(getValue(data, 'outOfStock', 'out_of_stock') || 0)
  const value = Number(getValue(data, 'inventoryValue', 'totalValue', 'value') || 0)

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-sm dark:bg-[#171e2a]">
      <h2 className="mb-4 text-xl font-semibold text-foreground">{t('application.dashboard.inventory_summary')}</h2>
      <div className="grid grid-cols-2 gap-3">
        <StatTile label={t('application.dashboard.products')} value={formatNumber(totalProducts)} />
        <StatTile label={t('application.dashboard.low_stock')} value={formatNumber(lowStock)} />
        <StatTile label={t('application.dashboard.out_of_stock')} value={formatNumber(outOfStock)} />
        <StatTile label={t('application.dashboard.value')} value={formatCurrency(value)} />
      </div>
    </section>
  )
}

function StatTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-muted/50 p-3 dark:bg-white/5">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 text-lg font-semibold text-foreground">{value}</div>
    </div>
  )
}

function VendorAdvertisements() {
  return null
}

function DashboardFilterBar({ draft, applied, isAdmin, isVendor, canViewSalons, canViewBranches, canViewStaff, options, loading, dashboardLoading, onChange, onApply, onReset, onRemove, filterError }: {
  draft: DashboardFilters
  applied: DashboardFilters
  isAdmin: boolean
  isVendor: boolean
  canViewSalons: boolean
  canViewBranches: boolean
  canViewStaff: boolean
  options: { countries: Option[]; cities: Option[]; vendors: Option[]; salons: Option[]; branches: Option[]; staff: Option[]; statuses: Option[] }
  loading: boolean
  dashboardLoading: boolean
  onChange: (key: keyof DashboardFilters, value: string) => void
  onApply: () => void
  onReset: () => void
  onRemove: (key: keyof DashboardFilters) => void
  filterError?: boolean
}) {
  const { t } = useLanguage()
  const [mobileOpen, setMobileOpen] = useState(false)
  const activeKeys = filterKeys.filter((key) => key !== 'endDate'
    && !(key === 'period' && applied.period === 'custom' && applied.startDate && applied.endDate)
    && Boolean(applied[key]))
  const activeCount = activeKeys.length
  const optionScope = [draft.country, draft.city, draft.vendorId, draft.salonId, draft.branchId]
  const loadOptions = (collection: 'countries' | 'cities' | 'vendors' | 'salons' | 'branches' | 'staff') => async (search: string, page: number, signal: AbortSignal) => {
    if (collection === 'staff') {
      const staffPage = await staffService.getStaffPage(draft.branchId || draft.salonId, { ...(draft.branchId ? { branchId: draft.branchId } : {}), search, page, limit: 10 }, signal)
      return {
        items: staffPage.items.map((item) => ({ id: item.id, name: `${item.user.firstName} ${item.user.lastName || ''}`.trim() || 'Staff' })),
        hasMore: staffPage.pagination.hasNextPage,
        nextPage: staffPage.pagination.hasNextPage ? staffPage.pagination.page + 1 : undefined,
      }
    }
    const response = await dashboardService.getFilters({ ...draft, search, page, limit: 20 }, signal)
    const items = asOptions(response.filters[collection])
    return { items, hasMore: items.length >= 20, nextPage: page + 1 }
  }
  const content = (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-7">
        {(isAdmin || isVendor) && canViewSalons && <FilterSelect label={t('application.dashboard.country')} value={draft.country} options={options.countries} loading={loading} loadOptions={loadOptions('countries')} queryScope={optionScope} onChange={(value) => onChange('country', value)} />}
        {(isAdmin || isVendor) && canViewSalons && <FilterSelect label={t('application.dashboard.city')} value={draft.city} options={options.cities} loading={loading} loadOptions={loadOptions('cities')} queryScope={optionScope} disabled={!draft.country} onChange={(value) => onChange('city', value)} />}
        {isAdmin && <FilterSelect label={t('application.dashboard.vendor')} value={draft.vendorId} options={options.vendors} loading={loading} loadOptions={loadOptions('vendors')} queryScope={optionScope} onChange={(value) => onChange('vendorId', value)} />}
        {(isAdmin || isVendor) && canViewSalons && <FilterSelect label={t('application.dashboard.salon')} value={draft.salonId} options={options.salons} loading={loading} loadOptions={loadOptions('salons')} queryScope={optionScope} disabled={!options.salons.length && loading} onChange={(value) => onChange('salonId', value)} />}
        {(isAdmin || isVendor) && canViewBranches && <FilterSelect label={t('application.dashboard.branch')} value={draft.branchId} options={options.branches} loading={loading} loadOptions={loadOptions('branches')} queryScope={optionScope} disabled={!draft.salonId} onChange={(value) => onChange('branchId', value)} />}
        {(isAdmin || isVendor) && canViewStaff && <FilterSelect label={t('application.dashboard.staff')} value={draft.staffId} options={options.staff} loading={loading} loadOptions={loadOptions('staff')} queryScope={optionScope} disabled={!draft.branchId && !draft.salonId} onChange={(value) => onChange('staffId', value)} />}
        <div className="space-y-1">
          <label htmlFor="dashboard-filter-search" className="text-[11px] font-medium text-muted-foreground">{t('application.dashboard.search')}</label>
          <Input id="dashboard-filter-search" value={draft.search || ''} onChange={(event) => onChange('search', event.target.value)} placeholder={t('application.dashboard.search_placeholder')} className="h-9" />
        </div>
        <FilterSelect label={t('application.dashboard.period')} value={draft.period} options={[
          { id: 'today', name: 'Today' },
          { id: 'yesterday', name: 'Yesterday' },
          { id: 'this_week', name: 'This Week' },
          { id: 'last_week', name: 'Last Week' },
          { id: 'this_month', name: 'This Month' },
          { id: 'last_month', name: 'Last Month' },
          { id: 'last_3_months', name: 'Last 3 Months' },
          { id: 'last_6_months', name: 'Last 6 Months' },
          { id: 'this_year', name: 'This Year' },
          { id: 'last_year', name: 'Last Year' },
          { id: 'custom', name: 'Custom Date Range' },
        ]} onChange={(value) => onChange('period', value)} />
        <DateRangeFilter value={draft} onChange={onChange} />
        <FilterSelect label={t('application.dashboard.status')} value={draft.status} options={options.statuses} loading={loading} onChange={(value) => onChange('status', value)} />
      </div>
      {filterError && <p className="text-xs text-red-600">{t('application.dashboard.filter_error')}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" onClick={onApply} disabled={dashboardLoading || (draft.period === 'custom' && (!draft.startDate || !draft.endDate))} className="h-9 rounded-lg bg-violet-600 text-white hover:bg-violet-700">
          {dashboardLoading ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />{t('application.dashboard.applying')}</> : t('application.dashboard.apply')}
        </Button>
        {activeCount > 0 && <Button type="button" variant="outline" onClick={onReset} className="h-9 rounded-lg">{t('application.dashboard.clear_all')}</Button>}
      </div>
    </div>
  )

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-sm dark:bg-[#171e2a]">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-foreground">{t('application.dashboard.filters')}</h2>
          <p className="text-xs text-muted-foreground">{t('application.dashboard.scope_analytics')}</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" className="h-9 md:hidden" onClick={() => setMobileOpen(true)}>
            <Filter className="mr-2 h-4 w-4" />{t('application.dashboard.filters_count')}{activeCount > 0 && ` (${activeCount})`}
          </Button>
          <div className="hidden text-xs text-muted-foreground md:block">{activeCount ? `${activeCount} ${t('application.dashboard.active')}` : t('application.dashboard.all_data')}</div>
        </div>
      </div>

      <div className="mt-4 hidden md:block">{content}</div>
      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3">
        <span className="text-xs font-medium text-muted-foreground">{t('application.dashboard.active_filters')}</span>
        {activeCount === 0 && <span className="text-xs text-muted-foreground">{t('application.dashboard.none')}</span>}
        {activeKeys.map((key) => <FilterChip key={key} label={filterChipLabel(key, applied, options)} onRemove={() => onRemove(key)} />)}
      </div>

      <Dialog open={mobileOpen} onOpenChange={setMobileOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Filters</DialogTitle>
            <DialogDescription>Choose a scope for your dashboard analytics.</DialogDescription>
          </DialogHeader>
          {content}
        </DialogContent>
      </Dialog>
    </section>
  )
}

function FilterSelect({ label, value, options, loading, loadOptions, queryScope, disabled = false, onChange }: { label: string; value?: string; options: Option[]; loading?: boolean; loadOptions?: (search: string, page: number, signal: AbortSignal) => Promise<{ items: Option[]; hasMore: boolean; nextPage?: number }>; queryScope?: unknown[]; disabled?: boolean; onChange: (value: string) => void }) {
  const allLabel = ({ Country: 'All Countries', City: 'All Cities', Vendor: 'All Vendors', Salon: 'All Salons', Branch: 'All Branches', Staff: 'All Staff', Status: 'All Statuses' } as Record<string, string>)[label] || `All ${label}s`
  const valueLabel = options.find((option) => option.id === value)?.name
  return <SearchableSelect label={label} value={value} valueLabel={valueLabel} options={options} queryKey={['dashboard-filter', label, ...(queryScope || [])]} loadOptions={loadOptions} onChange={onChange} loading={loading} disabled={disabled} allLabel={allLabel} />
}

function DateRangeFilter({ value, onChange }: { value: DashboardFilters; onChange: (key: keyof DashboardFilters, val: string) => void }) {
  const [open, setOpen] = useState(false)
  const from = value.startDate ? parseISO(value.startDate) : undefined
  const to = value.endDate ? parseISO(value.endDate) : undefined
  const label = from && isValid(from)
    ? `${format(from, 'dd MMM yyyy')}${to && isValid(to) ? ` - ${format(to, 'dd MMM yyyy')}` : ''}`
    : value.period === 'custom' ? 'Select dates' : periodName(value.period)
  const choose = (start: Date, end: Date) => {
    onChange('period', 'custom')
    onChange('startDate', format(start, 'yyyy-MM-dd'))
    onChange('endDate', format(end, 'yyyy-MM-dd'))
    setOpen(false)
  }
  const ranges = [
    { id: 'today', name: 'Today' },
    { id: 'yesterday', name: 'Yesterday' },
    { id: 'this_week', name: 'This Week' },
    { id: 'last_week', name: 'Last Week' },
    { id: 'this_month', name: 'This Month' },
    { id: 'last_month', name: 'Last Month' },
    { id: 'last_3_months', name: 'Last 3 Months' },
    { id: 'last_6_months', name: 'Last 6 Months' },
    { id: 'this_year', name: 'This Year' },
    { id: 'last_year', name: 'Last Year' },
  ]

  return (
    <div className="min-w-0">
      <span className="mb-1 block text-[11px] font-medium text-muted-foreground">Date range</span>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button variant="outline" className="h-9 w-full justify-between rounded-lg px-3 font-normal">
            <span className="flex items-center gap-2 truncate">
              <CalendarDays className="h-3.5 w-3.5 text-muted-foreground" />
              {label}
            </span>
            <ChevronDown className="ml-2 h-3.5 w-3.5 text-muted-foreground" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[300px] p-3" align="start">
          <div className="grid grid-cols-2 gap-1">
            {ranges.map((range) => (
              <Button key={range.id} variant="ghost" className="justify-start text-xs" onClick={() => { onChange('period', range.id); setOpen(false) }}>{range.name}</Button>
            ))}
          </div>
          <div className="my-3 border-t border-border" />
          <Calendar mode="range" selected={{ from, to }} onSelect={(range) => {
            if (range?.from && range?.to && range.from <= range.to) choose(range.from, range.to)
            else if (range?.from) {
              onChange('period', 'custom')
              onChange('startDate', format(range.from, 'yyyy-MM-dd'))
              onChange('endDate', '')
            }
          }} numberOfMonths={1} />
        </PopoverContent>
      </Popover>
    </div>
  )
}

function filterChipLabel(key: keyof DashboardFilters, values: DashboardFilters, options: { countries: Option[]; cities: Option[]; vendors: Option[]; salons: Option[]; branches: Option[]; staff: Option[]; statuses: Option[] }) {
  if (key === 'startDate' || key === 'endDate') {
    if (values.startDate && values.endDate) return `${format(parseISO(values.startDate), 'dd MMM yyyy')} - ${format(parseISO(values.endDate), 'dd MMM yyyy')}`
    return values.startDate || values.endDate || 'Date range'
  }
  if (key === 'period') return periodName(values.period)
  const map: Record<string, Option[]> = {
    country: options.countries,
    city: options.cities,
    vendorId: options.vendors,
    salonId: options.salons,
    branchId: options.branches,
    staffId: options.staff,
    status: options.statuses,
  }
  return map[key]?.find((option) => option.id === values[key])?.name || String(values[key])
}

function FilterChip({ label, onRemove }: { label: string | null; onRemove: () => void }) {
  if (!label) return null
  return (
    <Badge variant="secondary" className="h-7 gap-1 rounded-full px-2.5 text-xs font-normal">
      {label}
      <button type="button" aria-label={`Remove ${label}`} onClick={onRemove} className="rounded-full hover:bg-muted">
        <X className="h-3 w-3" />
      </button>
    </Badge>
  )
}

function EmptyState({ message = 'No data available for the selected filters.' }: { message?: string }) {
  return <p className="py-8 text-center text-sm text-muted-foreground">{message}</p>
}

function EmptyChartState({ title, message }: { title: string; message: string }) {
  return <section className="rounded-2xl border border-border bg-card p-4 shadow-sm dark:bg-[#171e2a]"><h2 className="mb-4 text-xl font-semibold text-foreground">{title}</h2><p className="py-8 text-center text-sm text-muted-foreground">{message}</p></section>
}

function ErrorState({ status, message, retry }: { status?: number; message?: string; retry: () => void }) {
  const { language, t } = useLanguage()
  const text = status === 403
    ? t('application.dashboard.permission_error')
    : status === 422
      ? t('application.dashboard.filter_invalid')
      : language === 'en' && message
        ? message
        : t('application.dashboard.load_error')
  return <div className="rounded-2xl border border-red-200 bg-red-50 p-8 text-center dark:border-red-500/30 dark:bg-red-500/5"><AlertCircle className="mx-auto h-8 w-8 text-red-600" /><p className="mt-3 font-medium text-red-700 dark:text-red-300">{text}</p>{status !== 403 && <Button className="mt-4" variant="outline" onClick={retry}>{t('common.try_again')}</Button>}</div>
}

function ChartSkeleton() {
  return <section className="rounded-2xl border border-border bg-card p-4 shadow-sm dark:bg-[#171e2a]"><div className="h-64 w-full animate-pulse rounded-xl bg-muted" /></section>
}

function TableSkeleton() {
  return <section className="rounded-2xl border border-border bg-card p-4 shadow-sm dark:bg-[#171e2a]"><div className="h-40 w-full animate-pulse rounded-xl bg-muted" /></section>
}
