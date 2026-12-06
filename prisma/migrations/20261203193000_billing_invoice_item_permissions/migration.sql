INSERT INTO "Permission" ("id", "action", "description", "createdAt", "updatedAt")
VALUES
    (gen_random_uuid()::text, 'billing.add_services', 'Add services to invoices', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid()::text, 'billing.add_products', 'Add inventory products to invoices', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("action") DO NOTHING;

INSERT INTO "RolePermission" ("id", "roleId", "permissionId")
SELECT gen_random_uuid()::text, r."id", p."id"
FROM "Role" r
CROSS JOIN "Permission" p
WHERE r."name" = 'VENDOR'
  AND p."action" IN ('billing.add_services', 'billing.add_products')
ON CONFLICT ("roleId", "permissionId") DO NOTHING;

INSERT INTO "SubscriptionFeaturePermission" ("id", "featureId", "permissionId")
SELECT gen_random_uuid()::text, f."id", p."id"
FROM "SubscriptionFeature" f
CROSS JOIN "Permission" p
WHERE f."key" = 'billing'
  AND p."action" IN ('billing.add_services', 'billing.add_products')
ON CONFLICT ("featureId", "permissionId") DO NOTHING;
