ALTER TABLE "BillingInvoice"
ADD COLUMN "couponId" TEXT,
ADD COLUMN "couponCode" TEXT;

ALTER TABLE "BillingInvoiceItem"
ADD COLUMN "unit" TEXT;

CREATE INDEX "BillingInvoice_couponId_status_idx"
ON "BillingInvoice"("couponId", "status");

ALTER TABLE "BillingInvoice"
ADD CONSTRAINT "BillingInvoice_couponId_fkey"
FOREIGN KEY ("couponId") REFERENCES "Coupon"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
