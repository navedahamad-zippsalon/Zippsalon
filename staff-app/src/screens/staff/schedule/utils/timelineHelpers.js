import { staffDateKey } from "../../../../utils/staffSchedule";

function labelMinutes(label) {
  const match = /^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i.exec(label || "");
  if (!match) return null;
  let hour = Number(match[1]);
  if (match[3]) hour = hour % 12 + (match[3].toUpperCase() === "PM" ? 12 : 0);
  return hour * 60 + Number(match[2]);
}

export function scheduleTimelineRows(schedule, filter, now) {
  const slots = schedule.slots.filter((slot) => {
    if (filter === "all") return true;
    if (filter === "upcoming") return slot.bookingId && ["CONFIRMED", "PENDING"].includes(slot.backendStatus);
    if (filter === "in-service") return slot.status === "IN_PROGRESS";
    return slot.status === "COMPLETED";
  });
  const rows = slots.map((slot) => ({ id: slot.slotId, kind: "slot", slot, minute: labelMinutes(slot.time) ?? 0 }));
  const shift = schedule.shift;
  if (filter === "all" && shift?.working && shift.breakStartTime && shift.breakEndTime) {
    const minute = labelMinutes(shift.breakStartTime);
    if (minute !== null) rows.push({ id: "scheduled-break", kind: "break", minute, time: shift.breakStartTime, endTime: shift.breakEndTime });
  }
  const nowTime = new Intl.DateTimeFormat("en-GB", { timeZone: schedule.timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now);
  const nowMinute = labelMinutes(nowTime);
  if (filter === "all" && shift?.working && nowMinute >= labelMinutes(shift.startTime) && nowMinute < labelMinutes(shift.endTime)) {
    const dateParts = staffDateKey(now, schedule.timezone);
    if (dateParts === schedule.date) rows.push({ id: "current-time", kind: "now", minute: nowMinute, time: nowTime });
  }
  return rows.sort((a, b) => a.minute - b.minute);
}
