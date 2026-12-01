ALTER TYPE "PaymentMethod" ADD VALUE IF NOT EXISTS 'BANK_TRANSFER';

CREATE TYPE "BillingPaymentMode" AS ENUM ('MANUAL', 'ONLINE');

ALTER TABLE "Payment"
  ADD COLUMN "paymentMode" "BillingPaymentMode",
  ADD COLUMN "referenceNumber" TEXT,
  ADD COLUMN "notes" TEXT,
  ADD COLUMN "confirmedById" TEXT,
  ADD COLUMN "idempotencyKey" TEXT;

UPDATE "Payment"
SET
  "paymentMode" = CASE
    WHEN "method" = 'RAZORPAY'::"PaymentMethod" THEN 'ONLINE'::"BillingPaymentMode"
    ELSE 'MANUAL'::"BillingPaymentMode"
  END,
  "referenceNumber" = "transactionId";

CREATE UNIQUE INDEX "Payment_idempotencyKey_key" ON "Payment"("idempotencyKey");
CREATE INDEX "Payment_confirmedById_idx" ON "Payment"("confirmedById");

ALTER TABLE "Payment"
  ADD CONSTRAINT "Payment_confirmedById_fkey"
  FOREIGN KEY ("confirmedById") REFERENCES "User"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "BillingInvoice"
  ADD COLUMN "idempotencyKey" TEXT,
  ADD COLUMN "idempotencyRequestHash" TEXT,
  ADD COLUMN "taxMode" TEXT NOT NULL DEFAULT 'NON_GST',
  ADD COLUMN "taxType" TEXT;

CREATE UNIQUE INDEX "BillingInvoice_idempotencyKey_key" ON "BillingInvoice"("idempotencyKey");

UPDATE "BillingInvoice"
SET
  "taxMode" = CASE WHEN "totalGst" > 0 THEN 'GST' ELSE 'NON_GST' END,
  "taxType" = CASE
    WHEN "totalGst" <= 0 THEN NULL
    WHEN "igst" > 0 THEN 'IGST'
    ELSE 'CGST_SGST'
  END;
