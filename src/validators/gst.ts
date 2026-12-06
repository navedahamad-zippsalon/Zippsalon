import { z } from "zod";

export const updateGSTConfigSchema = z.object({
    gstin: z.string().trim().toUpperCase().regex(/^\d{2}[A-Z0-9]{13}$/, "Enter a valid 15-character GSTIN.").nullable().optional(),
    placeOfSupplyStateCode: z.string().regex(/^\d{2}$/).nullable().optional(),
    pricingMode: z.enum(["INCLUSIVE", "EXCLUSIVE"]).optional(),
    cgstRate: z.number().min(0, "CGST rate must be between 0 and 100").max(100, "CGST rate must be between 0 and 100").optional(),
    sgstRate: z.number().min(0, "SGST rate must be between 0 and 100").max(100, "SGST rate must be between 0 and 100").optional(),
    igstRate: z.number().min(0, "IGST rate must be between 0 and 100").max(100, "IGST rate must be between 0 and 100").optional(),
    isActive: z.boolean().optional(),
});
