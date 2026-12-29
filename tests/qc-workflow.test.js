import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  $transaction: vi.fn(),
  lead: { findUnique: vi.fn(), updateMany: vi.fn(), update: vi.fn() },
  qcSubmission: { findFirst: vi.fn(), create: vi.fn(), findUnique: vi.fn(), updateMany: vi.fn(), update: vi.fn() },
  salon: { findFirst: vi.fn(), create: vi.fn() },
  salonStageLog: { create: vi.fn() },
  leadTimeline: { create: vi.fn() },
  user: { findUnique: vi.fn() },
}));
vi.mock("../src/lib/prisma.js", () => ({ default: db }));
import { submitLeadToQc, decideQcSubmission, readQcSubmission } from "../src/services/qc.service.js";
import { qcDecisionSchema } from "../src/schemas/qc.schema.js";
import qcReadOnly from "../src/middlewares/qcReadOnly.js";

beforeEach(() => {
  vi.resetAllMocks();
  db.$transaction.mockImplementation((work) => work(db));
  db.lead.findUnique.mockResolvedValue({ id: "lead", execId: "sales", exec: { name: "Sales" }, stage: { label: "Won" },
    status: "ACTIVE", salon: "Test Salon", checklist: { gst: true }, notes: [], timeline: [], attachments: [], proposals: [] });
  db.qcSubmission.findFirst.mockResolvedValue(null);
  db.qcSubmission.create.mockImplementation(async ({ data }) => ({ id: "submission", ...data }));
  db.qcSubmission.findUnique.mockResolvedValue({ id: "submission", leadId: "lead", status: "PENDING", salesExecId: "sales", submittedById: "sales" });
  db.qcSubmission.updateMany.mockResolvedValue({ count: 1 });
  db.lead.updateMany.mockResolvedValue({ count: 1 });
  db.salon.findFirst.mockResolvedValue(null);
  db.salon.create.mockResolvedValue({ id: 'salon' });
  db.user.findUnique.mockResolvedValue({ name: "Checker", role: "QUALITY_CHECKER" });
});

describe("QC submission rules", () => {
  it("captures a separate lead version and writes the submission timeline in a transaction", async () => {
    const result = await submitLeadToQc("lead", "sales");
    expect(result.snapshot.checklist).toMatchObject({ gst: true, completed: 1, total: 9 });
    const original = await db.lead.findUnique.mock.results[0].value;
    original.salon = "Changed later";
    expect(result.snapshot.salon).toBe("Test Salon");
    expect(db.leadTimeline.create).toHaveBeenCalledOnce();
    expect(db.$transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: "Serializable" });
  });

  it("rejects another salesperson even when they know the lead ID", async () => {
    await expect(submitLeadToQc("lead", "other")).rejects.toMatchObject({ status: 403 });
    expect(db.qcSubmission.create).not.toHaveBeenCalled();
  });

  it.each([{ status: "ACTIVE", stage: { label: "Negotiation" } }, { status: "ARCHIVED", stage: { label: "Won" } }])("rejects ineligible lead %j", async (changes) => {
    const lead = await db.lead.findUnique();
    db.lead.findUnique.mockResolvedValue({ ...lead, ...changes });
    await expect(submitLeadToQc("lead", "sales")).rejects.toMatchObject({ status: 422 });
  });

  it.each(["PENDING", "APPROVED"])("does not resubmit a %s lead", async (status) => {
    db.qcSubmission.findFirst.mockResolvedValue({ status });
    await expect(submitLeadToQc("lead", "sales")).rejects.toMatchObject({ status: 409 });
  });

  it("blocks self review and a second decision", async () => {
    await expect(decideQcSubmission("submission", "sales", "approve")).rejects.toMatchObject({ status: 403 });
    db.qcSubmission.findUnique.mockResolvedValue({ status: "APPROVED" });
    await expect(decideQcSubmission("submission", "checker", "decline", "Mismatch")).rejects.toMatchObject({ status: 409 });
    expect(db.qcSubmission.updateMany).not.toHaveBeenCalled();
  });

  it("unlocks the lead only for QC decline", async () => {
    await decideQcSubmission("submission", "checker", "decline", "Please correct it");
    expect(db.lead.update).toHaveBeenCalledWith({ where: { id: "lead" }, data: { qcLocked: false } });
  });

  it("rejects a racing decision without adding a misleading timeline entry", async () => {
    db.qcSubmission.updateMany.mockResolvedValue({ count: 0 });
    await expect(decideQcSubmission("submission", "checker", "approve")).rejects.toMatchObject({ status: 409 });
    expect(db.leadTimeline.create).not.toHaveBeenCalled();
  });

  it("requires a plain-text reason for decline and rejects unknown decisions", () => {
    for (const body of [{ decision: "decline" }, { decision: "decline", reason: " " }, { decision: "delete" }, { decision: "decline", reason: "<script>" }, { decision: "decline", reason: "x".repeat(2001) }]) {
      expect(qcDecisionSchema.safeParse({ body }).success).toBe(false);
    }
    expect(qcDecisionSchema.safeParse({ body: { decision: "decline", reason: "Owner could not confirm.\nPlease call again." } }).success).toBe(true);
  });

  it("restricts Founder detail reads to approved submissions", async () => {
    db.qcSubmission.findFirst.mockResolvedValue(null);
    await expect(readQcSubmission("submission", true)).rejects.toMatchObject({ status: 404 });
    expect(db.qcSubmission.findFirst).toHaveBeenCalledWith({ where: { id: "submission", status: "APPROVED" } });
  });

  it("blocks QC lead writes independently of assigned permissions", async () => {
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
    const next = vi.fn();
    await qcReadOnly({ method: "PUT", userId: "checker" }, res, next);
    expect(res.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
  });
});
