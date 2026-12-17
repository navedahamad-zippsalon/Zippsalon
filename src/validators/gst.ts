import { z } from "zod";

export const updateGSTConfigSchema = z.object({
    gstName: z.string().trim().max(200).nullable().optional(),
    gstNumber: z.string().trim().toUpperCase().regex(/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, "Enter a valid 15-character GSTIN.").nullable().optional(),
    gstPercentage: z.number().finite().min(0).max(100).optional(),
    gstEnabled: z.boolean().optional(),
    gstType: z.enum(["INCLUSIVE", "EXCLUSIVE"]).optional(),
    applyToServices: z.boolean().optional(),
    applyToProducts: z.boolean().optional(),
    gstin: z.string().trim().toUpperCase().regex(/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, "Enter a valid 15-character GSTIN.").nullable().optional(),
    placeOfSupplyStateCode: z.string().regex(/^\d{2}$/).nullable().optional(),
    pricingMode: z.enum(["INCLUSIVE", "EXCLUSIVE"]).optional(),
    cgstRate: z.number().min(0, "CGST rate must be between 0 and 100").max(100, "CGST rate must be between 0 and 100").optional(),
    sgstRate: z.number().min(0, "SGST rate must be between 0 and 100").max(100, "SGST rate must be between 0 and 100").optional(),
    igstRate: z.number().min(0, "IGST rate must be between 0 and 100").max(100, "IGST rate must be between 0 and 100").optional(),
    isActive: z.boolean().optional(),
});

export const gstSalonQuerySchema = z.object({
    salonId: z.string().uuid(),
});

export const gstConfigCreateSchema = z.object({
    salonId: z.string().uuid(),
    gstName: updateGSTConfigSchema.shape.gstName,
    gstNumber: updateGSTConfigSchema.shape.gstNumber,
    gstPercentage: updateGSTConfigSchema.shape.gstPercentage,
    gstEnabled: updateGSTConfigSchema.shape.gstEnabled,
    gstType: updateGSTConfigSchema.shape.gstType,
    applyToServices: updateGSTConfigSchema.shape.applyToServices,
    applyToProducts: updateGSTConfigSchema.shape.applyToProducts,
    businessName: z.string().trim().max(200).nullable().optional(),
    businessAddress: z.string().trim().max(1000).nullable().optional(),
    businessState: z.string().trim().max(100).nullable().optional(),
    gstin: updateGSTConfigSchema.shape.gstin,
    placeOfSupplyStateCode: updateGSTConfigSchema.shape.placeOfSupplyStateCode,
    pricingMode: updateGSTConfigSchema.shape.pricingMode,
    isEnabled: z.boolean().optional(),
});

export const gstConfigUpdateSchema = gstConfigCreateSchema.omit({ salonId: true }).partial();

export const vendorGSTSettingsCreateSchema = gstConfigCreateSchema.omit({ salonId: true });
export const vendorGSTSettingsUpdateSchema = gstConfigUpdateSchema;

export const gstConfigToggleSchema = z.object({
    salonId: z.string().uuid(),
    isEnabled: z.boolean(),
});

export const gstRateCategorySchema = z.enum(["SERVICE", "PRODUCT"]);

export const gstRateCreateSchema = z.object({
    salonId: z.string().uuid(),
    category: gstRateCategorySchema,
    gstRate: z.number().finite().min(0).max(100),
    isActive: z.boolean().optional(),
});

export const gstRateUpdateSchema = z.object({
    salonId: z.string().uuid(),
    category: gstRateCategorySchema.optional(),
    gstRate: z.number().finite().min(0).max(100).optional(),
    isActive: z.boolean().optional(),
}).refine((value) => value.category !== undefined || value.gstRate !== undefined || value.isActive !== undefined, {
    message: "At least one GST rate field must be provided.",
});

export const gstRateIdParamsSchema = z.object({
    id: z.string().uuid(),
});

export const gstCalculateSchema = z.object({
    salonId: z.string().uuid(),
    applyGst: z.boolean().optional(),
    taxType: z.enum(["CGST_SGST", "IGST"]).optional(),
    items: z.array(z.object({
        category: gstRateCategorySchema,
        amount: z.number().finite().min(0),
        discountAmount: z.number().finite().min(0).optional(),
    })).min(1),
    discountAmount: z.number().finite().min(0).default(0),
    couponDiscountAmount: z.number().finite().min(0).default(0),
});
