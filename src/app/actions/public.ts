"use server";
import { randomInt, randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { db, schema as s } from "@/db";
import { MAX_FILE, RESUME_TYPES, safeName, sniff } from "@/lib/files";
import { validate, type FormKey, type FormState } from "@/lib/form-defs";
import { getForm, jobLabel } from "@/lib/forms";
import { audit } from "@/lib/log";
import { sendMail } from "@/lib/mail";
import { getOpenJobs, getSettings } from "@/lib/queries";
import { allow, clientKey } from "@/lib/rate-limit";
import { deleteFile, putFile } from "@/lib/storage";

const KEYS: FormKey[] = ["contact", "demo", "quote", "enterprise", "support", "vendor", "partner", "partner-enquiry", "privacy", "job"];
const ref = (p: string) => `${p}-${Array.from({ length: 8 }, () => "23456789ABCDEFGHJKMNPQRSTVWXYZ"[randomInt(30)]).join("")}`;

async function humanCheck(fd: FormData) {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return true;
  try {
    const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: new URLSearchParams({ secret, response: String(fd.get("cf-turnstile-response") ?? "") }), signal: AbortSignal.timeout(8000) });
    return ((await r.json()) as { success: boolean }).success;
  } catch { return false; }
}

export async function submitForm(key: FormKey, jobSlug: string | null, _prev: FormState, fd: FormData): Promise<FormState> {
  if (!KEYS.includes(key)) return { message: "This form is no longer available. Reload the page and try again." };
  const def = await getForm(key, jobSlug);
  const { data, lists, errors } = validate(def, fd);

  // Resume: checked by size and by its own bytes.
  let resume: { buf: Buffer; ext: string; mime: string; name: string } | null = null;
  if (key === "job") {
    const file = fd.get("resume");
    if (!(file instanceof File) || !file.size) errors.resume = "Attach your resume.";
    else if (file.size > MAX_FILE) errors.resume = "This file is larger than 5 MB. Attach a smaller one.";
    else {
      const buf = Buffer.from(await file.arrayBuffer()), kind = sniff(buf);
      if (!kind || !RESUME_TYPES.includes(kind.ext)) errors.resume = "Attach a PDF, DOC or DOCX file.";
      else resume = { buf, ...kind, name: safeName(file.name) };
    }
  }
  if (Object.keys(errors).length) return { errors, message: "Some details need your attention." };

  // Bots fill the hidden field or submit instantly. They are told it worked, and nothing is saved.
  if (fd.get("company_fax") || Date.now() - Number(fd.get("started") || 0) < 2500) redirect(`/thank-you?type=${key}`);
  if (!(await allow(`form:${await clientKey()}`, 6, 15))) return { message: "You have sent several forms in a short time. Please try again in 15 minutes." };
  if (!(await humanCheck(fd))) return { message: "We could not confirm that you are a person. Reload the page and try again." };

  const now = new Date().toISOString(), settings = await getSettings(), base = { name: data.name, email: data.email, consentAt: now };
  const known = new Set(["name", "email", "phone", "company", "country", "message", "interest", "budget", "requirement"]);
  const details = Object.fromEntries(Object.entries(data).filter(([k, v]) => v && !known.has(k)));
  let code: string, notify = settings.notifySales, area = "enquiries";

  if (key === "partner") {
    code = ref("PA"); notify = settings.notifyPartners; area = "partners";
    await db().insert(s.partnerApplications).values({ ...base, ref: code, company: data.company, phone: data.phone, city: data.city, state: data.state, country: data.country, businessType: data.businessType, customerBase: data.customerBase, expectedVolume: data.expectedVolume, categories: lists.categories, message: data.message });
  } else if (key === "job") {
    const job = (await getOpenJobs()).find((j) => (jobSlug ? j.slug === jobSlug : jobLabel(j) === data.position));
    if (jobSlug && !job) return { message: "This position has closed, so we can no longer accept applications for it." };
    code = ref("JA"); notify = settings.notifyHr; area = "applications";
    const resumeKey = await putFile("resumes", resume!.ext, resume!.buf, resume!.mime);
    try {
      await db().insert(s.jobApplications).values({ ...base, ref: code, jobId: job?.id, position: job?.title ?? "General application", phone: data.phone, location: data.location, experience: data.experience, linkedin: data.linkedin, coverLetter: data.message, resumeKey, resumeName: resume!.name, resumeMime: resume!.mime });
    } catch (e) { await deleteFile(resumeKey).catch(() => {}); throw e; }
  } else if (key === "privacy") {
    code = ref("PR"); notify = settings.notifyPrivacy || settings.notifySales; area = "privacy";
    await db().insert(s.privacyRequests).values({ ...base, ref: code, requestType: data.requestType, message: data.message });
  } else if (key === "demo" || key === "quote" || key === "enterprise") {
    code = ref("LD"); area = "leads";
    await db().insert(s.leads).values({ ...base, ref: code, source: key, company: data.company, phone: data.phone, country: data.country, interest: data.interest, budget: data.budget, message: data.message, details });
  } else {
    code = ref("EN");
    if (key === "partner-enquiry") notify = settings.notifyPartners || settings.notifySales;
    await db().insert(s.enquiries).values({ ...base, ref: code, type: key, company: data.company, phone: data.phone, country: data.country, subject: data.requirement || data.interest || data.category || null, message: data.message, details: { ...details, ...(data.interest ? { interest: data.interest } : {}), ...(data.budget ? { budget: data.budget } : {}) } });
  }

  const label = { contact: "message", demo: "demo request", quote: "quote request", enterprise: "enterprise enquiry", support: "support request", vendor: "vendor details", partner: "partner application", "partner-enquiry": "partner enquiry", privacy: "data request", job: "job application" }[key];
  after(async () => {
    try {
      await audit(null, "received", area, code, `New ${label} ${code}`);
      // The alert carries no message text or resume; staff read those after signing in.
      if (notify) await sendMail({ to: notify, subject: `New ${label}: ${code}`, body: `A new ${label} has arrived from ${data.name}${data.company ? `, ${data.company}` : ""}.\n\nReference: ${code}\nOpen it: ${process.env.SITE_URL ?? ""}/admin/${area}` });
      await sendMail({ to: data.email, subject: `We have received your ${label} (${code})`, body: `Hello,\n\nThank you for contacting ${settings.brandName}. We have received your ${label}.\n\nYour reference is ${code}. Please mention it if you write to us again.\n\nIf you did not send this, you can ignore this email.\n\n${settings.legalName}` });
    } catch (e) { console.error("[form follow-up]", e); }
  });
  redirect(`/thank-you?type=${key}&ref=${code}`);
}

export async function saveConsent(analytics: boolean, marketing: boolean) {
  const jar = await cookies(), known = jar.get("velora_visitor")?.value;
  const visitorId = known && /^[0-9a-f-]{36}$/.test(known) ? known : randomUUID();
  const opts = { path: "/", maxAge: 180 * 86400, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production" };
  jar.set("velora_visitor", visitorId, { ...opts, httpOnly: true });
  jar.set("velora_consent", `${analytics ? 1 : 0}${marketing ? 1 : 0}`, opts);
  if (await allow(`consent:${await clientKey()}`, 20, 60)) await db().insert(s.cookieConsents).values({ visitorId, analytics: Boolean(analytics), marketing: Boolean(marketing), policyVersion: "2026-12-24" });
}
