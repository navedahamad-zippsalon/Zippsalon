import { z } from "zod";

const booleanInput = z.preprocess(
  (value) => typeof value === "string" ? ["true", "1", "yes"].includes(value.toLowerCase()) : value,
  z.boolean(),
);

const nullableBooleanInput = z.preprocess(
  (value) => value === "" || value === undefined ? undefined :
    typeof value === "string" ? ["true", "1", "yes"].includes(value.toLowerCase()) : value,
  z.boolean().optional(),
);

export const mainCategoryCreateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  slug: z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(160).optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  imageUrl: z.string().trim().max(2048).optional().nullable(),
  status: nullableBooleanInput.optional(),
  isFeatured: nullableBooleanInput.optional(),
  showOnCustomerHome: nullableBooleanInput.optional(),
  displayOrder: z.coerce.number().int().min(0).optional(),
}).passthrough();

export const mainCategoryUpdateSchema = mainCategoryCreateSchema.partial();

export const mainCategoryStatusSchema = z.object({
  status: booleanInput,
});

export const mainCategoryListSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(120).optional(),
  status: z.enum(["active", "inactive", "all"]).optional(),
  isFeatured: z.enum(["true", "false"]).optional(),
  showOnCustomerHome: z.enum(["true", "false"]).optional(),
  sortBy: z.enum(["name", "displayOrder", "createdAt", "updatedAt"]).default("displayOrder"),
  sortOrder: z.enum(["asc", "desc"]).default("asc"),
}).passthrough();

export const mainCategoryDisplayOrderSchema = z.object({
  items: z.array(z.object({
    id: z.string().uuid(),
    displayOrder: z.number().int().min(0),
  })).min(1).max(500),
});

export const mainCategoryHomeSettingsSchema = z.object({
  enabled: booleanInput,
  maxCategories: z.coerce.number().int().min(1).max(500),
});
