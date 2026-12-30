import { asc } from "drizzle-orm";
import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { db, schema as s } from "@/db";
import { currentUser } from "@/lib/auth";
import { getClients, getStories, getTechPartners } from "@/lib/queries";

/** A note that only signed-in staff who may edit pages can see. Visitors get nothing. */
export async function StaffNote({ title, children, href, cta }: { title: string; children: ReactNode; href: string; cta: string }) {
  if (!(await currentUser())?.can("pages")) return null;
  return <div className="no-print rounded-md border-2 border-dashed border-gold bg-[#fff8e8] p-5 text-ink"><p className="font-semibold">{title}</p><p className="mt-1">{children} Only signed-in staff see this note.</p><Link href={href} className="link mt-2 inline-block">{cta}</Link></div>;
}
const tile = "flex h-32 w-full flex-col items-center justify-center gap-2 rounded-md border border-line bg-white px-5 text-center";
const Mark = ({ name, logo }: { name: string; logo: string }) => (logo ? <Image src={logo} alt={name} width={200} height={64} unoptimized className="h-14 w-full object-contain" /> : <span className="font-head text-xl leading-tight font-bold break-words text-navy">{name}</span>);

/** Real clients and customer quotes from the admin area. Nothing is shown until something is published. */
export async function Clients() {
  const [clients, stories] = await Promise.all([getClients(), getStories()]), quotes = stories.filter((x) => x.kind === "customer").slice(0, 4);
  const note = <StaffNote title="Client logos go here" href="/admin/clients" cta="Add client logos">Add 10 to 15 clients who agreed to be named. Visitors see “Trusted by Businesses. Driven by Partnerships.” once the first one is published.</StaffNote>;
  if (!clients.length && !quotes.length) return <div className="wrap [&:not(:empty)]:pb-16">{note}</div>;
  return (
    <section id="clients" className="wrap scroll-mt-28 pb-[clamp(4rem,8vw,7.5rem)]">
      <h2 className="h-lg max-w-3xl text-navy">Trusted by Businesses. Driven by Partnerships.</h2>
      {clients.length > 0 && <ul className="mt-10 grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-5">{clients.map((c) => {
        const mark = <Mark name={c.name} logo={c.logoUrl} />;
        return <li key={c.id}>{c.storyUrl ? <Link href={c.storyUrl} className={`${tile} hover:border-blue`}>{mark}<span className="sr-only">: read the customer story</span></Link> : c.websiteUrl ? <a href={c.websiteUrl} target="_blank" rel="noopener noreferrer" className={`${tile} hover:border-blue`}>{mark}<span className="sr-only"> (new tab)</span></a> : <div className={tile}>{mark}</div>}</li>;
      })}</ul>}
      {quotes.length > 0 && <div className="mt-12 grid gap-10 md:grid-cols-2">{quotes.map((x) => <figure key={x.id} className="border-t-4 border-gold pt-6"><blockquote className="font-head text-2xl leading-snug font-semibold">{x.quote}</blockquote><figcaption className="mt-5 flex items-center gap-3">{x.photoUrl && <Image src={x.photoUrl} alt="" width={56} height={56} unoptimized className="size-14 rounded-full object-cover" />}<span><strong>{x.name}</strong><br /><span className="text-slate">{x.role}</span></span></figcaption></figure>)}</div>}
    </section>
  );
}
/** Published technology partners. Staff also get a preview of the drafts, so they can check the section before confirming a partnership. */
export async function TechPartners({ home = false, title = "Powered by Leading Technology Partnerships.", text = "We collaborate with technology providers to deliver reliable, scalable and business-ready solutions." }: { home?: boolean; title?: string; text?: string }) {
  const live = await getTechPartners(), staff = !live.length && (await currentUser())?.can("pages");
  const list = staff ? await db().select().from(s.technologyPartners).orderBy(asc(s.technologyPartners.sort)) : live;
  if (!list.length) return null;
  return (
    <section className="band bg-mist"><div className="wrap">
      <div className="flex flex-wrap items-end justify-between gap-6"><div><h2 className="h-lg max-w-3xl text-navy">{title}</h2><p className="lede mt-3 text-slate">{text}</p></div>{home && <Link href="/partners/technology-partners" className="btn btn-line">Explore Our Partner Ecosystem</Link>}</div>
      {staff && <div className="mt-8"><StaffNote title="Preview of unpublished partners" href="/admin/techpartners" cta="Review and publish partners">Visitors cannot see this section yet. Publish each company after you confirm the partnership and the permission to use its name and logo.</StaffNote></div>}
      <ul className="mt-10 grid grid-cols-2 gap-4 lg:grid-cols-4">{list.map((p) => { const body = <><Mark name={p.name} logo={p.logoUrl} /><span className="text-sm text-slate">{p.category}</span></>; return <li key={p.id}>{p.websiteUrl ? <a href={p.websiteUrl} target="_blank" rel="noopener noreferrer" className={`${tile} hover:border-blue`}>{body}<span className="sr-only"> (new tab)</span></a> : <div className={tile}>{body}</div>}{!home && p.description && <p className="mt-3 text-slate">{p.description}</p>}</li>; })}</ul>
    </div></section>
  );
}
