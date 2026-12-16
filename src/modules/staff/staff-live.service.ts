import { AttendanceStatus, BookingStatus, Prisma, StaffAvailabilityStatus } from "@prisma/client";
import { customerDiscoveryConfig } from "../../config/customer-discovery";
import { notificationService } from "../notification/notification.service";
import { hasSalonPermission } from "../../common/utils/permission.util";
import { prisma } from "../../infrastructure/database/prisma";
import { publishSlotAvailabilityUpdated, publishStaffStatusChanged } from "../../infrastructure/realtime/slot-socket";
import {
  getApplicableWorkingHoursForDay,
  getLocalDateBounds,
  getLocalDateTimeParts,
  getLocalWeekday,
  getWorkingHoursViolation,
  localDateTimeToUtc,
  normalizeWorkingTime,
} from "../salon/branch-working-hours";

type StaffActor = { userId: string; roles: string[] };
type ScheduleQuery = {
  date?: string;
  startDate?: string;
  endDate?: string;
  branchId?: string;
  staffId?: string;
};

const isAdmin = (roles: string[]) => roles.includes("ADMIN") || roles.includes("SUPER_ADMIN");
const isVendor = (roles: string[]) => roles.includes("VENDOR");
const dateOnly = (value: string) => new Date(`${value}T00:00:00.000Z`);
const datePattern = /^\d{4}-\d{2}-\d{2}$/;

function assertDate(value: string) {
  if (!datePattern.test(value) || Number.isNaN(dateOnly(value).getTime()) || dateOnly(value).toISOString().slice(0, 10) !== value) {
    throw { status: 400, code: "INVALID_SCHEDULE_DATE", message: "Dates must use a valid YYYY-MM-DD value." };
  }
}

function nextDate(value: string) {
  const date = dateOnly(value);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

function timeToMinutes(value: string) {
  const normalized = normalizeWorkingTime(value);
  if (!normalized) return undefined;
  const [hours, minutes] = normalized.split(":").map(Number);
  return hours * 60 + minutes;
}

function minutesToTime(value: number) {
  const hours = Math.floor(value / 60);
  const minutes = value % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

function distanceMeters(latitudeA: number, longitudeA: number, latitudeB: number, longitudeB: number) {
  const radians = (value: number) => value * Math.PI / 180;
  const earthRadius = 6371000;
  const dLat = radians(latitudeB - latitudeA);
  const dLon = radians(longitudeB - longitudeA);
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(radians(latitudeA)) * Math.cos(radians(latitudeB)) * Math.sin(dLon / 2) ** 2;
  return Math.round(earthRadius * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

function formatTime(value: string | null | undefined) {
  const minutes = value ? timeToMinutes(value) : undefined;
  if (minutes === undefined) return null;
  const hour = Math.floor(minutes / 60);
  return `${String(hour % 12 || 12).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
}

function slotIdFor(staffId: string, date: string, startTime: string, endTime: string) {
  const raw = Buffer.from(JSON.stringify({ staffId, date, startTime, endTime })).toString("base64")
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  return `open_${raw}`;
}

function slotKeyFromId(slotId: string) {
  if (!slotId.startsWith("open_")) {
    throw { status: 400, code: "INVALID_SLOT_ID", message: "Only generated open-slot IDs can be changed." };
  }
  try {
    const encoded = slotId.slice(5).replace(/-/g, "+").replace(/_/g, "/");
    const value = JSON.parse(Buffer.from(encoded, "base64").toString("utf8"));
    if (typeof value.staffId !== "string"
      || typeof value.date !== "string"
      || typeof value.startTime !== "string"
      || typeof value.endTime !== "string") throw new Error("Invalid slot data");
    assertDate(value.date);
    if (normalizeWorkingTime(value.startTime) !== value.startTime
      || normalizeWorkingTime(value.endTime) !== value.endTime) throw new Error("Invalid slot time");
    return value as { staffId: string; date: string; startTime: string; endTime: string };
  } catch {
    throw { status: 400, code: "INVALID_SLOT_ID", message: "The open-slot ID is invalid." };
  }
}

const staffInclude = {
  salon: { select: { id: true, name: true, ownerId: true, parentId: true, timings: true, address: { select: { latitude: true, longitude: true } }, attendanceGeofenceMeters: true, lateGraceMinutes: true, parent: { select: { ownerId: true, timings: true } } } },
  user: { select: { id: true, firstName: true, lastName: true } },
  staffProfile: {
    include: {
      workingSchedule: true,
      commissionConfig: true,
    },
  },
} satisfies Prisma.SalonStaffInclude;

type StaffRecord = Prisma.SalonStaffGetPayload<{ include: typeof staffInclude }>;
type StaffScheduleRecord = NonNullable<StaffRecord["staffProfile"]>["workingSchedule"];

async function resolveStaff(
  actor: StaffActor,
  staffId?: string,
  branchId?: string,
): Promise<StaffRecord> {
  const staff = staffId
    ? await prisma.salonStaff.findUnique({ where: { id: staffId }, include: staffInclude })
    : await prisma.salonStaff.findFirst({
      where: { userId: actor.userId, isActive: true, ...(branchId ? { salonId: branchId } : {}) },
      include: staffInclude,
      orderBy: { createdAt: "asc" },
    });
  if (!staff) throw { status: 404, code: "STAFF_NOT_FOUND", message: "Staff member was not found." };
  if (branchId && staff.salonId !== branchId) {
    throw { status: 403, code: "STAFF_BRANCH_ACCESS_DENIED", message: "Staff member does not belong to the selected branch." };
  }
  if (staff.userId !== actor.userId) {
    if (isAdmin(actor.roles)) return staff;
    if (!isVendor(actor.roles) || !await hasSalonPermission(staff.salonId, actor.userId, actor.roles)) {
      throw { status: 403, code: "STAFF_ACCESS_DENIED", message: "You may only access your own staff record or an authorized staff schedule." };
    }
    const ownerId = staff.salon.parent?.ownerId ?? staff.salon.ownerId;
    if (ownerId !== actor.userId) {
      throw { status: 404, code: "STAFF_NOT_FOUND", message: "Staff member was not found." };
    }
  }
  return staff;
}

function shiftForDate(schedule: StaffScheduleRecord | null | undefined, date: string) {
  const weekday = getLocalWeekday(date, customerDiscoveryConfig.timeZone);
  if (!schedule) return { weekday, working: false, weeklyOff: true, startTime: null, endTime: null, breakStartTime: null, breakEndTime: null };
  const workingDays = schedule.workingDays.map((day: string) => day.toUpperCase());
  const weeklyOffDays = schedule.weeklyOffDays.map((day: string) => day.toUpperCase());
  const weeklyOff = weeklyOffDays.includes(weekday)
    || (workingDays.length > 0 && !workingDays.includes(weekday));
  const startTime = schedule.shiftStartTime ? normalizeWorkingTime(schedule.shiftStartTime) : undefined;
  const endTime = schedule.shiftEndTime ? normalizeWorkingTime(schedule.shiftEndTime) : undefined;
  const working = schedule.isActive && !weeklyOff && Boolean(startTime && endTime && endTime > startTime);
  return {
    weekday,
    working,
    weeklyOff,
    startTime: working ? startTime! : null,
    endTime: working ? endTime! : null,
    breakStartTime: schedule.breakStartTime ? normalizeWorkingTime(schedule.breakStartTime) ?? null : null,
    breakEndTime: schedule.breakEndTime ? normalizeWorkingTime(schedule.breakEndTime) ?? null : null,
  };
}

async function lockStaff(tx: Prisma.TransactionClient, staffId: string) {
  await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "SalonStaff" WHERE "id" = ${staffId} FOR UPDATE`);
}

async function updateAvailability(
  tx: Prisma.TransactionClient,
  staff: Pick<StaffRecord, "id" | "availabilityStatus"> & { availabilityStatusBeforeBusy?: StaffAvailabilityStatus | null },
  status: StaffAvailabilityStatus,
  actorId?: string,
  previousStatusOverride?: StaffAvailabilityStatus,
) {
  const previousStatus = previousStatusOverride ?? staff.availabilityStatus;
  if (previousStatus === status && staff.availabilityStatus === status) return;
  const data = {
    availabilityStatus: status,
    availabilityUpdatedAt: new Date(),
    availabilityStatusBeforeBusy: status === StaffAvailabilityStatus.BUSY
      ? previousStatus === StaffAvailabilityStatus.BUSY ? staff.availabilityStatusBeforeBusy ?? StaffAvailabilityStatus.ACTIVE : previousStatus
      : null,
  };
  await tx.salonStaff.update({ where: { id: staff.id }, data });
  await tx.staffAvailabilityHistory.create({
    data: { staffId: staff.id, previousStatus, status, changedById: actorId },
  });
}

function localDateRange(date: string) {
  return getLocalDateBounds(date, customerDiscoveryConfig.timeZone);
}

function slotLocation(staff: Pick<StaffRecord, "id" | "salon">) {
  return {
    staffId: staff.id,
    salonId: staff.salon.parentId ?? staff.salon.id,
    branchId: staff.salon.parentId ? staff.salon.id : null,
  };
}

function dateList(startDate: string, endDate: string) {
  const result: string[] = [];
  for (let date = startDate; date <= endDate; date = nextDate(date)) result.push(date);
  return result;
}

function durationForBooking(booking: {
  services: Array<{
    quantity: number;
    service: { baseDuration: number } | null;
    combo: { duration: number } | null;
  }>;
}) {
  return booking.services.reduce(
    (sum, line) => sum + (line.service?.baseDuration ?? line.combo?.duration ?? customerDiscoveryConfig.bookingSlotIntervalMinutes) * line.quantity,
    0,
  );
}

function paymentStatusFor(totalPaid: number, finalAmount: number) {
  if (totalPaid >= finalAmount) return "COMPLETED";
  if (totalPaid > 0) return "PARTIALLY_PAID";
  return "PENDING";
}

export async function getStaffAvailabilityService(actor: StaffActor, query: { staffId?: string; branchId?: string } = {}) {
  const staff = await resolveStaff(actor, query.staffId, query.branchId);
  const today = getLocalDateTimeParts(new Date(), customerDiscoveryConfig.timeZone).date;
  const schedule = await getStaffScheduleViewService(actor, {
    date: today,
    branchId: staff.salonId,
    staffId: staff.id,
  });
  const attendance = await prisma.attendance.findUnique({
    where: { staffId_date: { staffId: staff.id, date: dateOnly(today) } },
  });
  const history = await prisma.staffAvailabilityHistory.findMany({
    where: { staffId: staff.id },
    orderBy: { effectiveFrom: "desc" },
    take: 20,
  });
  return {
    staffId: staff.id,
    branchId: staff.salonId,
    status: staff.availabilityStatus,
    updatedAt: staff.availabilityUpdatedAt,
    attendanceStatus: attendance?.status ?? null,
    attendance,
    shift: schedule.shift,
    currentService: schedule.slots.find((slot) => slot.status === "IN_SERVICE") ?? null,
    availableSlots: schedule.slots.filter((slot) => slot.status === "OPEN"),
    history,
  };
}

export async function setStaffAvailabilityService(
  actor: StaffActor,
  status: StaffAvailabilityStatus,
  query: { staffId?: string; branchId?: string } = {},
) {
  const staff = await resolveStaff(actor, query.staffId, query.branchId);
  if (!staff.isActive) throw { status: 409, code: "STAFF_INACTIVE", message: "Inactive staff cannot change booking availability." };
  const date = getLocalDateTimeParts(new Date(), customerDiscoveryConfig.timeZone).date;
  const attendanceDate = dateOnly(date);
  await prisma.$transaction(async (tx) => {
    await lockStaff(tx, staff.id);
    const [activeService, attendance, currentStaff] = await Promise.all([
      tx.booking.findFirst({
        where: { staffId: staff.id, status: { in: [BookingStatus.CHECKED_IN, BookingStatus.IN_PROGRESS] } },
        select: { id: true },
      }),
      tx.attendance.findUnique({
        where: { staffId_date: { staffId: staff.id, date: attendanceDate } },
        select: { checkInTime: true, checkOutTime: true },
      }),
      tx.salonStaff.findUnique({
        where: { id: staff.id },
        select: { id: true, availabilityStatus: true, availabilityStatusBeforeBusy: true },
      }),
    ]);
    if (staff.userId === actor.userId
      && (status === StaffAvailabilityStatus.ACTIVE || status === StaffAvailabilityStatus.INACTIVE)
      && (!attendance?.checkInTime || attendance.checkOutTime)) {
      throw { status: 409, code: "CLOCK_IN_REQUIRED", message: "Clock in is required before changing availability." };
    }
    if (activeService && status !== StaffAvailabilityStatus.BUSY) {
      throw { status: 409, code: "STAFF_SERVICE_IN_PROGRESS", message: "Availability cannot change while a service is in progress." };
    }
    if (!activeService && status === StaffAvailabilityStatus.BUSY) {
      throw { status: 409, code: "NO_ACTIVE_SERVICE", message: "BUSY availability requires an active service." };
    }
    if (status === StaffAvailabilityStatus.OFFLINE && attendance?.checkInTime && !attendance.checkOutTime) {
      throw { status: 409, code: "CHECKOUT_REQUIRED", message: "Use the check-out endpoint to end an active attendance session." };
    }
    if (!currentStaff) throw { status: 404, code: "STAFF_NOT_FOUND", message: "Staff member was not found." };
    await updateAvailability(tx, currentStaff, status, actor.userId);
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  const location = slotLocation(staff);
  publishStaffStatusChanged({ ...location, isActive: staff.isActive, availabilityStatus: status });
  publishSlotAvailabilityUpdated({ ...location, date, status });
  if (status === StaffAvailabilityStatus.INACTIVE) {
    const ownerId = staff.salon.parent?.ownerId ?? staff.salon.ownerId;
    await notificationService.notify([ownerId], {
      type: "STAFF_INACTIVE",
      title: "Staff member is inactive",
      titleKey: "notification.staff_inactive_title",
      body: `${staff.user.firstName} ${staff.user.lastName ?? ""}`.trim() + " is inactive — remaining slots today are hidden from booking.",
      bodyKey: "notification.staff_inactive_body",
      variables: { staff: `${staff.user.firstName} ${staff.user.lastName ?? ""}`.trim() },
      salonId: staff.salon.parentId ? staff.salon.parentId : staff.salon.id,
      data: { staffId: staff.id, date, status: "INACTIVE" },
    });
  }
  return getStaffAvailabilityService(actor, query);
}

export async function checkInStaffService(
  actor: StaffActor,
  branchId?: string,
  locationInput?: { latitude?: number; longitude?: number; accuracyMeters?: number },
) {
  const staff = await resolveStaff(actor, undefined, branchId);
  if (!staff.isActive || (staff.staffProfile && staff.staffProfile.employmentStatus !== "ACTIVE")) {
    throw { status: 409, code: "STAFF_INACTIVE", message: "Inactive staff cannot check in." };
  }
  const now = new Date();
  const date = getLocalDateTimeParts(now, customerDiscoveryConfig.timeZone).date;
  const shift = shiftForDate(staff.staffProfile?.workingSchedule, date);
  if (!shift.working || !shift.startTime || !shift.endTime) {
    throw shift.weeklyOff
      ? { status: 409, code: "WEEKLY_OFF", message: "Staff member has a weekly off today." }
      : { status: 409, code: "NO_ASSIGNED_SHIFT", message: "No active shift is assigned for today." };
  }
  const leave = await prisma.staffLeaveRequest.findFirst({
    where: {
      staffId: staff.id,
      status: "APPROVED",
      startDate: { lte: dateOnly(date) },
      endDate: { gte: dateOnly(date) },
    },
    select: { id: true },
  });
  if (leave) {
    throw { status: 409, code: "ON_LEAVE", message: "Staff member is on approved leave today." };
  }
  let distanceMetersValue: number | undefined;
  if (locationInput?.latitude !== undefined
    && locationInput.longitude !== undefined
    && staff.salon.address?.latitude !== null
    && staff.salon.address?.longitude !== null
    && staff.salon.address?.latitude !== undefined
    && staff.salon.address?.longitude !== undefined
    && staff.salon.attendanceGeofenceMeters !== null) {
    distanceMetersValue = distanceMeters(
      locationInput.latitude,
      locationInput.longitude,
      staff.salon.address.latitude,
      staff.salon.address.longitude,
    );
    const allowedDistance = staff.salon.attendanceGeofenceMeters + (locationInput.accuracyMeters ?? 0);
    if (distanceMetersValue > allowedDistance) {
      throw {
        status: 422,
        code: "OUTSIDE_SALON_GEOFENCE",
        message: "You are outside the salon geofence.",
        distanceMeters: distanceMetersValue,
      };
    }
  }
  const shiftStartMinutes = timeToMinutes(shift.startTime);
  const localParts = getLocalDateTimeParts(now, customerDiscoveryConfig.timeZone);
  const [hours, minutes] = localParts.time.split(":").map(Number);
  const currentMinutes = hours * 60 + minutes;
  const graceMinutes = staff.salon.lateGraceMinutes ?? 10;
  const lateByMinutes = shiftStartMinutes !== undefined
    ? Math.max(0, currentMinutes - shiftStartMinutes - graceMinutes)
    : 0;
  const isLate = lateByMinutes > 0;
  const attendanceDate = dateOnly(date);
  const result = await prisma.$transaction(async (tx) => {
    await lockStaff(tx, staff.id);
    const [existing, activeSession, currentStaff] = await Promise.all([
      tx.attendance.findUnique({ where: { staffId_date: { staffId: staff.id, date: attendanceDate } } }),
      tx.attendance.findFirst({
        where: { staffId: staff.id, checkInTime: { not: null }, checkOutTime: null },
        select: { id: true, date: true },
      }),
      tx.salonStaff.findUnique({
        where: { id: staff.id },
        select: { id: true, availabilityStatus: true, availabilityStatusBeforeBusy: true },
      }),
    ]);
    if (activeSession) {
      throw { status: 409, code: "ATTENDANCE_ALREADY_ACTIVE", message: "An active attendance session already exists." };
    }
    if (existing?.checkOutTime) {
      throw { status: 409, code: "ATTENDANCE_ALREADY_CLOSED", message: "Attendance for today has already been checked out." };
    }
    const attendance = await tx.attendance.upsert({
      where: { staffId_date: { staffId: staff.id, date: attendanceDate } },
      update: {
        status: AttendanceStatus.PRESENT,
        markedById: actor.userId,
        checkInTime: now,
        checkOutTime: null,
        totalWorkingMinutes: null,
        isLate,
        lateByMinutes: isLate ? lateByMinutes : null,
        checkInLatitude: locationInput?.latitude ?? null,
        checkInLongitude: locationInput?.longitude ?? null,
        checkInDistanceMeters: distanceMetersValue ?? null,
      },
      create: {
        staffId: staff.id,
        date: attendanceDate,
        status: AttendanceStatus.PRESENT,
        markedById: actor.userId,
        checkInTime: now,
        isLate,
        lateByMinutes: isLate ? lateByMinutes : null,
        checkInLatitude: locationInput?.latitude ?? null,
        checkInLongitude: locationInput?.longitude ?? null,
        checkInDistanceMeters: distanceMetersValue ?? null,
      },
    });
    const nextAvailability = staff.staffProfile?.workingSchedule?.appointmentAvailability === false
      ? StaffAvailabilityStatus.INACTIVE
      : currentStaff?.availabilityStatus === StaffAvailabilityStatus.INACTIVE
        ? StaffAvailabilityStatus.INACTIVE
        : StaffAvailabilityStatus.ACTIVE;
    if (!currentStaff) throw { status: 404, code: "STAFF_NOT_FOUND", message: "Staff member was not found." };
    await updateAvailability(tx, currentStaff, nextAvailability, actor.userId);
    return { attendance, availabilityStatus: nextAvailability };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  const location = slotLocation(staff);
  publishStaffStatusChanged({ ...location, isActive: staff.isActive, availabilityStatus: result.availabilityStatus });
  publishSlotAvailabilityUpdated({ ...location, date, status: result.availabilityStatus });
  const schedule = await getStaffScheduleViewService(actor, { date, branchId: staff.salonId });
  return {
    attendance: result.attendance,
    shift: { startTime: formatTime(shift.startTime), endTime: formatTime(shift.endTime), weeklyOff: shift.weeklyOff },
    availability: schedule.availability,
    todaySchedule: { summary: schedule.summary, slots: schedule.slots },
  };
}

export async function checkOutStaffService(actor: StaffActor, branchId?: string) {
  const staff = await resolveStaff(actor, undefined, branchId);
  const now = new Date();
  const date = getLocalDateTimeParts(now, customerDiscoveryConfig.timeZone).date;
  const dayEnd = localDateRange(nextDate(date)).start;
  const attendanceDate = dateOnly(date);
  const schedule = shiftForDate(staff.staffProfile?.workingSchedule, date);
  const result = await prisma.$transaction(async (tx) => {
    await lockStaff(tx, staff.id);
    const attendance = await tx.attendance.findUnique({
      where: { staffId_date: { staffId: staff.id, date: attendanceDate } },
    });
    if (!attendance?.checkInTime || attendance.checkOutTime) {
      throw { status: 409, code: "NO_ACTIVE_ATTENDANCE", message: "There is no active attendance session to check out." };
    }
    const [activeService, upcomingBooking] = await Promise.all([
      tx.booking.findFirst({
        where: { staffId: staff.id, status: { in: [BookingStatus.CHECKED_IN, BookingStatus.IN_PROGRESS] } },
        select: { id: true },
      }),
      tx.booking.findFirst({
        where: {
          staffId: staff.id,
          bookingDate: { gte: localDateRange(date).start, lt: dayEnd },
          status: { in: [BookingStatus.PENDING, BookingStatus.CONFIRMED, BookingStatus.CHECKED_IN, BookingStatus.IN_PROGRESS] },
        },
        select: { id: true },
      }),
    ]);
    if (activeService) {
      throw { status: 409, code: "SERVICE_IN_PROGRESS", message: "Complete the active service before checking out." };
    }
    if (upcomingBooking) {
      throw { status: 409, code: "UPCOMING_BOOKINGS_REMAIN", message: "Resolve remaining appointments before checking out; no bookings were changed." };
    }
    const totalWorkingMinutes = Math.max(0, Math.floor((now.getTime() - attendance.checkInTime.getTime()) / 60_000));
    const shiftStart = schedule.startTime ? timeToMinutes(schedule.startTime) : undefined;
    const shiftEnd = schedule.endTime ? timeToMinutes(schedule.endTime) : undefined;
    const scheduledMinutes = shiftStart !== undefined && shiftEnd !== undefined ? shiftEnd - shiftStart : 0;
    const status = scheduledMinutes > 0 && totalWorkingMinutes < scheduledMinutes / 2
      ? AttendanceStatus.HALF_DAY
      : AttendanceStatus.PRESENT;
    const updated = await tx.attendance.update({
      where: { id: attendance.id },
      data: { checkOutTime: now, totalWorkingMinutes, status, markedById: actor.userId },
    });
    const currentStaff = await tx.salonStaff.findUnique({
      where: { id: staff.id },
      select: { id: true, availabilityStatus: true, availabilityStatusBeforeBusy: true },
    });
    if (!currentStaff) throw { status: 404, code: "STAFF_NOT_FOUND", message: "Staff member was not found." };
    await updateAvailability(tx, currentStaff, StaffAvailabilityStatus.OFFLINE, actor.userId);
    return updated;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  const location = slotLocation(staff);
  publishStaffStatusChanged({ ...location, isActive: staff.isActive, availabilityStatus: StaffAvailabilityStatus.OFFLINE });
  publishSlotAvailabilityUpdated({ ...location, date, status: StaffAvailabilityStatus.OFFLINE });
  return { attendance: result, availabilityStatus: StaffAvailabilityStatus.OFFLINE };
}

export async function getStaffScheduleViewService(actor: StaffActor, query: ScheduleQuery = {}) {
  const staff = await resolveStaff(actor, query.staffId, query.branchId);
  const today = getLocalDateTimeParts(new Date(), customerDiscoveryConfig.timeZone).date;
  const startDate = query.date ?? query.startDate ?? today;
  const endDate = query.date ?? query.endDate ?? startDate;
  assertDate(startDate);
  assertDate(endDate);
  if (startDate > endDate) throw { status: 400, code: "INVALID_SCHEDULE_RANGE", message: "startDate must be on or before endDate." };
  const days = dateList(startDate, endDate);
  if (days.length > 31) throw { status: 400, code: "SCHEDULE_RANGE_TOO_LARGE", message: "Schedule ranges cannot exceed 31 days." };
  const rangeStart = localDateRange(startDate).start;
  const rangeEnd = localDateRange(nextDate(endDate)).start;
  const [bookings, blocks, attendances] = await Promise.all([
    prisma.booking.findMany({
      where: {
        staffId: staff.id,
        bookingDate: { gte: rangeStart, lt: rangeEnd },
        status: { in: [BookingStatus.CONFIRMED, BookingStatus.CHECKED_IN, BookingStatus.IN_PROGRESS, BookingStatus.DONE] },
      },
      include: {
        customer: { select: { firstName: true, lastName: true, phone: true, email: true } },
        services: {
          include: {
            service: { select: { baseDuration: true } },
            combo: { select: { duration: true } },
            staffCommissionTransaction: { select: { commissionAmount: true, payoutStatus: true } },
          },
        },
      },
      orderBy: { bookingDate: "asc" },
    }),
    prisma.staffSlotBlock.findMany({
      where: { staffId: staff.id, date: { gte: dateOnly(startDate), lte: dateOnly(endDate) } },
    }),
    prisma.attendance.findMany({
      where: { staffId: staff.id, date: { gte: dateOnly(startDate), lte: dateOnly(endDate) } },
    }),
  ]);
  const blockByDate = new Map<string, typeof blocks>();
  for (const block of blocks) {
    const key = block.date.toISOString().slice(0, 10);
    blockByDate.set(key, [...(blockByDate.get(key) ?? []), block]);
  }
  const attendanceByDate = new Map(attendances.map((item) => [item.date.toISOString().slice(0, 10), item]));
  const now = new Date();
  const slotInterval = customerDiscoveryConfig.bookingSlotIntervalMinutes;
  const daySchedules = days.map((date) => {
    const shift = shiftForDate(staff.staffProfile?.workingSchedule, date);
    const venueHours = getApplicableWorkingHoursForDay(
      staff.salon.parent?.timings ?? staff.salon.timings,
      staff.salon.parentId ? staff.salon.timings : undefined,
      shift.weekday,
    );
    const attendance = attendanceByDate.get(date) ?? null;
    const dayBookings = bookings.filter((booking) => getLocalDateTimeParts(booking.bookingDate, customerDiscoveryConfig.timeZone).date === date);
    const blockRows = blockByDate.get(date) ?? [];
    const occupied = dayBookings.map((booking) => {
      const start = getLocalDateTimeParts(booking.bookingDate, customerDiscoveryConfig.timeZone);
      const durationMinutes = durationForBooking(booking);
      const endAt = new Date(booking.bookingDate.getTime() + durationMinutes * 60_000);
      const end = getLocalDateTimeParts(endAt, customerDiscoveryConfig.timeZone);
      const serviceAmount = booking.services.reduce((sum, line) => sum + line.price * line.quantity, 0);
      const serviceCommission = booking.services.reduce(
        (sum, line) => sum + (line.staffCommissionTransaction?.payoutStatus === "REVERSED"
          ? 0
          : Number(line.staffCommissionTransaction?.commissionAmount ?? 0)),
        0,
      );
      return {
        startAt: booking.bookingDate,
        endAt,
        startTime: start.time,
        endTime: end.time,
        durationMinutes,
        booking,
        serviceAmount,
        serviceCommission,
      };
    });
    const slots: Array<Record<string, unknown>> = occupied.map((interval) => {
      const booking = interval.booking;
      const status = booking.status === BookingStatus.DONE
        ? "COMPLETED"
        : booking.status === BookingStatus.IN_PROGRESS
          ? "IN_SERVICE"
          : booking.status === BookingStatus.CHECKED_IN ? "CHECKED_IN" : "BOOKED";
      return {
        slotId: `booking_${booking.id}`,
        startAt: interval.startAt,
        endAt: interval.endAt,
        startTime: interval.startTime,
        endTime: interval.endTime,
        durationMinutes: interval.durationMinutes,
        slotStatus: status,
        status,
        bookingId: booking.id,
        customerName: `${booking.customer.firstName} ${booking.customer.lastName ?? ""}`.trim(),
        customerPhone: booking.customer.phone,
        serviceName: booking.services.map((service) => service.name).join(", "),
        serviceDuration: interval.durationMinutes,
        serviceAmount: interval.serviceAmount,
        bookingAmount: booking.finalAmount,
        bookingStatus: booking.status,
        paymentStatus: paymentStatusFor(booking.totalPaid, booking.finalAmount),
        staffCommission: interval.serviceCommission,
        isEnabled: true,
      };
    });
    const activeAvailability = staff.isActive
      && staff.staffProfile?.employmentStatus === "ACTIVE"
      && staff.availabilityStatus !== StaffAvailabilityStatus.INACTIVE
      && staff.availabilityStatus !== StaffAvailabilityStatus.OFFLINE
      && !(staff.availabilityStatus === StaffAvailabilityStatus.BUSY
        && (staff.availabilityStatusBeforeBusy === StaffAvailabilityStatus.INACTIVE
          || staff.availabilityStatusBeforeBusy === StaffAvailabilityStatus.OFFLINE))
      && attendance?.status !== AttendanceStatus.ABSENT
      && !attendance?.checkOutTime
      && staff.staffProfile?.workingSchedule?.appointmentAvailability !== false;
    const startMinutes = shift.startTime ? timeToMinutes(shift.startTime) : undefined;
    const endMinutes = shift.endTime ? timeToMinutes(shift.endTime) : undefined;
    if (shift.working && venueHours?.isOpen && activeAvailability
      && startMinutes !== undefined && endMinutes !== undefined && date >= today) {
      for (let minute = startMinutes; minute + slotInterval <= endMinutes; minute += slotInterval) {
        const startTime = minutesToTime(minute);
        const endTime = minutesToTime(minute + slotInterval);
        if (shift.breakStartTime && shift.breakEndTime
          && startTime < shift.breakEndTime && endTime > shift.breakStartTime) continue;
        const slotStart = localDateTimeToUtc(date, startTime, customerDiscoveryConfig.timeZone);
        const slotEnd = localDateTimeToUtc(date, endTime, customerDiscoveryConfig.timeZone);
        if (getWorkingHoursViolation(venueHours, slotStart, slotInterval, customerDiscoveryConfig.timeZone)) continue;
        if (date === today && slotStart < now) continue;
        if (occupied.some((interval) =>
          interval.booking.status !== BookingStatus.DONE
          && slotStart < new Date(interval.endAt.getTime() + customerDiscoveryConfig.bookingBufferMinutes * 60_000)
          && slotEnd > interval.startAt)) continue;
        const blocked = blockRows.some((block) => startTime < block.endTime && endTime > block.startTime);
        slots.push({
          slotId: slotIdFor(staff.id, date, startTime, endTime),
          startAt: slotStart,
          endAt: slotEnd,
          startTime,
          endTime,
          durationMinutes: slotInterval,
          slotStatus: blocked ? "BLOCKED" : "OPEN",
          status: blocked ? "BLOCKED" : "OPEN",
          bookingId: null,
          customerName: null,
          serviceName: null,
          serviceDuration: null,
          serviceAmount: null,
          bookingStatus: null,
          paymentStatus: null,
          staffCommission: 0,
          isEnabled: !blocked,
        });
      }
    }
    slots.sort((left, right) => String(left.startTime).localeCompare(String(right.startTime)));
    const staffEarnings = dayBookings.reduce(
      (sum, booking) => sum + booking.services.reduce((lineSum, line) => lineSum
        + (line.staffCommissionTransaction?.payoutStatus === "REVERSED"
          ? 0
          : Number(line.staffCommissionTransaction?.commissionAmount ?? 0)), 0),
      0,
    );
    return {
      date,
      shift: {
        startTime: formatTime(shift.startTime),
        endTime: formatTime(shift.endTime),
        weeklyOff: shift.weeklyOff,
        working: shift.working,
        breakStartTime: formatTime(shift.breakStartTime),
        breakEndTime: formatTime(shift.breakEndTime),
      },
      summary: {
        totalBookings: dayBookings.length,
        totalBookingValue: dayBookings.reduce((sum, booking) => sum + booking.finalAmount, 0),
        staffEarnings,
      },
      availability: {
        status: staff.availabilityStatus,
        attendanceStatus: attendance?.status ?? null,
        checkInTime: attendance?.checkInTime ?? null,
        checkOutTime: attendance?.checkOutTime ?? null,
        totalWorkingMinutes: attendance?.totalWorkingMinutes ?? null,
      },
      slots,
    };
  });
  const allBookings = bookings;
  const summary = {
    totalBookings: allBookings.length,
    totalBookingValue: allBookings.reduce((sum, booking) => sum + booking.finalAmount, 0),
    staffEarnings: daySchedules.reduce((sum, day) => sum + Number(day.summary.staffEarnings), 0),
  };
  const singleDay = daySchedules.length === 1 ? daySchedules[0] : undefined;
  return {
    staffId: staff.id,
    staffName: `${staff.user.firstName} ${staff.user.lastName ?? ""}`.trim(),
    branchId: staff.salonId,
    timezone: customerDiscoveryConfig.timeZone,
    date: singleDay?.date ?? null,
    shift: singleDay?.shift ?? null,
    summary,
    availability: singleDay?.availability ?? {
      status: staff.availabilityStatus,
      attendanceStatus: null,
      checkInTime: null,
      checkOutTime: null,
      totalWorkingMinutes: null,
    },
    slots: daySchedules.flatMap((day) => day.slots),
    days: daySchedules,
  };
}

export async function getStaffAvailabilitySlotsService(actor: StaffActor, query: ScheduleQuery) {
  if (!query.date) throw { status: 400, code: "SCHEDULE_DATE_REQUIRED", message: "A date is required to retrieve availability slots." };
  const schedule = await getStaffScheduleViewService(actor, query);
  return { staffId: schedule.staffId, branchId: schedule.branchId, date: schedule.date, timezone: schedule.timezone, slots: schedule.slots };
}

async function validateSlotTarget(staffId: string, date: string, startTime: string, endTime: string) {
  const staff = await prisma.salonStaff.findUnique({
    where: { id: staffId },
    include: staffInclude,
  });
  if (!staff) throw { status: 404, code: "STAFF_NOT_FOUND", message: "Staff member was not found." };
  const shift = shiftForDate(staff.staffProfile?.workingSchedule, date);
  const shiftStart = shift.startTime ? timeToMinutes(shift.startTime) : undefined;
  const shiftEnd = shift.endTime ? timeToMinutes(shift.endTime) : undefined;
  const start = timeToMinutes(startTime);
  const end = timeToMinutes(endTime);
  const bufferedEnd = end === undefined ? -1 : end + customerDiscoveryConfig.bookingBufferMinutes;
  if (!shift.working || shiftStart === undefined || shiftEnd === undefined
    || start === undefined || end === undefined
    || end - start !== customerDiscoveryConfig.bookingSlotIntervalMinutes
    || (start - shiftStart) % customerDiscoveryConfig.bookingSlotIntervalMinutes !== 0
    || start < shiftStart || bufferedEnd > shiftEnd
    || (shift.breakStartTime && shift.breakEndTime && startTime < shift.breakEndTime
      && minutesToTime(bufferedEnd) > shift.breakStartTime)) {
    throw { status: 409, code: "SLOT_OUTSIDE_WORKING_HOURS", message: "The slot is not within the staff member's configured working hours." };
  }
  return { staff, shift, start, end };
}

export async function updateStaffSlotService(
  actor: StaffActor,
  slotId: string,
  input: { isEnabled: boolean; reason?: string },
) {
  const key = slotKeyFromId(slotId);
  const staff = await resolveStaff(actor, key.staffId);
  if (!staff.isActive || (staff.staffProfile && staff.staffProfile.employmentStatus !== "ACTIVE")) {
    throw { status: 409, code: "STAFF_INACTIVE", message: "Inactive staff cannot change open slots." };
  }
  const today = getLocalDateTimeParts(new Date(), customerDiscoveryConfig.timeZone).date;
  if (key.date < today) throw { status: 409, code: "PAST_SLOT", message: "Past slots cannot be modified." };
  const { start } = await validateSlotTarget(key.staffId, key.date, key.startTime, key.endTime);
  if (key.date === today) {
    const localNow = getLocalDateTimeParts(new Date(), customerDiscoveryConfig.timeZone).time;
    if (key.startTime <= localNow) throw { status: 409, code: "PAST_SLOT", message: "Past time slots cannot be modified." };
  }
  const result = await prisma.$transaction(async (tx) => {
    await lockStaff(tx, staff.id);
    const attendance = await tx.attendance.findUnique({
      where: { staffId_date: { staffId: staff.id, date: dateOnly(key.date) } },
      select: { checkOutTime: true },
    });
    if (attendance?.checkOutTime) throw { status: 409, code: "SHIFT_ALREADY_CLOSED", message: "Slots cannot be changed after check-out." };
    const bookings = await tx.booking.findMany({
      where: {
        staffId: staff.id,
        bookingDate: { gte: localDateRange(key.date).start, lt: localDateRange(nextDate(key.date)).start },
        status: { in: [BookingStatus.CONFIRMED, BookingStatus.CHECKED_IN, BookingStatus.IN_PROGRESS] },
      },
      include: {
        services: { include: { service: { select: { baseDuration: true } }, combo: { select: { duration: true } } } },
      },
    });
    const slotStart = localDateTimeToUtc(key.date, key.startTime, customerDiscoveryConfig.timeZone);
    const slotEnd = localDateTimeToUtc(key.date, key.endTime, customerDiscoveryConfig.timeZone);
    const booked = bookings.some((booking) => {
      const duration = durationForBooking(booking) + customerDiscoveryConfig.bookingBufferMinutes;
      const bookingEnd = new Date(booking.bookingDate.getTime() + duration * 60_000);
      return slotStart < bookingEnd && slotEnd > booking.bookingDate;
    });
    if (!input.isEnabled && booked) {
      throw { status: 409, code: "SLOT_ALREADY_BOOKED", message: "A booked slot cannot be disabled." };
    }
    const where = {
      staffId_date_startTime_endTime: {
        staffId: staff.id,
        date: dateOnly(key.date),
        startTime: key.startTime,
        endTime: key.endTime,
      },
    };
    if (input.isEnabled) {
      await tx.staffSlotBlock.deleteMany({ where: { staffId: staff.id, date: dateOnly(key.date), startTime: key.startTime, endTime: key.endTime } });
      return { isEnabled: true, slotId };
    }
    const block = await tx.staffSlotBlock.upsert({
      where,
      create: {
        staffId: staff.id,
        date: dateOnly(key.date),
        startTime: key.startTime,
        endTime: key.endTime,
        reason: input.reason,
        createdById: actor.userId,
      },
      update: { reason: input.reason, createdById: actor.userId },
    });
    return { isEnabled: false, slotId, blockId: block.id };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  const location = slotLocation(staff);
  publishSlotAvailabilityUpdated({
    ...location,
    date: key.date,
    startTime: key.startTime,
    endTime: key.endTime,
    status: input.isEnabled ? "AVAILABLE" : "BUSY",
  });
  return { ...result, date: key.date, startTime: key.startTime, endTime: key.endTime };
}

export async function getStaffLiveDashboardService(actor: StaffActor, branchId?: string) {
  const staff = await resolveStaff(actor, undefined, branchId);
  const date = getLocalDateTimeParts(new Date(), customerDiscoveryConfig.timeZone).date;
  const schedule = await getStaffScheduleViewService(actor, { date, branchId: staff.salonId });
  const attendance = schedule.availability;
  const activeService = schedule.slots.find((slot) => slot.status === "IN_SERVICE") ?? null;
  const now = new Date();
  const checkInTime = attendance.checkInTime;
  const workingMinutes = attendance.checkOutTime
    ? Number(attendance.totalWorkingMinutes ?? 0)
    : checkInTime
      ? Math.max(0, Math.floor((now.getTime() - checkInTime.getTime()) / 60_000))
      : 0;
  const activeOrUpcoming = await prisma.booking.findFirst({
    where: {
      staffId: staff.id,
      bookingDate: { gte: localDateRange(date).start, lt: localDateRange(nextDate(date)).start },
      status: { in: [BookingStatus.PENDING, BookingStatus.CONFIRMED, BookingStatus.CHECKED_IN, BookingStatus.IN_PROGRESS] },
    },
    select: { id: true },
  });
  const canCheckOut = Boolean(checkInTime && !attendance.checkOutTime && !activeService && !activeOrUpcoming);
  const availabilityLabels: Record<string, string> = {
    ACTIVE: "Free - take bookings",
    INACTIVE: "Inactive - bookings paused",
    BUSY: "Busy - service in progress",
    OFFLINE: "Offline",
  };
  return {
    profile: {
      staffId: staff.id,
      userId: staff.userId,
      name: `${staff.user.firstName} ${staff.user.lastName ?? ""}`.trim(),
      designation: staff.staffProfile?.designation ?? staff.role,
      branchId: staff.salonId,
      branchName: staff.salon.name,
    },
    shift: schedule.shift,
    availability: { status: staff.availabilityStatus, label: availabilityLabels[staff.availabilityStatus] },
    attendance: {
      status: attendance.attendanceStatus,
      checkInTime,
      checkInTimeLabel: checkInTime
        ? new Intl.DateTimeFormat("en", { timeZone: customerDiscoveryConfig.timeZone, hour: "2-digit", minute: "2-digit" }).format(checkInTime)
        : null,
      checkOutTime: attendance.checkOutTime,
      workingDuration: `${Math.floor(workingMinutes / 60)}h ${workingMinutes % 60}m`,
      canCheckOut,
    },
    currentService: activeService,
    currentTimeSlot: activeService ? { startTime: activeService.startTime, endTime: activeService.endTime } : null,
    remainingSlots: schedule.slots.filter((slot) => slot.status === "OPEN"),
    todaySummary: schedule.summary,
  };
}
