import "dotenv/config";
import { Prisma, PrismaClient } from "@prisma/client";
import {
  BRANCH_WEEKDAYS,
  normalizeBranchWeekday,
  normalizeStoredBranchWorkingHours,
  toSalonTimings,
} from "../src/modules/salon/branch-working-hours";
import { cacheInvalidate } from "../src/infrastructure/redis/cache";

declare const process: { argv: string[]; exitCode?: number };

const prisma = new PrismaClient();
const applyChanges = process.argv.includes("--apply");

function completeMissingWeekdays(value: Prisma.JsonValue) {
  const workingHours = normalizeStoredBranchWorkingHours(value);
  const weeklyTimings = toSalonTimings(workingHours);
  const existingDays = Array.isArray(value)
    ? new Set(value.filter((entry) => typeof entry === "object" && entry !== null && !Array.isArray(entry))
      .map((entry) => normalizeBranchWeekday((entry as Record<string, unknown>).dayOfWeek ?? (entry as Record<string, unknown>).day))
      .filter((day): day is typeof BRANCH_WEEKDAYS[number] => Boolean(day)))
    : value && typeof value === "object"
      ? new Set(Object.keys(value).map(normalizeBranchWeekday).filter((day): day is typeof BRANCH_WEEKDAYS[number] => Boolean(day)))
      : new Set<typeof BRANCH_WEEKDAYS[number]>();
  const missingDays = BRANCH_WEEKDAYS.filter((day) => !existingDays.has(day));
  if (!missingDays.length) return { timings: value, missingDays };

  const preservedValues = value && typeof value === "object" && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).filter(([key]) => !normalizeBranchWeekday(key))) as Prisma.InputJsonObject
    : {};
  return {
    timings: { ...preservedValues, ...weeklyTimings } satisfies Prisma.InputJsonObject,
    missingDays,
  };
}

async function main() {
  if (!applyChanges) {
    const salons = await prisma.salon.findMany({ select: { timings: true } });
    const summary = salons.reduce((result, salon) => {
      const { missingDays } = completeMissingWeekdays(salon.timings);
      if (missingDays.length) result.schedulesToUpdate += 1;
      result.weekdaysToAdd += missingDays.length;
      return result;
    }, { schedulesScanned: salons.length, schedulesToUpdate: 0, weekdaysToAdd: 0 });
    console.log(JSON.stringify({ mode: "dry-run", ...summary }, null, 2));
    return;
  }

  const summary = await prisma.$transaction(async (tx) => {
    const salons = await tx.$queryRaw<Array<{ id: string; timings: Prisma.JsonValue }>>(Prisma.sql`
      SELECT "id", "timings"
      FROM "Salon"
      FOR UPDATE
    `);
    const result = { schedulesScanned: salons.length, schedulesUpdated: 0, weekdaysAdded: 0 };
    for (const salon of salons) {
      const { timings, missingDays } = completeMissingWeekdays(salon.timings);
      if (!missingDays.length) continue;
      await tx.salon.update({
        where: { id: salon.id },
        data: { timings: timings as Prisma.InputJsonValue },
      });
      result.schedulesUpdated += 1;
      result.weekdaysAdded += missingDays.length;
    }
    return result;
  }, { timeout: 120_000 });

  await cacheInvalidate("salon:*");
  console.log(JSON.stringify({ mode: "applied", ...summary }, null, 2));
}

main()
  .catch((error) => { console.error(error); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
