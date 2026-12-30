"use server";
import { and, eq, like, ne, sql } from "drizzle-orm";
import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { db, schema as s } from "@/db";
import { MODULES, type AdminField } from "@/lib/admin-config";
import { currentUser, endSession, requireUser, startSession, type CurrentUser } from "@/lib/auth";
import { IMAGE_TYPES, MAX_FILE, safeName, sniff } from "@/lib/files";
import { audit } from "@/lib/log";
import { sendMail } from "@/lib/mail";
import { hashPassword, passwordProblem, verifyPassword } from "@/lib/password";
import { CONTENT_TAG, getSettings } from "@/lib/queries";
import { allow, clientKey } from "@/lib/rate-limit";
import { SETTINGS, settingProblem } from "@/lib/settings";
import { shapeProblem } from "@/lib/shapes";
import { deleteFile, putFile } from "@/lib/storage";

export type AdminState = { error?: string; ok?: string; fields?: Record<string, string> };
const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const isId = (v: string) => /^[0-9a-f-]{36}$/.test(v);
const DUMMY = "scrypt$AAAAAAAAAAAAAAAAAAAAAA==$" + Buffer.alloc(64).toString("base64");

/* ---------- account ---------- */
export async function login(_: AdminState, fd: FormData): Promise<AdminState> {
  const email = str(fd, "email").toLowerCase().slice(0, 200), pw = String(fd.get("password") ?? "").slice(0, 200);
  const [a, b] = await Promise.all([allow(`login:${await clientKey()}`, 20, 15), allow(`login:${email}`, 8, 15)]);
  if (!a || !b) return { error: "Too many attempts. Wait 15 minutes and try again." };
  const [u] = await db().select().from(s.users).where(eq(s.users.email, email));
  const good = await verifyPassword(pw, u?.passwordHash ?? DUMMY); // same work whether or not the account exists
  if (!u || !good || !u.active) { await audit(null, "failed sign-in", "users", u?.id ?? "", `Failed sign-in for ${email}`); return { error: "The email or password is not correct." }; }
  await startSession(u.id);
  await db().update(s.users).set({ lastLoginAt: new Date().toISOString() }).where(eq(s.users.id, u.id));
  await db().delete(s.rateLimits).where(eq(s.rateLimits.key, `login:${email}`));
  await audit(u, "signed in", "users", u.id, `${u.name} signed in`);
  redirect(u.mustChangePassword ? "/admin/account" : "/admin");
}
export async function logout() { const u = await currentUser(); if (u) await audit(u, "signed out", "users", u.id, `${u.name} signed out`); await endSession(); redirect("/admin/login"); }
export async function changePassword(_: AdminState, fd: FormData): Promise<AdminState> {
  const u = await requireUser(undefined, { allowPasswordChange: true }), next = String(fd.get("next") ?? "");
  if (!(await allow(`pw:${u.id}`, 8, 15))) return { error: "Too many attempts. Wait 15 minutes and try again." };
  const [row] = await db().select().from(s.users).where(eq(s.users.id, u.id));
  if (!(await verifyPassword(String(fd.get("current") ?? ""), row.passwordHash))) return { error: "Your current password is not correct." };
  if (next !== fd.get("again")) return { error: "The new passwords do not match." };
  const bad = passwordProblem(next) ?? (next === fd.get("current") ? "Choose a password you have not used here." : null);
  if (bad) return { error: bad };
  await db().update(s.users).set({ passwordHash: await hashPassword(next), mustChangePassword: false }).where(eq(s.users.id, u.id));
  await db().delete(s.sessions).where(eq(s.sessions.userId, u.id)); // signs out every other device
  await startSession(u.id);
  await audit(u, "changed password", "users", u.id, `${u.name} changed their password`);
  redirect("/admin?saved=password");
}

/* ---------- content ---------- */
const slugify = (t: string) => t.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
function readField(f: AdminField, fd: FormData): { value?: unknown; error?: string } {
  if (f.type === "checkbox") return { value: fd.get(f.name) === "on" };
  const v = String(fd.get(f.name) ?? "").replace(/\r/g, "").replace(/\u0000/g, "").trim();
  if (f.type === "shape") {
    try { const j = JSON.parse(v); const e = shapeProblem(f.shape!, j); return e ? { error: e } : { value: j }; } catch { return { error: "This content could not be read." }; }
  }
  if (f.type === "lines") { const l = v.split("\n").map((x) => x.trim()).filter(Boolean); return f.required && !l.length ? { error: "Add at least one line." } : { value: l }; }
  if (f.type === "image" && !v && f.required) { const up = fd.get(`${f.name}__file`); return up instanceof File && up.size ? { value: "" } : { error: "Choose or upload a picture." }; }
  if (!v) return f.required ? { error: `${f.label} is required.` } : { value: f.name === "categoryId" ? null : "" };
  if (v.length > (f.type === "markdown" ? 60000 : 2000)) return { error: "This is too long." };
  if (f.type === "number") return /^-?\d{1,5}$/.test(v) ? { value: Number(v) } : { error: "Enter a whole number." };
  if (f.type === "slug") return /^[a-z0-9]+(-[a-z0-9]+)*$/.test(v) ? { value: v } : { error: "Use lowercase letters, numbers and hyphens." };
  if (f.type === "path") return /^\/([a-z0-9-]+(\/[a-z0-9-]+)*)?$/.test(v) ? { value: v } : { error: "Use an address such as /about-us/our-story." };
  if (f.type === "color") return /^#[0-9a-f]{6}$/i.test(v) ? { value: v } : { error: "Choose a colour." };
  if (f.type === "url") return /^https:\/\/[^\s"'<>]+$/.test(v) ? { value: v } : { error: "Use a full address starting with https://" };
  if (f.type === "image") return /^\/(media\/[0-9a-f-]{36}|photos\/[a-z0-9-]+\.webp)$/.test(v) ? { value: v } : { error: "Choose an image from the media library." };
  if (f.type === "date") return /^\d{4}-\d\d-\d\d$/.test(v) && !isNaN(Date.parse(v)) ? { value: v } : { error: "Enter a valid date." };
  if (f.type === "select" && f.options && !f.options.some((o) => (Array.isArray(o) ? o[0] : o) === v)) return { error: "Choose one of the options." };
  if (f.name === "categoryId" && !isId(v)) return { error: "Choose one of the options." };
  return { value: v };
}
const contentModule = (key: string) => { const m = Object.hasOwn(MODULES, key) ? MODULES[key] : null; if (!m || m.kind !== "content") throw new Error("Unknown module"); return m; };
export async function saveContent(key: string, id: string | null, _: AdminState, fd: FormData): Promise<AdminState> {
  const m = contentModule(key), user = await requireUser(m.perm);
  if (!id && !m.create) return { error: "New items cannot be added here." };
  const values: Record<string, unknown> = {}, fields: Record<string, string> = {};
  for (const f of m.fields) { const r = readField(f, fd); if (r.error) fields[f.name] = r.error; else values[f.name] = r.value; }
  if ("slug" in values && !values.slug) { values.slug = slugify(String(values.title ?? values.name ?? "")); if (!values.slug) fields.slug = "Enter an address using letters or numbers."; }
  if (Object.keys(fields).length) return { error: "Nothing was saved yet. Please correct the marked fields.", fields };
  let old: Record<string, unknown> | undefined;
  if (id) {
    if (!isId(id)) return { error: "This item no longer exists." };
    [old] = (await db().select().from(m.table).where(and(eq(m.table.id, id), m.where))) as Record<string, unknown>[];
    if (!old) return { error: "This item no longer exists." };
  }
  if (typeof values.publishedAt === "string") { // keep the exact time if the day has not changed
    const day = (d: unknown) => new Date(String(d)).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    if (old && day(old.publishedAt) === values.publishedAt) delete values.publishedAt;
    else if (values.publishedAt === day(new Date().toISOString())) values.publishedAt = new Date().toISOString();
    else values.publishedAt = `${values.publishedAt}T00:00:00+05:30`;
  }
  if (key === "jobs" && values.status === "Open" && old?.status !== "Open") values.postedAt = new Date().toISOString();
  const name = String(values.title || values.name || values.question || values.path);
  for (const f of m.fields.filter((x) => x.type === "image")) { // a new image chosen in the form itself
    const file = fd.get(`${f.name}__file`);
    if (!(file instanceof File) || !file.size) continue;
    if (!user.can("media")) return { error: "Your role cannot upload images." };
    const up = await storeImage(file, (String(values.coverAlt || "") || name).slice(0, 250), user);
    if ("error" in up) return { error: "Nothing was saved yet. Please correct the marked fields.", fields: { [f.name]: up.error } };
    values[f.name] = `/media/${up.id}`;
  }
  let savedId = id;
  try {
    if (id) await db().update(m.table).set(values as never).where(eq(m.table.id, id));
    else [{ id: savedId }] = (await db().insert(m.table).values({ ...m.fixed, ...values } as never).returning({ id: m.table.id })) as unknown as { id: string }[];
  } catch (e) {
    const x = e as { code?: string; cause?: { code?: string } };
    if ((x.cause?.code ?? x.code) === "23505") return { error: "Another item already uses this address.", fields: { [("path" in values ? "path" : "slug")]: "This address is already in use." } };
    throw e;
  }
  await audit(user, id ? "updated" : "created", key, savedId!, `${id ? "Updated" : "Created"} ${m.one.toLowerCase()}: ${name}`);
  updateTag(CONTENT_TAG);
  if (!id) redirect(`/admin/${key}/${savedId}?saved=1`);
  revalidatePath(`/admin/${key}/${savedId}`);
  return { ok: "Saved. The website is up to date." };
}
export async function deleteContent(key: string, id: string) {
  const m = contentModule(key), user = await requireUser(m.perm);
  if (!m.remove || !isId(id)) throw new Error("This item cannot be deleted.");
  const [row] = (await db().delete(m.table).where(and(eq(m.table.id, id), m.where)).returning()) as Record<string, unknown>[];
  if (row) await audit(user, "deleted", key, id, `Deleted ${m.one.toLowerCase()}: ${row.title ?? row.name ?? row.question ?? row.path}`);
  updateTag(CONTENT_TAG);
  redirect(`/admin/${key}?saved=deleted`);
}

/* ---------- inbox ---------- */
export async function updateItem(key: string, id: string, _: AdminState, fd: FormData): Promise<AdminState> {
  const m = Object.hasOwn(MODULES, key) ? MODULES[key] : null;
  if (!m || m.kind !== "inbox" || !isId(id)) return { error: "This item no longer exists." };
  const user = await requireUser(m.perm), status = str(fd, "status"), notes = str(fd, "notes").slice(0, 8000);
  const [row] = (await db().select().from(m.table).where(eq(m.table.id, id))) as Record<string, string>[];
  if (!row) return { error: "This item no longer exists." };
  if (!m.statuses.includes(status)) return { error: "Choose a status." };
  const moved = status !== row.status;
  if (moved && m.flow && !m.flow[row.status].includes(status)) return { error: `An item cannot move from ${row.status} to ${status}.` };
  const set: Record<string, unknown> = { status, notes }, now = new Date().toISOString();
  if (key === "leads") {
    const who = str(fd, "assignedTo");
    if (who && (!isId(who) || !(await db().select({ id: s.users.id }).from(s.users).where(eq(s.users.id, who))).length)) return { error: "Choose a valid owner." };
    set.assignedTo = who || null;
  }
  if (key === "partners" && moved) Object.assign(set, { reviewedBy: user.id, reviewedAt: now });
  if (key === "privacy") set.completedAt = ["Completed", "Declined"].includes(status) ? row.completedAt ?? now : null;
  // The status is part of the condition, so two reviewers cannot both decide.
  const col = (m.table as unknown as Record<string, typeof m.table.id>).status;
  const done = (await db().update(m.table).set(set as never).where(and(eq(m.table.id, id), eq(col, row.status))).returning({ id: m.table.id })) as unknown[];
  if (!done.length) return { error: "Someone else changed this item. Reload the page to see the latest status." };
  let mail = "";
  if (key === "partners" && moved && (status === "Approved" || status === "Rejected")) {
    const { brandName } = await getSettings(), yes = status === "Approved";
    if (yes) await db().insert(s.partners).values({ applicationId: id, company: row.company, contactName: row.name, email: row.email, businessType: row.businessType }).onConflictDoNothing();
    mail = await sendMail({ to: row.email, subject: `Your ${brandName} partner application (${row.ref})`, body: `Hello ${row.name},\n\n${yes ? `We are pleased to tell you that the partner application from ${row.company} has been approved. Our partner team will contact you to agree on terms and plan the next step.` : `Thank you for your interest in partnering with us. After reviewing the application from ${row.company}, we are not able to take it forward at this time. You are welcome to contact us if your circumstances change.`}\n\nReference: ${row.ref}\n\n${brandName}` });
  }
  await audit(user, moved ? "changed status" : "updated notes", key, id, moved ? `${row.ref}: ${row.status} to ${status}` : `${row.ref}: details updated`);
  revalidatePath(`/admin/${key}/${id}`);
  return { ok: mail ? (mail === "Sent" ? "Saved, and the applicant has been emailed." : "Saved. The email to the applicant was not sent, because email is not working or not set up. It is kept in the email outbox.") : "Saved." };
}
export async function emailPerson(key: string, id: string, _: AdminState, fd: FormData): Promise<AdminState> {
  if (!["applications", "partners", "leads", "enquiries", "privacy"].includes(key) || !isId(id)) return { error: "This item no longer exists." };
  const m = MODULES[key], user = await requireUser(m.perm), subject = str(fd, "subject"), body = str(fd, "body");
  if (!subject || !body) return { error: "Write a subject and a message." };
  const [row] = (await db().select().from(m.table).where(eq(m.table.id, id))) as Record<string, string>[];
  if (!row) return { error: "This item no longer exists." };
  const st = await sendMail({ to: row.email, subject, body: body.slice(0, 10000), replyTo: user.email });
  await audit(user, "emailed", key, id, `${row.ref}: “${subject}” (${st.toLowerCase()})`);
  revalidatePath(`/admin/${key}/${id}`);
  return st === "Sent" ? { ok: "Email sent." } : { error: "The email was not sent, because email is not working or not set up. It is kept in the email outbox." };
}
export async function convertToLead(id: string) {
  const user = await requireUser("leads");
  if (!user.can("enquiries") || !isId(id)) redirect("/admin?denied=1");
  const [e] = await db().select().from(s.enquiries).where(eq(s.enquiries.id, id));
  if (!e) redirect("/admin/enquiries");
  const [known] = await db().select({ id: s.leads.id }).from(s.leads).where(eq(s.leads.enquiryId, id));
  if (known) redirect(`/admin/leads/${known.id}`);
  const [l] = await db().insert(s.leads).values({ ref: e.ref.replace("EN-", "LE-"), enquiryId: e.id, source: e.type, name: e.name, company: e.company, email: e.email, phone: e.phone, country: e.country, interest: e.details.interest ?? e.subject, budget: e.details.budget, message: e.message, details: e.details, consentAt: e.consentAt }).returning({ id: s.leads.id });
  await db().update(s.enquiries).set({ status: "Resolved" }).where(eq(s.enquiries.id, id));
  await audit(user, "converted", "enquiries", id, `${e.ref} converted to a lead`);
  redirect(`/admin/leads/${l.id}?saved=1`);
}
/** Erases everything held for the requester's email address, then closes the request. */
export async function erasePerson(requestId: string) {
  const user = await requireUser("privacy");
  const [r] = isId(requestId) ? await db().select().from(s.privacyRequests).where(eq(s.privacyRequests.id, requestId)) : [];
  if (!r) redirect("/admin/privacy");
  const email = r.email, same = (c: typeof s.leads.email) => sql`lower(${c}) = ${email}`;
  const { files, total } = await db().transaction(async (tx) => {
    const a = await tx.delete(s.jobApplications).where(same(s.jobApplications.email as never)).returning({ key: s.jobApplications.resumeKey, ref: s.jobApplications.ref });
    const b = await tx.delete(s.leads).where(same(s.leads.email)).returning({ ref: s.leads.ref });
    const c = await tx.delete(s.enquiries).where(same(s.enquiries.email as never)).returning({ ref: s.enquiries.ref });
    const d = await tx.delete(s.partnerApplications).where(same(s.partnerApplications.email as never)).returning({ ref: s.partnerApplications.ref });
    await tx.delete(s.partners).where(same(s.partners.email as never));
    await tx.delete(s.emailOutbox).where(same(s.emailOutbox.to as never));
    for (const { ref } of [...a, ...b, ...c, ...d, r]) await tx.delete(s.emailOutbox).where(like(s.emailOutbox.subject, `%${ref}%`)); // staff alerts name the person too
    await tx.update(s.privacyRequests).set({ status: "Completed", completedAt: new Date().toISOString(), name: "Erased", email: "erased", message: "" }).where(sql`lower(${s.privacyRequests.email}) = ${email}`);
    return { files: a.map((x) => x.key), total: a.length + b.length + c.length + d.length };
  });
  const failed = (await Promise.allSettled(files.map(deleteFile))).filter((x) => x.status === "rejected").length;
  await audit(user, "erased data", "privacy", requestId, `${r.ref}: ${total} records erased${failed ? `, ${failed} files could not be deleted` : ""}`);
  redirect(`/admin/privacy/${requestId}?saved=${failed ? "files" : "erased"}`);
}

/* ---------- media, users, settings ---------- */
async function storeImage(file: File, alt: string, user: CurrentUser): Promise<{ id: string } | { error: string }> {
  if (file.size > MAX_FILE) return { error: "This image is larger than 5 MB." };
  const buf = Buffer.from(await file.arrayBuffer()), kind = sniff(buf);
  if (!kind || !IMAGE_TYPES.includes(kind.ext)) return { error: "Use a PNG, JPG or WebP image." };
  const key = await putFile("media", kind.ext, buf, kind.mime);
  const [m] = await db().insert(s.mediaAssets).values({ key, filename: safeName(file.name), mime: kind.mime, size: file.size, alt, uploadedBy: user.id }).returning({ id: s.mediaAssets.id });
  await audit(user, "uploaded", "media", m.id, `Uploaded ${safeName(file.name)}`);
  return { id: m.id };
}
export async function uploadMedia(_: AdminState, fd: FormData): Promise<AdminState> {
  const user = await requireUser("media"), file = fd.get("file"), alt = str(fd, "alt").slice(0, 250);
  if (!(file instanceof File) || !file.size) return { error: "Choose an image." };
  if (!alt) return { error: "Describe the image, so that people who cannot see it know what it shows." };
  const up = await storeImage(file, alt, user);
  if ("error" in up) return up;
  redirect("/admin/media?saved=1");
}
export async function deleteMedia(id: string) {
  const user = await requireUser("media");
  const [m] = isId(id) ? await db().delete(s.mediaAssets).where(eq(s.mediaAssets.id, id)).returning() : [];
  if (m) { await deleteFile(m.key).catch((e) => console.error("[media]", e)); await audit(user, "deleted", "media", id, `Deleted ${m.filename}`); }
  redirect("/admin/media?saved=deleted");
}
const lastSuper = async (except: string) => !(await db().select({ id: s.users.id }).from(s.users).innerJoin(s.roles, eq(s.roles.id, s.users.roleId)).where(and(eq(s.roles.key, "super_admin"), eq(s.users.active, true), ne(s.users.id, except)))).length;
export async function saveUser(id: string | null, _: AdminState, fd: FormData): Promise<AdminState> {
  const me = await requireUser("users"), name = str(fd, "name").slice(0, 100), email = str(fd, "email").toLowerCase(), roleId = str(fd, "roleId"), pw = String(fd.get("password") ?? ""), active = !id || fd.get("active") === "on";
  if (!name) return { error: "Enter a name." };
  if (!/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(email)) return { error: "Enter a valid email address." };
  const [role] = isId(roleId) ? await db().select().from(s.roles).where(eq(s.roles.id, roleId)) : [];
  if (!role) return { error: "Choose a role." };
  if (!id || pw) { const bad = passwordProblem(pw); if (bad) return { error: `Temporary password: ${bad}` }; }
  if (id && (!active || role.key !== "super_admin") && (await lastSuper(id))) return { error: "There must always be one active Super Admin." };
  if (id === me.id && !active) return { error: "You cannot deactivate your own account." };
  try {
    if (id) {
      if (!isId(id)) return { error: "This user no longer exists." };
      await db().update(s.users).set({ name, email, roleId, active, ...(pw ? { passwordHash: await hashPassword(pw), mustChangePassword: true } : {}) }).where(eq(s.users.id, id));
      if (!active || pw) await db().delete(s.sessions).where(eq(s.sessions.userId, id));
      await audit(me, "updated", "users", id, `Updated user ${email}: ${role.name}${active ? "" : ", deactivated"}${pw ? ", password reset" : ""}`);
    } else {
      const [u] = await db().insert(s.users).values({ name, email, roleId, passwordHash: await hashPassword(pw) }).returning({ id: s.users.id });
      await audit(me, "created", "users", u.id, `Created user ${email}: ${role.name}`);
    }
  } catch (e) { const x = e as { code?: string; cause?: { code?: string } }; if ((x.cause?.code ?? x.code) === "23505") return { error: "Someone already uses this email address." }; throw e; }
  redirect("/admin/users?saved=1");
}
export async function saveSettings(_: AdminState, fd: FormData): Promise<AdminState> {
  const user = await requireUser("settings"), fields: Record<string, string> = {}, old = Object.fromEntries((await db().select().from(s.websiteSettings)).map((r) => [r.key, r.value])), changed: [string, string][] = [];
  for (const key of Object.keys(SETTINGS)) { const v = str(fd, key).slice(0, 500), bad = settingProblem(key, v); if (bad) fields[key] = bad; else if (old[key] !== v) changed.push([key, v]); }
  if (Object.keys(fields).length) return { error: "Nothing was saved yet. Please correct the marked fields.", fields };
  for (const [key, value] of changed) await db().insert(s.websiteSettings).values({ key, value }).onConflictDoUpdate({ target: s.websiteSettings.key, set: { value, updatedAt: new Date().toISOString() } });
  if (changed.length) await audit(user, "updated", "settings", "", `Changed settings: ${changed.map(([k]) => k).join(", ")}`);
  updateTag(CONTENT_TAG);
  return { ok: "Settings saved. The website is up to date." };
}
export async function retryEmail(id: string) {
  const user = await requireUser("settings");
  const [m] = isId(id) ? await db().select().from(s.emailOutbox).where(and(eq(s.emailOutbox.id, id), ne(s.emailOutbox.status, "Sent"))) : [];
  if (!m || !process.env.SMTP_URL) redirect("/admin/outbox?saved=nomail");
  await db().delete(s.emailOutbox).where(eq(s.emailOutbox.id, id));
  const st = await sendMail(m);
  await audit(user, "resent email", "outbox", id, `“${m.subject}” (${st.toLowerCase()})`);
  redirect(`/admin/outbox?saved=${st === "Sent" ? "1" : "nomail"}`);
}
