import prisma from "./prisma.js";
import * as notifier from "./notify.js";

/**
 * Automates commercial deal closure lifecycle when a proposal is signed.
 * 1. Advances parent Lead stage to 'Won'.
 * 2. Sets probability to 100% and lead score to 100.
 * 3. Records a milestone entry in leadTimeline.
 * 4. Generates standard 3-phase onboarding tasks for Customer Success.
 * 5. Notifies CS assignee and company leadership.
 */
export const automateDealClosure = async ({
  proposal,
  actorId = null,
  db = prisma,
}) => {
  if (!proposal || !proposal.leadId) {
    return { success: false, reason: "Missing proposal or leadId" };
  }

  try {
    const lead = await db.lead.findUnique({ where: { id: proposal.leadId }, select: { qcLocked: true } });
    if (lead?.qcLocked) return { success: false, reason: "Lead is locked for QC" };
    // 1. Locate the 'Won' stage in master dictionary
    let wonStage = null;
    if (db.master?.findFirst) {
      wonStage = await db.master.findFirst({
        where: { type: "stages", label: "Won", active: true },
        select: { id: true, label: true },
      });
    }

    // 2. Advance parent Lead to 'Won' with 100% score & probability
    if (wonStage && db.lead?.update) {
      await db.lead.update({
        where: { id: proposal.leadId },
        data: {
          stageId: wonStage.id,
          score: 100,
          probability: 100,
          lastFollowup: new Date(),
        },
      });
    }

    // 3. Record Deal Won milestone in leadTimeline
    const amount = Number(proposal.amount || 0);
    const discount = Number(proposal.discount || 0);
    const netAmount = Math.max(0, amount - discount);

    if (db.leadTimeline?.create) {
      const subText = `Contract Value: ₹${amount.toLocaleString("en-IN")}${
        discount > 0
          ? ` (Discount: ₹${discount.toLocaleString("en-IN")}, Net: ₹${netAmount.toLocaleString("en-IN")})`
          : ""
      }`;

      await db.leadTimeline.create({
        data: {
          leadId: proposal.leadId,
          type: "deal_won",
          text: `Deal Closed: Proposal e-signed by ${proposal.signerName || "Client"}`,
          sub: subText,
          createdById: actorId || null,
        },
      });
    }

    // 4. Resolve CS assignee (default to Customer Success agent, or proposal creator / actor)
    let csAssigneeId = null;
    if (db.user?.findFirst) {
      const csUser = await db.user.findFirst({
        where: { role: "CUSTOMER_SUCCESS", isActive: true },
        select: { id: true },
      });
      csAssigneeId = csUser?.id || null;
    }

    const taskAssigneeId =
      csAssigneeId || proposal.createdById || actorId || null;

    // 5. Generate onboarding tasks
    const now = new Date();
    const addDays = (d, days) => new Date(d.getTime() + days * 86400000);

    const onboardingTasks = [
      {
        title: "Collect KYC & Business Documents (GST / PAN)",
        leadId: proposal.leadId,
        assigneeId: taskAssigneeId,
        priority: "HIGH",
        dueDate: addDays(now, 2),
        status: "TODO",
      },
      {
        title: "Configure Salon Service Menu & Staff Roster",
        leadId: proposal.leadId,
        assigneeId: taskAssigneeId,
        priority: "MEDIUM",
        dueDate: addDays(now, 5),
        status: "TODO",
      },
      {
        title: "Schedule Onboarding Training & Hardware Deployment",
        leadId: proposal.leadId,
        assigneeId: taskAssigneeId,
        priority: "HIGH",
        dueDate: addDays(now, 7),
        status: "TODO",
      },
    ];

    let tasksCreatedCount = 0;
    if (db.task?.createMany) {
      const taskResult = await db.task.createMany({
        data: onboardingTasks,
      });
      tasksCreatedCount = taskResult?.count ?? onboardingTasks.length;
    } else if (db.task?.create) {
      for (const t of onboardingTasks) {
        await db.task.create({ data: t });
      }
      tasksCreatedCount = onboardingTasks.length;
    }

    // 6. Notify dedicated CS Assignee (if distinct from creator and actor)
    if (
      csAssigneeId &&
      csAssigneeId !== proposal.createdById &&
      csAssigneeId !== actorId &&
      typeof notifier?.notifyUsers === "function"
    ) {
      await notifier.notifyUsers(
        [csAssigneeId],
        {
          type: "onboarding_tasks_assigned",
          title: `Onboarding tasks created for ${proposal.lead?.salon || "New Client"}`,
          subtitle: `${tasksCreatedCount} onboarding task(s) assigned`,
          entityType: "lead",
          entityId: proposal.leadId,
        },
        actorId,
      );
    }

    // 7. Notify Leadership of Deal Won
    try {
      if (typeof notifier?.notifyFounders === "function") {
        await notifier.notifyFounders(
          {
            type: "deal_won",
            title: `Deal Won: ${proposal.lead?.salon || "Salon"}`,
            subtitle: `Contract signed by ${proposal.signerName || "Client"} (₹${netAmount.toLocaleString("en-IN")})`,
            entityType: "lead",
            entityId: proposal.leadId,
          },
          actorId,
        );
      }
    } catch (notifErr) {
      console.warn("Could not dispatch leadership notification:", notifErr?.message);
    }

    return {
      success: true,
      wonStageId: wonStage?.id || null,
      tasksCreated: tasksCreatedCount,
      assigneeId: taskAssigneeId,
      netAmount,
    };
  } catch (error) {
    console.error("Error in automated deal closure pipeline:", error);
    return { success: false, error };
  }
};
