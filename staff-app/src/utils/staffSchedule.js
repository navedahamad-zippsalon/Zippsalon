import { formatTime } from "./staffFormat";

export function optionalNumber(value) {
  if (value === null || value === undefined || value === "" || typeof value === "boolean") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function staffDateKey(date = new Date(), timeZone = "Asia/Kolkata") {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const value = (type) => parts.find((part) => part.type === type).value;
  return `${value("year")}-${value("month")}-${value("day")}`;
}

export function bookingStatus(status) {
  const values = {
    PENDING: { status: "PENDING", label: "Pending", tone: "amber" },
    CONFIRMED: { status: "CONFIRMED", label: "Confirmed", tone: "blue" },
    CHECKED_IN: { status: "IN_PROGRESS", label: "In service", tone: "amber" },
    // The backend now sets IN_PROGRESS when a service is started.
    IN_PROGRESS: { status: "IN_PROGRESS", label: "In service", tone: "amber" },
    DONE: { status: "COMPLETED", label: "Completed", tone: "green" },
    CANCELLED: { status: "CANCELLED", label: "Cancelled", tone: "muted" },
    NO_SHOW: { status: "NO_SHOW", label: "No-show", tone: "muted" },
  };
  return values[status] || { status: "UNKNOWN", label: "Status unavailable", tone: "muted" };
}

export function normalizeStaffSlot(slot, timeZone) {
  const start = new Date(slot.startAt);
  const end = new Date(slot.endAt);
  if (!slot.slotId || Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) throw new Error("The schedule contains an invalid time slot.");
  return {
    id: slot.bookingId || slot.slotId, slotId: slot.slotId, bookingId: slot.bookingId || null,
    slotStatus: slot.slotStatus || slot.status, backendStatus: slot.bookingStatus,
    ...bookingStatus(slot.bookingStatus), bookingDate: start, startAt: start.toISOString(), endAt: end.toISOString(),
    time: formatTime(start, timeZone), endTime: formatTime(end, timeZone), duration: optionalNumber(slot.durationMinutes),
    customer: slot.customerName || "Customer", customerPhone: slot.customerPhone || null,
    service: slot.serviceName || "Service details unavailable", amount: optionalNumber(slot.bookingAmount ?? slot.serviceAmount),
    commission: optionalNumber(slot.staffCommission), paymentStatus: slot.paymentStatus || null, isEnabled: slot.isEnabled === true,
  };
}

export function normalizeStaffSchedule(response) {
  if (!response?.date || !Array.isArray(response.slots) || !response.summary || !response.availability) throw new Error("The server returned an incomplete daily schedule.");
  const timezone = response.timezone || "Asia/Kolkata";
  return {
    staffId: response.staffId, branchId: response.branchId, staffName: response.staffName, date: response.date,
    timezone, shift: response.shift || null, availability: response.availability,
    summary: { bookings: optionalNumber(response.summary.totalBookings), value: optionalNumber(response.summary.totalBookingValue), recordedCommission: optionalNumber(response.summary.staffEarnings) },
    slots: response.slots.map((slot) => normalizeStaffSlot(slot, timezone)).sort((a, b) => a.startAt.localeCompare(b.startAt)),
  };
}

export function staffRequestError(error) {
  if (error.response?.status === 401) return "Your session expired. Please sign in again.";
  return error.response?.data?.message || (error.code === "ECONNABORTED" ? "The request timed out. Please try again." : "Unable to load or save this information. Please try again.");
}

export function canStartStaffBooking(slot, attendance, date, timeZone) {
  return Boolean(slot?.backendStatus === "CONFIRMED" && date === staffDateKey(new Date(), timeZone) && attendance?.checkInTime && !attendance.checkOutTime);
}

export function canChangeStaffSlot(slot, schedule, now = new Date()) {
  return Boolean(slot && !slot.bookingId && ["OPEN", "BLOCKED"].includes(slot.slotStatus) && new Date(slot.startAt) > now && !schedule?.availability.checkOutTime);
}
