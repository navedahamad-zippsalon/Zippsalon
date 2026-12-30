import { z } from "zod";
export type Field = {
  name: string; label: string; type: "text" | "email" | "tel" | "textarea" | "select" | "checks" | "file" | "url";
  required?: boolean; half?: boolean; help?: string; options?: string[]; max?: number; autoComplete?: string; defaultValue?: string;
};
export type FormDef = { key: FormKey; submit: string; consent: string; fields: Field[] };
export type FormKey = "contact" | "demo" | "quote" | "enterprise" | "support" | "vendor" | "partner" | "partner-enquiry" | "privacy" | "job";
export type FormState = { errors?: Record<string, string>; message?: string };

const name: Field = { name: "name", label: "Your name", type: "text", required: true, half: true, autoComplete: "name", max: 100 };
const company = (required = false): Field => ({ name: "company", label: "Company", type: "text", required, half: true, autoComplete: "organization", max: 150 });
const email = (label = "Email"): Field => ({ name: "email", label, type: "email", required: true, half: true, autoComplete: "email", max: 200 });
const phone = (required = false, label = "Phone"): Field => ({ name: "phone", label, type: "tel", required, half: true, autoComplete: "tel", max: 20 });
const country: Field = { name: "country", label: "Country", type: "text", required: true, half: true, autoComplete: "country-name", defaultValue: "India", max: 80 };
const message = (label: string, required = true, help?: string): Field => ({ name: "message", label, type: "textarea", required, max: 4000, help });
const budget: Field = { name: "budget", label: "Budget range", type: "select", half: true, options: ["Under ₹1 lakh", "₹1–5 lakh", "₹5–25 lakh", "Above ₹25 lakh", "Not decided yet"] };
const sel = (n: string, label: string, options: string[], required = true): Field => ({ name: n, label, type: "select", options, required, half: true });
const CONSENT = "I agree to Velora using these details to respond to me, as described in the privacy policy.";

export function formDefs(solutions: string[], products: string[], jobs: string[] = []): Record<FormKey, FormDef> {
  const interests = [...solutions, ...products, "Not sure yet"];
  const def = (key: FormKey, submit: string, fields: Field[], consent = CONSENT): FormDef => ({ key, submit, fields, consent });
  return {
    contact: def("contact", "Send message", [name, company(), email(), phone(), country, sel("requirement", "What is this about?", ["Business solution", "Product information", "Partnership", "Media or press", "Something else"]), sel("interest", "Interested solution", interests, false), budget, message("Message")]),
    demo: def("demo", "Request demo", [name, company(true), email("Business email"), phone(true), country, sel("interest", "Product or solution", interests), sel("teamSize", "Team size", ["1–10", "11–50", "51–200", "201–1,000", "More than 1,000"]), sel("contactTime", "Best time to contact you", ["Morning", "Afternoon", "Evening", "Any time"], false), message("What would you like to see?")]),
    quote: def("quote", "Request quote", [name, company(true), email("Business email"), phone(true), country, sel("interest", "Product or solution", interests), sel("timeline", "When do you need it?", ["Within a month", "1–3 months", "3–6 months", "Just exploring"]), budget, message("Describe your requirement", true, "Number of users, locations and the tools you use today all help.")]),
    enterprise: def("enterprise", "Send enterprise enquiry", [name, { name: "jobTitle", label: "Job title", type: "text", required: true, half: true, autoComplete: "organization-title", max: 100 }, company(true), email("Business email"), phone(true), country, sel("employees", "Organisation size", ["Up to 200", "201–1,000", "1,001–5,000", "More than 5,000"]), sel("interest", "Main area of interest", interests), sel("timeline", "Timeline", ["Within 3 months", "3–6 months", "6–12 months", "Just exploring"], false), budget, message("What are you planning?")]),
    support: def("support", "Send support request", [name, company(), email(), phone(), country, sel("interest", "Product or service", interests), sel("urgency", "How urgent is it?", ["Work has stopped", "Work is affected", "A question or request"]), message("What is happening?")]),
    vendor: def("vendor", "Send vendor details", [name, company(true), email("Business email"), phone(true), country, { name: "website", label: "Company website", type: "url", half: true, autoComplete: "url", max: 200 }, sel("category", "What do you supply?", ["Hardware", "Software or licences", "Cloud or hosting", "Professional services", "Office or facilities", "Other"]), message("Tell us about your offer")]),
    "partner-enquiry": def("partner-enquiry", "Send partner enquiry", [name, company(true), email("Business email"), phone(), country, sel("requirement", "What is this about?", ["Question about the program", "Technology alliance", "Existing application", "Something else"]), message("Message")]),
    partner: def("partner", "Submit application", [
      { ...name, label: "Full name" }, { ...company(true), label: "Company name" }, email("Business email"), phone(true, "Mobile number"),
      { name: "city", label: "City", type: "text", required: true, half: true, autoComplete: "address-level2", max: 80 }, { name: "state", label: "State", type: "text", required: true, half: true, autoComplete: "address-level1", max: 80 }, country,
      sel("businessType", "Business type", ["IT reseller", "System integrator", "Consultant", "Software company", "Accounting or tax practice", "Agency", "Individual professional", "Other"]),
      sel("customerBase", "Existing customer base", ["Just starting", "1–25 customers", "26–100 customers", "101–500 customers", "More than 500 customers"]),
      sel("expectedVolume", "Expected business volume", ["1–2 deals a quarter", "3–10 deals a quarter", "More than 10 deals a quarter", "Not sure yet"]),
      { name: "categories", label: "Product categories you are interested in", type: "checks", required: true, options: [...solutions, ...products] }, message("Anything else we should know?", false)],
      "I agree to Velora using these details to review my partner application, as described in the privacy policy."),
    privacy: def("privacy", "Send request", [name, email("Email you used with us"), sel("requestType", "What would you like us to do?", ["Delete my data", "Correct my data", "Send me a summary of my data", "Withdraw my consent", "Raise a grievance"]), message("Details that help us find your records", false)],
      "I confirm that this request is about my own data, and I agree to Velora using these details to handle it."),
    job: def("job", "Submit application", [...(jobs.length ? [{ ...sel("position", "Which role?", [...new Set(jobs), "General application"]), half: false }] : []), { ...name, label: "Full name" }, email(), phone(true, "Mobile"), { name: "location", label: "Current location", type: "text", required: true, half: true, max: 120 },
      sel("experience", "Total experience", ["Student or fresher", "Less than 1 year", "1–3 years", "3–5 years", "5–10 years", "More than 10 years"]), { name: "linkedin", label: "LinkedIn profile", type: "url", half: true, max: 200, help: "For example https://www.linkedin.com/in/your-name" },
      { name: "resume", label: "Resume", type: "file", required: true, help: "PDF, DOC or DOCX, up to 5 MB." }, message("Cover letter", false)],
      "I agree to Velora using these details and my resume for recruitment, as described in the privacy policy."),
  };
}

const missing = (f: Field) => (f.type === "select" ? `Choose an option for “${f.label}”.` : f.type === "checks" ? "Choose at least one." : f.type === "file" ? "Attach your resume." : `Enter ${/^(your|what|when|how|tell|describe|anything|details)/i.test(f.label) ? "this field" : f.label.toLowerCase()}.`);
/** Shared rules. Files are checked separately from their own bytes. */
export function validate(def: FormDef, fd: FormData): { data: Record<string, string>; lists: Record<string, string[]>; errors: Record<string, string> } {
  const data: Record<string, string> = {}, lists: Record<string, string[]> = {}, errors: Record<string, string> = {};
  for (const f of def.fields) {
    if (f.type === "file") continue;
    if (f.type === "checks") {
      const v = fd.getAll(f.name).map(String).filter((x) => f.options!.includes(x));
      lists[f.name] = [...new Set(v)];
      if (f.required && !v.length) errors[f.name] = missing(f);
      continue;
    }
    const raw = fd.get(f.name), v = (typeof raw === "string" ? raw : "").replace(/\u0000/g, "").trim();
    let rule: z.ZodType = z.string().max(f.max ?? 200, `Use ${f.max ?? 200} characters or fewer.`);
    if (f.type === "email") rule = z.string().max(200).pipe(z.email("Enter a valid email address, such as name@example.com."));
    if (f.type === "tel") rule = z.string().regex(/^\+?[\d\s()-]{7,20}$/, "Enter a valid phone number, with the country code if outside India.").refine((x) => { const n = x.replace(/\D/g, "").length; return n >= 7 && n <= 15; }, "Enter a valid phone number.");
    if (f.type === "url") rule = z.string().max(200).regex(/^https?:\/\/[^\s"'<>]+\.[^\s"'<>]+$/, "Enter a full address starting with https://");
    if (f.type === "select") rule = z.string().refine((x) => f.options!.includes(x), missing(f));
    if (!v) { if (f.required) errors[f.name] = missing(f); data[f.name] = ""; continue; }
    const r = rule.safeParse(v);
    if (r.success) data[f.name] = f.type === "email" ? v.toLowerCase() : v; else errors[f.name] = r.error.issues[0].message;
  }
  if (fd.get("consent") !== "yes") errors.consent = "Please tick the box so that we can process your details.";
  return { data, lists, errors };
}
