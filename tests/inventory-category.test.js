const test = require("node:test");
const assert = require("node:assert/strict");

process.env.DATABASE_URL ||= "postgresql://test:test@localhost:5432/test";
process.env.JWT_SECRET ||= "inventory-category-test-secret";
process.env.APP_BASE_URL = "https://assets.zippsalon.test";

const { resolveCategoryImageUrl } = require("../dist/modules/inventory/category-image.util");
const {
  categoryListQuerySchema,
  categorySchema,
} = require("../dist/modules/inventory/inventory.validation");

test("category image URLs are absolute and missing images remain null", () => {
  assert.equal(
    resolveCategoryImageUrl("/public/uploads/categories/hair.jpg"),
    "https://assets.zippsalon.test/public/uploads/categories/hair.jpg",
  );
  assert.equal(
    resolveCategoryImageUrl("https://cdn.example.test/hair.jpg"),
    "https://cdn.example.test/hair.jpg",
  );
  assert.equal(resolveCategoryImageUrl(null), null);
  assert.equal(resolveCategoryImageUrl("javascript:alert(1)"), null);
});

test("category writes accept uploaded paths and safe web URLs only", () => {
  const base = { name: "Hair Services" };
  assert.equal(categorySchema.safeParse({ ...base, imageUrl: "/public/uploads/categories/hair.jpg" }).success, true);
  assert.equal(categorySchema.safeParse({ ...base, imageUrl: "https://cdn.example.test/hair.jpg" }).success, true);
  assert.equal(categorySchema.safeParse({ ...base, imageUrl: "javascript:alert(1)" }).success, false);
  assert.equal(categorySchema.safeParse({ ...base, imageUrl: null }).success, true);
});

test("category listing validates pagination, filters, and root category selection", () => {
  const parsed = categoryListQuerySchema.parse({
    page: "2",
    limit: "15",
    status: "ACTIVE",
    parentId: "root",
    sortBy: "createdAt",
    sortOrder: "desc",
  });
  assert.equal(parsed.page, 2);
  assert.equal(parsed.limit, 15);
  assert.equal(parsed.parentId, "root");
  assert.equal(categoryListQuerySchema.safeParse({ page: "0" }).success, false);
  assert.equal(categoryListQuerySchema.safeParse({ status: "INVALID" }).success, false);
});
