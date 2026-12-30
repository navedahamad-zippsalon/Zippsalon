import Link from "next/link";
import { notFound } from "next/navigation";
import { Glyph } from "@/components/strands";
import { CtaBand, FaqList, faqLd, PageHero, Points, Split, Steps } from "@/components/ui";
import { getIndustries, getSettings, getSolutions } from "@/lib/queries";
import { jsonLd, seo, siteUrl } from "@/lib/seo";
type Props = { params: Promise<{ slug: string }> };
const find = async (p: Props["params"]) => { const { slug } = await p; return (await getSolutions()).find((x) => x.slug === slug); };
export async function generateMetadata({ params }: Props) { const x = await find(params); return x ? seo(`/solutions/velora-one/${x.slug}`, x.title, x.summary) : { title: "Page not found" }; }
export default async function SolutionPage({ params }: Props) {
  const x = await find(params);
  if (!x) notFound();
  const c = x.content, [all, industries, s] = await Promise.all([getSolutions(), getIndustries(), getSettings()]), quote = `/request-quote?interest=${encodeURIComponent(x.navTitle)}`;
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd({ "@context": "https://schema.org", "@type": "Service", name: x.title, description: x.summary, url: `${siteUrl()}/solutions/velora-one/${x.slug}`, provider: { "@type": "Organization", name: s.brandName }, areaServed: ["India", "Middle East"] })} />
      {c.faqs.length > 0 && faqLd(c.faqs)}
      <PageHero path={`/solutions/velora-one/${x.slug}`} title={x.title} crumb={x.navTitle} intro={x.summary}><Link href={quote} className="btn btn-blue">Request a consultation</Link><Link href="/request-demo" className="btn btn-line">Request a demo</Link></PageHero>
      <section className="band"><div className="wrap grid gap-10 lg:grid-cols-12"><Glyph name={x.glyph} className="w-48 lg:col-span-4 lg:w-72" /><div className="lg:col-span-8"><h2 className="sr-only">Overview</h2><p className="font-head text-[clamp(1.35rem,2.2vw,1.95rem)] leading-snug font-semibold tracking-tight">{c.overview}</p></div></div></section>
      <Split title="Business challenges" intro="Situations that usually bring people to us." className="bg-mist"><Points items={c.challenges} /></Split>
      <section className="band"><div className="wrap"><h2 className="h-lg text-navy">How we approach it</h2><div className="mt-12"><Steps items={c.approach} /></div></div></section>
      <Split title="Key features" intro="The scope is agreed with you. These are the parts most projects include." className="bg-mist"><Points items={c.features} /></Split>
      <section className="on-dark band bg-navy text-white"><div className="wrap grid gap-10 lg:grid-cols-12"><h2 className="h-lg lg:col-span-4">What you gain</h2><ul className="grid gap-x-10 gap-y-6 sm:grid-cols-2 lg:col-span-7 lg:col-start-6">{c.benefits.map((b) => <li key={b} className="border-t-4 border-gold pt-4 font-head text-xl leading-snug font-bold">{b}</li>)}</ul></div></section>
      <section className="band"><div className="wrap grid gap-12 md:grid-cols-2">
        <div><h2 className="h-md">Industries that often need this</h2><ul className="mt-5 border-t border-line">{industries.filter((i) => c.industries.includes(i.slug)).map((i) => <li key={i.id} className="border-b border-line py-4"><Link href={`/industries/${i.slug}`} className="link font-head text-lg">{i.title}</Link><p className="text-slate">{i.summary}</p></li>)}</ul></div>
        <div><h2 className="h-md">Also in Velora One</h2><ul className="mt-5 border-t border-line">{all.filter((p) => p.slug !== x.slug).map((p) => <li key={p.id} className="border-b border-line py-4"><Link href={`/solutions/velora-one/${p.slug}`} className="link font-head text-lg">{p.navTitle}</Link><p className="text-slate">{p.summary}</p></li>)}</ul></div>
      </div></section>
      {c.faqs.length > 0 && <Split title="Questions about this solution" className="bg-mist"><FaqList items={c.faqs} /></Split>}
      <CtaBand title="Talk it through with us" text="Describe your situation. We will suggest a sensible first step." href={quote} cta="Request a consultation" second={{ href: "/solutions/velora-one", cta: "See all of Velora One" }} />
    </>
  );
}
