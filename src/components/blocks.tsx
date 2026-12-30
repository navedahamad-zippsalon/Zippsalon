import Image from "next/image";
import Link from "next/link";
import type { Block, Item } from "@/content/types";
import { getForm } from "@/lib/forms";
import type { FormKey } from "@/lib/form-defs";
import { Markdown } from "@/lib/markdown";
import { fmtDate, getFaqs, getIndustries, getOpenJobs, getPages, getProducts, getSettings, getSolutions, getStories, getTeam } from "@/lib/queries";
import { allRoutes } from "@/lib/seo";
import type { Settings } from "@/lib/settings";
import { TechPartners } from "./clients";
import { VeloraForm } from "./form";
import { Glyph, ProductArt } from "./strands";
import { CtaBand, Empty, FaqList, LinkRows, Points, Split, Steps } from "./ui";

export const fill = (t: string, s: Settings) => t.replace(/\{(\w+)\}/g, (m, k) => (k === "legal" ? s.legalName : k === "brand" ? s.brandName : k === "privacyContact" ? (s.privacyContact ? `Privacy contact: ${s.privacyContact}.` : "") : k in s ? s[k as keyof Settings] : m)).trim();

export async function Blocks({ blocks, preset }: { blocks: Block[]; preset?: Record<string, string> }) {
  const s = await getSettings();
  return blocks.map((b, i) => <BlockView key={i} b={b} s={s} preset={preset} mist={i % 2 === 1 && b.type !== "links"} />);
}
async function BlockView({ b, s, mist, preset }: { b: Block; s: Settings; mist: boolean; preset?: Record<string, string> }) {
  const bg = mist ? "bg-mist" : "";
  switch (b.type) {
    case "text": return <Split title={b.title} className={bg}><div className="prose lg:text-lg"><Markdown text={fill(b.body, s)} /></div></Split>;
    case "points": return <Split title={b.title} intro={b.intro} className={bg}><Points items={b.items.map((x) => ({ ...x, text: fill(x.text, s) }))} /></Split>;
    case "values": return <ValuesSection title={b.title} intro={b.intro} items={b.items} bg={bg} />;
    case "steps": return <section className={`band ${bg}`}><div className="wrap"><h2 className="h-lg max-w-3xl text-navy">{b.title}</h2>{b.intro && <p className="lede mt-4 text-slate">{b.intro}</p>}<div className="mt-12"><Steps items={b.items} /></div></div></section>;
    case "statement": return <section className="on-dark bg-navy text-white [&+&>div]:pt-0"><div className="wrap grid gap-6 py-16 lg:grid-cols-12 lg:py-24">{b.note && <h2 className="font-head text-xl font-bold text-gold lg:col-span-3 lg:pt-2">{b.note}</h2>}<p className="font-head text-[clamp(1.5rem,2.9vw,2.5rem)] leading-tight font-semibold tracking-tight text-balance lg:col-span-9">{b.text}</p></div></section>;
    case "links": return <Split title={b.title}><LinkRows items={b.items} /></Split>;
    case "faqs": { const list = (await getFaqs()).filter((f) => f.topic === b.topic); return list.length ? <Split title={b.title} className={bg}><FaqList items={list.map((f) => ({ q: f.question, a: f.answer }))} /></Split> : null; }
    case "notice": return <section className="py-12"><div className="wrap"><div className="flex flex-col gap-4 rounded-md border border-gold bg-[#fff8e8] p-6 md:flex-row md:items-center md:justify-between md:p-8"><div><h2 className="text-xl">{b.title}</h2><p className="mt-1 max-w-[65ch]">{b.text}</p></div><Link href={b.href} className="link shrink-0">{b.cta}</Link></div></div></section>;
    case "legal": return <section className="py-14 lg:py-20"><div className="wrap grid gap-10 lg:grid-cols-12"><p className="text-slate lg:col-span-3">Last updated<br /><time dateTime={b.updated} className="font-semibold text-ink">{fmtDate(b.updated)}</time></p><div className="prose lg:col-span-8"><Markdown text={fill(b.body, s)} /></div></div></section>;
    case "form": return <section className="py-14 lg:py-20"><div className="wrap grid gap-10 lg:grid-cols-12"><div className="lg:col-span-4"><h2 className="h-md">{b.title}</h2><p className="mt-3 text-slate">{b.text}</p></div><div className="lg:col-span-8"><VeloraForm def={await getForm(b.form as FormKey)} preset={preset} turnstileKey={process.env.TURNSTILE_SITE_KEY} /></div></div></section>;
    case "cta": return <CtaBand title={b.title} text={b.text} href={b.href} cta={b.cta} />;
    case "dynamic": return <Dynamic b={b} s={s} bg={bg} />;
  }
}
async function Dynamic({ b, s, bg }: { b: Extract<Block, { type: "dynamic" }>; s: Settings; bg: string }) {
  if (b.name === "solutions") return <section className="py-14 lg:py-20"><div className="wrap"><h2 className="sr-only">The solutions in Velora One</h2><SolutionGrid cta={{ title: "Not sure which one?", text: "Describe the problem. We will help you find the right place to begin.", href: "/contact-us", label: "Talk to Our Experts" }} /></div></section>;
  if (b.name === "industries") return <section className="py-14 lg:py-20"><div className="wrap"><h2 className="sr-only">All industries</h2><IndustryGrid /></div></section>;
  if (b.name === "technology-partners") return <TechPartners title={b.title} text={b.text} />;
  if (b.name === "products") return <section className="py-14 lg:py-20"><div className="wrap"><h2 className="sr-only">Our ventures</h2><ProductPanels /></div></section>;
  if (b.name === "values") return <ValuesSection title={b.title} intro={b.text} items={await getValues()} bg={bg} />;
  if (b.name === "openings") return <Split title={b.title} intro={b.text} className={bg}><Openings /></Split>;
  if (b.name === "ecosystem") {
    const so = await getSolutions();
    return <section className={`band ${bg}`}><div className="wrap"><h2 className="h-lg text-navy">{b.title}</h2><p className="lede mt-3 text-slate">{b.text}</p><ul className="mt-10 grid border-t-4 border-blue sm:grid-cols-2 sm:gap-x-8 lg:grid-cols-3">{so.map((x) => <li key={x.id} className="border-b border-line"><Link href={`/solutions/velora-one/${x.slug}`} className="block py-4 font-head text-lg font-semibold hover:text-blue hover:underline">{x.navTitle}</Link></li>)}</ul></div></section>;
  }
  if (b.name === "offices") return <section className="bg-mist py-14"><div className="wrap grid gap-8 md:grid-cols-3"><h2 className="h-md">{b.title}</h2><address className="not-italic"><strong className="block">{s.legalName}</strong>{s.address}<br /><a className="link" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(s.address)}`} rel="noopener noreferrer" target="_blank">Open in Google Maps<span className="sr-only"> (new tab)</span></a></address><ul className="space-y-2">{s.email && <li><a className="link" href={`mailto:${s.email}`}>{s.email}</a></li>}{s.phone && <li><a className="link" href={`tel:${s.phone.replace(/[^\d+]/g, "")}`}>{s.phone}</a></li>}<li><Link className="link" href="/support">Get customer support</Link></li><li><Link className="link" href="/partners/contact">Ask the partner team</Link></li></ul></div></section>;
  if (b.name === "leadership") {
    const team = await getTeam();
    return <section className="band"><div className="wrap"><h2 className="h-lg text-navy">{b.title}</h2><p className="lede mt-3 text-slate">{b.text}</p><div className="mt-10">{team.length ? <ul className="grid gap-10 sm:grid-cols-2 lg:grid-cols-3">{team.map((m) => <li key={m.id}>{m.photoUrl ? <Image src={m.photoUrl} alt={m.name} width={480} height={560} unoptimized className="aspect-6/7 w-full rounded-md object-cover" /> : <span aria-hidden="true" className="grid aspect-6/7 w-full place-items-center rounded-md bg-navy font-head text-6xl font-bold text-gold">{m.name.split(" ").map((x) => x[0]).slice(0, 2).join("")}</span>}<h3 className="mt-4 text-xl">{m.name}</h3><p className="font-medium text-gold-ink">{m.role}</p><p className="mt-2 text-slate">{m.bio}</p>{/^https:\/\//.test(m.linkedin) && <a href={m.linkedin} className="link mt-2 inline-block" rel="noopener noreferrer">LinkedIn<span className="sr-only"> profile of {m.name}</span></a>}</li>)}</ul> : <Empty title="Profiles are being prepared" text="We introduce our leaders here once each profile has been reviewed and approved by the person it describes."><Link href="/contact-us" className="link">Contact the leadership team</Link></Empty>}</div></div></section>;
  }
  if (b.name === "stories") {
    const st = (await getStories()).filter((x) => x.kind === "employee");
    return <section className={`band ${bg}`}><div className="wrap"><h2 className="h-lg text-navy">{b.title}</h2>{b.text && <p className="lede mt-3 text-slate">{b.text}</p>}<div className="mt-10">{st.length ? <div className="grid gap-10 md:grid-cols-2">{st.map((x) => <figure key={x.id} className="border-t-4 border-gold pt-6"><blockquote className="font-head text-2xl leading-snug font-semibold">{x.quote}</blockquote><figcaption className="mt-5 flex items-center gap-3">{x.photoUrl && <Image src={x.photoUrl} alt="" width={56} height={56} unoptimized className="size-14 rounded-full object-cover" />}<span><strong>{x.name}</strong><br /><span className="text-slate">{x.role}</span></span></figcaption></figure>)}</div> : <Empty title="The first stories are on their way" text="Colleagues are choosing what they would like to share. Until then, the best way to learn about working here is to ask us."><Link href="/careers/jobs" className="link">See open positions</Link><Link href="/contact-us" className="link">Ask a question</Link></Empty>}</div></div></section>;
  }
  const routes = await allRoutes(), groups = [...new Set(routes.map((r) => r.group))];
  return <section className="py-14 lg:py-20"><div className="wrap gap-10 sm:columns-2 lg:columns-3">{groups.map((g) => <div key={g} className="mb-10 break-inside-avoid"><h2 className="border-b border-line pb-2 text-xl">{g}</h2><ul className="pt-2">{routes.filter((r) => r.group === g).map((r) => <li key={r.path}><Link href={r.path} className="block py-1.5 hover:text-blue hover:underline">{r.path === "/" ? "Home" : r.title}</Link></li>)}</ul></div>)}</div></section>;
}
/** The values are kept once, on the "Our values" page, and reused everywhere else. */
export async function getValues(): Promise<Item[]> {
  const b = (await getPages()).find((p) => p.path === "/culture/values")?.blocks.find((x) => x.type === "values");
  return b?.type === "values" ? b.items : [];
}
const ValuesSection = ({ title, intro, items, bg }: { title: string; intro: string; items: Item[]; bg: string }) => <section className={`band ${bg}`}><div className="wrap"><h2 className="h-lg text-navy">{title}</h2>{intro && <p className="lede mt-3 text-slate">{intro}</p>}<ValuesWord items={items} /></div></section>;
const TONES = ["#1b4cc4", "#2563eb", "#3f7bf2", "#b67c14", "#a36c0f", "#8a5a08"];
/** Reads across as V E L O R A, blue to gold like the ribbon in the logo. */
export const ValuesWord = ({ items }: { items: Item[] }) => (
  <ul className="mt-10 grid gap-x-6 md:grid-cols-3 md:gap-y-12 lg:grid-cols-6">{items.map((x, i) => <li key={x.title} className="flex gap-5 border-b border-line py-5 md:block md:border-0 md:py-0">
    <span aria-hidden="true" className="w-16 shrink-0 font-head text-7xl leading-[.85] font-extrabold tracking-tighter md:block md:w-auto md:text-8xl lg:text-[clamp(6rem,10.5vw,9.5rem)]" style={{ color: TONES[i % TONES.length] }}>{x.title[0]}</span>
    <div className="md:mt-5"><h3 className="text-xl">{x.title}</h3><p className="mt-1 text-slate">{x.text}</p></div></li>)}</ul>
);
type GridCta = { title: string; text: string; href: string; label: string };
export async function SolutionGrid({ cta }: { cta?: GridCta }) {
  const list = await getSolutions();
  return <ul className="grid border-t border-line sm:grid-cols-2 lg:grid-cols-3">{list.map((x) => <li key={x.slug} className="group relative border-b border-line py-8 sm:odd:pr-8 sm:even:border-l sm:even:pl-8 lg:border-l lg:px-8! lg:nth-[3n+1]:border-l-0 lg:nth-[3n+1]:pl-0!"><Glyph name={x.glyph} className="h-12 w-20" /><h3 className="mt-6 text-[1.4rem]"><Link href={`/solutions/velora-one/${x.slug}`} className="after:absolute after:inset-0 group-hover:text-blue">{x.navTitle}</Link></h3><p className="mt-2 text-slate">{x.summary}</p></li>)}
    {cta && <li className="on-dark flex flex-col items-start bg-blue-deep p-8 text-white sm:border-b sm:border-line"><h3 className="text-[1.4rem]">{cta.title}</h3><p className="mt-2 mb-6 text-[#e3ebff]">{cta.text}</p><Link href={cta.href} className="btn btn-gold mt-auto">{cta.label}</Link></li>}</ul>;
}
export async function IndustryGrid() {
  return <ul className="grid gap-x-5 gap-y-9 sm:grid-cols-2 lg:grid-cols-4">{(await getIndustries()).map((x) => <li key={x.id} className="group relative">{x.imageUrl && <div className="overflow-hidden rounded-md bg-navy"><Image src={x.imageUrl} alt="" width={600} height={400} unoptimized className="aspect-3/2 w-full object-cover transition-opacity group-hover:opacity-80" /></div>}<h3 className="mt-4 text-xl"><Link href={`/industries/${x.slug}`} className="after:absolute after:inset-0 group-hover:text-blue">{x.title}</Link></h3><p className="mt-1 text-slate">{x.summary}</p></li>)}</ul>;
}
/** The ventures, each in its own colour, followed by the ideas that are still being studied. */
export async function ProductPanels() {
  const list = await getProducts();
  return <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">{list.map((p) => <li key={p.slug} className="group relative flex flex-col overflow-hidden rounded-lg" style={{ background: `color-mix(in srgb, ${p.accent} 9%, white)` }}><div className="p-7 lg:p-9"><h3 className="h-md" style={{ color: `color-mix(in srgb, ${p.accent} 78%, black)` }}><Link href={`/ventures/${p.slug}`} className="after:absolute after:inset-0 group-hover:underline group-hover:decoration-2 group-hover:underline-offset-6">{p.title}</Link></h3><p className="mt-1 font-semibold">{p.category}</p><p className="mt-3">{p.summary}</p></div><ProductArt slug={p.slug} accent={p.accent} className="mt-auto h-56 w-full" /></li>)}
    <li className="rounded-lg border-2 border-dashed border-[#b9c3d5] p-7 md:col-span-2 lg:col-span-3 lg:grid lg:grid-cols-3 lg:gap-8 lg:p-9"><h3 className="h-md text-navy">Future Ventures</h3><p className="mt-2 max-w-[60ch] text-slate lg:col-span-2 lg:mt-0">New ideas start with a problem we keep seeing in one kind of business. We announce a venture when it has something useful to show.</p></li></ul>;
}
export async function Openings({ filter, general = "/careers/jobs#general" }: { filter?: string; general?: string }) {
  const all = await getOpenJobs(), jobs = filter ? all.filter((j) => j.department === filter) : all, depts = [...new Set(jobs.map((j) => j.department))];
  if (!jobs.length) return <Empty title="No open positions today" text="You can still send us your resume. We will contact you if a suitable role opens."><Link href={general} className="btn btn-blue">Send a general application</Link></Empty>;
  return <div className="space-y-10">{depts.map((d) => <div key={d}><h3 className="text-xl">{d} <span className="font-normal text-slate">({jobs.filter((j) => j.department === d).length})</span></h3><ul className="mt-3 border-t border-line">{jobs.filter((j) => j.department === d).map((j) => <li key={j.id} className="group relative grid gap-1 border-b border-line py-5 md:grid-cols-[1fr_auto] md:items-center"><div><Link href={`/careers/jobs/${j.slug}`} className="font-head text-xl font-bold after:absolute after:inset-0 group-hover:text-blue">{j.title}</Link><p className="text-slate">{j.summary}</p></div><p className="text-sm text-slate md:text-right">{j.location}<br />{j.employmentType}, {j.experience}</p></li>)}</ul></div>)}</div>;
}
