-- CreateEnum
CREATE TYPE "BillingInvoiceStatus" AS ENUM ('DRAFT', 'ISSUED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "BillingPaymentStatus" AS ENUM ('UNPAID', 'PARTIALLY_PAID', 'PAID', 'REFUNDED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "InventoryConsumptionUnit" AS ENUM ('PIECE', 'ML', 'LITRE', 'GRAM', 'KG', 'PACK', 'UNIT');

-- AlterTable
ALTER TABLE "InventoryStock" ALTER COLUMN "quantity" SET DEFAULT 0,
ALTER COLUMN "quantity" SET DATA TYPE DECIMAL(14,6),
ALTER COLUMN "reservedQuantity" SET DEFAULT 0,
ALTER COLUMN "reservedQuantity" SET DATA TYPE DECIMAL(14,6),
ALTER COLUMN "reorderLevel" SET DEFAULT 0,
ALTER COLUMN "reorderLevel" SET DATA TYPE DECIMAL(14,6);

-- AlterTable
ALTER TABLE "InventoryTransaction" ADD COLUMN     "bookingId" TEXT,
ADD COLUMN     "bookingServiceId" TEXT,
ADD COLUMN     "serviceId" TEXT,
ALTER COLUMN "quantity" SET DATA TYPE DECIMAL(14,6);

-- AlterTable
ALTER TABLE "GSTConfiguration" ADD COLUMN     "gstin" TEXT;

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "invoiceId" TEXT;

-- CreateTable
CREATE TABLE "ServiceInventory" (
    "id" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL,
    "stockId" TEXT NOT NULL,
    "quantityPerService" DECIMAL(14,6) NOT NULL,
    "unit" "InventoryConsumptionUnit" NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ServiceInventory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BookingInventoryConsumption" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BookingInventoryConsumption_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BookingInventoryConsumptionItem" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "bookingServiceId" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL,
    "stockId" TEXT NOT NULL,
    "quantity" DECIMAL(14,6) NOT NULL,
    "stockQuantity" DECIMAL(14,6) NOT NULL,
    "unit" "InventoryConsumptionUnit" NOT NULL,
    "bookingInventoryConsumptionId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BookingInventoryConsumptionItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BillingInvoice" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "salonId" TEXT NOT NULL,
    "branchId" TEXT,
    "invoiceNumber" TEXT NOT NULL,
    "status" "BillingInvoiceStatus" NOT NULL DEFAULT 'DRAFT',
    "paymentStatus" "BillingPaymentStatus" NOT NULL DEFAULT 'UNPAID',
    "invoiceDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "customerName" TEXT NOT NULL,
    "customerMobile" TEXT NOT NULL,
    "customerAddress" TEXT,
    "salonName" TEXT NOT NULL,
    "salonAddress" TEXT,
    "salonGstin" TEXT,
    "branchName" TEXT,
    "staffName" TEXT,
    "subtotal" DECIMAL(12,2) NOT NULL,
    "discount" DECIMAL(12,2) NOT NULL,
    "couponDiscount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "taxableAmount" DECIMAL(12,2) NOT NULL,
    "cgstRate" DECIMAL(7,4) NOT NULL DEFAULT 0,
    "sgstRate" DECIMAL(7,4) NOT NULL DEFAULT 0,
    "igstRate" DECIMAL(7,4) NOT NULL DEFAULT 0,
    "cgst" DECIMAL(12,2) NOT NULL,
    "sgst" DECIMAL(12,2) NOT NULL,
    "igst" DECIMAL(12,2) NOT NULL,
    "totalGst" DECIMAL(12,2) NOT NULL,
    "grandTotal" DECIMAL(12,2) NOT NULL,
    "amountPaid" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "balanceDue" DECIMAL(12,2) NOT NULL,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BillingInvoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BillingInvoiceItem" (
    "id" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "serviceName" TEXT NOT NULL,
    "serviceCategory" TEXT,
    "staffName" TEXT,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "unitPrice" DECIMAL(12,2) NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BillingInvoiceItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BillingInvoiceCounter" (
    "year" INTEGER NOT NULL,
    "nextNumber" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "BillingInvoiceCounter_pkey" PRIMARY KEY ("year")
);

-- CreateIndex
CREATE INDEX "ServiceInventory_serviceId_isActive_idx" ON "ServiceInventory"("serviceId", "isActive");

-- CreateIndex
CREATE INDEX "ServiceInventory_stockId_idx" ON "ServiceInventory"("stockId");

-- CreateIndex
CREATE UNIQUE INDEX "ServiceInventory_serviceId_stockId_key" ON "ServiceInventory"("serviceId", "stockId");

-- CreateIndex
CREATE UNIQUE INDEX "BookingInventoryConsumption_bookingId_key" ON "BookingInventoryConsumption"("bookingId");

-- CreateIndex
CREATE INDEX "BookingInventoryConsumption_consumedAt_idx" ON "BookingInventoryConsumption"("consumedAt");

-- CreateIndex
CREATE INDEX "BookingInventoryConsumptionItem_bookingId_stockId_idx" ON "BookingInventoryConsumptionItem"("bookingId", "stockId");

-- CreateIndex
CREATE UNIQUE INDEX "BookingInventoryConsumptionItem_bookingServiceId_stockId_key" ON "BookingInventoryConsumptionItem"("bookingServiceId", "stockId");

-- CreateIndex
CREATE UNIQUE INDEX "BillingInvoice_bookingId_key" ON "BillingInvoice"("bookingId");

-- CreateIndex
CREATE UNIQUE INDEX "BillingInvoice_invoiceNumber_key" ON "BillingInvoice"("invoiceNumber");

-- CreateIndex
CREATE INDEX "BillingInvoice_salonId_invoiceDate_idx" ON "BillingInvoice"("salonId", "invoiceDate");

-- CreateIndex
CREATE INDEX "BillingInvoice_branchId_invoiceDate_idx" ON "BillingInvoice"("branchId", "invoiceDate");

-- CreateIndex
CREATE INDEX "BillingInvoice_paymentStatus_invoiceDate_idx" ON "BillingInvoice"("paymentStatus", "invoiceDate");

-- CreateIndex
CREATE INDEX "BillingInvoice_status_invoiceDate_idx" ON "BillingInvoice"("status", "invoiceDate");

-- CreateIndex
CREATE INDEX "BillingInvoiceItem_invoiceId_idx" ON "BillingInvoiceItem"("invoiceId");

-- CreateIndex
CREATE INDEX "InventoryTransaction_bookingId_idx" ON "InventoryTransaction"("bookingId");

-- CreateIndex
CREATE INDEX "InventoryTransaction_serviceId_idx" ON "InventoryTransaction"("serviceId");

-- CreateIndex
CREATE INDEX "Payment_invoiceId_status_idx" ON "Payment"("invoiceId", "status");

-- AddForeignKey
ALTER TABLE "InventoryTransaction" ADD CONSTRAINT "InventoryTransaction_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryTransaction" ADD CONSTRAINT "InventoryTransaction_bookingServiceId_fkey" FOREIGN KEY ("bookingServiceId") REFERENCES "BookingService"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryTransaction" ADD CONSTRAINT "InventoryTransaction_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "BillingInvoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServiceInventory" ADD CONSTRAINT "ServiceInventory_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServiceInventory" ADD CONSTRAINT "ServiceInventory_stockId_fkey" FOREIGN KEY ("stockId") REFERENCES "InventoryStock"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingInventoryConsumption" ADD CONSTRAINT "BookingInventoryConsumption_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingInventoryConsumptionItem" ADD CONSTRAINT "BookingInventoryConsumptionItem_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingInventoryConsumptionItem" ADD CONSTRAINT "BookingInventoryConsumptionItem_bookingServiceId_fkey" FOREIGN KEY ("bookingServiceId") REFERENCES "BookingService"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingInventoryConsumptionItem" ADD CONSTRAINT "BookingInventoryConsumptionItem_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingInventoryConsumptionItem" ADD CONSTRAINT "BookingInventoryConsumptionItem_stockId_fkey" FOREIGN KEY ("stockId") REFERENCES "InventoryStock"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingInventoryConsumptionItem" ADD CONSTRAINT "BookingInventoryConsumptionItem_bookingInventoryConsumptio_fkey" FOREIGN KEY ("bookingInventoryConsumptionId") REFERENCES "BookingInventoryConsumption"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BillingInvoice" ADD CONSTRAINT "BillingInvoice_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BillingInvoice" ADD CONSTRAINT "BillingInvoice_salonId_fkey" FOREIGN KEY ("salonId") REFERENCES "Salon"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BillingInvoice" ADD CONSTRAINT "BillingInvoice_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Salon"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BillingInvoiceItem" ADD CONSTRAINT "BillingInvoiceItem_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "BillingInvoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "Permission" ("id", "action", "description", "createdAt", "updatedAt")
VALUES
    (gen_random_uuid()::text, 'billing.view', 'View Billing', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid()::text, 'billing.invoice.create', 'Create invoices', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid()::text, 'billing.invoice.edit', 'Edit draft invoices', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid()::text, 'billing.invoice.delete', 'Delete invoices', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid()::text, 'billing.invoice.download', 'Download invoices', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid()::text, 'billing.invoice.print', 'Print invoices', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid()::text, 'billing.payment.collect', 'Collect invoice payments', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid()::text, 'billing.payment.refund', 'Refund invoice payments', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid()::text, 'billing.reports.view', 'View billing reports', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("action") DO NOTHING;

INSERT INTO "Menu" ("id", "label", "icon", "path", "parentId", "order", "showInSidebar", "audience", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, 'Billing', 'Receipt', '/billing', NULL, 10, true, 'ALL', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
WHERE NOT EXISTS (SELECT 1 FROM "Menu" WHERE "path" = '/billing' AND "parentId" IS NULL);

INSERT INTO "MenuPermission" ("id", "menuId", "permissionId")
SELECT gen_random_uuid()::text, m."id", p."id"
FROM "Menu" m
JOIN "Permission" p ON p."action" LIKE 'billing.%'
WHERE m."path" = '/billing' AND m."parentId" IS NULL
ON CONFLICT ("menuId", "permissionId") DO NOTHING;

INSERT INTO "RolePermission" ("id", "roleId", "permissionId")
SELECT gen_random_uuid()::text, r."id", p."id"
FROM "Role" r
JOIN "Permission" p ON p."action" LIKE 'billing.%'
WHERE r."name" = 'VENDOR'
ON CONFLICT ("roleId", "permissionId") DO NOTHING;

INSERT INTO "SubscriptionPlanMenu" ("id", "planId", "menuId", "userType", "enabled", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, sp."id", m."id", user_types."userType"::"SubscriptionAccessUserType", false, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "SubscriptionPlan" sp
CROSS JOIN "Menu" m
CROSS JOIN (VALUES ('VENDOR'), ('STAFF')) AS user_types("userType")
WHERE m."path" = '/billing' AND m."parentId" IS NULL
ON CONFLICT ("planId", "menuId", "userType") DO NOTHING;
