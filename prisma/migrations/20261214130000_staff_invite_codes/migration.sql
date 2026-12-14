ALTER TABLE "StaffInvitation"
ADD COLUMN IF NOT EXISTS "inviteCodeHash" TEXT,
ADD COLUMN IF NOT EXISTS "inviteCodeEncrypted" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "StaffInvitation_inviteCodeHash_key"
ON "StaffInvitation"("inviteCodeHash");
