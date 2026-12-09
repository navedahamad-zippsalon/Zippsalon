ALTER TYPE "PaymentMethod" ADD VALUE IF NOT EXISTS 'WALLET';

CREATE INDEX IF NOT EXISTS "Payment_bookingId_method_status_idx"
  ON "Payment"("bookingId", "method", "status");

CREATE UNIQUE INDEX IF NOT EXISTS "WalletTransaction_booking_payment_debit_key"
  ON "WalletTransaction"("referenceId")
  WHERE "type" = 'DEBIT' AND "referenceType" = 'BOOKING_PAYMENT';

CREATE UNIQUE INDEX IF NOT EXISTS "WalletTransaction_booking_payment_refund_key"
  ON "WalletTransaction"("referenceId")
  WHERE "type" = 'REFUND' AND "referenceType" = 'BOOKING_REFUND';
