CREATE TABLE "CustomerBookingIdempotency" (
    "id" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CustomerBookingIdempotency_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CustomerBookingIdempotency_bookingId_key" ON "CustomerBookingIdempotency"("bookingId");
CREATE UNIQUE INDEX "CustomerBookingIdempotency_customerId_key_key" ON "CustomerBookingIdempotency"("customerId", "key");
CREATE INDEX "CustomerBookingIdempotency_createdAt_idx" ON "CustomerBookingIdempotency"("createdAt");

ALTER TABLE "CustomerBookingIdempotency" ADD CONSTRAINT "CustomerBookingIdempotency_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CustomerBookingIdempotency" ADD CONSTRAINT "CustomerBookingIdempotency_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;
