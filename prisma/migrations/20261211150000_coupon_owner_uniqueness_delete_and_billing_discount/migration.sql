ALTER TABLE "Coupon"
  ADD COLUMN "deletedAt" TIMESTAMP(3),
  ADD COLUMN "deletedById" TEXT;

DROP INDEX IF EXISTS "Coupon_code_key";
CREATE INDEX IF NOT EXISTS "Coupon_code_idx" ON "Coupon"("code");
CREATE UNIQUE INDEX "Coupon_owner_code_active_key"
  ON "Coupon" ("ownerType", "ownerId", upper("code"))
  WHERE "deletedAt" IS NULL;

ALTER TABLE "Coupon"
  ADD CONSTRAINT "Coupon_deletedById_fkey"
  FOREIGN KEY ("deletedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Salon"
  ADD COLUMN "maxBillDiscountPercent" INTEGER;

ALTER TABLE "BillingInvoice"
  ADD COLUMN "discountReason" TEXT,
  ADD COLUMN "discountType" TEXT,
  ADD COLUMN "discountValue" DECIMAL(12,2);
