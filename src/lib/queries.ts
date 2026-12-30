import "server-only";
import { and, asc, desc, eq, lte } from "drizzle-orm";
import { unstable_cache } from "next/cache";
import { cache } from "react";
import { db, schema as s } from "@/db";
import { DEFAULTS, type Settings } from "./settings";

export const CONTENT_TAG = "content";
/** Public content is cached and refreshed the moment an admin saves (updateTag), or after five minutes. */
const cached = <A extends unknown[], T>(key: string, fn: (...a: A) => Promise<T>) => cache(unstable_cache(fn, [key], { tags: [CONTENT_TAG], revalidate: 300 }));

export const getSettings = cached("settings", async (): Promise<Settings> => ({ ...DEFAULTS, ...Object.fromEntries((await db().select().from(s.websiteSettings)).map((r) => [r.key, r.value])) }));
export const getSolutions = cached("solutions", async () => db().select().from(s.solutions).where(eq(s.solutions.published, true)).orderBy(asc(s.solutions.sort)));
export const getProducts = cached("products", async () => db().select().from(s.products).where(eq(s.products.published, true)).orderBy(asc(s.products.sort)));
export const getIndustries = cached("industries", async () => db().select().from(s.industries).where(eq(s.industries.published, true)).orderBy(asc(s.industries.sort)));
export const getFaqs = cached("faqs", async () => db().select().from(s.faqs).where(eq(s.faqs.published, true)).orderBy(asc(s.faqs.sort)));
export const getPages = cached("pages", async () => db().select().from(s.pageContent).where(eq(s.pageContent.published, true)));
export const getCategories = cached("categories", async () => db().select().from(s.blogCategories).orderBy(asc(s.blogCategories.sort)));
export const getTeam = cached("team", async () => db().select().from(s.teamMembers).where(eq(s.teamMembers.published, true)).orderBy(asc(s.teamMembers.sort)));
export const getStories = cached("stories", async () => db().select().from(s.testimonials).where(eq(s.testimonials.published, true)).orderBy(asc(s.testimonials.sort)));
export const getClients = cached("clients", async () => db().select().from(s.clients).where(eq(s.clients.published, true)).orderBy(asc(s.clients.sort), asc(s.clients.name)));
export const getTechPartners = cached("tech-partners", async () => db().select().from(s.technologyPartners).where(eq(s.technologyPartners.published, true)).orderBy(asc(s.technologyPartners.sort)));
export const getPhotos = cached("photos", async () => db().select().from(s.culturePhotos).where(eq(s.culturePhotos.published, true)).orderBy(asc(s.culturePhotos.sort), asc(s.culturePhotos.createdAt)));
export const getSeo = cached("seo", async () => db().select().from(s.seoMetadata));
export const getPosts = cached("posts", async () => db().select({
  id: s.blogs.id, type: s.blogs.type, slug: s.blogs.slug, title: s.blogs.title, excerpt: s.blogs.excerpt, body: s.blogs.body, author: s.blogs.author, coverUrl: s.blogs.coverUrl, coverAlt: s.blogs.coverAlt,
  relatedSolution: s.blogs.relatedSolution, publishedAt: s.blogs.publishedAt, updatedAt: s.blogs.updatedAt, category: s.blogCategories.name, categorySlug: s.blogCategories.slug,
}).from(s.blogs).leftJoin(s.blogCategories, eq(s.blogCategories.id, s.blogs.categoryId)).where(and(eq(s.blogs.published, true), lte(s.blogs.publishedAt, new Date().toISOString()))).orderBy(desc(s.blogs.publishedAt), asc(s.blogs.title)));
export type Post = Awaited<ReturnType<typeof getPosts>>[number];
const allOpenJobs = cached("jobs", async () => db().select().from(s.jobOpenings).where(eq(s.jobOpenings.status, "Open")).orderBy(desc(s.jobOpenings.postedAt)));
export async function getOpenJobs() {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  return (await allOpenJobs()).filter((j) => !j.closesAt || j.closesAt >= today);
}

export const POST_TYPES = {
  blog: { base: "/blog", one: "Article", title: "Blog", heading: "Practical writing on business technology", description: "Articles on SaaS, HRMS, cloud, automation and running a business with better tools." },
  insight: { base: "/insights", one: "Insight", title: "Industry insights", heading: "Where business technology is heading", description: "Longer views on digital transformation, data protection and technology decisions." },
  news: { base: "/news", one: "News", title: "News and updates", heading: "News from Velora", description: "Company announcements and updates from Velora." },
  guide: { base: "/resources/guides", one: "Guide", title: "Guides and downloads", heading: "Guides you can print and use", description: "Worksheets and checklists for choosing, securing and running business software." },
  case_study: { base: "/case-studies", one: "Case study", title: "Case studies", heading: "Work we can show", description: "Customer projects described with the customer's approval." },
} as const;
export type PostType = keyof typeof POST_TYPES;
export const postHref = (p: { type: string; slug: string }) => `${POST_TYPES[p.type as PostType].base}/${p.slug}`;
export const fmtDate = (d: string) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
