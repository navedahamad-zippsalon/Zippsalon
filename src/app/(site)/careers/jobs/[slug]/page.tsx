import Link from "next/link";
import { notFound } from "next/navigation";
import { VeloraForm } from "@/components/form";
import { PageHero } from "@/components/ui";
import { getForm } from "@/lib/forms";
import { Markdown } from "@/lib/markdown";
import { fmtDate, getOpenJobs, getSettings } from "@/lib/queries";
import { jsonLd, seo } from "@/lib/seo";
type Props = { params: Promise<{ slug: string }> };
const find = async (p: Props["params"]) => { const { slug } = await p; return (await getOpenJobs()).find((x) => x.slug === slug); };
export async function generateMetadata({ params }: Props) { const x = await find(params); return x ? seo(`/careers/jobs/${x.slug}`, `${x.title}, ${x.location}`, x.summary) : { title: "Position closed" }; }
export default async function Job({ params }: Props) {
  const j = await find(params);
  if (!j) notFound();
  const s = await getSettings();
  const facts = [["Department", j.department], ["Location", j.location], ["Type", j.employmentType], ["Experience", j.experience], ["Posted", fmtDate(j.postedAt)], ...(j.closesAt ? [["Apply by", fmtDate(j.closesAt)]] : [])];
  const type = { "Full-time": "FULL_TIME", "Part-time": "PART_TIME", Contract: "CONTRACTOR", Internship: "INTERN" }[j.employmentType];
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd({ "@context": "https://schema.org", "@type": "JobPosting", title: j.title, description: `${j.summary}\n\n${j.description}`, datePosted: j.postedAt, ...(j.closesAt ? { validThrough: j.closesAt } : {}), employmentType: type, hiringOrganization: { "@type": "Organization", name: s.legalName }, jobLocation: { "@type": "Place", address: { "@type": "PostalAddress", addressLocality: j.location, addressCountry: "IN" } } })} />
      <PageHero path={`/careers/jobs/${j.slug}`} title={j.title} intro={j.summary} compact><a href="#apply" className="btn btn-blue">Apply for this position</a></PageHero>
      <section className="py-14 lg:py-20"><div className="wrap grid gap-10 lg:grid-cols-12"><dl className="grid grid-cols-2 content-start gap-x-6 gap-y-5 lg:col-span-4 lg:grid-cols-1">{facts.map(([a, b]) => <div key={a}><dt className="text-sm text-slate">{a}</dt><dd className="font-semibold">{b}</dd></div>)}</dl><div className="prose lg:col-span-8"><Markdown text={j.description} /></div></div></section>
      <section id="apply" className="bg-mist py-14 lg:py-20"><div className="wrap grid gap-10 lg:grid-cols-12"><div className="lg:col-span-4"><h2 className="h-md">Apply for {j.title}</h2><p className="mt-3 text-slate">You will receive a reference number after applying. Velora never asks candidates for money.</p><Link href="/careers/recruitment-process" className="link mt-3 inline-block">What happens next</Link></div><div className="lg:col-span-8"><VeloraForm def={await getForm("job", j.slug)} jobSlug={j.slug} turnstileKey={process.env.TURNSTILE_SITE_KEY} /></div></div></section>
    </>
  );
}
