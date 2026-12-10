import { NextFunction, Request, Response } from "express";
import type { SubscriptionAccessUserType } from "@prisma/client";
import { prisma } from "../../infrastructure/database/prisma";
import logger from "../../infrastructure/logger/logger";
import { isVendorUser } from "../../common/utils/role.util";
import { getEffectivePermissions, resolveEffectivePermissionDecision } from "../rbac/rbac.service";
import { CRM_MODULE_REGISTRY, CrmModuleKey } from "./subscription-features";
import { hasFeature, subscriptionMenuIds } from "./subscription.service";

export type ModuleActor = {
  userId: string;
  roles?: string[];
  salonId?: string;
};

type ModuleAccessResult =
  | { allowed: true; isAdmin: true }
  | {
    allowed: true;
    isAdmin: false;
    userType: SubscriptionAccessUserType;
    ownerId: string;
    staffId?: string;
    staffRoleId?: string | null;
  }
  | {
    allowed: false;
    reason: string;
    ownerId?: string;
    staffId?: string;
    staffRoleId?: string | null;
  };

type ModuleOwnerContext = {
  ownerId?: string;
  staffId?: string;
  staffRoleId?: string | null;
};

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const requestedScopeId = (req: Request, actor: ModuleActor) => {
  const candidates = [
    req.params.branchId,
    req.params.salonId,
    req.query.branchId,
    req.query.salonId,
    req.body?.branchId,
    req.body?.salonId,
    actor.salonId,
  ];
  return candidates.find((value) => typeof value === "string" && uuidPattern.test(value));
};

const moduleDisabled = (res: Response, moduleKey: string) =>
  res.status(403).json({
    success: false,
    code: "MODULE_DISABLED",
    message: "This module is not enabled for your salon.",
    module: moduleKey,
  });

const denyDisabledModule = (
  res: Response,
  moduleKey: string,
  reason: string,
  userId: string,
  ownerId?: string,
  staffId?: string,
  action?: string,
) => {
  logger.warn("module_access_denied", {
    userId,
    vendorId: ownerId ?? null,
    staffId: staffId ?? null,
    requestedModule: moduleKey,
    requestedAction: action ?? null,
    subscriptionEntitlementResult: reason !== "feature_disabled",
    vendorModuleEntitlementResult: reason !== "menu_disabled",
    rolePermissionResult: null,
    staffPermissionResult: null,
    finalAuthorizationDecision: false,
    rejectionReason: reason,
  });
  return moduleDisabled(res, moduleKey);
};

const salonAccessDenied = (res: Response) =>
  res.status(403).json({
    success: false,
    code: "SALON_ACCESS_DENIED",
    message: "You do not have access to this salon.",
  });

async function resolveModuleOwner(
  actor: ModuleActor,
  userType: SubscriptionAccessUserType,
  scopeId?: string,
): Promise<ModuleOwnerContext> {
  if (userType === "VENDOR") {
    if (!scopeId) return { ownerId: actor.userId };
    const salon = await prisma.salon.findUnique({
      where: { id: scopeId },
      select: { ownerId: true, parent: { select: { ownerId: true } } },
    });
    if (!salon || (salon.ownerId !== actor.userId && salon.parent?.ownerId !== actor.userId)) return {};
    return { ownerId: actor.userId };
  }

  const targetSalon = scopeId
    ? await prisma.salon.findUnique({
      where: { id: scopeId },
      select: { id: true, parentId: true },
    })
    : null;
  if (scopeId && !targetSalon) return {};

  const candidateSalonIds = targetSalon
    ? [targetSalon.id, ...(targetSalon.parentId ? [targetSalon.parentId] : [])]
    : undefined;
  const membership = await prisma.salonStaff.findFirst({
    where: {
      userId: actor.userId,
      isActive: true,
      ...(candidateSalonIds
        ? {
          OR: [
            { salonId: { in: candidateSalonIds } },
            ...(!targetSalon?.parentId ? [{ salon: { parentId: targetSalon?.id } }] : []),
          ],
        }
        : {}),
    },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      staffRoleId: true,
      salon: { select: { ownerId: true, parent: { select: { ownerId: true } } } },
    },
  });
  return membership
    ? {
      ownerId: membership.salon.parent?.ownerId ?? membership.salon.ownerId,
      staffId: membership.id,
      staffRoleId: membership.staffRoleId,
    }
    : {};
}

async function resolveModuleAccess(
  moduleKey: CrmModuleKey,
  actor: ModuleActor,
  scopeId?: string,
): Promise<ModuleAccessResult> {
  const moduleDefinition = CRM_MODULE_REGISTRY.find((module) => module.key === moduleKey);
  if (!moduleDefinition) throw new Error(`Unknown CRM module key: ${moduleKey}`);

  const roles = actor.roles ?? [];
  if (roles.some((role) => role === "ADMIN" || role === "SUPER_ADMIN")) {
    return { allowed: true, isAdmin: true };
  }

  const userType: SubscriptionAccessUserType | undefined = isVendorUser(roles)
    ? "VENDOR"
    : roles.some((role) => ["STAFF", "MANAGER"].includes(role) || role.toUpperCase().includes("STAFF") || role.toUpperCase().includes("STYLIST"))
      ? "STAFF"
      : undefined;
  if (!userType) return { allowed: false, reason: "unsupported_role" };

  const ownerContext = await resolveModuleOwner(actor, userType, scopeId);
  const { ownerId, staffId, staffRoleId } = ownerContext;
  if (!ownerId) return { allowed: false, reason: "salon_access_denied" };

  if (moduleDefinition.featureKey && !(await hasFeature(ownerId, moduleDefinition.featureKey))) {
    return { allowed: false, reason: "feature_disabled", ownerId, staffId, staffRoleId };
  }

  // Subscription menus represent vendor module entitlements. Staff-specific
  // subscription menu assignments control navigation visibility only.
  const enabledMenuIds = await subscriptionMenuIds(ownerId, "VENDOR");
  if (Array.isArray(enabledMenuIds) && moduleDefinition.menuPath) {
    const menu = await prisma.menu.findFirst({
      where: { path: moduleDefinition.menuPath, parentId: null },
      select: { id: true },
    });
    if (menu && !enabledMenuIds.includes(menu.id)) {
      return { allowed: false, reason: "menu_disabled", ownerId, staffId, staffRoleId };
    }
  }

  return { allowed: true, isAdmin: false, userType, ownerId, staffId, staffRoleId };
}

export async function isModuleEnabledForActor(
  moduleKey: CrmModuleKey,
  actor: ModuleActor,
  scopeId?: string,
): Promise<boolean> {
  const access = await resolveModuleAccess(moduleKey, actor, scopeId);
  return access.allowed;
}

export const checkModuleAccess = (moduleKey: CrmModuleKey, requiredPermission?: string) => {
  const moduleDefinition = CRM_MODULE_REGISTRY.find((module) => module.key === moduleKey);
  if (!moduleDefinition) throw new Error(`Unknown CRM module key: ${moduleKey}`);

  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const actor = (req as Request & { user?: ModuleActor }).user;
      if (!actor) return res.status(401).json({ success: false, message: "Unauthorized" });
      const scopeId = requestedScopeId(req, actor);
      const access = await resolveModuleAccess(moduleKey, actor, scopeId);
      if (!access.allowed) {
        if (access.reason === "salon_access_denied") {
          logger.warn("module_access_denied", {
            userId: actor.userId,
            vendorId: null,
            staffId: null,
            requestedModule: moduleKey,
            requestedAction: requiredPermission ?? null,
            subscriptionEntitlementResult: null,
            rolePermissionResult: null,
            staffPermissionResult: null,
            finalAuthorizationDecision: false,
            rejectionReason: "resource_access_denied",
          });
          return salonAccessDenied(res);
        }
        return denyDisabledModule(
          res,
          moduleKey,
          access.reason,
          actor.userId,
          access.ownerId,
          access.staffId,
          requiredPermission,
        );
      }
      if (access.isAdmin) return next();

      if (requiredPermission) {
        const permissions = await getEffectivePermissions(actor.userId, scopeId, access.userType);
        if (!permissions.includes(requiredPermission)) {
          let decision: Awaited<ReturnType<typeof resolveEffectivePermissionDecision>> | undefined;
          try {
            decision = await resolveEffectivePermissionDecision(
              actor.userId,
              requiredPermission,
              scopeId,
              access.userType,
            );
          } catch (error) {
            logger.error("module_permission_denial_context_failed", {
              userId: actor.userId,
              vendorId: access.ownerId,
              staffId: access.staffId ?? null,
              requestedModule: moduleKey,
              requestedAction: requiredPermission,
              message: error instanceof Error ? error.message : String(error),
            });
          }
          logger.warn("module_operation_permission_denied", {
            userId: actor.userId,
            vendorId: decision?.vendorId ?? access.ownerId,
            staffId: access.staffId ?? null,
            requestedModule: moduleKey,
            requestedAction: requiredPermission,
            subscriptionEntitlementResult: decision?.subscriptionEntitlementResult ?? null,
            rolePermissionResult: decision?.rolePermissionResult ?? null,
            staffPermissionResult: decision?.staffPermissionResult ?? null,
            finalAuthorizationDecision: false,
            rejectionReason: decision?.rejectionReason ?? "permission_resolution_failed",
          });
          return res.status(403).json({
            success: false,
            code: "PERMISSION_DENIED",
            message: "You do not have permission to perform this action.",
            module: moduleKey,
          });
        }
      }

      return next();
    } catch (error) {
      return next(error);
    }
  };
};
