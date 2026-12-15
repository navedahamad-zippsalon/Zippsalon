ALTER TABLE "CustomerReferralRedemption"
  ADD COLUMN "acceptedAt" TIMESTAMP(3);

UPDATE "CustomerReferralRedemption"
SET "acceptedAt" = "createdAt"
WHERE "acceptedAt" IS NULL;

ALTER TABLE "CustomerReferralRedemption"
  ALTER COLUMN "acceptedAt" SET NOT NULL,
  ALTER COLUMN "acceptedAt" SET DEFAULT CURRENT_TIMESTAMP;

CREATE TABLE "ReferralSettings" (
  "id" TEXT NOT NULL DEFAULT 'default',
  "walletRedemptionEnabled" BOOLEAN NOT NULL DEFAULT true,
  "minimumRedemptionAmount" DECIMAL(12,2) NOT NULL DEFAULT 10,
  "maximumRedemptionPerTransaction" DECIMAL(12,2) NOT NULL DEFAULT 100,
  "maximumDailyRedemption" DECIMAL(12,2) NOT NULL DEFAULT 300,
  "maximumMonthlyRedemption" DECIMAL(12,2) NOT NULL DEFAULT 2000,
  "maximumWalletUsagePercentage" DECIMAL(5,2) NOT NULL DEFAULT 50,
  "minimumOrderAmount" DECIMAL(12,2) NOT NULL DEFAULT 100,
  "eligibleTransactionTypes" TEXT[] NOT NULL DEFAULT ARRAY['BOOKING']::TEXT[],
  "referralRewardEnabled" BOOLEAN NOT NULL DEFAULT true,
  "referredCustomerReward" DECIMAL(12,2) NOT NULL DEFAULT 25,
  "referrerReward" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "rewardEligibilityCondition" "ReferralRewardEligibility" NOT NULL DEFAULT 'REGISTRATION_OTP',
  "updatedById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ReferralSettings_pkey" PRIMARY KEY ("id")
);

INSERT INTO "ReferralSettings" ("id", "updatedAt")
VALUES ('default', CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;

CREATE TABLE "WalletAdminAdjustment" (
  "id" TEXT NOT NULL,
  "walletTransactionId" TEXT NOT NULL,
  "customerId" TEXT NOT NULL,
  "actorId" TEXT,
  "reason" TEXT NOT NULL,
  "remarks" TEXT,
  "referenceId" TEXT,
  "idempotencyKey" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "WalletAdminAdjustment_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "WalletAdminAdjustment_walletTransactionId_key"
  ON "WalletAdminAdjustment"("walletTransactionId");
CREATE UNIQUE INDEX "WalletAdminAdjustment_idempotencyKey_key"
  ON "WalletAdminAdjustment"("idempotencyKey");
CREATE INDEX "WalletAdminAdjustment_customerId_createdAt_idx"
  ON "WalletAdminAdjustment"("customerId", "createdAt");
CREATE INDEX "WalletAdminAdjustment_actorId_createdAt_idx"
  ON "WalletAdminAdjustment"("actorId", "createdAt");
CREATE INDEX "ReferralSettings_updatedById_idx"
  ON "ReferralSettings"("updatedById");
ALTER TABLE "ReferralSettings"
  ADD CONSTRAINT "ReferralSettings_updatedById_fkey"
  FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "WalletAdminAdjustment"
  ADD CONSTRAINT "WalletAdminAdjustment_walletTransactionId_fkey"
  FOREIGN KEY ("walletTransactionId") REFERENCES "WalletTransaction"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WalletAdminAdjustment"
  ADD CONSTRAINT "WalletAdminAdjustment_customerId_fkey"
  FOREIGN KEY ("customerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WalletAdminAdjustment"
  ADD CONSTRAINT "WalletAdminAdjustment_actorId_fkey"
  FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

INSERT INTO "Permission" ("id", "action", "description", "createdAt", "updatedAt")
VALUES
  (gen_random_uuid()::text, 'referral.view', 'View customer referrals', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'referral.create', 'Create referral campaigns and records', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'referral.edit', 'Edit referral campaigns and records', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'referral.delete', 'Archive referral campaigns', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'referral.manage_campaign', 'Manage referral campaigns', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'referral.manage_rewards', 'Manage referral reward configuration', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'referral.manage_wallet', 'View and adjust customer referral wallets', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'referral.manage_redemption', 'Manage wallet redemption rules', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'referral.view_reports', 'View referral and redemption reports', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("action") DO NOTHING;

INSERT INTO "RolePermission" ("id", "roleId", "permissionId")
SELECT gen_random_uuid()::text, role."id", permission."id"
FROM "Role" role
CROSS JOIN "Permission" permission
WHERE role."name" IN ('ADMIN', 'SUPER_ADMIN')
  AND permission."action" LIKE 'referral.%'
  AND NOT EXISTS (
    SELECT 1 FROM "RolePermission" existing
    WHERE existing."roleId" = role."id" AND existing."permissionId" = permission."id"
  );

INSERT INTO "Menu" ("id", "label", "icon", "path", "parentId", "order", "showInSidebar", "audience", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, 'Referral Management', 'Gift', '/referral-management', NULL, 18, true, 'ADMIN', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
WHERE NOT EXISTS (SELECT 1 FROM "Menu" WHERE "path" = '/referral-management' AND "parentId" IS NULL);

INSERT INTO "MenuPermission" ("id", "menuId", "permissionId")
SELECT gen_random_uuid()::text, menu."id", permission."id"
FROM "Menu" menu
JOIN "Permission" permission ON permission."action" = 'referral.view'
WHERE menu."path" = '/referral-management' AND menu."parentId" IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM "MenuPermission" existing
    WHERE existing."menuId" = menu."id" AND existing."permissionId" = permission."id"
  );

INSERT INTO "Menu" ("id", "label", "icon", "path", "parentId", "order", "showInSidebar", "audience", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, item.label, item.icon, item.path, parent."id", item.menu_order, true, 'ADMIN', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM (VALUES
  ('Campaigns', 'Megaphone', '/referral-management/campaigns', 1),
  ('Referral Records', 'Users', '/referral-management/referrals', 2),
  ('Customer Wallets', 'Wallet', '/referral-management/wallets', 3),
  ('Redemption Settings', 'SlidersHorizontal', '/referral-management/redemption-settings', 4),
  ('Reports', 'ChartNoAxesCombined', '/referral-management/reports', 5)
) AS item(label, icon, path, menu_order)
JOIN "Menu" parent ON parent."path" = '/referral-management' AND parent."parentId" IS NULL
WHERE NOT EXISTS (SELECT 1 FROM "Menu" existing WHERE existing."path" = item.path);

INSERT INTO "MenuPermission" ("id", "menuId", "permissionId")
SELECT gen_random_uuid()::text, menu."id", permission."id"
FROM (VALUES
  ('/referral-management/campaigns', 'referral.manage_campaign'),
  ('/referral-management/referrals', 'referral.view'),
  ('/referral-management/wallets', 'referral.manage_wallet'),
  ('/referral-management/redemption-settings', 'referral.manage_redemption'),
  ('/referral-management/reports', 'referral.view_reports')
) AS item(path, action)
JOIN "Menu" menu ON menu."path" = item.path
JOIN "Permission" permission ON permission."action" = item.action
WHERE NOT EXISTS (
  SELECT 1 FROM "MenuPermission" existing
  WHERE existing."menuId" = menu."id" AND existing."permissionId" = permission."id"
);
