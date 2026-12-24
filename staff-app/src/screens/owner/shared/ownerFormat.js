// Small helper functions that turn raw numbers and dates into nice text.

const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

// India time is always UTC + 5 hours 30 minutes (India has no daylight saving).
const INDIA_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

// Returns a Date that is moved forward by 5:30.
// IMPORTANT: read it only with the getUTC... functions
// (getUTCHours, getUTCDate, getUTCDay ...). Those then give India's clock.
// daysAgo = 0 means today, 1 means yesterday, and so on.
export function getIndiaDate(daysAgo = 0) {
  return new Date(Date.now() + INDIA_OFFSET_MS - daysAgo * ONE_DAY_MS);
}

// 4500 -> "₹4,500".  Missing value -> "—" (we never pretend a missing number is 0).
export function formatMoney(amount) {
  if (amount === null || amount === undefined) {
    return "—";
  }

  return "₹" + Math.round(amount).toLocaleString("en-IN");
}

// Short version for small spaces: 1500 -> "₹1.5K", 250000 -> "₹2.5L", 12000000 -> "₹1.2Cr".
export function formatShortMoney(amount) {
  if (amount === null || amount === undefined) {
    return "—";
  }

  if (amount >= 10000000) {
    return "₹" + (amount / 10000000).toFixed(1) + "Cr";
  }
  if (amount >= 100000) {
    return "₹" + (amount / 100000).toFixed(1) + "L";
  }
  if (amount >= 1000) {
    return "₹" + (amount / 1000).toFixed(1) + "K";
  }

  return formatMoney(amount);
}

// 12 -> "12".  Missing value -> "—".
export function formatCount(count) {
  if (count === null || count === undefined) {
    return "—";
  }

  return String(count);
}

// "Good morning", "Good afternoon" or "Good evening", using India time.
export function getGreeting() {
  const hour = getIndiaDate().getUTCHours();

  if (hour < 12) {
    return "Good morning";
  }
  if (hour < 17) {
    return "Good afternoon";
  }
  return "Good evening";
}

// Today's date as text, e.g. "Tuesday, 15 December".
export function getTodayLabel() {
  const today = getIndiaDate();

  return `${WEEKDAY_NAMES[today.getUTCDay()]}, ${today.getUTCDate()} ${MONTH_NAMES[today.getUTCMonth()]}`;
}

// "Rahul Sharma" -> "Rahul"
export function getFirstName(fullName) {
  if (!fullName || fullName.trim() === "") {
    return "";
  }

  return fullName.trim().split(" ")[0];
}
