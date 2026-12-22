import { z } from "zod";

const mobileSchema = z.string().trim().min(8, "Mobile number is required").max(20);
const genderSchema = z.preprocess(
  (value) => value === "" ? null : value,
  z.enum(["MALE", "FEMALE", "OTHER", "PREFER_NOT_TO_SAY"]).nullable(),
);

export const customerLookupSchema = z.object({
    mobile: mobileSchema,
    countryCode: z.string().trim().min(1).max(5).optional(),
    salonId: z.string().uuid(),
}).strict();

export const customerCreateInputSchema = z.object({
    salonId: z.string().uuid(),
    userId: z.string().uuid().optional(),
    firstName: z.string().trim().min(1).max(80).optional(),
    lastName: z.string().trim().max(80).optional(),
    mobile: mobileSchema.optional(),
    phone: mobileSchema.optional(),
    countryCode: z.string().trim().min(1).max(5).optional(),
    email: z.string().email().optional().or(z.literal("")),
    gender: genderSchema.optional(),
    address: z.string().trim().max(500).optional(),
}).passthrough().refine((data) => data.userId || data.mobile || data.phone, {
    message: "A customer mobile number or userId must be provided",
});

export const createCustomerSchema = z.object({
    userId: z.string().uuid().optional(),
    firstName: z.string().trim().min(1).max(80).optional(),
    lastName: z.string().trim().max(80).optional(),
    email: z.string().email().optional().or(z.literal("")),
    phone: mobileSchema.optional(),
    mobile: mobileSchema.optional(),
    countryCode: z.string().trim().min(1).max(5).optional(),
    gender: genderSchema.optional(),
    address: z.string().trim().max(500).optional(),
    newCustomer: z.object({
        firstName: z.string().trim().min(1).max(80).optional(),
        lastName: z.string().trim().max(80).optional(),
        email: z.string().email().optional().or(z.literal("")),
        phone: mobileSchema.optional(),
        mobile: mobileSchema.optional(),
        countryCode: z.string().trim().min(1).max(5).optional(),
        gender: genderSchema.optional(),
        address: z.string().trim().max(500).optional(),
    }).optional(),
}).refine(data => data.userId || data.phone || data.mobile || data.newCustomer?.phone || data.newCustomer?.mobile, {
    message: "A customer mobile number, userId, or newCustomer details must be provided",
}).passthrough();

export const customerSearchQuerySchema = z.object({
    query: z.string().min(1, "Search query is required"),
}).passthrough();
