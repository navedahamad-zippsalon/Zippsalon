ALTER TABLE "ServiceCategory"
ADD COLUMN "vendorId" TEXT,
ADD COLUMN "createdById" TEXT,
ADD COLUMN "updatedById" TEXT,
ADD COLUMN "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

CREATE INDEX "ServiceCategory_vendorId_isActive_name_idx"
ON "ServiceCategory"("vendorId", "isActive", "name");

CREATE INDEX "ServiceCategory_isActive_name_idx"
ON "ServiceCategory"("isActive", "name");

ALTER TABLE "ServiceCategory"
ADD CONSTRAINT "ServiceCategory_vendorId_fkey"
FOREIGN KEY ("vendorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ServiceCategory"
ADD CONSTRAINT "ServiceCategory_createdById_fkey"
FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "ServiceCategory"
ADD CONSTRAINT "ServiceCategory_updatedById_fkey"
FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
