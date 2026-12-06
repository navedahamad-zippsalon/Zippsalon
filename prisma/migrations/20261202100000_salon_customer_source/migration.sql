CREATE TYPE "SalonCustomerSource" AS ENUM ('BOOKING', 'WALK_IN', 'ONLINE', 'WHATSAPP');

ALTER TABLE "SalonCustomer"
ADD COLUMN "source" "SalonCustomerSource";
