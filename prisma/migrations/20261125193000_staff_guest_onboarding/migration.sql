CREATE TYPE "StaffInvitationStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'EXPIRED', 'REVOKED');

CREATE TABLE "StaffInvitation" (
    "id" TEXT NOT NULL,
    "salonId" TEXT NOT NULL,
    "branchId" TEXT,
    "invitedById" TEXT NOT NULL,
    "staffName" TEXT,
    "staffEmail" TEXT,
    "staffPhone" TEXT,
    "designation" TEXT,
    "tokenHash" TEXT NOT NULL,
    "status" "StaffInvitationStatus" NOT NULL DEFAULT 'PENDING',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "submittedAt" TIMESTAMP(3),
    "staffId" TEXT,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "StaffInvitation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "StaffInvitationDraft" (
    "id" TEXT NOT NULL,
    "invitationId" TEXT NOT NULL,
    "data" JSONB NOT NULL DEFAULT '{}'::JSONB,
    "completed" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "StaffInvitationDraft_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "StaffInvitationDocument" (
    "id" TEXT NOT NULL,
    "invitationId" TEXT NOT NULL,
    "documentType" "StaffDocumentType" NOT NULL,
    "encryptedDocumentNumber" TEXT,
    "storageKey" TEXT NOT NULL,
    "originalFileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "verificationStatus" "StaffDocumentVerificationStatus" NOT NULL DEFAULT 'PENDING',
    "expiryDate" DATE,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "StaffInvitationDocument_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "StaffInvitation_tokenHash_key" ON "StaffInvitation"("tokenHash");
CREATE INDEX "StaffInvitation_salonId_status_createdAt_idx" ON "StaffInvitation"("salonId","status","createdAt");
CREATE INDEX "StaffInvitation_branchId_status_idx" ON "StaffInvitation"("branchId","status");
CREATE INDEX "StaffInvitation_staffEmail_idx" ON "StaffInvitation"("staffEmail");
CREATE INDEX "StaffInvitation_staffPhone_idx" ON "StaffInvitation"("staffPhone");
CREATE UNIQUE INDEX "StaffInvitationDraft_invitationId_key" ON "StaffInvitationDraft"("invitationId");
CREATE UNIQUE INDEX "StaffInvitationDocument_storageKey_key" ON "StaffInvitationDocument"("storageKey");
CREATE INDEX "StaffInvitationDocument_invitationId_documentType_idx" ON "StaffInvitationDocument"("invitationId","documentType");

ALTER TABLE "StaffInvitation"
ADD CONSTRAINT "StaffInvitation_salonId_fkey" FOREIGN KEY ("salonId") REFERENCES "Salon"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StaffInvitation"
ADD CONSTRAINT "StaffInvitation_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Salon"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "StaffInvitation"
ADD CONSTRAINT "StaffInvitation_invitedById_fkey" FOREIGN KEY ("invitedById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StaffInvitationDraft"
ADD CONSTRAINT "StaffInvitationDraft_invitationId_fkey" FOREIGN KEY ("invitationId") REFERENCES "StaffInvitation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StaffInvitationDocument"
ADD CONSTRAINT "StaffInvitationDocument_invitationId_fkey" FOREIGN KEY ("invitationId") REFERENCES "StaffInvitation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
