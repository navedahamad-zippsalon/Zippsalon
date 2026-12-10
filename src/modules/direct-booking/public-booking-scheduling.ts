import { normalizeWorkingTime } from "../salon/branch-working-hours";
import { customerDiscoveryConfig } from "../../config/customer-discovery";

type PublicBookingStaff = {
  id: string;
  isActive?: boolean;
  availabilityStatus?: string;
  availabilityStatusBeforeBusy?: string | null;
  slotBlocks?: Array<{ startTime: string; endTime: string }>;
  attendances?: Array<{ status: string; checkOutTime: Date | null }>;
  attendance?: Array<{ status: string; checkOutTime: Date | null }>;
  staffProfile?: {
    employmentStatus?: string;
    serviceAssignments?: Array<{ serviceId: string }>;
    workingSchedule?: {
      isActive?: boolean;
      appointmentAvailability?: boolean;
      workingDays?: string[];
      weeklyOffDays?: string[];
      shiftStartTime?: string | null;
      shiftEndTime?: string | null;
      breakStartTime?: string | null;
      breakEndTime?: string | null;
      maximumDailyBookings?: number | null;
    } | null;
  } | null;
};

type PublicBookingConflict = {
  id?: string;
  staffId: string | null;
  status?: string;
  bookingDate: Date;
  services: Array<{
    quantity?: number;
    service?: { baseDuration?: number | null } | null;
    combo?: { duration?: number | null } | null;
  }>;
};

export type AvailableTimeSlot = { start: string; end: string };

export const STAFF_BOOKING_BLOCKING_STATUSES = ["CONFIRMED", "CHECKED_IN"] as const;

export function isStaffAvailabilityBlockingStatus(status: string | null | undefined) {
  return status === "CONFIRMED" || status === "CHECKED_IN";
}

function blocksStaffAvailability(status: string | null | undefined) {
  return status === undefined || isStaffAvailabilityBlockingStatus(status);
}

function countsTowardDailyLimit(status: string | null | undefined) {
  return status === undefined || (status !== "PENDING" && status !== "CANCELLED" && status !== "NO_SHOW");
}

export function hasStaffBookingConflict(
  staffId: string,
  start: Date,
  end: Date,
  bookings: PublicBookingConflict[],
  excludeBookingId?: string,
) {
  return bookings.some((booking) => {
    if ((excludeBookingId !== undefined && booking.id === excludeBookingId)
      || booking.staffId !== staffId
      || !blocksStaffAvailability(booking.status)) return false;
    const duration = booking.services.reduce(
      (sum, item) => sum + (item.service?.baseDuration ?? item.combo?.duration ?? customerDiscoveryConfig.bookingSlotIntervalMinutes) * (item.quantity ?? 1),
      0,
    );
    const bookingEnd = booking.bookingDate.getTime() + duration * 60_000;
    return start.getTime() < bookingEnd && end.getTime() > booking.bookingDate.getTime();
  });
}

export function generateWorkingTimeSlots(
  openingTime: string,
  closingTime: string,
  durationMinutes: number,
  intervalMinutes: number,
): AvailableTimeSlot[] {
  const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
  const openMinutes = toMinutes(openingTime);
  const closeMinutes = toMinutes(closingTime);
  if (!Number.isInteger(durationMinutes) || durationMinutes < 1
    || !Number.isInteger(intervalMinutes) || intervalMinutes < 1
    || closeMinutes <= openMinutes) return [];

  const slots: AvailableTimeSlot[] = [];
  for (let minutes = openMinutes; minutes + durationMinutes <= closeMinutes; minutes += intervalMinutes) {
    const endMinutes = minutes + durationMinutes;
    slots.push({
      start: `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`,
      end: `${String(Math.floor(endMinutes / 60)).padStart(2, "0")}:${String(endMinutes % 60).padStart(2, "0")}`,
    });
  }
  return slots;
}

export function findAvailablePublicStaff<T extends PublicBookingStaff>(
  candidates: T[],
  serviceIds: string[],
  weekday: string,
  start: Date,
  end: Date,
  bookings: PublicBookingConflict[],
  localStartTime: string,
  localEndTime: string,
  dayStart?: Date,
  dayEnd?: Date,
): T | undefined {
  const day = weekday.toUpperCase();
  return candidates.find((staff) => {
    if (staff.isActive === false
      || staff.availabilityStatus === "INACTIVE"
      || staff.availabilityStatus === "OFFLINE"
      || (staff.availabilityStatus === "BUSY"
        && ["INACTIVE", "OFFLINE"].includes(staff.availabilityStatusBeforeBusy ?? ""))) return false;
    const attendance = staff.attendances?.[0] ?? staff.attendance?.[0];
    if (attendance?.status === "ABSENT" || attendance?.checkOutTime) return false;
    if (staff.staffProfile && staff.staffProfile.employmentStatus !== undefined
      && staff.staffProfile.employmentStatus !== "ACTIVE") return false;
    const assignments = staff.staffProfile?.serviceAssignments?.map(({ serviceId }) => serviceId) ?? [];
    if (assignments.length && !serviceIds.every((serviceId) => assignments.includes(serviceId))) return false;

    const schedule = staff.staffProfile?.workingSchedule;
    if (schedule?.isActive === false || schedule?.appointmentAvailability === false) return false;
    if (schedule?.weeklyOffDays?.some((workingDay) => workingDay.toUpperCase() === day)) return false;
    if (schedule?.workingDays?.length
      && !schedule.workingDays.some((workingDay) => workingDay.toUpperCase() === day)) return false;
    const shiftStart = schedule?.shiftStartTime ? normalizeWorkingTime(schedule.shiftStartTime) : undefined;
    const shiftEnd = schedule?.shiftEndTime ? normalizeWorkingTime(schedule.shiftEndTime) : undefined;
    const breakStart = schedule?.breakStartTime ? normalizeWorkingTime(schedule.breakStartTime) : undefined;
    const breakEnd = schedule?.breakEndTime ? normalizeWorkingTime(schedule.breakEndTime) : undefined;
    if ((shiftStart && localStartTime < shiftStart) || (shiftEnd && localEndTime > shiftEnd)) return false;
    if (breakStart && breakEnd && localStartTime < breakEnd && localEndTime > breakStart) return false;
    if (staff.slotBlocks?.some((slot) => localStartTime < slot.endTime && localEndTime > slot.startTime)) return false;

    if (schedule?.maximumDailyBookings !== null && schedule?.maximumDailyBookings !== undefined
      && dayStart && dayEnd
      && bookings.filter((booking) => booking.staffId === staff.id
        && countsTowardDailyLimit(booking.status)
        && booking.bookingDate >= dayStart && booking.bookingDate < dayEnd).length >= schedule.maximumDailyBookings) {
      return false;
    }

    return !hasStaffBookingConflict(staff.id, start, end, bookings);
  });
}
