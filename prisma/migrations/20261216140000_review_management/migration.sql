CREATE TYPE "ReviewVisibility" AS ENUM ('PUBLIC', 'PRIVATE');
CREATE TYPE "ReviewModerationRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');
CREATE TYPE "ReviewModerationAction" AS ENUM (
  'APPROVE',
  'HIDE',
  'REJECT',
  'RESTORE',
  'SET_VISIBILITY',
  'MODERATION_REQUEST_APPROVED',
  'MODERATION_REQUEST_REJECTED'
);

CREATE TYPE "ReviewStatus_new" AS ENUM ('PENDING', 'APPROVED', 'PUBLISHED', 'HIDDEN', 'REJECTED', 'DELETED');
ALTER TABLE "Review" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "Review"
  ALTER COLUMN "status" TYPE "ReviewStatus_new"
  USING (
    CASE WHEN "status"::text = 'PUBLISHED' THEN 'APPROVED' ELSE "status"::text END
  )::"ReviewStatus_new";
ALTER TABLE "Review" ALTER COLUMN "status" SET DEFAULT 'PENDING';
DROP TYPE "ReviewStatus";
ALTER TYPE "ReviewStatus_new" RENAME TO "ReviewStatus";

ALTER TABLE "Review"
  ADD COLUMN "visibility" "ReviewVisibility" NOT NULL DEFAULT 'PUBLIC',
  ADD COLUMN "moderationReason" TEXT,
  ADD COLUMN "moderationNotes" TEXT,
  ADD COLUMN "moderationRequestedBy" TEXT,
  ADD COLUMN "moderationRequestedAt" TIMESTAMP(3),
  ADD COLUMN "moderatedBy" TEXT,
  ADD COLUMN "moderatedAt" TIMESTAMP(3);

CREATE TABLE "ReviewModerationRequest" (
  "id" TEXT NOT NULL,
  "reviewId" TEXT NOT NULL,
  "salonId" TEXT NOT NULL,
  "requestedById" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "description" TEXT,
  "status" "ReviewModerationRequestStatus" NOT NULL DEFAULT 'PENDING',
  "decisionReason" TEXT,
  "reviewedById" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ReviewModerationRequest_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ReviewModerationLog" (
  "id" TEXT NOT NULL,
  "reviewId" TEXT NOT NULL,
  "adminId" TEXT NOT NULL,
  "action" "ReviewModerationAction" NOT NULL,
  "previousStatus" "ReviewStatus",
  "newStatus" "ReviewStatus",
  "previousVisibility" "ReviewVisibility",
  "newVisibility" "ReviewVisibility",
  "reason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ReviewModerationLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Review_salonId_status_visibility_createdAt_idx"
  ON "Review"("salonId", "status", "visibility", "createdAt");
CREATE INDEX "Review_customerId_createdAt_idx" ON "Review"("customerId", "createdAt");
CREATE INDEX "Review_status_createdAt_idx" ON "Review"("status", "createdAt");
CREATE INDEX "ReviewModerationRequest_reviewId_createdAt_idx"
  ON "ReviewModerationRequest"("reviewId", "createdAt");
CREATE INDEX "ReviewModerationRequest_salonId_status_createdAt_idx"
  ON "ReviewModerationRequest"("salonId", "status", "createdAt");
CREATE INDEX "ReviewModerationRequest_status_createdAt_idx"
  ON "ReviewModerationRequest"("status", "createdAt");
CREATE UNIQUE INDEX "ReviewModerationRequest_one_pending_per_owner_idx"
  ON "ReviewModerationRequest"("reviewId", "requestedById")
  WHERE "status" = 'PENDING';
CREATE INDEX "ReviewModerationLog_reviewId_createdAt_idx"
  ON "ReviewModerationLog"("reviewId", "createdAt");
CREATE INDEX "ReviewModerationLog_adminId_createdAt_idx"
  ON "ReviewModerationLog"("adminId", "createdAt");

ALTER TABLE "Review"
  ADD CONSTRAINT "Review_moderationRequestedBy_fkey"
  FOREIGN KEY ("moderationRequestedBy") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "Review_moderatedBy_fkey"
  FOREIGN KEY ("moderatedBy") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ReviewModerationRequest"
  ADD CONSTRAINT "ReviewModerationRequest_reviewId_fkey"
  FOREIGN KEY ("reviewId") REFERENCES "Review"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "ReviewModerationRequest_salonId_fkey"
  FOREIGN KEY ("salonId") REFERENCES "Salon"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "ReviewModerationRequest_requestedById_fkey"
  FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "ReviewModerationRequest_reviewedById_fkey"
  FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ReviewModerationLog"
  ADD CONSTRAINT "ReviewModerationLog_reviewId_fkey"
  FOREIGN KEY ("reviewId") REFERENCES "Review"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "ReviewModerationLog_adminId_fkey"
  FOREIGN KEY ("adminId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

INSERT INTO "Permission" ("id", "action", "description", "createdAt", "updatedAt")
VALUES
  (gen_random_uuid()::text, 'review-manage.view', 'View and search salon reviews', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'review-manage.create', 'Create review management records', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'review-manage.edit', 'Moderate reviews and moderation requests', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'review-manage.delete', 'Delete review management records', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("action") DO UPDATE SET "description" = EXCLUDED."description";

INSERT INTO "RolePermission" ("id", "roleId", "permissionId")
SELECT gen_random_uuid()::text, role."id", permission."id"
FROM "Role" role
JOIN "Permission" permission ON permission."action" IN (
  'review-manage.view',
  'review-manage.create',
  'review-manage.edit',
  'review-manage.delete'
)
WHERE role."name" IN ('ADMIN', 'SUPER_ADMIN')
ON CONFLICT ("roleId", "permissionId") DO NOTHING;

INSERT INTO "Menu" (
  "id", "label", "icon", "path", "parentId", "order", "showInSidebar", "audience", "createdAt", "updatedAt"
)
SELECT gen_random_uuid()::text, 'Review Manage', 'Star', '/review-manage', NULL, 19, true, 'ADMIN', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
WHERE NOT EXISTS (SELECT 1 FROM "Menu" WHERE "path" = '/review-manage' AND "parentId" IS NULL);

INSERT INTO "MenuPermission" ("id", "menuId", "permissionId")
SELECT gen_random_uuid()::text, menu."id", permission."id"
FROM "Menu" menu
JOIN "Permission" permission ON permission."action" = 'review-manage.view'
WHERE menu."path" = '/review-manage' AND menu."parentId" IS NULL
ON CONFLICT ("menuId", "permissionId") DO NOTHING;
