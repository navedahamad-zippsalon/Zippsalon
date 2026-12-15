UPDATE "Menu"
SET "label" = 'Referral Management', "order" = 18, "showInSidebar" = true, "audience" = 'ADMIN', "updatedAt" = CURRENT_TIMESTAMP
WHERE "path" = '/referral-management' AND "parentId" IS NULL;

UPDATE "Menu"
SET "label" = 'Referral Campaigns', "updatedAt" = CURRENT_TIMESTAMP
WHERE "path" = '/referral-management/campaigns';

UPDATE "Menu"
SET "label" = 'All Referrals', "updatedAt" = CURRENT_TIMESTAMP
WHERE "path" = '/referral-management/referrals';

UPDATE "Menu"
SET "label" = 'Wallet Rewards', "updatedAt" = CURRENT_TIMESTAMP
WHERE "path" = '/referral-management/wallets';

UPDATE "Menu"
SET "label" = 'Referral Settings', "updatedAt" = CURRENT_TIMESTAMP
WHERE "path" = '/referral-management/redemption-settings';

UPDATE "Menu"
SET "label" = 'Referral Reports', "updatedAt" = CURRENT_TIMESTAMP
WHERE "path" = '/referral-management/reports';

INSERT INTO "Menu" ("id", "label", "icon", "path", "parentId", "order", "showInSidebar", "audience", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, item.label, item.icon, item.path, parent."id", item.menu_order, true, 'ADMIN', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM (VALUES
  ('Referral Dashboard', 'ChartNoAxesCombined', '/referral-management/dashboard', 0),
  ('Customers & Referral Codes', 'Users', '/referral-management/customers', 4),
  ('Wallet Redemptions', 'ArrowDownToLine', '/referral-management/redemptions', 5)
) AS item(label, icon, path, menu_order)
JOIN "Menu" parent ON parent."path" = '/referral-management' AND parent."parentId" IS NULL
WHERE NOT EXISTS (SELECT 1 FROM "Menu" existing WHERE existing."path" = item.path);

INSERT INTO "MenuPermission" ("id", "menuId", "permissionId")
SELECT gen_random_uuid()::text, menu."id", permission."id"
FROM (VALUES
  ('/referral-management', 'referral.view_reports'),
  ('/referral-management', 'referral.manage_wallet'),
  ('/referral-management', 'referral.manage_redemption'),
  ('/referral-management/dashboard', 'referral.view_reports'),
  ('/referral-management/customers', 'referral.view'),
  ('/referral-management/redemptions', 'referral.manage_wallet'),
  ('/referral-management/campaigns', 'referral.view')
) AS item(path, action)
JOIN "Menu" menu ON menu."path" = item.path
JOIN "Permission" permission ON permission."action" = item.action
WHERE NOT EXISTS (
  SELECT 1 FROM "MenuPermission" existing
  WHERE existing."menuId" = menu."id" AND existing."permissionId" = permission."id"
);
