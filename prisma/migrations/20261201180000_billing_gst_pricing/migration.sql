ALTER TABLE "GSTConfiguration"
  ADD COLUMN "placeOfSupplyStateCode" TEXT,
  ADD COLUMN "pricingMode" TEXT NOT NULL DEFAULT 'EXCLUSIVE';

ALTER TABLE "BillingInvoice"
  ADD COLUMN "taxPricingMode" TEXT NOT NULL DEFAULT 'EXCLUSIVE',
  ADD COLUMN "placeOfSupplyStateCode" TEXT;

ALTER TABLE "GSTConfiguration"
  ADD CONSTRAINT "GSTConfiguration_pricingMode_check"
  CHECK ("pricingMode" IN ('INCLUSIVE', 'EXCLUSIVE'));

ALTER TABLE "BillingInvoice"
  ADD CONSTRAINT "BillingInvoice_taxPricingMode_check"
  CHECK ("taxPricingMode" IN ('INCLUSIVE', 'EXCLUSIVE'));
