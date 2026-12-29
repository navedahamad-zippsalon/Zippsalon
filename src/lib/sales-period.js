// Date helpers for the Founder Sales module.
// All "start of quarter / month" moments are worked out in OUR timezone
// (India, UTC+5:30), not in the server's timezone.

const configuredOffset = Number(process.env.APP_UTC_OFFSET_MINUTES || 330);
const OFFSET_MINUTES = Number.isFinite(configuredOffset) ? configuredOffset : 330;
const OFFSET_MS = OFFSET_MINUTES * 60 * 1000;

// Midnight of a given day in our timezone, as a real moment in time.
// month can be -3 or 14: Date.UTC rolls it into the right year for us.
const startOfLocalDate = (year, month, day = 1) =>
  new Date(Date.UTC(year, month, day) - OFFSET_MS);

// "2026-11" style text for a moment in time, in our timezone
export const monthKey = (date) => {
  const wall = new Date(date.getTime() + OFFSET_MS);
  return `${wall.getUTCFullYear()}-${String(wall.getUTCMonth() + 1).padStart(2, "0")}`;
};

// Periods use IST boundaries. "year" remains an alias for existing API callers.
export const getSalesPeriodRange = (period = "quarter", now = new Date()) => {
  const wall = new Date(now.getTime() + OFFSET_MS);
  const year = wall.getUTCFullYear();
  const month = wall.getUTCMonth();
  const quarterStartMonth = Math.floor(month / 3) * 3;

  switch (period) {
    case "month":
      return {
        period,
        start: startOfLocalDate(year, month),
        end: now,
      };
    case "quarter":
      return {
        period,
        start: startOfLocalDate(year, quarterStartMonth),
        end: now,
      };
    case "last-quarter":
      return {
        period,
        start: startOfLocalDate(year, quarterStartMonth - 3),
        end: startOfLocalDate(year, quarterStartMonth),
      };
    case "ytd":
    case "year":
      return {
        period,
        start: startOfLocalDate(year, 0),
        end: now,
      };
    default:
      return {
        error: "period must be month, quarter, last-quarter, ytd or year",
      };
  }
};

// The last N months, oldest first, ending with the current month.
// Example in Nov 2026 with months = 3:
//   labels = ["2026-09", "2026-10", "2026-11"]
//   start  = 1 Sep 2026 00:00 IST,  end = 1 Dec 2026 00:00 IST (not included)
export const getMonthWindow = (months = 6, now = new Date()) => {
  const wall = new Date(now.getTime() + OFFSET_MS);
  const year = wall.getUTCFullYear();
  const month = wall.getUTCMonth();

  const labels = [];
  for (let i = months - 1; i >= 0; i--) {
    const first = new Date(Date.UTC(year, month - i, 1));
    labels.push(
      `${first.getUTCFullYear()}-${String(first.getUTCMonth() + 1).padStart(2, "0")}`,
    );
  }

  return {
    labels,
    start: startOfLocalDate(year, month - (months - 1)),
    end: startOfLocalDate(year, month + 1),
  };
};
