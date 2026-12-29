import prisma from "../lib/prisma.js";
import { UserRole } from "../../generated/prisma/enums.ts";
import { clearPermissionsCache } from "../middlewares/authRole.js";

const validRoles = Object.values(UserRole);
const protectedRoles = [UserRole.FOUNDER];

// GET /api/roles
export const getAllRoles = async (_req, res, next) => {
  try {
    const [assignments, scopes] = await Promise.all([
      prisma.rolePermission.findMany({
        select: { role: true, permission: true },
        orderBy: [{ role: "asc" }, { permission: "asc" }],
      }),
      prisma.permission.findMany({
        where: { isActive: true },
        select: {
          key: true,
          module: true,
          action: true,
          description: true,
        },
        orderBy: [{ module: "asc" }, { action: "asc" }],
      }),
    ]);

    const permissionsByRole = new Map(validRoles.map((role) => [role, []]));
    for (const assignment of assignments) {
      permissionsByRole.get(assignment.role)?.push(assignment.permission);
    }

    const roles = validRoles.map((role) => ({
      id: role,
      name: role.replaceAll("_", " "),
      permissions: permissionsByRole.get(role),
    }));

    return res.status(200).json({
      success: true,
      data: { roles, scopes },
      meta: { total: roles.length },
    });
  } catch (error) {
    return next(error);
  }
};

// PUT /api/roles/:id/permissions
export const updateRolePermissions = async (req, res, next) => {
  try {
    const role = req.params.id;
    const { permissions } = req.body;

    if (!validRoles.includes(role)) {
      return res.status(404).json({ success: false, message: "Role not found" });
    }

    if (protectedRoles.includes(role)) {
      return res.status(403).json({ success: false, message: "This role is protected" });
    }

    if (
      !Array.isArray(permissions) ||
      !permissions.every((permission) => typeof permission === "string") ||
      new Set(permissions).size !== permissions.length
    ) {
      return res.status(400).json({
        success: false,
        message: "permissions must be an array of unique strings",
      });
    }

    if (permissions.includes("*")) {
      return res.status(403).json({
        success: false,
        message: "Wildcard permission cannot be assigned",
      });
    }

    const catalogRecords = await prisma.permission.findMany({
      where: { key: { in: permissions }, isActive: true },
      select: { key: true },
    });
    const validPermissionKeys = new Set(catalogRecords.map(({ key }) => key));
    const invalidPermissions = permissions.filter(
      (permission) => !validPermissionKeys.has(permission),
    );

    if (invalidPermissions.length) {
      return res.status(400).json({
        success: false,
        message: "Unknown or inactive permissions supplied",
        errors: invalidPermissions,
      });
    }

    await prisma.$transaction(async (tx) => {
      await tx.rolePermission.deleteMany({ where: { role } });
      if (permissions.length) {
        await tx.rolePermission.createMany({
          data: permissions.map((permission) => ({ role, permission })),
        });
      }
    });

    clearPermissionsCache(role);

    return res.status(200).json({
      success: true,
      data: { role, permissions },
      meta: {},
    });
  } catch (error) {
    return next(error);
  }
};
