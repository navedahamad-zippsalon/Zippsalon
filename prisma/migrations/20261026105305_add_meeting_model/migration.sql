-- CreateEnum
CREATE TYPE "MeetingType" AS ENUM ('OFFLINE_VISIT', 'GOOGLE_MEET', 'ZOOM');

-- CreateEnum
CREATE TYPE "MeetingStatus" AS ENUM ('SCHEDULED', 'COMPLETED', 'NO_SHOW', 'CANCELLED');

-- CreateTable
CREATE TABLE "Meeting" (
    "id" UUID NOT NULL,
    "leadId" UUID NOT NULL,
    "execId" UUID,
    "date" DATE NOT NULL,
    "time" TEXT NOT NULL,
    "type" "MeetingType" NOT NULL,
    "linkOrLocation" TEXT,
    "notes" TEXT,
    "status" "MeetingStatus" NOT NULL DEFAULT 'SCHEDULED',
    "outcome" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Meeting_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Meeting_leadId_idx" ON "Meeting"("leadId");

-- CreateIndex
CREATE INDEX "Meeting_execId_idx" ON "Meeting"("execId");

-- CreateIndex
CREATE INDEX "Meeting_date_idx" ON "Meeting"("date");

-- CreateIndex
CREATE INDEX "Meeting_status_idx" ON "Meeting"("status");

-- AddForeignKey
ALTER TABLE "Meeting" ADD CONSTRAINT "Meeting_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Meeting" ADD CONSTRAINT "Meeting_execId_fkey" FOREIGN KEY ("execId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
