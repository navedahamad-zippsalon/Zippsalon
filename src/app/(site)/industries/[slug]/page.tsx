import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CtaBand, Crumbs, Points, Split } from "@/components/ui";
import { getIndustries, getSolutions } from "@/lib/queries";
import { seo } from "@/lib/seo";
type Props = { params: Promise<{ slug: string }> };
const find = async (p: Props["params"]) => { const { slug } = await p; return (await getIndustries()).find((x) => x.slug === slug); };
export async function generateMetadata({ params }: Props) { const x = await find(params); return x ? seo(`/industries/${x.slug}`, `Technology solutions for ${x.title}`, x.summary) : { title: "Page not found" }; }
export default async function IndustryPage({ params }: Props) {
  const x = await find(params);
  if (!x) notFound();
  const c = x.content, [solutions, all] = await Promise.all([getSolutions(), getIndustries()]), start = x.solutionSlugs.flatMap((k) => solutions.find((q) => q.slug === k) ?? []);
  return (
    <>
      <section className="bg-mist"><div className="wrap grid items-center gap-x-10 gap-y-8 py-12 lg:grid-cols-12 lg:py-20">
        <div className={x.imageUrl ? "lg:col-span-6" : "lg:col-span-9"}><Crumbs path={`/industries/${x.slug}`} title={x.title} /><h1 className="h-xl mt-6 text-navy">{x.title}</h1><p className="lede mt-5 text-slate">{x.summary}</p><div className="mt-8 flex flex-wrap gap-3"><Link href="/contact-us" className="btn btn-blue">Talk to Our Experts</Link><Link href="/request-demo" className="btn btn-line">Request a demo</Link></div></div>
        {x.imageUrl && <Image src={x.imageUrl} alt="" width={1000} height={667} unoptimized priority className="aspect-3/2 w-full rounded-md object-cover lg:col-span-6" />}
      </div></section>
      {c.intro && <section className="band"><div className="wrap"><h2 className="sr-only">Overview</h2><p className="max-w-[36em] font-head text-[clamp(1.35rem,2.2vw,1.95rem)] leading-snug font-semibold tracking-tight">{c.intro}</p></div></section>}
      {c.challenges.length > 0 && <Split title="Where it usually gets stuck" className="bg-mist"><Points items={c.challenges} /></Split>}
      {c.helps.length > 0 && <Split title="How Velora can help"><Points items={c.helps} /></Split>}
      <section className="on-dark band bg-navy text-white"><div className="wrap grid gap-10 lg:grid-cols-12"><h2 className="h-lg lg:col-span-4">What to look for first</h2><ul className="grid gap-x-10 gap-y-6 sm:grid-cols-2 lg:col-span-7 lg:col-start-6">{x.needs.map((b) => <li key={b} className="border-t-4 border-gold pt-4 font-head text-xl leading-snug font-bold">{b}</li>)}</ul></div></section>
      <section className="band"><div className="wrap grid gap-12 md:grid-cols-2">
        <div><h2 className="h-md">Solutions to start with</h2><ul className="mt-5 border-t border-line">{start.map((k) => <li key={k.id} className="border-b border-line py-4"><Link href={`/solutions/velora-one/${k.slug}`} className="link font-head text-lg">{k.navTitle}</Link><p className="text-slate">{k.summary}</p></li>)}</ul></div>
        <div><h2 className="h-md">Other industries</h2><ul className="mt-5 grid border-t border-line pt-2 sm:grid-cols-2 sm:gap-x-6">{all.filter((o) => o.slug !== x.slug).map((o) => <li key={o.id}><Link href={`/industries/${o.slug}`} className="block py-2 hover:text-blue hover:underline">{o.title}</Link></li>)}</ul></div>
      </div></section>
      <CtaBand title="Tell us about your working day" text="Describe one process that wastes time. We will suggest a sensible first step." href="/contact-us" cta="Talk to Our Experts" second={{ href: "/solutions/velora-one", cta: "Explore Velora One" }} />
    </>
  );
}
