import { customerDiscoveryConfig } from "../../config/customer-discovery";
import { getLocalDateTimeParts } from "../salon/branch-working-hours";

type BookingTimeService = {
  quantity?: number | null;
  status?: string | null;
  service?: { baseDuration?: number | null } | null;
  combo?: { duration?: number | null } | null;
};

type BookingTimeSource = {
  bookingDate: Date;
  services?: BookingTimeService[] | null;
};

export function getBookingAppointmentTimeFields(
  booking: BookingTimeSource,
  timeZone = customerDiscoveryConfig.timeZone,
) {
  const activeServices = (booking.services ?? []).filter((service) => service.status !== "CANCELLED");
  const durationMinutes = activeServices.reduce((total, item) => {
    const configuredDuration = item.service?.baseDuration ?? item.combo?.duration;
    const serviceDuration = typeof configuredDuration === "number" && configuredDuration > 0
      ? configuredDuration
      : customerDiscoveryConfig.bookingSlotIntervalMinutes;
    const quantity = typeof item.quantity === "number" && item.quantity > 0 ? item.quantity : 1;
    return total + serviceDuration * quantity;
  }, 0);

  return {
    appointmentDate: booking.bookingDate,
    appointmentLocalDate: getLocalDateTimeParts(booking.bookingDate, timeZone).date,
    appointmentTime: booking.bookingDate,
    startTime: booking.bookingDate,
    endTime: new Date(booking.bookingDate.getTime() + durationMinutes * 60_000),
    durationMinutes,
  };
}
