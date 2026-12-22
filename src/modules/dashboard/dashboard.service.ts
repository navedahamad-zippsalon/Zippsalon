import { Prisma } from '@prisma/client';
import { prisma } from '../../infrastructure/database/prisma';
import { normalizeCountry } from './country';
import logger from '../../infrastructure/logger/logger';
import { isVendorUser } from '../../common/utils/role.util';
import { isBranchModuleEnabledForActor, isBranchModuleEnabledForSalon } from '../salon/branch-access.service';

type DashboardQuery = {
  country?: string; countryId?: string; stateId?: string; cityId?: string; city?: string; salonId?: string; branchId?: string; vendorId?: string;
  status?: 'ACTIVE' | 'INACTIVE';
  range?: 'today' | 'yesterday' | '7d' | '30d' | '90d' | 'thisWeek' | 'lastWeek' | 'thisMonth' | 'lastMonth' | 'last3Months' | 'last6Months' | 'thisYear' | 'lastYear' | 'this_week' | 'last_week' | 'this_month' | 'last_month' | 'last_3_months' | 'last_6_months' | 'this_year' | 'last_year' | 'custom';
  period?: string; startDate?: string; endDate?: string; search?: string;
  serviceId?: string; staffId?: string; bookingStatus?: 'PENDING' | 'CONFIRMED' | 'CHECKED_IN' | 'IN_PROGRESS' | 'DONE' | 'CANCELLED' | 'NO_SHOW';
  paymentStatus?: 'PENDING' | 'COMPLETED' | 'FAILED' | 'REFUNDED';
};
type DashboardUser = { userId: string; roles: string[] };
type Scope = { salonIds: string[]; branchId?: string };
const BUSINESS_TIMEZONE = process.env.APP_TIMEZONE || 'Asia/Kolkata';

const admin = (user: DashboardUser) => user.roles.some((role) => ['ADMIN', 'SUPER_ADMIN'].includes(role));
const vendor = (user: DashboardUser) => isVendorUser(user.roles);
const fail = (status: number, message: string): never => { throw Object.assign(new Error(message), { status }); };
const DASHBOARD_PAYMENT_METHODS = ['CASH', 'UPI', 'GOOGLE_PAY', 'PHONEPE', 'PAYTM', 'AMAZON_PAY', 'CARD', 'BANK_TRANSFER', 'OTHER', 'RAZORPAY', 'WALLET'];

function normalizedDashboardQuery(query: DashboardQuery = {}): DashboardQuery {
  const country = normalizeCountry(query.countryId ?? query.country ?? 'India');
  const periodAliases: Record<string, DashboardQuery['range']> = {
    today: 'today',
    yesterday: 'yesterday',
    week: 'this_week',
    thisWeek: 'this_week',
    this_week: 'this_week',
    lastWeek: 'last_week',
    last_week: 'last_week',
    month: 'this_month',
    thisMonth: 'this_month',
    this_month: 'this_month',
    lastMonth: 'last_month',
    last_month: 'last_month',
    last3Months: 'last_3_months',
    last_3_months: 'last_3_months',
    last6Months: 'last_6_months',
    last_6_months: 'last_6_months',
    year: 'this_year',
    thisYear: 'this_year',
    this_year: 'this_year',
    lastYear: 'last_year',
    last_year: 'last_year',
    custom: 'custom',
  };
  const requestedPeriod = query.startDate || query.endDate ? 'custom' : query.period ?? query.range;
  const canonicalPeriod = requestedPeriod ? periodAliases[requestedPeriod] ?? requestedPeriod as DashboardQuery['range'] : undefined;
  return {
    ...query,
    country,
    countryId: country,
    cityId: query.cityId ?? query.city,
    period: query.period ? canonicalPeriod : query.period,
    range: canonicalPeriod ?? query.range,
    status: query.status?.toUpperCase() as DashboardQuery['status'],
    bookingStatus: query.bookingStatus?.toUpperCase() as DashboardQuery['bookingStatus'],
    search: query.search?.trim() || undefined,
  };
}

function monthDayBounds(reference: Date, monthOffset: number) {
  const { year, month, day } = localDateParts(reference);
  const targetMonth = new Date(Date.UTC(year, month - 1 + monthOffset, 1));
  const targetYear = targetMonth.getUTCFullYear();
  const targetMonthNumber = targetMonth.getUTCMonth() + 1;
  const targetDay = Math.min(day, new Date(Date.UTC(targetYear, targetMonthNumber, 0)).getUTCDate());
  return localDayBounds(targetYear, targetMonthNumber, targetDay);
}

function dateRange(query: DashboardQuery, reference = new Date()) {
  const normalized = normalizedDashboardQuery(query);
  const today = businessDayBounds(reference);
  const currentMonth = businessMonthBounds(reference);
  const currentYear = businessYearBounds(reference);
  const localToday = localDateParts(today.start);
  const weekday = new Intl.DateTimeFormat('en-US', { timeZone: BUSINESS_TIMEZONE, weekday: 'short' }).format(today.start);
  const daysSinceMonday = ({ Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 } as Record<string, number>)[weekday] ?? 0;
  const monday = new Date(Date.UTC(localToday.year, localToday.month - 1, localToday.day - daysSinceMonday));
  const weekStart = localMidnightUtc(monday.getUTCFullYear(), monday.getUTCMonth() + 1, monday.getUTCDate());
  const period = normalized.range ?? 'today';
  const previousWeekEnd = weekStart.getTime() - 1;
  const lastWeekStart = new Date(weekStart.getTime() - 7 * 86400000);
  const lastWeekEnd = new Date(previousWeekEnd);
  const start = normalized.startDate
    ? businessDateBounds(normalized.startDate).start
    : period === 'yesterday'
      ? localDayBounds(localToday.year, localToday.month, localToday.day - 1).start
      : period === '7d' ? new Date(today.start.getTime() - 6 * 86400000)
        : period === '30d' ? new Date(today.start.getTime() - 29 * 86400000)
          : period === '90d' ? new Date(today.start.getTime() - 89 * 86400000)
            : period === 'this_week' ? weekStart
              : period === 'last_week' ? lastWeekStart
                : period === 'this_month' ? currentMonth.start
                  : period === 'last_month' ? businessMonthBounds(new Date(currentMonth.start.getTime() - 1)).start
                    : period === 'last_3_months' ? monthDayBounds(reference, -3).start
                      : period === 'last_6_months' ? monthDayBounds(reference, -6).start
                        : period === 'this_year' ? currentYear.start
                          : period === 'last_year' ? businessYearBounds(new Date(currentYear.start.getTime() - 1)).start
                            : today.start;
  const end = normalized.endDate
    ? businessDateBounds(normalized.endDate).end
    : period === 'yesterday'
      ? localDayBounds(localToday.year, localToday.month, localToday.day - 1).end
      : period === 'last_week' ? lastWeekEnd
        : period === 'last_month' ? new Date(currentMonth.start.getTime() - 1)
          : period === 'last_year' ? new Date(currentYear.start.getTime() - 1)
            : period === 'this_week' || period === 'this_month' || period === 'last_3_months' || period === 'last_6_months' || period === 'this_year'
              ? today.end
              : period === '7d' || period === '30d' || period === '90d' ? today.end
                : today.end;
  if (start > end) fail(400, 'startDate must be before endDate');
  if (period === 'custom' && end > today.end) fail(400, 'Custom date ranges cannot include future dates');
  return { start, end };
}

export function resolveDashboardDateRange(query: DashboardQuery = {}, reference = new Date()) {
  return dateRange(normalizedDashboardQuery(query), reference);
}

type DashboardGranularity = 'hour' | 'day' | 'month';

function dashboardGranularity(query: DashboardQuery, start: Date, end: Date): DashboardGranularity {
  const period = normalizedDashboardQuery(query).range;
  if (period === 'today' || period === 'yesterday') return 'hour';
  if (period === 'last_3_months' || period === 'last_6_months' || period === 'this_year' || period === 'last_year') return 'month';
  if (period === 'custom') {
    const days = Math.ceil((end.getTime() - start.getTime() + 1) / 86400000);
    if (days <= 2) return 'hour';
    if (days > 62) return 'month';
  }
  if (period === '90d') return 'month';
  return 'day';
}

function chartBucketKey(date: Date, granularity: DashboardGranularity) {
  const { year, month, day } = localDateParts(date);
  if (granularity === 'month') return `${year}-${String(month).padStart(2, '0')}`;
  if (granularity === 'day') return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const hour = Number(new Intl.DateTimeFormat('en-US', {
    timeZone: BUSINESS_TIMEZONE,
    hour: '2-digit',
    hourCycle: 'h23',
  }).format(date));
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')} ${String(hour).padStart(2, '0')}:00`;
}

function chartBucketKeys(query: DashboardQuery, start: Date, end: Date, granularityOverride?: DashboardGranularity) {
  const granularity = granularityOverride ?? dashboardGranularity(query, start, end);
  const startParts = localDateParts(start);
  const endParts = localDateParts(end);
  const startDate = new Date(Date.UTC(startParts.year, startParts.month - 1, startParts.day));
  const endDate = new Date(Date.UTC(endParts.year, endParts.month - 1, endParts.day));
  const keys: string[] = [];

  if (granularity === 'hour') {
    for (let day = new Date(startDate); day <= endDate; day.setUTCDate(day.getUTCDate() + 1)) {
      for (let hour = 0; hour < 24; hour += 1) {
        const midnight = localMidnightUtc(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate());
        keys.push(chartBucketKey(new Date(midnight.getTime() + hour * 3600000), 'hour'));
      }
    }
    return keys;
  }

  if (granularity === 'month') {
    const cursor = new Date(Date.UTC(startParts.year, startParts.month - 1, 1));
    const last = new Date(Date.UTC(endParts.year, endParts.month - 1, 1));
    while (cursor <= last) {
      keys.push(chartBucketKey(localMidnightUtc(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 1), 'month'));
      cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    }
    return keys;
  }

  for (let day = new Date(startDate); day <= endDate; day.setUTCDate(day.getUTCDate() + 1)) {
    keys.push(chartBucketKey(localMidnightUtc(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate()), 'day'));
  }
  return keys;
}

function bucketExpression(alias: 'b' | 'p' | 'r' | 'c', granularity: DashboardGranularity) {
  const timestamp = alias === 'p'
    ? Prisma.sql`COALESCE("p"."completedAt", "p"."createdAt")`
    : alias === 'r'
      ? Prisma.sql`COALESCE("r"."processedAt", "r"."updatedAt")`
      : alias === 'c'
        ? Prisma.sql`"c"."firstVisit"`
        : Prisma.sql`${Prisma.raw('"b"."bookingDate"')}`;
  const localTimestamp = Prisma.sql`${timestamp} AT TIME ZONE ${BUSINESS_TIMEZONE}`;
  if (granularity === 'hour') return Prisma.sql`TO_CHAR(DATE_TRUNC('hour', ${localTimestamp}), 'YYYY-MM-DD HH24:00')`;
  if (granularity === 'month') return Prisma.sql`TO_CHAR(DATE_TRUNC('month', ${localTimestamp}), 'YYYY-MM')`;
  return Prisma.sql`TO_CHAR(DATE_TRUNC('day', ${localTimestamp}), 'YYYY-MM-DD')`;
}

async function salonsFor(query: DashboardQuery, user: DashboardUser) {
  const normalized = normalizedDashboardQuery(query);
  const branchModuleEnabled = admin(user)
    ? true
    : normalized.salonId
      ? await isBranchModuleEnabledForSalon(normalized.salonId)
      : normalized.branchId
        ? await isBranchModuleEnabledForSalon(normalized.branchId)
        : await isBranchModuleEnabledForActor(user);
  if (!admin(user) && vendor(user) && normalized.vendorId && normalized.vendorId !== user.userId) fail(403, 'You cannot access another vendor');
  const userScope = admin(user) ? {} : vendor(user) ? { OR: [{ ownerId: user.userId }, { parent: { ownerId: user.userId } }] } : { OR: [{ ownerId: user.userId }, { staff: { some: { userId: user.userId, isActive: true } } }, { branches: { some: { staff: { some: { userId: user.userId, isActive: true } } } } }] };
  const vendorScope = normalized.vendorId ? { OR: [{ ownerId: normalized.vendorId }, { parent: { ownerId: normalized.vendorId } }] } : {};
  const where: any = { AND: [userScope, vendorScope], ...(normalized.status ? { isActive: normalized.status === 'ACTIVE' } : {}), ...(normalized.search ? { OR: [{ name: { contains: normalized.search, mode: 'insensitive' } }, { owner: { firstName: { contains: normalized.search, mode: 'insensitive' } } }, { owner: { lastName: { contains: normalized.search, mode: 'insensitive' } } }, { address: { city: { contains: normalized.search, mode: 'insensitive' } } }, { parent: { name: { contains: normalized.search, mode: 'insensitive' } } }] } : {}) };
  if (normalized.countryId || normalized.cityId || normalized.stateId) {
    where.address = {
      ...(normalized.countryId ? { country: { equals: normalized.countryId, mode: 'insensitive' } } : {}),
      ...(normalized.cityId ? { city: { equals: normalized.cityId, mode: 'insensitive' } } : {}),
      ...(normalized.stateId ? { state: { equals: normalized.stateId, mode: 'insensitive' } } : {}),
    };
  }
  const all = await prisma.salon.findMany({ where, select: { id: true, name: true, ownerId: true, parentId: true, isActive: true, address: { select: { city: true, state: true, country: true } }, owner: { select: { firstName: true, lastName: true } } } });

  const selected = query.salonId ? all.find((salon) => salon.id === query.salonId) : undefined;
  if (query.salonId && !selected) fail(403, 'Salon is outside your scope');
  if (query.branchId) {
    const branch = all.find((salon) => salon.id === query.branchId && Boolean(salon.parentId));
    if (!branch) fail(403, 'Branch is outside your scope');
    if (query.salonId && branch?.parentId !== query.salonId) fail(400, 'Branch does not belong to the selected salon');
  }
  const selectedSalon = selected?.parentId ? all.find((salon) => salon.id === selected.parentId) : selected;
  const vendorRootIds = normalized.vendorId ? all.filter((salon) => !salon.parentId && salon.ownerId === normalized.vendorId).map((salon) => salon.id) : [];
  const rootScopeIds = selectedSalon
    ? [selectedSalon.id, ...all.filter((salon) => salon.parentId === selectedSalon.id).map((salon) => salon.id)]
    : (normalized.vendorId && vendorRootIds.length > 0 ? vendorRootIds.flatMap((rootId) => [rootId, ...all.filter((salon) => salon.parentId === rootId).map((salon) => salon.id)]) : all.filter((salon) => !salon.parentId).map((salon) => salon.id));
  const salonIds = [...new Set(rootScopeIds)];
  return {
    all,
    salonIds,
    branchId: branchModuleEnabled ? query.branchId ?? (selected?.parentId ? selected.id : undefined) : undefined,
  };
}

export async function resolveDashboardScope(query: DashboardQuery = {}, user: DashboardUser = { userId: '', roles: [] }) {
  const normalized = normalizedDashboardQuery(query);
  const selected = await salonsFor(normalized, user);
  const scope: Scope = { salonIds: selected.salonIds, branchId: selected.branchId };
  const locationIds = scope.branchId
    ? [scope.branchId]
    : selected.all
      .filter((salon) => !salon.parentId ? scope.salonIds.includes(salon.id) : scope.salonIds.includes(salon.parentId))
      .map((salon) => salon.id);
  return { ...scope, locationIds };
}

function bookingWhere(query: DashboardQuery, scope: Scope, start: Date, end: Date): any {
  return {
    salonId: { in: scope.salonIds },
    ...(scope.branchId ? { branchId: scope.branchId } : {}),
    bookingDate: { gte: start, lte: end },
    ...(query.bookingStatus ? { status: query.bookingStatus } : {}),
    ...(query.paymentStatus ? { payments: { some: { status: query.paymentStatus } } } : {}),
    ...(query.staffId ? { OR: [{ staffId: query.staffId }, { services: { some: { staffId: query.staffId } } }] } : {}),
    ...(query.serviceId ? { services: { some: { serviceId: query.serviceId } } } : {}),
  };
}

function revenueBookingWhere(query: DashboardQuery, scope: Scope): Prisma.BookingWhereInput {
  return {
    salonId: { in: scope.salonIds },
    ...(scope.branchId ? { branchId: scope.branchId } : {}),
    status: { notIn: ['CANCELLED', 'NO_SHOW'], ...(query.bookingStatus ? { equals: query.bookingStatus } : {}) },
    ...(query.staffId ? { staffId: query.staffId } : {}),
    ...(query.serviceId ? { services: { some: { serviceId: query.serviceId } } } : {}),
  };
}

function paymentScopeSql(query: DashboardQuery, scope: Scope) {
  const bookingStatusFilter = query.bookingStatus
    ? Prisma.sql`AND (b.id IS NULL OR b.status = CAST(${query.bookingStatus} AS "BookingStatus"))`
    : Prisma.empty;
  const serviceFilter = query.serviceId
    ? Prisma.sql`AND (
        EXISTS (SELECT 1 FROM "BookingService" bs WHERE bs."bookingId" = b.id AND bs."serviceId" = ${query.serviceId})
        OR EXISTS (SELECT 1 FROM "BillingInvoiceItem" ii WHERE ii."invoiceId" = COALESCE(i.id, bi.id) AND ii."serviceId" = ${query.serviceId})
      )`
    : Prisma.empty;
  const staffFilter = query.staffId
    ? Prisma.sql`AND (
        b."staffId" = ${query.staffId}
        OR EXISTS (SELECT 1 FROM "BookingService" bs WHERE bs."bookingId" = b.id AND bs."staffId" = ${query.staffId})
        OR EXISTS (SELECT 1 FROM "BillingInvoiceItem" ii WHERE ii."invoiceId" = COALESCE(i.id, bi.id) AND ii."staffId" = ${query.staffId})
      )`
    : Prisma.empty;
  return Prisma.sql`
    COALESCE(b."salonId", i."salonId", bi."salonId") IN (${Prisma.join(scope.salonIds)})
    AND (${scope.branchId ? Prisma.sql`COALESCE(b."branchId", i."branchId", bi."branchId") = ${scope.branchId}` : Prisma.sql`TRUE`})
    AND (b.id IS NULL OR b.status NOT IN ('CANCELLED', 'NO_SHOW'))
    AND (COALESCE(i.status, bi.status) IS NULL OR COALESCE(i.status, bi.status) <> 'CANCELLED')
    ${bookingStatusFilter}
    ${serviceFilter}
    ${staffFilter}
  `;
}

function paymentJoinsSql() {
  return Prisma.sql`
    LEFT JOIN "BillingInvoice" i ON i.id = p."invoiceId"
    LEFT JOIN "Booking" b ON b.id = COALESCE(p."bookingId", i."bookingId")
    LEFT JOIN LATERAL (
      SELECT candidate.*
      FROM "BillingInvoice" candidate
      WHERE candidate."bookingId" = b.id
        AND candidate.status = 'ISSUED'
        AND p."invoiceId" IS NULL
      ORDER BY candidate."invoiceDate" DESC, candidate."createdAt" DESC
      LIMIT 1
    ) bi ON TRUE
  `;
}

async function paymentTotals(query: DashboardQuery, scope: Scope, start: Date, end: Date) {
  if (!scope.salonIds.length) return { paid: 0, grossPaid: 0, revenue: 0, tax: 0, pending: 0, refunded: 0, paymentMethods: [] };
  const scopeFilter = paymentScopeSql(query, scope);
  const joins = paymentJoinsSql();
  const [payments, refunds, pendingRows] = await Promise.all([
    prisma.$queryRaw<Array<{ method: string; grossPaid: number; taxPaid: number }>>(Prisma.sql`
      SELECT p.method::text AS method,
        COALESCE(SUM(p.amount), 0)::float AS "grossPaid",
        COALESCE(SUM(
          p.amount * CASE
            WHEN COALESCE(i."grandTotal", bi."grandTotal", b."finalAmount") > 0
              THEN COALESCE(i."totalGst", bi."totalGst", b."totalTaxAmount", 0) / COALESCE(i."grandTotal", bi."grandTotal", b."finalAmount")
            ELSE 0
          END
        ), 0)::float AS "taxPaid"
      FROM "Payment" p
      ${joins}
      WHERE p.status IN ('COMPLETED', 'REFUNDED')
        AND COALESCE(p."completedAt", p."createdAt") >= ${start}
        AND COALESCE(p."completedAt", p."createdAt") <= ${end}
        AND ${scopeFilter}
      GROUP BY p.method
    `),
    prisma.$queryRaw<Array<{ method: string; amount: number; tax: number }>>(Prisma.sql`
      SELECT p.method::text AS method,
        COALESCE(SUM(r.amount), 0)::float AS amount,
        COALESCE(SUM(r."totalTaxAdjustment"), 0)::float AS tax
      FROM "PaymentRefund" r
      JOIN "Payment" p ON p.id = r."paymentId"
      ${joins}
      WHERE r.status = 'PROCESSED'
        AND COALESCE(r."processedAt", r."updatedAt") >= ${start}
        AND COALESCE(r."processedAt", r."updatedAt") <= ${end}
        AND ${scopeFilter}
      GROUP BY p.method
    `),
    prisma.$queryRaw<Array<{ pending: number }>>(Prisma.sql`
      SELECT COALESCE(SUM(amount), 0)::float AS pending
      FROM (
        SELECT GREATEST(i."balanceDue", 0)::float AS amount
        FROM "BillingInvoice" i
        LEFT JOIN "Booking" b ON b.id = i."bookingId"
        WHERE i.status = 'ISSUED'
          AND i."balanceDue" > 0
          AND i."invoiceDate" >= ${start}
          AND i."invoiceDate" <= ${end}
          AND i."salonId" IN (${Prisma.join(scope.salonIds)})
          AND (${scope.branchId ? Prisma.sql`i."branchId" = ${scope.branchId}` : Prisma.sql`TRUE`})
          AND (b.id IS NULL OR b.status NOT IN ('CANCELLED', 'NO_SHOW'))
          AND (${query.serviceId ? Prisma.sql`EXISTS (SELECT 1 FROM "BillingInvoiceItem" ii WHERE ii."invoiceId" = i.id AND ii."serviceId" = ${query.serviceId})` : Prisma.sql`TRUE`})
          AND (${query.staffId ? Prisma.sql`EXISTS (SELECT 1 FROM "BillingInvoiceItem" ii WHERE ii."invoiceId" = i.id AND ii."staffId" = ${query.staffId})` : Prisma.sql`TRUE`})
        UNION ALL
        SELECT GREATEST(b."finalAmount" - b."totalPaid", 0)::float AS amount
        FROM "Booking" b
        WHERE b."salonId" IN (${Prisma.join(scope.salonIds)})
          AND (${scope.branchId ? Prisma.sql`b."branchId" = ${scope.branchId}` : Prisma.sql`TRUE`})
          AND b.status NOT IN ('CANCELLED', 'NO_SHOW')
          AND b."finalAmount" > b."totalPaid"
          AND b."bookingDate" >= ${start}
          AND b."bookingDate" <= ${end}
          AND NOT EXISTS (SELECT 1 FROM "BillingInvoice" i WHERE i."bookingId" = b.id)
          AND (${query.serviceId ? Prisma.sql`EXISTS (SELECT 1 FROM "BookingService" bs WHERE bs."bookingId" = b.id AND bs."serviceId" = ${query.serviceId})` : Prisma.sql`TRUE`})
          AND (${query.staffId ? Prisma.sql`(b."staffId" = ${query.staffId} OR EXISTS (SELECT 1 FROM "BookingService" bs WHERE bs."bookingId" = b.id AND bs."staffId" = ${query.staffId}))` : Prisma.sql`TRUE`})
      ) outstanding
    `),
  ]);
  const refundsByMethod = new Map(refunds.map((row) => [row.method, { amount: Number(row.amount), tax: Number(row.tax) }]));
  const methods = new Set([...payments.map((row) => row.method), ...refunds.map((row) => row.method)]);
  const paymentMethods = [...methods].map((method) => {
    const paidRow = payments.find((row) => row.method === method);
    const refundRow = refundsByMethod.get(method);
    return {
      method,
      grossPaid: Number(paidRow?.grossPaid ?? 0),
      tax: Number(paidRow?.taxPaid ?? 0),
      refunded: refundRow?.amount ?? 0,
      refundTax: refundRow?.tax ?? 0,
      netCollected: Number(paidRow?.grossPaid ?? 0) - (refundRow?.amount ?? 0),
    };
  });
  const grossPaid = paymentMethods.reduce((sum, row) => sum + row.grossPaid, 0);
  const taxPaid = paymentMethods.reduce((sum, row) => sum + row.tax, 0);
  const refunded = paymentMethods.reduce((sum, row) => sum + row.refunded, 0);
  const refundTax = paymentMethods.reduce((sum, row) => sum + row.refundTax, 0);
  return {
    paid: grossPaid - refunded,
    grossPaid,
    revenue: grossPaid - taxPaid - (refunded - refundTax),
    tax: taxPaid - refundTax,
    pending: Number(pendingRows[0]?.pending ?? 0),
    refunded,
    paymentMethods,
  };
}

function businessDate(reference = new Date()) {
  const { year, month, day } = localDateParts(reference);
  return { year, month, day, value: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}` };
}

function previousComparablePeriodBounds(query: DashboardQuery, start: Date, end: Date) {
  const period = normalizedDashboardQuery(query).range;
  const day = 86400000;
  if (period === 'today' || period === 'yesterday') {
    const previousDay = localDateParts(new Date(start.getTime() - day));
    return localDayBounds(previousDay.year, previousDay.month, previousDay.day);
  }
  if (period === 'this_week' || period === 'last_week') {
    const previousStart = new Date(start.getTime() - 7 * day);
    const previousEnd = period === 'this_week'
      ? new Date(previousStart.getTime() + (end.getTime() - start.getTime()))
      : new Date(start.getTime() - 1);
    return { start: previousStart, end: previousEnd };
  }
  if (period === 'this_month' || period === 'last_month') {
    const previousMonth = businessMonthBounds(new Date(start.getTime() - 1));
    const endDay = period === 'last_month'
      ? localDateParts(previousMonth.end).day
      : Math.min(localDateParts(end).day, localDateParts(previousMonth.end).day);
    const previousMonthStart = localDateParts(previousMonth.start);
    return {
      start: previousMonth.start,
      end: localDayBounds(previousMonthStart.year, previousMonthStart.month, endDay).end,
    };
  }
  if (period === 'this_year' || period === 'last_year') {
    const previousYear = businessYearBounds(new Date(start.getTime() - 1));
    if (period === 'last_year') return previousYear;
    const endParts = localDateParts(end);
    const previousYearStart = localDateParts(previousYear.start);
    const previousEndDay = Math.min(
      endParts.day,
      new Date(Date.UTC(previousYearStart.year, endParts.month, 0)).getUTCDate(),
    );
    return {
      start: previousYear.start,
      end: localDayBounds(previousYearStart.year, endParts.month, previousEndDay).end,
    };
  }
  if (period === 'last_3_months' || period === 'last_6_months') {
    const months = period === 'last_3_months' ? 3 : 6;
    return {
      start: monthDayBounds(start, -months).start,
      end: monthDayBounds(end, -months).end,
    };
  }
  const duration = end.getTime() - start.getTime() + 1;
  return { start: new Date(start.getTime() - duration), end: new Date(start.getTime() - 1) };
}

async function dashboardSummary(
  query: DashboardQuery,
  user: DashboardUser,
  scope: Scope,
  todaySnapshot?: { salesAmount: number; appointmentCount: number; completedAppointmentCount: number },
) {
  const today = businessDayBounds();
  const todayDate = businessDate(today.start);
  const selectedPeriod = dateRange(query);
  const previousComparable = previousComparablePeriodBounds(query, selectedPeriod.start, selectedPeriod.end);
  const periodStartDate = businessDate(selectedPeriod.start);
  const periodEndDate = businessDate(selectedPeriod.end);
  const dateOnlyStart = new Date(Date.UTC(periodStartDate.year, periodStartDate.month - 1, periodStartDate.day));
  const dateOnlyEnd = new Date(Date.UTC(periodEndDate.year, periodEndDate.month - 1, periodEndDate.day));
  const inactiveCutoffDate = new Date(Date.UTC(todayDate.year, todayDate.month - 1, todayDate.day - 45));
  const inactiveBefore = localMidnightUtc(
    inactiveCutoffDate.getUTCFullYear(),
    inactiveCutoffDate.getUTCMonth() + 1,
    inactiveCutoffDate.getUTCDate(),
  );
  const namePromise = () => prisma.user.findUnique({
    where: { id: user.userId },
    select: { firstName: true, lastName: true },
  });

  if (!scope.salonIds.length) {
    const account = await namePromise();
    return {
      greeting: { displayName: `${account?.firstName ?? ''} ${account?.lastName ?? ''}`.trim(), businessDate: todayDate.value },
      today: { salesAmount: 0, billCount: 0, cashCollected: 0, upiCollected: 0, appointmentCount: 0, completedAppointmentCount: 0 },
      month: { salesAmount: 0, previousComparableSalesAmount: 0, salesChangePercentage: null, expenseAmount: 0, expenseCategories: [], approximateProfit: 0, customerCount: 0, inactiveCustomerCount: 0 },
      currency: 'INR',
      timezone: BUSINESS_TIMEZONE,
      generatedAt: new Date().toISOString(),
    };
  }

  const expenseWhere: Prisma.ExpenseWhereInput = {
    salonId: { in: scope.salonIds },
    ...(scope.branchId ? { branchId: scope.branchId } : {}),
    expenseDate: { gte: dateOnlyStart, lte: dateOnlyEnd },
    status: 'ACTIVE',
    deletedAt: null,
  };
  const customerScope = Prisma.join(scope.salonIds);
  const todayDateOnly = dateOnlyBounds(today.start, today.end);
  const customerScopeBranchFilter = scope.branchId ? Prisma.sql`AND b."branchId" = ${scope.branchId}` : Prisma.empty;
  const includeSalonCustomers = scope.branchId ? Prisma.empty : Prisma.sql`
    UNION
    SELECT sc."userId" AS "customerId"
    FROM "SalonCustomer" sc
    WHERE sc."salonId" IN (${customerScope})
  `;

  const [todayPayments, todayBillCount, monthSales, previousSales, expensesByCategory, customerRows, account] = await Promise.all([
    paymentTotals(query, scope, today.start, today.end),
    prisma.billingInvoice.count({
      where: {
        salonId: { in: scope.salonIds },
        ...(scope.branchId ? { branchId: scope.branchId } : {}),
        status: 'ISSUED',
        invoiceDate: { gte: todayDateOnly.start, lte: todayDateOnly.end },
      },
    }),
    paymentTotals(query, scope, selectedPeriod.start, selectedPeriod.end),
    paymentTotals(query, scope, previousComparable.start, previousComparable.end),
    prisma.expense.groupBy({ by: ['categoryId'], where: expenseWhere, _sum: { amount: true } }),
    prisma.$queryRaw<Array<{ customerCount: number; inactiveCustomerCount: number }>>(Prisma.sql`
      WITH eligible_customers AS (
        SELECT DISTINCT b."customerId"
        FROM "Booking" b
        WHERE b."salonId" IN (${customerScope}) ${customerScopeBranchFilter}
        ${includeSalonCustomers}
      )
      SELECT COUNT(*)::int AS "customerCount",
        COUNT(*) FILTER (WHERE
          EXISTS (
            SELECT 1 FROM "Booking" older
            WHERE older."customerId" = eligible_customers."customerId"
              AND older."salonId" IN (${customerScope}) ${scope.branchId ? Prisma.sql`AND older."branchId" = ${scope.branchId}` : Prisma.empty}
              AND older.status = 'DONE'
              AND older."bookingDate" < ${inactiveBefore}
          )
          AND NOT EXISTS (
            SELECT 1 FROM "Booking" recent
            WHERE recent."customerId" = eligible_customers."customerId"
              AND recent."salonId" IN (${customerScope}) ${scope.branchId ? Prisma.sql`AND recent."branchId" = ${scope.branchId}` : Prisma.empty}
              AND recent.status = 'DONE'
              AND recent."bookingDate" >= ${inactiveBefore}
          )
        )::int AS "inactiveCustomerCount"
      FROM eligible_customers
    `),
    namePromise(),
  ]);
  const paymentAmounts = new Map(todayPayments.paymentMethods.map((row) => [row.method, Number(row.netCollected)]));
  const customerCounts = customerRows[0] ?? { customerCount: 0, inactiveCustomerCount: 0 };
  const salesAmount = Number(monthSales.revenue);
  const previousComparableSalesAmount = Number(previousSales.revenue);
  const categoryRows = expensesByCategory
    .map((row) => ({ categoryId: row.categoryId, amount: Number(row._sum.amount ?? 0) }))
    .sort((left, right) => right.amount - left.amount);
  const expenseAmount = categoryRows.reduce((sum, row) => sum + row.amount, 0);
  const categories = categoryRows.length
    ? await prisma.expenseCategory.findMany({
      where: { id: { in: categoryRows.slice(0, 3).map((row) => row.categoryId) } },
      select: { id: true, name: true },
    })
    : [];
  const categoryNames = new Map(categories.map((category) => [category.id, category.name]));
  const accountName = `${account?.firstName ?? ''} ${account?.lastName ?? ''}`.trim();
  const todaySales = todaySnapshot?.salesAmount ?? Number(todayPayments.revenue);
  const todayCash = paymentAmounts.get('CASH') ?? 0;
  const todayUpi = paymentAmounts.get('UPI') ?? 0;

  return {
    greeting: { displayName: accountName, businessDate: todayDate.value },
    today: {
    salesAmount: todaySales,
    billCount: todayBillCount,
    cashCollected: todayCash,
    upiCollected: todayUpi,
    appointmentCount: todaySnapshot?.appointmentCount ?? null,
    completedAppointmentCount: todaySnapshot?.completedAppointmentCount ?? null,
    },
    month: {
    salesAmount,
    previousComparableSalesAmount,
    salesChangePercentage: previousComparableSalesAmount !== null && previousComparableSalesAmount > 0 && salesAmount !== null
      ? Math.round(((salesAmount - previousComparableSalesAmount) / previousComparableSalesAmount) * 10000) / 100
      : null,
    expenseAmount,
    expenseCategories: categoryRows.slice(0, 3).map((row) => categoryNames.get(row.categoryId)).filter((name): name is string => Boolean(name)),
    approximateProfit: salesAmount !== null && expenseAmount !== null ? salesAmount - expenseAmount : null,
    customerCount: customerCounts?.customerCount ?? null,
    inactiveCustomerCount: customerCounts?.inactiveCustomerCount ?? null,
    },
    currency: 'INR',
    timezone: BUSINESS_TIMEZONE,
    generatedAt: new Date().toISOString(),
  };
}

function dateOnlyBounds(start: Date, end: Date) {
  const startDate = businessDate(start);
  const endDate = businessDate(end);
  return {
    start: new Date(Date.UTC(startDate.year, startDate.month - 1, startDate.day)),
    end: new Date(Date.UTC(endDate.year, endDate.month - 1, endDate.day)),
  };
}

async function customerAnalytics(query: DashboardQuery, scope: Scope, start: Date, end: Date) {
  const scopeFilter = Prisma.sql`
    b."salonId" IN (${Prisma.join(scope.salonIds)})
    AND (${scope.branchId ? Prisma.sql`b."branchId" = ${scope.branchId}` : Prisma.sql`TRUE`})
  `;
  const selectedFilter = bookingSqlFilters({ ...query, paymentStatus: undefined });
  const rows = await prisma.$queryRaw<Array<{
    totalCustomers: number;
    activeCustomers: number;
    newCustomers: number;
    returningCustomers: number;
    bookingFrequency: number;
  }>>(Prisma.sql`
    WITH scoped_visits AS (
      SELECT b."customerId", b."bookingDate", b.status
      FROM "Booking" b
      WHERE ${scopeFilter}
        AND b.status NOT IN ('CANCELLED', 'NO_SHOW')
    ), first_visits AS (
      SELECT "customerId", MIN("bookingDate") AS "firstVisit"
      FROM scoped_visits
      GROUP BY "customerId"
    ), eligible_customers AS (
      SELECT "customerId" FROM scoped_visits
      UNION
      SELECT sc."userId" AS "customerId"
      FROM "SalonCustomer" sc
      WHERE sc."salonId" IN (${Prisma.join(scope.salonIds)})
        AND (${scope.branchId ? Prisma.sql`sc."salonId" = ${scope.branchId}` : Prisma.sql`TRUE`})
    ), selected_visits AS (
      SELECT b."customerId", b."bookingDate"
      FROM "Booking" b
      WHERE ${scopeFilter}
        AND b.status NOT IN ('CANCELLED', 'NO_SHOW')
        AND b."bookingDate" >= ${start} AND b."bookingDate" <= ${end}
        ${selectedFilter}
    )
    SELECT
      (SELECT COUNT(*) FROM eligible_customers)::int AS "totalCustomers",
      (SELECT COUNT(DISTINCT "customerId") FROM selected_visits)::int AS "activeCustomers",
      (SELECT COUNT(*) FROM first_visits WHERE "firstVisit" >= ${start} AND "firstVisit" <= ${end})::int AS "newCustomers",
      (SELECT COUNT(DISTINCT current."customerId")
        FROM selected_visits current
        WHERE EXISTS (
          SELECT 1 FROM scoped_visits prior
          WHERE prior."customerId" = current."customerId"
            AND prior.status = 'DONE'
            AND prior."bookingDate" < current."bookingDate"
        )
      )::int AS "returningCustomers",
      CASE WHEN (SELECT COUNT(DISTINCT "customerId") FROM selected_visits) > 0
        THEN (SELECT COUNT(*) FROM selected_visits)::float / (SELECT COUNT(DISTINCT "customerId") FROM selected_visits)
        ELSE 0 END AS "bookingFrequency"
  `);
  const where: Prisma.BookingWhereInput = {
    salonId: { in: scope.salonIds },
    ...(scope.branchId ? { branchId: scope.branchId } : {}),
    bookingDate: { gte: start, lte: end },
    status: query.bookingStatus ?? { notIn: ['CANCELLED', 'NO_SHOW'] },
    ...(query.staffId ? { staffId: query.staffId } : {}),
    ...(query.serviceId ? { services: { some: { serviceId: query.serviceId } } } : {}),
  };
  const leaders = await prisma.booking.groupBy({
    by: ['customerId'],
    where,
    _count: { _all: true },
    _sum: { totalPaid: true },
    orderBy: { _count: { id: 'desc' } },
    take: 5,
  });
  return {
    ...(rows[0] ?? { totalCustomers: 0, activeCustomers: 0, newCustomers: 0, returningCustomers: 0, bookingFrequency: 0 }),
    topCustomers: leaders.map((row) => ({
      customerId: row.customerId,
      bookingCount: row._count._all,
      collectedAmount: Number(row._sum.totalPaid ?? 0),
    })),
  };
}

async function customerGrowthTrend(query: DashboardQuery, scope: Scope, start: Date, end: Date) {
  const granularity = dashboardGranularity(query, start, end);
  const dateBucket = bucketExpression('c', granularity);
  const branchFilter = scope.branchId ? Prisma.sql`AND b."branchId" = ${scope.branchId}` : Prisma.empty;
  const rows = await prisma.$queryRaw<Array<{ date: string; customers: number }>>(Prisma.sql`
    WITH first_visits AS (
      SELECT b."customerId", MIN(b."bookingDate") AS "firstVisit"
      FROM "Booking" b
      WHERE b."salonId" IN (${Prisma.join(scope.salonIds)})
        ${branchFilter}
        AND b.status NOT IN ('CANCELLED', 'NO_SHOW')
      GROUP BY b."customerId"
    )
    SELECT ${dateBucket} AS date, COUNT(*)::int AS customers
    FROM first_visits c
    WHERE c."firstVisit" >= ${start} AND c."firstVisit" <= ${end}
    GROUP BY 1
    ORDER BY 1
  `);
  const byDate = new Map(rows.map((row) => [row.date, row.customers]));
  return chartBucketKeys(query, start, end).map((date) => ({ date, customers: byDate.get(date) ?? 0 }));
}

async function expenseAnalytics(query: DashboardQuery, scope: Scope, start: Date, end: Date) {
  const dates = dateOnlyBounds(start, end);
  const where: Prisma.ExpenseWhereInput = {
    salonId: { in: scope.salonIds },
    ...(scope.branchId ? { branchId: scope.branchId } : {}),
    expenseDate: { gte: dates.start, lte: dates.end },
    status: 'ACTIVE',
    deletedAt: null,
  };
  const [aggregate, categoryRows, dayRows] = await Promise.all([
    prisma.expense.aggregate({ where, _sum: { amount: true }, _count: { _all: true } }),
    prisma.expense.groupBy({ by: ['categoryId'], where, _sum: { amount: true }, orderBy: { _sum: { amount: 'desc' } } }),
    prisma.expense.groupBy({ by: ['expenseDate'], where, _sum: { amount: true }, orderBy: { expenseDate: 'asc' } }),
  ]);
  const categories = categoryRows.length
    ? await prisma.expenseCategory.findMany({
      where: { id: { in: categoryRows.map((row) => row.categoryId) } },
      select: { id: true, name: true },
    })
    : [];
  const names = new Map(categories.map((category) => [category.id, category.name]));
  const granularity = dashboardGranularity(query, start, end) === 'hour'
    ? 'day'
    : dashboardGranularity(query, start, end);
  const totalsByBucket = new Map<string, number>();
  for (const row of dayRows) {
    const date = row.expenseDate.toISOString().slice(0, 10);
    const key = granularity === 'month' ? date.slice(0, 7) : date;
    totalsByBucket.set(key, (totalsByBucket.get(key) ?? 0) + Number(row._sum.amount ?? 0));
  }
  const trend = chartBucketKeys(query, start, end, granularity).map((date) => ({
    date,
    amount: totalsByBucket.get(date) ?? 0,
  }));
  return {
    total: Number(aggregate._sum.amount ?? 0),
    count: aggregate._count._all,
    categoryBreakdown: categoryRows.map((row) => ({
      categoryId: row.categoryId,
      categoryName: names.get(row.categoryId) ?? 'Uncategorized',
      amount: Number(row._sum.amount ?? 0),
    })),
    trend,
  };
}

async function inventoryMovementAnalytics(scope: Scope, start: Date, end: Date) {
  const rows = await prisma.inventoryTransaction.groupBy({
    by: ['type'],
    where: {
      createdAt: { gte: start, lte: end },
      stock: {
        is: {
          salonId: { in: scope.salonIds },
          ...(scope.branchId ? { branchId: scope.branchId } : {}),
        },
      },
    },
    _count: { _all: true },
    _sum: { quantity: true, consumptionQuantity: true },
  });
  return {
    transactionCount: rows.reduce((total, row) => total + row._count._all, 0),
    consumptionQuantity: rows.reduce((total, row) => total + Number(row._sum.consumptionQuantity ?? 0), 0),
    byType: rows.map((row) => ({
      type: row.type,
      transactionCount: row._count._all,
      quantity: Number(row._sum.quantity ?? 0),
      consumptionQuantity: Number(row._sum.consumptionQuantity ?? 0),
    })),
  };
}

function metricComparison(current: number, previous: number) {
  const difference = current - previous;
  const growthPercentage = previous === 0
    ? current === 0 ? 0 : null
    : Math.round((difference / Math.abs(previous)) * 10000) / 100;
  return {
    current,
    previous,
    difference,
    growthPercentage,
    trend: difference > 0 ? 'up' : difference < 0 ? 'down' : 'flat',
  };
}

async function dashboardPlatformAnalytics(salons: Array<{ id: string; parentId: string | null; ownerId: string }>, scope: Scope) {
  const vendorIds = [...new Set(salons.filter((salon) => !salon.parentId && scope.salonIds.includes(salon.id)).map((salon) => salon.ownerId))];
  const [subscriptions, totalVendors, totalCustomers] = await Promise.all([
    prisma.subscription.groupBy({
      by: ['status'],
      where: scope.salonIds.length || vendorIds.length ? {
        OR: [
          { salonId: { in: scope.salonIds } },
          ...(vendorIds.length ? [{ vendorId: { in: vendorIds } }] : []),
        ],
      } : {},
      _count: { _all: true },
      _sum: { amount: true },
    }),
    prisma.user.count({ where: { roles: { some: { role: { name: 'VENDOR' } } } } }),
    prisma.user.count({ where: { roles: { some: { role: { name: 'CUSTOMER' } } } } }),
  ]);
  const rootIds = new Set(salons.filter((salon) => !salon.parentId).map((salon) => salon.id));
  return {
    salons: scope.salonIds.filter((salonId) => rootIds.has(salonId)).length,
    branches: salons.filter((salon) => salon.parentId && scope.salonIds.includes(salon.parentId)).length,
    vendors: totalVendors,
    customers: totalCustomers,
    subscriptions: {
      total: subscriptions.reduce((sum, row) => sum + row._count._all, 0),
      byStatus: subscriptions.map((row) => ({
        status: row.status,
        count: row._count._all,
        amount: Number(row._sum.amount ?? 0),
      })),
    },
  };
}

export const dashboardService = {
  async getStats(query: DashboardQuery = {}, user: DashboardUser = { userId: '', roles: [] }) {
    const normalized = normalizedDashboardQuery(query);
    const { start, end } = dateRange(normalized);
    const selected = await salonsFor(normalized, user);
    const scope: Scope = { salonIds: selected.salonIds, branchId: selected.branchId };
    const where = bookingWhere(normalized, scope, start, end);
    const salonIds = selected.salonIds;
    if (!salonIds.length) {
      const empty = emptyStats(query);
      return admin(user)
        ? { ...empty, platformAnalytics: await dashboardPlatformAnalytics(selected.all, scope) }
        : empty;
    }
    const locationIds = scope.branchId ? [scope.branchId] : selected.all.filter((salon) => !salon.parentId ? salonIds.includes(salon.id) : salonIds.includes(salon.parentId)).map((salon) => salon.id);

    const reviewScope: Prisma.ReviewWhereInput = {
      salonId: { in: salonIds },
      ...(scope.branchId ? { branchId: scope.branchId } : {}),
      createdAt: { gte: start, lte: end },
    };
    const publicReviewWhere: Prisma.ReviewWhereInput = {
      ...reviewScope,
      status: { in: ['APPROVED', 'PUBLISHED'] },
      visibility: 'PUBLIC',
    };
    const allReviewWhere: Prisma.ReviewWhereInput = { ...reviewScope, status: { not: 'DELETED' } };
    const todayBounds = businessDayBounds();
    const todayParts = localDateParts(todayBounds.start);
    const attendanceDate = new Date(Date.UTC(todayParts.year, todayParts.month - 1, todayParts.day));
    const now = new Date();
    const previousRange = previousComparablePeriodBounds(normalized, start, end);
    const invoiceWhere: Prisma.BillingInvoiceWhereInput = {
      salonId: { in: salonIds },
      ...(scope.branchId ? { branchId: scope.branchId } : {}),
      status: 'ISSUED',
      invoiceDate: { gte: start, lte: end },
    };
    const [
      bookingCounts, payments, todayPayments, customerStats, activeStaff, totalStaff, staffAvailability, services,
      publishedReviews, rating, reviewDistribution, reviewStatusRows, reviewTypeRows,
      upcoming, upcomingCount, todayBookingCounts, recentBookings, recentReviews, attendance,
      bookingTrend, revenueTrend, topServiceRankings, serviceRevenueRows, topStaff, branchPerformance,
      expenseStats, inventoryMovements, customerGrowth, invoiceStats, previousBookingCounts,
      previousPayments, previousCustomerStats, monthlyRevenueTrend, platformStats, serviceBookingsTotal,
      inventory,
    ] = await Promise.all([
      prisma.booking.groupBy({ by: ['status'], where, _count: { _all: true } }),
      paymentTotals(normalized, scope, start, end),
      paymentTotals(normalized, scope, todayBounds.start, todayBounds.end),
      customerAnalytics(normalized, scope, start, end),
      prisma.salonStaff.count({ where: { salonId: { in: locationIds }, isActive: true, ...(query.staffId ? { id: query.staffId } : {}) } }),
      prisma.salonStaff.count({ where: { salonId: { in: locationIds }, ...(query.staffId ? { id: query.staffId } : {}) } }),
      prisma.salonStaff.groupBy({ by: ['availabilityStatus'], where: { salonId: { in: locationIds }, ...(query.staffId ? { id: query.staffId } : {}) }, _count: { _all: true } }),
      prisma.service.count({ where: { salonId: { in: locationIds }, isActive: true, ...(query.serviceId ? { id: query.serviceId } : {}) } }),
      prisma.review.count({ where: publicReviewWhere }),
      prisma.review.aggregate({ where: publicReviewWhere, _avg: { rating: true } }),
      prisma.review.groupBy({ by: ['rating'], where: publicReviewWhere, _count: { _all: true } }),
      prisma.review.groupBy({ by: ['status'], where: allReviewWhere, _count: { _all: true } }),
      prisma.review.groupBy({ by: ['reviewType'], where: publicReviewWhere, _count: { _all: true }, _avg: { rating: true } }),
      prisma.booking.findMany({ where: { ...bookingWhere(query, scope, todayBounds.start, todayBounds.end), status: { in: ['PENDING', 'CONFIRMED', 'CHECKED_IN', 'IN_PROGRESS'] } }, select: { id: true, bookingDate: true, status: true, finalAmount: true, customer: { select: { firstName: true, lastName: true } }, services: { select: { name: true } } }, orderBy: { bookingDate: 'asc' }, take: 5 }),
      prisma.booking.count({ where: { salonId: { in: salonIds }, ...(scope.branchId ? { branchId: scope.branchId } : {}), bookingDate: { gte: now }, status: { in: ['PENDING', 'CONFIRMED', 'CHECKED_IN', 'IN_PROGRESS'] }, ...(query.staffId ? { OR: [{ staffId: query.staffId }, { services: { some: { staffId: query.staffId } } }] } : {}), ...(query.serviceId ? { services: { some: { serviceId: query.serviceId } } } : {}), ...(query.paymentStatus ? { payments: { some: { status: query.paymentStatus } } } : {}) } }),
      prisma.booking.groupBy({ by: ['status'], where: bookingWhere(normalized, scope, todayBounds.start, todayBounds.end), _count: { _all: true } }),
      prisma.booking.findMany({ where, select: { id: true, createdAt: true, bookingDate: true, finalAmount: true, status: true, totalPaid: true, customer: { select: { firstName: true, lastName: true } }, salon: { select: { name: true, owner: { select: { firstName: true, lastName: true } } } }, branch: { select: { name: true } }, staff: { select: { user: { select: { firstName: true, lastName: true } } } }, services: { select: { name: true } }, payments: { select: { status: true }, orderBy: { createdAt: 'desc' }, take: 1 } }, orderBy: { bookingDate: 'desc' }, take: 10 }),
      prisma.review.findMany({ where: publicReviewWhere, select: { id: true, reviewType: true, rating: true, comment: true, createdAt: true, customer: { select: { firstName: true, lastName: true } }, salon: { select: { name: true, owner: { select: { firstName: true, lastName: true } } } }, branch: { select: { name: true } }, staff: { select: { user: { select: { firstName: true, lastName: true } } } }, booking: { select: { services: { select: { name: true }, take: 1 } } } }, orderBy: { createdAt: 'desc' }, take: 10 }),
      prisma.attendance.groupBy({ by: ['status'], where: { staff: { salonId: { in: locationIds } }, date: attendanceDate }, _count: true }),
      trendBookings(normalized, scope, start, end),
      trendRevenue(normalized, scope, start, end),
      servicesRanking(where),
      serviceRevenue(normalized, scope, start, end),
      staffRanking(where, normalized, scope, start, end),
      branchesRanking(scope, start, end, normalized),
      expenseAnalytics(normalized, scope, start, end),
      inventoryMovementAnalytics(scope, start, end),
      customerGrowthTrend(normalized, scope, start, end),
      prisma.billingInvoice.aggregate({ where: invoiceWhere, _count: { _all: true }, _avg: { grandTotal: true }, _sum: { amountPaid: true, balanceDue: true, totalGst: true } }),
      prisma.booking.groupBy({ by: ['status'], where: bookingWhere(normalized, scope, previousRange.start, previousRange.end), _count: { _all: true } }),
      paymentTotals(normalized, scope, previousRange.start, previousRange.end),
      customerAnalytics(normalized, scope, previousRange.start, previousRange.end),
      trendRevenue({ range: 'custom' }, scope, businessMonthBounds(monthDayBounds(todayBounds.start, -23).start).start, todayBounds.end),
      admin(user) ? dashboardPlatformAnalytics(selected.all, scope) : Promise.resolve(null),
      prisma.bookingService.aggregate({ where: { booking: { ...where, status: { notIn: ['CANCELLED', 'NO_SHOW'] } } }, _sum: { quantity: true }, _count: { _all: true } }),
      inventorySummary(scope),
    ]);
    const serviceRevenueById = new Map(serviceRevenueRows.map((row) => [row.serviceId, row]));
    const topServices = topServiceRankings.mostBooked.map((row) => ({
      ...row,
      revenue: Number(serviceRevenueById.get(row.serviceId)?.revenue ?? 0),
      percentage: Number(serviceRevenueById.get(row.serviceId)?.percentage ?? 0),
      popularityPercentage: Number(serviceBookingsTotal._count._all ? row.bookingCount / serviceBookingsTotal._count._all * 100 : 0),
    }));
    const leastBookedServices = topServiceRankings.leastBooked.map((row) => ({
      ...row,
      revenue: Number(serviceRevenueById.get(row.serviceId)?.revenue ?? 0),
    }));
    const counts = Object.fromEntries(bookingCounts.map((row) => [row.status, row._count._all]));
    const todayCounts = Object.fromEntries(todayBookingCounts.map((row) => [row.status, row._count._all]));
    const total = bookingCounts.reduce((sum, row) => sum + row._count._all, 0);
    const previousTotal = previousBookingCounts.reduce((sum, row) => sum + row._count._all, 0);
    const todayTotal = todayBookingCounts.reduce((sum, row) => sum + row._count._all, 0);
    const reviewStatusCounts = Object.fromEntries(reviewStatusRows.map((row) => [row.status, row._count._all]));
    const reviewTypeStatistics = reviewTypeRows.map((row) => ({
      type: row.reviewType,
      count: row._count._all,
      averageRating: Number(row._avg.rating ?? 0),
    }));
    const distribution = { '5': 0, '4': 0, '3': 0, '2': 0, '1': 0 };
    for (const row of reviewDistribution) {
      if (row.rating >= 1 && row.rating <= 5) distribution[String(row.rating) as keyof typeof distribution] = row._count._all;
    }
    const reviewSummary = { averageRating: Number(rating._avg.rating ?? 0), totalReviews: publishedReviews, distribution };
    const allReviews = reviewStatusRows.reduce((sum, row) => sum + row._count._all, 0);
    const returningCustomers = Number(customerStats.returningCustomers ?? 0);
    const customerTotal = Number(customerStats.totalCustomers ?? 0);
    const paymentMethodAmounts = new Map(payments.paymentMethods.map((row) => [row.method, Number(row.netCollected)]));
    const paymentMethods = DASHBOARD_PAYMENT_METHODS.map((method) => {
      const amount = paymentMethodAmounts.get(method) ?? 0;
      return { method, amount, percentage: payments.paid ? amount / payments.paid * 100 : 0 };
    });
    const monthlyRevenueComparison = monthlyRevenueTrend.slice(-12).map((current, index) => {
      const previousYear = monthlyRevenueTrend[index];
      return {
        month: current.date,
        currentRevenue: current.revenue,
        previousYearRevenue: previousYear?.revenue ?? 0,
      };
    });
    const bookingStatusDistribution = ['PENDING', 'CONFIRMED', 'CHECKED_IN', 'IN_PROGRESS', 'DONE', 'CANCELLED', 'NO_SHOW'].map((status) => ({
      status,
      count: Number(counts[status] ?? 0),
    }));
    const completed = Number(counts.DONE ?? 0);
    const bookingComparison = metricComparison(total, previousTotal);
    const revenueComparison = metricComparison(payments.revenue, previousPayments.revenue);
    const customerComparison = metricComparison(Number(customerStats.newCustomers ?? 0), Number(previousCustomerStats.newCustomers ?? 0));
    const reviewAnalytics = {
      total: allReviews,
      published: publishedReviews,
      pending: Number(reviewStatusCounts.PENDING ?? 0),
      rejected: Number(reviewStatusCounts.REJECTED ?? 0),
      hidden: Number(reviewStatusCounts.HIDDEN ?? 0),
      averageRating: reviewSummary.averageRating,
      distribution,
      byType: reviewTypeStatistics,
    };
    const summary = {
      revenue: payments.revenue,
      bookings: total,
      customers: customerTotal,
      staff: totalStaff,
      services,
      reviews: publishedReviews,
      averageRating: reviewSummary.averageRating,
      appointments: total,
      revenueLegacy: payments.revenue,
      totalRevenue: payments.revenue,
      totalBookings: total,
      totalCustomers: customerTotal,
      totalStaff,
      totalServices: services,
      todayBookings: todayTotal,
      todayRevenue: todayPayments.revenue,
    };
    const attendanceResult = attendance.reduce((result: Record<string, number>, row) => { result[row.status.toLowerCase()] = row._count; return result; }, { present: 0, absent: 0, half_day: 0 });
    const recentBookingActivities = recentBookings.map((booking) => ({
      type: 'BOOKING',
      id: booking.id,
      timestamp: booking.createdAt,
      title: `Booking ${booking.id}`,
      description: `${booking.customer.firstName} ${booking.customer.lastName ?? ''}`.trim(),
      status: booking.status,
    }));
    const recentReviewActivities = recentReviews.map((review) => ({
      type: 'REVIEW',
      id: review.id,
      timestamp: review.createdAt,
      title: `New ${review.reviewType.toLowerCase()} review`,
      description: `${review.customer.firstName} ${review.customer.lastName ?? ''}`.trim(),
      rating: review.rating,
    }));
    const recentActivities = [...recentBookingActivities, ...recentReviewActivities]
      .sort((left, right) => right.timestamp.getTime() - left.timestamp.getTime())
      .slice(0, 20);
    const expenseRevenue = payments.revenue - expenseStats.total;
    const charts = {
      bookingTrends: bookingTrend,
      revenueTrends: revenueTrend,
      customerGrowth: customerGrowth,
      bookingStatusDistribution,
      paymentMethodDistribution: paymentMethods,
      topServices,
      staffPerformance: topStaff,
      monthlyRevenueComparison,
      expenseTrends: expenseStats.trend,
      customerRetention: [
        { segment: 'RETURNING', count: returningCustomers },
        { segment: 'NEW', count: Number(customerStats.newCustomers ?? 0) },
      ],
    };
    return {
      filters: { ...normalized, period: normalized.range, range: normalized.range, startDate: businessDate(start).value, endDate: businessDate(end).value, timezone: BUSINESS_TIMEZONE },
      summary,
      reviewSummary,
      bookingAnalytics: {
        total,
        confirmed: Number(counts.CONFIRMED ?? 0),
        pending: Number(counts.PENDING ?? 0),
        completed,
        cancelled: Number(counts.CANCELLED ?? 0),
        noShow: Number(counts.NO_SHOW ?? 0),
        checkedIn: Number(counts.CHECKED_IN ?? 0),
        inProgress: Number(counts.IN_PROGRESS ?? 0),
        today: todayTotal,
        upcoming: upcomingCount,
        completionPercentage: total ? completed / total * 100 : 0,
      },
      revenueAnalytics: {
        total: payments.revenue + payments.pending,
        revenue: payments.revenue,
        collected: payments.revenue,
        paid: payments.paid,
        grossPaid: payments.grossPaid,
        tax: payments.tax,
        pending: payments.pending,
        refunded: payments.refunded,
        averageBillAmount: Number(invoiceStats._avg.grandTotal ?? 0),
        totalBills: invoiceStats._count._all,
        paymentMethods,
        comparison: revenueComparison,
      },
      customerAnalytics: {
        total: customerTotal,
        new: Number(customerStats.newCustomers ?? 0),
        returning: returningCustomers,
        active: Number(customerStats.activeCustomers ?? 0),
        bookingFrequency: Number(customerStats.bookingFrequency ?? 0),
        topCustomers: customerStats.topCustomers ?? [],
        comparison: customerComparison,
      },
      staffAnalytics: {
        total: totalStaff,
        active: activeStaff,
        availability: staffAvailability.map((row) => ({ status: row.availabilityStatus, count: row._count._all })),
        performance: topStaff,
        attendance: attendanceResult,
      },
      serviceAnalytics: {
        total: services,
        mostBooked: topServices,
        leastBooked: leastBookedServices,
        serviceBookings: Number(serviceBookingsTotal._sum.quantity ?? 0),
        serviceRevenue: serviceRevenueRows,
      },
      inventoryAnalytics: { ...inventory, movements: inventoryMovements },
      expenseAnalytics: {
        ...expenseStats,
        estimatedProfit: expenseRevenue,
        profitIsEstimate: true,
        revenueBasis: 'COLLECTED_REVENUE',
      },
      reviewAnalytics,
      comparisons: {
        bookings: bookingComparison,
        revenue: revenueComparison,
        newCustomers: customerComparison,
      },
      platformAnalytics: platformStats,
      charts,
      bookingTrend,
      revenueTrend,
      monthlyRevenueComparison,
      topServices,
      leastBookedServices,
      serviceRevenue: serviceRevenueRows,
      topStaff,
      branchPerformance,
      paymentMethods,
      recentBookings: recentBookings.map((booking) => ({ bookingNumber: booking.id, customerName: `${booking.customer.firstName} ${booking.customer.lastName ?? ''}`.trim(), vendorName: `${booking.salon.owner.firstName} ${booking.salon.owner.lastName ?? ''}`.trim(), salonName: booking.salon.name, branchName: booking.branch?.name ?? null, serviceName: booking.services.map((service) => service.name).join(', '), staffName: `${booking.staff?.user.firstName ?? ''} ${booking.staff?.user.lastName ?? ''}`.trim() || null, date: booking.bookingDate, amount: booking.finalAmount, paymentStatus: booking.payments[0]?.status ?? 'PENDING', bookingStatus: booking.status, id: booking.id, bookingDate: booking.bookingDate, finalAmount: booking.finalAmount, status: booking.status })),
      recentReviews: recentReviews.map((review) => ({ id: review.id, customerName: `${review.customer.firstName} ${review.customer.lastName ?? ''}`.trim(), vendorName: `${review.salon.owner.firstName} ${review.salon.owner.lastName ?? ''}`.trim(), salonName: review.salon.name, branchName: review.branch?.name ?? null, serviceName: review.booking.services[0]?.name ?? null, staffName: review.staff ? `${review.staff.user.firstName} ${review.staff.user.lastName ?? ''}`.trim() : null, rating: review.rating, comment: review.comment, review: review.comment, createdAt: review.createdAt })),
      recentActivities,
      inventory,
      upcoming,
      attendance: attendanceResult,
    };
  },
  /**
   * Frontend-oriented consolidated view.  It deliberately reuses getStats and
   * the same scope resolver so a vendor cannot obtain another vendor's rows by
   * changing any query parameter.
   */
  async getDashboard(query: DashboardQuery = {}, user: DashboardUser = { userId: '', roles: [] }) {
    const startedAt = Date.now();
    const normalized = normalizedDashboardQuery({
      ...query,
      range: query.range ?? (query.period || query.startDate || query.endDate ? 'custom' : 'thisMonth'),
    });
    const stats = await this.getStats(normalized, user);
    const selected = await salonsFor(normalized, user);
    const scope: Scope = { salonIds: selected.salonIds, branchId: selected.branchId };
    if (!scope.salonIds.length) {
      return {
        ...dashboardContract(stats, {}, [], [], []),
        dashboardSummary: await dashboardSummary(normalized, user, scope),
      };
    }

    const { start, end } = dateRange(normalized);
    const today = businessDayBounds();
    const month = businessMonthBounds();
    const filteredWhere = bookingWhere(normalized, scope, start, end);
    const todayWhere = bookingWhere(normalized, scope, today.start, today.end);
    const [todayCounts, monthPayments, todayPayments, recentCustomerBookings, todaySchedule, staffDetails] = await Promise.all([
      prisma.booking.groupBy({ by: ['status'], where: todayWhere, _count: { _all: true } }),
      paymentTotals(normalized, scope, month.start, month.end),
      paymentTotals(normalized, scope, today.start, today.end),
      prisma.booking.findMany({
        where: filteredWhere,
        distinct: ['customerId'],
        orderBy: { bookingDate: 'desc' },
        take: 10,
        select: { customerId: true, bookingDate: true, customer: { select: { firstName: true, lastName: true } }, services: { select: { name: true }, take: 1 } },
      }),
      prisma.booking.findMany({
        where: { ...todayWhere, status: { in: ['PENDING', 'CONFIRMED', 'CHECKED_IN', 'IN_PROGRESS'] } },
        orderBy: { bookingDate: 'asc' }, take: 10,
        select: { id: true, bookingDate: true, finalAmount: true, status: true, customer: { select: { firstName: true, lastName: true } }, salon: { select: { name: true } }, branch: { select: { name: true } }, staff: { select: { user: { select: { firstName: true, lastName: true } } } }, services: { select: { name: true }, take: 1 } },
      }),
      prisma.salonStaff.findMany({ where: { id: { in: stats.topStaff.map((item: any) => item.staffId).filter(Boolean) } }, select: { id: true, role: true } }),
    ]);
    const paidServiceRevenue = stats.serviceRevenue;
    const todayStatus = Object.fromEntries(todayCounts.map((row) => [row.status, row._count._all]));
    const staffRoles = new Map(staffDetails.map((staff) => [staff.id, staff.role]));
    const recentCustomerIds = recentCustomerBookings.map((booking) => booking.customerId);
    const priorCustomerBookings = recentCustomerIds.length
      ? await prisma.booking.groupBy({
        by: ['customerId'],
        where: {
          customerId: { in: recentCustomerIds },
          salonId: { in: scope.salonIds },
          ...(scope.branchId ? { branchId: scope.branchId } : {}),
          bookingDate: { lt: start },
          status: { notIn: ['CANCELLED', 'NO_SHOW'] },
          ...(normalized.staffId ? { OR: [{ staffId: normalized.staffId }, { services: { some: { staffId: normalized.staffId } } }] } : {}),
          ...(normalized.serviceId ? { services: { some: { serviceId: normalized.serviceId } } } : {}),
        },
        _count: { _all: true },
      })
      : [];
    const returningCustomerIds = new Set(priorCustomerBookings.map((booking) => booking.customerId));
    const activeCustomerCount = Number(stats.customerAnalytics.active ?? 0);
    const returningCustomerCount = Number(stats.customerAnalytics.returning ?? 0);
    const kpis = {
      todayRevenue: todayPayments.revenue,
      monthlyRevenue: monthPayments.revenue,
      todayAppointments: todayCounts.reduce((sum, row) => sum + row._count._all, 0),
      pendingAppointments: todayStatus.PENDING ?? 0,
      completedAppointments: todayStatus.DONE ?? 0,
      pendingPayments: stats.revenueAnalytics.pending,
      totalCustomers: stats.summary.customers,
      newCustomers: stats.customerAnalytics.new,
      totalBookings: stats.summary.totalBookings,
      cancelledBookings: stats.bookingAnalytics.cancelled,
      customerRetention: activeCustomerCount ? returningCustomerCount / activeCustomerCount * 100 : 0,
    };
    const statsWithRevenueSummary = {
      ...stats,
      summary: { ...stats.summary, todayRevenue: todayPayments.revenue, monthlyRevenue: monthPayments.revenue },
    };
    const result = dashboardContract(statsWithRevenueSummary, kpis, recentCustomerBookings.map((booking) => ({
      customerId: booking.customerId,
      name: `${booking.customer.firstName} ${booking.customer.lastName ?? ''}`.trim(),
      serviceName: booking.services[0]?.name ?? null,
      lastVisit: businessDate(booking.bookingDate).value,
      customerType: returningCustomerIds.has(booking.customerId) ? 'REGULAR' : 'NEW',
    })), todaySchedule.map((booking) => ({
      bookingId: booking.id,
      customerName: `${booking.customer.firstName} ${booking.customer.lastName ?? ''}`.trim(),
      serviceName: booking.services[0]?.name ?? null,
      staffName: booking.staff ? `${booking.staff.user.firstName} ${booking.staff.user.lastName ?? ''}`.trim() : null,
      time: booking.bookingDate.toLocaleTimeString('en-IN', { timeZone: BUSINESS_TIMEZONE, hour: 'numeric', minute: '2-digit', hour12: true }),
      amount: booking.finalAmount ?? 0,
      status: booking.status.toLowerCase(),
      salonName: booking.salon.name,
      branchName: booking.branch?.name ?? null,
    })), stats.topStaff.map((item: any) => ({ ...item, bookings: item.bookingCount ?? 0, designation: staffRoles.get(item.staffId) ?? null })), paidServiceRevenue);
    if (process.env.NODE_ENV !== 'production') logger.debug('dashboard_query', { filters: normalized, roles: user.roles, vendorId: vendor(user) ? user.userId : undefined, salonCount: scope.salonIds.length, branchId: scope.branchId, durationMs: Date.now() - startedAt });
    return {
      ...result,
      dashboardSummary: await dashboardSummary(normalized, user, scope, {
        salesAmount: Number(todayPayments.revenue),
        appointmentCount: todayCounts.reduce((sum, row) => sum + row._count._all, 0),
        completedAppointmentCount: todayStatus.DONE ?? 0,
      }),
    };
  },
  async getFilters(query: DashboardQuery = {}, user: DashboardUser = { userId: '', roles: [] }) {
    const normalized = normalizedDashboardQuery(query);
    const selected = await salonsFor({ ...normalized, salonId: undefined, branchId: undefined }, user);
    const branchModuleEnabled = admin(user)
      ? true
      : normalized.salonId
        ? await isBranchModuleEnabledForSalon(normalized.salonId)
        : normalized.branchId
          ? await isBranchModuleEnabledForSalon(normalized.branchId)
          : await isBranchModuleEnabledForActor(user);
    const countryName = normalizeCountry(normalized.countryId ?? normalized.country ?? 'India');
    const countrySalons = selected.all.filter((salon) => normalizeCountry(salon.address?.country ?? undefined) === countryName);
    const citySalons = normalized.cityId ? countrySalons.filter((salon) => salon.address?.city === normalized.cityId) : countrySalons;
    const vendorRootIds = new Set(citySalons.filter((salon) => !salon.parentId && salon.ownerId === normalized.vendorId).map((salon) => salon.id));
    const vendorSalons = normalized.vendorId ? citySalons.filter((salon) => salon.ownerId === normalized.vendorId || (salon.parentId ? vendorRootIds.has(salon.parentId) : false)) : citySalons;
    const salonScope = normalized.salonId ? vendorSalons.filter((salon) => salon.id === normalized.salonId || salon.parentId === normalized.salonId) : vendorSalons;
    const vendorIds = [...new Set(citySalons.filter((salon) => !salon.parentId).map((salon) => salon.ownerId))];
    const vendors = vendorIds.length ? await prisma.user.findMany({ where: { id: { in: vendorIds }, roles: { some: { role: { name: { contains: 'VENDOR', mode: 'insensitive' } } } } }, select: { id: true, firstName: true, lastName: true, email: true } }) : [];
    const countries = [{ id: 'India', name: 'India' }];
    // Derive cities from the already authorized salon set; querying every
    // address here would disclose other vendors' operating locations.
    const cities = [...new Set(salonScope.map((salon) => salon.address?.city).filter(Boolean) as string[])].map((city) => ({ id: city, name: city }));
    const vendorList = vendors.map((vendor) => ({ id: vendor.id, name: `${vendor.firstName} ${vendor.lastName ?? ''}`.trim() || vendor.email || 'Vendor', email: vendor.email ?? null }));
    const salonsList = vendorSalons.filter((salon) => !salon.parentId).map((salon) => ({ id: salon.id, name: salon.name, city: salon.address?.city ?? null, vendorId: salon.ownerId, status: salon.isActive ? 'ACTIVE' : 'INACTIVE' }));
    const branchesList = branchModuleEnabled
      ? vendorSalons.filter((salon) => Boolean(salon.parentId) && (normalized.salonId ? salon.parentId === normalized.salonId : true)).map((salon) => ({ id: salon.id, name: salon.name, city: salon.address?.city ?? null, salonId: salon.parentId ?? null, vendorId: salon.ownerId ?? null, status: salon.isActive ? 'ACTIVE' : 'INACTIVE' }))
      : [];
    const parentIds = normalized.salonId ? [normalized.salonId] : vendorSalons.filter((salon) => !salon.parentId).map((salon) => salon.id);
    return { countries, cities, vendors: vendorList, salons: salonsList, branches: branchesList, statuses: ['active', 'inactive'], statusOptions: ['ACTIVE', 'INACTIVE'], selectedCountry: normalized.countryId, selectedCity: normalized.cityId, selectedVendor: normalized.vendorId, selectedSalon: normalized.salonId, selectedBranch: branchModuleEnabled ? normalized.branchId : undefined, selectedStatus: normalized.status?.toLowerCase() };
  },
  async exportBookings(query: DashboardQuery = {}, user: DashboardUser = { userId: '', roles: [] }) {
    const result = await this.getStats(query, user);
    return result.recentBookings.map((booking) => [booking.bookingNumber, booking.salonName, booking.branchName, '', booking.bookingNumber, booking.customerName, booking.serviceName, booking.staffName, booking.date, booking.amount, booking.paymentStatus, booking.bookingStatus]);
  },
};

function bookingSqlFilters(query: DashboardQuery, alias = 'b') {
  return Prisma.sql`${query.bookingStatus ? Prisma.sql`AND ${Prisma.raw(`"${alias}"."status"`)} = CAST(${query.bookingStatus} AS "BookingStatus")` : Prisma.empty} ${query.staffId ? Prisma.sql`AND (${Prisma.raw(`"${alias}"."staffId"`)} = ${query.staffId} OR EXISTS (SELECT 1 FROM "BookingService" bs_filter WHERE bs_filter."bookingId" = ${Prisma.raw(`"${alias}"."id"`)} AND bs_filter."staffId" = ${query.staffId}))` : Prisma.empty} ${query.serviceId ? Prisma.sql`AND EXISTS (SELECT 1 FROM "BookingService" bs_filter WHERE bs_filter."bookingId" = ${Prisma.raw(`"${alias}"."id"`)} AND bs_filter."serviceId" = ${query.serviceId})` : Prisma.empty} ${query.paymentStatus ? Prisma.sql`AND EXISTS (SELECT 1 FROM "Payment" p_filter WHERE p_filter."bookingId" = ${Prisma.raw(`"${alias}"."id"`)} AND p_filter."status" = CAST(${query.paymentStatus} AS "PaymentStatus"))` : Prisma.empty}`;
}

async function trendBookings(query: DashboardQuery, scope: Scope, start: Date, end: Date) {
  const granularity = dashboardGranularity(query, start, end);
  const dateBucket = bucketExpression('b', granularity);
  const rows = await prisma.$queryRaw<Array<{ date: string; bookings: number; completed: number; confirmed: number; cancelled: number; pending: number; noShow: number }>>(Prisma.sql`SELECT ${dateBucket} AS date, COUNT(*)::int AS bookings, COUNT(*) FILTER (WHERE b.status = 'DONE')::int AS completed, COUNT(*) FILTER (WHERE b.status = 'CONFIRMED')::int AS confirmed, COUNT(*) FILTER (WHERE b.status = 'CANCELLED')::int AS cancelled, COUNT(*) FILTER (WHERE b.status = 'PENDING')::int AS pending, COUNT(*) FILTER (WHERE b.status = 'NO_SHOW')::int AS "noShow" FROM "Booking" b WHERE b."salonId" IN (${Prisma.join(scope.salonIds)}) AND b."bookingDate" >= ${start} AND b."bookingDate" <= ${end} ${scope.branchId ? Prisma.sql`AND b."branchId" = ${scope.branchId}` : Prisma.empty} ${bookingSqlFilters(query)} GROUP BY 1 ORDER BY 1`);
  const byDate = new Map(rows.map((row) => [row.date, row]));
  return chartBucketKeys(query, start, end).map((date) => byDate.get(date) ?? {
    date, bookings: 0, completed: 0, confirmed: 0, cancelled: 0, pending: 0, noShow: 0,
  });
}

async function trendRevenue(query: DashboardQuery, scope: Scope, start: Date, end: Date) {
  const granularity = dashboardGranularity(query, start, end);
  const dateBucket = bucketExpression('p', granularity);
  const refundBucket = bucketExpression('r', granularity);
  const scopeFilter = paymentScopeSql({ ...query, paymentStatus: undefined }, scope);
  const rows = await prisma.$queryRaw<Array<{ date: string; revenue: number }>>(Prisma.sql`
    WITH collected AS (
      SELECT ${dateBucket} AS date,
        COALESCE(SUM(
          p.amount * (1 - CASE
            WHEN COALESCE(i."grandTotal", bi."grandTotal", b."finalAmount") > 0
              THEN COALESCE(i."totalGst", bi."totalGst", b."totalTaxAmount", 0) / COALESCE(i."grandTotal", bi."grandTotal", b."finalAmount")
            ELSE 0
          END)
        ), 0)::float AS revenue
      FROM "Payment" p
      ${paymentJoinsSql()}
      WHERE p.status IN ('COMPLETED', 'REFUNDED')
        AND COALESCE(p."completedAt", p."createdAt") >= ${start}
        AND COALESCE(p."completedAt", p."createdAt") <= ${end}
        AND ${scopeFilter}
      GROUP BY 1
    ), refunded AS (
      SELECT ${refundBucket} AS date,
        COALESCE(SUM(r.amount - r."totalTaxAdjustment"), 0)::float AS revenue
      FROM "PaymentRefund" r
      JOIN "Payment" p ON p.id = r."paymentId"
      ${paymentJoinsSql()}
      WHERE r.status = 'PROCESSED'
        AND COALESCE(r."processedAt", r."updatedAt") >= ${start}
        AND COALESCE(r."processedAt", r."updatedAt") <= ${end}
        AND ${scopeFilter}
      GROUP BY 1
    )
    SELECT COALESCE(c.date, r.date) AS date,
      (COALESCE(c.revenue, 0) - COALESCE(r.revenue, 0))::float AS revenue
    FROM collected c
    FULL OUTER JOIN refunded r ON r.date = c.date
    ORDER BY date
  `);
  const byDate = new Map(rows.map((row) => [row.date, row]));
  return chartBucketKeys(query, start, end).map((date) => ({
    date,
    revenue: Number(byDate.get(date)?.revenue ?? 0),
    bookings: 0,
  }));
}

async function serviceRevenue(query: DashboardQuery, scope: Scope, start: Date, end: Date) {
  const rows = await prisma.$queryRaw<Array<{ serviceId: string | null; serviceName: string; bookingCount: number; revenue: number }>>(Prisma.sql`
    WITH period_refunds AS (
      SELECT "paymentId", SUM(amount - "totalTaxAdjustment")::float AS "netRefund"
      FROM "PaymentRefund"
      WHERE status = 'PROCESSED'
        AND COALESCE("processedAt", "updatedAt") >= ${start}
        AND COALESCE("processedAt", "updatedAt") <= ${end}
      GROUP BY "paymentId"
    ),
    paid_bookings AS (
      SELECT b.id AS "bookingId",
        SUM(
          p.amount * (1 - CASE
            WHEN COALESCE(payment_invoice."grandTotal", booking_invoice."grandTotal", b."finalAmount") > 0
              THEN COALESCE(payment_invoice."totalGst", booking_invoice."totalGst", b."totalTaxAmount", 0) / COALESCE(payment_invoice."grandTotal", booking_invoice."grandTotal", b."finalAmount")
            ELSE 0
          END) - COALESCE(r."netRefund", 0)
        )::float AS revenue
      FROM "Booking" b
      JOIN "Payment" p ON (p."bookingId" = b.id OR p."invoiceId" IN (
        SELECT linked_invoice.id FROM "BillingInvoice" linked_invoice WHERE linked_invoice."bookingId" = b.id
      )) AND p.status IN ('COMPLETED', 'REFUNDED')
      LEFT JOIN "BillingInvoice" payment_invoice ON payment_invoice.id = p."invoiceId" AND payment_invoice.status = 'ISSUED'
      LEFT JOIN LATERAL (
        SELECT candidate.*
        FROM "BillingInvoice" candidate
        WHERE candidate."bookingId" = b.id
          AND candidate.status = 'ISSUED'
          AND p."invoiceId" IS NULL
        ORDER BY candidate."invoiceDate" DESC, candidate."createdAt" DESC
        LIMIT 1
      ) booking_invoice ON TRUE
      LEFT JOIN period_refunds r ON r."paymentId" = p.id
      WHERE b."salonId" IN (${Prisma.join(scope.salonIds)})
        AND b.status NOT IN ('CANCELLED', 'NO_SHOW')
        AND COALESCE(p."completedAt", p."createdAt") >= ${start} AND COALESCE(p."completedAt", p."createdAt") <= ${end}
        AND (payment_invoice.status IS NULL OR payment_invoice.status <> 'CANCELLED')
        ${scope.branchId ? Prisma.sql`AND b."branchId" = ${scope.branchId}` : Prisma.empty}
        ${bookingSqlFilters({ ...query, paymentStatus: undefined })}
      GROUP BY b.id
    ),
    service_totals AS (
      SELECT bs."bookingId", SUM(bs.price * bs.quantity)::float AS "totalPrice"
      FROM "BookingService" bs
      JOIN paid_bookings pb ON pb."bookingId" = bs."bookingId"
      GROUP BY bs."bookingId"
    )
    SELECT bs."serviceId", bs.name AS "serviceName",
      COUNT(DISTINCT bs."bookingId")::int AS "bookingCount",
      COALESCE(SUM(CASE WHEN st."totalPrice" > 0 THEN pb.revenue * bs.price * bs.quantity / st."totalPrice" ELSE 0 END), 0)::float AS revenue
    FROM "BookingService" bs
    JOIN paid_bookings pb ON pb."bookingId" = bs."bookingId"
    JOIN service_totals st ON st."bookingId" = bs."bookingId"
    WHERE (${query.serviceId ? Prisma.sql`bs."serviceId" = ${query.serviceId}` : Prisma.sql`TRUE`})
    GROUP BY bs."serviceId", bs.name
    ORDER BY revenue DESC, bs.name ASC
  `);
  const totalRevenue = rows.reduce((sum, row) => sum + Number(row.revenue || 0), 0);
  return rows.map((row) => ({
    ...row,
    revenue: Number(row.revenue) || 0,
    percentage: totalRevenue > 0 ? Math.round((Number(row.revenue) / totalRevenue) * 10000) / 100 : 0,
  }));
}

async function servicesRanking(where: any) {
  const serviceWhere = {
    booking: { ...where, status: { notIn: ['CANCELLED', 'NO_SHOW'] } },
    serviceId: { not: null },
  };
  const [most, least] = await Promise.all([
    prisma.bookingService.groupBy({
      by: ['serviceId', 'name'],
      where: serviceWhere,
      _count: { _all: true },
      orderBy: [{ _count: { bookingId: 'desc' } }, { name: 'asc' }],
      take: 10,
    }),
    prisma.bookingService.groupBy({
      by: ['serviceId', 'name'],
      where: serviceWhere,
      _count: { _all: true },
      orderBy: [{ _count: { bookingId: 'asc' } }, { name: 'asc' }],
      take: 5,
    }),
  ]);
  const toItem = (row: typeof most[number]) => ({
    serviceId: row.serviceId,
    serviceName: row.name,
    bookingCount: row._count._all,
  });
  return { mostBooked: most.map(toItem), leastBooked: least.map(toItem) };
}

async function staffRanking(where: any, query: DashboardQuery, scope: Scope, start: Date, end: Date) {
  const rowsPromise = staffBookingPerformance(query, scope, start, end);
  const revenuePromise = staffRevenueById(query, scope, start, end);
  const [rows, revenueRows] = await Promise.all([rowsPromise, revenuePromise]);
  const topRows = rows.slice(0, 10);
  const ids = [...new Set(topRows.map((row) => row.staffId))];
  if (!ids.length) return [];
  const [staff, ratings] = await Promise.all([
    prisma.salonStaff.findMany({ where: { id: { in: ids } }, select: { id: true, user: { select: { firstName: true, lastName: true } } } }),
    prisma.review.groupBy({ by: ['staffId'], where: { staffId: { in: ids }, status: { in: ['APPROVED', 'PUBLISHED'] }, visibility: 'PUBLIC' }, _avg: { rating: true } }),
  ]);
  const names = new Map(staff.map((member) => [member.id, `${member.user.firstName} ${member.user.lastName ?? ''}`.trim()]));
  const averages = new Map(ratings.map((row) => [row.staffId, row._avg.rating ?? 0]));
  const collected = new Map(revenueRows.map((row) => [row.staffId, row]));
  return topRows.map((row) => {
    const amounts = collected.get(row.staffId);
    return {
      staffId: row.staffId,
      staffName: names.get(row.staffId),
      bookingCount: row.bookingCount,
      completedBookings: row.completedBookings,
      collectedAmount: Number(amounts?.collectedAmount ?? 0),
      revenue: Number(amounts?.revenue ?? 0),
      rating: averages.get(row.staffId) ?? 0,
    };
  });
}

async function staffBookingPerformance(query: DashboardQuery, scope: Scope, start: Date, end: Date) {
  if (!scope.salonIds.length) return [];
  return prisma.$queryRaw<Array<{ staffId: string; bookingCount: number; completedBookings: number }>>(Prisma.sql`
    WITH staff_assignments AS (
      SELECT bs."bookingId", COALESCE(bs."staffId", b."staffId") AS "staffId"
      FROM "BookingService" bs
      JOIN "Booking" b ON b.id = bs."bookingId"
      WHERE COALESCE(bs."staffId", b."staffId") IS NOT NULL
      UNION ALL
      SELECT b.id, b."staffId"
      FROM "Booking" b
      WHERE b."staffId" IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM "BookingService" bs WHERE bs."bookingId" = b.id)
    )
    SELECT assignment."staffId",
      COUNT(DISTINCT b.id)::int AS "bookingCount",
      COUNT(DISTINCT b.id) FILTER (WHERE b.status = 'DONE')::int AS "completedBookings"
    FROM staff_assignments assignment
    JOIN "Booking" b ON b.id = assignment."bookingId"
    WHERE b."salonId" IN (${Prisma.join(scope.salonIds)})
      AND b."bookingDate" >= ${start} AND b."bookingDate" <= ${end}
      AND b.status NOT IN ('CANCELLED', 'NO_SHOW')
      ${scope.branchId ? Prisma.sql`AND b."branchId" = ${scope.branchId}` : Prisma.empty}
      ${query.staffId ? Prisma.sql`AND assignment."staffId" = ${query.staffId}` : Prisma.empty}
      ${bookingSqlFilters({ ...query, staffId: undefined })}
    GROUP BY assignment."staffId"
    ORDER BY "bookingCount" DESC
  `);
}

async function staffRevenueById(query: DashboardQuery, scope: Scope, start: Date, end: Date) {
  if (!scope.salonIds.length) return [];
  const scopeFilter = paymentScopeSql({ ...query, paymentStatus: undefined }, scope);
  return prisma.$queryRaw<Array<{ staffId: string; collectedAmount: number; revenue: number }>>(Prisma.sql`
    WITH period_refunds AS (
      SELECT "paymentId", SUM(amount)::float AS amount,
        SUM("totalTaxAdjustment")::float AS tax
      FROM "PaymentRefund"
      WHERE status = 'PROCESSED'
        AND COALESCE("processedAt", "updatedAt") >= ${start}
        AND COALESCE("processedAt", "updatedAt") <= ${end}
      GROUP BY "paymentId"
    ), paid_bookings AS (
      SELECT b.id AS "bookingId",
        SUM(p.amount - COALESCE(refund.amount, 0))::float AS "collectedAmount",
        SUM(
          p.amount * (1 - CASE
            WHEN COALESCE(i."grandTotal", bi."grandTotal", b."finalAmount") > 0
              THEN COALESCE(i."totalGst", bi."totalGst", b."totalTaxAmount", 0) / COALESCE(i."grandTotal", bi."grandTotal", b."finalAmount")
            ELSE 0
          END) - COALESCE(refund.amount, 0) + COALESCE(refund.tax, 0)
        )::float AS revenue
      FROM "Payment" p
      ${paymentJoinsSql()}
      LEFT JOIN period_refunds refund ON refund."paymentId" = p.id
      WHERE p.status IN ('COMPLETED', 'REFUNDED')
        AND COALESCE(p."completedAt", p."createdAt") >= ${start}
        AND COALESCE(p."completedAt", p."createdAt") <= ${end}
        AND ${scopeFilter}
      GROUP BY b.id
    ), service_totals AS (
      SELECT bs."bookingId", SUM(bs.price * bs.quantity)::float AS "totalPrice"
      FROM "BookingService" bs
      JOIN paid_bookings pb ON pb."bookingId" = bs."bookingId"
      GROUP BY bs."bookingId"
    ), staff_assignments AS (
      SELECT bs."bookingId", COALESCE(bs."staffId", b."staffId") AS "staffId",
        SUM(bs.price * bs.quantity)::float AS "servicePrice"
      FROM "BookingService" bs
      JOIN "Booking" b ON b.id = bs."bookingId"
      JOIN paid_bookings pb ON pb."bookingId" = bs."bookingId"
      WHERE COALESCE(bs."staffId", b."staffId") IS NOT NULL
      GROUP BY bs."bookingId", COALESCE(bs."staffId", b."staffId")
      UNION ALL
      SELECT b.id, b."staffId", NULL::float
      FROM "Booking" b
      JOIN paid_bookings pb ON pb."bookingId" = b.id
      WHERE b."staffId" IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM "BookingService" bs WHERE bs."bookingId" = b.id)
    )
    SELECT assignment."staffId",
      COALESCE(SUM(CASE WHEN totals."totalPrice" > 0
        THEN pb."collectedAmount" * assignment."servicePrice" / totals."totalPrice"
        ELSE pb."collectedAmount" END), 0)::float AS "collectedAmount",
      COALESCE(SUM(CASE WHEN totals."totalPrice" > 0
        THEN pb.revenue * assignment."servicePrice" / totals."totalPrice"
        ELSE pb.revenue END), 0)::float AS revenue
    FROM staff_assignments assignment
    JOIN paid_bookings pb ON pb."bookingId" = assignment."bookingId"
    JOIN "Booking" b ON b.id = assignment."bookingId"
    LEFT JOIN service_totals totals ON totals."bookingId" = assignment."bookingId"
    WHERE b.status NOT IN ('CANCELLED', 'NO_SHOW')
      AND b."bookingDate" >= ${start} AND b."bookingDate" <= ${end}
      ${scope.branchId ? Prisma.sql`AND b."branchId" = ${scope.branchId}` : Prisma.empty}
      ${bookingSqlFilters(query)}
    GROUP BY assignment."staffId"
  `);
}

async function branchesRanking(scope: Scope, start: Date, end: Date, query: DashboardQuery) {
  return prisma.$queryRaw<Array<{
    branchId: string;
    branchName: string;
    salonId: string;
    salonName: string;
    bookings: number;
    completedBookings: number;
    revenue: number;
    customers: number;
    reviews: number;
    averageRating: number;
  }>>(Prisma.sql`
    WITH booking_agg AS (
      SELECT b."branchId", b."salonId", COUNT(*)::int AS bookings,
        COUNT(*) FILTER (WHERE b.status = 'DONE')::int AS "completedBookings",
        COUNT(DISTINCT b."customerId")::int AS customers
      FROM "Booking" b
      WHERE b."salonId" IN (${Prisma.join(scope.salonIds)})
        AND b."branchId" IS NOT NULL
        AND b."bookingDate" >= ${start} AND b."bookingDate" <= ${end}
        ${scope.branchId ? Prisma.sql`AND b."branchId" = ${scope.branchId}` : Prisma.empty}
        ${bookingSqlFilters(query)}
      GROUP BY b."branchId", b."salonId"
    ),
    collected_agg AS (
      SELECT COALESCE(b."branchId", i."branchId", bi."branchId") AS "branchId",
        COALESCE(b."salonId", i."salonId", bi."salonId") AS "salonId",
        COALESCE(SUM(p.amount * (1 - CASE
          WHEN COALESCE(i."grandTotal", bi."grandTotal", b."finalAmount") > 0
            THEN COALESCE(i."totalGst", bi."totalGst", b."totalTaxAmount", 0) / COALESCE(i."grandTotal", bi."grandTotal", b."finalAmount")
          ELSE 0
        END)), 0)::float AS revenue
      FROM "Payment" p
      ${paymentJoinsSql()}
      WHERE p.status IN ('COMPLETED', 'REFUNDED')
        AND COALESCE(p."completedAt", p."createdAt") >= ${start}
        AND COALESCE(p."completedAt", p."createdAt") <= ${end}
        AND COALESCE(b."branchId", i."branchId", bi."branchId") IS NOT NULL
        AND ${paymentScopeSql({ ...query, paymentStatus: undefined }, scope)}
      GROUP BY COALESCE(b."branchId", i."branchId", bi."branchId"),
        COALESCE(b."salonId", i."salonId", bi."salonId")
    ),
    refunded_agg AS (
      SELECT COALESCE(b."branchId", i."branchId", bi."branchId") AS "branchId",
        COALESCE(b."salonId", i."salonId", bi."salonId") AS "salonId",
        COALESCE(SUM(r.amount - r."totalTaxAdjustment"), 0)::float AS revenue
      FROM "PaymentRefund" r
      JOIN "Payment" p ON p.id = r."paymentId"
      ${paymentJoinsSql()}
      WHERE r.status = 'PROCESSED'
        AND COALESCE(r."processedAt", r."updatedAt") >= ${start}
        AND COALESCE(r."processedAt", r."updatedAt") <= ${end}
        AND COALESCE(b."branchId", i."branchId", bi."branchId") IS NOT NULL
        AND ${paymentScopeSql({ ...query, paymentStatus: undefined }, scope)}
      GROUP BY COALESCE(b."branchId", i."branchId", bi."branchId"),
        COALESCE(b."salonId", i."salonId", bi."salonId")
    ),
    revenue_agg AS (
      SELECT COALESCE(collected."branchId", refunded."branchId") AS "branchId",
        COALESCE(collected."salonId", refunded."salonId") AS "salonId",
        (COALESCE(collected.revenue, 0) - COALESCE(refunded.revenue, 0))::float AS revenue
      FROM collected_agg collected
      FULL OUTER JOIN refunded_agg refunded
        ON refunded."branchId" = collected."branchId"
        AND refunded."salonId" = collected."salonId"
    ),
    review_agg AS (
      SELECT r."branchId", r."salonId", COUNT(*)::int AS reviews,
        COALESCE(AVG(r.rating), 0)::float AS "averageRating"
      FROM "Review" r
      WHERE r."salonId" IN (${Prisma.join(scope.salonIds)})
        AND r."branchId" IS NOT NULL
        AND r."reviewType" = 'SALON'
        AND r."status" IN ('APPROVED', 'PUBLISHED')
        AND r."visibility" = 'PUBLIC'
        AND r."createdAt" >= ${start} AND r."createdAt" <= ${end}
      GROUP BY r."branchId", r."salonId"
    )
    SELECT br.id AS "branchId", br.name AS "branchName",
      s.id AS "salonId", s.name AS "salonName",
      COALESCE(ba.bookings, 0)::int AS bookings,
      COALESCE(ba."completedBookings", 0)::int AS "completedBookings",
      COALESCE(ra.revenue, 0)::float AS revenue,
      COALESCE(ba.customers, 0)::int AS customers,
      COALESCE(rva.reviews, 0)::int AS reviews,
      COALESCE(rva."averageRating", 0)::float AS "averageRating"
    FROM "Salon" br
    JOIN "Salon" s ON s.id = br."parentId"
    LEFT JOIN booking_agg ba ON ba."branchId" = br.id AND ba."salonId" = s.id
    LEFT JOIN revenue_agg ra ON ra."branchId" = br.id AND ra."salonId" = s.id
    LEFT JOIN review_agg rva ON rva."branchId" = br.id AND rva."salonId" = s.id
    WHERE s.id IN (${Prisma.join(scope.salonIds)})
      ${scope.branchId ? Prisma.sql`AND br.id = ${scope.branchId}` : Prisma.empty}
    ORDER BY bookings DESC
  `);
}

function localDateParts(reference: Date) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: BUSINESS_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(reference);
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return { year: value('year'), month: value('month'), day: value('day') };
}

function localMidnightUtc(year: number, month: number, day: number) {
  const target = Date.UTC(year, month - 1, day);
  let guess = target;
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: BUSINESS_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const parts = formatter.formatToParts(new Date(guess));
    const value = (type: string) => Number(parts.find((part) => part.type === type)?.value);
    const represented = Date.UTC(value('year'), value('month') - 1, value('day'), value('hour'), value('minute'), value('second'));
    guess += target - represented;
  }
  return new Date(guess);
}

function localDayBounds(year: number, month: number, day: number) {
  const start = localMidnightUtc(year, month, day);
  const nextDay = new Date(Date.UTC(year, month - 1, day + 1));
  return { start, end: new Date(localMidnightUtc(nextDay.getUTCFullYear(), nextDay.getUTCMonth() + 1, nextDay.getUTCDate()).getTime() - 1) };
}

function businessDayBounds(reference = new Date()) {
  const { year, month, day } = localDateParts(reference);
  return localDayBounds(year, month, day);
}

function businessDateBounds(date: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return fail(400, 'Dates must use YYYY-MM-DD');
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() + 1 !== month || parsed.getUTCDate() !== day) {
    return fail(400, 'Dates must be valid calendar dates');
  }
  return localDayBounds(year, month, day);
}

function businessMonthBounds(reference = new Date()) {
  const { year, month } = localDateParts(reference);
  const start = localMidnightUtc(year, month, 1);
  const nextMonth = new Date(Date.UTC(year, month, 1));
  return { start, end: new Date(localMidnightUtc(nextMonth.getUTCFullYear(), nextMonth.getUTCMonth() + 1, 1).getTime() - 1) };
}

function businessYearBounds(reference = new Date()) {
  const { year } = localDateParts(reference);
  const start = localMidnightUtc(year, 1, 1);
  return { start, end: new Date(localMidnightUtc(year + 1, 1, 1).getTime() - 1) };
}

function dashboardContract(stats: any, kpiOverrides: Record<string, number>, recentCustomers: any[] = [], todaySchedule: any[] = [], topPerformers: any[] = [], serviceRevenue: any[] = []) {
  const kpis = {
    todayRevenue: 0, monthlyRevenue: 0, todayAppointments: 0, pendingAppointments: 0,
    completedAppointments: 0, customerRetention: 0, totalCustomers: 0, newCustomers: 0,
    totalBookings: 0, cancelledBookings: 0, pendingPayments: 0, ...kpiOverrides,
  };
  const bookingByDate = new Map<string, any>((stats.bookingTrend ?? []).map((item: any) => [item.date, item]));
  const revenueOverview = (stats.revenueTrend ?? []).map((item: any) => ({ date: item.date, revenue: Number(item.revenue) || 0, bookings: bookingByDate.get(item.date)?.bookings ?? 0 }));
  return {
    ...stats,
    kpis,
    revenueOverview,
    serviceRevenue,
    reviewSummary: stats.reviewSummary ?? { averageRating: 0, totalReviews: 0, distribution: { '5': 0, '4': 0, '3': 0, '2': 0, '1': 0 } },
    todaySchedule,
    topPerformers,
    recentCustomers,
    recentReviews: (stats.recentReviews ?? []).map((review: any) => ({
      ...review, reviewId: review.id, date: review.createdAt,
    })),
    branchPerformance: (stats.branchPerformance ?? []).map((branch: any) => ({
      ...branch,
      cancelledBookings: branch.cancelledBookings ?? 0,
      status: branch.status ?? 'ACTIVE',
    })),
    inventorySummary: stats.inventory ?? { totalProducts: 0, lowStock: 0, outOfStock: 0, inventoryValue: 0 },
  };
}

async function inventorySummary(scope: Scope) {
  if (!scope.salonIds.length) return { totalProducts: 0, totalStock: 0, lowStock: 0, outOfStock: 0, inventoryValue: 0 };
  const rows = await prisma.$queryRaw<Array<{ totalProducts: number; totalStock: number; lowStock: number; outOfStock: number; inventoryValue: number }>>(Prisma.sql`SELECT COUNT(DISTINCT vp."productId")::int AS "totalProducts", COALESCE(SUM(s.quantity - s."reservedQuantity"), 0)::int AS "totalStock", COUNT(DISTINCT CASE WHEN s.quantity - s."reservedQuantity" > 0 AND s.quantity - s."reservedQuantity" <= s."reorderLevel" THEN vp."productId" END)::int AS "lowStock", COUNT(DISTINCT CASE WHEN s.quantity - s."reservedQuantity" <= 0 THEN vp."productId" END)::int AS "outOfStock", COALESCE(SUM((s.quantity - s."reservedQuantity") * pv."costPrice"), 0)::float AS "inventoryValue" FROM "InventoryStock" s JOIN "VendorProduct" vp ON vp.id = s."vendorProductId" JOIN "ProductVariant" pv ON pv.id = s."variantId" WHERE s."salonId" IN (${Prisma.join(scope.salonIds)}) ${scope.branchId ? Prisma.sql`AND s."branchId" = ${scope.branchId}` : Prisma.empty}`);
  return rows[0] ?? { totalProducts: 0, totalStock: 0, lowStock: 0, outOfStock: 0, inventoryValue: 0 };
}

function emptyStats(query: DashboardQuery) {
  const normalized = normalizedDashboardQuery(query);
  const { start, end } = dateRange(normalized);
  const bucketKeys = chartBucketKeys(normalized, start, end);
  const paymentMethods = DASHBOARD_PAYMENT_METHODS.map((method) => ({ method, amount: 0, percentage: 0 }));
  const bookingStatusDistribution = ['PENDING', 'CONFIRMED', 'CHECKED_IN', 'IN_PROGRESS', 'DONE', 'CANCELLED', 'NO_SHOW'].map((status) => ({ status, count: 0 }));
  const today = businessDayBounds();
  const monthlyRangeStart = businessMonthBounds(monthDayBounds(today.start, -11).start).start;
  const monthlyRevenueComparison = chartBucketKeys({ range: 'custom' }, monthlyRangeStart, today.end, 'month')
    .map((month) => ({ month, currentRevenue: 0, previousYearRevenue: 0 }));
  const comparison = metricComparison(0, 0);
  const zeroDistribution = { '5': 0, '4': 0, '3': 0, '2': 0, '1': 0 };
  const emptyInventory = { totalProducts: 0, totalStock: 0, lowStock: 0, outOfStock: 0, inventoryValue: 0 };
  return {
    filters: { ...normalized, period: normalized.range, range: normalized.range, startDate: businessDate(start).value, endDate: businessDate(end).value, timezone: BUSINESS_TIMEZONE },
    summary: { revenue: 0, bookings: 0, customers: 0, staff: 0, services: 0, reviews: 0, averageRating: 0, appointments: 0, totalRevenue: 0, totalBookings: 0, totalCustomers: 0, totalStaff: 0, totalServices: 0, todayBookings: 0, todayRevenue: 0 },
    reviewSummary: { averageRating: 0, totalReviews: 0, distribution: zeroDistribution },
    bookingAnalytics: { total: 0, completed: 0, confirmed: 0, pending: 0, cancelled: 0, noShow: 0, checkedIn: 0, inProgress: 0, today: 0, upcoming: 0, completionPercentage: 0 },
    revenueAnalytics: { total: 0, revenue: 0, collected: 0, paid: 0, grossPaid: 0, tax: 0, pending: 0, refunded: 0, averageBillAmount: 0, totalBills: 0, paymentMethods, comparison },
    customerAnalytics: { total: 0, new: 0, returning: 0, active: 0, bookingFrequency: 0, topCustomers: [], comparison },
    staffAnalytics: { total: 0, active: 0, availability: [], performance: [], attendance: { present: 0, absent: 0, half_day: 0 } },
    serviceAnalytics: { total: 0, mostBooked: [], leastBooked: [], serviceBookings: 0, serviceRevenue: [] },
    inventoryAnalytics: { ...emptyInventory, movements: { transactionCount: 0, consumptionQuantity: 0, byType: [] } },
    expenseAnalytics: { total: 0, count: 0, categoryBreakdown: [], trend: [], estimatedProfit: 0, profitIsEstimate: true, revenueBasis: 'COLLECTED_REVENUE' },
    reviewAnalytics: { total: 0, published: 0, pending: 0, rejected: 0, hidden: 0, averageRating: 0, distribution: zeroDistribution, byType: [] },
    comparisons: { bookings: comparison, revenue: comparison, newCustomers: comparison },
    platformAnalytics: null,
    charts: {
      bookingTrends: bucketKeys.map((date) => ({ date, bookings: 0, completed: 0, confirmed: 0, cancelled: 0, pending: 0, noShow: 0 })),
      revenueTrends: bucketKeys.map((date) => ({ date, revenue: 0, bookings: 0 })),
      customerGrowth: bucketKeys.map((date) => ({ date, customers: 0 })),
      bookingStatusDistribution,
      paymentMethodDistribution: paymentMethods,
      topServices: [],
      staffPerformance: [],
      monthlyRevenueComparison,
      expenseTrends: bucketKeys.map((date) => ({ date, amount: 0 })),
      customerRetention: [{ segment: 'RETURNING', count: 0 }, { segment: 'NEW', count: 0 }],
    },
    bookingTrend: bucketKeys.map((date) => ({ date, bookings: 0, completed: 0, confirmed: 0, cancelled: 0, pending: 0, noShow: 0 })),
    revenueTrend: bucketKeys.map((date) => ({ date, revenue: 0, bookings: 0 })),
    monthlyRevenueComparison,
    topServices: [],
    leastBookedServices: [],
    serviceRevenue: [],
    topStaff: [],
    branchPerformance: [],
    recentBookings: [],
    recentReviews: [],
    recentActivities: [],
    paymentMethods,
    inventory: emptyInventory,
    upcoming: [],
    attendance: { present: 0, absent: 0, half_day: 0 },
  };
}
