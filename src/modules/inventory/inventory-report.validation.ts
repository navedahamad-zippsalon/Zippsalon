import { z } from "zod";

const reportTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export const dailyInventoryReportSettingsSchema = z.preprocess((value) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const input = value as Record<string, unknown>;
  return {
    ...input,
    morningEnabled: input.morningEnabled ?? false,
    eveningEnabled: input.eveningEnabled ?? true,
    morningReportTime: input.morningReportTime ?? "09:00",
    eveningReportTime: input.eveningReportTime ?? input.reportTime ?? "21:00",
    reportTime: input.reportTime ?? input.eveningReportTime ?? "21:00",
  };
}, z.object({
  salonId: z.string().uuid(),
  branchId: z.string().uuid().nullable().optional(),
  connectionId: z.string().uuid(),
  templateId: z.string().uuid(),
  recipient: z.string().trim().regex(/^\+[1-9]\d{7,14}$/, "Use an international phone number such as +919876543210."),
  timezone: z.string().trim().min(1).max(80).default("Asia/Kolkata"),
  reportTime: reportTime.optional(),
  morningEnabled: z.boolean(),
  eveningEnabled: z.boolean(),
  morningReportTime: reportTime,
  eveningReportTime: reportTime,
  includeLowStockAlerts: z.boolean().default(true),
  includeDailyServiceSummary: z.boolean().default(true),
  includeProductConsumption: z.boolean().default(true),
  enabled: z.boolean(),
}));

export const dailyInventoryReportSettingsQuerySchema = z.object({
  salonId: z.string().uuid(),
  branchId: z.string().uuid().optional(),
  reportDate: z.string().date().optional(),
  period: z.enum(["MORNING", "EVENING"]).default("EVENING"),
});

export const dailyInventoryReportHistoryQuerySchema = z.object({
  salonId: z.string().uuid(),
  branchId: z.string().uuid().optional(),
  period: z.enum(["MORNING", "EVENING"]).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

export const dailyInventoryReportIdParamsSchema = z.object({
  id: z.string().uuid(),
});

export const dailyInventoryReportTestSchema = z.object({
  salonId: z.string().uuid(),
  branchId: z.string().uuid().optional(),
});
