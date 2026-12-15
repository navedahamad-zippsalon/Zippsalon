BEGIN;

CREATE TYPE "ReferralRewardEligibility" AS ENUM (
    'REGISTRATION_OTP',
    'FIRST_BOOKING',
    'FIRST_COMPLETED_PAID_BOOKING'
);

ALTER TABLE "ReferralConfig"
    ALTER COLUMN "rewardAmount" SET DEFAULT 25,
    ADD COLUMN "name" TEXT NOT NULL DEFAULT 'Customer Referral Program',
    ADD COLUMN "description" TEXT,
    ADD COLUMN "referrerRewardAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    ADD COLUMN "currency" TEXT NOT NULL DEFAULT 'INR',
    ADD COLUMN "eligibilityCondition" "ReferralRewardEligibility" NOT NULL DEFAULT 'REGISTRATION_OTP',
    ADD COLUMN "minimumQualifyingAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    ADD COLUMN "maximumReferralsPerCustomer" INTEGER,
    ADD COLUMN "maximumRewardBudget" DOUBLE PRECISION,
    ADD COLUMN "budgetUsed" DOUBLE PRECISION NOT NULL DEFAULT 0,
    ADD COLUMN "perCustomerRewardLimit" DOUBLE PRECISION,
    ADD COLUMN "termsAndConditions" TEXT,
    ADD COLUMN "startAt" TIMESTAMP(3),
    ADD COLUMN "endAt" TIMESTAMP(3),
    ADD COLUMN "deletedAt" TIMESTAMP(3);

WITH ranked_campaigns AS (
    SELECT
        "id",
        ROW_NUMBER() OVER (ORDER BY "updatedAt" DESC, "createdAt" DESC, "id" DESC) AS position
    FROM "ReferralConfig"
    WHERE "campaignActive" = true
)
UPDATE "ReferralConfig" AS campaign
SET "campaignActive" = false
FROM ranked_campaigns
WHERE campaign."id" = ranked_campaigns."id"
  AND ranked_campaigns.position > 1;

CREATE INDEX "ReferralConfig_campaignActive_startAt_endAt_deletedAt_idx"
    ON "ReferralConfig"("campaignActive", "startAt", "endAt", "deletedAt");

CREATE UNIQUE INDEX "ReferralConfig_one_active_campaign_key"
    ON "ReferralConfig"("campaignActive")
    WHERE "campaignActive" = true AND "deletedAt" IS NULL;

INSERT INTO "ReferralConfig" (
    "id",
    "name",
    "rewardAmount",
    "referrerRewardAmount",
    "currency",
    "campaignActive",
    "eligibilityCondition",
    "minimumQualifyingAmount",
    "budgetUsed",
    "createdAt",
    "updatedAt"
)
SELECT
    gen_random_uuid()::text,
    'Customer Referral Program',
    25,
    0,
    'INR',
    false,
    'REGISTRATION_OTP',
    0,
    0,
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
WHERE NOT EXISTS (SELECT 1 FROM "ReferralConfig");

ALTER TABLE "CustomerReferral"
    ADD COLUMN "isPrimary" BOOLEAN NOT NULL DEFAULT true;

WITH ranked_codes AS (
    SELECT
        "id",
        ROW_NUMBER() OVER (PARTITION BY "referrerCustomerId" ORDER BY "createdAt" ASC, "id" ASC) AS position
    FROM "CustomerReferral"
)
UPDATE "CustomerReferral" AS referral
SET "isPrimary" = (ranked_codes.position = 1)
FROM ranked_codes
WHERE referral."id" = ranked_codes."id";

CREATE UNIQUE INDEX "CustomerReferral_one_primary_code_per_customer_key"
    ON "CustomerReferral"("referrerCustomerId")
    WHERE "isPrimary" = true;

CREATE TABLE "CustomerReferralRedemption" (
    "id" TEXT NOT NULL,
    "referralId" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "referrerCustomerId" TEXT NOT NULL,
    "referredCustomerId" TEXT NOT NULL,
    "status" "ReferralStatus" NOT NULL DEFAULT 'PENDING',
    "referrerRewardAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "referredRewardAmount" DOUBLE PRECISION NOT NULL DEFAULT 25,
    "referrerRewardStatus" "RewardStatus" NOT NULL DEFAULT 'PENDING',
    "referredRewardStatus" "RewardStatus" NOT NULL DEFAULT 'PENDING',
    "eligibilityCondition" "ReferralRewardEligibility" NOT NULL,
    "eligibleAt" TIMESTAMP(3),
    "rejectionReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CustomerReferralRedemption_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CustomerReferralRedemption_referredCustomerId_key"
    ON "CustomerReferralRedemption"("referredCustomerId");

CREATE UNIQUE INDEX "CustomerReferralRedemption_referralId_referredCustomerId_key"
    ON "CustomerReferralRedemption"("referralId", "referredCustomerId");

CREATE INDEX "CustomerReferralRedemption_referrerCustomerId_createdAt_idx"
    ON "CustomerReferralRedemption"("referrerCustomerId", "createdAt");

CREATE INDEX "CustomerReferralRedemption_campaignId_status_createdAt_idx"
    ON "CustomerReferralRedemption"("campaignId", "status", "createdAt");

CREATE INDEX "CustomerReferralRedemption_status_createdAt_idx"
    ON "CustomerReferralRedemption"("status", "createdAt");

CREATE INDEX "CustomerReferralRedemption_referrerRewardStatus_referredRewardStatus_idx"
    ON "CustomerReferralRedemption"("referrerRewardStatus", "referredRewardStatus");

ALTER TABLE "CustomerReferralRedemption"
    ADD CONSTRAINT "CustomerReferralRedemption_referralId_fkey"
    FOREIGN KEY ("referralId") REFERENCES "CustomerReferral"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "CustomerReferralRedemption"
    ADD CONSTRAINT "CustomerReferralRedemption_campaignId_fkey"
    FOREIGN KEY ("campaignId") REFERENCES "ReferralConfig"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "CustomerReferralRedemption"
    ADD CONSTRAINT "CustomerReferralRedemption_referrerCustomerId_fkey"
    FOREIGN KEY ("referrerCustomerId") REFERENCES "User"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CustomerReferralRedemption"
    ADD CONSTRAINT "CustomerReferralRedemption_referredCustomerId_fkey"
    FOREIGN KEY ("referredCustomerId") REFERENCES "User"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "WalletTransaction"
    ADD COLUMN "referralRedemptionId" TEXT;

CREATE UNIQUE INDEX "WalletTransaction_referralRedemptionId_customerId_key"
    ON "WalletTransaction"("referralRedemptionId", "customerId");

CREATE INDEX "WalletTransaction_referralRedemptionId_idx"
    ON "WalletTransaction"("referralRedemptionId");

ALTER TABLE "WalletTransaction"
    ADD CONSTRAINT "WalletTransaction_referralRedemptionId_fkey"
    FOREIGN KEY ("referralRedemptionId") REFERENCES "CustomerReferralRedemption"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

COMMIT;
