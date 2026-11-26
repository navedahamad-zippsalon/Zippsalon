import { randomUUID } from "crypto";
import { Prisma } from "@prisma/client";

type StaffProfileClient = Pick<Prisma.TransactionClient, "staffProfile">;

export async function ensureStaffProfile(
    tx: StaffProfileClient,
    staffUserId: string,
    vendorId: string,
    joiningDate = new Date(),
) {
    const dateOnly = new Date(Date.UTC(joiningDate.getUTCFullYear(), joiningDate.getUTCMonth(), joiningDate.getUTCDate()));
    return tx.staffProfile.upsert({
        where: { vendorId_staffUserId: { vendorId, staffUserId } },
        create: {
            staffUserId,
            vendorId,
            employeeId: `EMP-${randomUUID().replace(/-/g, "").toUpperCase()}`,
            joiningDate: dateOnly,
        },
        update: {},
    });
}
