import { Prisma } from "@prisma/client";
import { prisma } from "../../infrastructure/database/prisma";
import { hasSalonPermission } from "../../common/utils/permission.util";
import { cacheInvalidate } from "../../infrastructure/redis/cache";
import { customerDiscoveryConfig } from "../../config/customer-discovery";
import { publishSlotAvailabilityUpdated, publishSlotConfigurationUpdated } from "../../infrastructure/realtime/slot-socket";
import {
  BranchWorkingHour,
  getLocalDateTimeParts,
  normalizeStoredBranchWorkingHours,
  toSalonTimings,
} from "./branch-working-hours";

type BranchHoursActor = { userId: string; roles: string[] };

async function assertBranchAccess(branchId: string, actor: BranchHoursActor, action: "view" | "update") {
  const branch = await prisma.salon.findFirst({
    where: { id: branchId, parentId: { not: null }, isActive: true },
    select: { id: true },
  });
  if (!branch) {
    throw { status: 404, code: "BRANCH_NOT_FOUND", message: "Branch not found." };
  }
  if (!await hasSalonPermission(branchId, actor.userId, actor.roles)) {
    throw {
      status: 403,
      code: "BRANCH_ACCESS_DENIED",
      message: action === "view"
        ? "You do not have permission to view this branch."
        : "You do not have permission to update this branch.",
    };
  }
}

async function lockBranch(tx: Prisma.TransactionClient, branchId: string) {
  const rows = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
    SELECT "id"
    FROM "Salon"
    WHERE "id" = ${branchId} AND "parentId" IS NOT NULL AND "isActive" = TRUE
    FOR UPDATE
  `);
  if (!rows.length) {
    throw { status: 404, code: "BRANCH_NOT_FOUND", message: "Branch not found." };
  }
}

async function ensureCompleteSchedule(branchId: string) {
  return prisma.$transaction(async (tx) => {
    await lockBranch(tx, branchId);
    const branch = await tx.salon.findUniqueOrThrow({
      where: { id: branchId },
      select: { timings: true },
    });
    const workingHours = normalizeStoredBranchWorkingHours(branch.timings);
    const timings = toSalonTimings(workingHours);
    const changed = JSON.stringify(branch.timings) !== JSON.stringify(timings);
    if (changed) {
      await tx.salon.update({
        where: { id: branchId },
        data: { timings },
      });
    }
    return { workingHours, changed };
  });
}

export async function getBranchWorkingHours(branchId: string, actor: BranchHoursActor) {
  await assertBranchAccess(branchId, actor, "view");
  const branch = await prisma.salon.findUniqueOrThrow({
    where: { id: branchId },
    select: { timings: true },
  });
  return normalizeStoredBranchWorkingHours(branch.timings);
}

export async function initializeBranchWorkingHours(branchId: string, actor: BranchHoursActor) {
  await assertBranchAccess(branchId, actor, "update");
  const { workingHours, changed } = await ensureCompleteSchedule(branchId);
  if (changed) {
    await cacheInvalidate("salon:*");
    await publishBranchScheduleUpdate(branchId);
  }
  return workingHours;
}

export async function updateBranchWorkingHours(
  branchId: string,
  workingHours: BranchWorkingHour[],
  actor: BranchHoursActor,
) {
  await assertBranchAccess(branchId, actor, "update");
  const normalizedHours = normalizeStoredBranchWorkingHours(toSalonTimings(workingHours));
  const timings = toSalonTimings(normalizedHours);
  await prisma.$transaction(async (tx) => {
    await lockBranch(tx, branchId);
    await tx.salon.update({
      where: { id: branchId },
      data: { timings },
    });
  });
  await cacheInvalidate("salon:*");
  await publishBranchScheduleUpdate(branchId);
  return normalizedHours;
}

async function publishBranchScheduleUpdate(branchId: string) {
  const branch = await prisma.salon.findUnique({
    where: { id: branchId },
    select: { id: true, parentId: true },
  });
  if (!branch?.parentId) return;
  publishSlotAvailabilityUpdated({
    salonId: branch.parentId,
    branchId: branch.id,
    date: getLocalDateTimeParts(new Date(), customerDiscoveryConfig.timeZone).date,
    status: "SCHEDULE_UPDATED",
  });
  publishSlotConfigurationUpdated({
    salonId: branch.parentId,
    branchId: branch.id,
    configVersion: Date.now(),
  });
}
