ALTER TYPE "InventoryConsumptionUnit" ADD VALUE IF NOT EXISTS 'MG';
ALTER TYPE "InventoryConsumptionUnit" ADD VALUE IF NOT EXISTS 'G';
ALTER TYPE "InventoryConsumptionUnit" ADD VALUE IF NOT EXISTS 'PCS';
ALTER TYPE "InventoryConsumptionUnit" ADD VALUE IF NOT EXISTS 'L';
ALTER TYPE "InventoryConsumptionUnit" ADD VALUE IF NOT EXISTS 'PACKET';
ALTER TYPE "InventoryConsumptionUnit" ADD VALUE IF NOT EXISTS 'BOX';
ALTER TYPE "InventoryConsumptionUnit" ADD VALUE IF NOT EXISTS 'BOTTLE';
ALTER TYPE "InventoryConsumptionUnit" ADD VALUE IF NOT EXISTS 'TUBE';
ALTER TYPE "InventoryConsumptionUnit" ADD VALUE IF NOT EXISTS 'SET';
ALTER TYPE "InventoryConsumptionUnit" ADD VALUE IF NOT EXISTS 'INCH';
ALTER TYPE "InventoryConsumptionUnit" ADD VALUE IF NOT EXISTS 'FOOT';
ALTER TYPE "InventoryConsumptionUnit" ADD VALUE IF NOT EXISTS 'METRE';

ALTER TYPE "InventoryTransactionType" ADD VALUE IF NOT EXISTS 'OPENING_STOCK';
ALTER TYPE "InventoryTransactionType" ADD VALUE IF NOT EXISTS 'PURCHASE';
ALTER TYPE "InventoryTransactionType" ADD VALUE IF NOT EXISTS 'SERVICE_CONSUMPTION';
ALTER TYPE "InventoryTransactionType" ADD VALUE IF NOT EXISTS 'MANUAL_ADJUSTMENT';
ALTER TYPE "InventoryTransactionType" ADD VALUE IF NOT EXISTS 'WASTAGE';
ALTER TYPE "InventoryTransactionType" ADD VALUE IF NOT EXISTS 'REVERSAL';

CREATE TYPE "InventoryUnitCategory" AS ENUM ('WEIGHT', 'VOLUME', 'QUANTITY', 'LENGTH');

ALTER TABLE "ProductVariant"
  ADD COLUMN "unitCategory" "InventoryUnitCategory",
  ADD COLUMN "baseUnit" "InventoryConsumptionUnit",
  ADD COLUMN "purchaseUnit" "InventoryConsumptionUnit",
  ADD COLUMN "stockUnit" "InventoryConsumptionUnit",
  ADD COLUMN "packageSize" DECIMAL(14,6);

ALTER TABLE "ServiceInventory"
  ADD COLUMN "baseUnitQuantity" DECIMAL(14,6);

ALTER TABLE "InventoryTransaction"
  ADD COLUMN "previousQuantity" DECIMAL(14,6),
  ADD COLUMN "updatedQuantity" DECIMAL(14,6);
