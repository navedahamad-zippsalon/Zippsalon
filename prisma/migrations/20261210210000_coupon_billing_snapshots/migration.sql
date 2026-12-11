CREATE TYPE "CouponCustomerEligibility" AS ENUM ('ALL', 'NEW_CUSTOMERS', 'EXISTING_CUSTOMERS');

ALTER TABLE "Coupon"
ADD COLUMN "customerEligibility" "CouponCustomerEligibility" NOT NULL DEFAULT 'ALL';

CREATE TABLE "CouponServiceCategory" (
    "couponId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,

    CONSTRAINT "CouponServiceCategory_pkey" PRIMARY KEY ("couponId", "categoryId")
);

CREATE TABLE "CouponProductCategory" (
    "couponId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,

    CONSTRAINT "CouponProductCategory_pkey" PRIMARY KEY ("couponId", "categoryId")
);

CREATE INDEX "CouponServiceCategory_categoryId_idx" ON "CouponServiceCategory"("categoryId");
CREATE INDEX "CouponProductCategory_categoryId_idx" ON "CouponProductCategory"("categoryId");

ALTER TABLE "CouponServiceCategory"
ADD CONSTRAINT "CouponServiceCategory_couponId_fkey"
FOREIGN KEY ("couponId") REFERENCES "Coupon"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CouponServiceCategory"
ADD CONSTRAINT "CouponServiceCategory_categoryId_fkey"
FOREIGN KEY ("categoryId") REFERENCES "ServiceCategory"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CouponProductCategory"
ADD CONSTRAINT "CouponProductCategory_couponId_fkey"
FOREIGN KEY ("couponId") REFERENCES "Coupon"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CouponProductCategory"
ADD CONSTRAINT "CouponProductCategory_categoryId_fkey"
FOREIGN KEY ("categoryId") REFERENCES "ProductCategory"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "BillingInvoice"
ADD COLUMN "couponDiscountType" "CouponDiscountType",
ADD COLUMN "couponDiscountValue" DECIMAL(12,2),
ADD COLUMN "couponEligibleSubtotal" DECIMAL(12,2) NOT NULL DEFAULT 0;

ALTER TABLE "BillingInvoiceItem"
ADD COLUMN "couponDiscountAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN "couponEligible" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "CouponRedemption"
ADD COLUMN "discountType" "CouponDiscountType",
ADD COLUMN "discountValue" DECIMAL(12,2),
ADD COLUMN "eligibleSubtotal" DECIMAL(12,2);
