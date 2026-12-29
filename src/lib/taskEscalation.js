import prisma from "./prisma.js";
import { notifyUsers } from "./notify.js";

export const HOT_LEAD_THRESHOLD = 80;

/**
 * Escalate open tasks for hot leads (Score >= 80)
 * When a lead reaches high velocity / hot status:
 * 1. Elevates priority of all open tasks to HIGH.
 * 2. Writes an escalation audit event to leadTimeline.
 * 3. Notifies assignees of the urgent priority change.
 */
export const escalateOpenTasksForHotLead = async ({
  leadId,
  score,
  salonName = "Lead",
  actorId = null,
  db = prisma,
}) => {
  if (!leadId || score < HOT_LEAD_THRESHOLD || !db?.task?.findMany) {
    return { escalatedCount: 0 };
  }

  try {
    const openTasks = await db.task.findMany({
      where: {
        leadId,
        status: { in: ["TODO", "IN_PROGRESS"] },
        priority: { not: "HIGH" },
      },
      select: { id: true, title: true, assigneeId: true },
    });

    if (!openTasks || openTasks.length === 0) {
      return { escalatedCount: 0 };
    }

    const taskIds = openTasks.map((t) => t.id);

    if (db.task.updateMany) {
      await db.task.updateMany({
        where: { id: { in: taskIds } },
        data: { priority: "HIGH" },
      });
    }

    if (db.leadTimeline?.create) {
      await db.leadTimeline.create({
        data: {
          leadId,
          type: "task_escalation",
          text: `Hot Lead escalation (Score ${score}): ${openTasks.length} open task(s) escalated to HIGH priority`,
          createdById: actorId || null,
        },
      });
    }

    const assigneeIds = [
      ...new Set(openTasks.map((t) => t.assigneeId).filter(Boolean)),
    ];
    if (assigneeIds.length > 0) {
      await notifyUsers(
        assigneeIds,
        {
          type: "task_escalated",
          title: "Task escalated to HIGH priority",
          subtitle: `${salonName} reached Hot Lead status (Score ${score})`,
          entityType: "lead",
          entityId: leadId,
        },
        actorId,
      );
    }

    return { escalatedCount: openTasks.length };
  } catch (error) {
    console.error("Error escalating open tasks for hot lead:", error);
    return { escalatedCount: 0, error };
  }
};

/**
 * Recalculate lead score & probability when a task reaches DONE or changes status.
 * Completing milestone tasks adds execution momentum to the lead.
 */
export const syncLeadFromTaskOutcome = async ({
  leadId,
  completedTaskTitle = null,
  actorId = null,
  db = prisma,
  calculateScoreFn = null,
}) => {
  if (!leadId || !db?.lead?.findUnique) {
    return null;
  }

  try {
    const lead = await db.lead.findUnique({
      where: { id: leadId },
      include: {
        stage: { select: { id: true, label: true } },
      },
    });

    if (!lead || !lead.stage) return null;

    // Terminal states do not adjust score from tasks
    if (["Won", "Lost"].includes(lead.stage.label)) {
      return null;
    }

    let completedTasksCount = 0;
    if (db.task?.count) {
      completedTasksCount = await db.task.count({
        where: { leadId, status: "DONE" },
      });
    }

    // Task execution bonus: +4 points per completed milestone task (capped at 16 points)
    const taskBonus = Math.min(16, completedTasksCount * 4);

    let baseScore = lead.score;
    let baseProbability = lead.probability;

    if (typeof calculateScoreFn === "function") {
      const computed = calculateScoreFn(lead, lead.stage.label);
      baseScore = computed.score;
      baseProbability = computed.probability;
    }

    const newProbability = Math.min(100, Math.max(0, baseProbability + taskBonus));
    const newScore = Math.min(100, Math.max(0, baseScore + taskBonus));

    if (db.lead?.update) {
      await db.lead.update({
        where: { id: leadId },
        data: {
          score: newScore,
          probability: newProbability,
        },
      });
    }

    if (completedTaskTitle && db.leadTimeline?.create) {
      await db.leadTimeline.create({
        data: {
          leadId,
          type: "task_milestone",
          text: `Task completed: "${completedTaskTitle}". Score updated to ${newScore} (+${taskBonus} task execution bonus)`,
          createdById: actorId || null,
        },
      });
    }

    // If new score hits 80+, escalate any other remaining open tasks
    if (newScore >= HOT_LEAD_THRESHOLD) {
      await escalateOpenTasksForHotLead({
        leadId,
        score: newScore,
        salonName: lead.salon,
        actorId,
        db,
      });
    }

    return {
      leadId,
      score: newScore,
      probability: newProbability,
      taskBonus,
      completedTasksCount,
    };
  } catch (error) {
    console.error("Error syncing lead score from task outcome:", error);
    return null;
  }
};

