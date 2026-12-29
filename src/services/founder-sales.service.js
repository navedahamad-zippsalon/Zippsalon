import prisma from "../lib/prisma.js";

// These labels must match the stage masters.
const MILESTONES = {
  qualified: "Qualified",
  demo: "Demo Scheduled",
  negotiation: "Negotiation",
  won: "Won"
};

// These stages do not count as funnel progress.
const NOT_FORWARD = ["Lost", "Hold"];

// Select leads created in the period, then measure their recorded progress to date.
// This is a creation cohort, not a count of stage changes performed in the period.
// Timeline entries keep progress accurate even if a lead is later lost.
export const getSalesCohortReach = async (start, end) => {
  const cohortWhere = {
    status: "ACTIVE",
    createdAt: {
      gte: start,
      lt: end
    }
  };
  const [stages, cohort, moves] = await Promise.all([prisma.master.findMany({
    where: {
      type: "stages"
    },
    select: {
      id: true,
      label: true,
      sortOrder: true
    }
  }), prisma.lead.findMany({
    where: cohortWhere,
    select: {
      id: true,
      stageId: true
    }
  }), prisma.leadTimeline.findMany({
    where: {
      type: {
        in: ["stage_change", "deal_won"]
      },
      lead: cohortWhere
    },
    select: {
      leadId: true,
      text: true,
      type: true
    }
  })]);
  const stageByLabel = new Map(stages.map(stage => [stage.label, stage]));
  const stageById = new Map(stages.map(stage => [stage.id, stage]));

  // Stop early if required stages are missing.
  const missing = Object.values(MILESTONES).filter(label => !stageByLabel.has(label));
  if (missing.length > 0) {
    return {
      error: `Stage masters missing: ${missing.join(", ")}. Run the masters seed.`
    };
  }

  // Check longer names first to avoid partial stage-name matches.
  const forwardStages = stages.filter(stage => !NOT_FORWARD.includes(stage.label)).sort((a, b) => b.label.length - a.label.length);

  // Store the furthest stage reached by each lead.
  const furthest = new Map(cohort.map(lead => [lead.id, 0]));
  let lostCount = 0;

  // Include the lead's current stage.
  for (const lead of cohort) {
    const current = stageById.get(lead.stageId);
    if (!current) {
      continue;
    }
    if (current.label === "Lost") {
      lostCount += 1;
    }
    if (!NOT_FORWARD.includes(current.label)) {
      furthest.set(lead.id, current.sortOrder);
    }
  }

  // Include stages found in the lead timeline.
  for (const move of moves) {
    if (!furthest.has(move.leadId)) {
      continue;
    }

    // Signed proposals can record a deal_won event without a stage-change sentence.
    const target = move.type === "deal_won" ? stageByLabel.get(MILESTONES.won) : forwardStages.find(stage => move.text.endsWith(` to ${stage.label}`));
    if (target && target.sortOrder > furthest.get(move.leadId)) {
      furthest.set(move.leadId, target.sortOrder);
    }
  }

  // Count leads that reached this stage or beyond.
  const reachedValues = [...furthest.values()];
  const countReached = label => {
    const minimum = stageByLabel.get(label).sortOrder;
    return reachedValues.filter(sortOrder => sortOrder >= minimum).length;
  };

  // Apply a running min() down the funnel so the counts can never increase
  const total = cohort.length;
  const qualified = Math.min(total, countReached(MILESTONES.qualified));
  const demo = Math.min(qualified, countReached(MILESTONES.demo));
  const negotiation = Math.min(demo, countReached(MILESTONES.negotiation));
  const won = Math.min(negotiation, countReached(MILESTONES.won));
  return {
    total,
    qualified,
    demo,
    negotiation,
    won,
    lost: lostCount
  };
};
