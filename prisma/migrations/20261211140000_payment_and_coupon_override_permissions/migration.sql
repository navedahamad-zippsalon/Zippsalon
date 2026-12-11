INSERT INTO "Permission" ("id", "action", "description", "createdAt", "updatedAt")
VALUES
  (gen_random_uuid(), 'billing.coupon.override', 'Override a coupon already applied to a booking invoice', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'payments.view', 'View payments and reconciliation data', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'payments.request.create', 'Create invoice or booking payment requests', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'payments.request.cancel', 'Cancel invoice or booking payment requests', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'payments.settlements.view', 'View Razorpay settlement reconciliation', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("action") DO NOTHING;

INSERT INTO "RolePermission" ("id", "roleId", "permissionId")
SELECT gen_random_uuid(), role."id", permission."id"
FROM "Role" role
CROSS JOIN "Permission" permission
WHERE role."name" IN ('ADMIN', 'SUPER_ADMIN', 'VENDOR')
  AND permission."action" IN (
    'billing.coupon.override',
    'payments.view',
    'payments.request.create',
    'payments.request.cancel',
    'payments.settlements.view'
  )
ON CONFLICT ("roleId", "permissionId") DO NOTHING;
