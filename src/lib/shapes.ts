import type { Block, IndustryContent, ProductContent, SolutionContent } from "@/content/types";
/** Templates describe the only shapes the structured editor may save. An array's first element is the pattern for the rest. */
const item = { title: "", text: "" }, linked = { title: "", text: "", href: "" };
export const BLOCKS: Record<Block["type"], Record<string, unknown>> = {
  text: { type: "text", title: "", body: "" }, points: { type: "points", title: "", intro: "", items: [item] }, values: { type: "values", title: "", intro: "", items: [item] }, steps: { type: "steps", title: "", intro: "", items: [item] },
  statement: { type: "statement", text: "", note: "" }, links: { type: "links", title: "", items: [linked] }, faqs: { type: "faqs", title: "", topic: "" }, notice: { type: "notice", title: "", text: "", href: "", cta: "" },
  legal: { type: "legal", updated: "", body: "" }, form: { type: "form", form: "", title: "", text: "" }, dynamic: { type: "dynamic", name: "", title: "", text: "" }, cta: { type: "cta", title: "", text: "", href: "", cta: "" },
};
export const BLOCK_NAMES: Partial<Record<Block["type"], string>> = { text: "Text section", points: "List of points", steps: "Numbered steps", values: "Core values", statement: "Large statement", links: "Page links", faqs: "FAQ topic", notice: "Notice", cta: "Call to action" };
const DYNAMIC = ["values", "leadership", "stories", "openings", "solutions", "products", "ecosystem", "industries", "technology-partners", "sitemap", "offices"], FORMS = ["contact", "demo", "quote", "enterprise", "support", "vendor", "partner", "partner-enquiry", "privacy"];
export const SHAPES = {
  solution: { overview: "", challenges: [item], approach: [item], features: [item], benefits: [""], industries: [""], faqs: [{ q: "", a: "" }] } satisfies SolutionContent,
  product: { intro: "", problem: "", features: [item], audience: [item], benefits: [""], ctaLabel: "", relatedSolutions: [""] } satisfies ProductContent,
  industry: { intro: "", challenges: [item], helps: [item] } satisfies IndustryContent,
  screenshots: [{ url: "", alt: "" }],
  blocks: [] as Block[],
};
export type ShapeName = keyof typeof SHAPES;
export const isLink = (v: string) => /^\/(?!\/)/.test(v) || /^https:\/\/[^\s]+$/.test(v);
function check(t: unknown, v: unknown, key: string): string | null {
  if (typeof t === "string") {
    if (typeof v !== "string" || v.length > 20000) return `“${key}” is not valid text.`;
    if (key === "href" && !isLink(v)) return `“${v || "empty link"}” is not a valid link. Start with / or https://`;
    if (key === "url" && !/^\/media\/[0-9a-f-]{36}$/.test(v)) return "Use an image address from the media library, such as /media/…";
    if (["title", "q", "a"].includes(key) && !v.trim()) return "Every item needs a title.";
    if (key === "updated" && !/^\d{4}-\d\d-\d\d$/.test(v)) return "Write the update date as YYYY-MM-DD.";
    return null;
  }
  if (Array.isArray(t)) { if (!Array.isArray(v) || v.length > 60) return `“${key}” is not a valid list.`; for (const x of v) { const e = check(t[0], x, key); if (e) return e; } return null; }
  if (!v || typeof v !== "object" || Array.isArray(v)) return `“${key}” is not valid.`;
  const o = t as Record<string, unknown>, w = v as Record<string, unknown>;
  if (Object.keys(w).some((k) => !(k in o))) return `“${key}” has an unknown field.`;
  for (const k of Object.keys(o)) { const e = check(o[k], w[k], k); if (e) return e; }
  return null;
}
export function shapeProblem(name: ShapeName, v: unknown): string | null {
  if (name !== "blocks") return check(SHAPES[name], v, "content");
  if (!Array.isArray(v) || v.length > 40) return "The page sections are not valid.";
  for (const b of v as Block[]) {
    const t = b && Object.hasOwn(BLOCKS, b.type) ? BLOCKS[b.type] : null;
    if (!t) return "The page has an unknown section type.";
    if (b.type === "dynamic" ? !DYNAMIC.includes(b.name) : b.type === "form" && !FORMS.includes(b.form)) return "The page has an unknown section.";
    const e = check(t, b.type === "dynamic" ? { ...b, title: b.title || "-" } : b, b.type);
    if (e) return e;
  }
  return null;
}
