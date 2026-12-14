CREATE TYPE "CustomerInvitationStatus" AS ENUM ('PENDING', 'ACCEPTED', 'EXPIRED', 'REVOKED');

CREATE TABLE "CustomerInvitation" (
    "id" TEXT NOT NULL,
    "salonId" TEXT NOT NULL,
    "customerId" TEXT,
    "customerName" TEXT,
    "mobile" TEXT,
    "email" TEXT,
    "inviteCodeHash" TEXT NOT NULL,
    "inviteCodeEncrypted" TEXT NOT NULL,
    "inviteTokenHash" TEXT NOT NULL,
    "inviteTokenEncrypted" TEXT NOT NULL,
    "status" "CustomerInvitationStatus" NOT NULL DEFAULT 'PENDING',
    "invitedById" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3),
    "acceptedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CustomerInvitation_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CustomerInvitation_inviteCodeHash_key"
ON "CustomerInvitation"("inviteCodeHash");

CREATE UNIQUE INDEX "CustomerInvitation_inviteTokenHash_key"
ON "CustomerInvitation"("inviteTokenHash");

CREATE INDEX "CustomerInvitation_salonId_status_createdAt_idx"
ON "CustomerInvitation"("salonId", "status", "createdAt");

CREATE INDEX "CustomerInvitation_customerId_idx"
ON "CustomerInvitation"("customerId");

CREATE INDEX "CustomerInvitation_mobile_idx"
ON "CustomerInvitation"("mobile");

CREATE INDEX "CustomerInvitation_email_idx"
ON "CustomerInvitation"("email");

CREATE INDEX "CustomerInvitation_status_expiresAt_idx"
ON "CustomerInvitation"("status", "expiresAt");

ALTER TABLE "CustomerInvitation"
ADD CONSTRAINT "CustomerInvitation_salonId_fkey"
FOREIGN KEY ("salonId") REFERENCES "Salon"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CustomerInvitation"
ADD CONSTRAINT "CustomerInvitation_customerId_fkey"
FOREIGN KEY ("customerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "CustomerInvitation"
ADD CONSTRAINT "CustomerInvitation_invitedById_fkey"
FOREIGN KEY ("invitedById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
