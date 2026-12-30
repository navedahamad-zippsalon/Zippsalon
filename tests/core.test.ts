import assert from "node:assert/strict";
import { test } from "node:test";
import { legal } from "../src/content/legal";
import { industries } from "../src/content/industries";
import { pages } from "../src/content/pages";
import { posts } from "../src/content/posts";
import { products } from "../src/content/products";
import { seoRows } from "../src/content/seo";
import { solutions } from "../src/content/solutions";
import { cell } from "../src/lib/csv";
import { sniff } from "../src/lib/files";
import { formDefs, validate } from "../src/lib/form-defs";
import { hashPassword, passwordProblem, verifyPassword } from "../src/lib/password";
import { APPLICATION_FLOW, PARTNER_FLOW, ROLES } from "../src/lib/permissions";
import { settingProblem } from "../src/lib/settings";
import { shapeProblem } from "../src/lib/shapes";

const defs = formDefs(["HRMS"], ["Velora One"]);
const form = (o: Record<string, string>) => { const f = new FormData(); Object.entries(o).forEach(([k, v]) => f.append(k, v)); return f; };
const good = { name: "Asha Rao", email: "Asha@Example.com", country: "India", requirement: "Business solution", message: "Hello", consent: "yes" };

test("a valid contact form passes and the email is normalised", () => { const r = validate(defs.contact, form(good)); assert.deepEqual(r.errors, {}); assert.equal(r.data.email, "asha@example.com"); });
test("consent, required fields and unknown options are enforced on the server", () => {
  const r = validate(defs.contact, form({ ...good, consent: "", name: " ", requirement: "Hacked", email: "nope" }));
  assert.deepEqual(Object.keys(r.errors).sort(), ["consent", "email", "name", "requirement"]);
});
test("phone and links reject unsafe values", () => {
  assert.ok(validate(defs.contact, form({ ...good, phone: "<script>" })).errors.phone);
  assert.ok(validate(defs.job, form({ ...good, linkedin: "javascript:alert(1)" })).errors.linkedin);
});
test("partner categories only accept offered choices", () => { const f = form(good); f.append("categories", "HRMS"); f.append("categories", "Fake"); assert.deepEqual(validate(defs.partner, f).lists.categories, ["HRMS"]); });
test("file types come from content, not the name", () => {
  assert.equal(sniff(Buffer.from("%PDF-1.7"))?.ext, "pdf"); assert.equal(sniff(Buffer.from("<html>")), null); assert.equal(sniff(Buffer.from("PK\u0003\u0004 plain zip")), null);
  assert.equal(sniff(Buffer.from("MZ executable")), null);
});
test("passwords are hashed, verified and checked for strength", async () => {
  const h = await hashPassword("correct horse 42"); assert.ok(!h.includes("correct")); assert.ok(await verifyPassword("correct horse 42", h)); assert.ok(!(await verifyPassword("wrong", h)));
  assert.ok(passwordProblem("short1")); assert.ok(passwordProblem("velora-2026-admin")); assert.equal(passwordProblem("maple-river-91-kite"), null);
});
test("spreadsheet formulas are neutralised", () => { assert.equal(cell("=1+1"), `"'=1+1"`); assert.equal(cell('a"b'), '"a""b"'); });
test("workflows match the PRD", () => { assert.deepEqual(PARTNER_FLOW.New, ["Under Review"]); assert.deepEqual(PARTNER_FLOW["Under Review"], ["Approved", "Rejected"]); assert.ok(APPLICATION_FLOW.Applied.includes("Screening")); assert.ok(APPLICATION_FLOW.Interview.includes("Selected")); assert.ok(!APPLICATION_FLOW.Applied.includes("Selected")); });
test("roles hold only their own permissions", () => { assert.deepEqual(ROLES.sales_manager.permissions, ["leads", "enquiries"]); assert.deepEqual(ROLES.hr_admin.permissions, ["jobs", "applications"]); assert.ok(!ROLES.marketing_admin.permissions.includes("users")); });
test("the job form lists open positions only when there are any", () => {
  assert.ok(!defs.job.fields.some((f) => f.name === "position"));
  const job = formDefs([], [], ["Developer, Noida"]).job, r = validate(job, form({ ...good, position: "Invented role" }));
  assert.ok(r.errors.position); assert.equal(validate(job, form({ ...good, position: "Developer, Noida" })).errors.position, undefined);
});
test("the client count accepts only a number", () => { assert.equal(settingProblem("companiesCount", ""), null); assert.equal(settingProblem("companiesCount", "1,000+"), null); assert.ok(settingProblem("companiesCount", "lots")); });
test("settings that reach scripts and links are validated", () => { assert.ok(settingProblem("gtmId", "GTM-1');alert(1)//")); assert.ok(settingProblem("linkedin", "javascript:alert(1)")); assert.equal(settingProblem("gaId", "G-ABC123"), null); });
test("all seeded content has a valid shape", () => {
  for (const p of [...pages, ...legal]) assert.equal(shapeProblem("blocks", p.blocks.map((b) => ("items" in b ? { ...b, items: (b.items as object[]) } : b))), null, p.path);
  for (const x of solutions) assert.equal(shapeProblem("solution", x.content), null, x.slug);
  for (const x of products) assert.equal(shapeProblem("product", x.content), null, x.slug);
  for (const x of industries) assert.equal(shapeProblem("industry", x.content), null, x.slug);
  assert.ok(shapeProblem("blocks", [{ type: "cta", title: "x", text: "", href: "javascript:alert(1)", cta: "x" }]));
  assert.ok(shapeProblem("blocks", [{ type: "text", title: "x" }]));
});
test("references between content items exist", () => {
  const so = new Set(solutions.map((x) => x.slug)), ind = new Set(industries.map((x) => x.slug));
  for (const x of solutions) x.content.industries.forEach((i) => assert.ok(ind.has(i), i));
  for (const x of products) x.content.relatedSolutions.forEach((i) => assert.ok(so.has(i), i));
  for (const x of industries) x.solutionSlugs.forEach((i) => assert.ok(so.has(i), i));
  for (const x of posts) if (x.related) assert.ok(so.has(x.related), x.related);
});
// The homepage title is fixed by the brief, so its length is not checked.
test("search titles and descriptions are unique, a sensible length and point at real pages", () => {
  const type = { blog: "/blog", insight: "/insights", news: "/news", guide: "/resources/guides", case_study: "/case-studies" } as Record<string, string>;
  const known = new Set(["/", "/careers/jobs", ...Object.values(type), ...[...pages, ...legal].map((p) => p.path), ...solutions.map((x) => `/solutions/velora-one/${x.slug}`), ...products.map((x) => `/ventures/${x.slug}`), ...industries.map((x) => `/industries/${x.slug}`), ...posts.map((p) => `${type[p.type!]}/${p.slug}`)]);
  for (const key of ["path", "title", "description"] as const) assert.equal(new Set(seoRows.map((r) => r[key])).size, seoRows.length, `duplicate ${key}`);
  const bad = seoRows.filter((r) => !known.has(r.path) || (r.path !== "/" && r.title.replace("{brand}", "Velora Nexus").length > 60) || r.description.length < 110 || r.description.length > 160);
  assert.deepEqual(bad.map((r) => `${r.path} ${r.title.length + 5} ${r.description.length}`), []);
});
