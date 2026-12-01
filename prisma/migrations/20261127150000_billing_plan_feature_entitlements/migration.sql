INSERT INTO "SubscriptionPlanFeature" ("id", "planId", "featureId", "enabled", "sortOrder")
SELECT gen_random_uuid()::text, plans."id", feature."id", COALESCE(bool_or(plan_menus."enabled"), false), feature."sortOrder"
FROM "SubscriptionPlan" plans
CROSS JOIN "SubscriptionFeature" feature
LEFT JOIN "Menu" billing_menu ON billing_menu."path" = '/billing' AND billing_menu."parentId" IS NULL
LEFT JOIN "SubscriptionPlanMenu" plan_menus
    ON plan_menus."planId" = plans."id"
   AND plan_menus."menuId" = billing_menu."id"
   AND plan_menus."userType" IN ('VENDOR', 'STAFF')
WHERE feature."key" = 'billing'
GROUP BY plans."id", feature."id", feature."sortOrder"
ON CONFLICT ("planId", "featureId") DO NOTHING;

INSERT INTO "MenuPermission" ("id", "menuId", "permissionId")
SELECT gen_random_uuid()::text, m."id", p."id"
FROM "Menu" m
CROSS JOIN "Permission" p
WHERE m."path" = '/billing'
  AND m."parentId" IS NULL
  AND p."action" = 'billing.discount.apply'
ON CONFLICT ("menuId", "permissionId") DO NOTHING;
