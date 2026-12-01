CREATE TYPE "BookingServiceStatus" AS ENUM ('PENDING', 'COMPLETED', 'CANCELLED');
CREATE TYPE "InventoryDailyReportStatus" AS ENUM ('QUEUED', 'PROCESSING', 'SENT', 'DELIVERED', 'READ', 'FAILED');
CREATE TYPE "BillingUpsellAction" AS ENUM ('ADD', 'REMOVE');

ALTER TABLE "BookingService"
  ADD COLUMN "status" "BookingServiceStatus" NOT NULL DEFAULT 'COMPLETED',
  ADD COLUMN "completedAt" TIMESTAMP(3),
  ADD COLUMN "staffId" TEXT;

ALTER TABLE "ServiceInventory"
  ADD COLUMN "consumptionNotes" TEXT;

ALTER TABLE "InventoryTransaction"
  ADD COLUMN "invoiceId" TEXT,
  ADD COLUMN "customerId" TEXT,
  ADD COLUMN "staffId" TEXT;

ALTER TABLE "BookingInventoryConsumptionItem"
  ADD COLUMN "staffId" TEXT;

ALTER TABLE "BillingInvoiceItem"
  ADD COLUMN "serviceId" TEXT,
  ADD COLUMN "bookingServiceId" TEXT,
  ADD COLUMN "source" TEXT NOT NULL DEFAULT 'BASE',
  ADD COLUMN "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  ADD COLUMN "discountAmount" DECIMAL(12,2) NOT NULL DEFAULT 0;

ALTER TABLE "WhatsAppMessage"
  ADD COLUMN "inventoryReportId" TEXT;

CREATE TABLE "InventoryDailyReportSetting" (
  "id" TEXT NOT NULL,
  "salonId" TEXT NOT NULL,
  "connectionId" TEXT,
  "templateId" TEXT,
  "recipient" TEXT NOT NULL,
  "timezone" TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "updatedById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "InventoryDailyReportSetting_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "InventoryDailyReport" (
  "id" TEXT NOT NULL,
  "salonId" TEXT NOT NULL,
  "reportDate" DATE NOT NULL,
  "status" "InventoryDailyReportStatus" NOT NULL DEFAULT 'QUEUED',
  "report" JSONB NOT NULL,
  "recipient" TEXT NOT NULL,
  "providerMessageId" TEXT,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "failureReason" TEXT,
  "sentAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "InventoryDailyReport_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ServiceUpsellRecommendation" (
  "id" TEXT NOT NULL,
  "salonId" TEXT NOT NULL,
  "sourceServiceId" TEXT NOT NULL,
  "recommendedServiceId" TEXT NOT NULL,
  "priority" INTEGER NOT NULL DEFAULT 0,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ServiceUpsellRecommendation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "BillingUpsellHistory" (
  "id" TEXT NOT NULL,
  "salonId" TEXT NOT NULL,
  "invoiceId" TEXT NOT NULL,
  "itemId" TEXT,
  "serviceId" TEXT NOT NULL,
  "action" "BillingUpsellAction" NOT NULL,
  "quantity" INTEGER NOT NULL,
  "unitPrice" DECIMAL(12,2) NOT NULL,
  "discountAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "idempotencyKey" TEXT NOT NULL,
  "requestHash" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "BillingUpsellHistory_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "InventoryDailyReportSetting_salonId_key" ON "InventoryDailyReportSetting"("salonId");
CREATE INDEX "InventoryDailyReportSetting_enabled_timezone_idx" ON "InventoryDailyReportSetting"("enabled", "timezone");
CREATE UNIQUE INDEX "InventoryDailyReport_salonId_reportDate_key" ON "InventoryDailyReport"("salonId", "reportDate");
CREATE INDEX "InventoryDailyReport_status_updatedAt_idx" ON "InventoryDailyReport"("status", "updatedAt");
CREATE UNIQUE INDEX "ServiceUpsellRecommendation_salonId_sourceServiceId_recommendedServiceId_key" ON "ServiceUpsellRecommendation"("salonId", "sourceServiceId", "recommendedServiceId");
CREATE INDEX "ServiceUpsellRecommendation_salonId_sourceServiceId_isActive_priority_idx" ON "ServiceUpsellRecommendation"("salonId", "sourceServiceId", "isActive", "priority");
CREATE UNIQUE INDEX "BillingUpsellHistory_idempotencyKey_key" ON "BillingUpsellHistory"("idempotencyKey");
CREATE INDEX "BillingUpsellHistory_salonId_createdAt_idx" ON "BillingUpsellHistory"("salonId", "createdAt");
CREATE INDEX "BillingUpsellHistory_invoiceId_createdAt_idx" ON "BillingUpsellHistory"("invoiceId", "createdAt");
CREATE INDEX "InventoryTransaction_invoiceId_idx" ON "InventoryTransaction"("invoiceId");
CREATE INDEX "InventoryTransaction_customerId_idx" ON "InventoryTransaction"("customerId");
CREATE INDEX "InventoryTransaction_staffId_idx" ON "InventoryTransaction"("staffId");
CREATE INDEX "BillingInvoiceItem_serviceId_status_idx" ON "BillingInvoiceItem"("serviceId", "status");
CREATE INDEX "BillingInvoiceItem_bookingServiceId_idx" ON "BillingInvoiceItem"("bookingServiceId");
CREATE INDEX "WhatsAppMessage_inventoryReportId_idx" ON "WhatsAppMessage"("inventoryReportId");

ALTER TABLE "BookingService"
  ADD CONSTRAINT "BookingService_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "SalonStaff"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "InventoryTransaction"
  ADD CONSTRAINT "InventoryTransaction_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "BillingInvoice"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "InventoryTransaction_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "InventoryTransaction_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "SalonStaff"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "BillingInvoiceItem"
  ADD CONSTRAINT "BillingInvoiceItem_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "BillingInvoiceItem_bookingServiceId_fkey" FOREIGN KEY ("bookingServiceId") REFERENCES "BookingService"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "InventoryDailyReportSetting"
  ADD CONSTRAINT "InventoryDailyReportSetting_salonId_fkey" FOREIGN KEY ("salonId") REFERENCES "Salon"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "InventoryDailyReportSetting_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "WhatsAppConnection"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "InventoryDailyReportSetting_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "WhatsAppTemplate"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "InventoryDailyReportSetting_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "InventoryDailyReport"
  ADD CONSTRAINT "InventoryDailyReport_salonId_fkey" FOREIGN KEY ("salonId") REFERENCES "Salon"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WhatsAppMessage"
  ADD CONSTRAINT "WhatsAppMessage_inventoryReportId_fkey" FOREIGN KEY ("inventoryReportId") REFERENCES "InventoryDailyReport"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ServiceUpsellRecommendation"
  ADD CONSTRAINT "ServiceUpsellRecommendation_salonId_fkey" FOREIGN KEY ("salonId") REFERENCES "Salon"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "ServiceUpsellRecommendation_sourceServiceId_fkey" FOREIGN KEY ("sourceServiceId") REFERENCES "Service"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "ServiceUpsellRecommendation_recommendedServiceId_fkey" FOREIGN KEY ("recommendedServiceId") REFERENCES "Service"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "ServiceUpsellRecommendation_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "BillingUpsellHistory"
  ADD CONSTRAINT "BillingUpsellHistory_salonId_fkey" FOREIGN KEY ("salonId") REFERENCES "Salon"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "BillingUpsellHistory_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "BillingInvoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "BillingUpsellHistory_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "BillingInvoiceItem"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "BillingUpsellHistory_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "BillingUpsellHistory_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
