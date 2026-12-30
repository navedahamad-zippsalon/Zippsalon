import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ProductArt } from "@/components/strands";
import { Crumbs, CtaBand, Points, Split } from "@/components/ui";
import { getProducts, getSettings, getSolutions } from "@/lib/queries";
import { jsonLd, seo, siteUrl } from "@/lib/seo";
type Props = { params: Promise<{ slug: string }> };
const find = async (p: Props["params"]) => { const { slug } = await p; return (await getProducts()).find((x) => x.slug === slug); };
export async function generateMetadata({ params }: Props) { const x = await find(params); return x ? seo(`/ventures/${x.slug}`, `${x.title}: ${x.category.toLowerCase()}`, x.summary) : { title: "Page not found" }; }
export default async function ProductPage({ params }: Props) {
  const x = await find(params);
  if (!x) notFound();
  const c = x.content, [solutions, s] = await Promise.all([getSolutions(), getSettings()]), q = `?interest=${encodeURIComponent(x.title)}`, dark = `color-mix(in srgb, ${x.accent} 78%, black)`, tint = `color-mix(in srgb, ${x.accent} 9%, white)`;
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd({ "@context": "https://schema.org", "@type": "WebPage", name: x.title, description: x.summary, url: `${siteUrl()}/ventures/${x.slug}`, about: { "@type": "Thing", name: x.title, description: x.summary }, publisher: { "@type": "Organization", name: s.brandName } })} />
      <section className="overflow-hidden" style={{ background: tint }}><div className="wrap grid items-center gap-10 py-12 lg:grid-cols-2 lg:py-20">
        <div><Crumbs path={`/ventures/${x.slug}`} title={x.title} /><h1 className="h-xl mt-6" style={{ color: dark }}>{x.title}</h1><p className="mt-3 font-head text-xl font-bold">{x.category}</p><p className="lede mt-4">{x.summary}</p>
          <div className="mt-8 flex flex-wrap gap-3"><Link href={`/request-demo${q}`} className="btn text-white hover:opacity-90" style={{ background: dark }}>{c.ctaLabel}</Link>{/^https?:\/\//.test(x.websiteUrl) && <a href={x.websiteUrl} rel="noopener" className="btn btn-line">Visit the {x.title} website</a>}</div></div>
        <ProductArt slug={x.slug} accent={x.accent} className="h-72 w-full lg:h-[26rem]" />
      </div></section>
      <Split title={`What is ${x.title}?`}><div className="prose lg:text-lg"><p>{c.intro}</p><h3>The problem it addresses</h3><p>{c.problem}</p></div></Split>
      <Split title={x.featuresVerified ? "Features" : "What it is designed to do"} intro={x.featuresVerified ? undefined : "Feature scope and availability are confirmed with you before any commitment."} className="bg-mist"><Points items={c.features} /></Split>
      <Split title="Who it is for"><Points items={c.audience} /></Split>
      <section className="band" style={{ background: tint }}><div className="wrap grid gap-10 lg:grid-cols-12"><h2 className="h-lg lg:col-span-4" style={{ color: dark }}>{x.featuresVerified ? "Benefits" : "What we want it to change"}</h2><ul className="grid gap-x-10 gap-y-6 sm:grid-cols-2 lg:col-span-7 lg:col-start-6">{c.benefits.map((b) => <li key={b} className="border-t-4 pt-4 font-head text-xl leading-snug font-bold" style={{ borderColor: x.accent }}>{b}</li>)}</ul></div></section>
      <section className="band"><div className="wrap"><h2 className="h-lg text-navy">See it in use</h2>
        {x.screenshots.length ? <ul className="mt-8 grid gap-6 md:grid-cols-2">{x.screenshots.map((i) => <li key={i.url}><Image src={i.url} alt={i.alt} width={1200} height={750} unoptimized className="w-full rounded-md border border-line" /></li>)}</ul>
          : <p className="lede mt-4 text-slate">We prefer to show you the product with your own examples. <Link href={`/request-demo${q}`} className="link">Ask for a walkthrough</Link> and tell us what you would like to see.</p>}
        <div className="mt-14 grid gap-8 border-t border-line pt-10 md:grid-cols-3">
          <div><h3 className="text-xl">Pricing</h3><p className="mt-1 text-slate">Prices depend on users and locations.</p><Link href={`/request-quote${q}`} className="link mt-2 inline-block">Ask for a quote</Link></div>
          <div><h3 className="text-xl">Support</h3><p className="mt-1 text-slate">Already using {x.title}?</p><Link href={`/support${q}`} className="link mt-2 inline-block">Get support</Link></div>
          <div><h3 className="text-xl">Related solutions</h3><ul className="mt-1">{solutions.filter((k) => c.relatedSolutions.includes(k.slug)).map((k) => <li key={k.id}><Link href={`/solutions/velora-one/${k.slug}`} className="link">{k.navTitle}</Link></li>)}</ul></div>
        </div></div></section>
      <CtaBand title={`Talk to us about ${x.title}`} text="Tell us about your business and we will confirm what is available today." href={`/request-demo${q}`} cta={c.ctaLabel} second={{ href: "/about-us/ventures", cta: "See all our ventures" }} />
    </>
  );
}
