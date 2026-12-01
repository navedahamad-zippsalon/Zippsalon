ALTER TYPE "InventoryConsumptionUnit" ADD VALUE IF NOT EXISTS 'NOS';
ALTER TYPE "InventoryConsumptionUnit" ADD VALUE IF NOT EXISTS 'CUSTOM';

CREATE TYPE "InventoryDailyReportPeriod" AS ENUM ('MORNING', 'EVENING');

ALTER TABLE "ProductVariant"
  ADD COLUMN "customUnitName" TEXT,
  ADD COLUMN "defaultConsumptionQuantity" DECIMAL(14,6),
  ADD COLUMN "defaultConsumptionUnit" "InventoryConsumptionUnit";

ALTER TABLE "ServiceInventory"
  ADD COLUMN "createdById" TEXT,
  ADD COLUMN "updatedById" TEXT;

ALTER TABLE "InventoryTransaction"
  ADD COLUMN "defaultConsumptionQuantity" DECIMAL(14,6),
  ADD COLUMN "actualConsumptionQuantity" DECIMAL(14,6),
  ADD COLUMN "consumptionDifference" DECIMAL(14,6),
  ADD COLUMN "adjustmentReason" VARCHAR(500);

ALTER TABLE "InventoryDailyReportSetting"
  ADD COLUMN "scopeKey" TEXT NOT NULL DEFAULT 'ROOT',
  ADD COLUMN "morningEnabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "eveningEnabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "morningReportTime" TEXT NOT NULL DEFAULT '09:00',
  ADD COLUMN "eveningReportTime" TEXT NOT NULL DEFAULT '21:00';

UPDATE "InventoryDailyReportSetting"
SET "scopeKey" = COALESCE("branchId", 'ROOT'),
    "eveningReportTime" = "reportTime";

ALTER TABLE "InventoryDailyReport"
  ADD COLUMN "branchId" TEXT,
  ADD COLUMN "scopeKey" TEXT NOT NULL DEFAULT 'ROOT',
  ADD COLUMN "period" "InventoryDailyReportPeriod" NOT NULL DEFAULT 'EVENING';

UPDATE "InventoryDailyReport"
SET "branchId" = "report"->>'branchId'
WHERE "report"->>'branchId' IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM "Salon" branch
    WHERE branch."id" = "InventoryDailyReport"."report"->>'branchId'
  );

UPDATE "InventoryDailyReport"
SET "scopeKey" = COALESCE("branchId", 'ROOT');

DROP INDEX "InventoryDailyReportSetting_salonId_key";
CREATE UNIQUE INDEX "InventoryDailyReportSetting_salonId_scopeKey_key"
  ON "InventoryDailyReportSetting"("salonId", "scopeKey");

DROP INDEX "InventoryDailyReport_salonId_reportDate_key";
CREATE UNIQUE INDEX "InventoryDailyReport_salonId_scopeKey_reportDate_period_key"
  ON "InventoryDailyReport"("salonId", "scopeKey", "reportDate", "period");
CREATE INDEX "InventoryDailyReport_branchId_reportDate_idx"
  ON "InventoryDailyReport"("branchId", "reportDate");

CREATE INDEX "ServiceInventory_createdById_idx" ON "ServiceInventory"("createdById");
CREATE INDEX "ServiceInventory_updatedById_idx" ON "ServiceInventory"("updatedById");

ALTER TABLE "ServiceInventory"
  ADD CONSTRAINT "ServiceInventory_createdById_fkey"
  FOREIGN KEY ("createdById") REFERENCES "User"("id")
  ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "ServiceInventory_updatedById_fkey"
  FOREIGN KEY ("updatedById") REFERENCES "User"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "InventoryDailyReport"
  ADD CONSTRAINT "InventoryDailyReport_branchId_fkey"
  FOREIGN KEY ("branchId") REFERENCES "Salon"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
