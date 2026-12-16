import { z } from "zod";

export const directBookingLinkSchema = z.object({
  branchId: z.string().uuid().nullable().optional(),
  isActive: z.boolean().optional(),
  whatsappMessage: z.string().trim().max(1000).nullable().optional(),
}).passthrough();

export const directBookingAvailabilitySchema = z.object({
  branchId: z.string().uuid().optional(),
  serviceIds: z.string().trim().min(1),
  staffId: z.string().trim().optional(),
  date: z.string().date().optional(),
  appointmentDate: z.string().date().optional(),
}).passthrough().refine((value) => Boolean(value.appointmentDate || value.date), {
  path: ["appointmentDate"],
  message: "date or appointmentDate is required",
});

export const directBookingCheckCustomerSchema = z.object({
  mobile: z.string().trim().regex(/^[+]?[0-9\s()-]{7,20}$/),
  salonId: z.string().uuid(),
}).passthrough();

export const directBookingCreateSchema = z.object({
  slug: z.string().trim().min(3).max(100),
  branchId: z.string().uuid().nullable().optional(),
  customer: z.object({
    mobile: z.string().trim().regex(/^[+]?[0-9\s()-]{7,20}$/),
    firstName: z.string().trim().max(100).optional(),
    lastName: z.string().trim().max(100).optional(),
    gender: z.enum(["Male", "Female", "Other", "PreferNotToSay", "MALE", "FEMALE", "OTHER", "PREFER_NOT_TO_SAY"]).optional(),
    age: z.number().int().min(1).max(120).optional(),
    address: z.string().trim().max(500).optional(),
    customerType: z.enum(["new", "existing"]).optional(),
  }),
  services: z.array(z.object({ serviceId: z.string().uuid() })).min(1).max(50),
  staffId: z.string().trim().min(1).optional(),
  bookingDate: z.string().date(),
  startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  paymentMethod: z.enum(["pay_later", "pay_online"]),
  couponCode: z.string().trim().min(1).max(100).optional(),
  idempotencyKey: z.string().trim().min(8).max(100).optional(),
  source: z.enum(["DIRECT_LINK", "WHATSAPP"]).optional(),
}).passthrough();

export const directBookingVerifyPaymentSchema = z.object({
  bookingId: z.string().uuid(),
  razorpayOrderId: z.string().trim().min(1),
  razorpayPaymentId: z.string().trim().min(1),
  razorpaySignature: z.string().trim().min(1),
}).passthrough();
