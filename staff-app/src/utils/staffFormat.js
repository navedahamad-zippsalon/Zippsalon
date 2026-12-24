export function formatMoney(amount) {
  if (amount === null || amount === undefined || !Number.isFinite(Number(amount))) return "—";
  return `₹${Number(amount).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}
export function formatTime(date, timeZone = "Asia/Kolkata") {
  return date.toLocaleTimeString("en-IN", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
    hour12: true
  });
}
export function getInitials(name) {
  if (!name?.trim()) return "S";
  return name.trim().split(/\s+/).map(part => part[0]).slice(0, 2).join("").toUpperCase();
}
export function getGreeting(date, timeZone = "Asia/Kolkata") {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", hourCycle: "h23" }).format(date));
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}
