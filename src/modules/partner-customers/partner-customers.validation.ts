import { z } from "zod";

export const partnerCustomersQuerySchema = z.object({
  salonId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  segment: z.enum(["all", "repeat", "new", "top"]).default("all"),
  search: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type PartnerCustomersQuery = z.infer<typeof partnerCustomersQuerySchema>;
