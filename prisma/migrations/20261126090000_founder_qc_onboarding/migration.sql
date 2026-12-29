ALTER TYPE "OnboardingStage" ADD VALUE 'LIVE';
CREATE TYPE "FounderDecision" AS ENUM ('PENDING', 'APPROVED', 'DECLINED');

ALTER TABLE "Lead" ADD COLUMN "qcLocked" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Salon" ADD COLUMN "founderStatus" "FounderDecision",
  ADD COLUMN "founderReason" TEXT,
  ADD COLUMN "founderDecidedAt" TIMESTAMP(3),
  ADD COLUMN "founderDecidedById" UUID;
ALTER TABLE "QcSubmission" ADD COLUMN "salonId" UUID;
CREATE UNIQUE INDEX "QcSubmission_salonId_key" ON "QcSubmission"("salonId");
ALTER TABLE "QcSubmission" ADD CONSTRAINT "QcSubmission_salonId_fkey" FOREIGN KEY ("salonId") REFERENCES "Salon"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Salon" ADD CONSTRAINT "Salon_founderDecidedById_fkey" FOREIGN KEY ("founderDecidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Existing pending/forwarded submissions must obey the new editing lock too.
UPDATE "Lead" SET "qcLocked" = true WHERE "id" IN (
  SELECT "leadId" FROM "QcSubmission" WHERE "status" IN ('PENDING', 'APPROVED')
);
