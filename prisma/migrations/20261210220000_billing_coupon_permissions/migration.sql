INSERT INTO "Permission" ("id", "action", "description", "createdAt", "updatedAt")
VALUES
  (gen_random_uuid(), 'billing.coupon.view', 'View billing coupons', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'billing.coupon.create', 'Create billing coupons', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'billing.coupon.edit', 'Edit billing coupons and status', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'billing.coupon.delete', 'Archive billing coupons', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'billing.coupon.apply', 'Apply coupons to bills', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'billing.coupon.remove', 'Remove coupons from bills', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("action") DO NOTHING;

INSERT INTO "RolePermission" ("id", "roleId", "permissionId")
SELECT gen_random_uuid(), role."id", permission."id"
FROM "Role" role
CROSS JOIN "Permission" permission
WHERE role."name" IN ('ADMIN', 'SUPER_ADMIN', 'VENDOR')
  AND permission."action" LIKE 'billing.coupon.%'
ON CONFLICT ("roleId", "permissionId") DO NOTHING;

INSERT INTO "SubscriptionPlanPermission" ("id", "planId", "permissionId", "userType")
SELECT gen_random_uuid(), plan."id", permission."id", user_types."userType"
FROM "SubscriptionPlan" plan
CROSS JOIN "Permission" permission
CROSS JOIN (VALUES
  ('VENDOR'::"SubscriptionAccessUserType"),
  ('STAFF'::"SubscriptionAccessUserType")
) AS user_types("userType")
WHERE permission."action" LIKE 'billing.coupon.%'
ON CONFLICT ("planId", "permissionId", "userType") DO NOTHING;

INSERT INTO "SubscriptionFeaturePermission" ("id", "featureId", "permissionId")
SELECT gen_random_uuid(), feature."id", permission."id"
FROM "SubscriptionFeature" feature
CROSS JOIN "Permission" permission
WHERE feature."key" = 'billing'
  AND permission."action" LIKE 'billing.coupon.%'
ON CONFLICT ("featureId", "permissionId") DO NOTHING;
