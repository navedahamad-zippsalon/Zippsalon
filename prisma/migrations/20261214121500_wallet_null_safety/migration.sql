-- Preserve wallet data and repair legacy NULL monetary values.
UPDATE "CustomerWallet"
SET "balance" = 0
WHERE "balance" IS NULL;

ALTER TABLE "CustomerWallet"
  ALTER COLUMN "balance" SET DEFAULT 0;

ALTER TABLE "CustomerWallet"
  ALTER COLUMN "balance" SET NOT NULL;

UPDATE "WalletTransaction"
SET "amount" = 0
WHERE "amount" IS NULL;

ALTER TABLE "WalletTransaction"
  ADD COLUMN IF NOT EXISTS "previousBalance" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "updatedBalance" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "paymentMethod" TEXT;

UPDATE "WalletTransaction"
SET "previousBalance" = 0
WHERE "previousBalance" IS NULL;

UPDATE "WalletTransaction"
SET "updatedBalance" = COALESCE("amount", 0)
WHERE "updatedBalance" IS NULL;

UPDATE "WalletTransaction"
SET "paymentMethod" = 'WALLET'
WHERE "paymentMethod" IS NULL OR BTRIM("paymentMethod") = '';

ALTER TABLE "WalletTransaction"
  ALTER COLUMN "amount" SET DEFAULT 0,
  ALTER COLUMN "amount" SET NOT NULL,
  ALTER COLUMN "previousBalance" SET DEFAULT 0,
  ALTER COLUMN "previousBalance" SET NOT NULL,
  ALTER COLUMN "updatedBalance" SET DEFAULT 0,
  ALTER COLUMN "updatedBalance" SET NOT NULL,
  ALTER COLUMN "paymentMethod" SET DEFAULT 'WALLET',
  ALTER COLUMN "paymentMethod" SET NOT NULL;

CREATE INDEX IF NOT EXISTS "WalletTransaction_customerId_status_createdAt_idx"
  ON "WalletTransaction"("customerId", "status", "createdAt");

CREATE INDEX IF NOT EXISTS "WalletTransaction_walletId_status_createdAt_idx"
  ON "WalletTransaction"("walletId", "status", "createdAt");
