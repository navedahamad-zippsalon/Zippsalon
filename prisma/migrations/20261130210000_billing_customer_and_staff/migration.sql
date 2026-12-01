ALTER TABLE "BillingInvoice"
  ADD COLUMN "customerId" TEXT;

ALTER TABLE "BillingInvoiceItem"
  ADD COLUMN "staffId" TEXT;

UPDATE "BillingInvoice" AS invoice
SET "customerId" = booking."customerId"
FROM "Booking" AS booking
WHERE invoice."bookingId" = booking."id"
  AND invoice."customerId" IS NULL;

CREATE INDEX "BillingInvoice_customerId_invoiceDate_idx"
  ON "BillingInvoice"("customerId", "invoiceDate");

CREATE INDEX "BillingInvoiceItem_staffId_idx"
  ON "BillingInvoiceItem"("staffId");

ALTER TABLE "BillingInvoice"
  ADD CONSTRAINT "BillingInvoice_customerId_fkey"
  FOREIGN KEY ("customerId") REFERENCES "User"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "BillingInvoiceItem"
  ADD CONSTRAINT "BillingInvoiceItem_staffId_fkey"
  FOREIGN KEY ("staffId") REFERENCES "SalonStaff"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
