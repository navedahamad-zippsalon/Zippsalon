import "server-only";
import type { Metadata } from "next";
import { getIndustries, getOpenJobs, getPages, getPosts, getProducts, getSeo, getSettings, getSolutions, postHref } from "./queries";

export const siteUrl = () => (process.env.SITE_URL ?? "http://localhost:3100").replace(/\/$/, "");
/** Page title, description, canonical and social tags. Values saved in SEO management win. */
export async function seo(path: string, title: string, description: string, opts: { noindex?: boolean; type?: "article"; publishedAt?: string } = {}): Promise<Metadata> {
  const [all, settings] = await Promise.all([getSeo(), getSettings()]);
  const o = all.find((r) => r.path === path);
  const t = o?.title.replaceAll("{brand}", settings.brandName) || (path === "/" ? title : `${title} | ${settings.brandName}`), d = o?.description.replaceAll("{brand}", settings.brandName) || description;
  const canonical = o?.canonical || siteUrl() + (path === "/" ? "" : path), images = [{ url: o?.ogImage || `/og${path === "/" ? "" : path}`, width: 1200, height: 630, alt: title }];
  return {
    metadataBase: new URL(siteUrl()), title: { absolute: t }, description: d, alternates: { canonical },
    robots: opts.noindex || o?.noindex ? { index: false, follow: true } : undefined,
    openGraph: { title: t, description: d, url: canonical, siteName: settings.brandName, locale: "en_IN", images, ...(opts.type ? { type: "article", publishedTime: opts.publishedAt } : { type: "website" }) },
    twitter: { card: "summary_large_image", title: t, description: d, images: images.map((i) => i.url) },
  };
}
/** Every indexable address, used by the sitemap, search and social images. */
export async function allRoutes() {
  const [pages, solutions, products, industries, posts, jobs, seoRows] = await Promise.all([getPages(), getSolutions(), getProducts(), getIndustries(), getPosts(), getOpenJobs(), getSeo()]);
  const list: { path: string; title: string; text: string; group: string; updated: string }[] = [
    { path: "/", title: "Empowering businesses through intelligent technology", text: "Home", group: "Company", updated: pages[0]?.updatedAt ?? new Date().toISOString() },
    ...pages.map((p) => ({ path: p.path, title: p.title, text: `${p.description} ${JSON.stringify(p.blocks).replace(/"(type|name|href|cta)":"[^"]*"|[{}[\]"]/g, " ")}`, group: groupOf(p.path), updated: p.updatedAt })),
    ...solutions.map((x) => ({ path: `/solutions/velora-one/${x.slug}`, title: x.title, text: `${x.navTitle} ${x.summary} ${x.content.overview} ${x.content.features.map((f) => f.title).join(" ")}`, group: "Solutions", updated: x.updatedAt })),
    ...products.map((x) => ({ path: `/ventures/${x.slug}`, title: x.title, text: `${x.category} ${x.summary} ${x.content.intro}`, group: "Ventures", updated: x.updatedAt })),
    ...industries.map((x) => ({ path: `/industries/${x.slug}`, title: x.title, text: `${x.summary} ${x.needs.join(" ")} ${x.content.intro}`, group: "Industries", updated: x.updatedAt })),
    ...[["/blog", "Blog"], ["/insights", "Industry insights"], ["/case-studies", "Case studies"], ["/news", "News and updates"], ["/resources/guides", "Guides and downloads"]].map(([path, title]) => ({ path, title, text: "", group: "Resources", updated: posts[0]?.updatedAt ?? new Date().toISOString() })),
    ...posts.map((p) => ({ path: postHref(p), title: p.title, text: `${p.excerpt} ${p.body}`, group: "Articles and guides", updated: p.updatedAt })),
    { path: "/careers/jobs", title: "Open positions", text: "jobs vacancies", group: "Culture and careers", updated: jobs[0]?.updatedAt ?? new Date().toISOString() },
    ...jobs.map((j) => ({ path: `/careers/jobs/${j.slug}`, title: j.title, text: `${j.department} ${j.location} ${j.summary}`, group: "Culture and careers", updated: j.updatedAt })),
  ];
  const hidden = new Set(seoRows.filter((r) => r.noindex).map((r) => r.path));
  return list.map((r) => ({ ...r, noindex: hidden.has(r.path) }));
}
function groupOf(p: string) {
  if (/^\/(about|why)/.test(p)) return "Company";
  if (/^\/(culture|careers)/.test(p)) return "Culture and careers";
  if (/^\/solutions/.test(p)) return "Solutions";
  if (/^\/industries/.test(p)) return "Industries";
  if (/^\/partners/.test(p)) return "Partners";
  if (/^\/(resources|faq)/.test(p)) return "Resources";
  if (/^\/(contact|request|enterprise|support|vendor)/.test(p)) return "Contact";
  return "Legal";
}
/** JSON-LD is printed inside a script tag, so "<" must never appear literally. */
export const jsonLd = (data: object) => ({ __html: JSON.stringify(data).replace(/</g, "\\u003c") });
