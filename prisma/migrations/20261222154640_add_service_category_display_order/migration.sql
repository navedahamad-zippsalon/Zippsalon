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
