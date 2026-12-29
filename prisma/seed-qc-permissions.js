import prisma from "../src/lib/prisma.js";

// Add only the QC permissions. Keep all existing permissions and assignments.
const permissions = [
  { key: "leads.send_qc", module: "leads", action: "send_qc", description: "Send a lead to QC" },
  { key: "qc.read", module: "qc", action: "read", description: "View leads submitted to QC" },
  { key: "qc.approve", module: "qc", action: "approve", description: "Approve a lead submitted to QC" },
  { key: "qc.decline", module: "qc", action: "decline", description: "Decline a lead submitted to QC" },
  { key: "qc.onboarding", module: "qc", action: "onboarding", description: "Update Founder-approved salon onboarding stages" },
];

const salesRoles = [
  "SALES_HEAD",
  "REGIONAL_SALES_MANAGER",
  "SALES_EXECUTIVE",
  "INSIDE_SALES_EXECUTIVE",
  "BUSINESS_DEVELOPMENT_EXECUTIVE",
  "PARTNER_MANAGER",
];

async function main() {
  const assignments = [
    ...salesRoles.map((role) => ({ role, permission: "leads.send_qc" })),
    ...["qc.read", "qc.approve", "qc.decline", "qc.onboarding", "notifications.read"].map((permission) => ({
      role: "QUALITY_CHECKER", permission,
    })),
    ...["FOUNDER", "ADMIN"].flatMap((role) =>
      permissions.map(({ key }) => ({ role, permission: key })),
    ),
  ];

  // Save the catalog and its role assignments together. Re-running adds no duplicates.
  await prisma.$transaction(async (tx) => {
    await tx.permission.createMany({ data: permissions, skipDuplicates: true });
    await tx.rolePermission.createMany({ data: assignments, skipDuplicates: true });
  });

  console.log("QC permissions and role assignments added/verified.");
}

main()
  .catch((error) => {
    console.error("QC permission seeding failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
