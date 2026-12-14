import { BookingStatus } from "@prisma/client";
import { customerDiscoveryConfig } from "../../config/customer-discovery";
import { prisma } from "../database/prisma";
import logger from "../logger/logger";
import { publishBookingSlotChanged } from "./slot-socket";
import { getBookingAppointmentTimeFields } from "../../modules/booking/booking-time";
import { getLocalDateTimeParts } from "../../modules/salon/branch-working-hours";

const realtimeBookingStatuses = [
  BookingStatus.PENDING,
  BookingStatus.CONFIRMED,
  BookingStatus.CHECKED_IN,
  BookingStatus.IN_PROGRESS,
  BookingStatus.DONE,
  BookingStatus.CANCELLED,
  BookingStatus.NO_SHOW,
] as const;
type RealtimeBookingStatus = typeof realtimeBookingStatuses[number];

function isRealtimeBookingStatus(status: BookingStatus): status is RealtimeBookingStatus {
  return (realtimeBookingStatuses as readonly BookingStatus[]).includes(status);
}

export async function publishBookingSlotChange(bookingId: string): Promise<void> {
  try {
    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      select: {
        id: true,
        salonId: true,
        branchId: true,
        staffId: true,
        bookingDate: true,
        status: true,
        services: {
          where: { status: { not: "CANCELLED" } },
          select: {
            quantity: true,
            status: true,
            service: { select: { baseDuration: true } },
            combo: { select: { duration: true } },
          },
        },
      },
    });
    if (!booking?.staffId || !isRealtimeBookingStatus(booking.status)) return;

    const appointment = getBookingAppointmentTimeFields(booking);
    const start = getLocalDateTimeParts(booking.bookingDate, customerDiscoveryConfig.timeZone);
    const end = getLocalDateTimeParts(appointment.endTime, customerDiscoveryConfig.timeZone);
    const startTime = start.time;
    const endTime = end.time;
    publishBookingSlotChanged({
      bookingId: booking.id,
      salonId: booking.salonId,
      branchId: booking.branchId,
      staffId: booking.staffId,
      date: start.date,
      startAt: booking.bookingDate,
      endAt: appointment.endTime,
      startTime,
      endTime,
      status: booking.status,
    });
  } catch (error) {
    logger.error("slot_booking_event_publish_failed", {
      bookingId,
      message: error instanceof Error ? error.message : String(error),
    });
  }
}
