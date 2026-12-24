import { normalizeStaffSchedule, optionalNumber, staffDateKey, staffRequestError } from "../../../../utils/staffSchedule";

export const toOptionalNumber = optionalNumber;
export const getHomeDateKey = staffDateKey;
export const getHomeErrorMessage = staffRequestError;

export function normalizeHomeProfile(profile) {
  if (!profile || typeof profile !== "object" || Array.isArray(profile)) throw new Error("Staff profile could not be read.");
  return {
    staffId: profile.staffId,
    name: profile.name?.trim() || [profile.firstName, profile.lastName].filter(Boolean).join(" ") || "Staff",
    designation: profile.designation || null, salon: profile.salon?.name || null,
    location: profile.salon?.city || profile.salon?.name || null, avatar: profile.avatar || null,
    rating: optionalNumber(profile.rating), reviewCount: optionalNumber(profile.totalReviews),
  };
}

export function normalizeHomeAppointments(response, dateKey) {
  const schedule = normalizeStaffSchedule(response);
  if (schedule.date !== dateKey) throw new Error("The server returned a different schedule date.");
  return schedule.slots.filter((slot) => slot.bookingId);
}

export function normalizeHomeDashboard(response) {
  if (!response?.attendance || !response.availability || !response.profile) throw new Error("Live attendance could not be read.");
  const attendance = response.attendance;
  return {
    attendance: {
      clockedInAt: attendance.checkInTime ? new Date(attendance.checkInTime) : null,
      clockedOutAt: attendance.checkOutTime ? new Date(attendance.checkOutTime) : null,
      workingDuration: attendance.workingDuration,
      canCheckOut: attendance.canCheckOut === true,
    },
    availabilityStatus: response.availability.status,
    shift: response.shift,
    branchId: response.profile.branchId,
    branchName: response.profile.branchName,
  };
}

export function normalizeHomeEarnings(earnings) {
  const commission = optionalNumber(earnings?.periods?.today?.commission);
  if (commission === null) throw new Error("Today's commission could not be read.");
  return { earnedToday: commission };
}

export function normalizeHomeNotifications(notifications) {
  if (!Array.isArray(notifications)) throw new Error("Notifications could not be read.");
  return notifications.map((notification) => ({
    id: notification.id, title: notification.title || "Salon update", message: notification.message || "",
    time: notification.time || "", isRead: notification.isRead === true,
  }));
}
