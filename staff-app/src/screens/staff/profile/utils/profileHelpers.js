export const present = (value) => value !== null && value !== undefined && value !== "";

export function profileDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" });
}

export function dateInput(value) {
  return typeof value === "string" ? value.slice(0, 10) : "";
}

export function personalPayload(form) {
  const firstName = form.firstName.trim();
  if (!firstName) throw new Error("Enter your first name.");
  const payload = { firstName, lastName: form.lastName.trim() };
  if (form.gender) payload.gender = form.gender;
  const dob = form.dob.trim();
  if (dob) {
    const date = new Date(dob + "T00:00:00Z");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dob) || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== dob || date > new Date()) throw new Error("Enter a valid birth date in YYYY-MM-DD format that is not in the future.");
    payload.dob = dob;
  }
  return payload;
}

export function bankPayload(form, existing) {
  const payload = {};
  for (const field of ["accountHolderName", "bankName", "ifscCode", "accountType", "branchName", "upiId", "upiName"]) payload[field] = (form[field] || "").trim();
  if (payload.accountHolderName.length < 2 || payload.accountHolderName.length > 120) throw new Error("Enter an account holder name between 2 and 120 characters.");
  if (payload.bankName.length < 2 || payload.bankName.length > 120) throw new Error("Enter a bank name between 2 and 120 characters.");
  payload.ifscCode = payload.ifscCode.toUpperCase();
  if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(payload.ifscCode)) throw new Error("Enter a valid 11-character IFSC code.");
  if (!["SAVINGS", "CURRENT", "SALARY", "OTHER"].includes(payload.accountType)) throw new Error("Choose an account type.");
  const accountNumber = (form.accountNumber || "").trim();
  if (accountNumber || !existing) {
    if (!/^\d{8,20}$/.test(accountNumber)) throw new Error("Enter an account number with 8 to 20 digits.");
    payload.accountNumber = accountNumber;
  }
  payload.upiId = payload.upiId.toLowerCase() || null;
  if (payload.upiId && !/^[a-z0-9][a-z0-9._-]{1,254}@[a-z0-9][a-z0-9.-]{1,63}$/.test(payload.upiId)) throw new Error("Enter a valid UPI ID.");
  if (payload.branchName.length > 120 || payload.upiName.length > 120) throw new Error("Branch and UPI names must be 120 characters or fewer.");
  payload.branchName ||= null;
  payload.upiName ||= null;
  return payload;
}

export function normalizeProfile(value) {
  if (!value || !value.id || typeof value.name !== "string") throw new Error("The server returned an incomplete profile.");
  // Whitelist actual profile fields, excluding hardcoded social statistics.
  const profile = {};
  for (const key of ["id", "staffId", "name", "firstName", "lastName", "email", "phone", "countryCode", "gender", "dateOfBirth", "avatar", "designation", "status", "salon", "specializations", "experience", "commissionRate", "rating", "totalReviews", "availability", "workingHours", "breakHours", "bio"]) profile[key] = value[key];
  profile.stats = { totalPosts: value.stats?.totalPosts, totalLikes: value.stats?.totalLikes };
  return profile;
}
