import { z } from "zod";

const aggregateQueryBase = z.object({
  branchId: z.string().uuid().optional(),
  period: z.enum(["day", "week", "month"]).default("month"),
});

export const partnerOwnerAggregateQuerySchema = aggregateQueryBase;

export const partnerOwnerTeamQuerySchema = z.object({
  branchId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(200).optional(),
  status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
});

export type PartnerOwnerAggregateQuery = z.infer<typeof partnerOwnerAggregateQuerySchema>;
export type PartnerOwnerTeamQuery = z.infer<typeof partnerOwnerTeamQuerySchema>;
