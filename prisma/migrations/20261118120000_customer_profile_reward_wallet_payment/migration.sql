ALTER TABLE "User"
  ADD COLUMN "profileAddress" JSONB,
  ADD COLUMN "profileCompletedAt" TIMESTAMP(3);

ALTER TYPE "PaymentMethod" ADD VALUE IF NOT EXISTS 'WALLET';

CREATE TABLE "CustomerProfileCompletionReward" (
  "customerId" TEXT NOT NULL,
  "walletTransactionId" TEXT NOT NULL,
  "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CustomerProfileCompletionReward_pkey" PRIMARY KEY ("customerId")
);

CREATE UNIQUE INDEX "CustomerProfileCompletionReward_walletTransactionId_key"
  ON "CustomerProfileCompletionReward"("walletTransactionId");

ALTER TABLE "CustomerProfileCompletionReward"
  ADD CONSTRAINT "CustomerProfileCompletionReward_customerId_fkey"
  FOREIGN KEY ("customerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CustomerProfileCompletionReward"
  ADD CONSTRAINT "CustomerProfileCompletionReward_walletTransactionId_fkey"
  FOREIGN KEY ("walletTransactionId") REFERENCES "WalletTransaction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

INSERT INTO "CustomerProfileCompletionReward" ("customerId", "walletTransactionId", "issuedAt")
SELECT DISTINCT ON (wallet_entry."customerId")
  wallet_entry."customerId",
  wallet_entry."id",
  wallet_entry."createdAt"
FROM "WalletTransaction" AS wallet_entry
WHERE wallet_entry."type" = 'PROMOTIONAL_REWARD'
  AND (
    wallet_entry."referenceType" IN ('CUSTOMER_PROFILE_COMPLETION', 'PROFILE_COMPLETION')
    OR lower(coalesce(wallet_entry."description", '')) LIKE '%profile completion%'
  )
ORDER BY wallet_entry."customerId", wallet_entry."createdAt", wallet_entry."id";

UPDATE "User" AS customer
SET "profileCompletedAt" = reward."issuedAt"
FROM "CustomerProfileCompletionReward" AS reward
WHERE reward."customerId" = customer."id"
  AND customer."profileCompletedAt" IS NULL;
