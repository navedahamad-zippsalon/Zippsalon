ALTER TABLE "WhatsAppMessage"
ADD COLUMN "invoiceId" TEXT;

CREATE INDEX "WhatsAppMessage_invoiceId_idx"
ON "WhatsAppMessage"("invoiceId");

ALTER TABLE "WhatsAppMessage"
ADD CONSTRAINT "WhatsAppMessage_invoiceId_fkey"
FOREIGN KEY ("invoiceId") REFERENCES "BillingInvoice"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

INSERT INTO "Permission" ("id", "action", "description", "createdAt", "updatedAt")
VALUES (gen_random_uuid()::text, 'billing.invoice.share', 'Share invoices', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("action") DO NOTHING;

INSERT INTO "RolePermission" ("id", "roleId", "permissionId")
SELECT gen_random_uuid()::text, "Role"."id", "Permission"."id"
FROM "Role"
CROSS JOIN "Permission"
WHERE "Role"."name" = 'VENDOR'
  AND "Permission"."action" = 'billing.invoice.share'
ON CONFLICT ("roleId", "permissionId") DO NOTHING;
