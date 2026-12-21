/**
 * Checks if a string is a valid 10-digit Indian mobile number
 * (Starts with 6, 7, 8, or 9)
 */
export const isPhone = (phone) => {
  if (!phone) return false;
  const cleaned = cleanPhone(phone);
  return /^[6-9]\d{9}$/.test(cleaned);
};

/**
 * Standard email format check
 */
export const isEmail = (email) => {
  if (!email) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
};

/**
 * Strips out country code (+91), dashes, spaces, and brackets
 * e.g., "+91 98765-43210" -> "9876543210"
 */
export const cleanPhone = (phone) => {
  if (!phone) return "";
  let p = String(phone).replace(/[^\d+]/g, "");
  if (p.startsWith("+91")) p = p.slice(3);
  else if (p.startsWith("91") && p.length === 12) p = p.slice(2);
  else if (p.startsWith("0") && p.length === 11) p = p.slice(1);
  return p.replace(/\D/g, "");
};

export const MIN_AGE = 16;

export const ageFrom = (dob) => {
  if (!dob) return 0;
  const diff = Date.now() - new Date(dob).getTime();
  return Math.floor(diff / (1000 * 60 * 60 * 24 * 365.25));
};

export const toISODate = (d) => (d ? new Date(d).toISOString().split("T")[0] : "");
