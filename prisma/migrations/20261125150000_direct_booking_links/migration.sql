ALTER TYPE "BookingSource" ADD VALUE IF NOT EXISTS 'DIRECT_LINK';
ALTER TYPE "BookingSource" ADD VALUE IF NOT EXISTS 'WHATSAPP';

CREATE TABLE "SalonBookingLink" (
    "id" TEXT NOT NULL,
    "salonId" TEXT NOT NULL,
    "branchId" TEXT,
    "slug" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "whatsappMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SalonBookingLink_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "Booking"
ADD COLUMN "bookingLinkId" TEXT,
ADD COLUMN "bookingNumber" TEXT,
ADD COLUMN "guestBooking" JSONB;

CREATE UNIQUE INDEX "SalonBookingLink_slug_key" ON "SalonBookingLink"("slug");
CREATE UNIQUE INDEX "SalonBookingLink_salonId_branchId_key" ON "SalonBookingLink"("salonId", "branchId");
CREATE INDEX "SalonBookingLink_salonId_isActive_idx" ON "SalonBookingLink"("salonId", "isActive");
CREATE INDEX "SalonBookingLink_branchId_isActive_idx" ON "SalonBookingLink"("branchId", "isActive");
CREATE UNIQUE INDEX "Booking_bookingNumber_key" ON "Booking"("bookingNumber");
CREATE INDEX "Booking_bookingLinkId_idx" ON "Booking"("bookingLinkId");

ALTER TABLE "SalonBookingLink"
ADD CONSTRAINT "SalonBookingLink_salonId_fkey"
FOREIGN KEY ("salonId") REFERENCES "Salon"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "SalonBookingLink"
ADD CONSTRAINT "SalonBookingLink_branchId_fkey"
FOREIGN KEY ("branchId") REFERENCES "Salon"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Booking"
ADD CONSTRAINT "Booking_bookingLinkId_fkey"
FOREIGN KEY ("bookingLinkId") REFERENCES "SalonBookingLink"("id") ON DELETE SET NULL ON UPDATE CASCADE;
