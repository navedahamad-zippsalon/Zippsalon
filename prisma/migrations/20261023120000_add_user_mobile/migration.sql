ALTER TABLE "User"
ADD COLUMN "mobile" TEXT NOT NULL;

CREATE UNIQUE INDEX "User_mobile_key"
ON "User"("mobile");