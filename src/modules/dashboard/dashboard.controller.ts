import { NextFunction, Response } from 'express';
import { AuthRequest } from '../../common/middleware/auth.middleware';
import { dashboardService } from './dashboard.service';
import { getEffectivePermissions } from '../rbac/rbac.service';

type DashboardRecord = Record<string, unknown>;

const record = (value: unknown): DashboardRecord =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as DashboardRecord : {};

const list = (value: unknown): unknown[] => Array.isArray(value) ? value : [];

const nullable = (value: unknown, keys: string[]) => Object.fromEntries(
  Object.entries(record(value)).map(([key, item]) => [key, keys.includes(key) ? null : item]),
);

async function applyDashboardPermissions(req: AuthRequest, result: DashboardRecord) {
  const user = req.user!;
  if (user.roles.some((role) => ['ADMIN', 'SUPER_ADMIN'].includes(role))) return result;

  const locationId = typeof req.query.branchId === 'string'
    ? req.query.branchId
    : typeof req.query.salonId === 'string' ? req.query.salonId : user.salonId;
  const permissions = new Set(await getEffectivePermissions(user.userId, locationId));
  const canView = (...keys: string[]) => keys.some((key) => permissions.has(key));
  const canViewRevenue = canView('dashboard.revenue.view', 'billing.view', 'billing.reports.view');
  const canViewBookings = canView('bookings.view');
  const canViewCustomers = canView('customers.view');
  const canViewStaff = canView('staff.view');
  const canViewServices = canView('services.view');
  const canViewInventory = canView('inventory.view');
  const canViewExpenses = canView('expenses.view');
  const canViewReviews = canView('review.view', 'reviews.view');
  const data: DashboardRecord = { ...result };
  let summary = { ...record(data.summary) };
  const kpis = { ...record(data.kpis) };

  if (!canViewRevenue) {
    summary = nullable(summary, ['revenue', 'revenueLegacy', 'totalRevenue', 'todayRevenue', 'monthlyRevenue']);
    data.revenueAnalytics = nullable(data.revenueAnalytics, ['total', 'revenue', 'collected', 'paid', 'grossPaid', 'tax', 'pending', 'refunded', 'averageBillAmount']);
    data.revenueTrend = [];
    data.revenueOverview = [];
    data.serviceRevenue = [];
    data.paymentMethods = [];
    data.charts = {
      ...record(data.charts),
      revenueTrends: [],
      paymentMethodDistribution: [],
      monthlyRevenueComparison: [],
      topServices: list(record(data.charts).topServices).map((item) => nullable(item, ['revenue', 'percentage'])),
      staffPerformance: list(record(data.charts).staffPerformance).map((item) => nullable(item, ['revenue', 'collectedAmount'])),
    };
    data.revenueAnalytics = {
      ...record(data.revenueAnalytics),
      paymentMethods: [],
      comparison: nullable(record(data.revenueAnalytics).comparison, ['current', 'previous', 'difference', 'growthPercentage']),
    };
    data.comparisons = {
      ...record(data.comparisons),
      revenue: nullable(record(data.comparisons).revenue, ['current', 'previous', 'difference', 'growthPercentage']),
    };
    data.topServices = list(data.topServices).map((item) => nullable(item, ['revenue', 'percentage']));
    data.topStaff = list(data.topStaff).map((item) => nullable(item, ['revenue', 'collectedAmount']));
    data.staffAnalytics = {
      ...record(data.staffAnalytics),
      performance: list(record(data.staffAnalytics).performance).map((item) => nullable(item, ['revenue', 'collectedAmount'])),
    };
    data.serviceAnalytics = {
      ...record(data.serviceAnalytics),
      mostBooked: list(record(data.serviceAnalytics).mostBooked).map((item) => nullable(item, ['revenue', 'percentage'])),
      leastBooked: list(record(data.serviceAnalytics).leastBooked).map((item) => nullable(item, ['revenue'])),
      serviceRevenue: [],
    };
    data.monthlyRevenueComparison = [];
    data.expenseAnalytics = {
      ...record(data.expenseAnalytics),
      estimatedProfit: null,
    };
    data.todaySchedule = (Array.isArray(data.todaySchedule) ? data.todaySchedule : []).map((item) => nullable(item, ['amount']));
    data.recentBookings = (Array.isArray(data.recentBookings) ? data.recentBookings : []).map((item) => nullable(item, ['amount', 'finalAmount']));
    data.branchPerformance = (Array.isArray(data.branchPerformance) ? data.branchPerformance : []).map((item) => nullable(item, ['revenue', 'revenuePercentage']));
    data.dashboardSummary = {
      ...record(data.dashboardSummary),
      today: nullable(record(data.dashboardSummary).today, ['salesAmount', 'cashCollected', 'upiCollected']),
      month: nullable(record(data.dashboardSummary).month, ['salesAmount', 'previousComparableSalesAmount', 'salesChangePercentage', 'approximateProfit']),
    };
    for (const key of ['todayRevenue', 'monthlyRevenue', 'pendingPayments']) kpis[key] = null;
  }
  if (!canViewBookings) {
    data.bookingAnalytics = nullable(data.bookingAnalytics, ['total', 'completed', 'confirmed', 'pending', 'cancelled', 'noShow', 'checkedIn', 'upcoming', 'today', 'inProgress', 'completionPercentage']);
    data.comparisons = {
      ...record(data.comparisons),
      bookings: nullable(record(data.comparisons).bookings, ['current', 'previous', 'difference', 'growthPercentage']),
    };
    data.bookingTrend = [];
    data.charts = { ...record(data.charts), bookingTrends: [], bookingStatusDistribution: [] };
    data.todaySchedule = [];
    data.recentBookings = [];
    data.upcoming = [];
    summary = nullable(summary, ['bookings', 'appointments', 'totalBookings']);
    for (const key of ['todayAppointments', 'pendingAppointments', 'completedAppointments', 'totalBookings', 'cancelledBookings']) kpis[key] = null;
    data.dashboardSummary = {
      ...record(data.dashboardSummary),
      today: nullable(record(data.dashboardSummary).today, ['appointmentCount', 'completedAppointmentCount']),
    };
  }
  if (!canViewCustomers) {
    summary = nullable(summary, ['customers', 'totalCustomers', 'newCustomers']);
    data.customerAnalytics = null;
    data.charts = { ...record(data.charts), customerGrowth: [], customerRetention: [] };
    data.comparisons = {
      ...record(data.comparisons),
      newCustomers: nullable(record(data.comparisons).newCustomers, ['current', 'previous', 'difference', 'growthPercentage']),
    };
    data.recentCustomers = [];
    data.recentBookings = (Array.isArray(data.recentBookings) ? data.recentBookings : []).map((item) => nullable(item, ['customerName']));
    data.todaySchedule = (Array.isArray(data.todaySchedule) ? data.todaySchedule : []).map((item) => nullable(item, ['customerName']));
    data.dashboardSummary = {
      ...record(data.dashboardSummary),
      month: nullable(record(data.dashboardSummary).month, ['customerCount', 'inactiveCustomerCount']),
    };
    for (const key of ['totalCustomers', 'newCustomers']) kpis[key] = null;
  }
  if (!canViewStaff) {
    summary = nullable(summary, ['staff', 'totalStaff']);
    data.staffAnalytics = null;
    data.topStaff = [];
    data.charts = { ...record(data.charts), staffPerformance: [] };
    data.attendance = null;
    data.todaySchedule = (Array.isArray(data.todaySchedule) ? data.todaySchedule : []).map((item) => nullable(item, ['staffName']));
    data.recentBookings = (Array.isArray(data.recentBookings) ? data.recentBookings : []).map((item) => nullable(item, ['staffName']));
  }
  if (!canViewReviews) {
    data.topStaff = (Array.isArray(data.topStaff) ? data.topStaff : []).map((item) => nullable(item, ['rating']));
    data.staffAnalytics = data.staffAnalytics ? {
      ...record(data.staffAnalytics),
      performance: list(record(data.staffAnalytics).performance).map((item) => nullable(item, ['rating'])),
    } : null;
    data.charts = {
      ...record(data.charts),
      staffPerformance: list(record(data.charts).staffPerformance).map((item) => nullable(item, ['rating'])),
    };
    summary = nullable(summary, ['reviews', 'averageRating']);
  }
  if (!canViewServices) {
    summary = nullable(summary, ['services', 'totalServices']);
    data.serviceAnalytics = null;
    data.topServices = [];
    data.serviceRevenue = [];
    data.charts = { ...record(data.charts), topServices: [] };
  }
  if (!canViewInventory) {
    data.inventory = null;
    data.inventorySummary = null;
    data.inventoryAnalytics = null;
  }
  if (!canViewExpenses) {
    data.expenses = null;
    data.expenseAnalytics = null;
    data.dashboardSummary = {
      ...record(data.dashboardSummary),
      month: nullable(record(data.dashboardSummary).month, ['expenseAmount', 'expenseCategories', 'approximateProfit']),
    };
  }
  if (!canViewReviews) {
    data.reviewSummary = null;
    data.reviewAnalytics = null;
    data.reviewRatings = [];
    data.recentReviews = [];
  }
  if (!canViewExpenses) {
    data.charts = { ...record(data.charts), expenseTrends: [] };
  }
  data.recentActivities = list(data.recentActivities)
    .filter((item) => {
      const activity = record(item);
      if (activity.type === 'REVIEW') return canViewReviews;
      if (activity.type === 'BOOKING') return canViewBookings;
      return true;
    })
    .map((item) => {
      if (canViewCustomers) return item;
      return { ...record(item), description: null };
    });

  data.summary = summary;
  data.kpis = kpis;
  return data;
}

export const dashboardController = {
  async getStats(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const result = await dashboardService.getStats(req.query as any, req.user);
      res.json({ success: true, data: await applyDashboardPermissions(req, result) });
    } catch (error: any) {
      next(error);
    }
  },
  async getFilters(req: AuthRequest, res: Response, next: NextFunction) {
    try { res.json({ success: true, data: await dashboardService.getFilters(req.query as any, req.user) }); } catch (error) { next(error); }
  },
  async getDashboard(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const user = req.user!;
      const result = await dashboardService.getDashboard(req.query as any, user);
      res.json({ success: true, data: await applyDashboardPermissions(req, result) });
    } catch (error: any) {
      error.code ??= 'DASHBOARD_FETCH_ERROR';
      next(error);
    }
  },
  async export(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const rows = await dashboardService.exportBookings(req.query as any, req.user);
      const escape = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""')}"`;
      const headers = ['Vendor Name', 'Salon Name', 'Branch Name', 'City', 'Booking Number', 'Customer Name', 'Service', 'Staff', 'Date', 'Amount', 'Payment Status', 'Booking Status'];
      const csv = [headers, ...rows].map((row) => row.map(escape).join(',')).join('\n');
      res.type('text/csv').attachment(`dashboard-${new Date().toISOString().slice(0, 10)}.csv`).send(csv);
    } catch (error) { next(error); }
  }
};
