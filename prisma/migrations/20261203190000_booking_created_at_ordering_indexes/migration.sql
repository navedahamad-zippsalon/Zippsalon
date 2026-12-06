CREATE INDEX "Booking_salonId_createdAt_id_idx"
ON "Booking"("salonId", "createdAt", "id");

CREATE INDEX "Booking_branchId_createdAt_id_idx"
ON "Booking"("branchId", "createdAt", "id");

CREATE INDEX "Booking_createdAt_id_idx"
ON "Booking"("createdAt", "id");
