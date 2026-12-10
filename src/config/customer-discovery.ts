const defaultRadiusSteps = [5, 10, 15, 20, 30, 50, 75, 100];

const numberFromEnv = (name: string, fallback: number) => {
  const raw = process.env[name];
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) throw new Error(`${name} must be a positive number`);
  return value;
};

const maximumRadiusKm = numberFromEnv("CUSTOMER_NEARBY_MAX_RADIUS_KM", 100);
const initialRadiusKm = numberFromEnv("CUSTOMER_NEARBY_INITIAL_RADIUS_KM", 5);
const bookingSlotIntervalMinutes = Number(process.env.BOOKING_SLOT_INTERVAL_MINUTES ?? 30);
if (!Number.isInteger(bookingSlotIntervalMinutes) || bookingSlotIntervalMinutes < 1 || bookingSlotIntervalMinutes > 1440) {
  throw new Error("BOOKING_SLOT_INTERVAL_MINUTES must be an integer between 1 and 1440");
}
const configuredSteps = process.env.CUSTOMER_NEARBY_RADIUS_STEPS_KM
  ?.split(",")
  .map((step) => Number(step.trim()));
const radiusStepsKm = configuredSteps?.length
  ? configuredSteps
  : defaultRadiusSteps.filter((step) => step < maximumRadiusKm);

if (radiusStepsKm[radiusStepsKm.length - 1] !== maximumRadiusKm) radiusStepsKm.push(maximumRadiusKm);

if (maximumRadiusKm > 100
  || initialRadiusKm > maximumRadiusKm
  || !radiusStepsKm.every((step, index) => Number.isFinite(step)
    && step > 0
    && step <= maximumRadiusKm
    && (index === 0 || step > radiusStepsKm[index - 1]))
  || !radiusStepsKm.some((step) => step >= initialRadiusKm)) {
  throw new Error("Customer nearby radius configuration must be increasing, positive, and within the maximum radius");
}

export const customerDiscoveryConfig = {
  initialRadiusKm,
  radiusStepsKm: Object.freeze(radiusStepsKm),
  maximumRadiusKm,
  defaultLimit: 20,
  maximumLimit: 50,
  autoExpand: process.env.CUSTOMER_NEARBY_AUTO_EXPAND !== "false",
  timeZone: process.env.CUSTOMER_NEARBY_TIME_ZONE || "Asia/Kolkata",
  bookingSlotIntervalMinutes,
  bookingBufferMinutes: 0,
  maximumAdvanceBookingDays: 90,
  reservationExpiryMinutes: 15,
};

export function isWithinMaximumAdvanceBookingWindow(bookingDate: Date, now = Date.now()) {
  const maximumDate = now + customerDiscoveryConfig.maximumAdvanceBookingDays * 24 * 60 * 60_000;
  return bookingDate.getTime() <= maximumDate;
}
