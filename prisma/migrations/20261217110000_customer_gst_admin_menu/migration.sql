INSERT INTO "Menu" ("id", "label", "path", "icon", "parentId", "order", "showInSidebar", "audience", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, 'Customer GST', '/admin/customer-gst', 'ReceiptIndianRupee', NULL, 19, TRUE, 'ADMIN', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
WHERE NOT EXISTS (
  SELECT 1 FROM "Menu" WHERE "path" = '/admin/customer-gst' AND "parentId" IS NULL
);

INSERT INTO "MenuPermission" ("id", "menuId", "permissionId")
SELECT gen_random_uuid()::text, menu."id", permission."id"
FROM "Menu" menu
JOIN "Permission" permission ON permission."action" = 'customer-gst.view'
WHERE menu."path" = '/admin/customer-gst' AND menu."parentId" IS NULL
ON CONFLICT ("menuId", "permissionId") DO NOTHING;

INSERT INTO "Menu" ("id", "label", "path", "icon", "parentId", "order", "showInSidebar", "audience", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, submenu."label", submenu."path", submenu."icon", parent."id", submenu."order", TRUE, 'ADMIN', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM (
  VALUES
    ('Customer GST List', '/admin/customer-gst/profiles', 'Users', 1),
    ('GST Invoices', '/admin/customer-gst/invoices', 'Receipt', 2),
    ('GST Reports', '/admin/customer-gst/reports', 'ChartNoAxesCombined', 3)
) AS submenu("label", "path", "icon", "order")
CROSS JOIN "Menu" parent
WHERE parent."path" = '/admin/customer-gst'
  AND parent."parentId" IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM "Menu" existing
    WHERE existing."path" = submenu."path" AND existing."parentId" = parent."id"
  );

INSERT INTO "MenuPermission" ("id", "menuId", "permissionId")
SELECT gen_random_uuid()::text, menu."id", permission."id"
FROM "Menu" menu
JOIN "Menu" parent ON parent."id" = menu."parentId"
JOIN "Permission" permission ON permission."action" =
  CASE WHEN menu."path" = '/admin/customer-gst/reports' OR menu."path" = '/admin/customer-gst/invoices'
    THEN 'customer-gst.reports'
    ELSE 'customer-gst.view'
  END
WHERE parent."path" = '/admin/customer-gst'
  AND menu."path" IN (
    '/admin/customer-gst/profiles',
    '/admin/customer-gst/invoices',
    '/admin/customer-gst/reports'
  )
ON CONFLICT ("menuId", "permissionId") DO NOTHING;
