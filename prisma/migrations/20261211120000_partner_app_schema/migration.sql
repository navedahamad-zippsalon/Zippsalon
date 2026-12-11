ALTER TYPE "AttendanceStatus" ADD VALUE 'ON_LEAVE';
ALTER TYPE "BookingSource" ADD VALUE 'FRONT_DESK';
ALTER TYPE "BookingSource" ADD VALUE 'STAFF_APP';

ALTER TABLE "Salon"
  ADD COLUMN "attendanceGeofenceMeters" INTEGER DEFAULT 150,
  ADD COLUMN "lateGraceMinutes" INTEGER NOT NULL DEFAULT 10,
  ADD COLUMN "showLeaderboardRevenueToStaff" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "Attendance"
  ADD COLUMN "isLate" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "lateByMinutes" INTEGER,
  ADD COLUMN "checkInLatitude" DOUBLE PRECISION,
  ADD COLUMN "checkInLongitude" DOUBLE PRECISION,
  ADD COLUMN "checkInDistanceMeters" INTEGER,
  ADD COLUMN "leaveRequestId" TEXT;

CREATE TYPE "StaffLeaveRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED');
CREATE TYPE "StaffLeaveType" AS ENUM ('CASUAL', 'SICK', 'EARNED', 'UNPAID');
CREATE TYPE "StaffDeductionType" AS ENUM ('ADVANCE', 'DAMAGE', 'PENALTY', 'OTHER');
CREATE TYPE "StaffDeductionStatus" AS ENUM ('PENDING', 'APPLIED', 'CANCELLED');
CREATE TYPE "SupportTicketStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED');
CREATE TYPE "SupportTicketPriority" AS ENUM ('LOW', 'NORMAL', 'HIGH', 'URGENT');
CREATE TYPE "DevicePushPlatform" AS ENUM ('ANDROID', 'IOS', 'WEB');

CREATE TABLE "StaffLeavePolicy" (
  "id" TEXT NOT NULL,
  "salonId" TEXT NOT NULL,
  "casualDays" INTEGER NOT NULL DEFAULT 12,
  "sickDays" INTEGER NOT NULL DEFAULT 6,
  "earnedDays" INTEGER NOT NULL DEFAULT 15,
  "cycleStartMonth" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "StaffLeavePolicy_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "StaffLeaveRequest" (
  "id" TEXT NOT NULL,
  "salonId" TEXT NOT NULL,
  "staffId" TEXT NOT NULL,
  "type" "StaffLeaveType" NOT NULL,
  "startDate" DATE NOT NULL,
  "endDate" DATE NOT NULL,
  "days" DECIMAL(4,1) NOT NULL,
  "halfDay" BOOLEAN NOT NULL DEFAULT false,
  "reason" TEXT,
  "status" "StaffLeaveRequestStatus" NOT NULL DEFAULT 'PENDING',
  "decidedById" TEXT,
  "decidedAt" TIMESTAMP(3),
  "decisionNote" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "StaffLeaveRequest_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "StaffDeduction" (
  "id" TEXT NOT NULL,
  "salonId" TEXT NOT NULL,
  "staffId" TEXT NOT NULL,
  "type" "StaffDeductionType" NOT NULL DEFAULT 'OTHER',
  "amount" DECIMAL(12,2) NOT NULL,
  "note" TEXT,
  "effectiveMonth" TEXT NOT NULL,
  "status" "StaffDeductionStatus" NOT NULL DEFAULT 'PENDING',
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "StaffDeduction_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Notification" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "salonId" TEXT,
  "type" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "data" JSONB,
  "readAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "DevicePushToken" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "token" TEXT NOT NULL,
  "platform" "DevicePushPlatform" NOT NULL,
  "appVariant" TEXT NOT NULL,
  "lastSeenAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "DevicePushToken_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SupportTicket" (
  "id" TEXT NOT NULL,
  "ticketNo" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "salonId" TEXT,
  "category" TEXT NOT NULL,
  "subject" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "status" "SupportTicketStatus" NOT NULL DEFAULT 'OPEN',
  "priority" "SupportTicketPriority" NOT NULL DEFAULT 'NORMAL',
  "resolvedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SupportTicket_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "StaffLeavePolicy_salonId_key" ON "StaffLeavePolicy"("salonId");
CREATE INDEX "StaffLeaveRequest_salonId_status_startDate_idx" ON "StaffLeaveRequest"("salonId", "status", "startDate");
CREATE INDEX "StaffLeaveRequest_staffId_startDate_idx" ON "StaffLeaveRequest"("staffId", "startDate");
CREATE INDEX "StaffDeduction_staffId_effectiveMonth_idx" ON "StaffDeduction"("staffId", "effectiveMonth");
CREATE INDEX "Notification_userId_readAt_createdAt_idx" ON "Notification"("userId", "readAt", "createdAt");
CREATE UNIQUE INDEX "DevicePushToken_token_key" ON "DevicePushToken"("token");
CREATE UNIQUE INDEX "SupportTicket_ticketNo_key" ON "SupportTicket"("ticketNo");
CREATE INDEX "SupportTicket_userId_status_createdAt_idx" ON "SupportTicket"("userId", "status", "createdAt");
CREATE INDEX "SupportTicket_salonId_status_createdAt_idx" ON "SupportTicket"("salonId", "status", "createdAt");
CREATE INDEX "Attendance_leaveRequestId_idx" ON "Attendance"("leaveRequestId");

ALTER TABLE "StaffLeavePolicy"
  ADD CONSTRAINT "StaffLeavePolicy_salonId_fkey"
  FOREIGN KEY ("salonId") REFERENCES "Salon"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StaffLeaveRequest"
  ADD CONSTRAINT "StaffLeaveRequest_salonId_fkey"
  FOREIGN KEY ("salonId") REFERENCES "Salon"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "StaffLeaveRequest_staffId_fkey"
  FOREIGN KEY ("staffId") REFERENCES "SalonStaff"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "StaffLeaveRequest_decidedById_fkey"
  FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "StaffDeduction"
  ADD CONSTRAINT "StaffDeduction_salonId_fkey"
  FOREIGN KEY ("salonId") REFERENCES "Salon"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "StaffDeduction_staffId_fkey"
  FOREIGN KEY ("staffId") REFERENCES "SalonStaff"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "StaffDeduction_createdById_fkey"
  FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Notification"
  ADD CONSTRAINT "Notification_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "Notification_salonId_fkey"
  FOREIGN KEY ("salonId") REFERENCES "Salon"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "DevicePushToken"
  ADD CONSTRAINT "DevicePushToken_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SupportTicket"
  ADD CONSTRAINT "SupportTicket_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "SupportTicket_salonId_fkey"
  FOREIGN KEY ("salonId") REFERENCES "Salon"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Attendance"
  ADD CONSTRAINT "Attendance_leaveRequestId_fkey"
  FOREIGN KEY ("leaveRequestId") REFERENCES "StaffLeaveRequest"("id") ON DELETE SET NULL ON UPDATE CASCADE;
