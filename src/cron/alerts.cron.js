// Alerts Engine for Founder Command Center
// Runs every 15 minutes via node-cron
// Generates alerts/notifications for qc_waiting, churn_risk, subscriptions_expiring, payment_failed

import cron from "node-cron";
import prisma from "../lib/prisma.js";
import { LIVE_SALON_WHERE } from "../lib/onboarding.js";
import { TIMEZONE } from "../config/founder.config.js";

export async function runAlertsEngine() {
  console.log("[ALERTS_CRON] Scanning for operational alerts...");

  const founder = await prisma.user.findFirst({
    where: { role: "FOUNDER", isActive: true },
    select: { id: true },
  });

  if (!founder) return;

  const now = new Date();
  const sevenDaysFromNow = new Date(now.getTime() + 7 * 86400 * 1000);
  const fourteenDaysAgo = new Date(now.getTime() - 14 * 86400 * 1000);

  let createdAlerts = 0;

  // 1. qc_waiting: Salons waiting in QC_PENDING >= 2 days
  const qcSalons = await prisma.salon.findMany({
    where: { onboardingStage: "QC_PENDING", daysInStage: { gte: 2 } },
    take: 5,
  });

  for (const s of qcSalons) {
    const existing = await prisma.notification.findFirst({
      where: { userId: founder.id, type: "qc_waiting", entityId: s.id, read: false },
    });
    if (!existing) {
      await prisma.notification.create({
        data: {
          userId: founder.id,
          type: "qc_waiting",
          title: "QC Waiting Approval",
          subtitle: `${s.name} is waiting in QC for ${s.daysInStage} days`,
          entityType: "salon",
          entityId: s.id,
        },
      });
      createdAlerts++;
    }
  }

  // 2. churn_risk: Live salons with zero bookings in past 14 days
  const liveSalons = await prisma.salon.findMany({
    where: LIVE_SALON_WHERE,
    select: {
      id: true,
      name: true,
      bookings: {
        where: { bookingDate: { gte: fourteenDaysAgo } },
        take: 1,
      },
    },
    take: 10,
  });

  for (const s of liveSalons) {
    if (s.bookings.length === 0) {
      const existing = await prisma.notification.findFirst({
        where: { userId: founder.id, type: "churn_risk", entityId: s.id, read: false },
      });
      if (!existing) {
        await prisma.notification.create({
          data: {
            userId: founder.id,
            type: "churn_risk",
            title: "Churn Risk Detected",
            subtitle: `${s.name} has no bookings in the last 14 days`,
            entityType: "salon",
            entityId: s.id,
          },
        });
        createdAlerts++;
      }
    }
  }

  // 3. subscriptions_expiring: Active subscriptions renewing in next 7 days
  const expiringSubs = await prisma.subscription.findMany({
    where: { status: "ACTIVE", renewsAt: { gte: now, lte: sevenDaysFromNow } },
    include: { salon: { select: { id: true, name: true } } },
    take: 5,
  });

  for (const sub of expiringSubs) {
    const existing = await prisma.notification.findFirst({
      where: { userId: founder.id, type: "subscriptions_expiring", entityId: sub.id, read: false },
    });
    if (!existing) {
      await prisma.notification.create({
        data: {
          userId: founder.id,
          type: "subscriptions_expiring",
          title: "Subscription Expiring Soon",
          subtitle: `Subscription for ${sub.salon.name} renews within 7 days`,
          entityType: "subscription",
          entityId: sub.id,
        },
      });
      createdAlerts++;
    }
  }

  // 4. payment_failed / overdue invoices
  const failedInvoices = await prisma.invoice.findMany({
    where: { status: { in: ["failed", "overdue"] }, dueDate: { lt: now } },
    include: { salon: { select: { id: true, name: true } } },
    take: 5,
  });

  for (const inv of failedInvoices) {
    const existing = await prisma.notification.findFirst({
      where: { userId: founder.id, type: "payment_failed", entityId: inv.id, read: false },
    });
    if (!existing) {
      await prisma.notification.create({
        data: {
          userId: founder.id,
          type: "payment_failed",
          title: "Invoice Payment Failed / Overdue",
          subtitle: `${inv.number} (₹${inv.amount}) for ${inv.salon.name} is past due`,
          entityType: "invoice",
          entityId: inv.id,
        },
      });
      createdAlerts++;
    }
  }

  console.log(`[ALERTS_CRON] Alert scan complete. Created ${createdAlerts} new notifications.`);
  return { success: true, createdCount: createdAlerts };
}

export function initAlertsCron() {
  // Every 15 minutes
  cron.schedule(
    "*/15 * * * *",
    async () => {
      try {
        await runAlertsEngine();
      } catch (err) {
        console.error("[ALERTS_CRON] Failed running alerts scan:", err);
      }
    },
    { timezone: TIMEZONE }
  );
  console.log(`⏰ Alerts Cron initialized (every 15 min, ${TIMEZONE}).`);
}

