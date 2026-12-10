CREATE TYPE "GSTRateCategory" AS ENUM ('SERVICE', 'PRODUCT');

ALTER TABLE "GSTConfiguration"
  ADD COLUMN "businessName" TEXT,
  ADD COLUMN "businessAddress" TEXT,
  ADD COLUMN "businessState" TEXT,
  ADD COLUMN "isEnabled" BOOLEAN NOT NULL DEFAULT TRUE;

UPDATE "GSTConfiguration"
SET
  "businessName" = COALESCE("businessName", "Salon"."name"),
  "isEnabled" = ("GSTConfiguration"."isActive" AND "GSTConfiguration"."gstin" IS NOT NULL),
  "placeOfSupplyStateCode" = COALESCE(
    "GSTConfiguration"."placeOfSupplyStateCode",
    substring("GSTConfiguration"."gstin" from 1 for 2)
  )
FROM "Salon"
WHERE "Salon"."id" = "GSTConfiguration"."salonId";

INSERT INTO "GSTConfiguration" (
  "id", "salonId", "businessName", "isActive", "isEnabled", "createdAt", "updatedAt"
)
SELECT
  gen_random_uuid()::text, "Salon"."id", "Salon"."name", TRUE, FALSE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "Salon"
WHERE NOT EXISTS (
  SELECT 1 FROM "GSTConfiguration" WHERE "GSTConfiguration"."salonId" = "Salon"."id"
);

CREATE TABLE "SalonGSTRate" (
  "id" TEXT NOT NULL,
  "salonId" TEXT NOT NULL,
  "category" "GSTRateCategory" NOT NULL,
  "gstRate" DECIMAL(7,4) NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT TRUE,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SalonGSTRate_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "SalonGSTRate_salonId_category_key"
  ON "SalonGSTRate"("salonId", "category");
CREATE INDEX "SalonGSTRate_salonId_isActive_idx"
  ON "SalonGSTRate"("salonId", "isActive");

ALTER TABLE "SalonGSTRate"
  ADD CONSTRAINT "SalonGSTRate_salonId_fkey"
  FOREIGN KEY ("salonId") REFERENCES "Salon"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "SalonGSTRate" ("id", "salonId", "category", "gstRate", "isActive", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, "Salon"."id", 'SERVICE', 5.0000, TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "Salon"
ON CONFLICT ("salonId", "category") DO NOTHING;

INSERT INTO "SalonGSTRate" ("id", "salonId", "category", "gstRate", "isActive", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, "Salon"."id", 'PRODUCT', 18.0000, TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "Salon"
ON CONFLICT ("salonId", "category") DO NOTHING;

ALTER TABLE "BillingInvoice"
  ADD COLUMN "serviceTaxableAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN "productTaxableAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN "serviceGstRate" DECIMAL(7,4) NOT NULL DEFAULT 0,
  ADD COLUMN "productGstRate" DECIMAL(7,4) NOT NULL DEFAULT 0,
  ADD COLUMN "serviceGst" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN "productGst" DECIMAL(12,2) NOT NULL DEFAULT 0;

ALTER TABLE "BillingInvoiceItem"
  ADD COLUMN "taxCategory" "GSTRateCategory",
  ADD COLUMN "gstRate" DECIMAL(7,4) NOT NULL DEFAULT 0,
  ADD COLUMN "taxableAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN "gstAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN "cgstAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN "sgstAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN "igstAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN "finalAmount" DECIMAL(12,2) NOT NULL DEFAULT 0;

CREATE INDEX "BillingInvoiceItem_taxCategory_idx" ON "BillingInvoiceItem"("taxCategory");

INSERT INTO "Permission" ("id", "action", "description", "createdAt", "updatedAt")
VALUES
  (gen_random_uuid()::text, 'gst.view', 'View salon GST configuration', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'gst.create', 'Create salon GST rates', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'gst.edit', 'Edit salon GST rates', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'gst.delete', 'Deactivate salon GST rates', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'gst.settings.manage', 'Manage salon GST settings', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("action") DO UPDATE SET "description" = EXCLUDED."description";

INSERT INTO "SubscriptionFeature" (
  "id", "key", "displayName", "description", "featureText", "isActive", "sortOrder", "createdAt", "updatedAt"
)
VALUES (
  gen_random_uuid()::text,
  'gst_configuration',
  'GST Configuration',
  'Configure salon GST settings and category-specific rates.',
  'GST Configuration',
  TRUE,
  21,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
)
ON CONFLICT ("key") DO UPDATE SET
  "displayName" = EXCLUDED."displayName",
  "description" = EXCLUDED."description",
  "featureText" = EXCLUDED."featureText",
  "isActive" = TRUE;

INSERT INTO "SubscriptionFeaturePermission" ("id", "featureId", "permissionId")
SELECT gen_random_uuid()::text, feature."id", permission."id"
FROM "SubscriptionFeature" feature
JOIN "Permission" permission ON permission."action" LIKE 'gst.%'
WHERE feature."key" = 'gst_configuration'
ON CONFLICT ("featureId", "permissionId") DO NOTHING;

INSERT INTO "SubscriptionPlanFeature" ("id", "planId", "featureId", "enabled", "sortOrder")
SELECT gen_random_uuid()::text, plan."id", feature."id", TRUE, 21
FROM "SubscriptionPlan" plan
CROSS JOIN "SubscriptionFeature" feature
WHERE feature."key" = 'gst_configuration'
ON CONFLICT ("planId", "featureId") DO UPDATE SET "enabled" = TRUE;

INSERT INTO "SubscriptionPlanPermission" ("id", "planId", "permissionId", "userType")
SELECT gen_random_uuid()::text, plan."id", permission."id", user_types."userType"::"SubscriptionAccessUserType"
FROM "SubscriptionPlan" plan
CROSS JOIN "Permission" permission
CROSS JOIN (VALUES ('VENDOR'), ('STAFF')) AS user_types("userType")
WHERE permission."action" LIKE 'gst.%'
ON CONFLICT ("planId", "permissionId", "userType") DO NOTHING;

INSERT INTO "RolePermission" ("id", "roleId", "permissionId")
SELECT gen_random_uuid()::text, role."id", permission."id"
FROM "Role" role
CROSS JOIN "Permission" permission
WHERE role."name" IN ('VENDOR', 'ADMIN', 'SUPER_ADMIN')
  AND permission."action" LIKE 'gst.%'
ON CONFLICT ("roleId", "permissionId") DO NOTHING;

INSERT INTO "Menu" ("id", "label", "icon", "path", "parentId", "order", "showInSidebar", "audience", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, 'GST Configuration', 'ReceiptIndianRupee', '/gst/configuration', NULL, 11, TRUE, 'VENDOR', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
WHERE NOT EXISTS (
  SELECT 1 FROM "Menu" WHERE "path" = '/gst/configuration' AND "parentId" IS NULL
);

INSERT INTO "MenuPermission" ("id", "menuId", "permissionId")
SELECT gen_random_uuid()::text, menu."id", permission."id"
FROM "Menu" menu
JOIN "Permission" permission ON permission."action" = 'gst.view'
WHERE menu."path" = '/gst/configuration' AND menu."parentId" IS NULL
ON CONFLICT ("menuId", "permissionId") DO NOTHING;

INSERT INTO "SubscriptionPlanMenu" ("id", "planId", "menuId", "userType", "enabled", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, plan."id", menu."id", user_types."userType"::"SubscriptionAccessUserType", TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "SubscriptionPlan" plan
CROSS JOIN "Menu" menu
CROSS JOIN (VALUES ('VENDOR'), ('STAFF')) AS user_types("userType")
WHERE menu."path" = '/gst/configuration' AND menu."parentId" IS NULL
ON CONFLICT ("planId", "menuId", "userType") DO UPDATE SET "enabled" = TRUE;
