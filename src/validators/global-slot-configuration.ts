import { z } from "zod";

export const globalSlotConfigurationSchema = z.object({
  slotIntervalMinutes: z.union([z.literal(15), z.literal(30), z.literal(45), z.literal(60)]).optional(),
  bufferMinutes: z.number().int().min(0).max(180).optional(),
  maximumAdvanceBookingDays: z.number().int().min(1).max(365).optional(),
  reservationExpiryMinutes: z.number().int().min(1).max(1440).optional(),
  realtimeEnabled: z.boolean().optional(),
}).strict().refine((value) => Object.keys(value).length > 0, {
  message: "At least one global slot setting must be provided.",
});
