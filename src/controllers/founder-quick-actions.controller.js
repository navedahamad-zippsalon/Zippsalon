// Controller for Founder Quick Actions (Module 11)
import prisma from "../lib/prisma.js";
import { sendSuccess, sendError } from "../lib/response.js";

/**
 * 11.1 GET /founder/quick-actions
 * Returns the 7 quick actions and whether they are enabled
 */
export const getQuickActions = async (req, res, next) => {
  try {
    const actions = [
      {
        key: "add_salon",
        label: "Add Salon",
        description: "Register a new salon partner directly into onboarding pipeline",
        enabled: true,
        endpoint: "/api/v1/salons",
        method: "POST",
      },
      {
        key: "schedule_meeting",
        label: "Schedule Meeting",
        description: "Create an investor review, salon visit, or strategic deadline",
        enabled: true,
        endpoint: "/api/v1/founder/calendar",
        method: "POST",
      },
      {
        key: "approve_qc",
        label: "Approve QC",
        description: "Validate salon documents and approve for Go Live",
        enabled: true,
        endpoint: "/api/v1/founder/acquisition/salons/:id/qc",
        method: "PUT",
      },
      {
        key: "generate_report",
        label: "Generate Report",
        description: "Trigger on-demand PDF / Excel financial and board reports",
        enabled: true,
        endpoint: "/api/v1/founder/reports/generate",
        method: "POST",
      },
      {
        key: "create_invoice",
        label: "Create Invoice",
        description: "Issue a new GST-compliant SaaS subscription invoice",
        enabled: true,
        endpoint: "/api/v1/founder/finance/invoices",
        method: "POST",
      },
      {
        key: "launch_feature",
        label: "Launch New Feature",
        description: "Control gradual feature rollout percentage and audience",
        enabled: true,
        endpoint: "/api/v1/founder/product/launches",
        method: "POST",
      },
      {
        key: "send_whatsapp",
        label: "Send WhatsApp Campaign",
        description: "Automated broadcast marketing messaging to salon networks",
        enabled: false, // Explicitly deferred as requested
        endpoint: "/api/v1/campaigns/whatsapp",
        method: "POST",
      },
    ];

    return sendSuccess(res, actions);
  } catch (err) {
    return next(err);
  }
};

/**
 * 11.2 POST /salons
 * Add Salon quick action
 */
export const addSalon = async (req, res, next) => {
  try {
    const { name, owner, mobile, email, city, address, gst, plan = "growth", ownerExecId } = req.body;
    if (!name || !owner || !mobile || !city) {
      return sendError(res, 400, "VALIDATION_ERROR", "name, owner, mobile, and city are required");
    }

    const salon = await prisma.salon.create({
      data: {
        name,
        owner,
        mobile,
        email: email || null,
        city,
        address: address || null,
        gst: gst || null,
        plan,
        onboardingStage: "WAITING",
        daysInStage: 0,
        ownerExecId: ownerExecId || req.userId || null,
      },
    });

    // Write initial stage log
    await prisma.salonStageLog.create({
      data: {
        salonId: salon.id,
        toStage: "WAITING",
        daysInStage: 0,
        enteredAt: new Date(),
      },
    });

    return sendSuccess(res, salon, {}, 201);
  } catch (err) {
    return next(err);
  }
};

/**
 * 11.4 POST /founder/product/launches
 * Feature flag rollout
 */
export const launchFeature = async (req, res, next) => {
  try {
    const { featureKey, rolloutPct = 10, audience = "beta_salons", notes } = req.body;
    if (!featureKey) {
      return sendError(res, 400, "VALIDATION_ERROR", "featureKey is required");
    }

    const flag = await prisma.featureFlag.upsert({
      where: { featureKey },
      create: {
        featureKey,
        rolloutPct: Number(rolloutPct),
        audience,
        notes: notes || null,
        isEnabled: Number(rolloutPct) > 0,
      },
      update: {
        rolloutPct: Number(rolloutPct),
        audience,
        notes: notes || null,
        isEnabled: Number(rolloutPct) > 0,
      },
    });

    return sendSuccess(res, flag);
  } catch (err) {
    return next(err);
  }
};

