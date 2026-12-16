ALTER TYPE "CouponCustomerEligibility" ADD VALUE IF NOT EXISTS 'SELECTED_CUSTOMERS';

CREATE TYPE "CouponRedemptionStatus" AS ENUM ('APPLIED', 'REDEEMED', 'CANCELLED', 'REVERSED');

ALTER TABLE "Coupon"
  ADD COLUMN "imageUrl" TEXT,
  ADD COLUMN "usagePerSalon" INTEGER,
  ADD COLUMN "firstBookingOnly" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "stackable" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "bookingTypes" "BookingMedium"[] NOT NULL DEFAULT ARRAY[]::"BookingMedium"[],
  ADD COLUMN "paymentMethods" "PaymentMethod"[] NOT NULL DEFAULT ARRAY[]::"PaymentMethod"[];

ALTER TABLE "Coupon"
  ADD CONSTRAINT "Coupon_usagePerSalon_check"
  CHECK ("usagePerSalon" IS NULL OR "usagePerSalon" > 0);

CREATE TABLE "CouponCustomer" (
  "couponId" TEXT NOT NULL,
  "customerId" TEXT NOT NULL,
  CONSTRAINT "CouponCustomer_pkey" PRIMARY KEY ("couponId", "customerId")
);

CREATE INDEX "CouponCustomer_customerId_idx" ON "CouponCustomer"("customerId");

ALTER TABLE "CouponCustomer"
  ADD CONSTRAINT "CouponCustomer_couponId_fkey"
  FOREIGN KEY ("couponId") REFERENCES "Coupon"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "CouponCustomer_customerId_fkey"
  FOREIGN KEY ("customerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CouponRedemption"
  ADD COLUMN "status" "CouponRedemptionStatus" NOT NULL DEFAULT 'REDEEMED',
  ADD COLUMN "appliedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ALTER COLUMN "redeemedAt" DROP NOT NULL,
  ALTER COLUMN "redeemedAt" DROP DEFAULT;

CREATE INDEX "CouponRedemption_couponId_status_idx" ON "CouponRedemption"("couponId", "status");
