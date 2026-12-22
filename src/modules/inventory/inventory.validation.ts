import { InventoryConsumptionUnit, InventoryTransactionType, InventoryUnitCategory } from '@prisma/client';
import { z } from 'zod';

const nonNegative = z.number().finite().min(0);
const inventoryQuantity = nonNegative.max(99_999_999.999999);
const rate = z.number().finite().min(0).max(100);

export const variantSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().optional().default(''),
  sku: z.string().trim().min(1).transform((value) => value.toUpperCase()),
  barcode: z.string().trim().optional(),
  variantCode: z.string().trim().optional(),
  costPrice: nonNegative.optional().default(0),
  mrp: nonNegative.optional().default(0),
  sellingPrice: nonNegative,
  weight: nonNegative.optional(),
  weightUnit: z.string().trim().optional(),
  volume: nonNegative.optional(),
  volumeUnit: z.string().trim().optional(),
  unitCategory: z.nativeEnum(InventoryUnitCategory).optional(),
  baseUnit: z.nativeEnum(InventoryConsumptionUnit).optional(),
  purchaseUnit: z.nativeEnum(InventoryConsumptionUnit).optional(),
  stockUnit: z.nativeEnum(InventoryConsumptionUnit).optional(),
  customUnitName: z.string().trim().min(1).max(80).optional(),
  packageSize: z.union([
    z.number().finite().positive().max(99_999_999.999999),
    z.string().regex(/^\d+(\.\d{1,6})?$/).refine((value) => Number(value) <= 99_999_999.999999),
  ]).optional(),
  defaultConsumptionQuantity: z.union([
    z.number().finite().positive().max(99_999_999.999999),
    z.string().regex(/^\d+(\.\d{1,6})?$/).refine((value) => Number(value) > 0 && Number(value) <= 99_999_999.999999),
  ]).optional(),
  defaultConsumptionUnit: z.nativeEnum(InventoryConsumptionUnit).optional(),
  stock: inventoryQuantity.optional().default(0),
  reorderLevel: inventoryQuantity.optional().default(0),
});

export const createProductSchema = z.object({
  name: z.string().trim().min(1),
  slug: z.string().trim().min(1).optional(),
  description: z.string().trim().optional(),
  shortDescription: z.string().trim().optional(),
  categoryId: z.string().uuid().optional().nullable(),
  brandId: z.string().uuid().optional().nullable(),
  productType: z.enum(['RETAIL', 'CONSUMABLE', 'BOTH', 'PROFESSIONAL', 'SERVICE_PRODUCT', 'OTHER']).optional(),
  status: z.enum(['DRAFT', 'ACTIVE', 'INACTIVE', 'ARCHIVED']).optional(),
  gstRate: rate.optional().default(0),
  hsnCode: z.string().trim().optional(),
  salonId: z.string().uuid(),
  branchId: z.string().uuid().optional().nullable(),
  supplier: z.string().trim().max(150).optional().nullable(),
  expiryDate: z.string().date().transform((value) => new Date(`${value}T00:00:00.000Z`)).optional().nullable(),
  listingStatus: z.enum(['PENDING', 'ACTIVE']).optional().default('PENDING'),
  vendorPrice: nonNegative.optional().default(0),
  listingSellingPrice: nonNegative.optional().default(0),
  discount: rate.optional().default(0),
  images: z.array(z.object({
    url: z.string().trim().min(1),
    altText: z.string().trim().optional(),
    sortOrder: z.number().int().min(0).optional(),
    isPrimary: z.boolean().optional(),
  })).optional().default([]),
  variants: z.array(variantSchema).min(1),
});

const updateVariantSchema = variantSchema.partial().extend({
  id: z.string().uuid().optional(),
  name: z.string().trim().optional(),
  costPrice: nonNegative.optional(),
  mrp: nonNegative.optional(),
  stock: inventoryQuantity.optional(),
  reorderLevel: inventoryQuantity.optional(),
});

const productImageSchema = z.object({
  url: z.string().trim().min(1),
  altText: z.string().trim().optional(),
  sortOrder: z.number().int().min(0).optional(),
  isPrimary: z.boolean().optional(),
});

export const updateProductSchema = createProductSchema
  .omit({ salonId: true, branchId: true, vendorPrice: true, listingSellingPrice: true, discount: true })
  .extend({
    gstRate: rate.optional(),
    vendorPrice: nonNegative.optional(),
    listingSellingPrice: nonNegative.optional(),
    sellingPrice: nonNegative.optional(),
    discount: rate.optional(),
    variants: z.array(updateVariantSchema).optional(),
    images: z.array(productImageSchema).optional(),
  })
  .partial();

export const categorySchema = z.object({
  name: z.string().trim().min(1),
  slug: z.string().trim().min(1).optional(),
  description: z.string().trim().optional(),
  imageUrl: z.string().trim().min(1).max(2048).refine((value) => {
    if (value.startsWith('/public/')) return true;
    try {
      const url = new URL(value);
      return url.protocol === 'http:' || url.protocol === 'https:';
    } catch {
      return false;
    }
  }, 'Image URL must be an HTTP(S) URL or a path under /public/.').nullable().optional(),
  parentId: z.string().uuid().optional().nullable(),
  salonId: z.string().uuid().optional().nullable(),
  branchId: z.string().uuid().optional().nullable(),
  vendorId: z.string().uuid().optional().nullable(),
  status: z.enum(['ACTIVE', 'INACTIVE', 'ARCHIVED']).optional(),
});

export const categoryListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(200).optional(),
  status: z.enum(['ACTIVE', 'INACTIVE', 'ARCHIVED']).optional(),
  parentId: z.union([z.string().uuid(), z.literal('root')]).optional(),
  vendorId: z.string().uuid().optional(),
  salonId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  sortBy: z.enum(['name', 'createdAt', 'updatedAt']).optional(),
  sortOrder: z.enum(['asc', 'desc']).optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
}).passthrough();

export const brandSchema = z.object({
  name: z.string().trim().min(1),
  slug: z.string().trim().min(1).optional(),
  description: z.string().trim().optional(),
  salonId: z.string().uuid().optional().nullable(),
  vendorId: z.string().uuid().optional().nullable(),
  status: z.enum(['ACTIVE', 'INACTIVE', 'ARCHIVED']).optional(),
});

export const stockSchema = z.object({
  quantity: inventoryQuantity.optional(),
  reservedQuantity: inventoryQuantity.optional(),
  reorderLevel: inventoryQuantity.optional(),
});

export const stockPurchaseSchema = z.object({
  quantity: z.union([
    z.number().finite().positive().max(99_999_999.999999),
    z.string().regex(/^\d+(\.\d{1,6})?$/).refine((value) => Number(value) <= 99_999_999.999999),
  ]),
  unit: z.nativeEnum(InventoryConsumptionUnit).optional(),
  remarks: z.string().trim().max(500).optional(),
});

const consumptionQuantity = z.union([
  z.number().finite().positive().max(99_999_999.999999),
  z.string().regex(/^\d+(\.\d{1,6})?$/).refine((value) => Number(value) <= 99_999_999.999999),
]);

const serviceInventoryMappingFields = z.object({
  stockId: z.string().uuid().optional(),
  productId: z.string().uuid().optional(),
  variantId: z.string().uuid().optional(),
  branchId: z.string().uuid().nullable().optional(),
  quantityPerService: consumptionQuantity.optional(),
  unit: z.nativeEnum(InventoryConsumptionUnit).optional(),
  isActive: z.boolean().optional(),
  consumptionNotes: z.string().trim().max(500).optional(),
}).refine((value) => Boolean(value.stockId || value.productId), {
  message: 'A stockId or productId is required.',
});

export const serviceInventoryMappingCreateSchema = z.object({
  ...serviceInventoryMappingFields.shape,
}).refine((value) => Boolean(value.stockId || value.productId), {
  message: 'A stockId or productId is required.',
});

export const serviceInventoryMappingUpdateSchema = z.object({
  quantityPerService: consumptionQuantity.optional(),
  unit: z.nativeEnum(InventoryConsumptionUnit).optional(),
  isActive: z.boolean().optional(),
  consumptionNotes: z.string().trim().max(500).optional(),
}).refine((value) => Object.keys(value).length > 0, 'At least one mapping field is required.');

export const serviceInventoryMappingParamsSchema = z.object({
  id: z.string().uuid(),
  mappingId: z.string().uuid(),
});

export const copyServiceInventoryMappingsSchema = z.object({
  sourceServiceId: z.string().uuid(),
});

export const productServiceInventoryMappingsSchema = z.object({
  items: z.array(z.object({
    serviceId: z.string().uuid(),
    stockId: z.string().uuid().optional(),
    productId: z.string().uuid().optional(),
    variantId: z.string().uuid().optional(),
    branchId: z.string().uuid().nullable().optional(),
    quantityPerService: consumptionQuantity.optional(),
    unit: z.nativeEnum(InventoryConsumptionUnit).optional(),
    isActive: z.boolean().optional(),
    consumptionNotes: z.string().trim().max(500).optional(),
  }).refine((value) => Boolean(value.stockId || value.productId), {
    message: 'A stockId or productId is required.',
  })).max(1000).refine(
    (items) => new Set(items.map(({ serviceId, stockId, productId, variantId, branchId }) =>
      `${serviceId}:${stockId ?? productId}:${variantId ?? ''}:${branchId ?? ''}`)).size === items.length,
    "Each service and stock combination can be mapped only once.",
  ),
});

export const serviceInventoryMappingDeleteParamsSchema = z.object({
  id: z.string().uuid(),
  mappingId: z.string().uuid(),
});

export const inventoryUnitConversionQuerySchema = z.object({
  quantity: z.union([z.number().finite().nonnegative(), z.string().regex(/^\d+(\.\d{1,6})?$/)]),
  fromUnit: z.nativeEnum(InventoryConsumptionUnit),
  toUnit: z.nativeEnum(InventoryConsumptionUnit),
});

export const productServiceInventoryMappingsParamsSchema = z.object({
  productId: z.string().uuid(),
});

export const inventoryConsumptionQuerySchema = z.object({
  bookingId: z.string().uuid(),
});

export const stockConsumptionSettingsSchema = z.object({
  defaultConsumptionQuantity: consumptionQuantity,
  defaultConsumptionUnit: z.nativeEnum(InventoryConsumptionUnit),
  automaticConsumptionEnabled: z.boolean(),
  minimumStockThreshold: inventoryQuantity.optional(),
  lowStockNotificationsEnabled: z.boolean().optional(),
});

export const extraConsumptionCreateSchema = z.object({
  bookingId: z.string().uuid(),
  salonId: z.string().uuid().optional(),
  branchId: z.string().uuid().nullable().optional(),
  extraConsumptions: z.array(z.object({
    inventoryProductId: z.string().uuid(),
    stockId: z.string().uuid().optional(),
    variantId: z.string().uuid().optional(),
    quantity: consumptionQuantity,
    unit: z.nativeEnum(InventoryConsumptionUnit),
    reason: z.string().trim().max(500).optional(),
  })).min(1).max(100),
});

export const extraConsumptionQuerySchema = z.object({
  bookingId: z.string().uuid().optional(),
  salonId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  productId: z.string().uuid().optional(),
  staffId: z.string().uuid().optional(),
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const inventoryNotificationSettingsSchema = z.object({
  salonId: z.string().uuid(),
  branchId: z.string().uuid().nullable().optional(),
  enabled: z.boolean(),
  connectionId: z.string().uuid().nullable().optional(),
  templateId: z.string().uuid().nullable().optional(),
  recipient: z.string().trim().min(8).max(20).regex(/^\+?[1-9]\d{7,14}$/),
});

export const inventoryNotificationSettingsQuerySchema = z.object({
  salonId: z.string().uuid(),
  branchId: z.string().uuid().optional(),
});

export const inventoryNotificationQuerySchema = z.object({
  salonId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  stockId: z.string().uuid().optional(),
  status: z.enum(['QUEUED', 'SUBMITTED', 'SENT', 'DELIVERED', 'READ', 'FAILED']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const lowStockQuerySchema = z.object({
  salonId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  vendorId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const inventoryTransactionQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  salonId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  vendorId: z.string().uuid().optional(),
  productId: z.string().uuid().optional(),
  bookingId: z.string().uuid().optional(),
  invoiceId: z.string().uuid().optional(),
  customerId: z.string().uuid().optional(),
  staffId: z.string().uuid().optional(),
  serviceId: z.string().uuid().optional(),
  type: z.nativeEnum(InventoryTransactionType).optional(),
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
}).refine((value) => !value.startDate || !value.endDate || value.startDate <= value.endDate, {
  message: 'startDate must be before or equal to endDate.',
  path: ['startDate'],
});

export const inventoryConsumptionAnalyticsQuerySchema = z.object({
  salonId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  categoryId: z.string().uuid().optional(),
  productId: z.string().uuid().optional(),
  serviceId: z.string().uuid().optional(),
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
}).refine((value) => !value.startDate || !value.endDate || value.startDate <= value.endDate, {
  message: 'startDate must be before or equal to endDate.',
  path: ['startDate'],
});

export const inventoryConsumptionCreateSchema = z.object({
  bookingId: z.string().uuid(),
  items: z.array(z.object({
    stockId: z.string().uuid(),
    serviceId: z.string().uuid(),
    quantity: consumptionQuantity,
    unit: z.nativeEnum(InventoryConsumptionUnit),
    adjustmentReason: z.string().trim().max(500).optional(),
  })).max(1000),
});
