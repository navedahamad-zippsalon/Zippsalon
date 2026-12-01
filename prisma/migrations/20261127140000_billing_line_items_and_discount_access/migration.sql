ALTER TABLE "BillingInvoiceItem"
    ADD COLUMN "itemType" TEXT NOT NULL DEFAULT 'SERVICE',
    ADD COLUMN "productId" TEXT,
    ADD COLUMN "sku" TEXT;

ALTER TABLE "BillingInvoice"
    ADD COLUMN "customerEmail" TEXT,
    ADD COLUMN "salonPhone" TEXT,
    ADD COLUMN "salonEmail" TEXT,
    ADD COLUMN "salonLogo" TEXT;

ALTER TABLE "BookingInventoryConsumptionItem"
    ADD COLUMN "configuredQuantity" DECIMAL(14,6) NOT NULL DEFAULT 0,
    ADD COLUMN "configuredStockQuantity" DECIMAL(14,6) NOT NULL DEFAULT 0;

UPDATE "BookingInventoryConsumptionItem"
SET "configuredQuantity" = "quantity",
    "configuredStockQuantity" = "stockQuantity";

ALTER TABLE "BookingInventoryConsumptionItem"
    ALTER COLUMN "configuredQuantity" DROP DEFAULT,
    ALTER COLUMN "configuredStockQuantity" DROP DEFAULT;

ALTER TABLE "InventoryTransaction"
    ADD COLUMN "productId" TEXT,
    ADD COLUMN "unit" "InventoryConsumptionUnit";

DROP INDEX "BookingInventoryConsumptionItem_bookingServiceId_stockId_key";
CREATE UNIQUE INDEX "BookingInventoryConsumptionItem_bookingServiceId_serviceId_stockId_key"
    ON "BookingInventoryConsumptionItem"("bookingServiceId", "serviceId", "stockId");

CREATE INDEX "InventoryTransaction_productId_idx" ON "InventoryTransaction"("productId");
ALTER TABLE "InventoryTransaction"
    ADD CONSTRAINT "InventoryTransaction_productId_fkey"
    FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

INSERT INTO "Permission" ("id", "action", "description", "createdAt", "updatedAt")
VALUES (gen_random_uuid()::text, 'billing.discount.apply', 'Apply invoice discounts', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("action") DO NOTHING;

INSERT INTO "SubscriptionFeature" ("id", "key", "displayName", "featureText", "sortOrder", "isActive", "createdAt", "updatedAt")
VALUES (gen_random_uuid()::text, 'billing', 'Billing', 'Billing', 0, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO NOTHING;

INSERT INTO "SubscriptionFeaturePermission" ("id", "featureId", "permissionId")
SELECT gen_random_uuid()::text, f."id", p."id"
FROM "SubscriptionFeature" f
CROSS JOIN "Permission" p
WHERE f."key" = 'billing'
  AND p."action" LIKE 'billing.%'
ON CONFLICT ("featureId", "permissionId") DO NOTHING;

