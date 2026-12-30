export type Item = { title: string; text: string; href?: string };
export type Block =
  | { type: "text"; title: string; body: string }
  | { type: "points"; title: string; intro: string; items: Item[] }
  | { type: "values"; title: string; intro: string; items: Item[] }
  | { type: "steps"; title: string; intro: string; items: Item[] }
  | { type: "statement"; text: string; note: string }
  | { type: "links"; title: string; items: Item[] }
  | { type: "faqs"; title: string; topic: string }
  | { type: "notice"; title: string; text: string; href: string; cta: string }
  | { type: "legal"; updated: string; body: string }
  | { type: "form"; form: string; title: string; text: string }
  | { type: "dynamic"; name: "values" | "leadership" | "stories" | "openings" | "solutions" | "products" | "ecosystem" | "industries" | "technology-partners" | "sitemap" | "offices"; title: string; text: string }
  | { type: "cta"; title: string; text: string; href: string; cta: string };
export type SolutionContent = {
  overview: string; challenges: Item[]; approach: Item[]; features: Item[]; benefits: string[];
  industries: string[]; faqs: { q: string; a: string }[];
};
export type ProductContent = {
  intro: string; problem: string; features: Item[]; audience: Item[]; benefits: string[]; ctaLabel: string; relatedSolutions: string[];
};
export type IndustryContent = { intro: string; challenges: Item[]; helps: Item[] };
