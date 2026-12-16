CREATE TYPE "StaffApplicationStatus" AS ENUM (
    'DRAFT',
    'SUBMITTED',
    'PENDING_APPROVAL',
    'CHANGES_REQUESTED',
    'APPROVED',
    'REJECTED'
);

CREATE TABLE "StaffApplication" (
    "id" TEXT NOT NULL,
    "invitationId" TEXT NOT NULL,
    "salonId" TEXT NOT NULL,
    "branchId" TEXT,
    "status" "StaffApplicationStatus" NOT NULL DEFAULT 'DRAFT',
    "data" JSONB NOT NULL DEFAULT '{}'::JSONB,
    "staffId" TEXT,
    "submittedAt" TIMESTAMP(3),
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "approvedAt" TIMESTAMP(3),
    "rejectedAt" TIMESTAMP(3),
    "rejectionReason" TEXT,
    "changesRequestedReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "StaffApplication_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "StaffApplicationHistory" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "actorId" TEXT,
    "previousStatus" "StaffApplicationStatus",
    "status" "StaffApplicationStatus" NOT NULL,
    "reason" TEXT,
    "data" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "StaffApplicationHistory_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "StaffApplication_invitationId_key" ON "StaffApplication"("invitationId");
CREATE UNIQUE INDEX "StaffApplication_staffId_key" ON "StaffApplication"("staffId");
CREATE INDEX "StaffApplication_salonId_status_submittedAt_idx" ON "StaffApplication"("salonId", "status", "submittedAt");
CREATE INDEX "StaffApplication_branchId_status_idx" ON "StaffApplication"("branchId", "status");
CREATE INDEX "StaffApplication_reviewedById_reviewedAt_idx" ON "StaffApplication"("reviewedById", "reviewedAt");
CREATE INDEX "StaffApplicationHistory_applicationId_createdAt_idx" ON "StaffApplicationHistory"("applicationId", "createdAt");
CREATE INDEX "StaffApplicationHistory_actorId_createdAt_idx" ON "StaffApplicationHistory"("actorId", "createdAt");

ALTER TABLE "StaffApplication"
ADD CONSTRAINT "StaffApplication_invitationId_fkey" FOREIGN KEY ("invitationId") REFERENCES "StaffInvitation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StaffApplication"
ADD CONSTRAINT "StaffApplication_salonId_fkey" FOREIGN KEY ("salonId") REFERENCES "Salon"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StaffApplication"
ADD CONSTRAINT "StaffApplication_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Salon"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "StaffApplication"
ADD CONSTRAINT "StaffApplication_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "SalonStaff"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "StaffApplication"
ADD CONSTRAINT "StaffApplication_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "StaffApplicationHistory"
ADD CONSTRAINT "StaffApplicationHistory_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "StaffApplication"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StaffApplicationHistory"
ADD CONSTRAINT "StaffApplicationHistory_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
