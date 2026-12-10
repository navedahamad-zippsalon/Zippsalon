import { env } from "../../config/env";
import { customerDiscoveryConfig } from "../../config/customer-discovery";
import { Prisma } from "@prisma/client";
import { prisma } from "../../infrastructure/database/prisma";
import logger from "../../infrastructure/logger/logger";
import { publishSlotConfigurationUpdated, setSlotRealtimeEnabled } from "../../infrastructure/realtime/slot-socket";

const GLOBAL_CONFIGURATION_ID = "global";
const refreshIntervalMs = 5_000;

type SlotConfigurationRow = {
  id: string;
  slotIntervalMinutes: number;
  bufferMinutes: number;
  maximumAdvanceBookingDays: number;
  reservationExpiryMinutes: number;
  realtimeEnabled: boolean;
  updatedById: string | null;
  updatedAt: Date;
};

type SlotConfiguration = Omit<SlotConfigurationRow, "updatedById">;

let cached: SlotConfiguration | undefined;
let lastLoadedAt = 0;
let loadPromise: Promise<SlotConfiguration> | undefined;

function configurationFromRow(row: SlotConfigurationRow): SlotConfiguration {
  const slotIntervalMinutes = row.updatedById === null && process.env.BOOKING_SLOT_INTERVAL_MINUTES !== undefined
    ? customerDiscoveryConfig.bookingSlotIntervalMinutes
    : row.slotIntervalMinutes;
  return {
    id: row.id,
    slotIntervalMinutes,
    bufferMinutes: row.bufferMinutes,
    maximumAdvanceBookingDays: row.maximumAdvanceBookingDays,
    reservationExpiryMinutes: row.reservationExpiryMinutes,
    realtimeEnabled: row.realtimeEnabled && env.SLOT_REALTIME_ENABLED,
    updatedAt: row.updatedAt,
  };
}

function applyConfiguration(row: SlotConfigurationRow): SlotConfiguration {
  const configuration = configurationFromRow(row);
  customerDiscoveryConfig.bookingSlotIntervalMinutes = configuration.slotIntervalMinutes;
  customerDiscoveryConfig.bookingBufferMinutes = configuration.bufferMinutes;
  customerDiscoveryConfig.maximumAdvanceBookingDays = configuration.maximumAdvanceBookingDays;
  customerDiscoveryConfig.reservationExpiryMinutes = configuration.reservationExpiryMinutes;
  setSlotRealtimeEnabled(configuration.realtimeEnabled);
  return configuration;
}

async function loadConfiguration() {
  const [inserted] = await prisma.$queryRaw<SlotConfigurationRow[]>(Prisma.sql`
    INSERT INTO "GlobalSlotConfiguration" (
      "id", "slotIntervalMinutes", "bufferMinutes", "maximumAdvanceBookingDays",
      "reservationExpiryMinutes", "realtimeEnabled", "createdAt", "updatedAt"
    ) VALUES (
      ${GLOBAL_CONFIGURATION_ID}, ${customerDiscoveryConfig.bookingSlotIntervalMinutes},
      0, 90, 15, TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
    )
    ON CONFLICT ("id") DO NOTHING
    RETURNING "id", "slotIntervalMinutes", "bufferMinutes", "maximumAdvanceBookingDays",
      "reservationExpiryMinutes", "realtimeEnabled", "updatedById", "updatedAt"
  `);
  const [row] = inserted
    ? [inserted]
    : await prisma.$queryRaw<SlotConfigurationRow[]>(Prisma.sql`
      SELECT "id", "slotIntervalMinutes", "bufferMinutes", "maximumAdvanceBookingDays",
        "reservationExpiryMinutes", "realtimeEnabled", "updatedById", "updatedAt"
      FROM "GlobalSlotConfiguration"
      WHERE "id" = ${GLOBAL_CONFIGURATION_ID}
    `);
  if (!row) throw new Error("Global slot configuration could not be loaded.");
  return row;
}

export async function refreshGlobalSlotConfiguration(force = false) {
  if (!force && cached && Date.now() - lastLoadedAt < refreshIntervalMs) return cached;
  if (!loadPromise) {
    let tracked: Promise<SlotConfiguration>;
    tracked = loadConfiguration()
      .then((row) => {
        const configuration = configurationFromRow(row);
        if (loadPromise === tracked) {
          applyConfiguration(row);
          cached = configuration;
          lastLoadedAt = Date.now();
        }
        return configuration;
      })
      .finally(() => {
        if (loadPromise === tracked) loadPromise = undefined;
      });
    loadPromise = tracked;
  }
  return loadPromise;
}

export async function getGlobalSlotConfiguration() {
  return refreshGlobalSlotConfiguration();
}

export function startGlobalSlotConfigurationRefresh() {
  const timer = setInterval(() => {
    void refreshGlobalSlotConfiguration(true).catch((error: unknown) => {
      logger.error("slot_configuration_refresh_failed", { message: error instanceof Error ? error.message : String(error) });
    });
  }, refreshIntervalMs);
  timer.unref();
  return timer;
}

export async function updateGlobalSlotConfiguration(
  input: {
    slotIntervalMinutes?: number;
    bufferMinutes?: number;
    maximumAdvanceBookingDays?: number;
    reservationExpiryMinutes?: number;
    realtimeEnabled?: boolean;
  },
  updatedById: string,
) {
  const current = await refreshGlobalSlotConfiguration();
  const [row] = await prisma.$queryRaw<SlotConfigurationRow[]>(Prisma.sql`
    UPDATE "GlobalSlotConfiguration"
    SET "slotIntervalMinutes" = ${input.slotIntervalMinutes ?? current.slotIntervalMinutes},
        "bufferMinutes" = COALESCE(${input.bufferMinutes ?? null}, "bufferMinutes"),
        "maximumAdvanceBookingDays" = COALESCE(${input.maximumAdvanceBookingDays ?? null}, "maximumAdvanceBookingDays"),
        "reservationExpiryMinutes" = COALESCE(${input.reservationExpiryMinutes ?? null}, "reservationExpiryMinutes"),
        "realtimeEnabled" = COALESCE(${input.realtimeEnabled ?? null}, "realtimeEnabled"),
        "updatedById" = ${updatedById},
        "updatedAt" = CURRENT_TIMESTAMP
    WHERE "id" = ${GLOBAL_CONFIGURATION_ID}
    RETURNING "id", "slotIntervalMinutes", "bufferMinutes", "maximumAdvanceBookingDays",
      "reservationExpiryMinutes", "realtimeEnabled", "updatedById", "updatedAt"
  `);
  if (!row) throw new Error("Global slot configuration row was not updated.");
  const configuration = applyConfiguration(row);
  cached = configuration;
  lastLoadedAt = Date.now();
  loadPromise = undefined;
  const salons = await prisma.salon.findMany({
    where: { parentId: null },
    select: { id: true, branches: { select: { id: true } } },
  });
  publishSlotConfigurationUpdated({ configVersion: row.updatedAt.getTime() });
  for (const salon of salons) {
    publishSlotConfigurationUpdated({ salonId: salon.id, configVersion: row.updatedAt.getTime() });
    for (const branch of salon.branches) {
      publishSlotConfigurationUpdated({
        salonId: salon.id,
        branchId: branch.id,
        configVersion: row.updatedAt.getTime(),
      });
    }
  }
  return configuration;
}
