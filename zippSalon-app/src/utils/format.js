/**
 * Formats a number to Indian currency format: 1240 -> ₹1,240, 124000 -> ₹1,24,000
 * Safely handles null, undefined, strings and NaN.
 */
export const money = (n) => {
  if (n === null || n === undefined || isNaN(Number(n))) {
    return "₹0";
  }
  const num = Number(n);
  // Whole rupees show no decimals (₹1,240). Anything else shows 2 (₹1,240.50).
  const decimals = Number.isInteger(num) ? 0 : 2;
  return "₹" + num.toLocaleString("en-IN", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: 2,
  });
};

export const formatMoney = money;

/**
 * Converts minutes to human readable text:
 * 45 -> "45 min"
 * 90 -> "1h 30m"
 * 120 -> "2h"
 */
export const minutesToText = (m) => {
  const min = Math.max(0, parseInt(m, 10) || 0);
  if (min === 0) return "0 min";
  if (min < 60) return `${min} min`;
  const hours = Math.floor(min / 60);
  const remaining = min % 60;
  return remaining > 0 ? `${hours}h ${remaining}m` : `${hours}h`;
};

/**
 * Formats a Date object or ISO string to friendly display:
 * "Today", "Tomorrow", or "Wed, 20 Nov"
 */
export const formatDate = (dateInput) => {
  if (!dateInput) return "";
  const d = new Date(dateInput);
  if (isNaN(d.getTime())) return "";

  const now = new Date();
  const isToday =
    d.getDate() === now.getDate() &&
    d.getMonth() === now.getMonth() &&
    d.getFullYear() === now.getFullYear();

  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const isTomorrow =
    d.getDate() === tomorrow.getDate() &&
    d.getMonth() === tomorrow.getMonth() &&
    d.getFullYear() === tomorrow.getFullYear();

  if (isToday) return "Today";
  if (isTomorrow) return "Tomorrow";

  return d.toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
};

/**
 * Formats time to 12-hour AM/PM string:
 * e.g., "10:30 AM"
 */
export const formatTime = (timeInput) => {
  if (!timeInput) return "";
  if (typeof timeInput === "string" && (timeInput.includes("AM") || timeInput.includes("PM"))) {
    return timeInput;
  }
  const d = new Date(timeInput);
  if (isNaN(d.getTime())) return String(timeInput);

  return d.toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
};

/**
 * Formats Indian phone number: 9876543210 -> +91 98765 43210
 */
export const formatPhone = (phone) => {
  if (!phone) return "";
  const cleaned = String(phone).replace(/\D/g, "");
  if (cleaned.length === 10) {
    return `+91 ${cleaned.slice(0, 5)} ${cleaned.slice(5)}`;
  }
  if (cleaned.length === 12 && cleaned.startsWith("91")) {
    return `+${cleaned.slice(0, 2)} ${cleaned.slice(2, 7)} ${cleaned.slice(7)}`;
  }
  return phone;
};

/**
 * Formats rating display: 4.8, 120 -> "4.8 (120)"
 */
export const formatRating = (rating, reviewCount) => {
  const r = parseFloat(rating) || 0;
  const ratingStr = r > 0 ? r.toFixed(1) : "New";
  if (reviewCount !== undefined && reviewCount !== null) {
    return `${ratingStr} (${reviewCount})`;
  }
  return ratingStr;
};

/**
 * Short counts for likes and views:
 * 950 -> "950", 1200 -> "1.2k", 2000 -> "2k", 1500000 -> "1.5M"
 */
export const compactNumber = (value) => {
  const n = Number(value) || 0;
  if (n >= 1000000) return `${(n / 1000000).toFixed(1).replace(".0", "")}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace(".0", "")}k`;
  return String(n);
};

/**
 * How long ago something happened:
 * "Just now", "5m", "3h", "2d", or a date like "12 Nov" after a week
 */
export const timeAgo = (dateInput) => {
  if (!dateInput) return "";
  const d = new Date(dateInput);
  if (isNaN(d.getTime())) return "";

  const seconds = Math.max(0, Math.floor((Date.now() - d.getTime()) / 1000));
  if (seconds < 60) return "Just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
};

/**
 * Safely truncates a long string with ellipses:
 */
export const truncate = (text, maxLength = 60) => {
  if (!text || typeof text !== "string") return "";
  if (text.length <= maxLength) return text;
  return text.slice(0, maxLength).trimEnd() + "…";
};
