import prisma from "../lib/prisma.js";

const SUPERUSER_ROLES = ["FOUNDER", "ADMIN"];

// In-memory cache for role permissions (valid for 5 minutes)
const permissionsCache = new Map();
const CACHE_TTL_MS = 5 * 60 * 1000;

export const clearPermissionsCache = (role) => {
  if (role) {
    permissionsCache.delete(role);
  } else {
    permissionsCache.clear();
  }
};

const getActivePermissionsForRole = async (role) => {
  const cached = permissionsCache.get(role);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    return cached.permissions;
  }

  // 1. Get permissions assigned to this role
  const rolePermissions = await prisma.rolePermission.findMany({
    where: { role },
    select: { permission: true },
  });

  const assignedKeys = rolePermissions.map((item) => item.permission);

  // 2. Filter only active permissions
  const activePermissions = await prisma.permission.findMany({
    where: {
      key: { in: assignedKeys },
      isActive: true,
    },
    select: { key: true },
  });

  const permissions = activePermissions.map((item) => item.key);

  // Preserve wildcard "*" if assigned in RolePermission
  if (assignedKeys.includes("*") && !permissions.includes("*")) {
    permissions.unshift("*");
  }

  // Superuser fallback: If FOUNDER or ADMIN has no permissions in DB (e.g. freshly wiped DB)
  // or wildcard is expected, ensure "*" is included so they are never locked out
  if (SUPERUSER_ROLES.includes(role) && !permissions.includes("*")) {
    permissions.unshift("*");
  }

  // Store in cache
  permissionsCache.set(role, {
    permissions,
    timestamp: Date.now(),
  });

  return permissions;
};

const authRoles = (...requiredPermissions) => {
  return async (req, res, next) => {
    try {
      if (!req.userId) {
        return res.status(401).json({
          success: false,
          error: {
            code: "UNAUTHENTICATED",
            message: "Authentication required",
            details: [],
          },
          message: "Authentication required",
        });
      }

      // Fetch user from DB
      const user = await prisma.user.findUnique({
        where: { id: req.userId },
        select: {
          id: true,
          role: true,
          isActive: true,
        },
      });

      if (!user || !user.isActive) {
        return res.status(403).json({
          success: false,
          error: {
            code: "FORBIDDEN",
            message: "Access denied",
            details: [],
          },
          message: "Access denied",
        });
      }

      // Strict Founder check: If route requires FOUNDER and does NOT explicitly include ADMIN, only FOUNDER is allowed
      const isFounderStrict =
        requiredPermissions.includes("FOUNDER") &&
        !requiredPermissions.includes("ADMIN");

      if (isFounderStrict) {
        if (user.role !== "FOUNDER") {
          return res.status(403).json({
            success: false,
            error: {
              code: "FORBIDDEN",
              message: "Founder access required",
              details: [],
            },
            message: "Founder access required",
          });
        }
        req.user = user;
        req.permissions = await getActivePermissionsForRole(user.role);
        return next();
      }

      // Superusers (FOUNDER, ADMIN) always have full access for general CRM routes
      if (SUPERUSER_ROLES.includes(user.role)) {
        const permissions = await getActivePermissionsForRole(user.role);
        req.user = user;
        req.permissions = permissions;
        return next();
      }

      // Fetch permissions (from 0ms cache if available)
      const permissions = await getActivePermissionsForRole(user.role);

      const allowed =
        permissions.includes("*") ||
        requiredPermissions.some((permOrRole) => permOrRole === user.role) ||
        requiredPermissions.every((permission) =>
          permissions.includes(permission),
        );

      if (!allowed) {
        return res.status(403).json({
          success: false,
          error: {
            code: "FORBIDDEN",
            message: "Insufficient permissions",
            details: [],
          },
          message: "Insufficient permissions",
        });
      }

      req.user = user;
      req.permissions = permissions;

      return next();
    } catch (error) {
      console.error("Authorization error:", error);

      return res.status(500).json({
        success: false,
        error: {
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to verify permissions",
          details: [],
        },
        message: "Failed to verify permissions",
      });
    }
  };
};

export default authRoles;
