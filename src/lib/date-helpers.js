// IST Date & Range Helpers for ZippSalon Founder Dashboard
// Guarantees all time calculations are strictly in Indian Standard Time (+05:30)

const IST_TIMEZONE = "Asia/Kolkata";

/**
 * Extracts year, month (1-12), day, hour (0-23), minute, second in IST.
 */
export function getIstParts(d = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: IST_TIMEZONE,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
    hour12: false,
  }).formatToParts(d);

  const map = {};
  for (const p of parts) {
    map[p.type] = p.value;
  }

  let hour = parseInt(map.hour, 10);
  if (hour === 24) hour = 0;

  return {
    year: parseInt(map.year, 10),
    month: parseInt(map.month, 10),
    day: parseInt(map.day, 10),
    hour,
    minute: parseInt(map.minute, 10),
    second: parseInt(map.second, 10),
  };
}

export function pad2(n) {
  return String(n).padStart(2, "0");
}

/**
 * Creates a UTC Date representing a specific moment in IST (+05:30).
 */
export function istDate(y, m, d, h = 0, min = 0, s = 0, ms = 0) {
  const msStr = String(ms).padStart(3, "0");
  return new Date(
    `${y}-${pad2(m)}-${pad2(d)}T${pad2(h)}:${pad2(min)}:${pad2(s)}.${msStr}+05:30`
  );
}

/**
 * Formats a Date object as an ISO 8601 string with +05:30 offset.
 * Example: "2026-11-14T00:30:00.000+05:30"
 */
export function formatIstIso(d = new Date()) {
  const ist = getIstParts(d);
  const ms = String(d.getMilliseconds()).padStart(3, "0");
  return `${ist.year}-${pad2(ist.month)}-${pad2(ist.day)}T${pad2(ist.hour)}:${pad2(ist.minute)}:${pad2(ist.second)}.${ms}+05:30`;
}

/**
 * Computes exact start and end boundaries in IST for a given range:
 * - "today": today 00:00:00 to 23:59:59.999 IST
 * - "7d": last 7 full days ending today 23:59:59.999 IST
 * - "30d": last 30 full days ending today 23:59:59.999 IST
 * - "qtd": start of current calendar quarter to today 23:59:59.999 IST
 * 
 * Also provides prevStart and prevEnd for comparative delta calculations.
 */
export function istRange(range = "today", now = new Date()) {
  const ist = getIstParts(now);
  const todayStart = istDate(ist.year, ist.month, ist.day, 0, 0, 0, 0);
  const todayEnd = istDate(ist.year, ist.month, ist.day, 23, 59, 59, 999);

  let start;
  let end;
  let prevStart;
  let prevEnd;

  switch ((range || "").toLowerCase()) {
    case "7d": {
      end = todayEnd;
      start = new Date(todayStart.getTime() - 6 * 24 * 60 * 60 * 1000);
      prevEnd = new Date(start.getTime() - 1);
      prevStart = new Date(start.getTime() - 7 * 24 * 60 * 60 * 1000);
      break;
    }
    case "30d": {
      end = todayEnd;
      start = new Date(todayStart.getTime() - 29 * 24 * 60 * 60 * 1000);
      prevEnd = new Date(start.getTime() - 1);
      prevStart = new Date(start.getTime() - 30 * 24 * 60 * 60 * 1000);
      break;
    }
    case "qtd": {
      end = todayEnd;
      const qStartMonth = Math.floor((ist.month - 1) / 3) * 3 + 1;
      start = istDate(ist.year, qStartMonth, 1, 0, 0, 0, 0);

      const prevQMonth = qStartMonth - 3 <= 0 ? qStartMonth + 9 : qStartMonth - 3;
      const prevQYear = qStartMonth - 3 <= 0 ? ist.year - 1 : ist.year;
      prevStart = istDate(prevQYear, prevQMonth, 1, 0, 0, 0, 0);
      prevEnd = new Date(start.getTime() - 1);
      break;
    }
    case "all": {
      start = new Date(0);
      end = todayEnd;
      prevStart = new Date(0);
      prevEnd = new Date(0);
      break;
    }
    case "today":
    default: {
      start = todayStart;
      end = todayEnd;
      const yesterday = getIstParts(new Date(todayStart.getTime() - 12 * 60 * 60 * 1000));
      prevStart = istDate(yesterday.year, yesterday.month, yesterday.day, 0, 0, 0, 0);
      prevEnd = istDate(yesterday.year, yesterday.month, yesterday.day, 23, 59, 59, 999);
      break;
    }
  }

  return { start, end, prevStart, prevEnd };
}

/**
 * Returns month key in "YYYY-MM" format in IST.
 */
export function getMonthKey(d = new Date()) {
  const ist = getIstParts(d);
  return `${ist.year}-${pad2(ist.month)}`;
}

/**
 * Returns start and end Date for a given monthKey "YYYY-MM" in IST.
 */
export function getMonthRange(monthKey) {
  const [yearStr, monthStr] = monthKey.split("-");
  const year = parseInt(yearStr, 10);
  const month = parseInt(monthStr, 10);

  const start = istDate(year, month, 1, 0, 0, 0, 0);
  // Last day of month: day 0 of next month
  const nextMonth = month === 12 ? 1 : month + 1;
  const nextYear = month === 12 ? year + 1 : year;
  const nextStart = istDate(nextYear, nextMonth, 1, 0, 0, 0, 0);
  const end = new Date(nextStart.getTime() - 1);

  return { start, end };
}

/**
 * Returns a list of past N month keys in "YYYY-MM" format up to current month.
 */
export function getPastMonths(count = 6, now = new Date()) {
  const ist = getIstParts(now);
  const months = [];
  for (let i = count - 1; i >= 0; i--) {
    let m = ist.month - i;
    let y = ist.year;
    while (m <= 0) {
      m += 12;
      y -= 1;
    }
    months.push(`${y}-${pad2(m)}`);
  }
  return months;
}

/**
 * Safely converts Prisma Decimal or other numeric values to standard JS number.
 */
export function toPlainNumber(val) {
  if (val === null || val === undefined) return 0;
  if (typeof val === "object" && typeof val.toNumber === "function") {
    return val.toNumber();
  }
  const n = Number(val);
  return Number.isNaN(n) ? 0 : n;
}

