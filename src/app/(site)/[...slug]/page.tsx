import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Blocks } from "@/components/blocks";
import { PrintButton } from "@/components/consent";
import { CtaBand, Empty, PageHero, PostRow } from "@/components/ui";
import { Markdown } from "@/lib/markdown";
import { fmtDate, getCategories, getPages, getPosts, getSettings, getSolutions, POST_TYPES, postHref, type PostType } from "@/lib/queries";
import { jsonLd, seo, siteUrl } from "@/lib/seo";

type Props = { params: Promise<{ slug: string[] }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
/** Finds what lives at an address: a managed page, an article listing or an article. */
async function resolve(path: string) {
  const page = (await getPages()).find((p) => p.path === path);
  if (page) return { kind: "page" as const, page };
  const list = (Object.keys(POST_TYPES) as PostType[]).find((t) => POST_TYPES[t].base === path);
  if (list) return { kind: "list" as const, type: list };
  const post = (await getPosts()).find((p) => postHref(p) === path);
  return post ? { kind: "post" as const, post } : null;
}
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const path = `/${(await params).slug.join("/")}`, r = await resolve(path);
  if (!r) return { title: "Page not found", robots: { index: false } };
  if (r.kind === "page") return seo(path, r.page.title, r.page.description);
  if (r.kind === "list") return seo(path, POST_TYPES[r.type].title, POST_TYPES[r.type].description);
  return seo(path, r.post.title, r.post.excerpt, { type: "article", publishedAt: r.post.publishedAt });
}
const FORM_PAGES = new Set(["contact-us", "request-demo", "request-quote", "enterprise-enquiry", "support", "vendor-enquiry", "data-deletion", "sitemap"]);

export default async function Page({ params, searchParams }: Props) {
  const slug = (await params).slug, path = `/${slug.join("/")}`, q = await searchParams, r = await resolve(path);
  if (!r) notFound();
  if (r.kind === "page") {
    const { page } = r, first = page.blocks[0]?.type;
    return <><PageHero path={path} title={page.title} intro={page.description} compact={first === "legal" || first === "form" || FORM_PAGES.has(slug[0])} /><Blocks blocks={page.blocks} preset={typeof q.interest === "string" ? { interest: q.interest } : undefined} /></>;
  }
  if (r.kind === "list") {
    const t = POST_TYPES[r.type], posts = (await getPosts()).filter((p) => p.type === r.type), cats = (await getCategories()).filter((c) => posts.some((p) => p.categorySlug === c.slug));
    const topic = typeof q.topic === "string" ? q.topic : "", shown = topic ? posts.filter((p) => p.categorySlug === topic) : posts;
    const chip = (on: boolean) => `inline-flex min-h-11 items-center rounded-full border px-4 text-[.95rem] font-medium ${on ? "border-navy bg-navy text-white" : "border-[#8792a8] hover:border-blue hover:text-blue"}`;
    return (
      <>
        <PageHero path={path} title={t.heading} crumb={t.title} intro={t.description} />
        <section className="py-14 lg:py-20"><div className="wrap">
          {cats.length > 1 && <nav aria-label="Filter by topic" className="mb-10"><ul className="flex flex-wrap gap-2"><li><Link href={path} aria-current={!topic ? "true" : undefined} className={chip(!topic)}>All topics</Link></li>{cats.map((c) => <li key={c.id}><Link href={`${path}?topic=${c.slug}`} aria-current={topic === c.slug ? "true" : undefined} className={chip(topic === c.slug)}>{c.name}</Link></li>)}</ul></nav>}
          {shown.length ? shown.map((p) => <PostRow key={p.id} p={p} />) : r.type === "case_study"
            ? <Empty title="No case studies published yet" text="We publish customer work only with the customer’s written approval. Each study will explain the problem, what we did, what changed and what we would do differently."><Link href="/contact-us" className="link">Ask about relevant experience</Link><Link href="/solutions/velora-one" className="link">Explore solutions</Link></Empty>
            : <Empty title="Nothing here yet" text="There is nothing published under this topic. Try another one."><Link href="/resources" className="link">Go to the knowledge centre</Link></Empty>}
        </div></section>
      </>
    );
  }
  const { post } = r, t = POST_TYPES[post.type as PostType], [s, sols, all] = await Promise.all([getSettings(), getSolutions(), getPosts()]);
  const rel = sols.find((x) => x.slug === post.relatedSolution), more = all.filter((p) => p.type === post.type && p.id !== post.id).slice(0, 2);
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd({ "@context": "https://schema.org", "@type": post.type === "news" ? "NewsArticle" : "Article", headline: post.title, description: post.excerpt, datePublished: post.publishedAt, dateModified: post.updatedAt, author: { "@type": "Organization", name: post.author }, publisher: { "@type": "Organization", name: s.brandName, logo: { "@type": "ImageObject", url: `${siteUrl()}/brand/emblem.png` } }, image: `${siteUrl()}/og${path}`, mainEntityOfPage: siteUrl() + path })} />
      <PageHero path={path} title={post.title} intro={post.excerpt} compact />
      <article className="band pt-12!"><div className="wrap grid gap-10 lg:grid-cols-12">
        <div className="space-y-5 text-slate lg:col-span-3"><p><time dateTime={post.publishedAt}>{fmtDate(post.publishedAt)}</time><br />{post.author}{post.category && <><br />{post.category}</>}</p><p>{Math.max(1, Math.round(post.body.split(/\s+/).length / 200))} minute read</p>{post.type === "guide" && <PrintButton />}</div>
        <div className="lg:col-span-8">{post.coverUrl && <Image src={post.coverUrl} alt={post.coverAlt} width={1200} height={675} unoptimized className="mb-10 w-full rounded-md" />}<div className="prose"><Markdown text={post.body} /></div>
          {rel && <aside className="no-print mt-14 border-l-4 border-gold bg-mist p-7"><h2 className="text-xl">{rel.title}</h2><p className="mt-2 text-slate">{rel.summary}</p><Link href={`/solutions/velora-one/${rel.slug}`} className="link mt-4 inline-block">See how we can help</Link></aside>}</div>
      </div></article>
      {more.length > 0 && <section className="wrap no-print pb-20"><h2 className="h-md mb-6">More from {t.title.toLowerCase()}</h2>{more.map((p) => <PostRow key={p.id} p={p} />)}</section>}
    </>
  );
}
