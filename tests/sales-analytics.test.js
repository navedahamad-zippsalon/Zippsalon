import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { buildClosureEventFilter, buildActiveTaskScope } from "../src/lib/salesAnalytics.js";
import { buildLeadScope } from "../src/lib/dataIsolation.js";

// Evaluate the subset of Prisma filters used here against realistic sample rows.
function matches(row, where) {
  return Object.entries(where).every(([key, value]) => {
    if (key === "AND") return value.every((condition) => matches(row, condition));
    if (key === "OR") return value.some((condition) => matches(row, condition));
    if (value === null || typeof value !== "object") return row?.[key] === value;
    if ("endsWith" in value) return row[key].endsWith(value.endsWith);
    if ("gte" in value) return row[key] >= value.gte && row[key] <= value.lte;
    return row?.[key] != null && matches(row[key], value);
  });
}

describe("closed-deal analytics", () => {
  for (const name of ["dashboard", "reports", "leaderboard"]) {
    it(`${name} counts signed and manual wins once, with dates and visibility preserved`, async () => {
      const source = readFileSync(new URL(`../src/controllers/${name}.controller.js`, import.meta.url), "utf8");
      const declaration = source.match(/const getClosedLeads = async [\s\S]*?\n};/)[0];
      const start = new Date("2026-11-01T00:00:00Z"), end = new Date("2026-11-30T00:00:00Z");
      const user = { id: "rep", role: "SALES_EXECUTIVE", region: "Pune" };
      const wonLead = { status: "ACTIVE", stage: { label: "Won" }, execId: "rep" };
      const entry = (leadId, type, text, lead = wonLead, createdAt = new Date("2026-11-10T00:00:00Z")) =>
        ({ leadId, type, text, lead, createdAt });
      const rows = [
        entry("signed", "deal_won", "Deal Closed: Proposal e-signed by Client"),
        entry("manual", "stage_change", "Stage changed from Negotiation to Won"),
        entry("manual", "deal_won", "Deal Closed", wonLead, new Date("2026-11-11T00:00:00Z")),
        entry("archived", "deal_won", "Deal Closed", { ...wonLead, status: "ARCHIVED" }),
        entry("reopened", "deal_won", "Deal Closed", { ...wonLead, stage: { label: "Qualified" } }),
        entry("old", "deal_won", "Deal Closed", wonLead, new Date("2026-10-01T00:00:00Z")),
        entry("other", "deal_won", "Deal Closed", { ...wonLead, execId: "other", city: { label: "Delhi" } }),
        entry("lost", "stage_change", "Stage changed from Qualified to Lost", { ...wonLead, stage: { label: "Lost" } }),
      ];
      const prisma = { leadTimeline: { findMany: async ({ where }) => rows.filter((row) => matches(row, where)) } };
      const context = vm.createContext({ prisma, buildClosureEventFilter,
        leadBase: (actor) => ({ status: "ACTIVE", ...buildLeadScope(actor) }) });
      const read = vm.runInContext(`${declaration}\ngetClosedLeads`, context);
      const call = (stage) => name === "leaderboard" ? read(stage, start, end) : read(user, stage, start, end);
      const won = await call("Won");
      expect(won.map((row) => row.leadId)).toEqual(name === "leaderboard" ? ["signed", "manual", "other"] : ["signed", "manual"]);
      expect(won.find((row) => row.leadId === "manual").createdAt).toEqual(new Date("2026-11-11T00:00:00Z"));
      expect((await call("Lost")).map((row) => row.leadId)).toEqual(["lost"]);
    });
  }
});

describe("task analytics visibility", () => {
  for (const role of ["REGIONAL_SALES_MANAGER", "SALES_EXECUTIVE"]) {
    it(`${role} keeps territory/ownership rules when excluding archived leads`, () => {
      const scope = buildActiveTaskScope({ id: "me", role, region: "Pune" });
      const task = (assigneeId, city, status = "ACTIVE", execId = "other") =>
        ({ assigneeId, leadId: "lead", lead: { status, execId, city: { label: city } } });
      expect(matches(task("other", "Delhi"), scope)).toBe(false);
      expect(matches(task("me", "Delhi"), scope)).toBe(true);
      expect(matches(task("other", "Pune"), scope)).toBe(true);
      expect(matches(task("me", "Pune", "ARCHIVED"), scope)).toBe(false);
      expect(matches({ assigneeId: "me", leadId: null }, scope)).toBe(true);
      expect(matches({ assigneeId: "other", leadId: null }, scope)).toBe(role === "REGIONAL_SALES_MANAGER");
    });
  }
  it("retains global access for admins while excluding archived leads", () => {
    const scope = buildActiveTaskScope({ id: "admin", role: "ADMIN" });
    expect(matches({ leadId: "lead", lead: { status: "ACTIVE" } }, scope)).toBe(true);
    expect(matches({ leadId: "lead", lead: { status: "ARCHIVED" } }, scope)).toBe(false);
    expect(matches({ leadId: null }, scope)).toBe(true);
  });
  for (const name of ["dashboard", "reports"]) {
    it(`${name} uses the protected task scope in its calculations`, () => {
      const source = readFileSync(new URL(`../src/controllers/${name}.controller.js`, import.meta.url), "utf8");
      expect(source).toContain("const taskScope = buildActiveTaskScope;");
      expect(source).toContain("AND: [taskScope(user),");
    });
  }
});
