import { z } from "zod";
import { InventoryConsumptionUnit } from "@prisma/client";

const parseJson = (value: unknown) => {
    if (typeof value !== "string") return value;
    try {
        return JSON.parse(value);
    } catch {
        return value;
    }
};

const serviceInventoryMappingSchema = z.object({
    stockId: z.string().uuid().optional(),
    productId: z.string().uuid().optional(),
    variantId: z.string().uuid().optional(),
    branchId: z.string().uuid().nullable().optional(),
    quantityPerService: z.number().positive().or(z.string().regex(/^\d+(\.\d{1,6})?$/))
        .refine((value) => Number.isFinite(Number(value)) && Number(value) <= 99_999_999.999999, "Consumption quantity exceeds the supported range")
        .optional(),
    unit: z.nativeEnum(InventoryConsumptionUnit).optional(),
    isActive: z.boolean().optional(),
    consumptionNotes: z.string().trim().max(500).optional(),
}).refine((value) => Boolean(value.stockId || value.productId), {
    message: "A stockId or productId is required.",
});

const normalizedMappings = (value: unknown) => {
    const parsed = parseJson(value);
    const rows = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === "object" && "items" in parsed && Array.isArray(parsed.items)
            ? parsed.items
            : parsed;
    if (!Array.isArray(rows)) return rows;
    return rows.map((row) => {
        if (!row || typeof row !== "object" || Array.isArray(row)) return row;
        const mapping = { ...row } as Record<string, unknown>;
        if (mapping.quantityPerService === undefined) {
            mapping.quantityPerService = mapping.quantity ?? mapping.consumptionQuantity;
        }
        if (mapping.variantId === undefined) mapping.variantId = mapping.productVariantId;
        return mapping;
    });
};

export const serviceInventoryMappingsSchema = z.preprocess(
    (value) => {
        const parsed = parseJson(value);
        if (Array.isArray(parsed)) return { items: normalizedMappings(parsed) };
        if (parsed && typeof parsed === "object" && "items" in parsed) {
            return { ...parsed, items: normalizedMappings(parsed.items) };
        }
        return parsed;
    },
    z.object({ items: z.array(serviceInventoryMappingSchema).max(100) }),
);

export const serviceInventoryMappingParamsSchema = z.object({
    id: z.string().uuid(),
    mappingId: z.string().uuid(),
});

export const createCategorySchema = z.object({
    name: z.string().trim().min(2, "Category name must be at least 2 characters").max(120),
    description: z.string().trim().max(1000).nullable().optional(),
    imageUrl: z.string().trim().min(1).max(2048).refine((value) => {
        if (value.startsWith("/public/")) return true;
        try {
            const url = new URL(value);
            return url.protocol === "http:" || url.protocol === "https:";
        } catch {
            return false;
        }
    }, "Image URL must be an HTTP(S) URL or a path under /public/.").nullable().optional(),
    displayOrder: z.number().int().min(0).optional(),
    isActive: z.boolean().optional(),
    salonId: z.string().uuid().optional(),
});

export const updateCategorySchema = createCategorySchema.partial();

export const serviceCategoryListSchema = z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(10),
    search: z.string().trim().max(120).optional(),
    status: z.preprocess(
        (status) => typeof status === "string" ? status.toLowerCase() : status,
        z.enum(["active", "inactive"]).transform((status): "ACTIVE" | "INACTIVE" =>
            status === "active" ? "ACTIVE" : "INACTIVE"),
    ).optional(),
    type: z.preprocess(
        (type) => typeof type === "string" ? type.toLowerCase() : type,
        z.enum(["global", "vendor"]),
    ).optional(),
    sortBy: z.enum(["name", "createdAt", "updatedAt", "isActive", "displayOrder"]).default("name"),
    sortOrder: z.enum(["asc", "desc"]).default("asc"),
    salonId: z.string().uuid().optional(),
});

const servicePayloadSchema = z.object({
    name: z.string().min(2, "Service name must be at least 2 characters"),
    description: z.string().optional(),
    categoryId: z.string().uuid("Invalid categoryId format"),
    basePrice: z.number().nonnegative().or(z.string().regex(/^\d+(\.\d+)?$/)),
    baseDuration: z.number().int().positive().or(z.string().regex(/^\d+$/)),
    isActive: z.preprocess((value) => value === "true" ? true : value === "false" ? false : value, z.boolean().optional()),
    vendorId: z.string().uuid().optional(),
    branchId: z.string().uuid().optional(),
    salonId: z.string().uuid().optional(),
    images: z.array(z.string()).optional(),
}).passthrough();

const normalizeServicePayload = (value: unknown) => {
    const parsed = parseJson(value);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return parsed;
    const payload = { ...parsed } as Record<string, unknown>;
    delete payload.inventoryMappings;
    delete payload.productMappings;
    delete payload.products;
    return payload;
};

export const createServiceSchema = z.preprocess(normalizeServicePayload, servicePayloadSchema);
export const updateServiceSchema = z.preprocess(normalizeServicePayload, servicePayloadSchema.partial());

export const serviceLookupQuerySchema = z.object({
    search: z.string().trim().max(160).optional(),
    vendorId: z.string().uuid().optional(),
    salonId: z.string().uuid().optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const serviceLookupTypeSchema = z.object({
    type: z.enum(["vendors", "salons", "branches"]),
});

export const createComboSchema = z.object({
    name: z.string().min(2, "Combo name must be at least 2 characters"),
    description: z.string().optional(),
    price: z.number().nonnegative().or(z.string().regex(/^\d+(\.\d+)?$/)),
    duration: z.number().int().positive().or(z.string().regex(/^\d+$/)),
    isActive: z.preprocess((value) => value === "true" ? true : value === "false" ? false : value, z.boolean().optional()),
    imageUrl: z.string().optional(),
    vendorId: z.string().uuid().optional(),
    branchId: z.string().uuid().optional(),
    salonId: z.string().uuid().optional(),
    serviceIds: z.preprocess((value) => {
        if (typeof value !== "string") return value;
        try {
            return JSON.parse(value);
        } catch {
            return value;
        }
    }, z.array(z.string().uuid("Invalid serviceId format"))),
}).passthrough();

export const updateComboSchema = createComboSchema.partial();
