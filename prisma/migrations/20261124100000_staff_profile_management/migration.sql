CREATE TYPE "StaffEmploymentType" AS ENUM ('FULL_TIME', 'PART_TIME', 'CONTRACT', 'FREELANCER');
CREATE TYPE "StaffEmploymentStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'ON_LEAVE', 'SUSPENDED');
CREATE TYPE "StaffSalaryType" AS ENUM ('FIXED', 'HOURLY', 'DAILY', 'COMMISSION_BASED');
CREATE TYPE "StaffPaymentFrequency" AS ENUM ('MONTHLY', 'WEEKLY', 'DAILY');
CREATE TYPE "StaffPaymentMethod" AS ENUM ('BANK_TRANSFER', 'CASH', 'UPI', 'CHEQUE', 'OTHER');
CREATE TYPE "StaffSalaryStatus" AS ENUM ('ACTIVE', 'ON_HOLD', 'ENDED');
CREATE TYPE "StaffCommissionType" AS ENUM ('PERCENTAGE', 'FIXED_PER_SERVICE', 'SERVICE_WISE', 'CATEGORY_WISE');
CREATE TYPE "StaffCommissionRateType" AS ENUM ('PERCENTAGE', 'FIXED');
CREATE TYPE "StaffCommissionPayoutStatus" AS ENUM ('PENDING', 'PROCESSING', 'PAID', 'REVERSED');
CREATE TYPE "StaffDocumentType" AS ENUM ('AADHAAR', 'PAN', 'ADDRESS_PROOF', 'PROFESSIONAL_CERTIFICATE', 'EXPERIENCE_LETTER', 'BANK_PROOF', 'EMPLOYMENT_AGREEMENT', 'OTHER');
CREATE TYPE "StaffDocumentVerificationStatus" AS ENUM ('PENDING', 'VERIFIED', 'REJECTED');

CREATE TABLE "StaffProfile" (
    "id" TEXT NOT NULL,
    "staffUserId" TEXT NOT NULL,
    "vendorId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "profilePhotoUrl" TEXT,
    "whatsappNumber" TEXT,
    "alternateMobileNumber" TEXT,
    "address" TEXT,
    "country" TEXT,
    "state" TEXT,
    "city" TEXT,
    "pincode" TEXT,
    "emergencyContactName" TEXT,
    "emergencyContactNumber" TEXT,
    "emergencyRelationship" TEXT,
    "designation" TEXT,
    "jobRole" TEXT,
    "department" TEXT,
    "employmentType" "StaffEmploymentType",
    "joiningDate" DATE NOT NULL,
    "reportingManagerId" TEXT,
    "employmentStatus" "StaffEmploymentStatus" NOT NULL DEFAULT 'ACTIVE',
    "experienceYears" DECIMAL(5,2),
    "previousCompany" TEXT,
    "previousDesignation" TEXT,
    "description" TEXT,
    "specialization" TEXT,
    "skills" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "serviceCategoryIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "certifications" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "professionalQualification" TEXT,
    "languagesKnown" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "bio" TEXT,
    "portfolioImages" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "StaffProfile_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "StaffService" (
    "id" TEXT NOT NULL,
    "staffProfileId" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "StaffService_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "StaffSalaryDetails" (
    "id" TEXT NOT NULL,
    "staffProfileId" TEXT NOT NULL,
    "salaryType" "StaffSalaryType" NOT NULL,
    "basicSalary" DECIMAL(12,2),
    "allowances" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "incentives" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "paymentFrequency" "StaffPaymentFrequency",
    "paymentMethod" "StaffPaymentMethod",
    "effectiveDate" DATE NOT NULL,
    "status" "StaffSalaryStatus" NOT NULL DEFAULT 'ACTIVE',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "StaffSalaryDetails_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "StaffCommissionConfig" (
    "id" TEXT NOT NULL,
    "staffProfileId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "commissionType" "StaffCommissionType" NOT NULL DEFAULT 'PERCENTAGE',
    "defaultCommissionPercent" DECIMAL(5,2),
    "defaultFixedCommission" DECIMAL(12,2),
    "effectiveDate" DATE NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "StaffCommissionConfig_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "StaffCommissionRule" (
    "id" TEXT NOT NULL,
    "configId" TEXT NOT NULL,
    "serviceId" TEXT,
    "categoryId" TEXT,
    "rateType" "StaffCommissionRateType" NOT NULL,
    "rate" DECIMAL(12,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "StaffCommissionRule_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "StaffCommissionTransaction" (
    "id" TEXT NOT NULL,
    "staffProfileId" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "bookingServiceId" TEXT NOT NULL,
    "serviceId" TEXT,
    "transactionAmount" DECIMAL(12,2) NOT NULL,
    "commissionRate" DECIMAL(12,2) NOT NULL,
    "commissionType" "StaffCommissionRateType" NOT NULL,
    "commissionAmount" DECIMAL(12,2) NOT NULL,
    "transactionDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approvalStatus" "BookingFinanceApprovalStatus" NOT NULL DEFAULT 'PENDING',
    "payoutStatus" "StaffCommissionPayoutStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "StaffCommissionTransaction_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "StaffWorkingSchedule" (
    "id" TEXT NOT NULL,
    "staffProfileId" TEXT NOT NULL,
    "workingDays" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "weeklyOffDays" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "shiftStartTime" TEXT,
    "shiftEndTime" TEXT,
    "breakStartTime" TEXT,
    "breakEndTime" TEXT,
    "leaveEligibility" BOOLEAN NOT NULL DEFAULT true,
    "appointmentAvailability" BOOLEAN NOT NULL DEFAULT true,
    "maximumDailyBookings" INTEGER,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "StaffWorkingSchedule_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "StaffDocument" (
    "id" TEXT NOT NULL,
    "staffProfileId" TEXT NOT NULL,
    "documentType" "StaffDocumentType" NOT NULL,
    "encryptedDocumentNumber" TEXT,
    "storageKey" TEXT NOT NULL,
    "originalFileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "verificationStatus" "StaffDocumentVerificationStatus" NOT NULL DEFAULT 'PENDING',
    "expiryDate" DATE,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "StaffDocument_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "SalonStaff" ADD COLUMN "staffProfileId" TEXT;

INSERT INTO "StaffProfile" (
    "id", "staffUserId", "vendorId", "employeeId", "joiningDate", "createdAt", "updatedAt"
)
SELECT
    substr(hash, 1, 8) || '-' || substr(hash, 9, 4) || '-' || substr(hash, 13, 4) || '-' ||
        substr(hash, 17, 4) || '-' || substr(hash, 21, 12),
    grouped."userId",
    grouped."vendorId",
    'EMP-' || upper(hash),
    grouped."joiningDate",
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
FROM (
    SELECT
        staff."userId",
        COALESCE(parent."ownerId", salon."ownerId") AS "vendorId",
        MIN(staff."createdAt")::date AS "joiningDate",
        md5(COALESCE(parent."ownerId", salon."ownerId") || ':' || staff."userId") AS hash
    FROM "SalonStaff" staff
    JOIN "Salon" salon ON salon."id" = staff."salonId"
    LEFT JOIN "Salon" parent ON parent."id" = salon."parentId"
    GROUP BY staff."userId", COALESCE(parent."ownerId", salon."ownerId")
) grouped;

UPDATE "SalonStaff" staff
SET "staffProfileId" = profile."id"
FROM "StaffProfile" profile
WHERE profile."staffUserId" = staff."userId"
  AND profile."vendorId" = (
      SELECT COALESCE(parent."ownerId", salon."ownerId")
      FROM "Salon" salon
      LEFT JOIN "Salon" parent ON parent."id" = salon."parentId"
      WHERE salon."id" = staff."salonId"
  );

CREATE UNIQUE INDEX "StaffProfile_vendorId_staffUserId_key" ON "StaffProfile"("vendorId", "staffUserId");
CREATE UNIQUE INDEX "StaffProfile_vendorId_employeeId_key" ON "StaffProfile"("vendorId", "employeeId");
CREATE INDEX "StaffProfile_vendorId_employmentStatus_createdAt_idx" ON "StaffProfile"("vendorId", "employmentStatus", "createdAt");
CREATE INDEX "StaffProfile_reportingManagerId_idx" ON "StaffProfile"("reportingManagerId");
CREATE UNIQUE INDEX "StaffService_staffProfileId_serviceId_key" ON "StaffService"("staffProfileId", "serviceId");
CREATE INDEX "StaffService_serviceId_idx" ON "StaffService"("serviceId");
CREATE UNIQUE INDEX "StaffSalaryDetails_staffProfileId_key" ON "StaffSalaryDetails"("staffProfileId");
CREATE UNIQUE INDEX "StaffCommissionConfig_staffProfileId_key" ON "StaffCommissionConfig"("staffProfileId");
CREATE UNIQUE INDEX "StaffCommissionRule_configId_serviceId_key" ON "StaffCommissionRule"("configId", "serviceId");
CREATE UNIQUE INDEX "StaffCommissionRule_configId_categoryId_key" ON "StaffCommissionRule"("configId", "categoryId");
CREATE INDEX "StaffCommissionRule_serviceId_idx" ON "StaffCommissionRule"("serviceId");
CREATE INDEX "StaffCommissionRule_categoryId_idx" ON "StaffCommissionRule"("categoryId");
CREATE UNIQUE INDEX "StaffCommissionTransaction_bookingServiceId_key" ON "StaffCommissionTransaction"("bookingServiceId");
CREATE INDEX "StaffCommissionTransaction_staffProfileId_transactionDate_idx" ON "StaffCommissionTransaction"("staffProfileId", "transactionDate");
CREATE INDEX "StaffCommissionTransaction_bookingId_idx" ON "StaffCommissionTransaction"("bookingId");
CREATE INDEX "StaffCommissionTransaction_approvalStatus_payoutStatus_idx" ON "StaffCommissionTransaction"("approvalStatus", "payoutStatus");
CREATE UNIQUE INDEX "StaffWorkingSchedule_staffProfileId_key" ON "StaffWorkingSchedule"("staffProfileId");
CREATE UNIQUE INDEX "StaffDocument_storageKey_key" ON "StaffDocument"("storageKey");
CREATE INDEX "StaffDocument_staffProfileId_documentType_idx" ON "StaffDocument"("staffProfileId", "documentType");
CREATE INDEX "SalonStaff_staffProfileId_idx" ON "SalonStaff"("staffProfileId");

ALTER TABLE "StaffProfile" ADD CONSTRAINT "StaffProfile_staffUserId_fkey"
    FOREIGN KEY ("staffUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StaffProfile" ADD CONSTRAINT "StaffProfile_vendorId_fkey"
    FOREIGN KEY ("vendorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StaffProfile" ADD CONSTRAINT "StaffProfile_reportingManagerId_fkey"
    FOREIGN KEY ("reportingManagerId") REFERENCES "StaffProfile"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "SalonStaff" ADD CONSTRAINT "SalonStaff_staffProfileId_fkey"
    FOREIGN KEY ("staffProfileId") REFERENCES "StaffProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StaffService" ADD CONSTRAINT "StaffService_staffProfileId_fkey"
    FOREIGN KEY ("staffProfileId") REFERENCES "StaffProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StaffService" ADD CONSTRAINT "StaffService_serviceId_fkey"
    FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StaffSalaryDetails" ADD CONSTRAINT "StaffSalaryDetails_staffProfileId_fkey"
    FOREIGN KEY ("staffProfileId") REFERENCES "StaffProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StaffCommissionConfig" ADD CONSTRAINT "StaffCommissionConfig_staffProfileId_fkey"
    FOREIGN KEY ("staffProfileId") REFERENCES "StaffProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StaffCommissionRule" ADD CONSTRAINT "StaffCommissionRule_configId_fkey"
    FOREIGN KEY ("configId") REFERENCES "StaffCommissionConfig"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StaffCommissionRule" ADD CONSTRAINT "StaffCommissionRule_serviceId_fkey"
    FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StaffCommissionRule" ADD CONSTRAINT "StaffCommissionRule_categoryId_fkey"
    FOREIGN KEY ("categoryId") REFERENCES "ServiceCategory"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StaffCommissionTransaction" ADD CONSTRAINT "StaffCommissionTransaction_staffProfileId_fkey"
    FOREIGN KEY ("staffProfileId") REFERENCES "StaffProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StaffCommissionTransaction" ADD CONSTRAINT "StaffCommissionTransaction_bookingId_fkey"
    FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StaffCommissionTransaction" ADD CONSTRAINT "StaffCommissionTransaction_bookingServiceId_fkey"
    FOREIGN KEY ("bookingServiceId") REFERENCES "BookingService"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StaffCommissionTransaction" ADD CONSTRAINT "StaffCommissionTransaction_serviceId_fkey"
    FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "StaffWorkingSchedule" ADD CONSTRAINT "StaffWorkingSchedule_staffProfileId_fkey"
    FOREIGN KEY ("staffProfileId") REFERENCES "StaffProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StaffDocument" ADD CONSTRAINT "StaffDocument_staffProfileId_fkey"
    FOREIGN KEY ("staffProfileId") REFERENCES "StaffProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
