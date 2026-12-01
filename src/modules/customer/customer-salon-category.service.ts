import { prisma } from "../../infrastructure/database/prisma";

export async function resolveServiceCategoryFilter(categoryId?: string, category?: string) {
  if (!categoryId && !category) return undefined;
  const categoryById = categoryId
    ? await prisma.serviceCategory.findFirst({
      where: { id: categoryId, isActive: true },
      select: { id: true },
    })
    : undefined;
  if (categoryId && !categoryById) {
    throw { status: 400, code: "INVALID_SERVICE_CATEGORY", message: "The selected service category does not exist or is inactive." };
  }
  const categoryByName = category
    ? await prisma.serviceCategory.findFirst({
      where: { name: { equals: category, mode: "insensitive" }, isActive: true },
      select: { id: true },
    })
    : undefined;
  if (category && !categoryByName) {
    throw { status: 400, code: "INVALID_SERVICE_CATEGORY", message: "The selected service category does not exist or is inactive." };
  }
  if (categoryById && categoryByName && categoryById.id !== categoryByName.id) {
    throw { status: 400, code: "AMBIGUOUS_SERVICE_CATEGORY", message: "category and categoryId must refer to the same service category." };
  }
  return categoryById?.id ?? categoryByName?.id;
}
