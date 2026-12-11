ALTER TYPE "BookingSource" ADD VALUE IF NOT EXISTS 'PARTNER_APP';
CREATE TYPE "CouponVisibility" AS ENUM ('PUBLIC', 'BILLING_ONLY');
ALTER TABLE "Coupon" ADD COLUMN "visibility" "CouponVisibility" NOT NULL DEFAULT 'PUBLIC';

ALTER TABLE "Salon" ADD COLUMN "maxManualDiscountPercent" INTEGER NOT NULL DEFAULT 100;

ALTER TABLE "Payment"
  ADD COLUMN "gatewayProvider" TEXT,
  ADD COLUMN "gatewayAccountScope" TEXT,
  ADD COLUMN "gatewayConfigId" TEXT,
  ADD COLUMN "gatewayOrderId" TEXT,
  ADD COLUMN "gatewayPaymentId" TEXT,
  ADD COLUMN "gatewayStatus" TEXT,
  ADD COLUMN "amountMinor" BIGINT,
  ADD COLUMN "currency" TEXT NOT NULL DEFAULT 'INR',
  ADD COLUMN "methodType" TEXT,
  ADD COLUMN "methodDetails" JSONB,
  ADD COLUMN "gatewayFee" DECIMAL(12,2),
  ADD COLUMN "gatewayTax" DECIMAL(12,2),
  ADD COLUMN "refundedAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN "authorizedAt" TIMESTAMP(3),
  ADD COLUMN "capturedAt" TIMESTAMP(3),
  ADD COLUMN "failedAt" TIMESTAMP(3),
  ADD COLUMN "errorCode" TEXT,
  ADD COLUMN "errorDescription" TEXT,
  ADD COLUMN "attemptCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "paymentRequestId" TEXT,
  ADD COLUMN "channel" TEXT;

UPDATE "Payment"
SET "gatewayOrderId" = "transactionId",
    "gatewayStatus" = CASE WHEN "status" = 'COMPLETED' THEN 'captured'
                           WHEN "status" = 'FAILED' THEN 'failed'
                           ELSE 'created' END
WHERE "transactionId" LIKE 'order_%';

UPDATE "Payment"
SET "gatewayPaymentId" = "transactionId"
WHERE "transactionId" LIKE 'pay_%';

CREATE UNIQUE INDEX "Payment_gatewayOrderId_key" ON "Payment"("gatewayOrderId");
CREATE UNIQUE INDEX "Payment_gatewayPaymentId_key" ON "Payment"("gatewayPaymentId");

ALTER TABLE "PaymentRefund"
  ADD COLUMN "gatewayStatus" TEXT,
  ADD COLUMN "speed" TEXT;

CREATE TYPE "PaymentGatewayEventStatus" AS ENUM ('RECEIVED', 'PROCESSED', 'IGNORED', 'FAILED');
CREATE TYPE "PaymentRequestType" AS ENUM ('PAYMENT_LINK', 'UPI_QR');
CREATE TYPE "PaymentRequestStatus" AS ENUM ('ACTIVE', 'PAID', 'EXPIRED', 'CANCELLED');

CREATE TABLE "PaymentGatewayEvent" (
  "id" TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "configId" TEXT,
  "eventType" TEXT NOT NULL,
  "entityType" TEXT,
  "entityId" TEXT,
  "paymentId" TEXT,
  "refundId" TEXT,
  "payload" JSONB NOT NULL,
  "status" "PaymentGatewayEventStatus" NOT NULL DEFAULT 'RECEIVED',
  "error" TEXT,
  "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "processedAt" TIMESTAMP(3),
  CONSTRAINT "PaymentGatewayEvent_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PaymentGatewayEvent_eventId_key" UNIQUE ("eventId")
);
CREATE INDEX "PaymentGatewayEvent_eventType_receivedAt_idx" ON "PaymentGatewayEvent"("eventType", "receivedAt");
CREATE INDEX "PaymentGatewayEvent_paymentId_idx" ON "PaymentGatewayEvent"("paymentId");

CREATE TABLE "PaymentRequest" (
  "id" TEXT NOT NULL,
  "type" "PaymentRequestType" NOT NULL,
  "invoiceId" TEXT,
  "bookingId" TEXT,
  "salonId" TEXT NOT NULL,
  "amount" DECIMAL(12,2) NOT NULL,
  "gatewayEntityId" TEXT NOT NULL,
  "shortUrl" TEXT,
  "imageUrl" TEXT,
  "status" "PaymentRequestStatus" NOT NULL DEFAULT 'ACTIVE',
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "sentVia" TEXT,
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PaymentRequest_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PaymentRequest_gatewayEntityId_key" UNIQUE ("gatewayEntityId")
);
CREATE INDEX "PaymentRequest_invoiceId_status_idx" ON "PaymentRequest"("invoiceId", "status");
CREATE INDEX "PaymentRequest_bookingId_status_idx" ON "PaymentRequest"("bookingId", "status");
CREATE INDEX "PaymentRequest_salonId_status_expiresAt_idx" ON "PaymentRequest"("salonId", "status", "expiresAt");

CREATE TABLE "PaymentSettlement" (
  "id" TEXT NOT NULL,
  "settlementId" TEXT NOT NULL,
  "configId" TEXT NOT NULL,
  "amount" DECIMAL(14,2) NOT NULL,
  "fees" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "tax" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "utr" TEXT,
  "settledAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PaymentSettlement_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PaymentSettlement_settlementId_key" UNIQUE ("settlementId")
);
CREATE INDEX "PaymentSettlement_configId_settledAt_idx" ON "PaymentSettlement"("configId", "settledAt");

ALTER TABLE "PaymentRequest"
  ADD CONSTRAINT "PaymentRequest_salonId_fkey" FOREIGN KEY ("salonId") REFERENCES "Salon"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "PaymentRequest_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "BillingInvoice"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "PaymentRequest_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "PaymentRequest_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

