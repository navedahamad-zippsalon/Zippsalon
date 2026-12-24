export function isDateKey(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function addDays(dateKey, amount) {
  const date = new Date(`${dateKey}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}

export function weekDates(dateKey) {
  const date = new Date(`${dateKey}T12:00:00Z`);
  const monday = addDays(dateKey, -(date.getUTCDay() + 6) % 7);
  return Array.from({ length: 7 }, (_, index) => addDays(monday, index));
}

export function dateLabel(dateKey, options) {
  return new Date(`${dateKey}T12:00:00Z`).toLocaleDateString("en-IN", { ...options, timeZone: "UTC" });
}
