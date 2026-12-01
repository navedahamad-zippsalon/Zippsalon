ALTER TABLE "InventoryTransaction"
  ADD COLUMN "createdById" TEXT,
  ADD COLUMN "consumptionQuantity" DECIMAL(14,6),
  ADD COLUMN "consumptionUnit" "InventoryConsumptionUnit";

CREATE INDEX "InventoryTransaction_createdById_idx"
  ON "InventoryTransaction"("createdById");

ALTER TABLE "BookingInventoryConsumptionItem"
  ADD COLUMN "configuredUnit" "InventoryConsumptionUnit";
