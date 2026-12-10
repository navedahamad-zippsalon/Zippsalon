CREATE TABLE "GlobalSlotConfiguration" (
    "id" TEXT NOT NULL DEFAULT 'global',
    "slotIntervalMinutes" INTEGER NOT NULL DEFAULT 30,
    "bufferMinutes" INTEGER NOT NULL DEFAULT 0,
    "maximumAdvanceBookingDays" INTEGER NOT NULL DEFAULT 90,
    "realtimeEnabled" BOOLEAN NOT NULL DEFAULT true,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GlobalSlotConfiguration_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "GlobalSlotConfiguration_slotIntervalMinutes_check" CHECK ("slotIntervalMinutes" BETWEEN 1 AND 1440),
    CONSTRAINT "GlobalSlotConfiguration_bufferMinutes_check" CHECK ("bufferMinutes" >= 0),
    CONSTRAINT "GlobalSlotConfiguration_maximumAdvanceBookingDays_check" CHECK ("maximumAdvanceBookingDays" BETWEEN 1 AND 365)
);

INSERT INTO "GlobalSlotConfiguration" (
    "id",
    "slotIntervalMinutes",
    "bufferMinutes",
    "maximumAdvanceBookingDays",
    "realtimeEnabled",
    "createdAt",
    "updatedAt"
) VALUES (
    'global',
    30,
    0,
    90,
    true,
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
);
