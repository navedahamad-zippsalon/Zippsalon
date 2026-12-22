ALTER TABLE "ServiceCategory"
ADD COLUMN "displayOrder" INTEGER NOT NULL DEFAULT 0;

WITH ranked_categories AS (
  SELECT
    "id",
    ROW_NUMBER() OVER (ORDER BY "name" ASC, "id" ASC) - 1 AS "displayOrder"
  FROM "ServiceCategory"
)
UPDATE "ServiceCategory" AS category
SET "displayOrder" = ranked_categories."displayOrder"
FROM ranked_categories
WHERE category."id" = ranked_categories."id";

ALTER TABLE "ServiceCategory"
  ADD COLUMN "slug" TEXT,
  ADD COLUMN "isFeatured" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "showOnCustomerHome" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "deletedAt" TIMESTAMP(3);

-- Rebuild each category slug with a deterministic suffix for any collisions.
WITH base AS (
  SELECT
    "id",
    "name",
    lower(regexp_replace(regexp_replace(COALESCE("name", ''), '[^a-zA-Z0-9]+', '-', 'g'), '^-|-$', '', 'g')) AS "base"
  FROM "ServiceCategory"
),
numbered AS (
  SELECT
    "id",
    CASE
      WHEN "base" = '' THEN 'category-' || substr("id", 1, 8)
      ELSE "base"
    END AS "base",
    row_number() OVER (PARTITION BY CASE WHEN "base" = '' THEN 'category-' || substr("id", 1, 8) ELSE "base" END ORDER BY "id") AS "occurrence"
  FROM base
),
slugs AS (
  SELECT
    "id",
    "base" || CASE WHEN "occurrence" > 1 THEN '-' || ("occurrence" - 1)::TEXT ELSE '' END AS "slug"
  FROM numbered
)
UPDATE "ServiceCategory" AS category
SET "slug" = slugs."slug"
FROM slugs
WHERE category."id" = slugs."id";

CREATE UNIQUE INDEX "ServiceCategory_slug_key" ON "ServiceCategory"("slug");

CREATE TABLE "CustomerHomeCategorySettings" (
  "id" INTEGER NOT NULL DEFAULT 1,
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "maxCategories" INTEGER NOT NULL DEFAULT 8,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CustomerHomeCategorySettings_pkey" PRIMARY KEY ("id")
);

INSERT INTO "CustomerHomeCategorySettings" ("id", "enabled", "maxCategories", "updatedAt")
VALUES (1, true, 8, CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;
