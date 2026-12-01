ALTER TYPE "InventoryTransactionType" ADD VALUE IF NOT EXISTS 'DEFAULT_CONSUMPTION';
ALTER TYPE "InventoryTransactionType" ADD VALUE IF NOT EXISTS 'EXTRA_CONSUMPTION';

ALTER TABLE "InventoryStock"
  ADD COLUMN "defaultConsumptionQuantity" DECIMAL(14,6),
  ADD COLUMN "defaultConsumptionUnit" "InventoryConsumptionUnit",
  ADD COLUMN "automaticConsumptionEnabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "lowStockNotificationsEnabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "lowStockAlertActive" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "lowStockAlertAt" TIMESTAMP(3);

UPDATE "InventoryStock" AS stock
SET "defaultConsumptionQuantity" = variant."defaultConsumptionQuantity",
    "defaultConsumptionUnit" = variant."defaultConsumptionUnit",
    "automaticConsumptionEnabled" = true
FROM "ProductVariant" AS variant
WHERE stock."variantId" = variant."id"
  AND variant."defaultConsumptionQuantity" IS NOT NULL
  AND variant."defaultConsumptionUnit" IS NOT NULL;

ALTER TABLE "BookingInventoryConsumptionItem"
  ADD COLUMN "extraQuantity" DECIMAL(14,6) NOT NULL DEFAULT 0,
  ADD COLUMN "extraStockQuantity" DECIMAL(14,6) NOT NULL DEFAULT 0;

ALTER TABLE "InventoryTransaction"
  ADD COLUMN "extraConsumptionId" TEXT;

CREATE TABLE "InventoryExtraConsumption" (
  "id" TEXT NOT NULL,
  "bookingId" TEXT NOT NULL,
  "bookingServiceId" TEXT,
  "serviceId" TEXT,
  "stockId" TEXT NOT NULL,
  "staffId" TEXT,
  "addedById" TEXT NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "requestHash" TEXT NOT NULL,
  "entryIndex" INTEGER NOT NULL,
  "quantity" DECIMAL(14,6) NOT NULL,
  "stockQuantity" DECIMAL(14,6) NOT NULL,
  "unit" "InventoryConsumptionUnit" NOT NULL,
  "reason" VARCHAR(500),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "InventoryExtraConsumption_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "InventoryExtraConsumption_bookingId_idempotencyKey_entryIndex_key"
  ON "InventoryExtraConsumption"("bookingId", "idempotencyKey", "entryIndex");
CREATE INDEX "InventoryExtraConsumption_bookingId_createdAt_idx"
  ON "InventoryExtraConsumption"("bookingId", "createdAt");
CREATE INDEX "InventoryExtraConsumption_stockId_createdAt_idx"
  ON "InventoryExtraConsumption"("stockId", "createdAt");
CREATE INDEX "InventoryExtraConsumption_staffId_createdAt_idx"
  ON "InventoryExtraConsumption"("staffId", "createdAt");
CREATE INDEX "InventoryTransaction_extraConsumptionId_idx"
  ON "InventoryTransaction"("extraConsumptionId");

ALTER TABLE "InventoryExtraConsumption"
  ADD CONSTRAINT "InventoryExtraConsumption_bookingId_fkey"
  FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "InventoryExtraConsumption_bookingServiceId_fkey"
  FOREIGN KEY ("bookingServiceId") REFERENCES "BookingService"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "InventoryExtraConsumption_serviceId_fkey"
  FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "InventoryExtraConsumption_stockId_fkey"
  FOREIGN KEY ("stockId") REFERENCES "InventoryStock"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "InventoryExtraConsumption_staffId_fkey"
  FOREIGN KEY ("staffId") REFERENCES "SalonStaff"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "InventoryExtraConsumption_addedById_fkey"
  FOREIGN KEY ("addedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "InventoryTransaction"
  ADD CONSTRAINT "InventoryTransaction_extraConsumptionId_fkey"
  FOREIGN KEY ("extraConsumptionId") REFERENCES "InventoryExtraConsumption"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "InventoryNotificationSettings" (
  "id" TEXT NOT NULL,
  "salonId" TEXT NOT NULL,
  "scopeKey" TEXT NOT NULL DEFAULT 'ROOT',
  "branchId" TEXT,
  "connectionId" TEXT,
  "templateId" TEXT,
  "recipient" TEXT NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "updatedById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "InventoryNotificationSettings_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "InventoryNotificationSettings_salonId_scopeKey_key"
  ON "InventoryNotificationSettings"("salonId", "scopeKey");
CREATE INDEX "InventoryNotificationSettings_enabled_idx"
  ON "InventoryNotificationSettings"("enabled");
CREATE INDEX "InventoryNotificationSettings_branchId_idx"
  ON "InventoryNotificationSettings"("branchId");

ALTER TABLE "InventoryNotificationSettings"
  ADD CONSTRAINT "InventoryNotificationSettings_salonId_fkey"
  FOREIGN KEY ("salonId") REFERENCES "Salon"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "InventoryNotificationSettings_branchId_fkey"
  FOREIGN KEY ("branchId") REFERENCES "Salon"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "InventoryNotificationSettings_connectionId_fkey"
  FOREIGN KEY ("connectionId") REFERENCES "WhatsAppConnection"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "InventoryNotificationSettings_templateId_fkey"
  FOREIGN KEY ("templateId") REFERENCES "WhatsAppTemplate"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "InventoryNotificationSettings_updatedById_fkey"
  FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "InventoryNotificationLog" (
  "id" TEXT NOT NULL,
  "salonId" TEXT NOT NULL,
  "branchId" TEXT,
  "stockId" TEXT NOT NULL,
  "whatsAppMessageId" TEXT,
  "recipient" TEXT,
  "status" "WhatsAppMessageStatus" NOT NULL DEFAULT 'QUEUED',
  "availableQuantity" DECIMAL(14,6) NOT NULL,
  "minimumStockLevel" DECIMAL(14,6) NOT NULL,
  "unit" "InventoryConsumptionUnit",
  "failureReason" VARCHAR(500),
  "lastEnqueuedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "InventoryNotificationLog_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "InventoryNotificationLog_whatsAppMessageId_key"
  ON "InventoryNotificationLog"("whatsAppMessageId");
CREATE INDEX "InventoryNotificationLog_salonId_createdAt_idx"
  ON "InventoryNotificationLog"("salonId", "createdAt");
CREATE INDEX "InventoryNotificationLog_branchId_createdAt_idx"
  ON "InventoryNotificationLog"("branchId", "createdAt");
CREATE INDEX "InventoryNotificationLog_status_createdAt_idx"
  ON "InventoryNotificationLog"("status", "createdAt");
CREATE INDEX "InventoryNotificationLog_stockId_createdAt_idx"
  ON "InventoryNotificationLog"("stockId", "createdAt");
CREATE INDEX "InventoryNotificationLog_status_lastEnqueuedAt_idx"
  ON "InventoryNotificationLog"("status", "lastEnqueuedAt");

ALTER TABLE "InventoryNotificationLog"
  ADD CONSTRAINT "InventoryNotificationLog_salonId_fkey"
  FOREIGN KEY ("salonId") REFERENCES "Salon"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "InventoryNotificationLog_branchId_fkey"
  FOREIGN KEY ("branchId") REFERENCES "Salon"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "InventoryNotificationLog_stockId_fkey"
  FOREIGN KEY ("stockId") REFERENCES "InventoryStock"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "InventoryNotificationLog_whatsAppMessageId_fkey"
  FOREIGN KEY ("whatsAppMessageId") REFERENCES "WhatsAppMessage"("id") ON DELETE SET NULL ON UPDATE CASCADE;
