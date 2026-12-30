import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import type { Item } from "@/content/types";
import { fmtDate, postHref, POST_TYPES, type Post, type PostType } from "@/lib/queries";
import { jsonLd, siteUrl } from "@/lib/seo";
import { RibbonCorner } from "./strands";

const NAMES: Record<string, string> = { "about-us": "About us", culture: "Culture", careers: "Careers", "velora-one": "Velora One", ventures: "Ventures", industries: "Industries", partners: "Partners", resources: "Resources", blog: "Blog", insights: "Industry insights", news: "News", guides: "Guides", "case-studies": "Case studies", jobs: "Open positions" };
export function Crumbs({ path, title }: { path: string; title: string }) {
  const parts = path.split("/").filter(Boolean);
  // "/solutions" has no page of its own, and ventures are listed under About us.
  const list = [{ name: "Home", href: "/" }, ...parts.flatMap((p, i) => (p === "solutions" ? [] : [{ name: NAMES[p] ?? (i === parts.length - 1 ? title : p), href: p === "ventures" && i === 0 ? "/about-us/ventures" : `/${parts.slice(0, i + 1).join("/")}` }]))];
  return (
    <nav aria-label="Breadcrumb" className="no-print text-sm text-slate">
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd({ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: list.map((l, i) => ({ "@type": "ListItem", position: i + 1, name: l.name, item: siteUrl() + l.href })) })} />
      <ol className="flex flex-wrap gap-x-2">{list.map((l, i) => <li key={l.href} className="flex gap-2">{i > 0 && <span aria-hidden="true">/</span>}{i === list.length - 1 ? <span aria-current="page">{l.name}</span> : <Link href={l.href} className="underline decoration-line underline-offset-4 hover:text-blue">{l.name}</Link>}</li>)}</ol>
    </nav>
  );
}
export function PageHero({ path, title, crumb, intro, children, compact = false }: { path: string; title: string; crumb?: string; intro?: string; children?: ReactNode; compact?: boolean }) {
  return (
    <section className="relative overflow-hidden bg-mist">
      {!compact && <RibbonCorner className="absolute inset-y-0 right-0 hidden h-full w-[42%] lg:block" />}
      <div className={`wrap relative ${compact ? "py-10 lg:py-14" : "py-12 lg:py-24"}`}>
        <Crumbs path={path} title={crumb ?? title} />
        <h1 className={`${compact ? "h-lg" : "h-xl"} mt-6 max-w-[15em] text-navy ${compact ? "" : "lg:max-w-[11.5em]"}`}>{title}</h1>
        {intro && <p className="lede mt-5 text-slate lg:max-w-[33em]">{intro}</p>}
        {children && <div className="mt-8 flex flex-wrap gap-3">{children}</div>}
      </div>
    </section>
  );
}
export const Split = ({ title, intro, children, className = "" }: { title: string; intro?: string; children: ReactNode; className?: string }) => (
  <section className={`band ${className}`}><div className="wrap grid gap-x-10 gap-y-8 lg:grid-cols-12">
    <div className="lg:col-span-4"><div className="lg:sticky lg:top-28"><h2 className="h-lg text-navy">{title}</h2>{intro && <p className="mt-4 max-w-md text-slate">{intro}</p>}</div></div>
    <div className="lg:col-span-7 lg:col-start-6">{children}</div>
  </div></section>
);
export const Points = ({ items }: { items: Item[] }) => (
  <dl className="border-t border-line">{items.map((x) => <div key={x.title} className="grid gap-x-8 gap-y-1 border-b border-line py-5 md:grid-cols-[13rem_1fr]"><dt className="font-head text-lg leading-snug font-bold">{x.title}</dt><dd className="text-slate">{x.text}</dd></div>)}</dl>
);
/** A real sequence: numbered stops on one line that runs from blue to gold. */
export function Steps({ items, dark = false }: { items: Item[]; dark?: boolean }) {
  return (
    <ol className="relative grid gap-y-8 max-lg:border-l-4 max-lg:border-blue max-lg:pl-7 lg:auto-cols-fr lg:grid-flow-col lg:gap-x-8 lg:pt-12">
      <span aria-hidden="true" className="absolute inset-x-0 top-3 hidden h-1.5 rounded-full bg-linear-to-r from-blue via-[#6ea0ff] to-gold lg:block" />
      {items.map((x, i) => <li key={x.title} className="relative"><span className={`absolute -left-[2.85rem] grid size-8 place-items-center rounded-full border-4 text-sm font-bold lg:-top-[3.1rem] lg:left-0 ${dark ? "border-white bg-navy text-white" : i === items.length - 1 ? "border-gold bg-white text-navy" : "border-blue bg-white text-navy"}`}>{i + 1}</span><h3 className="text-xl">{x.title}</h3><p className={`mt-1.5 max-w-md ${dark ? "text-[#d6e2fb]" : "text-slate"}`}>{x.text}</p></li>)}
    </ol>
  );
}
export const LinkRows = ({ items }: { items: Item[] }) => (
  <ul className="border-t border-line">{items.map((x) => <li key={x.href}><Link href={x.href ?? "/"} className="group flex items-baseline justify-between gap-6 border-b border-line py-5 hover:border-blue"><span className="font-head text-xl font-bold group-hover:text-blue">{x.title}</span><span className="text-right text-slate">{x.text}</span></Link></li>)}</ul>
);
export const FaqList = ({ items }: { items: { q: string; a: string }[] }) => (
  <div className="border-t border-line">{items.map((f) => <details key={f.q} className="group border-b border-line"><summary className="flex items-start justify-between gap-6 py-5 font-head text-lg font-bold hover:text-blue">{f.q}<svg viewBox="0 0 16 16" className="mt-1.5 size-4 shrink-0 transition-transform group-open:rotate-45" aria-hidden="true"><path d="M8 1v14M1 8h14" stroke="currentColor" strokeWidth="2.4" /></svg></summary><p className="max-w-[65ch] pb-6 text-slate">{f.a}</p></details>)}</div>
);
export const faqLd = (items: { q: string; a: string }[]) => <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd({ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: items.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) })} />;
export const CtaBand = ({ title, text, href, cta, second }: { title: string; text?: string; href: string; cta: string; second?: { href: string; cta: string } }) => (
  <section className="on-dark no-print bg-blue-deep text-white"><div className="wrap flex flex-col gap-8 py-14 lg:flex-row lg:items-center lg:justify-between lg:py-20">
    <div><h2 className="h-lg">{title}</h2>{text && <p className="lede mt-3 text-[#e3ebff]">{text}</p>}</div>
    <div className="flex shrink-0 flex-wrap gap-3"><Link href={href} className="btn btn-gold">{cta}</Link>{second && <Link href={second.href} className="btn btn-ghost">{second.cta}</Link>}</div>
  </div></section>
);
export const Empty = ({ title, text, children }: { title: string; text: string; children?: ReactNode }) => (
  <div className="border-l-4 border-gold bg-mist px-6 py-8 lg:px-10"><h3 className="h-md">{title}</h3><p className="mt-2 max-w-[60ch] text-slate">{text}</p>{children && <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-3">{children}</div>}</div>
);
export const PostRow = ({ p }: { p: Post }) => (
  <article className="group relative grid gap-x-10 gap-y-3 border-t border-line py-8 md:grid-cols-12">
    <p className="text-sm text-slate md:col-span-3">{p.category ?? POST_TYPES[p.type as PostType].one}<br /><time dateTime={p.publishedAt}>{fmtDate(p.publishedAt)}</time></p>
    <div className={p.coverUrl ? "md:col-span-6" : "md:col-span-9"}><h2 className="h-md"><Link href={postHref(p)} className="group-hover:text-blue after:absolute after:inset-0">{p.title}</Link></h2><p className="mt-2 max-w-[62ch] text-slate">{p.excerpt}</p></div>
    {p.coverUrl && <Image src={p.coverUrl} alt={p.coverAlt} width={480} height={320} unoptimized className="aspect-3/2 w-full rounded-md object-cover md:col-span-3" />}
  </article>
);
