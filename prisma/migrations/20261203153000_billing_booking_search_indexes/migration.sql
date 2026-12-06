CREATE INDEX "User_phone_idx" ON "User"("phone");

CREATE INDEX "User_firstName_lastName_idx" ON "User"("firstName", "lastName");

CREATE INDEX "Booking_salonId_branchId_bookingDate_createdAt_idx"
ON "Booking"("salonId", "branchId", "bookingDate", "createdAt");

CREATE INDEX "Booking_customerId_bookingDate_createdAt_idx"
ON "Booking"("customerId", "bookingDate", "createdAt");
