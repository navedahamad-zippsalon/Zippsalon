import apiClient from '@/lib/api-client';
import { normalizeFilters } from '@/lib/filter-utils';

export type DashboardRecord = Record<string, unknown>;

export interface DashboardStats {
  filters: DashboardRecord;
  summary: DashboardRecord;
  dashboardSummary?: DashboardSummary;
  bookingAnalytics: DashboardRecord;
  revenueAnalytics: DashboardRecord;
  bookingTrend: DashboardRecord[];
  revenueTrend: DashboardRecord[];
  topServices: DashboardRecord[];
  topStaff: DashboardRecord[];
  branchPerformance: DashboardRecord[];
  recentBookings: DashboardRecord[];
  recentReviews: DashboardRecord[];
  reviewAnalytics: DashboardRecord;
  reviewRatings: DashboardRecord[];
  inventory: DashboardRecord;
  customerAnalytics: DashboardRecord;
  staffAnalytics: DashboardRecord;
  serviceAnalytics: DashboardRecord;
  inventoryAnalytics: DashboardRecord;
  expenseAnalytics: DashboardRecord;
  comparisons: DashboardRecord;
  charts: DashboardRecord;
  [key: string]: unknown;
}

export interface DashboardSummary {
  greeting: { displayName: string; businessDate: string };
  today: {
    salesAmount: number | null;
    billCount: number | null;
    cashCollected: number | null;
    upiCollected: number | null;
    appointmentCount: number | null;
    completedAppointmentCount: number | null;
  };
  month: {
    salesAmount: number | null;
    previousComparableSalesAmount: number | null;
    salesChangePercentage: number | null;
    expenseAmount: number | null;
    expenseCategories: string[] | null;
    approximateProfit: number | null;
    customerCount: number | null;
    inactiveCustomerCount: number | null;
  };
  currency: string;
  timezone: string;
  generatedAt: string;
}

export type DashboardPayload = DashboardStats;
export type DashboardFilterOptionParams = DashboardFilters & { page?: number; limit?: number };

export type DashboardFilters = {
  country?: string;
  city?: string;
  salonId?: string;
  branchId?: string;
  status?: string;
  bookingStatus?: string;
  startDate?: string;
  endDate?: string;
  period?: string;
  vendorId?: string;
  staffId?: string;
  search?: string;
};

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);

const unwrap = <T>(response: { data?: unknown }): T => {
  const body = response.data;
  if (body && typeof body === 'object') {
    const record = body as Record<string, unknown>;
    if ('data' in record && record.data !== undefined) {
      return record.data as T;
    }
    return body as T;
  }
  return body as T;
};

const normalizeDashboardData = (raw: unknown): DashboardPayload => {
  const responseBody = unwrap<Record<string, unknown>>({ data: raw });
  const root = isRecord(responseBody) ? responseBody : {};
  const firstLevel = isRecord(root.data) ? root.data : root;
  const payload = isRecord(firstLevel.data) ? firstLevel.data : firstLevel;

  const asArray = (...candidates: unknown[]): DashboardRecord[] => {
    const visited = new Set<unknown>()
    const findArray = (candidate: unknown): DashboardRecord[] | undefined => {
      if (Array.isArray(candidate)) {
        return candidate.filter((item): item is DashboardRecord => !!item && typeof item === 'object' && !Array.isArray(item))
      }
      if (!isRecord(candidate) || visited.has(candidate)) return undefined
      visited.add(candidate)
      for (const key of [
        'items', 'data', 'results', 'records', 'rows', 'list',
        'reviews', 'review', 'reviewData', 'review_data', 'reviewList', 'review_list', 'ratings', 'ratingDistribution',
        'rating_distribution', 'byRating', 'by_rating', 'series', 'chartData',
        'chart_data', 'daily', 'dailyRevenue', 'daily_revenue', 'byDate', 'by_date',
        'byService', 'by_service', 'serviceBreakdown', 'service_breakdown',
      ]) {
        const nested = findArray(candidate[key])
        if (nested) return nested
      }
      return undefined
    }
    let emptyResult: DashboardRecord[] | undefined
    for (const candidate of candidates) {
      const result = findArray(candidate)
      if (result?.length) return result
      if (result) emptyResult = result
    }
    return emptyResult || [];
  };

  const asObject = (...candidates: unknown[]): DashboardRecord => {
    for (const candidate of candidates) {
      if (!isRecord(candidate)) continue
      let result = candidate
      for (let depth = 0; depth < 4; depth += 1) {
        const nested = [result.data, result.result, result.payload, result.analytics, result.summary, result.stats]
          .find(isRecord)
        if (!nested) break
        result = { ...result, ...nested }
      }
      return result
    }
    return {};
  };

  const filtersObj = asObject(payload.filters, payload.filterOptions, payload.options, payload.metadata);
  const countries = asArray(payload.countries, payload.country, filtersObj.countries, filtersObj.country);
  const cities = asArray(payload.cities, payload.city, filtersObj.cities, filtersObj.city);
  const vendors = asArray(payload.vendors, payload.vendor, filtersObj.vendors, filtersObj.vendor);
  const salons = asArray(payload.salons, payload.salon, filtersObj.salons, filtersObj.salon);
  const branches = asArray(payload.branches, payload.branch, filtersObj.branches, filtersObj.branch);
  const staff = asArray(payload.staff, payload.staffMembers, payload.staff_members, filtersObj.staff, filtersObj.staffMembers);
  const statuses = asArray(payload.statuses, payload.status, filtersObj.statuses, filtersObj.status);

  // Backends have returned KPIs both under `kpis`/`summary` and directly on
  // the dashboard object. Keep the root as a final source so a valid metric
  // never becomes a misleading zero merely because its wrapper changed.
  const analytics = asObject(payload.analytics, payload.dashboardAnalytics, payload.dashboard_analytics);
  const bookingAnalytics = asObject(payload.bookingAnalytics, payload.booking_analytics);
  const revenueAnalyticsNormalized = asObject(payload.revenueAnalytics, payload.revenue_analytics);
  const reviewAnalytics = asObject(
    payload.reviewAnalytics, payload.review_analytics, payload.reviewStatistics, payload.review_statistics,
    payload.reviewSummary, payload.review_summary,
    analytics.reviewAnalytics, analytics.review_analytics, analytics.reviewStatistics, analytics.review_statistics,
    analytics.reviewSummary, analytics.review_summary,
    asObject(payload.summary).reviewSummary, asObject(payload.summary).review_summary,
  );
  const activity = asObject(payload.activity, payload.customerActivity, payload.customer_activity, analytics.activity);
  const summary = {
    ...payload,
    ...analytics,
    ...asObject(payload.dashboardSummary),
    ...asObject(payload.stats),
    ...bookingAnalytics,
    ...revenueAnalyticsNormalized,
    ...reviewAnalytics,
    ...asObject(payload.summary),
    ...asObject(payload.kpis),
  };
  const bookingTrend = asArray(payload.bookingTrend, payload.booking_trend, bookingAnalytics.trend);
  const revenueTrend = asArray(
    payload.revenueOverview, payload.revenue_overview, payload.revenueTrend, payload.revenue_trend,
    payload.dailyRevenue, payload.daily_revenue, payload.revenueByDate, payload.revenue_by_date,
    asObject(payload.summary).revenueOverview, asObject(payload.summary).revenue_overview,
    payload.trend, payload.analyticsTrend, analytics.revenueTrend, analytics.revenue_trend,
    revenueAnalyticsNormalized.trend, revenueAnalyticsNormalized.series, revenueAnalyticsNormalized.chartData,
    revenueAnalyticsNormalized.daily, revenueAnalyticsNormalized.dailyRevenue,
    revenueAnalyticsNormalized.revenueByDay, revenueAnalyticsNormalized.revenue_by_day,
    revenueAnalyticsNormalized.revenueByDate, revenueAnalyticsNormalized.revenue_by_date,
    revenueAnalyticsNormalized.revenueOverview, revenueAnalyticsNormalized.revenue_overview,
  );
  const topServices = asArray(
    payload.topServices, payload.top_services, payload.serviceRevenue, payload.service_revenue,
    payload.services, payload.revenueByService, payload.revenue_by_service,
    asObject(payload.summary).serviceRevenue, asObject(payload.summary).service_revenue,
    analytics.topServices, analytics.serviceRevenue, revenueAnalyticsNormalized.byService, revenueAnalyticsNormalized.by_service,
    revenueAnalyticsNormalized.serviceWiseRevenue, revenueAnalyticsNormalized.service_wise_revenue,
    revenueAnalyticsNormalized.serviceBreakdown, revenueAnalyticsNormalized.service_breakdown,
  );
  const topStaff = asArray(payload.topStaff, payload.top_staff, payload.staffPerformance, payload.staff_performance, payload.topPerformers, payload.top_performers, payload.performers, payload.performance, analytics.topStaff);
  const todaySchedule = asArray(payload.todaySchedule, payload.today_schedule, payload.schedule, payload.appointments, payload.appointmentSchedule, payload.bookings, payload.recentBookings, payload.recent_bookings, analytics.todaySchedule);
  const recentCustomers = asArray(payload.recentCustomers, payload.recent_customers, payload.customerActivity, payload.customer_activity, payload.latestCustomers, payload.customers, payload.customerList, analytics.recentCustomers);
  const recentBookings = asArray(payload.recentBookings, payload.recent_bookings, payload.bookings, payload.appointments, payload.todaySchedule, payload.today_schedule, payload.schedule, analytics.recentBookings);
  const recentReviews = asArray(
    payload.recentReviews, payload.recent_reviews, payload.reviews, payload.customerReviews,
    payload.customer_reviews, payload.review, analytics.recentReviews, analytics.reviews, reviewAnalytics.recentReviews,
    reviewAnalytics.recent_reviews, reviewAnalytics.reviews, activity.reviews, activity.recentReviews,
    asObject(payload.summary).recentReviews, asObject(payload.summary).recent_reviews,
  );
  const rawRatingDistribution = asArray(
    payload.ratingDistribution, payload.rating_distribution, payload.reviewDistribution, payload.review_distribution,
    reviewAnalytics.ratingDistribution, reviewAnalytics.rating_distribution, reviewAnalytics.reviewDistribution,
    reviewAnalytics.review_distribution, reviewAnalytics.byRating, reviewAnalytics.by_rating,
    asObject(payload.summary).ratingDistribution, asObject(payload.summary).rating_distribution,
    asObject(payload.summary).reviewDistribution, asObject(payload.summary).review_distribution,
  );
  const ratingMap = [
    payload.ratingDistribution,
    payload.rating_distribution,
    payload.reviewDistribution,
    payload.review_distribution,
    asObject(payload.summary).ratingDistribution,
    asObject(payload.summary).rating_distribution,
    asObject(payload.summary).reviewDistribution,
    asObject(payload.summary).review_distribution,
    reviewAnalytics.ratingDistribution,
    reviewAnalytics.rating_distribution,
    reviewAnalytics.byRating,
    reviewAnalytics.by_rating,
    reviewAnalytics.reviewDistribution,
    reviewAnalytics.review_distribution,
  ].find(isRecord);
  const reviewRatings = rawRatingDistribution.length
    ? rawRatingDistribution
    : ratingMap
      ? Object.entries(ratingMap).map(([key, count]) => {
        const wordRatings: Record<string, string> = { one: '1', two: '2', three: '3', four: '4', five: '5' }
        const rating = key.match(/[1-5]/)?.[0] || wordRatings[key.toLowerCase().replace(/star(s)?/g, '').trim()]
        return { rating: rating || key, count }
      })
      : [];
  const branchPerformance = asArray(payload.branchPerformance, payload.branch_performance, payload.branchAnalytics, payload.branch_analytics, payload.branchSummary, payload.branch_summary, analytics.branchPerformance);
  const inventory = asObject(payload.inventory, payload.inventorySummary, payload.inventory_summary);

  return {
    ...payload,
    dashboardSummary: isRecord(payload.dashboardSummary) ? payload.dashboardSummary as unknown as DashboardSummary : undefined,
    filters: {
      ...filtersObj,
      countries,
      cities,
      vendors,
      salons,
      branches,
      staff,
      statuses,
    },
    summary,
    bookingAnalytics,
    revenueAnalytics: revenueAnalyticsNormalized,
    bookingTrend,
    revenueTrend,
    topServices,
    topStaff,
    todaySchedule,
    recentCustomers,
    recentBookings,
    recentReviews,
    reviewAnalytics,
    reviewRatings,
    branchPerformance,
    inventory,
    customerAnalytics: asObject(payload.customerAnalytics, payload.customer_analytics),
    staffAnalytics: asObject(payload.staffAnalytics, payload.staff_analytics),
    serviceAnalytics: asObject(payload.serviceAnalytics, payload.service_analytics),
    inventoryAnalytics: asObject(payload.inventoryAnalytics, payload.inventory_analytics),
    expenseAnalytics: asObject(payload.expenseAnalytics, payload.expense_analytics),
    comparisons: asObject(payload.comparisons),
    charts: asObject(payload.charts),
  };
};

const cleanParams = normalizeFilters;

const isRequestCanceled = (error: unknown): boolean => {
  const message = (error as { message?: string })?.message?.toLowerCase() ?? '';
  const code = (error as { code?: string })?.code;
  const name = (error as { name?: string })?.name;
  const cancelFlag = (error as { __CANCEL__?: boolean })?.__CANCEL__ === true;
  return name === 'AbortError'
    || name === 'CanceledError'
    || name === 'CancelError'
    || code === 'ERR_CANCELED'
    || message === 'canceled'
    || message === 'cancelled'
    || cancelFlag;
};

const emptyDashboardPayload = (): DashboardPayload => ({
  filters: {},
  summary: {},
  bookingAnalytics: {},
  revenueAnalytics: {},
  bookingTrend: [],
  revenueTrend: [],
  topServices: [],
  topStaff: [],
  todaySchedule: [],
  recentCustomers: [],
  recentBookings: [],
  recentReviews: [],
  reviewAnalytics: {},
  reviewRatings: [],
  branchPerformance: [],
  inventory: {},
  customerAnalytics: {},
  staffAnalytics: {},
  serviceAnalytics: {},
  inventoryAnalytics: {},
  expenseAnalytics: {},
  comparisons: {},
  charts: {},
});

const reportError = (endpoint: string, error: unknown): never => {
  if (isRequestCanceled(error)) {
    if (import.meta.env.DEV) {
      console.debug('[dashboard] request canceled', { endpoint: `/api/v1${endpoint}` });
    }
    return emptyDashboardPayload() as never;
  }

  if (import.meta.env.DEV) {
    const response = (error as { response?: { status?: number; data?: { message?: string } } }).response;
    console.error('[dashboard] request failed', {
      endpoint: `/api/v1${endpoint}`,
      status: response?.status,
      message: response?.data?.message || (error as Error).message,
    });
  }
  throw error;
};

export const dashboardService = {
  getStats: async (params: DashboardFilters, signal?: AbortSignal): Promise<DashboardPayload> => {
    try {
      // AbortSignal belongs in Axios config, never in query params.
      const response = await apiClient.get<unknown>('/dashboard', { params: cleanParams(params), signal });
      return normalizeDashboardData(response);
    } catch (error) {
      if (isRequestCanceled(error)) return emptyDashboardPayload();
      return reportError('/dashboard', error);
    }
  },
  getFilters: async (params: DashboardFilterOptionParams = {}, signal?: AbortSignal): Promise<DashboardPayload> => {
    try {
      const response = await apiClient.get<unknown>('/dashboard/filter-options', { params: cleanParams(params), signal });
      return normalizeDashboardData(response);
    } catch (error) {
      if (isRequestCanceled(error)) return emptyDashboardPayload();
      return reportError('/dashboard/filter-options', error);
    }
  },
  export: async (params: DashboardFilters) => apiClient.get('/dashboard/export', { params: cleanParams(params), responseType: 'blob' }),
};
