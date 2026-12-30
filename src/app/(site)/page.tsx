import Image from "next/image";
import Link from "next/link";
import { IndustryGrid, SolutionGrid } from "@/components/blocks";
import { Clients, TechPartners } from "@/components/clients";
import { RibbonCorner } from "@/components/strands";
import { CtaBand, PostRow } from "@/components/ui";
import { getPosts, getSettings, getSolutions } from "@/lib/queries";
import { jsonLd, seo, siteUrl } from "@/lib/seo";

export async function generateMetadata() {
  const s = await getSettings();
  return seo("/", `${s.brandName} | Technology, Cloud & Digital Transformation Solutions`, `${s.brandName} empowers businesses across India and the Middle East with CRM, HRMS, cloud infrastructure, AI automation and digital transformation solutions.`);
}
const PILLARS = [
  ["Technology", "Systems planned to share information, on infrastructure somebody is responsible for.", "/photos/home-servers.webp", "object-[70%_50%]"],
  ["Trust", "Scope, price and responsibilities in writing before any work begins.", "/photos/home-meeting.webp", "object-[62%_50%]"],
  ["Transformation", "One improvement at a time, while your business keeps running.", "/photos/industry-manufacturing.webp", "object-[55%_50%]"],
];
/** One example that shows how the five solutions hand work to each other. The key is the solution's address. */
const STORY = [
  ["crm", "A customer asks for a price", "The enquiry is saved with a name, a source and an owner."],
  ["hrms", "The right person picks it up", "It goes to someone on shift, not to someone on leave."],
  ["ai-automation", "The discount is approved", "The request finds the manager by itself. A person decides."],
  ["cloud", "The quote opens anywhere", "Files are available to those allowed to see them."],
  ["digital-transformation", "Next month is faster", "You see where enquiries waited, and fix that step."],
];
const WHY = [["Business-first technology approach", "We study the process before we suggest a product."], ["Integrated technology ecosystem", "Solutions are planned to share information, so nobody types it twice."], ["Strategic technology partnerships", "We bring in specialists when they are the better answer."], ["Scalable solutions", "Start with one team and extend when it proves useful."], ["Dedicated business support", "You always know who is responsible and what comes next."], ["Innovation and continuous improvement", "We review what we delivered and suggest what to improve."]];

export default async function Home() {
  const [s, solutions, posts] = await Promise.all([getSettings(), getSolutions(), getPosts()]);
  const news = ["blog", "insight", "news"].flatMap((t) => posts.filter((p) => p.type === t).slice(0, 1));
  const story = STORY.flatMap(([slug, title, text]) => { const x = solutions.find((q) => q.slug === slug); return x ? [{ slug, title, text, name: x.navTitle }] : []; });
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd({ "@context": "https://schema.org", "@type": "WebSite", name: s.brandName, url: siteUrl(), potentialAction: { "@type": "SearchAction", target: `${siteUrl()}/search?q={search_term_string}`, "query-input": "required name=search_term_string" } })} />
      <section className="on-dark relative isolate flex flex-col overflow-hidden bg-navy text-white lg:min-h-[calc(100svh-4.5rem)] lg:max-h-[60rem]">
        <Image src="/photos/home-towers.webp" alt="" fill unoptimized priority className="-z-10 object-cover object-[60%_50%]" />
        <div className="absolute inset-0 -z-10 bg-navy/75 lg:bg-transparent lg:bg-linear-to-r lg:from-navy lg:from-25% lg:via-navy/80 lg:to-navy/10" />
        <RibbonCorner className="absolute -right-[15vw] bottom-0 2xl:right-0 -z-10 hidden h-full w-[38%] lg:block" />
        <div className="my-auto py-20 lg:py-16"><div className="wrap">
          <h1 className="max-w-[12em] font-head text-[clamp(2.6rem,6vw,5.4rem)] leading-[1.02] font-extrabold tracking-[-.04em]">{s.heroTitle}</h1>
          <p className="lede mt-7 max-w-[32em] text-[#e3ebfb]">{s.heroText}</p>
          <div className="mt-9 flex flex-wrap items-center gap-3"><Link href="/solutions/velora-one" className="btn btn-gold">Explore Our Solutions</Link><Link href="/contact-us" className="btn btn-ghost">Talk to Our Experts</Link></div>
          {s.heroNote && <p className="mt-6 font-medium text-[#e3ebfb]">{s.heroNote}</p>}</div>
        </div>
        <nav aria-label="Solutions" className="border-t border-white/20 bg-navy/85"><ul className="wrap grid sm:grid-cols-2 lg:grid-cols-5">{solutions.map((x) => <li key={x.id} className="border-white/15 max-lg:border-b lg:border-r lg:first:border-l"><Link href={`/solutions/velora-one/${x.slug}`} className="flex min-h-14 items-center font-head font-bold hover:bg-white/10 hover:text-gold lg:min-h-18 lg:justify-center lg:px-3 lg:text-center">{x.navTitle}</Link></li>)}</ul></nav>
      </section>

      <section className="on-dark bg-navy text-white"><h2 className="sr-only">Technology. Trust. Transformation.</h2>
        <ul className="grid lg:grid-cols-3">{PILLARS.map(([t, d, src, pos]) => (
          <li key={t} className="relative isolate flex min-h-[22rem] flex-col justify-end overflow-hidden lg:min-h-[36rem]">
            <Image src={src} alt="" fill unoptimized className={`-z-10 object-cover ${pos}`} /><div className="absolute inset-0 -z-10 bg-linear-to-t from-navy from-15% via-navy/65 via-45% to-navy/5" />
            <div className="p-7 lg:p-10"><h3 className="text-[clamp(2.2rem,3.6vw,3.4rem)] leading-none tracking-[-.035em]">{t}.</h3><p className="mt-4 max-w-[24em] text-lg text-[#e3ebfb]">{d}</p>
              {t === "Trust" && s.companiesCount && <p className="mt-4 font-head text-2xl font-extrabold text-gold">{s.companiesCount} companies worked with</p>}</div>
          </li>))}</ul>
      </section>

      <div className="pt-[clamp(3.5rem,6vw,6rem)]"><Clients /></div>
      <TechPartners home />

      <section className="pb-[clamp(4rem,8vw,7.5rem)] [section+&]:pt-[clamp(4rem,8vw,7.5rem)]"><div className="wrap">
        <h2 className="h-lg max-w-3xl text-navy">One Ecosystem. Multiple Technology Solutions.</h2>
        <p className="lede mt-4 mb-10 text-slate">Velora One brings together essential business technology solutions under one unified service portfolio, helping organizations modernize operations, improve efficiency and scale with confidence.</p>
        <SolutionGrid cta={{ title: "Five solutions, one plan", text: "See how they work together and where most businesses begin.", href: "/solutions/velora-one", label: "Discover Velora One" }} />
      </div></section>

      <section className="on-dark band bg-blue-deep text-white"><div className="wrap">
        <h2 className="max-w-[14em] font-head text-[clamp(2.2rem,5vw,4.2rem)] leading-[1.04] font-extrabold tracking-[-.04em]">Follow one enquiry through your business.</h2>
        <p className="lede mt-5 text-[#dfe8ff]">An example of how the five solutions pass work to each other.</p>
        <ol className="mt-14 grid gap-y-10 border-l-4 border-gold pl-7 lg:grid-cols-5 lg:gap-x-6 lg:border-t-4 lg:border-l-0 lg:pl-0">{story.map((x) => (
          <li key={x.slug} className="relative flex flex-col lg:pt-9"><span aria-hidden="true" className="absolute top-1 -left-[2.55rem] size-5 rounded-full border-4 border-gold bg-blue-deep lg:-top-3 lg:left-0" />
            <h3 className="text-[1.4rem] leading-tight">{x.title}</h3><p className="mt-3 text-[#dfe8ff]">{x.text}</p><p className="mt-auto pt-4"><Link href={`/solutions/velora-one/${x.slug}`} className="link">{x.name}</Link></p></li>))}</ol>
      </div></section>

      <section className="band bg-mist"><div className="wrap">
        <div className="mb-10 flex flex-wrap items-end justify-between gap-4"><div><h2 className="h-lg text-navy">Industries we serve</h2><p className="lede mt-3 text-slate">Choose yours to see what usually matters and where to begin.</p></div><Link href="/industries" className="link">See all industries</Link></div>
        <IndustryGrid />
      </div></section>

      <section className="on-dark bg-navy text-white lg:grid lg:grid-cols-12">
        <Image src="/photos/value-empathy.webp" alt="" width={1000} height={666} unoptimized className="aspect-3/2 w-full object-cover lg:col-span-5 lg:aspect-auto lg:h-full" />
        <div className="wrap py-[clamp(3.5rem,7vw,6.5rem)] lg:col-span-7 lg:mx-0 lg:max-w-[52rem] lg:pl-16">
          <h2 className="h-lg max-w-2xl">Why choose Velora</h2>
          <dl className="mt-10 grid gap-x-10 gap-y-8 sm:grid-cols-2">{WHY.map(([t, d]) => <div key={t}><dt className="font-head text-xl leading-snug font-bold">{t}</dt><dd className="mt-2 text-[#cbd6ea]">{d}</dd></div>)}</dl>
          <p className="mt-10"><Link href="/why-velora" className="link">How we work with customers</Link></p>
        </div>
      </section>

      {news.length > 0 && <section className="wrap band"><div className="mb-8 flex flex-wrap items-end justify-between gap-4"><h2 className="h-lg text-navy">Insights and resources</h2><Link href="/resources" className="link">Visit the knowledge centre</Link></div>{news.map((p) => <PostRow key={p.id} p={p} />)}</section>}

      <section className="on-dark relative isolate overflow-hidden bg-black text-white">
        <Image src="/photos/home-city-lights.webp" alt="" fill unoptimized className="-z-10 object-cover" /><div className="absolute inset-0 -z-10 bg-linear-to-r from-black/90 via-black/65 to-black/30" />
        <div className="wrap py-[clamp(5rem,10vw,9rem)]">
          <h2 className="max-w-[11em] font-head text-[clamp(2.4rem,5.4vw,4.8rem)] leading-[1.02] font-extrabold tracking-[-.04em]">Connecting Businesses Across Markets.</h2>
          <p className="lede mt-6 max-w-[34em] text-[#eee6d6]">From our office in Noida we work with businesses in India and the Middle East.</p>
          <dl className="mt-12 grid max-w-3xl gap-x-12 gap-y-6 border-t border-white/30 pt-6 sm:grid-cols-2"><div><dt className="text-[#d9cfbb]">Registered company</dt><dd className="mt-1 font-head text-lg font-bold">{s.legalName}</dd></div><div><dt className="text-[#d9cfbb]">Office</dt><dd className="mt-1">{s.address}</dd></div></dl>
          <p className="mt-10"><Link href="/about-us/our-presence" className="link">How we work across borders</Link></p>
        </div>
      </section>

      <section className="bg-gold text-navy"><div className="wrap grid items-center gap-x-10 gap-y-10 py-[clamp(3.5rem,6vw,6rem)] lg:grid-cols-12">
        <div className="lg:col-span-5"><h2 className="h-lg">Build it with us.</h2><p className="mt-4 text-lg">See our six values, the roles that are open and how we hire. You can apply on the same page.</p><p className="mt-7"><Link href="/careers" className="btn bg-navy text-white hover:bg-navy-2">See careers at Velora</Link></p></div>
        <Image src="/photos/team-planning.webp" alt="" width={1600} height={1067} unoptimized className="aspect-2/1 w-full rounded-md object-cover object-[50%_35%] lg:col-span-7" />
      </div></section>

      <CtaBand title="Let’s Transform Your Business Together." text="Tell us what is slowing your business down." href="/contact-us" cta="Schedule a Consultation" second={{ href: "/partners/become-a-partner", cta: "Become a Partner" }} />
    </>
  );
}
