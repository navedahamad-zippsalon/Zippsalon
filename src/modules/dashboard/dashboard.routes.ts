import { Router } from 'express';
import { dashboardController } from './dashboard.controller';
import { authenticate } from '../../common/middleware/auth.middleware';
import { requirePermissionOrRoles } from '../../common/middleware/permission.middleware';
import { validate } from '../../common/middleware/validate.middleware';
import { dashboardStatsQuerySchema } from '../../validators/dashboard';
import { checkModuleAccess } from '../subscription/module-access.middleware';

const router = Router();
const allowDashboard = requirePermissionOrRoles('dashboard.view', 'ADMIN', 'SUPER_ADMIN');
const dashboardModule = checkModuleAccess('dashboard');

/**
 * @swagger
 * /api/v1/dashboard:
 *   get:
 *     summary: Get dashboard KPIs, revenue, services, and reviews
 *     tags: [Dashboard]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: query
 *         name: period
 *         schema: { type: string, enum: [today, yesterday, week, this_week, last_week, month, this_month, last_month, last_3_months, last_6_months, year, this_year, last_year, custom] }
 *       - in: query
 *         name: range
 *         schema: { type: string, enum: [today, yesterday, 7d, 30d, 90d, thisWeek, lastWeek, thisMonth, lastMonth, last3Months, last6Months, thisYear, lastYear, custom] }
 *       - in: query
 *         name: startDate
 *         schema: { type: string, format: date }
 *       - in: query
 *         name: endDate
 *         schema: { type: string, format: date }
 *       - in: query
 *         name: salonId
 *         schema: { type: string, format: uuid }
 *       - in: query
 *         name: branchId
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200:
 *         description: Dashboard data scoped to the authenticated user's salons and branches
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean }
 *                 data:
 *                   type: object
 *                   properties:
 *                     kpis:
 *                       type: object
 *                       properties:
 *                         todayRevenue: { type: number }
 *                         monthlyRevenue: { type: number }
 *                     revenueOverview:
 *                       type: array
 *                       items:
 *                         type: object
 *                         properties:
 *                           date: { type: string }
 *                           revenue: { type: number }
 *                     serviceRevenue:
 *                       type: array
 *                       items:
 *                         type: object
 *                         properties:
 *                           serviceId: { type: string, nullable: true }
 *                           serviceName: { type: string }
 *                           revenue: { type: number }
 *                           percentage: { type: number }
 *                     reviewSummary:
 *                       type: object
 *                       properties:
 *                         averageRating: { type: number }
 *                         totalReviews: { type: integer }
 *                         distribution: { type: object, additionalProperties: { type: integer } }
 *                     recentReviews: { type: array, items: { type: object } }
 *       400: { description: Invalid date range or query }
 *       403: { description: Insufficient permission or requested salon/branch is outside the user's scope }
 * /api/v1/dashboard/overview:
 *   get:
 *     summary: Get the dynamic dashboard analytics overview
 *     description: Returns database-backed analytics, zero-filled charts, and previous-period comparisons in Asia/Kolkata business time. ADMIN/SUPER_ADMIN can view platform totals; other callers require dashboard.view and are restricted to their authorized salon/branch scope. Customer and staff self-service dashboards remain on their dedicated endpoints.
 *     tags: [Dashboard]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: period, schema: { type: string, enum: [today, yesterday, this_week, last_week, this_month, last_month, last_3_months, last_6_months, this_year, last_year, custom] }, description: Calendar period. Custom ranges cannot include future dates. }
 *       - { in: query, name: range, schema: { type: string, enum: [today, yesterday, 7d, 30d, 90d, thisWeek, lastWeek, thisMonth, lastMonth, last3Months, last6Months, thisYear, lastYear, custom] }, description: Legacy period alias retained for existing clients. }
 *       - { in: query, name: startDate, schema: { type: string, format: date }, description: Required with endDate for a custom period. }
 *       - { in: query, name: endDate, schema: { type: string, format: date }, description: Required with startDate for a custom period. }
 *       - { in: query, name: salonId, schema: { type: string, format: uuid }, description: Must be within the authenticated user's authorized salon scope. }
 *       - { in: query, name: branchId, schema: { type: string, format: uuid }, description: Must be an authorized branch of the selected salon. }
 *       - { in: query, name: staffId, schema: { type: string, format: uuid }, description: Optional staff filter, applied only inside the authorized scope. }
 *       - { in: query, name: serviceId, schema: { type: string, format: uuid }, description: Optional service filter, applied only inside the authorized scope. }
 *     responses:
 *       200:
 *         description: Analytics, filters, comparisons, trends, summaries, and recent activity
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean }
 *                 data:
 *                   type: object
 *                   properties:
 *                     filters:
 *                       type: object
 *                       properties:
 *                         period: { type: string }
 *                         startDate: { type: string, format: date }
 *                         endDate: { type: string, format: date }
 *                         timezone: { type: string, example: Asia/Kolkata }
 *                     summary: { type: object, description: Database-derived summary KPIs }
 *                     bookingAnalytics: { type: object, description: Booking status counts and completion percentage }
 *                     revenueAnalytics: { type: object, description: Collected, refunded, pending, tax, invoice and payment-method totals }
 *                     customerAnalytics: { type: object, description: Customer counts, booking frequency and returning-customer metrics }
 *                     staffAnalytics: { type: object, description: Staff availability, performance and attendance }
 *                     serviceAnalytics: { type: object, description: Most/least booked services and service revenue attribution }
 *                     inventoryAnalytics: { type: object, description: Stock summary and inventory movement }
 *                     expenseAnalytics: { type: object, description: Expense totals, categories, trends and explicitly estimated profit }
 *                     reviewAnalytics: { type: object, description: Moderation counts, public ratings and rating distribution }
 *                     comparisons: { type: object, description: Current and comparable previous-period values, differences and growth }
 *                     charts: { type: object, description: Zero-filled booking, revenue, customer, payment, service, staff and expense chart series }
 *                     recentActivities: { type: array, items: { type: object } }
 *       400: { description: Invalid period or date range }
 *       401: { description: Authentication required }
 *       403: { description: Dashboard permission or authorized scope is required }
 *       500: { description: Analytics query failed }
 * /api/v1/dashboard/stats:
 *   get:
 *     summary: Get detailed dashboard statistics
 *     tags: [Dashboard]
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200: { description: Dashboard statistics and revenue trends }
 * /api/v1/dashboard/filters:
 *   get:
 *     summary: Get dashboard filters within the user's authorized scope
 *     tags: [Dashboard]
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200: { description: Available dashboard filters }
 * /api/v1/dashboard/filter-options:
 *   get:
 *     summary: Get dashboard filter options
 *     tags: [Dashboard]
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200: { description: Available dashboard filter options }
 * /api/v1/dashboard/export:
 *   get:
 *     summary: Export dashboard bookings as CSV
 *     tags: [Dashboard]
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200: { description: CSV export }
 */
router.get('/stats', authenticate, dashboardModule, allowDashboard, validate({ query: dashboardStatsQuerySchema }), dashboardController.getStats);
router.get('/filters', authenticate, dashboardModule, allowDashboard, validate({ query: dashboardStatsQuerySchema }), dashboardController.getFilters);
// Consolidated aliases used by the current admin/vendor dashboard clients.  Keep
// the original endpoints above intact for existing consumers.
router.get('/', authenticate, dashboardModule, allowDashboard, validate({ query: dashboardStatsQuerySchema }), dashboardController.getDashboard);
router.get('/filter-options', authenticate, dashboardModule, allowDashboard, validate({ query: dashboardStatsQuerySchema }), dashboardController.getFilters);
router.get('/overview', authenticate, dashboardModule, allowDashboard, validate({ query: dashboardStatsQuerySchema }), dashboardController.getDashboard);
router.get('/export', authenticate, dashboardModule, requirePermissionOrRoles('dashboard.export', 'ADMIN', 'SUPER_ADMIN'), validate({ query: dashboardStatsQuerySchema }), dashboardController.export);

export default router;
