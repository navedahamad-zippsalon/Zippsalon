import { buildTaskScope } from "./dataIsolation.js";

// Manual stage changes and automatic proposal signing both record a closure.
// Readers still deduplicate by leadId, so the same deal is counted only once.
export function buildClosureEventFilter(stageLabel) {
  const stageChange = {
    type: "stage_change",
    text: { endsWith: ` to ${stageLabel}` },
  };
  if (stageLabel === "Won") {
    return { OR: [stageChange, { type: "deal_won" }] };
  }
  return stageChange;
}

// Keep the visibility rule AND the active-lead rule. Both can contain OR.
export function buildActiveTaskScope(user) {
  return {
    AND: [
      buildTaskScope(user),
      { OR: [{ leadId: null }, { lead: { status: "ACTIVE" } }] },
    ],
  };
}
