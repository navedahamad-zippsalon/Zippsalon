import { z } from "zod";
import {
  BRANCH_WEEKDAYS,
  normalizeBranchWeekday,
  normalizeWorkingTime,
} from "../modules/salon/branch-working-hours";

const daySchema = z.preprocess((value) => {
  const normalized = normalizeBranchWeekday(value);
  return normalized ?? value;
}, z.enum(BRANCH_WEEKDAYS, { error: "Invalid weekday selected." }));

const booleanSchema = z.boolean({ error: "isOpen must be a Boolean." });

const timeSchema = (field: "open" | "close") => z.preprocess((value) => {
  if (value === undefined || value === null || value === "") return undefined;
  return normalizeWorkingTime(value) ?? value;
}, z.string({
  error: `Enter a valid ${field} time in HH:mm format.`,
}).regex(/^([01]\d|2[0-3]):[0-5]\d$/, `Enter a valid ${field} time in HH:mm format.`).optional());

export const branchWorkingHourSchema = z.preprocess((value) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const input = value as Record<string, unknown>;
  return {
    dayOfWeek: input.dayOfWeek ?? input.day ?? input.weekday,
    isOpen: input.isOpen,
    openTime: input.openTime ?? input.open,
    closeTime: input.closeTime ?? input.close,
  };
}, z.object({
  dayOfWeek: daySchema,
  isOpen: booleanSchema,
  openTime: timeSchema("open"),
  closeTime: timeSchema("close"),
}).strict().superRefine((hours, context) => {
  if (!hours.isOpen) return;
  if (!hours.openTime) {
    context.addIssue({ code: "custom", path: ["openTime"], message: "Opening time is required." });
  }
  if (!hours.closeTime) {
    context.addIssue({ code: "custom", path: ["closeTime"], message: "Closing time is required." });
  }
  if (hours.openTime && hours.closeTime && hours.closeTime <= hours.openTime) {
    context.addIssue({ code: "custom", path: ["closeTime"], message: "Closing time must be later than opening time." });
  }
}));

export const branchWorkingHoursEntriesSchema = z.array(branchWorkingHourSchema).max(7)
  .superRefine((workingHours, context) => {
    const seen = new Set<string>();
    workingHours.forEach((hours, index) => {
      if (seen.has(hours.dayOfWeek)) {
        context.addIssue({
          code: "custom",
          path: [index, "dayOfWeek"],
          message: "Each weekday may only be selected once.",
        });
      }
      seen.add(hours.dayOfWeek);
    });
  });

export const branchWorkingHoursUpdateSchema = z.object({
  workingHours: branchWorkingHoursEntriesSchema,
}).superRefine(({ workingHours }, context) => {
  const seen = new Set(workingHours.map(({ dayOfWeek }) => dayOfWeek));
  const missingDays = BRANCH_WEEKDAYS.filter((day) => !seen.has(day));
  if (missingDays.length) {
    context.addIssue({
      code: "custom",
      path: ["workingHours"],
      message: `All seven days are required; missing: ${missingDays.join(", ")}.`,
    });
  }
});
