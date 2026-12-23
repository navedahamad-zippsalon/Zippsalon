import fs from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import sharp from "sharp";
import { prisma } from "../../infrastructure/database/prisma";
import { resolvePublicAssetUrl } from "../../common/utils/public-asset.util";
import { slugify } from "../../common/utils/slug.util";
import { cacheInvalidate } from "../../infrastructure/redis/cache";

const SETTINGS_ID = 1;
const categorySelect = {
  id: true,
  name: true,
  slug: true,
  description: true,
  imageUrl: true,
  displayOrder: true,
  isActive: true,
  isFeatured: true,
  showOnCustomerHome: true,
  createdAt: true,
  updatedAt: true,
  deletedAt: true,
} as const;

const presentCategory = (category: any) => {
  const image = resolvePublicAssetUrl(category.imageUrl);
  return {
    ...category,
    slug: category.slug ?? slugify(category.name) ?? null,
    image,
    status: category.isActive,
  };
};

const invalidateCategoryCaches = () => cacheInvalidate("customer:main-categories:*");

const uniqueSlug = async (name: string, requestedSlug?: string, ignoreId?: string) => {
  const base = (requestedSlug ?? slugify(name)).replace(/^-+|-+$/g, "") || "category";
  let candidate = base;
  let suffix = 2;
  while (await (prisma.serviceCategory as any).findFirst({
    where: { slug: candidate, ...(ignoreId ? { id: { not: ignoreId } } : {}), deletedAt: null },
    select: { id: true },
  })) candidate = `${base}-${suffix++}`;
  return candidate;
};

export const saveCategoryImage = async (file: Express.Multer.File) => {
  const allowed = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
  if (!allowed.has(file.mimetype)) throw { status: 400, message: "Category image must be JPEG, PNG, WEBP, or GIF." };
  if (file.size > 10 * 1024 * 1024) throw { status: 400, message: "Category image must not exceed 10 MB." };
  const directory = path.join(process.cwd(), "public", "uploads", "categories");
  await fs.mkdir(directory, { recursive: true });
  const filename = `${randomUUID()}.webp`;
  await sharp(file.buffer, { limitInputPixels: 40_000_000 }).rotate().webp({ quality: 82, smartSubsample: true })
    .toFile(path.join(directory, filename));
  return `/public/uploads/categories/${filename}`;
};

const removeCategoryImage = async (imageUrl?: string | null) => {
  if (!imageUrl?.startsWith("/public/uploads/categories/")) return;
  const filename = path.basename(imageUrl);
  if (!filename || filename !== imageUrl.slice(imageUrl.lastIndexOf("/") + 1)) return;
  await fs.unlink(path.join(process.cwd(), "public", "uploads", "categories", filename)).catch(() => undefined);
};

export const mainCategoriesService = {
  async list(query: any) {
    const page = Number(query.page ?? 1);
    const limit = Number(query.limit ?? 20);
    const skip = (page - 1) * limit;
    const where: any = { deletedAt: null, vendorId: null };
    if (query.search) where.name = { contains: query.search.trim(), mode: "insensitive" };
    if (query.status === "active") where.isActive = true;
    if (query.status === "inactive") where.isActive = false;
    if (query.isFeatured) where.isFeatured = query.isFeatured === "true";
    if (query.showOnCustomerHome) where.showOnCustomerHome = query.showOnCustomerHome === "true";
    const direction = query.sortOrder ?? "asc";
    const sortBy = query.sortBy ?? "displayOrder";
    const [items, total] = await Promise.all([
      (prisma.serviceCategory as any).findMany({
        where,
        select: categorySelect,
        skip,
        take: limit,
        orderBy: [{ [sortBy]: direction }, { id: "asc" }],
      }),
      (prisma.serviceCategory as any).count({ where }),
    ]);
    return {
      categories: items.map(presentCategory),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit), hasNextPage: page * limit < total, hasPreviousPage: page > 1 },
    };
  },

  async get(id: string) {
    const category = await (prisma.serviceCategory as any).findFirst({ where: { id, deletedAt: null, vendorId: null }, select: categorySelect });
    if (!category) throw { status: 404, message: "Main category not found." };
    return presentCategory(category);
  },

  async create(input: any, userId: string, imageFile?: Express.Multer.File) {
    if (await (prisma.serviceCategory as any).findFirst({ where: { name: { equals: input.name, mode: "insensitive" }, deletedAt: null }, select: { id: true } })) {
      throw { status: 409, message: "Category name already exists." };
    }
    const slug = await uniqueSlug(input.name, input.slug);
    const imageUrl = imageFile ? await saveCategoryImage(imageFile) : input.imageUrl ?? null;
    const max = await (prisma.serviceCategory as any).aggregate({ where: { vendorId: null, deletedAt: null }, _max: { displayOrder: true } });
    const category = await (prisma.serviceCategory as any).create({
      data: {
        name: input.name,
        slug,
        description: input.description ?? null,
        imageUrl,
        displayOrder: input.displayOrder ?? (max._max.displayOrder ?? -1) + 1,
        isActive: input.status ?? true,
        isFeatured: input.isFeatured ?? false,
        showOnCustomerHome: input.showOnCustomerHome ?? true,
        vendorId: null,
        createdById: userId,
      },
      select: categorySelect,
    });
    await invalidateCategoryCaches();
    return presentCategory(category);
  },

  async update(id: string, input: any, userId: string, imageFile?: Express.Multer.File) {
    const existing = await (prisma.serviceCategory as any).findFirst({ where: { id, deletedAt: null, vendorId: null } });
    if (!existing) throw { status: 404, message: "Main category not found." };
    if (input.name && input.name !== existing.name) {
      const duplicate = await (prisma.serviceCategory as any).findFirst({ where: { name: { equals: input.name, mode: "insensitive" }, id: { not: id }, deletedAt: null }, select: { id: true } });
      if (duplicate) throw { status: 409, message: "Category name already exists." };
    }
    let imageUrl = existing.imageUrl;
    if (imageFile) imageUrl = await saveCategoryImage(imageFile);
    else if (input.imageUrl !== undefined) imageUrl = input.imageUrl || null;
    const slug = input.slug !== undefined ? await uniqueSlug(input.name ?? existing.name, input.slug, id) : existing.slug ?? await uniqueSlug(existing.name, undefined, id);
    const data: any = {
      ...(input.name !== undefined ? { name: input.name } : {}),
      slug,
      description: input.description !== undefined ? input.description : existing.description,
      imageUrl,
      ...(input.displayOrder !== undefined ? { displayOrder: input.displayOrder } : {}),
      ...(input.status !== undefined ? { isActive: input.status } : {}),
      ...(input.isFeatured !== undefined ? { isFeatured: input.isFeatured } : {}),
      ...(input.showOnCustomerHome !== undefined ? { showOnCustomerHome: input.showOnCustomerHome } : {}),
      updatedById: userId,
    };
    const category = await (prisma.serviceCategory as any).update({ where: { id }, data, select: categorySelect });
    if (imageFile && existing.imageUrl !== imageUrl) await removeCategoryImage(existing.imageUrl);
    await invalidateCategoryCaches();
    return presentCategory(category);
  },

  async setStatus(id: string, status: boolean, userId: string) {
    const existing = await (prisma.serviceCategory as any).findFirst({ where: { id, deletedAt: null, vendorId: null } });
    if (!existing) throw { status: 404, message: "Main category not found." };
    const category = await (prisma.serviceCategory as any).update({ where: { id }, data: { isActive: status, updatedById: userId }, select: categorySelect });
    await invalidateCategoryCaches();
    return presentCategory(category);
  },

  async softDelete(id: string, userId: string) {
    const existing = await (prisma.serviceCategory as any).findFirst({ where: { id, deletedAt: null, vendorId: null } });
    if (!existing) throw { status: 404, message: "Main category not found." };
    await (prisma.serviceCategory as any).update({ where: { id }, data: { deletedAt: new Date(), isActive: false, updatedById: userId } });
    await invalidateCategoryCaches();
    return { id };
  },

  async setDisplayOrder(items: Array<{ id: string; displayOrder: number }>, userId: string) {
    const ids = items.map(({ id }) => id);
    const count = await (prisma.serviceCategory as any).count({ where: { id: { in: ids }, deletedAt: null, vendorId: null } });
    if (count !== ids.length) throw { status: 400, message: "One or more category IDs are invalid." };
    await prisma.$transaction(items.map(({ id, displayOrder }) => (prisma.serviceCategory as any).update({
      where: { id },
      data: { displayOrder, updatedById: userId },
    })));
    await invalidateCategoryCaches();
  },

  async getHomeSettings() {
    return (prisma as any).customerHomeCategorySettings.upsert({
      where: { id: SETTINGS_ID },
      update: {},
      create: { id: SETTINGS_ID, enabled: true, maxCategories: 8 },
    });
  },

  async updateHomeSettings(input: { enabled: boolean; maxCategories: number }) {
    const settings = await (prisma as any).customerHomeCategorySettings.upsert({
      where: { id: SETTINGS_ID },
      update: input,
      create: { id: SETTINGS_ID, ...input },
    });
    await invalidateCategoryCaches();
    return settings;
  },

  async customerList(limitOverride?: number, includeAll = false) {
    if (includeAll) {
      const [totalCategories, categories] = await Promise.all([
        (prisma.serviceCategory as any).count({ where: { deletedAt: null, vendorId: null, isActive: true } }),
        (prisma.serviceCategory as any).findMany({
          where: { deletedAt: null, vendorId: null, isActive: true },
          select: categorySelect,
          orderBy: [{ displayOrder: "asc" }, { name: "asc" }, { id: "asc" }],
        }),
      ]);
      const settings = await this.getHomeSettings();
      return { settings, totalCategories, displayedCategories: categories.length, categories: categories.map(presentCategory) };
    }
    const settings = await this.getHomeSettings();
    if (!settings.enabled) return { settings, totalCategories: 0, displayedCategories: 0, categories: [] };
    const [totalCategories, categories] = await Promise.all([
      (prisma.serviceCategory as any).count({ where: { deletedAt: null, vendorId: null, isActive: true, showOnCustomerHome: true } }),
      (prisma.serviceCategory as any).findMany({
        where: { deletedAt: null, vendorId: null, isActive: true, showOnCustomerHome: true },
        select: categorySelect,
        orderBy: [{ displayOrder: "asc" }, { name: "asc" }, { id: "asc" }],
        take: limitOverride ?? settings.maxCategories,
      }),
    ]);
    return { settings, totalCategories, displayedCategories: categories.length, categories: categories.map(presentCategory) };
  },

  async customerGet(id: string) {
    const category = await (prisma.serviceCategory as any).findFirst({
      where: { id, deletedAt: null, vendorId: null, isActive: true, showOnCustomerHome: true },
      select: categorySelect,
    });
    if (!category) throw { status: 404, message: "Main category not found." };
    return presentCategory(category);
  },
};
