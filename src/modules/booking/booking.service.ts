import { BillingPaymentMode, BookingStatus, BookingMedium, BookingSource, PaymentMethod, PaymentStatus, Prisma } from '@prisma/client';
import { prisma } from '../../infrastructure/database/prisma';
import { acquireLock, releaseLock } from '../../infrastructure/redis/cache';
import { gstService } from '../gst/gst.service';
import { createClient as createRazorpayClient } from '../payment-gateway/razorpay.service';
import crypto from 'crypto';
import { normalizeEnumToken, normalizeFilterValue, normalizePagination } from '../../common/utils/filter-utils';
import { cancelBookingFinance, recordEligibleBookingFinance } from './booking-finance.service';
import { hasSalonPermission } from '../../common/utils/permission.util';
import { isVendorUser } from '../../common/utils/role.util';
import { isBranchModuleEnabled, isBranchModuleEnabledForSalon, resolveBranchSelection } from '../salon/branch-access.service';
import { resolveSalonCustomer } from '../customer/customer.service';
import { syncBookingInventoryConsumption } from '../inventory/service-consumption.service';
import { customerDiscoveryConfig } from '../../config/customer-discovery';
import {
  getApplicableWorkingHoursForDay,
  getLocalDateBounds,
  getLocalDateTimeParts,
  getWorkingHoursViolation,
  normalizeWorkingTime,
} from '../salon/branch-working-hours';

type BookingActor = { userId: string; roles: string[] };
type BookingPriceItem = { price: number | string; quantity?: number };

const dobFromAge = (age?: number) => age === undefined
  ? undefined
  : new Date(`${new Date().getUTCFullYear() - age}-01-01T00:00:00.000Z`);

export function validateFutureBookingDate(value: string | Date, now = Date.now()) {
  if (typeof value === "string" && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i.test(value)) {
    throw { status: 400, code: "INVALID_BOOKING_DATE", message: "Booking date and time must include a timezone." };
  }
  const bookingDate = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(bookingDate.getTime())) {
    throw { status: 400, code: "INVALID_BOOKING_DATE", message: "Invalid booking date and time." };
  }
  if (bookingDate.getTime() < now) {
    throw { status: 400, code: "BOOKING_DATE_IN_PAST", message: "Booking date and time cannot be in the past." };
  }
  return bookingDate;
}

const cancellationReasonFromNotes = (notes: string | null | undefined) =>
  notes?.split("\n").find((line) => line.startsWith("Cancellation reason: "))?.slice("Cancellation reason: ".length) ?? null;

const calculateBookingSubtotal = (items: BookingPriceItem[]) =>
  items.reduce((sum, item) => sum + Number(item.price) * Number(item.quantity ?? 1), 0);

type StaffBookingCandidate = {
  id: string;
  salonId: string;
  isActive: boolean;
  staffProfile: {
    employmentStatus: string;
    serviceAssignments: Array<{ serviceId: string }>;
    workingSchedule: {
      workingDays: string[];
      weeklyOffDays: string[];
      shiftStartTime: string | null;
      shiftEndTime: string | null;
      breakStartTime: string | null;
      breakEndTime: string | null;
      appointmentAvailability: boolean;
      isActive: boolean;
      maximumDailyBookings: number | null;
    } | null;
  } | null;
};

const staffScheduleAllows = (
  candidate: StaffBookingCandidate,
  bookingDate: Date,
  durationMinutes: number,
  serviceIds: string[],
  timeZone = customerDiscoveryConfig.timeZone,
) => {
  const assignments = candidate.staffProfile?.serviceAssignments.map(({ serviceId }) => serviceId) ?? [];
  if (assignments.length && !serviceIds.every((id) => assignments.includes(id))) return false;
  const schedule = candidate.staffProfile?.workingSchedule;
  if (!schedule) return true;
  if (!schedule.isActive || !schedule.appointmentAvailability) return false;
  const localStart = getLocalDateTimeParts(bookingDate, timeZone);
  const localEnd = getLocalDateTimeParts(new Date(bookingDate.getTime() + durationMinutes * 60_000), timeZone);
  const dayName = localStart.weekday;
  if (localEnd.date !== localStart.date) return false;
  if (schedule.weeklyOffDays.some((day) => day.toUpperCase() === dayName)
    || (schedule.workingDays.length && !schedule.workingDays.some((day) => day.toUpperCase() === dayName))) return false;
  const shiftStart = schedule.shiftStartTime ? normalizeWorkingTime(schedule.shiftStartTime) : undefined;
  const shiftEnd = schedule.shiftEndTime ? normalizeWorkingTime(schedule.shiftEndTime) : undefined;
  const breakStart = schedule.breakStartTime ? normalizeWorkingTime(schedule.breakStartTime) : undefined;
  const breakEnd = schedule.breakEndTime ? normalizeWorkingTime(schedule.breakEndTime) : undefined;
  if ((shiftStart && localStart.time < shiftStart)
    || (shiftEnd && localEnd.time > shiftEnd)
    || (schedule.breakStartTime && schedule.breakEndTime
      && breakStart && breakEnd
      && localStart.time < breakEnd && localEnd.time > breakStart)) return false;
  return true;
};

const staffHasAvailability = async (
  db: Prisma.TransactionClient | typeof prisma,
  candidate: StaffBookingCandidate,
  bookingDate: Date,
  durationMinutes: number,
) => {
  const endAt = new Date(bookingDate.getTime() + durationMinutes * 60_000);
  const localDate = getLocalDateTimeParts(bookingDate, customerDiscoveryConfig.timeZone).date;
  const { start: dayStart, end: dayEnd } = getLocalDateBounds(localDate, customerDiscoveryConfig.timeZone);
  const bookings = await db.booking.findMany({
    where: {
      staffId: candidate.id,
      bookingDate: { gte: new Date(dayStart.getTime() - 24 * 60 * 60_000), lt: dayEnd },
      status: { notIn: [BookingStatus.CANCELLED, BookingStatus.NO_SHOW] },
    },
    select: {
      bookingDate: true,
      services: { select: { quantity: true, service: { select: { baseDuration: true } }, combo: { select: { duration: true } } } },
    },
  });
  const schedule = candidate.staffProfile?.workingSchedule;
  if (schedule?.maximumDailyBookings !== null && schedule?.maximumDailyBookings !== undefined) {
    const dailyBookings = bookings.filter((booking) => booking.bookingDate >= dayStart && booking.bookingDate < dayEnd).length;
    if (dailyBookings >= schedule.maximumDailyBookings) return false;
  }
  return !bookings.some((booking) => {
    const bookingDuration = booking.services.reduce(
      (sum, item) => sum + (item.service?.baseDuration ?? item.combo?.duration ?? 30) * item.quantity,
      0,
    );
    const bookingEnd = booking.bookingDate.getTime() + bookingDuration * 60_000;
    return bookingDate.getTime() < bookingEnd && endAt.getTime() > booking.bookingDate.getTime();
  });
};

const isBookingAdmin = (roles: string[]) => roles.includes('ADMIN') || roles.includes('SUPER_ADMIN');
const bookingStatuses = Object.values(BookingStatus) as string[];
const paymentStatuses = Object.values(PaymentStatus) as string[];
const bookingSortFields = new Set(['bookingDate', 'createdAt', 'updatedAt', 'finalAmount', 'status']);

function assertBookingWorkingHours(
  salonTimings: unknown,
  branchTimings: unknown,
  branchId: string | null | undefined,
  bookingDate: Date,
  durationMinutes: number,
) {
  const isBranch = Boolean(branchId);
  const weekday = getLocalDateTimeParts(bookingDate, customerDiscoveryConfig.timeZone).weekday;
  const workingHours = getApplicableWorkingHoursForDay(salonTimings, isBranch ? branchTimings : undefined, weekday);
  const violation = getWorkingHoursViolation(
    workingHours,
    bookingDate,
    durationMinutes,
    customerDiscoveryConfig.timeZone,
  );
  if (!violation) return;

  if (violation === 'SALON_CLOSED') {
    throw {
      status: 400,
      code: violation,
      message: isBranch ? 'The branch is closed on the selected date.' : 'The salon is closed on the selected date.',
    };
  }
  if (violation === 'WORKING_HOURS_NOT_CONFIGURED') {
    throw {
      status: 409,
      code: violation,
      message: isBranch
        ? 'Branch hours are not configured for the selected date. Update the branch schedule or choose another date.'
        : 'Salon hours are not configured for the selected date. Update salon hours or choose another date.',
    };
  }
  throw {
    status: 400,
    code: violation,
    message: isBranch
      ? 'The selected time is outside branch working hours.'
      : 'The selected time is outside salon working hours.',
  };
}

async function resolveBookingLocation(
  salonId: string,
  branchId: string | null | undefined,
  vendorId: string | undefined,
  actor?: BookingActor,
) {
  const salon = await prisma.salon.findUnique({
    where: { id: salonId },
    select: {
      id: true,
      parentId: true,
      ownerId: true,
      isActive: true,
      owner: { select: { id: true, isActive: true, roles: { select: { role: { select: { name: true } } } } } },
    },
  });
  if (!salon) throw { status: 404, code: 'SALON_NOT_FOUND', message: 'Salon not found' };
  if (salon.parentId || !salon.isActive) {
    throw { status: 400, code: 'INVALID_BOOKING_SALON', message: 'Select an active main Salon' };
  }
  if (!salon.owner.isActive || !salon.owner.roles.some(({ role }) => role.name === 'VENDOR')) {
    throw { status: 400, code: 'INVALID_VENDOR_SALON_RELATIONSHIP', message: 'The selected Salon does not belong to an active Vendor' };
  }

  const admin = actor ? isBookingAdmin(actor.roles) : false;
  const vendorUser = !admin && (actor ? isVendorUser(actor.roles) : false);
  if (admin && vendorId) {
    const vendor = await prisma.user.findFirst({
      where: { id: vendorId, isActive: true, roles: { some: { role: { name: 'VENDOR' } } } },
      select: { id: true },
    });
    if (!vendor) throw { status: 400, code: 'INVALID_VENDOR', message: 'Select an active Vendor' };
    if (vendor.id !== salon.ownerId) {
      throw { status: 400, code: 'INVALID_VENDOR_SALON_RELATIONSHIP', message: 'The selected Salon does not belong to the selected Vendor' };
    }
  }
  if (vendorUser && vendorId && vendorId !== actor!.userId) {
    throw { status: 403, code: 'VENDOR_ACCESS_DENIED', message: 'You cannot create or move a booking for another Vendor.' };
  }
  if (vendorUser && salon.ownerId !== actor!.userId) {
    throw { status: 403, code: 'SALON_ACCESS_DENIED', message: 'You do not have access to this salon.' };
  }
  if (actor && !admin && !vendorUser && !await hasSalonPermission(salonId, actor.userId, actor.roles)) {
    throw { status: 403, code: 'SALON_ACCESS_DENIED', message: 'You do not have access to this salon.' };
  }

  const branchModuleEnabled = admin || await isBranchModuleEnabledForSalon(salon.id);
  let branch: { id: string; parentId: string | null; isActive: boolean } | null = null;
  if (branchId) {
    branch = await prisma.salon.findUnique({
      where: { id: branchId },
      select: { id: true, parentId: true, isActive: true },
    });
    if (!branch || branch.parentId !== salon.id) {
      throw {
        status: admin || !vendorUser ? 400 : 403,
        code: admin || !vendorUser ? 'INVALID_SALON_BRANCH_RELATIONSHIP' : 'BRANCH_ACCESS_DENIED',
        message: admin || !vendorUser ? 'The selected Branch does not belong to the selected Salon' : 'You do not have access to this branch.',
      };
    }
    if (!branch.isActive) throw { status: 400, code: 'INACTIVE_BOOKING_BRANCH', message: 'The selected Branch is inactive' };
    if (actor && !admin && !vendorUser && !await hasSalonPermission(branch.id, actor.userId, actor.roles)) {
      throw { status: 403, code: 'BRANCH_ACCESS_DENIED', message: 'You do not have access to this branch.' };
    }
  }

  const branchSelection = admin
    ? undefined
    : await resolveBranchSelection(salon.ownerId, salon.id, branchModuleEnabled ? branch?.id : branchId);
  return {
    salonId: salon.id,
    branchId: branchSelection?.enabled ? branchSelection.branchId ?? null : branch?.id ?? null,
    branchModuleEnabled: branchSelection?.enabled ?? true,
    vendorId: salon.ownerId,
  };
}

async function validateBookingItemLocations(
  salonId: string,
  branchId: string | null,
  items: Array<{ serviceId?: string; comboId?: string }>,
  branchModuleEnabled = true,
) {
  const branchSalons = branchModuleEnabled
    ? branchId ? [branchId] : []
    : (await prisma.salon.findMany({ where: { parentId: salonId }, select: { id: true } })).map(({ id }) => id);
  const allowedSalonIds = [salonId, ...branchSalons];
  for (const item of items) {
    if (item.serviceId && item.comboId) {
      throw { status: 400, code: 'INVALID_BOOKING_ITEM', message: 'A booking item cannot reference both a Service and a Combo' };
    }

    if (item.serviceId) {
      const service = await prisma.service.findUnique({ where: { id: item.serviceId }, select: { salonId: true, isActive: true } });
      if (service && !service.isActive) {
        throw { status: 409, code: 'BOOKING_SERVICE_UNAVAILABLE', message: 'The selected Service is inactive and cannot be booked.' };
      }
      if (!service || !allowedSalonIds.includes(service.salonId)) {
        throw { status: 400, code: 'INVALID_BOOKING_SERVICE_SCOPE', message: 'The selected Service is not available at this Salon or Branch' };
      }
    }
    if (item.comboId) {
      const combo = await prisma.combo.findUnique({ where: { id: item.comboId }, select: { salonId: true, isActive: true } });
      if (combo && !combo.isActive) {
        throw { status: 409, code: 'BOOKING_COMBO_UNAVAILABLE', message: 'The selected Combo is inactive and cannot be booked.' };
      }
      if (!combo || !allowedSalonIds.includes(combo.salonId)) {
        throw { status: 400, code: 'INVALID_BOOKING_COMBO_SCOPE', message: 'The selected Combo is not available at this Salon or Branch' };
      }
    }
  }
}

export async function assertBookingAccess(bookingId: string, actor: BookingActor, action: string) {
  if (isBookingAdmin(actor.roles)) return;
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: {
      salonId: true,
      salon: { select: { ownerId: true, parent: { select: { ownerId: true } } } },
    },
  });
  if (!booking) throw { status: 404, message: 'Booking not found' };
  const vendorId = booking.salon.parent?.ownerId ?? booking.salon.ownerId;
  if (isVendorUser(actor.roles)) {
    if (vendorId !== actor.userId) throw { status: 404, message: 'Booking not found' };
    return;
  }
  if (!await hasSalonPermission(booking.salonId, actor.userId, actor.roles)) {
    throw { status: 403, code: 'BOOKING_ACCESS_DENIED', message: `You do not have permission to ${action} this booking.` };
  }
}

const bookingStatusAliases: Record<string, string> = {
  done: 'DONE',
  completed: 'DONE',
  complete: 'DONE',
  pending: 'PENDING',
  'pending-payment': 'PENDING',
  'pending_payment': 'PENDING',
  'pending payment': 'PENDING',
  confirmed: 'CONFIRMED',
  checkedin: 'CHECKED_IN',
  'checked-in': 'CHECKED_IN',
  'checked_in': 'CHECKED_IN',
  cancelled: 'CANCELLED',
  canceled: 'CANCELLED',
  'no-show': 'NO_SHOW',
  no_show: 'NO_SHOW',
  noshow: 'NO_SHOW',
  today: 'TODAY',
};

const paymentStatusAliases: Record<string, string> = {
  pending: 'PENDING',
  'pending-payment': 'PENDING',
  'pending_payment': 'PENDING',
  'pending payment': 'PENDING',
  completed: 'COMPLETED',
  complete: 'COMPLETED',
  failed: 'FAILED',
  refunded: 'REFUNDED',
};

export const bookingService = {
  async getAllBookings(salonId?: string, params: any = {}, ownerId?: string, exportAll = false, ownerIsVendor = false) {
    const normalizedSearch = normalizeFilterValue(params.search ?? params.q ?? '');
    const rawStatus = normalizeFilterValue(params.bookingStatus) ?? normalizeFilterValue(params.status);
    const normalizedStatus = rawStatus ? normalizeEnumToken(rawStatus, bookingStatusAliases) : undefined;
    const normalizedCustomerId = normalizeFilterValue(params.customerId);
    const normalizedStaffId = normalizeFilterValue(params.staffId);
    const normalizedVenueId = normalizeFilterValue(salonId && salonId !== 'all' ? salonId : params.salonId);
    const normalizedVendorId = ownerIsVendor ? undefined : normalizeFilterValue(params.vendorId);
    const normalizedBranchId = normalizeFilterValue(params.branchId);
    const normalizedServiceId = normalizeFilterValue(params.serviceId);
    const rawBookingSource = normalizeFilterValue(params.bookingSource ?? params.source);
    const normalizedBookingSource = rawBookingSource?.toUpperCase();
    const bookingSource = normalizedBookingSource === BookingSource.APP
      ? BookingSource.APP
      : normalizedBookingSource === BookingSource.WEB
        ? BookingSource.WEB
        : normalizedBookingSource === "DIRECT_LINK"
          ? "DIRECT_LINK" as BookingSource
          : normalizedBookingSource === "WHATSAPP"
            ? "WHATSAPP" as BookingSource
            : undefined;
    if (normalizedBookingSource && !bookingSource) {
      throw { status: 400, code: 'INVALID_BOOKING_SOURCE', message: 'Booking source must be APP, WEB, DIRECT_LINK, or WHATSAPP.' };
    }
    const normalizedCountry = normalizeFilterValue(params.country);
    const normalizedCity = normalizeFilterValue(params.city);
    const normalizedState = normalizeFilterValue(params.state);
    const bookingDateRaw = normalizeFilterValue(params.bookingDate);
    const startDateRaw = normalizeFilterValue(params.startDate ?? params.dateFrom);
    const endDateRaw = normalizeFilterValue(params.endDate ?? params.dateTo);
    const startDateObj = startDateRaw
      ? /^\d{4}-\d{2}-\d{2}$/.test(String(startDateRaw).trim())
        ? getLocalDateBounds(String(startDateRaw).trim(), customerDiscoveryConfig.timeZone).start
        : new Date(startDateRaw)
      : undefined;
    let endDateObj = endDateRaw
      ? /^\d{4}-\d{2}-\d{2}$/.test(String(endDateRaw).trim())
        ? new Date(getLocalDateBounds(String(endDateRaw).trim(), customerDiscoveryConfig.timeZone).end.getTime() - 1)
        : new Date(endDateRaw)
      : undefined;
    if ((startDateObj && Number.isNaN(startDateObj.getTime())) || (endDateObj && Number.isNaN(endDateObj.getTime()))) {
      throw { status: 400, code: 'INVALID_BOOKING_DATE_RANGE', message: 'Enter a valid booking date range.' };
    }
    if (startDateObj && endDateObj && startDateObj > endDateObj) {
      throw { status: 400, code: 'INVALID_BOOKING_DATE_RANGE', message: 'The start date must be before the end date.' };
    }

    const { page, limit, skip } = normalizePagination(params.page, params.limit, { page: 1, limit: 10 });
    const requestedSortField = normalizeFilterValue(params.sortBy);
    const sortField = requestedSortField && bookingSortFields.has(requestedSortField) ? requestedSortField : 'createdAt';
    const sortOrder = String(params.sortOrder ?? 'desc').toLowerCase() === 'asc' ? 'asc' : 'desc';
    if (requestedSortField && !bookingSortFields.has(requestedSortField)) {
      throw { status: 400, code: 'INVALID_BOOKING_SORT', message: 'The selected booking sort field is not supported.' };
    }
    if (normalizedStatus && normalizedStatus !== 'TODAY' && !bookingStatuses.includes(normalizedStatus)) {
      throw { status: 400, code: 'INVALID_BOOKING_STATUS', message: 'The selected booking status is not supported.' };
    }

    if (ownerId) {
      const allowedSalons = await prisma.salon.findMany({
        where: {
          OR: [
            { ownerId },
            { parent: { ownerId } },
          ],
        },
        select: { id: true, parentId: true, ownerId: true },
      });
      const allowedSalonIds = new Set(allowedSalons.map((salon) => salon.id));
      const allowedRootSalonIds = new Set(allowedSalons.filter((salon) => !salon.parentId).map((salon) => salon.id));

      if (normalizedVenueId && !allowedSalonIds.has(normalizedVenueId)) {
        throw Object.assign(new Error('You do not have access to this salon'), { status: 403, code: 'SALON_ACCESS_DENIED' });
      }

      if (normalizedBranchId) {
        const branch = await prisma.salon.findUnique({
          where: { id: normalizedBranchId },
          select: { id: true, parentId: true, ownerId: true },
        });

        if (!branch) {
          throw { status: 404, message: 'Branch not found' };
        }

        const branchAllowed = (!ownerIsVendor && branch.ownerId === ownerId) || (branch.parentId && allowedRootSalonIds.has(branch.parentId));
        if (!branchAllowed) {
          throw Object.assign(new Error('You do not have access to this branch'), { status: 403, code: 'BRANCH_ACCESS_DENIED' });
        }

        if (normalizedVenueId && branch.parentId && branch.parentId !== normalizedVenueId) {
          throw { status: 400, message: 'Selected branch does not belong to the selected salon' };
        }
      }
    }

    const where: any = {
      ...(normalizedStatus && normalizedStatus !== 'TODAY' ? { status: normalizedStatus } : {}),
      ...(normalizedCustomerId ? { customerId: normalizedCustomerId } : {}),
      ...(normalizedStaffId ? { staffId: normalizedStaffId } : {}),
      ...(normalizedServiceId ? { services: { some: { serviceId: normalizedServiceId } } } : {}),
      ...(bookingSource ? { bookingSource } : {}),
      ...(normalizedSearch ? { OR: [
        { id: { contains: normalizedSearch, mode: 'insensitive' } },
        { customer: { firstName: { contains: normalizedSearch, mode: 'insensitive' } } },
        { customer: { lastName: { contains: normalizedSearch, mode: 'insensitive' } } },
        { customer: { email: { contains: normalizedSearch, mode: 'insensitive' } } },
        { customer: { phone: { contains: normalizedSearch, mode: 'insensitive' } } },
        { staff: { user: { firstName: { contains: normalizedSearch, mode: 'insensitive' } } } },
        { staff: { user: { lastName: { contains: normalizedSearch, mode: 'insensitive' } } } },
        { services: { some: { name: { contains: normalizedSearch, mode: 'insensitive' } } } },
      ] } : {}),
    };
    const bookingDateFilters: any[] = [];
    if (bookingDateRaw) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(bookingDateRaw)) {
        const { start, end } = getLocalDateBounds(bookingDateRaw, customerDiscoveryConfig.timeZone);
        bookingDateFilters.push({ bookingDate: { gte: start, lt: end } });
      } else {
        const exactBookingDate = new Date(bookingDateRaw);
        if (Number.isNaN(exactBookingDate.getTime())) {
          throw { status: 400, code: 'INVALID_BOOKING_DATE_RANGE', message: 'Enter a valid booking date.' };
        }
        bookingDateFilters.push({ bookingDate: { equals: exactBookingDate } });
      }
    }
    if (startDateObj || endDateObj) {
      bookingDateFilters.push({
        bookingDate: {
          ...(startDateObj && { gte: startDateObj }),
          ...(endDateObj && { lte: endDateObj }),
        },
      });
    }
    if (normalizedStatus === 'TODAY') {
      bookingDateFilters.push({
        bookingDate: {
          gte: new Date(new Date().setHours(0, 0, 0, 0)),
          lte: new Date(new Date().setHours(23, 59, 59, 999)),
        },
      });
    }
    if (bookingDateFilters.length === 1) where.bookingDate = bookingDateFilters[0].bookingDate;
    if (bookingDateFilters.length > 1) where.AND = bookingDateFilters;

    if (normalizedBranchId) {
      where.branchId = normalizedBranchId;
    } else if (normalizedVenueId) {
      const venue = await prisma.salon.findUnique({
        where: { id: normalizedVenueId },
        select: { id: true, parentId: true },
      });
      if (venue?.parentId) {
        where.branchId = venue.id;
      } else {
        where.salonId = venue ? venue.id : normalizedVenueId;
      }
    }

    if (ownerId) {
      where.AND = [
        ...(where.AND ?? []),
        {
          OR: [
            { salon: { ownerId } },
            { salon: { parent: { ownerId } } },
            ...(!ownerIsVendor ? [{ branch: { ownerId } }] : []),
          ],
        },
      ];
    }

    if (normalizedCountry || normalizedCity || normalizedState || normalizedVendorId) {
      where.AND = [
        ...(where.AND ?? []),
        {
          salon: {
            ...(normalizedVendorId ? { OR: [{ ownerId: normalizedVendorId }, { parent: { ownerId: normalizedVendorId } }] } : {}),
            ...((normalizedCountry || normalizedCity || normalizedState) ? { address: { ...(normalizedCountry && { country: { equals: normalizedCountry, mode: 'insensitive' } }), ...(normalizedCity && { city: { equals: normalizedCity, mode: 'insensitive' } }), ...(normalizedState && { state: { equals: normalizedState, mode: 'insensitive' } }) } } : {}),
          },
        },
      ];
    }

    for (const [fromKey, toKey, field] of [
      ['createdFrom', 'createdTo', 'createdAt'],
      ['updatedFrom', 'updatedTo', 'updatedAt'],
    ] as const) {
      const from = params[fromKey] ? new Date(params[fromKey]) : undefined;
      let to = params[toKey] ? new Date(params[toKey]) : undefined;
      if ((from && Number.isNaN(from.getTime())) || (to && Number.isNaN(to.getTime()))) {
        throw { status: 400, code: 'INVALID_BOOKING_DATE_RANGE', message: 'Enter a valid booking date range.' };
      }
      if (to && /^\d{4}-\d{2}-\d{2}$/.test(String(params[toKey]).trim())) {
        to = new Date(to.getTime() + 24 * 60 * 60 * 1000 - 1);
      }
      if (from && to && from > to) {
        throw { status: 400, code: 'INVALID_BOOKING_DATE_RANGE', message: 'The start date must be before the end date.' };
      }
      if (from || to) where[field] = { ...(from && { gte: from }), ...(to && { lte: to }) };
    }
    if (params.paymentStatus) {
      const rawPaymentStatus = normalizeFilterValue(params.paymentStatus);
      const paymentStatus = rawPaymentStatus ? normalizeEnumToken(rawPaymentStatus, paymentStatusAliases) : undefined;
      if (paymentStatus && !paymentStatuses.includes(paymentStatus)) {
        throw { status: 400, code: 'INVALID_PAYMENT_STATUS', message: 'The selected payment status is not supported.' };
      }
      if (paymentStatus) where.payments = { some: { status: paymentStatus } };
    }

    // Prepare scoped stats filter (reflects salon, branch, vendor scope before status/date/pagination filtering)
    const statsScope: any = {};
    if (where.salonId) statsScope.salonId = where.salonId;
    if (where.branchId) statsScope.branchId = where.branchId;
    if (where.salon) statsScope.salon = where.salon;
    if (where.AND) statsScope.AND = where.AND;

    const sortOrderBy: Prisma.BookingOrderByWithRelationInput = (() => {
      switch (sortField) {
        case 'bookingDate': return { bookingDate: sortOrder };
        case 'createdAt': return { createdAt: sortOrder };
        case 'updatedAt': return { updatedAt: sortOrder };
        case 'finalAmount': return { finalAmount: sortOrder };
        case 'status': return { status: sortOrder };
        default: return { bookingDate: sortOrder };
      }
    })();
    const orderBy: Prisma.BookingOrderByWithRelationInput[] = sortField === 'createdAt'
      ? [sortOrderBy, { id: sortOrder }]
      : sortField === 'bookingDate'
        ? [sortOrderBy, { createdAt: sortOrder }, { id: sortOrder }]
        : [sortOrderBy, { bookingDate: sortOrder }, { createdAt: sortOrder }, { id: sortOrder }];

    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

    const [bookings, total, todayBookings, pendingCount, completedCount, unpaidAmounts] = await Promise.all([
      prisma.booking.findMany({
        where,
        include: { salon: { select: { id: true, name: true, parentId: true, owner: { select: { id: true, firstName: true, lastName: true } }, parent: { select: { id: true, name: true, owner: { select: { id: true, firstName: true, lastName: true } } } } } }, branch: { select: { id: true, name: true, parentId: true } }, customer: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } }, staff: { select: { id: true, user: { select: { firstName: true, lastName: true } } } }, services: true },
        ...(exportAll ? {} : { skip, take: limit }),
        orderBy,
      }),
      prisma.booking.count({ where }),
      prisma.booking.count({
        where: { ...statsScope, bookingDate: { gte: todayStart, lte: todayEnd } }
      }),
      prisma.booking.count({
        where: { ...statsScope, status: 'PENDING' }
      }),
      prisma.booking.count({
        where: { ...statsScope, status: 'DONE' }
      }),
      prisma.booking.aggregate({
        where: {
          ...statsScope,
          status: { not: 'CANCELLED' },
          totalPaid: { lt: prisma.booking.fields.finalAmount },
        },
        _sum: { finalAmount: true, totalPaid: true },
      }),
    ]);

    const pendingPayment = Number(
      Math.max(Number(unpaidAmounts._sum.finalAmount ?? 0) - Number(unpaidAmounts._sum.totalPaid ?? 0), 0).toFixed(2)
    );

    return {
      bookings,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
        pages: Math.ceil(total / limit),
      },
      stats: {
        todayBookings,
        pending: pendingCount,
        completed: completedCount,
        pendingPayment,
      },
    };
  },

  async getBookingFilterOptions(actor: BookingActor, params: any = {}) {
    const admin = isBookingAdmin(actor.roles);
    const vendor = !admin && isVendorUser(actor.roles);
    const selectedVendorId = admin
      ? normalizeFilterValue(params.vendorId)
      : vendor ? actor.userId : undefined;
    const selectedSalonId = normalizeFilterValue(params.salonId);
    const selectedBranchId = normalizeFilterValue(params.branchId);
    const selectedStaffId = normalizeFilterValue(params.staffId);
    const selectedServiceId = normalizeFilterValue(params.serviceId);
    const selectedStatus = normalizeFilterValue(params.status);
    const selectedPaymentStatus = normalizeFilterValue(params.paymentStatus);
    const search = normalizeFilterValue(params.search);
    const { page, limit, skip } = normalizePagination(params.page, params.limit, { page: 1, limit: 100 });

    if (selectedVendorId) {
      const validVendor = await prisma.user.findFirst({
        where: {
          id: selectedVendorId,
          isActive: true,
          roles: { some: { role: { name: { contains: 'VENDOR', mode: 'insensitive' } } } },
        },
        select: { id: true },
      });
      if (!validVendor) throw { status: 400, code: 'INVALID_VENDOR', message: 'Select an active Vendor.' };
    }

    const rootSalonWhere: any = { parentId: null };
    if (selectedVendorId) rootSalonWhere.ownerId = selectedVendorId;
    if (!admin && !vendor) {
      rootSalonWhere.OR = [
        { ownerId: actor.userId },
        { staff: { some: { userId: actor.userId, isActive: true } } },
      ];
    }
    const rootSalons = await prisma.salon.findMany({
      where: rootSalonWhere,
      select: { id: true, name: true, ownerId: true },
      orderBy: { name: 'asc' },
    });
    const rootSalonIds = rootSalons.map(({ id }) => id);
    if (selectedSalonId && !rootSalonIds.includes(selectedSalonId)) {
      throw { status: 403, code: 'SALON_ACCESS_DENIED', message: 'The selected Salon is outside your booking scope.' };
    }

    const branchWhere: any = {
      parentId: { in: selectedSalonId ? [selectedSalonId] : rootSalonIds },
      isActive: true,
    };
    if (selectedSalonId && selectedBranchId) branchWhere.id = selectedBranchId;
    const branches = rootSalonIds.length
      ? await prisma.salon.findMany({ where: branchWhere, select: { id: true, name: true, parentId: true }, orderBy: { name: 'asc' } })
      : [];
    if (selectedBranchId && !branches.some(({ id }) => id === selectedBranchId)) {
      throw { status: 403, code: 'BRANCH_ACCESS_DENIED', message: 'The selected Branch is outside your booking scope.' };
    }

    const locationIds = selectedBranchId
      ? [selectedBranchId]
      : selectedSalonId
        ? [selectedSalonId, ...branches.filter(({ parentId }) => parentId === selectedSalonId).map(({ id }) => id)]
        : [...rootSalonIds, ...branches.map(({ id }) => id)];
    const bookingClauses: any[] = [];
    if (vendor) {
      bookingClauses.push({
        OR: [
          { salon: { ownerId: actor.userId } },
          { salon: { parent: { ownerId: actor.userId } } },
        ],
      });
    } else if (!admin) {
      bookingClauses.push({
        OR: [
          { salon: { ownerId: actor.userId } },
          { salon: { parent: { ownerId: actor.userId } } },
          { salon: { staff: { some: { userId: actor.userId, isActive: true } } } },
          { salon: { parent: { staff: { some: { userId: actor.userId, isActive: true } } } } },
        ],
      });
    } else if (selectedVendorId) {
      bookingClauses.push({ salon: { ownerId: selectedVendorId } });
    }

    if (selectedSalonId) bookingClauses.push({ salonId: selectedSalonId });
    if (selectedBranchId) bookingClauses.push({ branchId: selectedBranchId });
    if (selectedStaffId) bookingClauses.push({ staffId: selectedStaffId });
    if (selectedServiceId) bookingClauses.push({ services: { some: { serviceId: selectedServiceId } } });
    const source = normalizeFilterValue(params.bookingSource ?? params.source)?.toUpperCase();
    if (source && source !== BookingSource.APP && source !== BookingSource.WEB) {
      throw { status: 400, code: 'INVALID_BOOKING_SOURCE', message: 'Booking source must be APP or WEB.' };
    }
    if (source) bookingClauses.push({ bookingSource: source });
    if (selectedStatus) {
      const status = normalizeEnumToken(selectedStatus, bookingStatusAliases);
      if (!status || (status !== 'TODAY' && !bookingStatuses.includes(status))) {
        throw { status: 400, code: 'INVALID_BOOKING_STATUS', message: 'The selected booking status is not supported.' };
      }
      if (status === 'TODAY') {
        bookingClauses.push({
          bookingDate: {
            gte: new Date(new Date().setHours(0, 0, 0, 0)),
            lte: new Date(new Date().setHours(23, 59, 59, 999)),
          },
        });
      } else {
        bookingClauses.push({ status });
      }
    }
    if (selectedPaymentStatus) {
      const status = normalizeEnumToken(selectedPaymentStatus, paymentStatusAliases);
      if (!status || !paymentStatuses.includes(status)) {
        throw { status: 400, code: 'INVALID_PAYMENT_STATUS', message: 'The selected payment status is not supported.' };
      }
      bookingClauses.push({ payments: { some: { status } } });
    }
    const startRaw = normalizeFilterValue(params.startDate ?? params.dateFrom);
    const endRaw = normalizeFilterValue(params.endDate ?? params.dateTo);
    const start = startRaw ? new Date(startRaw) : undefined;
    let end = endRaw ? new Date(endRaw) : undefined;
    if ((start && Number.isNaN(start.getTime())) || (end && Number.isNaN(end.getTime()))) {
      throw { status: 400, code: 'INVALID_BOOKING_DATE_RANGE', message: 'Enter a valid booking date range.' };
    }
    if (end && /^\d{4}-\d{2}-\d{2}$/.test(String(endRaw))) end = new Date(end.getTime() + 86_400_000 - 1);
    if (start && end && start > end) {
      throw { status: 400, code: 'INVALID_BOOKING_DATE_RANGE', message: 'The start date must be before the end date.' };
    }
    if (start || end) bookingClauses.push({ bookingDate: { ...(start ? { gte: start } : {}), ...(end ? { lte: end } : {}) } });
    for (const [fromKey, toKey, field] of [
      ['createdFrom', 'createdTo', 'createdAt'],
      ['updatedFrom', 'updatedTo', 'updatedAt'],
    ] as const) {
      const from = params[fromKey] ? new Date(params[fromKey]) : undefined;
      let to = params[toKey] ? new Date(params[toKey]) : undefined;
      if ((from && Number.isNaN(from.getTime())) || (to && Number.isNaN(to.getTime()))) {
        throw { status: 400, code: 'INVALID_BOOKING_DATE_RANGE', message: 'Enter a valid booking date range.' };
      }
      if (to && /^\d{4}-\d{2}-\d{2}$/.test(String(params[toKey]).trim())) {
        to = new Date(to.getTime() + 86_400_000 - 1);
      }
      if (from && to && from > to) {
        throw { status: 400, code: 'INVALID_BOOKING_DATE_RANGE', message: 'The start date must be before the end date.' };
      }
      if (from || to) bookingClauses.push({ [field]: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } });
    }
    const scopedBookings = bookingClauses.length ? { AND: bookingClauses } : {};
    const vendorOptionsWhere: any = {
      isActive: true,
      roles: { some: { role: { name: { contains: 'VENDOR', mode: 'insensitive' } } } },
      ...(search ? { OR: [
        { firstName: { contains: search, mode: 'insensitive' } },
        { lastName: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
      ] } : {}),
    };
    const salonOptionsWhere: any = {
      id: { in: rootSalonIds },
      isActive: true,
      ...(search ? { name: { contains: search, mode: 'insensitive' } } : {}),
    };
    const filteredBranches = branches
      .filter(({ parentId, name }) => (!selectedSalonId || parentId === selectedSalonId)
        && (!search || name.toLowerCase().includes(search.toLowerCase())));

    const [vendors, vendorTotal, salonOptions, salonTotal, staffOptions, serviceOptions, customers] = await Promise.all([
      admin
        ? prisma.user.findMany({
            where: vendorOptionsWhere,
            select: { id: true, firstName: true, lastName: true, email: true },
            orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
            skip,
            take: limit,
          })
        : [],
      admin ? prisma.user.count({ where: vendorOptionsWhere }) : 0,
      prisma.salon.findMany({
        where: salonOptionsWhere,
        select: { id: true, name: true, ownerId: true },
        orderBy: { name: 'asc' },
        skip,
        take: limit,
      }),
      prisma.salon.count({ where: salonOptionsWhere }),
      locationIds.length
        ? prisma.salonStaff.findMany({
            where: { salonId: { in: locationIds }, isActive: true, ...(search ? { user: { OR: [
              { firstName: { contains: search, mode: 'insensitive' } },
              { lastName: { contains: search, mode: 'insensitive' } },
            ] } } : {}) },
            select: { id: true, salonId: true, user: { select: { firstName: true, lastName: true } } },
            orderBy: { user: { firstName: 'asc' } },
            skip,
            take: limit,
          })
        : [],
      locationIds.length
        ? prisma.service.findMany({
            where: { salonId: { in: locationIds }, isActive: true, ...(search ? { name: { contains: search, mode: 'insensitive' } } : {}) },
            select: { id: true, name: true, salonId: true },
            orderBy: { name: 'asc' },
            skip,
            take: limit,
          })
        : [],
      prisma.user.findMany({
        where: {
          customerBookings: { some: scopedBookings },
          ...(search ? { OR: [
            { firstName: { contains: search, mode: 'insensitive' } },
            { lastName: { contains: search, mode: 'insensitive' } },
            { email: { contains: search, mode: 'insensitive' } },
            { phone: { contains: search, mode: 'insensitive' } },
          ] } : {}),
        },
        select: { id: true, firstName: true, lastName: true, email: true, phone: true },
        orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
        skip,
        take: limit,
      }),
    ]);

    return {
      vendors: vendors.map(({ id, firstName, lastName, email }) => ({ id, name: `${firstName} ${lastName ?? ''}`.trim(), email })),
      salons: salonOptions,
      branches: filteredBranches.slice(skip, skip + limit),
      staff: staffOptions.map(({ id, salonId, user }) => ({ id, salonId, name: `${user.firstName} ${user.lastName ?? ''}`.trim() })),
      services: serviceOptions,
      customers: customers.map(({ id, firstName, lastName, email, phone }) => ({ id, name: `${firstName} ${lastName ?? ''}`.trim(), email, phone })),
      statuses: bookingStatuses,
      paymentStatuses,
      pagination: {
        page,
        limit,
        totals: { vendors: vendorTotal, salons: salonTotal, branches: filteredBranches.length },
      },
    };
  },

  async getBookingById(id: string, actor?: BookingActor) {
    const booking = await prisma.booking.findUnique({
      where: { id },
      include: {
        customer: true,
        staff: { include: { user: true } },
        services: {
          include: {
            service: true,
            combo: true,
          },
        },
        payments: true,
        salon: { include: { owner: { select: { id: true, firstName: true, lastName: true } }, parent: { select: { id: true, name: true, ownerId: true } } } },
        branch: { select: { id: true, name: true, parentId: true } },
      },
    });
    if (booking && actor && !isBookingAdmin(actor.roles)) {
      await assertBookingAccess(id, actor, 'view');
    }
    return booking;
  },

  async getBookingDetailById(id: string, actor: BookingActor, customerId?: string) {
    const booking = await prisma.booking.findFirst({
      where: { id, ...(customerId ? { customerId } : {}) },
      select: {
        id: true,
        bookingNumber: true,
        bookingDate: true,
        status: true,
        medium: true,
        bookingSource: true,
        totalAmount: true,
        discount: true,
        discountAmount: true,
        totalTaxAmount: true,
        finalAmount: true,
        totalPaid: true,
        notes: true,
        createdAt: true,
        updatedAt: true,
        customer: { select: { id: true, firstName: true, lastName: true, phone: true, countryCode: true, email: true } },
        salon: {
          select: {
            id: true,
            name: true,
            images: { take: 1, select: { url: true } },
            address: { select: { line1: true, line2: true, city: true, state: true, pincode: true, country: true, latitude: true, longitude: true } },
            contacts: { orderBy: { isPrimary: "desc" }, take: 1, select: { phone: true, countryCode: true } },
          },
        },
        branch: { select: { id: true, name: true } },
        staff: {
          select: {
            id: true,
            user: { select: { firstName: true, lastName: true } },
            staffProfile: { select: { profilePhotoUrl: true } },
          },
        },
        services: {
          select: {
            id: true,
            serviceId: true,
            comboId: true,
            name: true,
            price: true,
            quantity: true,
            staff: {
              select: {
                id: true,
                user: { select: { firstName: true, lastName: true } },
                staffProfile: { select: { profilePhotoUrl: true } },
              },
            },
            service: { select: { id: true, name: true, baseDuration: true } },
            combo: { select: { id: true, name: true, duration: true } },
          },
        },
        payments: {
          select: { id: true, method: true, transactionId: true, amount: true, status: true, completedAt: true, createdAt: true },
          orderBy: { createdAt: "asc" },
        },
        ...(customerId ? {
          reviews: {
            where: { customerId, status: "PUBLISHED" },
            select: { id: true, rating: true, comment: true, createdAt: true },
            take: 1,
          },
        } : {}),
        coupon: { select: { id: true, code: true, title: true } },
      },
    });
    if (booking && !customerId && !isBookingAdmin(actor.roles)) {
      try {
        await assertBookingAccess(id, actor, 'view');
      } catch (error) {
        if ((error as { status?: number }).status === 403) {
          throw { status: 404, message: "Booking not found" };
        }
        throw error;
      }
    }
    return booking;
  },

  async createBooking(
    salonId: string,
    payload: any,
    actor?: BookingActor,
    medium: BookingMedium = BookingMedium.ONLINE,
    requestId?: string,
  ) {
    const { 
      customerId, 
      customerData, 
      staffId, 
      branchId,
      bookingDate, 
      notes, 
      items, 
      discount = 0,
      coupon,
      payment 
    } = payload;
    const taxType = payload.taxType === 'IGST' ? 'IGST' : 'CGST_SGST';

    if (!salonId) throw { status: 400, message: "Salon is required" };
    if (actor && payload.salonId && payload.salonId !== salonId) {
      const vendorUser = !isBookingAdmin(actor.roles) && isVendorUser(actor.roles);
      throw {
        status: vendorUser ? 403 : 400,
        code: vendorUser ? 'SALON_ACCESS_DENIED' : 'INVALID_BOOKING_SALON',
        message: vendorUser ? 'You do not have access to this salon.' : 'salonId must match the selected Salon path.',
      };
    }
    const location = actor
      ? await resolveBookingLocation(salonId, branchId, payload.vendorId, actor)
      : null;
    const effectiveSalonId = location?.salonId ?? salonId;
    const effectiveBranchId = location?.branchId ?? branchId ?? null;
    if (!bookingDate) throw { status: 400, message: "A valid booking date is required" };
    const bookingDateValue = validateFutureBookingDate(bookingDate);
    if (!Array.isArray(items) || items.length === 0) {
      throw { status: 400, message: "At least one service is required" };
    }
    if (location) await validateBookingItemLocations(effectiveSalonId, effectiveBranchId, items, location.branchModuleEnabled);
    if (items.some((item: any) => !item?.name
      || !Number.isFinite(Number(item.price))
      || Number(item.price) < 0
      || !Number.isInteger(Number(item.quantity ?? 1))
      || Number(item.quantity ?? 1) < 1)) {
      throw { status: 400, message: "Each booking service must include a name and valid non-negative price" };
    }
    if (Number(discount) < 0 || Number(discount) > 100 || !Number.isFinite(Number(discount))) {
      throw { status: 400, message: "Discount must be a number between 0 and 100" };
    }
    if (payment && (Number(payment.amount) < 0 || !Number.isFinite(Number(payment.amount)))) {
      throw { status: 400, message: "Payment amount must be a valid non-negative number" };
    }
    if (payment && Number(payment.amount) > 0 && !Object.values(PaymentMethod).includes(payment.method)) {
      throw { status: 400, message: "A valid payment method is required when payment amount is greater than zero" };
    }

    const rawCustomerInput = payload.customer ?? customerData;
    const fullNameParts = typeof rawCustomerInput?.fullName === "string"
      ? rawCustomerInput.fullName.trim().split(/\s+/).filter(Boolean)
      : [];
    const customerInput = rawCustomerInput ? {
      ...rawCustomerInput,
      firstName: rawCustomerInput.firstName ?? fullNameParts[0],
      lastName: rawCustomerInput.lastName ?? (fullNameParts.slice(1).join(" ") || undefined),
      dob: rawCustomerInput.dob
        ? new Date(`${rawCustomerInput.dob}T00:00:00.000Z`)
        : dobFromAge(rawCustomerInput.age),
    } : undefined;
    const customerSource = payload.bookingSource === BookingSource.WHATSAPP
      ? "WHATSAPP"
      : actor
        ? "BOOKING"
        : "ONLINE";
    if (!customerId && !(customerInput?.mobile ?? customerInput?.phone)) {
      throw { status: 400, code: 'CUSTOMER_REQUIRED', message: "Customer ID or mobile number is required" };
    }

    const selectedStaffId = typeof staffId === "string" && !["ANY_AVAILABLE", "ANY"].includes(staffId.trim().toUpperCase())
      ? staffId
      : undefined;
    const branchModuleEnabled = location?.branchModuleEnabled ?? await isBranchModuleEnabledForSalon(effectiveSalonId);
    const branchSalonIds = branchModuleEnabled
      ? effectiveBranchId ? [effectiveBranchId] : []
      : (await prisma.salon.findMany({ where: { parentId: effectiveSalonId }, select: { id: true } })).map(({ id }) => id);
    const validStaffSalonIds = [effectiveSalonId, ...branchSalonIds];

    const [salon, branch, venue, salonVenue] = await Promise.all([
      location ? Promise.resolve({ id: location.salonId, isActive: true }) : prisma.salon.findUnique({ where: { id: salonId }, select: { id: true, isActive: true } }),
      location
        ? Promise.resolve(location.branchId ? { id: location.branchId, parentId: location.salonId, isActive: true } : null)
        : branchId ? prisma.salon.findUnique({ where: { id: branchId }, select: { id: true, parentId: true, isActive: true } }) : Promise.resolve(null),
      effectiveBranchId
        ? prisma.salon.findUnique({ where: { id: effectiveBranchId }, select: { timings: true } })
        : prisma.salon.findUnique({ where: { id: effectiveSalonId }, select: { timings: true } }),
      effectiveBranchId
        ? prisma.salon.findUnique({ where: { id: effectiveSalonId }, select: { timings: true } })
        : Promise.resolve(null),
    ]);
    if (!salon || !salon.isActive) throw { status: 404, message: "Salon not found or inactive" };
    if (effectiveBranchId && (!branch || !branch.isActive || branch.parentId !== effectiveSalonId)) throw { status: 400, message: "Selected branch does not belong to this salon" };

    const serviceIds = [...new Set(items.map((item: any) => item.serviceId).filter(Boolean))] as string[];
    const comboIds = [...new Set(items.map((item: any) => item.comboId).filter(Boolean))] as string[];
    const [serviceRows, comboRows, staffCandidates] = await Promise.all([
      prisma.service.findMany({ where: { id: { in: serviceIds } }, select: { id: true, baseDuration: true } }),
      prisma.combo.findMany({ where: { id: { in: comboIds } }, select: { id: true, duration: true, items: { select: { serviceId: true } } } }),
      prisma.salonStaff.findMany({
        where: {
          salonId: { in: validStaffSalonIds },
          ...(selectedStaffId ? { id: selectedStaffId } : { isActive: true }),
        },
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          salonId: true,
          isActive: true,
          staffProfile: {
            select: {
              employmentStatus: true,
              serviceAssignments: { select: { serviceId: true } },
              workingSchedule: {
                select: {
                  workingDays: true,
                  weeklyOffDays: true,
                  shiftStartTime: true,
                  shiftEndTime: true,
                  breakStartTime: true,
                  breakEndTime: true,
                  appointmentAvailability: true,
                  isActive: true,
                  maximumDailyBookings: true,
                },
              },
            },
          },
        },
      }),
    ]);
    const durationByService = new Map(serviceRows.map((service) => [service.id, service.baseDuration]));
    const comboById = new Map(comboRows.map((combo) => [combo.id, combo]));
    const requiredServiceIds = [
      ...serviceIds,
      ...comboRows.flatMap((combo) => combo.items.map((item) => item.serviceId)),
    ];
    const durationMinutes = Math.max(1, items.reduce((sum: number, item: any) => {
      const duration = item.serviceId
        ? durationByService.get(item.serviceId) ?? 30
        : comboById.get(item.comboId)?.duration ?? 30;
      return sum + duration * Number(item.quantity ?? 1);
    }, 0));
    assertBookingWorkingHours(
      salonVenue?.timings ?? venue?.timings,
      effectiveBranchId ? venue?.timings : undefined,
      effectiveBranchId,
      bookingDateValue,
      durationMinutes,
    );

    const availableStaff: StaffBookingCandidate[] = [];
    if (selectedStaffId) {
      const selectedStaff = staffCandidates[0];
      if (!selectedStaff || !selectedStaff.isActive
        || (selectedStaff.staffProfile && selectedStaff.staffProfile.employmentStatus !== "ACTIVE")
        || !validStaffSalonIds.includes(selectedStaff.salonId)) {
        throw { status: 400, code: "INVALID_BOOKING_STAFF", message: "Selected staff member is inactive or does not belong to this salon." };
      }
      if (!staffScheduleAllows(selectedStaff, bookingDateValue, durationMinutes, requiredServiceIds)) {
        const assignments = selectedStaff.staffProfile?.serviceAssignments.map(({ serviceId }) => serviceId) ?? [];
        if (assignments.length && !requiredServiceIds.every((id) => assignments.includes(id))) {
          throw { status: 400, code: "STAFF_SERVICE_NOT_ASSIGNED", message: "Selected staff member is not assigned to every requested service." };
        }
        throw { status: 409, code: "STAFF_UNAVAILABLE", message: "Selected staff member is not available at the requested time." };
      }
      if (!await staffHasAvailability(prisma, selectedStaff, bookingDateValue, durationMinutes)) {
        throw { status: 409, code: "STAFF_UNAVAILABLE", message: "Selected staff member is not available at the requested time." };
      }
      availableStaff.push(selectedStaff);
    } else {
      for (const candidate of staffCandidates) {
        if (!candidate.isActive || (candidate.staffProfile && candidate.staffProfile.employmentStatus !== "ACTIVE")
          || !validStaffSalonIds.includes(candidate.salonId)
          || !staffScheduleAllows(candidate, bookingDateValue, durationMinutes, requiredServiceIds)) continue;
        if (await staffHasAvailability(prisma, candidate, bookingDateValue, durationMinutes)) {
          availableStaff.push(candidate);
        }
      }
      const hasActiveStaff = staffCandidates.some((candidate) =>
        candidate.isActive && (!candidate.staffProfile || candidate.staffProfile.employmentStatus === "ACTIVE")
        && validStaffSalonIds.includes(candidate.salonId),
      );
      const customerBooking = medium === BookingMedium.APP || (!actor && medium === BookingMedium.ONLINE);
      if (!availableStaff.length && (hasActiveStaff || customerBooking)) {
        throw { status: 409, code: "NO_AVAILABLE_STAFF", message: "No active staff member is available for the selected services and time." };
      }
    }

    const totalAmount = calculateBookingSubtotal(items);
    const couponDiscount = coupon ? Number(coupon.discountAmount) : 0;
    const discountPercent = coupon ? (totalAmount > 0 ? couponDiscount / totalAmount * 100 : 0) : Number(discount);
    const amountPaid = (payment && payment.amount > 0) ? Number(payment.amount) : 0;

    // Get GST configuration for the salon
    const gstConfig = await gstService.getOrCreateGSTConfig(effectiveSalonId);

    // Calculate GST
    const gstCalculation = gstService.applyGSTToBooking(
      totalAmount,
      discountPercent,
      gstConfig.cgstRate,
      gstConfig.sgstRate,
      gstConfig.igstRate,
      taxType,
      gstConfig.isActive && Boolean(gstConfig.gstin),
      gstConfig.pricingMode === "INCLUSIVE" ? "INCLUSIVE" : "EXCLUSIVE",
      gstConfig.gstin,
      gstConfig.placeOfSupplyStateCode,
    );
    if (amountPaid > gstCalculation.finalAmount) throw { status: 400, message: "Payment amount cannot exceed the final booking amount" };

    const bookingDay = getLocalDateTimeParts(bookingDateValue, customerDiscoveryConfig.timeZone).date;
    let staff: StaffBookingCandidate | undefined;
    let lockKey = "";
    let locked = false;
    const lockCandidates: Array<StaffBookingCandidate | undefined> = availableStaff.length ? availableStaff : [undefined];
    for (const candidate of lockCandidates) {
      const candidateLockKey = candidate
        ? `lock:booking:staff:${candidate.id}:date:${bookingDay}`
        : `lock:booking:salon:${effectiveSalonId}:date:${bookingDay}`;
      if (await acquireLock(candidateLockKey, 10000)) {
        staff = candidate;
        lockKey = candidateLockKey;
        locked = true;
        break;
      }
    }
    if (!locked) {
      throw { status: 409, message: "This slot is currently being booked by another customer. Please try again." };
    }

    try {
      return await prisma.$transaction(async (tx) => {
        const [currentVenue, currentSalonVenue, currentStaff, currentServices, currentCombos] = await Promise.all([
          tx.salon.findUnique({
            where: { id: effectiveBranchId ?? effectiveSalonId },
            select: { id: true, isActive: true, timings: true },
          }),
          effectiveBranchId
            ? tx.salon.findUnique({ where: { id: effectiveSalonId }, select: { timings: true } })
            : Promise.resolve(null),
          staff ? tx.salonStaff.findUnique({
            where: { id: staff.id },
            select: {
              id: true,
              salonId: true,
              isActive: true,
              staffProfile: {
                select: {
                  employmentStatus: true,
                  serviceAssignments: { select: { serviceId: true } },
                  workingSchedule: {
                    select: {
                      workingDays: true,
                      weeklyOffDays: true,
                      shiftStartTime: true,
                      shiftEndTime: true,
                      breakStartTime: true,
                      breakEndTime: true,
                      appointmentAvailability: true,
                      isActive: true,
                      maximumDailyBookings: true,
                    },
                  },
                },
              },
            },
          }) : Promise.resolve(null),
          serviceIds.length
            ? tx.service.findMany({ where: { id: { in: serviceIds }, isActive: true }, select: { id: true, baseDuration: true } })
            : Promise.resolve([]),
          comboIds.length
            ? tx.combo.findMany({
              where: { id: { in: comboIds }, isActive: true },
              select: { id: true, duration: true, items: { select: { serviceId: true } } },
            })
            : Promise.resolve([]),
        ]);
        if (!currentVenue?.isActive || currentServices.length !== serviceIds.length || currentCombos.length !== comboIds.length) {
          throw { status: 409, code: "BOOKING_AVAILABILITY_CHANGED", message: "Booking details changed while saving. Refresh availability and try again." };
        }
        const currentServiceDurations = new Map(currentServices.map((service) => [service.id, service.baseDuration]));
        const currentComboDurations = new Map(currentCombos.map((combo) => [combo.id, combo]));
        const currentDurationMinutes = Math.max(1, items.reduce((sum: number, item: any) => {
          const itemDuration = item.serviceId
            ? currentServiceDurations.get(item.serviceId) ?? 30
            : currentComboDurations.get(item.comboId)?.duration ?? 30;
          return sum + itemDuration * Number(item.quantity ?? 1);
        }, 0));
        const currentRequiredServiceIds = [
          ...serviceIds,
          ...currentCombos.flatMap((combo) => combo.items.map((item) => item.serviceId)),
        ];
        assertBookingWorkingHours(
          currentSalonVenue?.timings ?? currentVenue.timings,
          effectiveBranchId ? currentVenue.timings : undefined,
          effectiveBranchId,
          bookingDateValue,
          currentDurationMinutes,
        );
        if (staff) {
          if (!currentStaff?.isActive
            || (currentStaff.staffProfile && currentStaff.staffProfile.employmentStatus !== "ACTIVE")
            || !staffScheduleAllows(currentStaff, bookingDateValue, currentDurationMinutes, currentRequiredServiceIds)
            || !await staffHasAvailability(tx, currentStaff, bookingDateValue, currentDurationMinutes)) {
            throw { status: 409, code: "STAFF_UNAVAILABLE", message: "The selected staff member is no longer available at the requested time." };
          }
          staff = currentStaff;
        }
        const { customer } = await resolveSalonCustomer(
          tx,
          effectiveSalonId,
          customerInput ? { ...customerInput, mobile: customerInput.mobile ?? customerInput.phone } : {},
          customerId,
          { requestId, source: customerSource },
        );
        const finalCustomerId = customer.id;
        const duplicateBooking = await tx.booking.findFirst({
          where: {
            salonId: effectiveSalonId,
            branchId: effectiveBranchId,
            customerId: finalCustomerId,
            bookingDate: bookingDateValue,
            status: { notIn: [BookingStatus.CANCELLED, BookingStatus.NO_SHOW] },
          },
          select: { id: true },
        });
        if (duplicateBooking) {
          throw {
            status: 409,
            code: 'DUPLICATE_BOOKING_REQUEST',
            message: 'An active booking already exists for this customer at the selected date and time.',
          };
        }
        if (coupon) {
          const currentCoupon = await tx.coupon.findUnique({ where: { id: coupon.coupon.id }, select: { isActive: true, startAt: true, endAt: true, usageLimit: true, usagePerCustomer: true } });
          if (!currentCoupon || !currentCoupon.isActive || currentCoupon.startAt > new Date() || currentCoupon.endAt < new Date()) throw { status: 400, code: "COUPON_NOT_APPLICABLE", message: "Coupon is no longer applicable" };
          const [usage, customerUsage] = await Promise.all([tx.couponRedemption.count({ where: { couponId: coupon.coupon.id } }), tx.couponRedemption.count({ where: { couponId: coupon.coupon.id, customerId: finalCustomerId } })]);
          if (currentCoupon.usageLimit !== null && usage >= currentCoupon.usageLimit) throw { status: 400, code: "COUPON_USAGE_LIMIT", message: "Coupon usage limit reached" };
          if (currentCoupon.usagePerCustomer !== null && customerUsage >= currentCoupon.usagePerCustomer) throw { status: 400, code: "COUPON_CUSTOMER_LIMIT", message: "Coupon usage limit reached for this customer" };
        }
        const booking = await tx.booking.create({
          data: {
            salonId: effectiveSalonId,
            branchId: effectiveBranchId,
            customerId: finalCustomerId,
            staffId: staff?.id ?? null,
            gstConfigurationId: gstConfig.id,
            bookingDate: new Date(bookingDate),
            totalAmount,
            discount: discountPercent,
            discountAmount: gstCalculation.discountAmount,
            taxableAmount: gstCalculation.taxableAmount,
            cgstAmount: gstCalculation.cgstAmount,
            sgstAmount: gstCalculation.sgstAmount,
            igstAmount: gstCalculation.igstAmount,
            totalTaxAmount: gstCalculation.totalTaxAmount,
            finalAmount: gstCalculation.finalAmount,
            totalPaid: amountPaid,
            notes,
            couponId: coupon?.coupon?.id ?? null,
            status: BookingStatus.CONFIRMED,
            medium,
            bookingSource: medium === BookingMedium.APP
              ? BookingSource.APP
              : medium === BookingMedium.ONLINE ? BookingSource.WEB : null,
            services: {
              create: items.map((item: any) => ({
                serviceId: item.serviceId,
                comboId: item.comboId,
                name: item.name,
                price: Number(item.price),
                quantity: Number(item.quantity ?? 1),
              })),
            },
          },
        });

        if (amountPaid > 0) {
          await tx.payment.create({
            data: {
              bookingId: booking.id,
              amount: amountPaid,
              method: payment.method as PaymentMethod,
              paymentMode: payment.method === PaymentMethod.RAZORPAY ? BillingPaymentMode.ONLINE : BillingPaymentMode.MANUAL,
              status: PaymentStatus.COMPLETED,
              completedAt: new Date(),
              transactionId: payment.transactionId,
            },
          });
        }
        await recordEligibleBookingFinance(tx, booking.id);
        if (coupon) await tx.couponRedemption.create({ data: { couponId: coupon.coupon.id, customerId: finalCustomerId, bookingId: booking.id, amount: couponDiscount } });

        const createdBooking = await tx.booking.findUnique({
          where: { id: booking.id },
          include: {
            services: true,
            payments: true,
            staff: {
              select: {
                id: true,
                user: { select: { id: true, firstName: true, lastName: true } },
              },
            },
            customer: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
                phone: true,
                countryCode: true,
                gender: true,
                address: true,
              },
            },
            gstConfig: true,
            salon: { select: { id: true, name: true, owner: { select: { id: true, firstName: true, lastName: true } } } },
            branch: { select: { id: true, name: true, parentId: true } },
          },
        });
        if (!createdBooking) {
          throw { status: 500, code: 'BOOKING_RESPONSE_NOT_FOUND', message: 'Booking was saved but could not be loaded.' };
        }
        const completedPayments = createdBooking.payments
          .filter((record) => record.status === PaymentStatus.COMPLETED)
          .reduce((sum, record) => sum + Number(record.amount), 0);
        const paymentStatus = completedPayments >= createdBooking.finalAmount
          ? 'COMPLETED'
          : completedPayments > 0 ? 'PARTIALLY_PAID' : 'PENDING';
        return { ...createdBooking, paymentStatus };
      }, { isolationLevel: "Serializable" });
    } finally {
      await releaseLock(lockKey);
    }
  },

  async updateBooking(id: string, payload: any, actor?: BookingActor) {
    const rescheduledDate = payload.bookingDate !== undefined
      ? validateFutureBookingDate(payload.bookingDate)
      : undefined;
    const booking = await prisma.booking.findUnique({
      where: { id },
      include: {
        gstConfig: true,
        salon: { select: { id: true, ownerId: true, parentId: true } },
      },
    });
    if (!booking) throw { status: 404, message: "Booking not found" };

    if (actor) await assertBookingAccess(id, actor, 'update');

    const locationWasRequested = payload.vendorId !== undefined
      || payload.salonId !== undefined
      || payload.branchId !== undefined;
    const nextSalonId = payload.salonId ?? booking.salonId;
    const nextBranchId = payload.branchId !== undefined
      ? payload.branchId
      : payload.salonId && payload.salonId !== booking.salonId ? null : booking.branchId;
    const location = locationWasRequested
      ? await resolveBookingLocation(nextSalonId, nextBranchId, payload.vendorId, actor)
      : null;
    const branchModuleEnabled = location?.branchModuleEnabled ?? await isBranchModuleEnabled(booking.salon.ownerId);
    if (location || payload.items !== undefined) {
      const bookingItems: Array<{ serviceId?: string | null; comboId?: string | null }> = payload.items ?? await prisma.bookingService.findMany({
        where: { bookingId: id },
        select: { serviceId: true, comboId: true, name: true, price: true, quantity: true },
      });
      await validateBookingItemLocations(location?.salonId ?? booking.salonId, location?.branchId ?? booking.branchId, bookingItems.map(({ serviceId, comboId }) => ({
        serviceId: serviceId ?? undefined,
        comboId: comboId ?? undefined,
      })), branchModuleEnabled);
    }

    const requestedTotalAmount = payload.totalAmount === undefined ? undefined : Number(payload.totalAmount);
    const items = payload.items as Array<{ serviceId?: string; comboId?: string; name: string; price: number | string; quantity?: number }> | undefined;
    if (items?.some((item) => !item.name.trim()
      || !Number.isFinite(Number(item.price))
      || Number(item.price) < 0
      || !Number.isInteger(Number(item.quantity ?? 1))
      || Number(item.quantity ?? 1) < 1)) {
      throw { status: 400, code: 'INVALID_BOOKING_ITEM', message: 'Each booking service must include a name, valid price, and positive whole-number quantity.' };
    }
    const scheduleBranchId = location ? location.branchId : booking.branchId;
    if (rescheduledDate || location || items) {
      const scheduleItems = items ?? await prisma.bookingService.findMany({
        where: { bookingId: id },
        select: { serviceId: true, comboId: true, quantity: true },
      });
      const serviceIds = [...new Set(scheduleItems.map((item) => item.serviceId).filter(Boolean))] as string[];
      const comboIds = [...new Set(scheduleItems.map((item) => item.comboId).filter(Boolean))] as string[];
      const scheduleSalonId = location?.salonId ?? booking.salonId;
      const [serviceRows, comboRows, salonVenue, branchVenue] = await Promise.all([
        prisma.service.findMany({ where: { id: { in: serviceIds } }, select: { id: true, baseDuration: true } }),
        prisma.combo.findMany({ where: { id: { in: comboIds } }, select: { id: true, duration: true } }),
        prisma.salon.findUnique({ where: { id: scheduleSalonId }, select: { timings: true } }),
        scheduleBranchId
          ? prisma.salon.findUnique({ where: { id: scheduleBranchId }, select: { timings: true } })
          : Promise.resolve(null),
      ]);
      const durationByService = new Map(serviceRows.map((service) => [service.id, service.baseDuration]));
      const durationByCombo = new Map(comboRows.map((combo) => [combo.id, combo.duration]));
      const durationMinutes = Math.max(1, scheduleItems.reduce((sum, item) => {
        const duration = item.serviceId
          ? durationByService.get(item.serviceId) ?? 30
          : item.comboId
            ? durationByCombo.get(item.comboId) ?? 30
            : 30;
        return sum + duration * Number(item.quantity ?? 1);
      }, 0));
      assertBookingWorkingHours(
        salonVenue?.timings,
        branchVenue?.timings,
        scheduleBranchId,
        rescheduledDate ?? booking.bookingDate,
        durationMinutes,
      );
    }
    const itemsTotalAmount = items ? calculateBookingSubtotal(items) : undefined;
    const totalAmount = itemsTotalAmount ?? requestedTotalAmount;
    const discount = payload.discount === undefined ? undefined : Number(payload.discount);
    if (totalAmount !== undefined && (!Number.isFinite(totalAmount) || totalAmount < 0)) {
      throw { status: 400, code: 'INVALID_BOOKING_AMOUNT', message: 'Enter a valid non-negative booking amount.' };
    }
    if (discount !== undefined && (!Number.isFinite(discount) || discount < 0 || discount > 100)) {
      throw { status: 400, code: 'INVALID_BOOKING_DISCOUNT', message: 'Discount must be a number between 0 and 100.' };
    }
    let updateData: Record<string, any> = {};
    for (const field of ['status', 'bookingDate', 'staffId', 'notes'] as const) {
      if (payload[field] !== undefined) updateData[field] = payload[field];
    }
    if (rescheduledDate) updateData.bookingDate = rescheduledDate;
    if (totalAmount !== undefined) updateData.totalAmount = totalAmount;
    if (discount !== undefined) updateData.discount = discount;
    if (location) {
      updateData.salonId = location.salonId;
      updateData.branchId = location.branchId;
    }

    return prisma.$transaction(async (tx) => {
      const locationChanged = Boolean(location && (location.salonId !== booking.salonId || location.branchId !== booking.branchId));
      if (locationChanged) {
        const [payments, finance] = await Promise.all([
          tx.payment.count({ where: { bookingId: id } }),
          tx.bookingFinancialTransaction.findUnique({ where: { bookingId: id }, select: { id: true } }),
        ]);
        if (payments > 0 || finance) {
          throw { status: 409, code: 'BOOKING_UPDATE_NOT_ALLOWED', message: 'A booking with payment or financial records cannot be moved to another location.' };
        }
      }
      let gstConfig = booking.gstConfig;
      if (location && location.salonId !== booking.salonId) {
        gstConfig = await tx.gSTConfiguration.upsert({
          where: { salonId: location.salonId },
          create: {
            salonId: location.salonId,
            cgstRate: 9,
            sgstRate: 9,
            igstRate: 18,
            isActive: true,
          },
          update: {},
        });
        updateData.gstConfigurationId = gstConfig.id;
      } else if (!gstConfig && (totalAmount !== undefined || discount !== undefined)) {
        gstConfig = await tx.gSTConfiguration.upsert({
          where: { salonId: location?.salonId ?? booking.salonId },
          create: {
            salonId: location?.salonId ?? booking.salonId,
            cgstRate: 9,
            sgstRate: 9,
            igstRate: 18,
            isActive: true,
          },
          update: {},
        });
      }
      if (totalAmount !== undefined || discount !== undefined || locationChanged && location?.salonId !== booking.salonId) {
        const calculatedAmount = totalAmount ?? booking.totalAmount;
        const discountPercent = discount ?? booking.discount;
        const gstCalculation = gstService.applyGSTToBooking(
          calculatedAmount,
          discountPercent,
          gstConfig?.cgstRate ?? 9,
          gstConfig?.sgstRate ?? 9,
          gstConfig?.igstRate ?? 18,
          payload.taxType === 'IGST' || (payload.taxType === undefined && booking.igstAmount > 0) ? 'IGST' : 'CGST_SGST',
          Boolean(gstConfig?.isActive && gstConfig.gstin),
          gstConfig?.pricingMode === "INCLUSIVE" ? "INCLUSIVE" : "EXCLUSIVE",
          gstConfig?.gstin,
          gstConfig?.placeOfSupplyStateCode,
        );
        updateData = {
          ...updateData,
          totalAmount: calculatedAmount,
          discount: discountPercent,
          discountAmount: gstCalculation.discountAmount,
          taxableAmount: gstCalculation.taxableAmount,
          cgstAmount: gstCalculation.cgstAmount,
          sgstAmount: gstCalculation.sgstAmount,
          igstAmount: gstCalculation.igstAmount,
          totalTaxAmount: gstCalculation.totalTaxAmount,
          finalAmount: gstCalculation.finalAmount,
        };
        if (gstCalculation.finalAmount < Number(booking.totalPaid)) {
          throw { status: 409, code: 'BOOKING_AMOUNT_BELOW_PAID', message: 'The updated booking total cannot be less than the amount already paid.' };
        }
      }
      if (payload.staffId !== undefined || location) {
        const staffId = payload.staffId ?? booking.staffId;
        const rootSalonId = location?.salonId ?? booking.salonId;
        const branchSalonIds = branchModuleEnabled
          ? location?.branchId ?? booking.branchId ? [location?.branchId ?? booking.branchId!] : []
          : (await tx.salon.findMany({ where: { parentId: rootSalonId }, select: { id: true } })).map(({ id }) => id);
        const allowedSalonIds = [rootSalonId, ...branchSalonIds];
        if (staffId) {
          const staff = await tx.salonStaff.findUnique({ where: { id: staffId }, select: { salonId: true, isActive: true } });
          if (!staff || !staff.isActive || !allowedSalonIds.includes(staff.salonId)) {
            throw { status: 400, code: 'INVALID_BOOKING_STAFF_SCOPE', message: 'The selected Staff member is not active at this Salon or Branch.' };
          }
        }
      }
      if (items) {
        if (booking.status === BookingStatus.DONE) {
          await syncBookingInventoryConsumption(tx, id, false, actor?.userId, { discardDraft: true });
        }
        await tx.bookingService.deleteMany({ where: { bookingId: id } });
        await tx.bookingService.createMany({
          data: items.map((item) => ({
            bookingId: id,
            serviceId: item.serviceId ?? null,
            comboId: item.comboId ?? null,
            name: item.name.trim(),
            price: Number(item.price),
            quantity: Number(item.quantity ?? 1),
          })),
        });
      }
      const updated = await tx.booking.update({
        where: { id },
        data: updateData,
        include: {
          services: true,
          payments: true,
          gstConfig: true,
          salon: { select: { id: true, name: true, owner: { select: { id: true, firstName: true, lastName: true } } } },
          branch: { select: { id: true, name: true, parentId: true } },
        },
      });
      if (payload.status === BookingStatus.CANCELLED || payload.status === BookingStatus.NO_SHOW) await cancelBookingFinance(id, tx);
      if (payload.status === BookingStatus.DONE) await recordEligibleBookingFinance(tx, id);
      if (payload.status !== undefined || items !== undefined) {
        await syncBookingInventoryConsumption(
          tx,
          id,
          updated.status === BookingStatus.DONE,
          actor?.userId,
          { discardDraft: updated.status === BookingStatus.CANCELLED || updated.status === BookingStatus.NO_SHOW },
        );
      }
      return updated;
    });
  },

  async updateBookingServiceStatus(bookingId: string, bookingServiceId: string, status: "PENDING" | "COMPLETED" | "CANCELLED", actor?: BookingActor) {
    if (actor) await assertBookingAccess(bookingId, actor, "update");
    return prisma.$transaction(async (tx) => {
      const booking = await tx.booking.findUnique({
        where: { id: bookingId },
        select: { id: true, status: true, billingInvoice: { select: { status: true } } },
      });
      if (!booking) throw { status: 404, code: "BOOKING_NOT_FOUND", message: "Booking not found." };
      const item = await tx.bookingService.findFirst({
        where: { id: bookingServiceId, bookingId },
        select: { id: true, status: true },
      });
      if (!item) throw { status: 404, code: "BOOKING_SERVICE_NOT_FOUND", message: "Booking service not found." };
      if (item.status === "PENDING" && status === "COMPLETED" && booking.billingInvoice?.status !== "ISSUED") {
        throw { status: 409, code: "INVOICE_NOT_FINALIZED", message: "Issue the invoice before completing an additional service." };
      }
      if (booking.status === "CANCELLED" || booking.status === "NO_SHOW") {
        throw { status: 409, code: "BOOKING_NOT_ACTIVE", message: "Services cannot be changed on a cancelled or missed booking." };
      }
      await tx.bookingService.update({
        where: { id: item.id },
        data: { status, completedAt: status === "COMPLETED" ? new Date() : null },
      });
      await syncBookingInventoryConsumption(
        tx,
        bookingId,
        true,
        actor?.userId,
      );
      return tx.bookingService.findUnique({ where: { id: item.id } });
    });
  },

  async addPayment(bookingId: string, payload: any, actor?: BookingActor) {
    if (actor) await assertBookingAccess(bookingId, actor, 'add a payment to');
    const amount = Number(payload.amount);
    if (!Number.isFinite(amount) || amount <= 0) throw { status: 400, message: "Payment amount must be a valid positive number" };
    if (payload.method === PaymentMethod.RAZORPAY) {
      const booking = await prisma.booking.findUnique({ where: { id: bookingId }, select: { id: true, salonId: true, finalAmount: true, totalPaid: true } });
      if (!booking) throw { status: 404, message: "Booking not found" };
      if (amount > Number(booking.finalAmount) - Number(booking.totalPaid)) throw { status: 400, message: "Payment exceeds the booking balance" };
      const { client, config } = await createRazorpayClient();
      const order = await client.orders.create({ amount: Math.round(amount * 100), currency: "INR", receipt: `booking_${booking.id}`, notes: { bookingId, salonId: booking.salonId, environment: config.environment } });
      const payment = await prisma.payment.create({ data: { bookingId, amount, method: PaymentMethod.RAZORPAY, paymentMode: BillingPaymentMode.ONLINE, status: PaymentStatus.PENDING, transactionId: order.id } });
      return { payment, checkout: { keyId: config.keyId, orderId: order.id, amount: order.amount, currency: order.currency } };
    }
    return prisma.$transaction(async (tx) => {
      const booking = await tx.booking.findUnique({ where: { id: bookingId }, select: { finalAmount: true, totalPaid: true } });
      if (!booking) throw { status: 404, message: "Booking not found" };
      if (amount > Number(booking.finalAmount) - Number(booking.totalPaid)) throw { status: 400, message: "Payment exceeds the booking balance" };
      const payment = await tx.payment.create({
        data: {
          bookingId,
          amount,
          method: payload.method as PaymentMethod,
          paymentMode: BillingPaymentMode.MANUAL,
          status: PaymentStatus.COMPLETED,
          completedAt: new Date(),
          transactionId: payload.transactionId,
          confirmedById: actor?.userId,
        },
      });

      await tx.booking.update({
        where: { id: bookingId },
        data: {
          totalPaid: { increment: amount }
        }
      });

      await recordEligibleBookingFinance(tx, bookingId);
      return payment;
    });
  },

  async verifyRazorpayPayment(bookingId: string, payload: any, actor?: BookingActor) {
    if (actor) await assertBookingAccess(bookingId, actor, 'verify payment for');
    const { config } = await createRazorpayClient();
    const payment = await prisma.payment.findFirst({ where: { bookingId, transactionId: payload.razorpayOrderId, method: PaymentMethod.RAZORPAY } });
    if (!payment) throw { status: 404, message: "Booking payment transaction not found" };
    const expected = crypto.createHmac("sha256", config.keySecret).update(`${payload.razorpayOrderId}|${payload.razorpayPaymentId}`).digest("hex");
    const supplied = Buffer.from(payload.razorpaySignature);
    if (supplied.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(expected), supplied)) throw { status: 400, code: "PAYMENT_VERIFICATION_FAILED", message: "Payment signature verification failed" };
    return prisma.$transaction(async (tx) => {
      const claimed = await tx.payment.updateMany({ where: { id: payment.id, status: { not: PaymentStatus.COMPLETED } }, data: { status: PaymentStatus.COMPLETED, completedAt: new Date(), failureReason: null, transactionId: payload.razorpayPaymentId } });
      if (claimed.count) await tx.booking.update({ where: { id: bookingId }, data: { totalPaid: { increment: payment.amount } } });
      await recordEligibleBookingFinance(tx, bookingId);
      return tx.payment.findUnique({ where: { id: payment.id } });
    });
  },

  async cancelBooking(id: string, actorOrReason?: BookingActor | string, suppliedReason?: string) {
    const actor = typeof actorOrReason === "string" ? undefined : actorOrReason;
    const reason = typeof actorOrReason === "string" ? actorOrReason : suppliedReason;
    if (reason !== undefined && (reason.trim().length === 0 || reason.trim().length > 500)) {
      throw { status: 400, code: "INVALID_CANCELLATION_REASON", message: "Cancellation reason must contain 1 to 500 characters." };
    }
    if (actor) await assertBookingAccess(id, actor, 'cancel');
    return prisma.$transaction(async (tx) => {
      const current = await tx.booking.findUnique({ where: { id }, select: { notes: true } });
      if (!current) throw { status: 404, code: "BOOKING_NOT_FOUND", message: "Booking not found." };
      const reasonNote = reason?.trim()
        ? `Cancellation reason: ${reason.trim()}`
        : undefined;
      const notes = reasonNote
        ? [current.notes?.trim(), reasonNote].filter(Boolean).join("\n")
        : current.notes;
      const booking = await tx.booking.update({
        where: { id },
        data: { status: BookingStatus.CANCELLED, ...(reasonNote ? { notes } : {}) },
      });
      await cancelBookingFinance(id, tx);
      await syncBookingInventoryConsumption(tx, id, false, actor?.userId, { discardDraft: true });
      return {
        ...booking,
        cancellationReason: cancellationReasonFromNotes(booking.notes),
      };
    });
  },
};
