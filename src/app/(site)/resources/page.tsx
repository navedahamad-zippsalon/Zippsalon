import Link from "next/link";
import { LinkRows, PageHero, PostRow, Split } from "@/components/ui";
import { getCategories, getPosts, POST_TYPES, postHref } from "@/lib/queries";
import { seo } from "@/lib/seo";
export const generateMetadata = () => seo("/resources", "Knowledge centre", "Articles, insights, guides and answers on SaaS, HRMS, cloud, automation and digital transformation.");
export default async function Resources() {
  const [posts, cats] = await Promise.all([getPosts(), getCategories()]), latest = posts.filter((p) => p.type !== "news").slice(0, 4);
  return (
    <>
      <PageHero path="/resources" title="Knowledge you can use at work" crumb="Resources" intro="Short, practical writing on business technology, with nothing to sign up for.">
        <form action="/search" role="search" className="flex w-full max-w-xl gap-2"><label htmlFor="rq" className="sr-only">Search the website</label><input id="rq" name="q" type="search" placeholder="Try “backup” or “payroll”" className="input" /><button className="btn btn-blue">Search</button></form>
      </PageHero>
      <section className="band pb-0!"><div className="wrap"><h2 className="h-lg mb-8 text-navy">Latest</h2>{latest.map((p) => <PostRow key={p.id} p={p} />)}</div></section>
      <Split title="Browse by format"><LinkRows items={[...Object.values(POST_TYPES).map((t) => ({ title: t.title, text: t.heading, href: t.base })), { title: "FAQs", text: "Quick answers", href: "/faqs" }]} /></Split>
      <section className="band bg-mist"><div className="wrap"><h2 className="h-lg text-navy">Browse by topic</h2><div className="mt-10 grid gap-x-10 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">{cats.map((c) => { const l = posts.filter((p) => p.categorySlug === c.slug && p.type !== "news"); return l.length ? <div key={c.id}><h3 className="border-b border-[#b9c3d5] pb-2 text-lg">{c.name}</h3><ul className="mt-2">{l.slice(0, 3).map((p) => <li key={p.id}><Link href={postHref(p)} className="block py-1.5 text-slate hover:text-blue hover:underline">{p.title}</Link></li>)}</ul></div> : null; })}</div></div></section>
    </>
  );
}
