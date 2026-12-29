// Nightly Cron Job for Metric Snapshots
// Runs at 00:30 IST every day via node-cron
// Upserts into MetricSnapshot by (date, metricKey) so it is idempotent and safe to rerun

import cron from "node-cron";
import prisma from "../lib/prisma.js";
import { LIVE_SALON_WHERE } from "../lib/onboarding.js";
import { getMonthKey, istDate, getIstParts } from "../lib/date-helpers.js";
import { TIMEZONE } from "../config/founder.config.js";
import { calendarDate } from "../lib/founder-analytics.js";

/**
 * Calculates and upserts snapshot metrics for a given date/month.
 * 
 * @param {Date} [targetDate=new Date()]
 */
export async function runMetricSnapshotRollup(targetDate = new Date()) {
  const ist = getIstParts(targetDate);
  const monthKey = `${ist.year}-${String(ist.month).padStart(2, "0")}`;
  // MetricSnapshot.date is DATE-only. Store the calendar month as UTC midnight;
  // using an IST instant would truncate to the previous UTC date in PostgreSQL.
  const firstOfMonth = new Date(Date.UTC(ist.year, ist.month - 1, 1));

  console.log(`[SNAPSHOT_CRON] Running nightly metric rollup for ${monthKey} (IST Date: ${ist.year}-${ist.month}-${ist.day})...`);

  try {
    // 1. Calculate MRR: Sum of monthly-normalized active subscriptions
    const activeSubs = await prisma.subscription.findMany({
      where: { status: "ACTIVE", startedAt: { lte: targetDate } },
      select: { amount: true, interval: true },
    });

    let currentMrr = 0;
    for (const sub of activeSubs) {
      const amt = Number(sub.amount || 0);
      currentMrr += sub.interval === "ANNUAL" ? amt / 12 : amt;
    }
    currentMrr = Math.round(currentMrr);

    // 2. Calculate Total Revenue captured this month
    const startOfMonth = istDate(ist.year, ist.month, 1, 0, 0, 0, 0);
    const nextMonth = ist.month === 12 ? 1 : ist.month + 1;
    const nextYear = ist.month === 12 ? ist.year + 1 : ist.year;
    const endOfMonth = new Date(istDate(nextYear, nextMonth, 1, 0, 0, 0, 0).getTime() - 1);

    const revEvents = await prisma.revenueEvent.aggregate({
      _sum: { amount: true },
      where: {
        capturedAt: {
          gte: startOfMonth,
          lte: targetDate < endOfMonth ? targetDate : endOfMonth,
        },
      },
    });
    const monthlyRevenue = Number(revEvents._sum.amount || 0);

    // 3. Get Revenue Target
    const targetRec = await prisma.revenueTarget.findUnique({
      where: { month: monthKey },
    });
    const targetAmount = targetRec ? Number(targetRec.targetAmount) : 0;

    // 4. Active Salons (Live with >= 1 booking in last 30 days)
    const thirtyDaysAgo = new Date(targetDate.getTime() - 30 * 86400 * 1000);
    const liveSalons = await prisma.salon.findMany({
      where: {
        ...LIVE_SALON_WHERE,
        goLiveAt: { lte: targetDate },
      },
      select: {
        id: true,
        bookings: {
          where: {
            status: "COMPLETED",
            bookingDate: { gte: thirtyDaysAgo, lte: targetDate },
          },
          select: { id: true },
          take: 1,
        },
      },
    });
    const activeSalonsCount = liveSalons.filter((s) => s.bookings.length > 0).length;

    // 5. Total Customers up to targetDate
    const customerCount = await prisma.customer.count({
      where: { createdAt: { lte: targetDate } },
    });

    // 6. DAU & MAU from AppMetricDaily
    const latestDaily = await prisma.appMetricDaily.findFirst({
      where: { date: { lte: calendarDate(targetDate) } },
      orderBy: { date: "desc" },
    });
    const dau = latestDaily?.dau;
    const mau = latestDaily?.mau;

    // List of metrics to upsert
    const metricsToUpsert = [
      { key: "mrr", value: currentMrr },
      { key: "revenue", value: monthlyRevenue },
      { key: "target", value: targetAmount },
      { key: "active_salons", value: activeSalonsCount },
      { key: "customers", value: customerCount },
      { key: "dau", value: dau },
      { key: "mau", value: mau },
    ];

    for (const metric of metricsToUpsert) {
      // Don't persist invented telemetry into historical snapshots. Unknown
      // measurements stay absent and are displayed as gaps by the charts.
      if (metric.value === undefined || metric.value === null) continue;
      await prisma.metricSnapshot.upsert({
        where: {
          date_metricKey: {
            date: firstOfMonth,
            metricKey: metric.key,
          },
        },
        create: {
          date: firstOfMonth,
          metricKey: metric.key,
          value: metric.value,
        },
        update: {
          value: metric.value,
        },
      });
    }

    console.log(`[SNAPSHOT_CRON] Successfully rolled up ${metricsToUpsert.length} metrics for ${monthKey}.`);
    return { success: true, count: metricsToUpsert.length, month: monthKey };
  } catch (error) {
    console.error(`[SNAPSHOT_CRON] Rollup failed for ${monthKey}:`, error);
    throw error;
  }
}

/**
 * Initializes the node-cron scheduler (runs daily at 00:30 IST).
 */
export function initSnapshotCron() {
  // Cron format: "30 0 * * *" = 00:30 AM every day
  cron.schedule(
    "30 0 * * *",
    async () => {
      console.log("[CRON] Triggering scheduled nightly metric snapshot rollup...");
      try {
        await runMetricSnapshotRollup();
      } catch (err) {
        console.error("[CRON] Error during nightly snapshot rollup:", err);
      }
    },
    {
      timezone: TIMEZONE,
    }
  );
  console.log(`⏰ Nightly Snapshot Cron initialized (00:30 ${TIMEZONE}).`);
}

