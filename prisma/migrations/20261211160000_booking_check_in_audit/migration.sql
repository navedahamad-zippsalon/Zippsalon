ALTER TABLE "Booking"
  ADD COLUMN "checkedInAt" TIMESTAMP(3),
  ADD COLUMN "checkedInById" TEXT;

ALTER TABLE "Booking"
  ADD CONSTRAINT "Booking_checkedInById_fkey"
  FOREIGN KEY ("checkedInById") REFERENCES "User"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "Booking_checkedInById_idx" ON "Booking"("checkedInById");
