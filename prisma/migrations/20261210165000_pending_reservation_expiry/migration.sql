ALTER TABLE "GlobalSlotConfiguration"
ADD COLUMN "reservationExpiryMinutes" INTEGER NOT NULL DEFAULT 15;

ALTER TABLE "GlobalSlotConfiguration"
ADD CONSTRAINT "GlobalSlotConfiguration_reservationExpiryMinutes_check"
CHECK ("reservationExpiryMinutes" BETWEEN 1 AND 1440);
