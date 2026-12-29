// Backfill Script for Metric Snapshots across past N months
import { runMetricSnapshotRollup } from "../cron/snapshot.cron.js";
import prisma from "../lib/prisma.js";
import { getPastMonths, getMonthRange } from "../lib/date-helpers.js";

async function backfillSnapshots(monthCount = 6) {
  console.log(`🚀 Starting Snapshot Backfill for past ${monthCount} months...`);
  const months = getPastMonths(monthCount);

  for (const m of months) {
    console.log(`Processing backfill for month: ${m}...`);
    const { start } = getMonthRange(m);
    // Use mid-month date to compute representative metrics
    const midMonthDate = new Date(start.getTime() + 15 * 86400 * 1000);
    await runMetricSnapshotRollup(midMonthDate);
  }

  console.log(`✅ Snapshot Backfill Complete for months: ${months.join(", ")}`);
}

backfillSnapshots(6)
  .catch((e) => {
    console.error("❌ Backfill failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

