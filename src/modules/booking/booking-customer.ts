type CustomerNameSource = {
  id?: unknown;
  firstName?: unknown;
  lastName?: unknown;
  fullName?: unknown;
  name?: unknown;
  phone?: unknown;
  mobile?: unknown;
  countryCode?: unknown;
  email?: unknown;
  gender?: unknown;
} | null | undefined;

const nonEmptyString = (value: unknown) =>
  typeof value === "string" && value.trim() && !["null", "undefined"].includes(value.trim().toLowerCase())
    ? value.trim()
    : null;

const guestSource = (value: unknown): CustomerNameSource =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as CustomerNameSource
    : null;

export function bookingCustomerView(customer: CustomerNameSource, guestBooking?: unknown) {
  const guest = guestSource(guestBooking);
  const registeredFirstName = nonEmptyString(customer?.firstName);
  const registeredLastName = nonEmptyString(customer?.lastName);
  const guestFirstName = nonEmptyString(guest?.firstName);
  const guestLastName = nonEmptyString(guest?.lastName);
  const savedFullName = nonEmptyString(customer?.fullName) ?? nonEmptyString(customer?.name);
  const guestFullName = nonEmptyString(guest?.fullName) ?? nonEmptyString(guest?.name);
  const firstAndLast = [registeredFirstName, registeredLastName].filter(Boolean).join(" ");
  const guestFirstAndLast = [guestFirstName, guestLastName].filter(Boolean).join(" ");
  const name = firstAndLast || savedFullName || guestFirstAndLast || guestFullName;
  const phone = nonEmptyString(customer?.phone) ?? nonEmptyString(customer?.mobile) ?? nonEmptyString(guest?.phone) ?? nonEmptyString(guest?.mobile);
  const countryCode = nonEmptyString(customer?.countryCode) ?? nonEmptyString(guest?.countryCode);
  const email = nonEmptyString(customer?.email) ?? nonEmptyString(guest?.email);
  const gender = nonEmptyString(customer?.gender);

  if (!customer && !name && !phone && !countryCode && !email) return null;

  const fullNameParts = (savedFullName ?? guestFullName ?? "").split(/\s+/).filter(Boolean);
  const hasRegisteredName = Boolean(registeredFirstName || registeredLastName);
  const hasSavedFullName = Boolean(savedFullName);
  const firstName = hasRegisteredName
    ? registeredFirstName
    : hasSavedFullName
      ? fullNameParts[0] ?? null
      : guestFirstName ?? fullNameParts[0] ?? null;
  const lastName = hasRegisteredName
    ? registeredLastName
    : hasSavedFullName
      ? fullNameParts.length > 1 ? fullNameParts.slice(1).join(" ") : null
      : guestLastName ?? (fullNameParts.length > 1 ? fullNameParts.slice(1).join(" ") : null);

  return {
    id: nonEmptyString(customer?.id),
    name,
    fullName: name,
    firstName,
    lastName,
    phone,
    countryCode,
    email,
    gender,
  };
}
