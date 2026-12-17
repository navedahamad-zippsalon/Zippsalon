CREATE TYPE "CustomerGSTRegistrationType" AS ENUM (
  'REGULAR',
  'COMPOSITION',
  'UNREGISTERED',
  'CONSUMER',
  'OTHER'
);

CREATE TYPE "CustomerGSTVerificationStatus" AS ENUM (
  'PENDING',
  'VERIFIED',
  'REJECTED'
);

CREATE TABLE "CustomerGSTProfile" (
  "id" TEXT NOT NULL,
  "customerId" TEXT NOT NULL,
  "gstin" TEXT,
  "businessName" TEXT NOT NULL,
  "address" TEXT NOT NULL,
  "state" TEXT NOT NULL,
  "stateCode" TEXT NOT NULL,
  "city" TEXT NOT NULL,
  "pincode" TEXT NOT NULL,
  "country" TEXT NOT NULL DEFAULT 'India',
  "registrationType" "CustomerGSTRegistrationType" NOT NULL,
  "verificationStatus" "CustomerGSTVerificationStatus" NOT NULL DEFAULT 'PENDING',
  "isDefault" BOOLEAN NOT NULL DEFAULT FALSE,
  "isActive" BOOLEAN NOT NULL DEFAULT TRUE,
  "createdById" TEXT NOT NULL,
  "updatedById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CustomerGSTProfile_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CustomerGSTProfile_active_gstin_key"
  ON "CustomerGSTProfile"("gstin")
  WHERE "isActive" = TRUE AND "gstin" IS NOT NULL;
CREATE UNIQUE INDEX "CustomerGSTProfile_active_default_customer_key"
  ON "CustomerGSTProfile"("customerId")
  WHERE "isActive" = TRUE AND "isDefault" = TRUE;
CREATE INDEX "CustomerGSTProfile_customerId_isActive_isDefault_idx"
  ON "CustomerGSTProfile"("customerId", "isActive", "isDefault");
CREATE INDEX "CustomerGSTProfile_gstin_idx" ON "CustomerGSTProfile"("gstin");
CREATE INDEX "CustomerGSTProfile_createdAt_idx" ON "CustomerGSTProfile"("createdAt");

ALTER TABLE "CustomerGSTProfile"
  ADD CONSTRAINT "CustomerGSTProfile_customerId_fkey"
  FOREIGN KEY ("customerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "CustomerGSTProfile_createdById_fkey"
  FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "CustomerGSTProfile_updatedById_fkey"
  FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "BillingInvoice"
  ADD COLUMN "customerGstProfileId" TEXT,
  ADD COLUMN "customerGstin" TEXT,
  ADD COLUMN "customerBusinessName" TEXT,
  ADD COLUMN "customerGstAddress" TEXT,
  ADD COLUMN "customerGstSnapshot" JSONB;

CREATE INDEX "BillingInvoice_customerGstProfileId_invoiceDate_idx"
  ON "BillingInvoice"("customerGstProfileId", "invoiceDate");
CREATE INDEX "BillingInvoice_customerGstin_invoiceDate_idx"
  ON "BillingInvoice"("customerGstin", "invoiceDate");

ALTER TABLE "BillingInvoice"
  ADD CONSTRAINT "BillingInvoice_customerGstProfileId_fkey"
  FOREIGN KEY ("customerGstProfileId") REFERENCES "CustomerGSTProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

INSERT INTO "Permission" ("id", "action", "description", "createdAt", "updatedAt")
VALUES
  (gen_random_uuid()::text, 'customer-gst.view', 'View customer GST profiles and invoice history', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'customer-gst.create', 'Create customer GST profiles', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'customer-gst.edit', 'Edit customer GST profiles', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'customer-gst.status', 'Activate or deactivate customer GST profiles', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'customer-gst.delete', 'Delete or archive customer GST profiles', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'customer-gst.reports', 'View and export customer GST reports', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("action") DO UPDATE SET "description" = EXCLUDED."description";

INSERT INTO "RolePermission" ("id", "roleId", "permissionId")
SELECT gen_random_uuid()::text, role."id", permission."id"
FROM "Role" role
CROSS JOIN "Permission" permission
WHERE role."name" IN ('ADMIN', 'SUPER_ADMIN')
  AND permission."action" LIKE 'customer-gst.%'
ON CONFLICT ("roleId", "permissionId") DO NOTHING;
