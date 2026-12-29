/*
  Warnings:

  - The values [SUPER_ADMIN,MANAGER,EMPLOYEE] on the enum `UserRole` will be removed. If these variants are still used in the database, this will fail.
  - You are about to drop the column `phone` on the `User` table. All the data in the column will be lost.

*/
-- AlterEnum
BEGIN;
CREATE TYPE "UserRole_new" AS ENUM ('FOUNDER', 'SALES_HEAD', 'REGIONAL_SALES_MANAGER', 'SALES_EXECUTIVE', 'INSIDE_SALES_EXECUTIVE', 'BUSINESS_DEVELOPMENT_EXECUTIVE', 'PARTNER_MANAGER', 'CUSTOMER_SUCCESS', 'ADMIN');
ALTER TABLE "public"."User" ALTER COLUMN "role" DROP DEFAULT;
ALTER TABLE "User" ALTER COLUMN "role" TYPE "UserRole_new" USING ("role"::text::"UserRole_new");
ALTER TYPE "UserRole" RENAME TO "UserRole_old";
ALTER TYPE "UserRole_new" RENAME TO "UserRole";
DROP TYPE "public"."UserRole_old";
ALTER TABLE "User" ALTER COLUMN "role" SET DEFAULT 'SALES_EXECUTIVE';
COMMIT;

-- DropIndex
DROP INDEX "User_phone_key";

-- AlterTable
ALTER TABLE "User" DROP COLUMN "phone",
ALTER COLUMN "role" SET DEFAULT 'SALES_EXECUTIVE';
