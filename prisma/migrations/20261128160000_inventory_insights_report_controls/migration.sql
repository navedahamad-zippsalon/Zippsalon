ALTER TABLE "VendorProduct"
  ADD COLUMN "supplier" TEXT,
  ADD COLUMN "expiryDate" DATE;

ALTER TABLE "InventoryDailyReportSetting"
  ADD COLUMN "branchId" TEXT,
  ADD COLUMN "reportTime" TEXT NOT NULL DEFAULT '21:00',
  ADD COLUMN "includeLowStockAlerts" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "includeDailyServiceSummary" BOOLEAN NOT NULL DEFAULT true;

CREATE INDEX "InventoryDailyReportSetting_branchId_idx"
  ON "InventoryDailyReportSetting"("branchId");

ALTER TABLE "InventoryDailyReportSetting"
  ADD CONSTRAINT "InventoryDailyReportSetting_branchId_fkey"
  FOREIGN KEY ("branchId") REFERENCES "Salon"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
