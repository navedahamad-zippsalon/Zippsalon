import prisma from "../src/lib/prisma.js";
import { createAcquisitionSalon } from "../src/services/qc.service.js";

// Bring previously forwarded submissions into the existing acquisition table once.
async function main() {
  const submissions = await prisma.qcSubmission.findMany({ where: { status: "APPROVED", salonId: null } });
  for (const submission of submissions) {
    await prisma.$transaction((tx) => createAcquisitionSalon(tx, submission));
  }
  console.log(`QC acquisition rows created: ${submissions.length}`);
}
main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
