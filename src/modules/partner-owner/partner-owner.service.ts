import { StaffAvailabilityStatus } from "@prisma/client";
import {
  getLocalDateBounds,
  getLocalDateTimeParts,
  getLocalWeekday,
} from "../salon/branch-working-hours";
import { resolveDashboardDateRange, resolveDashboardScope } from "../dashboard/dashboard.service";
import { prisma } from "../../infrastructure/database/prisma";
import { getAllStaffService } from "../staff/staff.service";
import type { PartnerOwnerAggregateQuery, PartnerOwnerTeamQuery } from "./partner-owner.validation";

type OwnerActor = { userId: string; roles: string[]; salonId?: string };
type OwnerScope = Awaited<ReturnType<typeof resolveDashboardScope>>;

const BUSINESS_TIMEZONE = process.env.APP_TIMEZONE || "Asia/Kolkata";
const LIVE_STATUS_ORDER = [
  "ON_LEAVE",
  "WEEK_OFF",
  "ABSENT",
  "NOT_CLOCKED_IN",
  "CLOCKED_OUT",
  "IN_SERVICE",
  "INACTIVE",
  "FREE",
] as const;

export type PartnerStaffLiveStatus = typeof LIVE_STATUS_ORDER[number];

export function mapPartnerOwnerPeriod(period: PartnerOwnerAggregateQuery["period"]) {
  return period === "day" ? "today" : period;
}

function dashboardQuery(query: { branchId?: string; period?: string }) {
  return {
    branchId: query.branchId,
    period: query.period === "day" ? "today" : query.period,
  };
}

function addLocalDays(date: string, days: number) {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

function addLocalMonths(date: string, months: number) {
  const [year, month, day] = date.split("-").map(Number);
  const shiftedMonth = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDay = new Date(Date.UTC(shiftedMonth.getUTCFullYear(), shiftedMonth.getUTCMonth() + 1, 0)).getUTCDate();
  return `${shiftedMonth.getUTCFullYear()}-${String(shiftedMonth.getUTCMonth() + 1).padStart(2, "0")}-${String(Math.min(day, lastDay)).padStart(2, "0")}`;
}

function comparablePeriodBounds(start: Date, end: Date, period: string) {
  const startDate = getLocalDateTimeParts(start, BUSINESS_TIMEZONE).date;
  const endDate = getLocalDateTimeParts(end, BUSINESS_TIMEZONE).date;
  if (period === "month") {
    const previousStart = addLocalMonths(`${startDate.slice(0, 7)}-01`, -1);
    return {
      start: getLocalDateBounds(previousStart, BUSINESS_TIMEZONE).start,
      end: getLocalDateBounds(`${startDate.slice(0, 7)}-01`, BUSINESS_TIMEZONE).start,
    };
  }
  const shift = (date: string) => addLocalDays(date, period === "week" ? -7 : -1);
  const previousStartDate = shift(startDate);
  const previousEndDate = shift(endDate);
  return {
    start: getLocalDateBounds(previousStartDate, BUSINESS_TIMEZONE).start,
    end: getLocalDateBounds(previousEndDate, BUSINESS_TIMEZONE).end,
  };
}

function periodBounds(period: PartnerOwnerAggregateQuery["period"]) {
  return resolveDashboardDateRange({ period: mapPartnerOwnerPeriod(period) });
}

function inScope(scope: OwnerScope) {
  return {
    salonId: { in: scope.salonIds },
    ...(scope.branchId ? { branchId: scope.branchId } : {}),
  };
}

export function calculateRevenueDelta(currentRevenue: number, previousRevenue: number) {
  return currentRevenue - previousRevenue;
}

export function resolvePartnerStaffLiveStatus(input: {
  isOnLeave?: boolean;
  isWeekOff: boolean;
  attendanceStatus?: string | null;
  checkInTime?: Date | null;
  checkOutTime?: Date | null;
  hasActiveService: boolean;
  isActive: boolean;
  userIsActive: boolean;
  employmentStatus?: string | null;
  availabilityStatus: StaffAvailabilityStatus | string;
  shiftStartTime?: string | null;
  currentLocalTime?: string;
  hasSchedule?: boolean;
}): PartnerStaffLiveStatus {
  if (input.isOnLeave) return "ON_LEAVE";
  if (input.isWeekOff) return "WEEK_OFF";

  const shiftStarted = Boolean(
    input.hasSchedule
    && input.shiftStartTime
    && input.currentLocalTime
    && input.currentLocalTime >= input.shiftStartTime,
  );
  if (input.attendanceStatus === "ABSENT" && (!input.shiftStartTime || shiftStarted)) return "ABSENT";
  if (!input.checkInTime) {
    return shiftStarted ? "ABSENT" : "NOT_CLOCKED_IN";
  }
  if (input.checkOutTime) return "CLOCKED_OUT";
  if (input.hasActiveService || input.availabilityStatus === StaffAvailabilityStatus.BUSY) return "IN_SERVICE";
  if (
    !input.isActive
    || !input.userIsActive
    || input.employmentStatus === "INACTIVE"
    || input.employmentStatus === "SUSPENDED"
    || input.availabilityStatus === StaffAvailabilityStatus.INACTIVE
    || input.availabilityStatus === StaffAvailabilityStatus.OFFLINE
  ) return "INACTIVE";
  return "FREE";
}

export async function getPartnerOwnerStaffLiveSnapshot(locationIds: string[]) {
  const byStatus = Object.fromEntries(LIVE_STATUS_ORDER.map((status) => [status, 0])) as Record<PartnerStaffLiveStatus, number>;
  if (!locationIds.length) {
    return { staff: [], staffById: new Map<string, any>(), statusByStaffId: new Map<string, PartnerStaffLiveStatus>(), summary: { total: 0, byStatus } };
  }

  const now = new Date();
  const localNow = getLocalDateTimeParts(now, BUSINESS_TIMEZONE);
  const weekday = getLocalWeekday(localNow.date, BUSINESS_TIMEZONE);
  const attendanceDate = new Date(`${localNow.date}T00:00:00.000Z`);
  const dateBounds = getLocalDateBounds(localNow.date, BUSINESS_TIMEZONE);
  const staff = await prisma.salonStaff.findMany({
    where: { salonId: { in: locationIds } },
    select: {
      id: true,
      salonId: true,
      role: true,
      isActive: true,
      availabilityStatus: true,
      user: { select: { id: true, firstName: true, lastName: true, isActive: true } },
      staffRole: { select: { name: true } },
      staffProfile: {
        select: {
          designation: true,
          employmentStatus: true,
          workingSchedule: {
            select: {
              workingDays: true,
              weeklyOffDays: true,
              shiftStartTime: true,
              shiftEndTime: true,
              isActive: true,
            },
          },
          commissionConfig: {
            select: { enabled: true, defaultCommissionPercent: true },
          },
        },
      },
    },
  });
  if (!staff.length) {
    return { staff, staffById: new Map<string, any>(), statusByStaffId: new Map<string, PartnerStaffLiveStatus>(), summary: { total: 0, byStatus } };
  }

  const staffIds = staff.map(({ id }) => id);
  const [attendances, activeServices, approvedLeaves] = await Promise.all([
    prisma.attendance.findMany({
      where: { staffId: { in: staffIds }, date: attendanceDate },
      select: { staffId: true, status: true, checkInTime: true, checkOutTime: true },
    }),
    prisma.booking.findMany({
      where: {
        staffId: { in: staffIds },
        bookingDate: { gte: dateBounds.start, lt: dateBounds.end },
        status: "CHECKED_IN",
      },
      select: { staffId: true },
      distinct: ["staffId"],
    }),
    prisma.staffLeaveRequest.findMany({
      where: {
        staffId: { in: staffIds },
        status: "APPROVED",
        startDate: { lte: attendanceDate },
        endDate: { gte: attendanceDate },
      },
      select: { staffId: true },
      distinct: ["staffId"],
    }),
  ]);
  const attendanceByStaff = new Map(attendances.map((attendance) => [attendance.staffId, attendance]));
  const activeServiceIds = new Set(activeServices.map(({ staffId }) => staffId).filter((id): id is string => Boolean(id)));
  const leaveIds = new Set(approvedLeaves.map(({ staffId }) => staffId));
  const statusByStaffId = new Map<string, PartnerStaffLiveStatus>();
  const staffById = new Map<string, any>();

  for (const member of staff) {
    const schedule = member.staffProfile?.workingSchedule;
    const scheduleActive = Boolean(schedule?.isActive);
    const workingDays = schedule?.workingDays.map((day) => day.toUpperCase()) ?? [];
    const weeklyOffDays = schedule?.weeklyOffDays.map((day) => day.toUpperCase()) ?? [];
    const isWeekOff = scheduleActive && Boolean(
      weeklyOffDays.includes(weekday)
      || (workingDays.length > 0 && !workingDays.includes(weekday)),
    );
    const attendance = attendanceByStaff.get(member.id);
    const liveStatus = resolvePartnerStaffLiveStatus({
      isOnLeave: leaveIds.has(member.id),
      isWeekOff,
      attendanceStatus: attendance?.status,
      checkInTime: attendance?.checkInTime,
      checkOutTime: attendance?.checkOutTime,
      hasActiveService: activeServiceIds.has(member.id),
      isActive: member.isActive,
      userIsActive: member.user.isActive,
      employmentStatus: member.staffProfile?.employmentStatus,
      availabilityStatus: member.availabilityStatus,
      shiftStartTime: scheduleActive ? schedule?.shiftStartTime : null,
      currentLocalTime: localNow.time,
      hasSchedule: scheduleActive,
    });
    statusByStaffId.set(member.id, liveStatus);
    staffById.set(member.id, member);
    byStatus[liveStatus] += 1;
  }

  return { staff, staffById, statusByStaffId, summary: { total: staff.length, byStatus } };
}

function amount(value: unknown) {
  const numeric = Number(value ?? 0);
  return Number.isFinite(numeric) ? numeric : 0;
}

async function paymentRows(scope: OwnerScope, start: Date, end: Date) {
  if (!scope.salonIds.length) return [];
  return prisma.payment.findMany({
    where: {
      createdAt: { gte: start, lt: end },
      status: "COMPLETED",
      OR: [
        { booking: { ...inScope(scope) } },
        {
          invoice: {
            salonId: { in: scope.salonIds },
            ...(scope.branchId ? { branchId: scope.branchId } : {}),
          },
        },
      ],
    },
    select: {
      amount: true,
      method: true,
      createdAt: true,
      booking: { select: { staffId: true, bookingDate: true, customerId: true } },
    },
    orderBy: { createdAt: "asc" },
  });
}

function sumPayments(rows: Array<{ amount: number }>) {
  return rows.reduce((total, row) => total + amount(row.amount), 0);
}

export function buildRevenueSeries(
  rows: Array<{ amount: number; createdAt: Date }>,
  period: PartnerOwnerAggregateQuery["period"],
  start: Date,
  end: Date,
) {
  const buckets = new Map<string, number>();
  if (period === "day") {
    const date = getLocalDateTimeParts(start, BUSINESS_TIMEZONE).date;
    for (let hour = 0; hour < 24; hour += 1) buckets.set(`${date}T${String(hour).padStart(2, "0")}:00`, 0);
    for (const row of rows) {
      const { date: rowDate, time } = getLocalDateTimeParts(row.createdAt, BUSINESS_TIMEZONE);
      if (rowDate === date) {
        const label = `${date}T${time.slice(0, 2)}:00`;
        buckets.set(label, (buckets.get(label) ?? 0) + amount(row.amount));
      }
    }
  } else {
    const startDate = getLocalDateTimeParts(start, BUSINESS_TIMEZONE).date;
    const endDate = getLocalDateTimeParts(end, BUSINESS_TIMEZONE).date;
    for (let date = startDate; date <= endDate; date = addLocalDays(date, 1)) buckets.set(date, 0);
    for (const row of rows) {
      const date = getLocalDateTimeParts(row.createdAt, BUSINESS_TIMEZONE).date;
      if (buckets.has(date)) buckets.set(date, (buckets.get(date) ?? 0) + amount(row.amount));
    }
  }
  return [...buckets.entries()].map(([date, revenue]) => ({ date, revenue }));
}

async function completedServices(scope: OwnerScope, start: Date, end: Date) {
  if (!scope.salonIds.length) return [];
  return prisma.bookingService.findMany({
    where: {
      status: "COMPLETED",
      booking: {
        ...inScope(scope),
        status: "DONE",
        bookingDate: { gte: start, lt: end },
      },
    },
    select: {
      id: true,
      serviceId: true,
      comboId: true,
      name: true,
      price: true,
      quantity: true,
      staffId: true,
      booking: { select: { id: true, customerId: true, staffId: true } },
      staff: {
        select: {
          id: true,
          user: { select: { firstName: true, lastName: true } },
        },
      },
      service: { select: { name: true } },
    },
  });
}

async function commissionRows(scope: OwnerScope, start: Date, end: Date) {
  if (!scope.salonIds.length) return [];
  return prisma.staffCommissionTransaction.findMany({
    where: {
      transactionDate: { gte: start, lt: end },
      approvalStatus: { not: "REJECTED" },
      payoutStatus: { not: "REVERSED" },
      booking: { ...inScope(scope) },
    },
    select: {
      commissionAmount: true,
      bookingService: { select: { staffId: true } },
    },
  });
}

export function aggregateCompletedServices(rows: any[]) {
  const serviceMap = new Map<string, { serviceId: string | null; name: string; count: number; revenue: number }>();
  const staffMap = new Map<string, { staffId: string; staffName: string; completedServices: number; revenue: number }>();
  const customerIds = new Set<string>();
  const bookingIds = new Set<string>();
  let completedCount = 0;

  for (const row of rows) {
    const quantity = Math.max(0, Number(row.quantity) || 0);
    const lineRevenue = amount(row.price) * quantity;
    completedCount += quantity;
    if (row.booking?.customerId) customerIds.add(row.booking.customerId);
    if (row.bookingId) bookingIds.add(row.bookingId);
    else if (row.booking?.id) bookingIds.add(row.booking.id);

    const serviceId = row.serviceId ?? row.comboId ?? null;
    const serviceName = row.service?.name ?? row.name;
    const serviceKey = serviceId ?? serviceName;
    const service = serviceMap.get(serviceKey) ?? { serviceId, name: serviceName, count: 0, revenue: 0 };
    service.count += quantity;
    service.revenue += lineRevenue;
    serviceMap.set(serviceKey, service);

    const staffId = row.staffId ?? row.booking?.staffId;
    if (staffId) {
      const staffName = `${row.staff?.user?.firstName ?? ""} ${row.staff?.user?.lastName ?? ""}`.trim();
      const staff = staffMap.get(staffId) ?? { staffId, staffName, completedServices: 0, revenue: 0 };
      staff.completedServices += quantity;
      staff.revenue += lineRevenue;
      staffMap.set(staffId, staff);
    }
  }

  return {
    completedServices: completedCount,
    completedCustomers: customerIds.size,
    completedBookings: bookingIds.size,
    topServices: [...serviceMap.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 10),
    staffPerformance: [...staffMap.values()].sort((a, b) => b.revenue - a.revenue),
    staffMap,
  };
}

function applyCommissions(staffPerformance: ReturnType<typeof aggregateCompletedServices>["staffPerformance"], rows: any[]) {
  const commissions = new Map<string, number>();
  for (const row of rows) {
    const staffId = row.bookingService?.staffId;
    if (staffId) commissions.set(staffId, (commissions.get(staffId) ?? 0) + amount(row.commissionAmount));
  }
  return staffPerformance.map((staff) => ({
    ...staff,
    commission: commissions.get(staff.staffId) ?? 0,
  }));
}

async function revenueDetails(
  scope: OwnerScope,
  period: PartnerOwnerAggregateQuery["period"],
  currentBounds: { start: Date; end: Date },
) {
  const previousBounds = comparablePeriodBounds(currentBounds.start, currentBounds.end, period);
  const [currentPayments, previousPayments, services, commissions] = await Promise.all([
    paymentRows(scope, currentBounds.start, currentBounds.end),
    paymentRows(scope, previousBounds.start, previousBounds.end),
    completedServices(scope, currentBounds.start, currentBounds.end),
    commissionRows(scope, currentBounds.start, currentBounds.end),
  ]);
  const aggregates = aggregateCompletedServices(services);
  const staffCommission = commissions.reduce((total: number, row: any) => total + amount(row.commissionAmount), 0);
  return {
    currentRevenue: sumPayments(currentPayments),
    previousRevenue: sumPayments(previousPayments),
    delta: calculateRevenueDelta(sumPayments(currentPayments), sumPayments(previousPayments)),
    series: buildRevenueSeries(currentPayments, period, currentBounds.start, currentBounds.end),
    staffCommission,
    netToSalon: sumPayments(currentPayments) - staffCommission,
    completedServices: aggregates.completedServices,
    completedBookings: aggregates.completedBookings,
    completedCustomers: aggregates.completedCustomers,
    staffPerformance: applyCommissions(aggregates.staffPerformance, commissions),
    topServices: aggregates.topServices,
    paymentModes: aggregatePaymentModes(currentPayments),
    services,
    commissions,
    payments: currentPayments,
  };
}

function aggregatePaymentModes(rows: Array<{ amount: number; method: string }>) {
  const totals = new Map<string, { method: string; amount: number; transactions: number }>();
  for (const row of rows) {
    const key = row.method;
    const current = totals.get(key) ?? { method: key, amount: 0, transactions: 0 };
    current.amount += amount(row.amount);
    current.transactions += 1;
    totals.set(key, current);
  }
  return [...totals.values()].sort((a, b) => b.amount - a.amount);
}

function buildMonthWiseSeries(now: Date, rowsByMonth: Map<string, number>) {
  const { date } = getLocalDateTimeParts(now, BUSINESS_TIMEZONE);
  const [year, month] = date.split("-").map(Number);
  const currentMonthStart = `${year}-${String(month).padStart(2, "0")}-01`;
  return [0, 1, 2].map((offset) => {
    const monthStart = addLocalMonths(currentMonthStart, -offset).slice(0, 7);
    return { month: monthStart, revenue: rowsByMonth.get(monthStart) ?? 0 };
  });
}

function monthRanges(now: Date) {
  const { date } = getLocalDateTimeParts(now, BUSINESS_TIMEZONE);
  const currentMonthStart = `${date.slice(0, 7)}-01`;
  return [0, 1, 2].map((offset) => {
    const month = addLocalMonths(currentMonthStart, -offset);
    const start = `${month.slice(0, 7)}-01`;
    const nextMonth = addLocalMonths(start, 1);
    const bounds = getLocalDateBounds(start, BUSINESS_TIMEZONE);
    return {
      month: start.slice(0, 7),
      start: bounds.start,
      end: offset === 0 ? now : getLocalDateBounds(nextMonth, BUSINESS_TIMEZONE).start,
    };
  });
}

async function getOwnerSalonDisplay(scope: OwnerScope) {
  if (!scope.salonIds.length) {
    throw Object.assign(new Error("No salons are available in the owner's scope."), {
      status: 404,
      code: "OWNER_SALON_NOT_FOUND",
    });
  }
  const salons = await prisma.salon.findMany({
    where: { id: { in: scope.salonIds } },
    select: { id: true, name: true, parentId: true, salonType: true, isActive: true },
    orderBy: [{ parentId: "asc" }, { name: "asc" }],
  });
  const roots = salons.filter((salon) => !salon.parentId);
  if (!roots.length) {
    throw Object.assign(new Error("Salon details could not be determined for the owner's scope."), {
      status: 503,
      code: "OWNER_SALON_DATA_UNAVAILABLE",
    });
  }
  if (roots.length === 1) {
    const branch = scope.branchId ? salons.find((salon) => salon.id === scope.branchId) : undefined;
    return {
      id: roots[0].id,
      name: roots[0].name,
      type: roots[0].salonType,
      isActive: roots[0].isActive,
      ...(branch ? { branch: { id: branch.id, name: branch.name, isActive: branch.isActive } } : {}),
    };
  }
  return {
    locations: roots.map((root) => ({
      id: root.id,
      name: root.name,
      type: root.salonType,
      isActive: root.isActive,
      branches: salons.filter((salon) => salon.parentId === root.id).map((branch) => ({
        id: branch.id,
        name: branch.name,
        isActive: branch.isActive,
      })),
    })),
  };
}

function staffName(member: any) {
  return `${member.user.firstName} ${member.user.lastName ?? ""}`.trim();
}

function staffCard(member: any, liveStatus: PartnerStaffLiveStatus) {
  const schedule = member.staffProfile?.workingSchedule;
  const config = member.staffProfile?.commissionConfig;
  const role = member.staffProfile?.designation ?? member.staffRole?.name ?? member.role ?? "STAFF";
  return {
    id: member.id,
    name: staffName(member),
    role,
    liveStatus,
    ...(schedule?.isActive ? {
      shift: { startTime: schedule.shiftStartTime, endTime: schedule.shiftEndTime },
      weeklyOff: schedule.weeklyOffDays,
    } : {}),
    commissionPercent: amount(config?.defaultCommissionPercent),
  };
}

export const partnerOwnerService = {
  async home(query: PartnerOwnerAggregateQuery, actor: OwnerActor) {
    const selectedQuery = dashboardQuery(query);
    const scope = await resolveDashboardScope(selectedQuery, actor);
    const salon = await getOwnerSalonDisplay(scope);
    const bounds = periodBounds(query.period);
    const todayBounds = getLocalDateBounds(getLocalDateTimeParts(new Date(), BUSINESS_TIMEZONE).date, BUSINESS_TIMEZONE);
    const [details, todayBookings, liveStaff, notifications] = await Promise.all([
      revenueDetails(scope, query.period, bounds),
      prisma.booking.findMany({
        where: {
          ...inScope(scope),
          bookingDate: { gte: todayBounds.start, lt: todayBounds.end },
          status: { notIn: ["CANCELLED", "NO_SHOW"] },
        },
        select: {
          id: true,
          bookingNumber: true,
          bookingDate: true,
          status: true,
          finalAmount: true,
          customer: { select: { firstName: true, lastName: true } },
          staff: { select: { user: { select: { firstName: true, lastName: true } } } },
          services: { select: { name: true, quantity: true } },
          branch: { select: { id: true, name: true } },
        },
        orderBy: { bookingDate: "asc" },
        take: 6,
      }),
      getPartnerOwnerStaffLiveSnapshot(scope.locationIds),
      prisma.notification.count({
        where: {
          userId: actor.userId,
          readAt: null,
          OR: [{ salonId: null }, { salonId: { in: scope.salonIds } }],
        },
      }),
    ]);

    const upcomingBounds = { gte: new Date(), lt: todayBounds.end };
    const upcomingBookings = await prisma.booking.findMany({
      where: {
        ...inScope(scope),
        bookingDate: upcomingBounds,
        status: { in: ["PENDING", "CONFIRMED", "CHECKED_IN", "IN_PROGRESS"] },
      },
      select: { finalAmount: true },
    });
    const todayDone = todayBookings.filter((booking) => booking.status === "DONE").length;
    const averageTicket = details.completedBookings
      ? details.currentRevenue / details.completedBookings
      : 0;
    const teamNow = liveStaff.staff.map((member: any) => {
      const liveStatus = liveStaff.statusByStaffId.get(member.id);
      if (!liveStatus) {
        throw Object.assign(new Error("Staff live status could not be determined."), {
          status: 503,
          code: "STAFF_LIVE_STATUS_UNAVAILABLE",
        });
      }
      return staffCard(member, liveStatus);
    });

    return {
      salon,
      earnings: {
        currentRevenue: details.currentRevenue,
        previousRevenue: details.previousRevenue,
        delta: details.delta,
        services: details.completedServices,
        averageTicket,
        commission: details.staffCommission,
        upcomingValue: upcomingBookings.reduce((total, booking) => total + amount(booking.finalAmount), 0),
        series: details.series,
      },
      tiles: [
        { key: "revenue", value: details.currentRevenue },
        { key: "appointments", value: todayBookings.length },
        { key: "completedAppointments", value: todayDone },
        { key: "customers", value: details.completedCustomers },
      ],
      teamNow,
      todayAppointments: todayBookings.map((booking) => ({
        id: booking.id,
        bookingNumber: booking.bookingNumber,
        time: booking.bookingDate,
        status: booking.status,
        customer: `${booking.customer.firstName} ${booking.customer.lastName ?? ""}`.trim(),
        staff: booking.staff ? `${booking.staff.user.firstName} ${booking.staff.user.lastName ?? ""}`.trim() : undefined,
        services: booking.services.map((service) => service.name),
        value: amount(booking.finalAmount),
        branch: booking.branch ? { id: booking.branch.id, name: booking.branch.name } : undefined,
      })),
      unreadNotifications: notifications,
    };
  },

  async team(query: PartnerOwnerTeamQuery, actor: OwnerActor) {
    const scope = await resolveDashboardScope(query, actor);
    const [staffPage, liveStaff] = await Promise.all([
      getAllStaffService(actor.userId, actor.roles, query),
      getPartnerOwnerStaffLiveSnapshot(scope.locationIds),
    ]);
    const items = Array.isArray(staffPage) ? staffPage : staffPage.items;
    const pagination: any = Array.isArray(staffPage)
      ? { page: 1, limit: items.length, total: items.length, totalPages: 1 }
      : staffPage.pagination;
    const staffIds = items.map((item: any) => item.id);
    const now = new Date();
    const todayBounds = getLocalDateBounds(getLocalDateTimeParts(now, BUSINESS_TIMEZONE).date, BUSINESS_TIMEZONE);
    const last30StartDate = new Date(`${getLocalDateTimeParts(now, BUSINESS_TIMEZONE).date}T00:00:00.000Z`);
    last30StartDate.setUTCDate(last30StartDate.getUTCDate() - 29);
    const last30Date = last30StartDate.toISOString().slice(0, 10);
    const last30Bounds = { start: getLocalDateBounds(last30Date, BUSINESS_TIMEZONE).start, end: todayBounds.end };
    const [bookings, revenuePayments, last30Payments] = staffIds.length ? await Promise.all([
      prisma.booking.findMany({
        where: {
          ...inScope(scope),
          staffId: { in: staffIds },
          bookingDate: { gte: todayBounds.start, lt: todayBounds.end },
          status: { notIn: ["CANCELLED", "NO_SHOW"] },
        },
        select: { id: true, staffId: true, status: true },
      }),
      prisma.payment.findMany({
        where: {
          createdAt: { gte: todayBounds.start, lt: todayBounds.end },
          status: "COMPLETED",
          booking: {
            ...inScope(scope),
            staffId: { in: staffIds },
            bookingDate: { gte: todayBounds.start, lt: todayBounds.end },
          },
        },
        select: { amount: true, booking: { select: { staffId: true } } },
      }),
      prisma.payment.findMany({
        where: {
          createdAt: { gte: last30Bounds.start, lt: last30Bounds.end },
          status: "COMPLETED",
          booking: {
            ...inScope(scope),
            staffId: { in: staffIds },
            bookingDate: { gte: last30Bounds.start, lt: last30Bounds.end },
            status: "DONE",
          },
        },
        select: { amount: true, booking: { select: { staffId: true } } },
      }),
    ]) : [[], [], []];
    const todayByStaff = new Map<string, { total: number; done: number; revenue: number }>();
    for (const booking of bookings) {
      if (!booking.staffId) continue;
      const row = todayByStaff.get(booking.staffId) ?? { total: 0, done: 0, revenue: 0 };
      row.total += 1;
      if (booking.status === "DONE") row.done += 1;
      todayByStaff.set(booking.staffId, row);
    }
    const last30ByStaff = new Map<string, number>();
    for (const payment of revenuePayments) {
      const staffId = payment.booking?.staffId;
      if (staffId) {
        const row = todayByStaff.get(staffId) ?? { total: 0, done: 0, revenue: 0 };
        row.revenue += amount(payment.amount);
        todayByStaff.set(staffId, row);
      }
    }
    for (const payment of last30Payments) {
      const staffId = payment.booking?.staffId;
      if (staffId) last30ByStaff.set(staffId, (last30ByStaff.get(staffId) ?? 0) + amount(payment.amount));
    }

    const data = items.map((item: any) => {
      const member = liveStaff.staffById.get(item.id);
      const liveStatus = liveStaff.statusByStaffId.get(item.id);
      if (!member || !liveStatus) {
        throw Object.assign(new Error("Staff live status or schedule data could not be determined."), {
          status: 503,
          code: "STAFF_LIVE_STATUS_UNAVAILABLE",
        });
      }
      const today = todayByStaff.get(item.id) ?? { total: 0, done: 0, revenue: 0 };
      return {
        ...staffCard(member, liveStatus),
        today: { done: today.done, total: today.total, revenue: today.revenue },
        last30Revenue: last30ByStaff.get(item.id) ?? 0,
      };
    });
    return {
      summary: liveStaff.summary,
      data,
      meta: {
        page: pagination.page,
        limit: pagination.limit,
        total: pagination.total,
        pages: pagination.totalPages,
        hasNextPage: pagination.hasNextPage ?? pagination.page < pagination.totalPages,
        hasPreviousPage: pagination.hasPreviousPage ?? pagination.page > 1,
      },
    };
  },

  async earnings(query: PartnerOwnerAggregateQuery, actor: OwnerActor) {
    const scope = await resolveDashboardScope(dashboardQuery(query), actor);
    const bounds = periodBounds(query.period);
    const [details, ranges] = await Promise.all([
      revenueDetails(scope, query.period, bounds),
      Promise.resolve(monthRanges(new Date())),
    ]);
    const monthlyPayments = await Promise.all(ranges.map((range) => paymentRows(scope, range.start, range.end)));
    const monthlyRevenue = new Map(ranges.map((range, index) => [range.month, sumPayments(monthlyPayments[index])]));
    return {
      revenue: details.currentRevenue,
      previousRevenue: details.previousRevenue,
      delta: details.delta,
      series: details.series,
      staffCommission: details.staffCommission,
      netToSalon: details.netToSalon,
      completedServices: details.completedServices,
      completedCustomers: details.completedCustomers,
      staffPerformance: details.staffPerformance,
      paymentModes: details.paymentModes,
      topServices: details.topServices,
      monthWise: buildMonthWiseSeries(new Date(), monthlyRevenue),
    };
  },
};
