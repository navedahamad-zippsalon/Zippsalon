ALTER TABLE "BillingInvoice"
ADD COLUMN "taxCalculationSnapshot" JSONB;

ALTER TABLE "PaymentRefund"
ADD COLUMN "taxableAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN "cgstAdjustment" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN "sgstAdjustment" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN "igstAdjustment" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN "totalTaxAdjustment" DECIMAL(12,2) NOT NULL DEFAULT 0;

CREATE TABLE "BillingCreditNote" (
    "id" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "creditNoteNumber" TEXT NOT NULL,
    "originalInvoiceNumber" TEXT NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "taxMode" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "taxableAmount" DECIMAL(12,2) NOT NULL,
    "cgst" DECIMAL(12,2) NOT NULL,
    "sgst" DECIMAL(12,2) NOT NULL,
    "igst" DECIMAL(12,2) NOT NULL,
    "totalGst" DECIMAL(12,2) NOT NULL,
    "itemSnapshot" JSONB,
    "idempotencyKey" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BillingCreditNote_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "BillingCreditNote_creditNoteNumber_key" ON "BillingCreditNote"("creditNoteNumber");
CREATE UNIQUE INDEX "BillingCreditNote_idempotencyKey_key" ON "BillingCreditNote"("idempotencyKey");
CREATE INDEX "BillingCreditNote_invoiceId_createdAt_idx" ON "BillingCreditNote"("invoiceId", "createdAt");

ALTER TABLE "BillingCreditNote"
ADD CONSTRAINT "BillingCreditNote_invoiceId_fkey"
FOREIGN KEY ("invoiceId") REFERENCES "BillingInvoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
