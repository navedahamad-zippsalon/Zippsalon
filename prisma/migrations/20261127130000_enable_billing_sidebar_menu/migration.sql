INSERT INTO "RolePermission" ("id", "roleId", "permissionId")
SELECT gen_random_uuid()::text, r."id", p."id"
FROM "Role" r
CROSS JOIN "Permission" p
WHERE r."name" IN ('ADMIN', 'SUPER_ADMIN')
  AND p."action" LIKE 'billing.%'
ON CONFLICT ("roleId", "permissionId") DO NOTHING;

INSERT INTO "SubscriptionPlanPermission" ("id", "planId", "permissionId", "userType")
SELECT gen_random_uuid()::text, sp."id", p."id", 'VENDOR'::"SubscriptionAccessUserType"
FROM "SubscriptionPlan" sp
CROSS JOIN "Permission" p
WHERE p."action" LIKE 'billing.%'
ON CONFLICT ("planId", "permissionId", "userType") DO NOTHING;

UPDATE "SubscriptionPlanMenu" spm
SET "enabled" = true,
    "updatedAt" = CURRENT_TIMESTAMP
FROM "Menu" m
WHERE spm."menuId" = m."id"
  AND m."path" = '/billing'
  AND m."parentId" IS NULL
  AND spm."userType" IN ('VENDOR', 'STAFF');
