export const BRANCH_WEEKDAYS = [
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
  "SUNDAY",
] as const;

export type BranchWeekday = typeof BRANCH_WEEKDAYS[number];

export type BranchWorkingHour = {
  dayOfWeek: BranchWeekday;
  isOpen: boolean;
  openTime: string | null;
  closeTime: string | null;
};

export type WorkingHoursViolation =
  | "SALON_CLOSED"
  | "BOOKING_OUTSIDE_SALON_HOURS"
  | "WORKING_HOURS_NOT_CONFIGURED";

const weekdayAliases: Record<string, BranchWeekday> = {
  MON: "MONDAY",
  TUE: "TUESDAY",
  WED: "WEDNESDAY",
  THU: "THURSDAY",
  FRI: "FRIDAY",
  SAT: "SATURDAY",
  SUN: "SUNDAY",
};

export function normalizeBranchWeekday(value: unknown): BranchWeekday | undefined {
  if (typeof value !== "string") return undefined;
  const day = value.trim().toUpperCase();
  if ((BRANCH_WEEKDAYS as readonly string[]).includes(day)) return day as BranchWeekday;
  return weekdayAliases[day];
}

export function normalizeWorkingTime(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const time = value.trim();
  const twentyFourHour = time.match(/^([01]\d|2[0-3]):([0-5]\d)(?::00)?$/);
  if (twentyFourHour) return `${twentyFourHour[1]}:${twentyFourHour[2]}`;

  const twelveHour = time.match(/^(0?[1-9]|1[0-2])(?::([0-5]\d))?\s*([AP]M)$/i);
  if (!twelveHour) return undefined;
  const hour = Number(twelveHour[1]) % 12 + (twelveHour[3].toUpperCase() === "PM" ? 12 : 0);
  return `${String(hour).padStart(2, "0")}:${twelveHour[2] ?? "00"}`;
}

export const DEFAULT_BRANCH_WORKING_HOURS: readonly BranchWorkingHour[] = BRANCH_WEEKDAYS.map((dayOfWeek) => ({
  dayOfWeek,
  isOpen: true,
  openTime: "09:00",
  closeTime: "20:00",
}));

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function hasConfiguredWorkingHours(value: unknown): boolean {
  return (isRecord(value) || Array.isArray(value)) && Object.keys(value).length > 0;
}

function getZonedParts(date: Date, timeZone: string): Record<string, string> {
  try {
    return Object.fromEntries(
      new Intl.DateTimeFormat("en-US", {
        timeZone,
        weekday: "long",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      }).formatToParts(date).map(({ type, value }) => [type, value]),
    );
  } catch {
    throw {
      status: 400,
      code: "INVALID_TIMEZONE",
      message: "Unable to determine the branch's local booking time.",
    };
  }
}

function assertDateOnly(value: string) {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) {
    throw { status: 400, code: "INVALID_BOOKING_DATE", message: "Date must use YYYY-MM-DD." };
  }
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw { status: 400, code: "INVALID_BOOKING_DATE", message: "Date must use a valid YYYY-MM-DD date." };
  }
  return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
}

export function localDateTimeToUtc(date: string, time: string, timeZone: string): Date {
  const { year, month, day } = assertDateOnly(date);
  const match = time.match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  if (!match) {
    throw { status: 400, code: "INVALID_BOOKING_TIME", message: "Time must use 24-hour HH:mm format." };
  }
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  const targetLocalTime = Date.UTC(year, month - 1, day, hour, minute);
  let candidate = targetLocalTime;

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const parts = getZonedParts(new Date(candidate), timeZone);
    const representedLocalTime = Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour),
      Number(parts.minute),
    );
    const difference = targetLocalTime - representedLocalTime;
    if (difference === 0) return new Date(candidate);
    candidate += difference;
  }

  throw {
    status: 400,
    code: "INVALID_BOOKING_TIME",
    message: "The selected local time does not exist in the branch timezone.",
  };
}

export function getLocalDateBounds(date: string, timeZone: string) {
  const { year, month, day } = assertDateOnly(date);
  const start = localDateTimeToUtc(date, "00:00", timeZone);
  const nextDate = new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);
  const end = localDateTimeToUtc(nextDate, "00:00", timeZone);
  return { start, end };
}

export function getLocalWeekday(date: string, timeZone: string): BranchWeekday {
  const localNoon = localDateTimeToUtc(date, "12:00", timeZone);
  const weekday = normalizeBranchWeekday(getZonedParts(localNoon, timeZone).weekday);
  if (!weekday) {
    throw { status: 400, code: "INVALID_BOOKING_DATE", message: "Unable to determine the selected date's weekday." };
  }
  return weekday;
}

export function getLocalDateTimeParts(date: Date, timeZone: string) {
  const parts = getZonedParts(date, timeZone);
  const weekday = normalizeBranchWeekday(parts.weekday);
  if (!weekday) {
    throw { status: 400, code: "INVALID_BOOKING_DATE", message: "Unable to determine the booking's local weekday." };
  }
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    weekday,
    time: `${parts.hour}:${parts.minute}`,
  };
}

export function getWorkingHoursForDay(
  timings: unknown,
  dayOfWeek: BranchWeekday,
  branchSchedule = false,
): BranchWorkingHour | undefined {
  if ((!isRecord(timings) && !Array.isArray(timings)) || !Object.keys(timings).length) return undefined;
  const entries = Array.isArray(timings)
    ? timings.filter(isRecord).map((entry) => [entry.dayOfWeek ?? entry.day, entry] as const)
    : Object.entries(timings);
  const matchingEntries = entries.filter(([day]) => normalizeBranchWeekday(day) === dayOfWeek);
  const preferredDay = branchSchedule
    ? dayOfWeek.toLowerCase()
    : `${dayOfWeek[0]}${dayOfWeek.slice(1).toLowerCase()}`;
  const rawHours = matchingEntries.find(([day]) => day === preferredDay)?.[1]
    ?? matchingEntries[matchingEntries.length - 1]?.[1];
  if (!isRecord(rawHours)) return undefined;
  const isOpen = rawHours.isOpen !== false && rawHours.isOpen !== "false";
  if (!isOpen) return { dayOfWeek, isOpen, openTime: null, closeTime: null };
  const openTime = normalizeWorkingTime(rawHours.openTime ?? rawHours.open);
  const closeTime = normalizeWorkingTime(rawHours.closeTime ?? rawHours.close);
  if (!openTime || !closeTime || closeTime <= openTime) return undefined;
  return { dayOfWeek, isOpen, openTime, closeTime };
}

export function hasWorkingHoursEntry(timings: unknown, dayOfWeek: BranchWeekday): boolean {
  if ((!isRecord(timings) && !Array.isArray(timings)) || !Object.keys(timings).length) return false;
  const entries = Array.isArray(timings)
    ? timings.filter(isRecord).map((entry) => entry.dayOfWeek ?? entry.day)
    : Object.keys(timings);
  return entries.some((day) => normalizeBranchWeekday(day) === dayOfWeek);
}

export function getApplicableWorkingHoursForDay(
  salonTimings: unknown,
  branchTimings: unknown,
  dayOfWeek: BranchWeekday,
): BranchWorkingHour | undefined {
  if (hasWorkingHoursEntry(branchTimings, dayOfWeek)) {
    return getWorkingHoursForDay(branchTimings, dayOfWeek, true);
  }
  return getWorkingHoursForDay(salonTimings, dayOfWeek);
}

export function getWorkingHoursViolation(
  workingHours: BranchWorkingHour | undefined,
  bookingDate: Date,
  durationMinutes: number,
  timeZone: string,
): WorkingHoursViolation | null {
  if (!workingHours) return "WORKING_HOURS_NOT_CONFIGURED";
  if (!workingHours.isOpen) return "SALON_CLOSED";
  if (!workingHours.openTime || !workingHours.closeTime) return "WORKING_HOURS_NOT_CONFIGURED";

  const startParts = getZonedParts(bookingDate, timeZone);
  const endParts = getZonedParts(new Date(bookingDate.getTime() + durationMinutes * 60_000), timeZone);
  const startDate = `${startParts.year}-${startParts.month}-${startParts.day}`;
  const endDate = `${endParts.year}-${endParts.month}-${endParts.day}`;
  const startTime = `${startParts.hour}:${startParts.minute}`;
  const endTime = `${endParts.hour}:${endParts.minute}`;
  if (startDate !== endDate || startTime < workingHours.openTime || endTime > workingHours.closeTime) {
    return "BOOKING_OUTSIDE_SALON_HOURS";
  }
  return null;
}

function normalizeStoredDay(dayOfWeek: BranchWeekday, value: unknown): BranchWorkingHour {
  if (!isRecord(value)) {
    throw { status: 500, code: "INVALID_BRANCH_WORKING_HOURS", message: "Saved branch working hours are invalid." };
  }

  const isConfigured = ["isOpen", "open", "close", "openTime", "closeTime"]
    .some((key) => Object.prototype.hasOwnProperty.call(value, key));
  if (!isConfigured) {
    return DEFAULT_BRANCH_WORKING_HOURS.find((hours) => hours.dayOfWeek === dayOfWeek)!;
  }

  const rawIsOpen = value.isOpen;
  let isOpen: boolean;
  if (rawIsOpen === undefined) {
    isOpen = true;
  } else if (rawIsOpen === true || rawIsOpen === "true") {
    isOpen = true;
  } else if (rawIsOpen === false || rawIsOpen === "false") {
    isOpen = false;
  } else {
    throw { status: 500, code: "INVALID_BRANCH_WORKING_HOURS", message: "Saved branch working hours are invalid." };
  }

  const rawOpenTime = value.openTime ?? value.open;
  const rawCloseTime = value.closeTime ?? value.close;
  const openTime = rawOpenTime == null || rawOpenTime === "" ? null : normalizeWorkingTime(rawOpenTime);
  const closeTime = rawCloseTime == null || rawCloseTime === "" ? null : normalizeWorkingTime(rawCloseTime);
  if ((rawOpenTime != null && rawOpenTime !== "" && !openTime)
    || (rawCloseTime != null && rawCloseTime !== "" && !closeTime)) {
    throw { status: 500, code: "INVALID_BRANCH_WORKING_HOURS", message: "Saved branch working hours contain an invalid time." };
  }

  const defaultHours = DEFAULT_BRANCH_WORKING_HOURS.find((hours) => hours.dayOfWeek === dayOfWeek)!;
  return {
    dayOfWeek,
    isOpen,
    openTime: isOpen ? openTime ?? defaultHours.openTime : openTime ?? null,
    closeTime: isOpen ? closeTime ?? defaultHours.closeTime : closeTime ?? null,
  };
}

export function normalizeStoredBranchWorkingHours(value: unknown): BranchWorkingHour[] {
  const storedDays = new Map<BranchWeekday, unknown>();
  const entries = Array.isArray(value)
    ? value.map((entry) => {
      if (!isRecord(entry)) {
        throw { status: 500, code: "INVALID_BRANCH_WORKING_HOURS", message: "Saved branch working hours are invalid." };
      }
      return [entry.dayOfWeek ?? entry.day, entry] as const;
    })
    : isRecord(value)
      ? Object.entries(value)
      : [];

  for (const [rawDay, hours] of entries) {
    const day = normalizeBranchWeekday(rawDay);
    if (!day) continue;
    if (storedDays.has(day)) {
      throw { status: 500, code: "INVALID_BRANCH_WORKING_HOURS", message: "Saved branch working hours contain a duplicate weekday." };
    }
    storedDays.set(day, hours);
  }

  return BRANCH_WEEKDAYS.map((day) => {
    const hours = storedDays.get(day);
    return hours === undefined
      ? DEFAULT_BRANCH_WORKING_HOURS.find((defaultHours) => defaultHours.dayOfWeek === day)!
      : normalizeStoredDay(day, hours);
  });
}

export function toSalonTimings(workingHours: BranchWorkingHour[]) {
  return Object.fromEntries(workingHours.map(({ dayOfWeek, isOpen, openTime, closeTime }) => [
    dayOfWeek.toLowerCase(),
    { isOpen, open: openTime ?? null, close: closeTime ?? null },
  ]));
}

export function getBranchHoursViolation(
  timings: unknown,
  bookingDate: Date,
  durationMinutes: number,
  timeZone: string,
): WorkingHoursViolation | null {
  const startParts = getZonedParts(bookingDate, timeZone);
  const dayOfWeek = normalizeBranchWeekday(startParts.weekday);
  const workingHours = dayOfWeek ? getWorkingHoursForDay(timings, dayOfWeek, true) : undefined;
  return getWorkingHoursViolation(workingHours, bookingDate, durationMinutes, timeZone);
}

export function getSalonHoursViolation(
  timings: unknown,
  bookingDate: Date,
  durationMinutes: number,
  timeZone: string,
): WorkingHoursViolation | null {
  const startParts = getZonedParts(bookingDate, timeZone);
  const weekday = normalizeBranchWeekday(startParts.weekday);
  const workingHours = weekday ? getWorkingHoursForDay(timings, weekday) : undefined;
  return getWorkingHoursViolation(workingHours, bookingDate, durationMinutes, timeZone);
}
