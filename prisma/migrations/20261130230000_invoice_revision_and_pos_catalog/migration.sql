ALTER TABLE "BillingInvoice"
  ADD COLUMN "originalGrandTotal" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN "revisionNumber" INTEGER NOT NULL DEFAULT 0;

UPDATE "BillingInvoice"
SET "originalGrandTotal" = "grandTotal";

ALTER TABLE "BillingInvoiceItem"
  ADD COLUMN "imageUrl" TEXT,
  ADD COLUMN "barcode" TEXT;

CREATE TABLE "BillingInvoiceRevision" (
  "id" TEXT NOT NULL,
  "invoiceId" TEXT NOT NULL,
  "revisionNumber" INTEGER NOT NULL,
  "actorId" TEXT NOT NULL,
  "reason" VARCHAR(500) NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "requestHash" TEXT NOT NULL,
  "previousTotal" DECIMAL(12,2) NOT NULL,
  "revisedTotal" DECIMAL(12,2) NOT NULL,
  "previousSnapshot" JSONB NOT NULL,
  "revisedSnapshot" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "BillingInvoiceRevision_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "BillingInvoiceRevision_invoiceId_revisionNumber_key"
  ON "BillingInvoiceRevision"("invoiceId", "revisionNumber");
CREATE UNIQUE INDEX "BillingInvoiceRevision_idempotencyKey_key"
  ON "BillingInvoiceRevision"("idempotencyKey");
CREATE INDEX "BillingInvoiceRevision_invoiceId_createdAt_idx"
  ON "BillingInvoiceRevision"("invoiceId", "createdAt");
CREATE INDEX "BillingInvoiceRevision_actorId_createdAt_idx"
  ON "BillingInvoiceRevision"("actorId", "createdAt");

ALTER TABLE "BillingInvoiceRevision"
  ADD CONSTRAINT "BillingInvoiceRevision_invoiceId_fkey"
  FOREIGN KEY ("invoiceId") REFERENCES "BillingInvoice"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BillingInvoiceRevision"
  ADD CONSTRAINT "BillingInvoiceRevision_actorId_fkey"
  FOREIGN KEY ("actorId") REFERENCES "User"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
