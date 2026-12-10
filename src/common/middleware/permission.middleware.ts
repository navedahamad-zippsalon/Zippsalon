import { Request, Response, NextFunction } from "express";
import { getEffectivePermissions, resolveEffectivePermissionDecision } from "../../modules/rbac/rbac.service";
import logger from "../../infrastructure/logger/logger";
import { checkModuleAccess } from "../../modules/subscription/module-access.middleware";

const requestedSalonId = (req: Request, user: { salonId?: string }) =>
    String(req.params.branchId ?? req.params.salonId ?? req.query.branchId ?? req.query.salonId
        ?? req.body?.branchId ?? req.body?.salonId ?? user.salonId ?? "") || undefined;

const permissionDenied = (
    req: Request,
    res: Response,
    permission: string,
    decision?: Awaited<ReturnType<typeof resolveEffectivePermissionDecision>>,
) => {
    const [module = "UNKNOWN", action = "VIEW"] = permission.split(".");
    logger.warn("permission_denied", {
        requestId: req.header("X-Request-ID"),
        userId: (req as any).user?.userId,
        vendorId: decision?.vendorId ?? null,
        staffId: decision?.staffId ?? null,
        method: req.method,
        route: req.originalUrl.split("?")[0],
        category: "RBAC_PERMISSION",
        requestedModule: module,
        requestedAction: permission,
        subscriptionEntitlementResult: decision?.subscriptionEntitlementResult ?? null,
        rolePermissionResult: decision?.rolePermissionResult ?? null,
        staffPermissionResult: decision?.staffPermissionResult ?? null,
        finalAuthorizationDecision: false,
        rejectionReason: decision?.rejectionReason ?? (decision ? "role_permission_denied" : "permission_resolution_failed"),
    });
    return res.status(403).json({
        success: false,
        statusCode: 403,
        code: "PERMISSION_DENIED",
        message: req.t?.("errors.forbidden") ?? "You do not have permission to perform this action.",
        messageKey: "errors.forbidden",
        module: module.toUpperCase(),
        action: action.toUpperCase(),
    });
};

const denialDecision = async (req: Request, permission: string) => {
    const user = (req as any).user;
    try {
        return await resolveEffectivePermissionDecision(
            user.userId,
            permission,
            requestedSalonId(req, user),
        );
    } catch (error) {
        logger.error("permission_denial_context_failed", {
            userId: user.userId,
            requestedAction: permission,
            message: error instanceof Error ? error.message : String(error),
        });
        return undefined;
    }
};

export const requirePermission = (requiredPermission: string) => {
    return async (req: Request, res: Response, next: NextFunction) => {
        try {
            const user = (req as any).user;
            if (!user) {
                return res.status(401).json({ success: false, message: req.t?.("errors.unauthorized") ?? "Unauthorized", messageKey: "errors.unauthorized" });
            }

            const permissions = await getEffectivePermissions(user.userId, requestedSalonId(req, user));
            if (permissions.includes(requiredPermission)) {
                return next();
            }

            return permissionDenied(req, res, requiredPermission, await denialDecision(req, requiredPermission));
        } catch (error) {
            next(error);
        }
    };
};

export const requireBranchModule = checkModuleAccess("branch_management", "branch.view");

export const requirePermissionOrRoles = (
    requiredPermission: string,
    ...allowedRoles: string[]
) => {
    return async (req: Request, res: Response, next: NextFunction) => {
        try {
            const user = (req as any).user;
            if (!user) {
                return res.status(401).json({ success: false, message: req.t?.("errors.unauthorized") ?? "Unauthorized", messageKey: "errors.unauthorized" });
            }

            const roles = Array.isArray(user.roles) ? user.roles : [];
            const roleAllowed = roles.some((role: string) => allowedRoles.includes(role));
            if (roleAllowed && roles.some((role: string) => ["ADMIN", "SUPER_ADMIN"].includes(role))) return next();
            const permissions = await getEffectivePermissions(user.userId, requestedSalonId(req, user));
            if (permissions.includes(requiredPermission)) {
                return next();
            }

            return permissionDenied(req, res, requiredPermission, await denialDecision(req, requiredPermission));
        } catch (error) {
            return next(error);
        }
    };
};

export const requireAnyPermissionOrRoles = (requiredPermissions: string[], ...allowedRoles: string[]) => {
    return async (req: Request, res: Response, next: NextFunction) => {
        try {
            const user = (req as any).user;
            if (!user) return res.status(401).json({ success: false, message: req.t?.("errors.unauthorized") ?? "Unauthorized", messageKey: "errors.unauthorized" });
            const roles = Array.isArray(user.roles) ? user.roles : [];
            const roleAllowed = roles.some((role: string) => allowedRoles.includes(role));
            if (roleAllowed && roles.some((role: string) => ["ADMIN", "SUPER_ADMIN"].includes(role))) return next();
            const permissions = await getEffectivePermissions(user.userId, requestedSalonId(req, user));
            if (requiredPermissions.some((permission) => permissions.includes(permission))) return next();
            const deniedPermission = requiredPermissions[0] ?? "UNKNOWN.VIEW";
            return permissionDenied(req, res, deniedPermission, await denialDecision(req, deniedPermission));
        } catch (error) {
            next(error);
        }
    };
};
