import { z } from "zod";
import { customerDiscoveryConfig } from "../config/customer-discovery";

const uuidList = z.string()
  .trim()
  .max(1000)
  .transform((value) => value ? [...new Set(value.split(",").map((id) => id.trim()).filter(Boolean))] : [])
  .pipe(z.array(z.string().uuid()).max(20));

const availabilityDateFields = {
  branchId: z.string().uuid().optional(),
  serviceIds: z.string().trim().min(1).max(1000),
  staffId: z.string().trim().min(1).optional(),
  date: z.string().date().optional(),
  appointmentDate: z.string().date().optional(),
};

const hasAvailabilityDate = (query: { date?: string; appointmentDate?: string }) =>
  Boolean(query.appointmentDate || query.date);

export const customerAvailabilityQuerySchema = z.object(availabilityDateFields)
  .passthrough()
  .refine(hasAvailabilityDate, { path: ["appointmentDate"], message: "date or appointmentDate is required" });

export const customerAvailabilityAliasQuerySchema = z.object({
  salonId: z.string().uuid(),
  ...availabilityDateFields,
})
  .passthrough()
  .refine(hasAvailabilityDate, { path: ["appointmentDate"], message: "date or appointmentDate is required" });

export const nearbySalonQuerySchema = z.object({
  latitude: z.coerce.number().finite().min(-90).max(90),
  longitude: z.coerce.number().finite().min(-180).max(180),
  radius: z.coerce.number().positive().max(customerDiscoveryConfig.maximumRadiusKm).default(customerDiscoveryConfig.initialRadiusKm),
  limit: z.coerce.number().int().min(1).max(customerDiscoveryConfig.maximumLimit).default(customerDiscoveryConfig.defaultLimit),
  cursor: z.string().min(1).max(4096).optional(),
  search: z.string().trim().max(120).optional(),
  city: z.string().trim().max(120).optional(),
  categoryId: z.string().uuid().optional(),
  category: z.string().trim().min(1).max(120).optional(),
  serviceIds: uuidList.optional().default([]),
  minRating: z.coerce.number().min(0).max(5).optional(),
  isOpen: z.enum(["true", "false"]).transform((value) => value === "true").optional(),
  sortBy: z.enum(["distance", "rating", "popularity"]).default("distance"),
  sortOrder: z.enum(["asc", "desc"]).default("asc"),
}).strict();

export const topRatedSalonQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  search: z.string().trim().max(120).optional().transform((value) => value || undefined),
  categoryId: z.string().uuid().optional(),
  category: z.string().trim().min(1).max(120).optional(),
  latitude: z.coerce.number().finite().min(-90).max(90).optional(),
  longitude: z.coerce.number().finite().min(-180).max(180).optional(),
}).strict();

export type NearbySalonQuery = z.infer<typeof nearbySalonQuerySchema>;
