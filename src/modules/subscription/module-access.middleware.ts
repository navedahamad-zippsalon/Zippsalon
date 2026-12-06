import { NextFunction, Request, Response } from "express";
import type { SubscriptionAccessUserType } from "@prisma/client";
import { prisma } from "../../infrastructure/database/prisma";
import logger from "../../infrastructure/logger/logger";
import { isVendorUser } from "../../common/utils/role.util";
import { getEffectivePermissions } from "../rbac/rbac.service";
import { CRM_MODULE_REGISTRY, CrmModuleKey } from "./subscription-features";
import { hasFeature, subscriptionMenuIds } from "./subscription.service";

export type ModuleActor = {
  userId: string;
  roles?: string[];
  salonId?: string;
};

type ModuleAccessResult =
  | { allowed: true; isAdmin: true }
  | { allowed: true; isAdmin: false; userType: SubscriptionAccessUserType }
  | { allowed: false; reason: string; ownerId?: string };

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

const denyDisabledModule = (res: Response, moduleKey: string, reason: string, userId?: string, ownerId?: string) => {
  logger.warn("module_access_denied", { module: moduleKey, reason, userId, ownerId });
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
) {
  if (userType === "VENDOR") {
    if (!scopeId) return actor.userId;
    const salon = await prisma.salon.findUnique({
      where: { id: scopeId },
      select: { ownerId: true, parent: { select: { ownerId: true } } },
    });
    if (!salon || (salon.ownerId !== actor.userId && salon.parent?.ownerId !== actor.userId)) return undefined;
    return actor.userId;
  }

  const targetSalon = scopeId
    ? await prisma.salon.findUnique({
      where: { id: scopeId },
      select: { id: true, parentId: true },
    })
    : null;
  if (scopeId && !targetSalon) return undefined;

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
    select: { salon: { select: { ownerId: true, parent: { select: { ownerId: true } } } } },
  });
  return membership?.salon.parent?.ownerId ?? membership?.salon.ownerId;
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

  const ownerId = await resolveModuleOwner(actor, userType, scopeId);
  if (!ownerId) return { allowed: false, reason: "salon_access_denied" };

  if (moduleDefinition.featureKey && !(await hasFeature(ownerId, moduleDefinition.featureKey))) {
    return { allowed: false, reason: "feature_disabled", ownerId };
  }

  const enabledMenuIds = await subscriptionMenuIds(ownerId, userType);
  if (Array.isArray(enabledMenuIds) && moduleDefinition.menuPath) {
    const menu = await prisma.menu.findFirst({
      where: { path: moduleDefinition.menuPath, parentId: null },
      select: { id: true },
    });
    if (menu && !enabledMenuIds.includes(menu.id)) {
      return { allowed: false, reason: "menu_disabled", ownerId };
    }
  }

  return { allowed: true, isAdmin: false, userType };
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
        if (access.reason === "salon_access_denied") return salonAccessDenied(res);
        return denyDisabledModule(res, moduleKey, access.reason, actor.userId, access.ownerId);
      }
      if (access.isAdmin) return next();

      if (requiredPermission) {
        const permissions = await getEffectivePermissions(actor.userId, scopeId, access.userType);
        if (!permissions.includes(requiredPermission)) {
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
