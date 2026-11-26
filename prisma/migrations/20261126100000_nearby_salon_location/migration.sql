ALTER TABLE "Address"
  ADD COLUMN "latitude" DOUBLE PRECISION,
  ADD COLUMN "longitude" DOUBLE PRECISION;

CREATE INDEX "Address_latitude_longitude_idx"
  ON "Address"("latitude", "longitude");
