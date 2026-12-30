import Link from "next/link";
import { PageHero } from "@/components/ui";
import { allRoutes, seo } from "@/lib/seo";
export const generateMetadata = () => seo("/search", "Search", "Search the Velora website.", { noindex: true });
export default async function Search({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const raw = (await searchParams).q, q = (typeof raw === "string" ? raw : "").trim().slice(0, 80), words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = words.length ? (await allRoutes()).map((r) => { const t = r.title.toLowerCase(), b = r.text.toLowerCase(); return { r, score: words.every((w) => t.includes(w) || b.includes(w)) ? words.reduce((n, w) => n + (t.includes(w) ? 10 : 0) + Math.min(4, b.split(w).length - 1), 0) : 0 }; }).filter((h) => h.score).sort((a, b) => b.score - a.score).slice(0, 25) : [];
  return (
    <>
      <PageHero path="/search" title="Search" compact><form role="search" className="flex w-full max-w-xl gap-2"><label htmlFor="q" className="sr-only">Search the website</label><input id="q" name="q" type="search" defaultValue={q} maxLength={80} className="input" /><button className="btn btn-blue">Search</button></form></PageHero>
      <section className="py-12"><div className="wrap">
        {q ? <h2 className="h-md mb-6" role="status">{hits.length ? `${hits.length} ${hits.length === 1 ? "result" : "results"} for “${q}”` : `No results for “${q}”`}</h2> : <p className="text-slate">Search solutions, products, articles, jobs and policies.</p>}
        {q && !hits.length && <p className="text-slate">Try a shorter word, or <Link href="/contact-us" className="link">ask our team</Link>.</p>}
        <ul>{hits.map(({ r }) => <li key={r.path} className="border-t border-line py-5"><Link href={r.path} className="font-head text-xl font-bold text-blue hover:underline">{r.title}</Link><p className="text-sm text-slate">{r.group}</p></li>)}</ul>
      </div></section>
    </>
  );
}
