import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { randomUUID, randomInt } from "node:crypto";
import request from "supertest";
import jwt from "jsonwebtoken";
import prisma from "../src/lib/prisma.js";

// Exercise real HTTP routes and PostgreSQL without notifying existing staff.
vi.mock("../src/lib/notify.js", () => ({ notifyUsers: vi.fn(), notifyFounders: vi.fn() }));
import app from "../src/app.js";

const prefix = `QC test ${randomUUID()}`;
const userIds = [];
const leadIds = [];
const users = {};
let wonStage;

function token(user) {
  return jwt.sign({ sub: user.id }, process.env.JWT_SECRET, { expiresIn: "5m" });
}
function as(user, method, path) {
  return request(app)[method](path).set("Authorization", `Bearer ${token(user)}`);
}
async function newLead(owner) {
  const lead = await prisma.lead.create({ data: {
    salon: prefix, owner: "Fixture Owner", mobile: "9876543210", stageId: wonStage.id, execId: owner.id,
    checklist: { create: { gst: true } }, notes: { create: { text: "Original note", authorId: owner.id } },
  } });
  leadIds.push(lead.id);
  return lead;
}

beforeAll(async () => {
  wonStage = await prisma.master.findFirst({ where: { type: "stages", label: "Won", active: true } });
  if (!wonStage) throw new Error("Local QC integration tests require the existing Won master stage");
  for (const [key, role] of Object.entries({ sales: "SALES_EXECUTIVE", other: "SALES_EXECUTIVE", checker: "QUALITY_CHECKER", checkerTwo: "QUALITY_CHECKER", founder: "FOUNDER" })) {
    const id = randomUUID();
    const user = await prisma.user.create({ data: {
      id, name: `QC ${key}`, email: `${id}@qc-test.invalid`, mobile: String(randomInt(1000000000, 9999999999)), password: "unusable-test-password", role,
    } });
    userIds.push(user.id);
    users[key] = user;
  }
}, 15000);

afterAll(async () => {
  // Remove only records created by this test; existing accounts and leads are untouched.
  await prisma.qcSubmission.deleteMany({ where: { leadId: { in: leadIds } } });
  await prisma.salon.deleteMany({ where: { leadId: { in: leadIds } } });
  await prisma.lead.deleteMany({ where: { id: { in: leadIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.$disconnect();
});

describe("QC HTTP workflow with PostgreSQL", () => {
  it("supports submit, read-only review, decline, resubmit, approval and Founder handoff", async () => {
    const lead = await newLead(users.sales);
    expect((await request(app).get("/api/qc")).status).toBe(401);
    expect((await as(users.sales, "get", "/api/qc")).status).toBe(403);
    expect((await as(users.other, "post", `/api/leads/${lead.id}/qc`)).status).toBe(403);
    const sent = await as(users.sales, "post", `/api/leads/${lead.id}/qc`);
    expect(sent.status).toBe(201);
    const firstId = sent.body.data.id;
    expect((await as(users.sales, "put", `/api/leads/${lead.id}`).send({ salon: "Blocked edit" })).status).toBe(409);
    expect((await as(users.sales, "put", `/api/leads/${lead.id}/stage`).send({ stageId: wonStage.id })).status).toBe(409);
    expect((await as(users.sales, "post", `/api/leads/${lead.id}/qc`)).status).toBe(409);
    const list = await as(users.checker, "get", "/api/qc").query({ q: prefix, limit: 1 });
    expect(list.body.meta.total).toBe(1);
    expect(list.body.data[0].id).toBe(firstId);
    expect(list.body.data[0]).not.toHaveProperty("snapshot");
    expect((await as(users.checker, "get", `/api/leads/${lead.id}`)).status).toBe(403);
    expect((await as(users.checker, "put", `/api/leads/${lead.id}`).send({ salon: "Tampered" })).status).toBe(403);
    await prisma.leadNote.updateMany({ where: { leadId: lead.id }, data: { text: "Corrected later" } });
    const detail = await as(users.checker, "get", `/api/qc/${firstId}`);
    expect(detail.body.data.snapshot.notes[0].text).toBe("Original note");
    expect(detail.body.data.snapshot.checklist.completed).toBe(1);
    expect((await as(users.founder, "get", `/api/v1/founder/acquisition/qc-submissions/${firstId}`)).status).toBe(404);
    expect((await as(users.checker, "put", `/api/qc/${firstId}/decision`).send({ decision: "decline" })).status).toBe(400);
    expect((await as(users.checker, "put", `/api/qc/${firstId}/decision`).send({ decision: "decline", reason: "Please confirm the owner." })).status).toBe(200);
    expect((await prisma.lead.findUnique({ where: { id: lead.id } })).qcLocked).toBe(false);
    expect((await as(users.sales, "put", `/api/leads/${lead.id}`).send({ salon: prefix + ' corrected' })).status).toBe(200);
    const resent = await as(users.sales, "post", `/api/leads/${lead.id}/qc`);
    expect(resent.status).toBe(201);
    const secondId = resent.body.data.id;
    expect(secondId).not.toBe(firstId);
    expect((await as(users.checker, "put", `/api/qc/${secondId}/decision`).send({ decision: "approve" })).status).toBe(200);
    expect((await as(users.checkerTwo, "put", `/api/qc/${secondId}/decision`).send({ decision: "decline", reason: "Late decision" })).status).toBe(409);
    expect((await as(users.sales, "post", `/api/leads/${lead.id}/qc`)).status).toBe(409);
    const founderList = await as(users.founder, "get", "/api/v1/founder/acquisition/qc-submissions").query({ q: prefix, status: "ALL", refresh: true });
    expect(founderList.body.data.map((row) => row.id)).toEqual([secondId]);
    const founderDetail = await as(users.founder, "get", `/api/v1/founder/acquisition/qc-submissions/${secondId}`);
    expect(founderDetail.body.data.snapshot.notes[0].text).toBe("Corrected later");
    expect(await prisma.salon.count({ where: { leadId: lead.id } })).toBe(1);
    expect(await prisma.qcSubmission.count({ where: { leadId: lead.id } })).toBe(2);
    expect((await as(users.founder, "delete", `/api/leads/${lead.id}`).query({ permanent: true })).status).toBe(409);
    const salon = await prisma.salon.findFirst({ where: { leadId: lead.id } });
    expect(salon.founderStatus).toBe('PENDING');
    const acquisitionRows = await as(users.founder, 'get', '/api/v1/founder/acquisition/salons').query({ city: 'Not provided', limit: 100, refresh: true });
    expect(acquisitionRows.body.data.some((row) => row.salonId === salon.id && row.founderStatus === 'PENDING')).toBe(true);
    expect((await as(users.checker, 'put', `/api/qc/salons/${salon.id}/stage`).send({ stage: 'KYC_PENDING', expectedStage: 'WAITING' })).status).toBe(403);
    expect((await as(users.founder, 'put', `/api/v1/founder/acquisition/salons/${salon.id}/qc`).send({ decision: 'approve' })).status).toBe(200);
    expect((await prisma.salon.findUnique({ where: { id: salon.id } })).goLiveAt).toBe(null);
    expect((await as(users.founder, 'put', `/api/qc/salons/${salon.id}/stage`).send({ stage: 'KYC_PENDING', expectedStage: 'WAITING' })).status).toBe(403);
    expect((await as(users.checker, 'put', `/api/qc/salons/${salon.id}/stage`).send({ stage: 'LIVE', expectedStage: 'WAITING' })).status).toBe(422);
    let current = 'WAITING';
    for (const stage of ['KYC_PENDING', 'AGREEMENT_PENDING', 'QC_PENDING', 'GO_LIVE', 'LIVE']) {
      expect((await as(users.checker, 'put', `/api/qc/salons/${salon.id}/stage`).send({ stage, expectedStage: current })).status).toBe(200);
      current = stage;
    }
    const live = await prisma.salon.findUnique({ where: { id: salon.id } });
    expect(live.onboardingStage).toBe('LIVE');
    expect(live.goLiveAt).not.toBe(null);
    const updatedTable = await as(users.founder, 'get', '/api/v1/founder/acquisition/salons').query({ city: 'Not provided', refresh: true, limit: 100 });
    expect(updatedTable.body.data.find((row) => row.salonId === salon.id).stageKey).toBe('LIVE');
    expect((await as(users.checker, 'put', `/api/qc/salons/${salon.id}/stage`).send({ stage: 'KYC_PENDING', expectedStage: 'WAITING' })).status).toBe(409);
    expect((await as(users.sales, "put", `/api/leads/${lead.id}`).send({ salon: "Still blocked" })).status).toBe(409);
  }, 15000);

  it("allows only one of two simultaneous decisions to win", async () => {
    const lead = await newLead(users.sales);
    const sent = await as(users.sales, "post", `/api/leads/${lead.id}/qc`);
    const id = sent.body.data.id;
    const responses = await Promise.all([
      as(users.checker, "put", `/api/qc/${id}/decision`).send({ decision: "approve" }),
      as(users.checkerTwo, "put", `/api/qc/${id}/decision`).send({ decision: "decline", reason: "Mismatch" }),
    ]);
    expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
    expect(await prisma.leadTimeline.count({ where: { leadId: lead.id, type: { in: ["qc_approved", "qc_declined"] } } })).toBe(1);
  });

  it("prevents self approval even for a Founder with wildcard permissions", async () => {
    const lead = await newLead(users.founder);
    const sent = await as(users.founder, "post", `/api/leads/${lead.id}/qc`);
    expect(sent.status).toBe(201);
    expect((await as(users.founder, "put", `/api/qc/${sent.body.data.id}/decision`).send({ decision: "approve" })).status).toBe(403);
  });

  it("stores one submission when two Send to QC requests arrive together", async () => {
    const lead = await newLead(users.sales);
    const results = await Promise.all([
      as(users.sales, "post", `/api/leads/${lead.id}/qc`),
      as(users.sales, "post", `/api/leads/${lead.id}/qc`),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual([201, 409]);
    expect(await prisma.qcSubmission.count({ where: { leadId: lead.id } })).toBe(1);
  });

  it('stops Founder-declined acquisitions and keeps the executive locked', async () => {
    const lead = await newLead(users.sales);
    const sent = await as(users.sales, 'post', `/api/leads/${lead.id}/qc`);
    await as(users.checker, 'put', `/api/qc/${sent.body.data.id}/decision`).send({ decision: 'approve' });
    const salon = await prisma.salon.findFirst({ where: { leadId: lead.id } });
    expect((await as(users.founder, 'put', `/api/v1/founder/acquisition/salons/${salon.id}/qc`).send({ decision: 'decline', reason: 'Business decision' })).status).toBe(200);
    expect((await as(users.founder, 'put', `/api/v1/founder/acquisition/salons/${salon.id}/qc`).send({ decision: 'approve' })).status).toBe(409);
    expect((await as(users.checker, 'put', `/api/qc/salons/${salon.id}/stage`).send({ stage: 'KYC_PENDING', expectedStage: 'WAITING' })).status).toBe(403);
    expect((await as(users.sales, 'post', `/api/leads/${lead.id}/qc`)).status).toBe(409);
    expect((await prisma.lead.findUnique({ where: { id: lead.id } })).qcLocked).toBe(true);
  });

  it('allows repeated QC declines while keeping the sales stage Won', async () => {
    const lead = await newLead(users.sales);
    for (let attempt = 0; attempt < 3; attempt++) {
      const sent = await as(users.sales, 'post', `/api/leads/${lead.id}/qc`);
      expect(sent.status).toBe(201);
      expect((await as(users.sales, 'post', `/api/leads/${lead.id}/notes`).send({ text: 'Blocked while pending' })).status).toBe(409);
      expect((await as(users.checker, 'put', `/api/qc/${sent.body.data.id}/decision`).send({ decision: 'decline', reason: 'Please correct the details' })).status).toBe(200);
      const current = await prisma.lead.findUnique({ where: { id: lead.id }, include: { stage: true } });
      expect(current.qcLocked).toBe(false);
      expect(current.stage.label).toBe('Won');
      expect((await as(users.sales, 'post', `/api/leads/${lead.id}/notes`).send({ text: `Correction ${attempt}` })).status).toBe(201);
    }
    expect(await prisma.qcSubmission.count({ where: { leadId: lead.id } })).toBe(3);
  });
});
