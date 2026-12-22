const test = require("node:test");
const assert = require("node:assert/strict");

process.env.DATABASE_URL ||= "postgresql://test:test@localhost:5432/test";
process.env.JWT_SECRET ||= "service-category-test-secret";
process.env.APP_BASE_URL = "https://assets.zippsalon.test";

const { resolvePublicAssetUrl } = require("../dist/common/utils/public-asset.util");
const { slugify } = require("../dist/common/utils/slug.util");
const {
  createCategorySchema,
  serviceCategoryListSchema,
} = require("../dist/validators/services");

test("service category images resolve stored upload paths to absolute URLs", () => {
  assert.equal(
    resolvePublicAssetUrl("/public/uploads/categories/hair.jpg"),
    "https://assets.zippsalon.test/public/uploads/categories/hair.jpg",
  );
  assert.equal(
    resolvePublicAssetUrl("https://cdn.example.test/hair.jpg"),
    "https://cdn.example.test/hair.jpg",
  );
  assert.equal(resolvePublicAssetUrl(null), null);
  assert.equal(resolvePublicAssetUrl("javascript:alert(1)"), null);
});

test("service category validation accepts uploaded paths and display order", () => {
  const parsed = createCategorySchema.parse({
    name: "Hair",
    imageUrl: "/public/uploads/categories/hair.jpg",
    displayOrder: 4,
  });
  assert.equal(parsed.imageUrl, "/public/uploads/categories/hair.jpg");
  assert.equal(parsed.displayOrder, 4);
  assert.equal(createCategorySchema.safeParse({ name: "Hair", imageUrl: "javascript:alert(1)" }).success, false);
  assert.equal(createCategorySchema.safeParse({ name: "Hair", displayOrder: -1 }).success, false);
});

test("service category listing supports ordering by display order", () => {
  const parsed = serviceCategoryListSchema.parse({ sortBy: "displayOrder", sortOrder: "asc" });
  assert.equal(parsed.sortBy, "displayOrder");
  assert.equal(parsed.sortOrder, "asc");
});

test("category slugs are derived safely from category names", () => {
  assert.equal(slugify("Hair & Skin"), "hair-skin");
  assert.equal(slugify("Épilation"), "epilation");
});
