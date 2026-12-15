BEGIN;

WITH default_campaign AS (
  SELECT "id"
  FROM "ReferralConfig"
  WHERE "name" = 'Customer Referral Program'
    AND "deletedAt" IS NULL
    AND "campaignActive" = false
  ORDER BY "createdAt" ASC, "id" ASC
  LIMIT 1
)
UPDATE "ReferralConfig" AS campaign
SET "campaignActive" = true,
    "updatedAt" = CURRENT_TIMESTAMP
WHERE campaign."id" = (SELECT "id" FROM default_campaign)
  AND NOT EXISTS (
    SELECT 1
    FROM "ReferralConfig" AS active
    WHERE active."campaignActive" = true
      AND active."deletedAt" IS NULL
  );

COMMIT;
