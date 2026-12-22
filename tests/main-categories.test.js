const test = require("node:test");
const assert = require("node:assert/strict");

const {
  mainCategoryCreateSchema,
  mainCategoryUpdateSchema,
  mainCategoryStatusSchema,
  mainCategoryListSchema,
  mainCategoryDisplayOrderSchema,
  mainCategoryHomeSettingsSchema,
} = require("../dist/modules/main-categories/main-categories.validation");

test("main category create/update and status validation", () => {
  const create = mainCategoryCreateSchema.parse({
    name: "Hair Care",
    slug: "hair-care",
    status: "true",
    isFeatured: "false",
    showOnCustomerHome: "true",
    displayOrder: "2",
  });
  assert.equal(create.status, true);
  assert.equal(create.isFeatured, false);
  assert.equal(create.showOnCustomerHome, true);
  assert.equal(create.displayOrder, 2);
  assert.equal(mainCategoryUpdateSchema.safeParse({ slug: "Invalid Slug" }).success, false);
  assert.equal(mainCategoryStatusSchema.parse({ status: "false" }).status, false);
});

test("main category listing and display-order validation", () => {
  const list = mainCategoryListSchema.parse({
    page: "2",
    limit: "10",
    status: "active",
    sortBy: "displayOrder",
  });
  assert.equal(list.page, 2);
  assert.equal(list.limit, 10);
  assert.equal(mainCategoryDisplayOrderSchema.parse({
    items: [{ id: "00000000-0000-4000-8000-000000000001", displayOrder: 3 }],
  }).items[0].displayOrder, 3);
});

test("main category home settings require an enabled flag and valid limit", () => {
  assert.equal(mainCategoryHomeSettingsSchema.parse({ enabled: "true", maxCategories: "12" }).maxCategories, 12);
  assert.equal(mainCategoryHomeSettingsSchema.safeParse({ enabled: true, maxCategories: 0 }).success, false);
});
