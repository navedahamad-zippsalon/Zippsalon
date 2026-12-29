CREATE TYPE "QcStatus" AS ENUM ('PENDING', 'APPROVED', 'DECLINED');

CREATE TABLE "QcSubmission" (
    "id" UUID NOT NULL,
    "leadId" UUID NOT NULL,
    "status" "QcStatus" NOT NULL DEFAULT 'PENDING',
    "salon" TEXT NOT NULL,
    "city" TEXT,
    "salespersonName" TEXT NOT NULL,
    "salesExecId" UUID NOT NULL,
    "submittedById" UUID,
    "reviewedById" UUID,
    "reviewerName" TEXT,
    "reason" TEXT,
    "snapshot" JSONB NOT NULL,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedAt" TIMESTAMP(3),
    CONSTRAINT "QcSubmission_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "QcSubmission_status_submittedAt_idx" ON "QcSubmission"("status", "submittedAt");
CREATE INDEX "QcSubmission_leadId_submittedAt_idx" ON "QcSubmission"("leadId", "submittedAt");
-- Declined attempts remain in history. A lead can have only one pending or approved submission.
CREATE UNIQUE INDEX "QcSubmission_active_lead_key" ON "QcSubmission"("leadId") WHERE "status" IN ('PENDING', 'APPROVED');

ALTER TABLE "QcSubmission" ADD CONSTRAINT "QcSubmission_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "QcSubmission" ADD CONSTRAINT "QcSubmission_submittedById_fkey" FOREIGN KEY ("submittedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "QcSubmission" ADD CONSTRAINT "QcSubmission_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
