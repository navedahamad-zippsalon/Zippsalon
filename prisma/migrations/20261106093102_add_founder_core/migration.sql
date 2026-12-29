-- CreateEnum
CREATE TYPE "SalonStatus" AS ENUM ('ON_TRACK', 'DELAYED');

-- CreateEnum
CREATE TYPE "OnboardingStage" AS ENUM ('WAITING', 'KYC_PENDING', 'AGREEMENT_PENDING', 'QC_PENDING', 'GO_LIVE');

-- CreateTable
CREATE TABLE "Salon" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "owner" TEXT NOT NULL,
    "mobile" TEXT NOT NULL,
    "email" TEXT,
    "city" TEXT NOT NULL,
    "region" TEXT,
    "address" TEXT,
    "gst" TEXT,
    "plan" TEXT DEFAULT 'growth',
    "status" "SalonStatus" NOT NULL DEFAULT 'ON_TRACK',
    "onboardingStage" "OnboardingStage" NOT NULL DEFAULT 'WAITING',
    "daysInStage" INTEGER NOT NULL DEFAULT 0,
    "stageEnteredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "goLiveAt" TIMESTAMP(3),
    "ownerExecId" UUID,
    "leadId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Salon_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CalendarEvent" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "sub" TEXT,
    "startAt" TIMESTAMP(3) NOT NULL,
    "endAt" TIMESTAMP(3) NOT NULL,
    "type" TEXT NOT NULL,
    "color" TEXT,
    "allDay" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CalendarEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MetricSnapshot" (
    "id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "metricKey" TEXT NOT NULL,
    "value" DECIMAL(14,2) NOT NULL,
    "dimensions" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MetricSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Salon_onboardingStage_idx" ON "Salon"("onboardingStage");

-- CreateIndex
CREATE INDEX "Salon_status_idx" ON "Salon"("status");

-- CreateIndex
CREATE INDEX "Salon_city_idx" ON "Salon"("city");

-- CreateIndex
CREATE INDEX "Salon_ownerExecId_idx" ON "Salon"("ownerExecId");

-- CreateIndex
CREATE INDEX "CalendarEvent_userId_startAt_idx" ON "CalendarEvent"("userId", "startAt");

-- CreateIndex
CREATE INDEX "MetricSnapshot_metricKey_date_idx" ON "MetricSnapshot"("metricKey", "date");

-- CreateIndex
CREATE UNIQUE INDEX "MetricSnapshot_date_metricKey_key" ON "MetricSnapshot"("date", "metricKey");

-- AddForeignKey
ALTER TABLE "Salon" ADD CONSTRAINT "Salon_ownerExecId_fkey" FOREIGN KEY ("ownerExecId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarEvent" ADD CONSTRAINT "CalendarEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
