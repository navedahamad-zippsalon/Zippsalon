import { prisma } from "../../infrastructure/database/prisma";
import { isVendorUser } from "../../common/utils/role.util";
import { getEffectivePermissions } from "../rbac/rbac.service";

const BRANCH_MODULE_PATH = "/branch";

export type BranchAccessActor = {
    userId: string;
    roles: string[];
};

export async function isBranchModuleEnabled(vendorId: string): Promise<boolean> {
    const [vendor, branchModule] = await Promise.all([
        prisma.user.findFirst({
            where: { id: vendorId, isActive: true },
            select: { roles: { where: { role: { isActive: true } }, select: { role: { select: { name: true } } } } },
        }),
        prisma.menu.findFirst({
            where: { path: BRANCH_MODULE_PATH },
            select: { menuPermissions: { select: { permission: { select: { action: true } } } } },
        }),
    ]);

    if (!vendor || !isVendorUser(vendor.roles.map(({ role }) => role.name)) || !branchModule) return false;

    const viewActions = branchModule.menuPermissions
        .map(({ permission }) => permission.action)
        .filter((action) => action.endsWith(".view"));
    if (!viewActions.length) return false;

    const effectivePermissions = await getEffectivePermissions(vendorId, undefined, "VENDOR");
    return viewActions.some((action) => effectivePermissions.includes(action));
}

export async function isBranchModuleEnabledForActor(
    actor: BranchAccessActor,
    salonId?: string,
): Promise<boolean> {
    if (actor.roles.some((role) => role === "ADMIN" || role === "SUPER_ADMIN")) return true;
    if (isVendorUser(actor.roles)) return isBranchModuleEnabled(actor.userId);

    const membership = await prisma.salonStaff.findFirst({
        where: { userId: actor.userId, isActive: true, ...(salonId ? { salonId } : {}) },
        orderBy: { createdAt: "asc" },
        select: { salon: { select: { ownerId: true, parent: { select: { ownerId: true } } } } },
    });
    const vendorId = membership?.salon.parent?.ownerId ?? membership?.salon.ownerId;
    return vendorId ? isBranchModuleEnabled(vendorId) : false;
}

export async function resolveBranchSelection(
    vendorId: string,
    rootSalonId: string,
    requestedBranchId?: string | null,
): Promise<{ enabled: boolean; branchId?: string; validatedBranchId?: string }> {
    const rootSalon = await prisma.salon.findFirst({
        where: { id: rootSalonId, ownerId: vendorId, parentId: null },
        select: { id: true },
    });
    if (!rootSalon) {
        throw { status: 403, code: "SALON_ACCESS_DENIED", message: "You do not have access to this salon." };
    }

    const enabled = await isBranchModuleEnabled(vendorId);
    if (!enabled) return { enabled: false };

    let branchId: string | undefined;
    if (requestedBranchId) {
        const branch = await prisma.salon.findFirst({
            where: { id: requestedBranchId, parentId: rootSalon.id },
            select: { id: true },
        });
        if (!branch) {
            throw { status: 400, code: "INVALID_SALON_BRANCH_RELATIONSHIP", message: "The selected Branch does not belong to this Salon." };
        }
        branchId = branch.id;
    }

    return { enabled, branchId, validatedBranchId: branchId };
}

export async function isBranchModuleEnabledForSalon(salonId: string): Promise<boolean> {
    const salon = await prisma.salon.findUnique({
        where: { id: salonId },
        select: { ownerId: true, parent: { select: { ownerId: true } } },
    });
    const vendorId = salon?.parent?.ownerId ?? salon?.ownerId;
    return vendorId ? isBranchModuleEnabled(vendorId) : false;
}
