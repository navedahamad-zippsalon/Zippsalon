CREATE TYPE "StaffAvailabilityStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'BUSY', 'OFFLINE');

ALTER TABLE "SalonStaff"
  ADD COLUMN "availabilityStatus" "StaffAvailabilityStatus" NOT NULL DEFAULT 'ACTIVE',
  ADD COLUMN "availabilityStatusBeforeBusy" "StaffAvailabilityStatus",
  ADD COLUMN "availabilityUpdatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "Attendance"
  ADD COLUMN "checkInTime" TIMESTAMP(3),
  ADD COLUMN "checkOutTime" TIMESTAMP(3),
  ADD COLUMN "totalWorkingMinutes" INTEGER;

CREATE TABLE "StaffAvailabilityHistory" (
  "id" TEXT NOT NULL,
  "staffId" TEXT NOT NULL,
  "previousStatus" "StaffAvailabilityStatus",
  "status" "StaffAvailabilityStatus" NOT NULL,
  "effectiveFrom" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "changedById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StaffAvailabilityHistory_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "StaffSlotBlock" (
  "id" TEXT NOT NULL,
  "staffId" TEXT NOT NULL,
  "date" DATE NOT NULL,
  "startTime" TEXT NOT NULL,
  "endTime" TEXT NOT NULL,
  "reason" TEXT,
  "createdById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "StaffSlotBlock_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "StaffSlotBlock_staffId_date_startTime_endTime_key"
  ON "StaffSlotBlock"("staffId", "date", "startTime", "endTime");
CREATE INDEX "StaffSlotBlock_staffId_date_idx"
  ON "StaffSlotBlock"("staffId", "date");
CREATE INDEX "StaffAvailabilityHistory_staffId_effectiveFrom_idx"
  ON "StaffAvailabilityHistory"("staffId", "effectiveFrom");
CREATE INDEX "StaffAvailabilityHistory_changedById_idx"
  ON "StaffAvailabilityHistory"("changedById");

ALTER TABLE "StaffAvailabilityHistory"
  ADD CONSTRAINT "StaffAvailabilityHistory_staffId_fkey"
  FOREIGN KEY ("staffId") REFERENCES "SalonStaff"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StaffAvailabilityHistory"
  ADD CONSTRAINT "StaffAvailabilityHistory_changedById_fkey"
  FOREIGN KEY ("changedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "StaffSlotBlock"
  ADD CONSTRAINT "StaffSlotBlock_staffId_fkey"
  FOREIGN KEY ("staffId") REFERENCES "SalonStaff"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StaffSlotBlock"
  ADD CONSTRAINT "StaffSlotBlock_createdById_fkey"
  FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
