CREATE TYPE "BillingInvoiceSource" AS ENUM ('BOOKING', 'INDEPENDENT');

ALTER TABLE "BillingInvoice"
    ALTER COLUMN "bookingId" DROP NOT NULL,
    ADD COLUMN "source" "BillingInvoiceSource" NOT NULL DEFAULT 'BOOKING';

ALTER TABLE "Payment"
    ALTER COLUMN "bookingId" DROP NOT NULL;
