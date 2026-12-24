import { getIndiaDate } from "../../shared/ownerFormat";

const SHORT_WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// Turns a date into "2026-12-15", the same format the backend uses.
function toDateKey(indiaDate) {
  const year = indiaDate.getUTCFullYear();
  const month = String(indiaDate.getUTCMonth() + 1).padStart(2, "0"); // months start at 0, so add 1
  const day = String(indiaDate.getUTCDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

// Builds one bar per day for the chart.
//
// The backend only sends days that had payments. A day with no payments
// really collected ₹0, so we add those days with amount 0 to get a full chart.
//
//   "week"  -> Monday until today
//   "month" -> the 1st of the month until today
//   "today" -> no chart (one bar is not useful), so we return an empty list
export function buildChartBars(revenueByDay, period) {
  if (period === "today") {
    return [];
  }

  // Step 1: make a quick lookup, e.g. { "2026-12-15": 1200, "2026-12-14": 800 }
  const amountByDate = {};
  revenueByDay.forEach((item) => {
    amountByDate[item.date] = item.amount;
  });

  // Step 2: walk backwards from today, one day at a time.
  const bars = [];

  for (let daysAgo = 0; daysAgo < 31; daysAgo++) {
    const day = getIndiaDate(daysAgo);
    const dateKey = toDateKey(day);

    const label = period === "week" ? SHORT_WEEKDAYS[day.getUTCDay()] : String(day.getUTCDate());

    // unshift adds to the START of the list, so the oldest day ends up first.
    bars.unshift({
      key: dateKey,
      label: label,
      amount: amountByDate[dateKey] ?? 0,
    });

    // Stop when we reach the start of the week or month.
    const isMonday = day.getUTCDay() === 1;
    const isFirstOfMonth = day.getUTCDate() === 1;

    if (period === "week" && isMonday) {
      break;
    }
    if (period === "month" && isFirstOfMonth) {
      break;
    }
  }

  return bars;
}
