CREATE TYPE "ReviewType" AS ENUM ('SALON', 'SERVICE');

ALTER TYPE "ReviewModerationAction" ADD VALUE 'DELETE';

ALTER TABLE "Review"
  ADD COLUMN "bookingServiceId" TEXT,
  ADD COLUMN "serviceId" TEXT,
  ADD COLUMN "reviewType" "ReviewType" NOT NULL DEFAULT 'SALON';

ALTER TABLE "Review" ALTER COLUMN "status" SET DEFAULT 'PUBLISHED';

DROP INDEX IF EXISTS "Review_customerId_bookingId_key";

CREATE UNIQUE INDEX "Review_one_salon_review_per_customer_booking_idx"
  ON "Review"("customerId", "bookingId")
  WHERE "reviewType" = 'SALON';

CREATE UNIQUE INDEX "Review_one_service_review_per_customer_booking_service_idx"
  ON "Review"("customerId", "bookingServiceId", "serviceId")
  WHERE "reviewType" = 'SERVICE';

CREATE INDEX "Review_serviceId_reviewType_status_visibility_createdAt_idx"
  ON "Review"("serviceId", "reviewType", "status", "visibility", "createdAt");
CREATE INDEX "Review_bookingId_reviewType_idx"
  ON "Review"("bookingId", "reviewType");
CREATE INDEX "Review_customerId_reviewType_createdAt_idx"
  ON "Review"("customerId", "reviewType", "createdAt");

ALTER TABLE "Review"
  ADD CONSTRAINT "Review_bookingServiceId_fkey"
    FOREIGN KEY ("bookingServiceId") REFERENCES "BookingService"("id")
    ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "Review_serviceId_fkey"
    FOREIGN KEY ("serviceId") REFERENCES "Service"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
