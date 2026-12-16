import { Response, NextFunction } from "express";
import { AuthRequest } from "../../common/middleware/auth.middleware";
import * as serviceService from "./service.service";
import { 
    createCategorySchema,
    updateCategorySchema,
    serviceCategoryListSchema,
    createServiceSchema,
    updateServiceSchema, 
    createComboSchema, 
    updateComboSchema,
} from "../../validators/services";
import { serviceLookupQuerySchema, serviceLookupTypeSchema } from "../../validators/services";
import { serviceInventoryMappingsSchema } from "../../validators/services";
import {
    addServiceInventoryMapping,
    copyServiceInventoryMappings,
    listServiceInventory,
    removeServiceInventoryMapping,
    replaceServiceInventory,
    updateServiceInventoryMapping as updateServiceInventoryMappingService,
} from "../inventory/service-consumption.service";
import {
    serviceInventoryMappingCreateSchema,
    serviceInventoryMappingParamsSchema,
    serviceInventoryMappingUpdateSchema,
    copyServiceInventoryMappingsSchema,
} from "../inventory/inventory.validation";

// --- Categories ---

export const createCategory = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const data = createCategorySchema.parse(req.body);
        const category = await serviceService.createCategoryService(data, req.user!.userId, req.user!.roles);
        res.status(201).json({ success: true, message: "Category created successfully", data: category });
    } catch (err) {
        next(err);
    }
};

export const updateCategory = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const { id } = req.params;
        const data = updateCategorySchema.parse(req.body);
        const category = await serviceService.updateCategoryService(id as string, data, req.user!.userId, req.user!.roles);
        res.status(200).json({ success: true, message: "Category updated successfully", data: category });
    } catch (err) {
        next(err);
    }
};

export const getAllCategories = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const query = serviceCategoryListSchema.parse(req.query);
        const result = await serviceService.getAllCategoriesService(req.user!.userId, req.user!.roles, query);
        res.status(200).json({ success: true, message: "Categories fetched successfully", data: result });
    } catch (err) {
        next(err);
    }
};

export const getCategory = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const category = await serviceService.getCategoryService(String(req.params.id), req.user!.userId, req.user!.roles);
        res.status(200).json({ success: true, data: category });
    } catch (err) {
        next(err);
    }
};

export const deleteCategory = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const category = await serviceService.deleteCategoryService(String(req.params.id), req.user!.userId, req.user!.roles);
        res.status(200).json({ success: true, message: "Category deactivated successfully", data: category });
    } catch (err) {
        next(err);
    }
};

// --- Services ---

export const createService = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const { salonId } = req.params;
        const data = createServiceSchema.parse(req.body);
        const service = await serviceService.createServiceService(salonId as string, req.user!.userId, req.user!.roles, data, req.file);
        res.status(201).json({ success: true, message: "Service created successfully", data: service });
    } catch (err) {
        next(err);
    }
};

export const updateService = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const { id } = req.params;
        const data = updateServiceSchema.parse(req.body);
        const service = await serviceService.updateServiceService(id as string, req.user!.userId, req.user!.roles, data, req.file);
        res.status(200).json({ success: true, message: "Service updated successfully", data: service });
    } catch (err) {
        next(err);
    }
};

export const deleteService = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const { id } = req.params;
        await serviceService.deleteServiceService(id as string, req.user!.userId, req.user!.roles);
        res.status(200).json({ success: true, message: "Service deleted successfully" });
    } catch (err) {
        next(err);
    }
};

export const getSalonServices = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const { salonId } = req.params;
        const results = await serviceService.getSalonServicesService(salonId as string, req.user!.userId, req.user!.roles, req.query);
        res.status(200).json({ success: true, data: results.services, meta: results.meta });
    } catch (err) {
        next(err);
    }
};

// Collection endpoint for the existing /api/v1/services route.  It deliberately
// shares the same response contract as /salon/:salonId.
export const getServices = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const results = await serviceService.getSalonServicesService("all", req.user!.userId, req.user!.roles, req.query);
        res.status(200).json({ success: true, data: results.services, meta: results.meta });
    } catch (err) {
        next(err);
    }
};

export const getServiceDetails = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const service = await serviceService.getServiceDetailsService(String(req.params.id), req.user!.userId, req.user!.roles);
        res.status(200).json({ success: true, data: service });
    } catch (err) {
        next(err);
    }
};

export const getServiceInventory = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const data = await listServiceInventory(String(req.params.id), {
            userId: req.user!.userId,
            roles: req.user!.roles,
        });
        res.status(200).json({ success: true, data });
    } catch (err) {
        next(err);
    }
};

export const replaceServiceInventoryMappings = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const { items } = serviceInventoryMappingsSchema.parse(req.body);
        const data = await replaceServiceInventory(String(req.params.id), {
            userId: req.user!.userId,
            roles: req.user!.roles,
        }, items);
        res.status(200).json({ success: true, message: "Service inventory mappings updated successfully", data });
    } catch (err) {
        next(err);
    }
};

export const copyServiceInventory = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const { sourceServiceId } = copyServiceInventoryMappingsSchema.parse(req.body);
        const data = await copyServiceInventoryMappings(String(req.params.id), sourceServiceId, {
            userId: req.user!.userId,
            roles: req.user!.roles,
        });
        res.status(200).json({ success: true, data });
    } catch (err) {
        next(err);
    }
};

export const createServiceInventoryMapping = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const mapping = serviceInventoryMappingCreateSchema.parse(req.body);
        const data = await addServiceInventoryMapping(String(req.params.id), {
            userId: req.user!.userId,
            roles: req.user!.roles,
        }, mapping);
        res.status(201).json({ success: true, data });
    } catch (err) {
        next(err);
    }
};

export const updateServiceInventoryMapping = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const { id, mappingId } = serviceInventoryMappingParamsSchema.parse(req.params);
        const input = serviceInventoryMappingUpdateSchema.parse(req.body);
        const data = await updateServiceInventoryMappingService(id, mappingId, {
            userId: req.user!.userId,
            roles: req.user!.roles,
        }, input);
        res.status(200).json({ success: true, data });
    } catch (err) {
        next(err);
    }
};

export const deleteServiceInventoryMapping = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const { id, mappingId } = serviceInventoryMappingParamsSchema.parse(req.params);
        const data = await removeServiceInventoryMapping(id, mappingId, {
            userId: req.user!.userId,
            roles: req.user!.roles,
        });
        res.status(200).json({ success: true, data });
    } catch (err) {
        next(err);
    }
};

export const getServiceLookups = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const { type } = serviceLookupTypeSchema.parse(req.params);
        const query = serviceLookupQuerySchema.parse(req.query);
        const data = await serviceService.listServiceLookupsService(type, req.user!.userId, req.user!.roles, query);
        res.status(200).json({ success: true, ...data });
    } catch (err) {
        next(err);
    }
};

// --- Combos ---

export const createCombo = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const { salonId } = req.params;
        const data = createComboSchema.parse(req.body);
        const combo = await serviceService.createComboService(salonId as string, req.user!.userId, req.user!.roles, data, req.file);
        res.status(201).json({ success: true, message: "Combo created successfully", data: combo });
    } catch (err) {
        next(err);
    }
};

export const getCombos = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const { salonId } = req.params;
        const results = await serviceService.getCombosBySalonService(salonId as string, req.user!.userId, req.user!.roles, req.query);
        res.status(200).json({ success: true, data: results.combos, meta: results.meta });
    } catch (err) {
        next(err);
    }
};
export const updateCombo = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const { id } = req.params;
        const data = updateComboSchema.parse(req.body);
        const combo = await serviceService.updateComboService(id as string, req.user!.userId, req.user!.roles, data, req.file);
        res.status(200).json({ success: true, message: "Combo updated successfully", data: combo });
    } catch (err) {
        next(err);
    }
};
