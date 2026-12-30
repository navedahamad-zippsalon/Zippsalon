// Deletes records past their retention period. Run daily, for example with cron.
import { existsSync } from "node:fs";
if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const { db, closeDb, schema: s } = await import("../src/db/index");
const { and, inArray, lt } = await import("drizzle-orm");
const { DEFAULTS } = await import("../src/lib/settings");
const { deleteFile } = await import("../src/lib/storage");
const set = { ...DEFAULTS, ...Object.fromEntries((await db().select().from(s.websiteSettings)).map((r) => [r.key, r.value])) };
const ago = (months: number) => { const d = new Date(); d.setMonth(d.getMonth() - months); return d.toISOString(); };
const L = ago(+set.retentionLeads), A = ago(+set.retentionApplications), now = new Date().toISOString();
const n: Record<string, number> = {};
n.leads = (await db().delete(s.leads).where(and(inArray(s.leads.status, ["Won", "Lost"]), lt(s.leads.updatedAt, L))).returning({ id: s.leads.id })).length;
n.enquiries = (await db().delete(s.enquiries).where(and(inArray(s.enquiries.status, ["Resolved", "Spam"]), lt(s.enquiries.updatedAt, L))).returning({ id: s.enquiries.id })).length;
n.partnerApplications = (await db().delete(s.partnerApplications).where(and(inArray(s.partnerApplications.status, ["Rejected"]), lt(s.partnerApplications.updatedAt, L))).returning({ id: s.partnerApplications.id })).length;
const old = await db().select({ id: s.jobApplications.id, key: s.jobApplications.resumeKey }).from(s.jobApplications).where(and(inArray(s.jobApplications.status, ["Selected", "Rejected"]), lt(s.jobApplications.updatedAt, A)));
for (const a of old) { await deleteFile(a.key); await db().delete(s.jobApplications).where(inArray(s.jobApplications.id, [a.id])); } // file first, so a failure can be retried
n.jobApplications = old.length;
n.emails = (await db().delete(s.emailOutbox).where(lt(s.emailOutbox.createdAt, A)).returning({ id: s.emailOutbox.id })).length;
n.consents = (await db().delete(s.cookieConsents).where(lt(s.cookieConsents.createdAt, ago(24))).returning({ id: s.cookieConsents.id })).length;
await db().delete(s.sessions).where(lt(s.sessions.expiresAt, now));
await db().delete(s.rateLimits).where(lt(s.rateLimits.resetAt, now));
await db().insert(s.activityLogs).values({ actor: "Retention job", action: "deleted", entity: "retention", summary: `Retention: ${Object.entries(n).map(([k, v]) => `${v} ${k}`).join(", ")}` });
console.log(n);
await closeDb();
