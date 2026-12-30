import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getValues, Openings } from "@/components/blocks";
import { StaffNote } from "@/components/clients";
import { VeloraForm } from "@/components/form";
import { Crumbs, Steps } from "@/components/ui";
import { getForm } from "@/lib/forms";
import { getOpenJobs, getPages, getPhotos } from "@/lib/queries";
import { seo } from "@/lib/seo";

const page = async () => (await getPages()).find((p) => p.path === "/careers");
export async function generateMetadata() { const p = await page(); return p ? seo("/careers", p.title, p.description) : { title: "Page not found" }; }
const YES = ["You would rather try something small today than plan it for a month.", "You can say “I do not know yet” and then go and find out.", "You like talking to the person who will use your work.", "You finish things, including the dull last tenth."];
const NO = ["You want a fixed script for every working day.", "You prefer that somebody else makes the call.", "You need a large team around you before you begin.", "A title matters more to you than the problem."];
const HIRE = [{ title: "Apply", text: "Send the form below with your resume. You receive a reference number." }, { title: "Screening", text: "HR reads your application against the role." }, { title: "Interview", text: "Meet the people you would work with. Some roles include a short practical task." }, { title: "Decision", text: "You are told whether you have been selected." }];

export default async function Careers() {
  const p = await page();
  if (!p) notFound();
  const [values, photos, jobs] = await Promise.all([getValues(), getPhotos(), getOpenJobs()]);
  const top = photos.filter((x) => x.place === "Top").slice(0, 2), gallery = photos.filter((x) => x.place === "Gallery"), forValue = (t: string) => photos.find((x) => x.place === t);
  const stock = [...top, ...gallery, ...values.flatMap((v) => forValue(v.title) ?? [])].some((x) => x.imageUrl.startsWith("/photos/"));
  return (
    <>
      <section className="overflow-hidden bg-gold text-navy"><div className="wrap grid items-center gap-x-10 gap-y-12 py-12 lg:grid-cols-12 lg:py-20">
        <div className="lg:col-span-6 [&_nav]:text-navy"><Crumbs path="/careers" title="Careers" />
          <h1 className="mt-6 text-[clamp(2.75rem,6.4vw,5.5rem)] leading-[.98] font-extrabold tracking-[-.045em]">{p.title}</h1>
          <p className="lede mt-6">{p.description}</p>
          <div className="mt-8 flex flex-wrap gap-3"><a href="#apply" className="btn bg-navy text-white hover:bg-navy-2">Apply now</a><a href="#roles" className="btn btn-line">{jobs.length ? `See ${jobs.length} open ${jobs.length === 1 ? "role" : "roles"}` : "See open roles"}</a></div>
        </div>
        {top.length > 0 && <div className="relative lg:col-span-6 lg:h-[30rem]">
          <Image src={top[0].imageUrl} alt={top[0].title} width={1200} height={800} unoptimized priority className="w-full rotate-1 border-8 border-white object-cover shadow-[0_24px_40px_-22px_rgba(16,29,53,.6)] lg:absolute lg:top-0 lg:right-0 lg:w-[88%]" />
          {top[1] && <Image src={top[1].imageUrl} alt={top[1].title} width={800} height={533} unoptimized className="relative -mt-14 ml-2 w-3/5 -rotate-3 border-8 border-white object-cover shadow-[0_24px_40px_-22px_rgba(16,29,53,.6)] lg:absolute lg:bottom-0 lg:left-0 lg:mt-0 lg:ml-0 lg:w-[52%]" />}
        </div>}
      </div></section>

      <section className="band"><div className="wrap">
        <div className="grid gap-x-10 gap-y-4 lg:grid-cols-12"><h2 className="h-lg text-navy lg:col-span-7">Six values. They spell our name.</h2><p className="text-lg text-slate lg:col-span-4 lg:col-start-9 lg:self-end">They matter most when a decision is hard.</p></div>
        <ul className="mt-12 grid gap-x-6 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">{values.map((v) => { const ph = forValue(v.title); return (
          <li key={v.title}><div className="relative overflow-hidden bg-navy">{ph ? <Image src={ph.imageUrl} alt={ph.title} width={800} height={600} unoptimized className="aspect-4/3 w-full object-cover" /> : <div className="aspect-4/3" />}<span aria-hidden="true" className="absolute bottom-0 left-0 grid h-24 w-24 place-items-center bg-gold font-head text-7xl leading-none font-extrabold text-navy">{v.title[0]}</span></div><h3 className="mt-5 text-2xl">{v.title}</h3><p className="mt-1 text-lg text-slate">{v.text}</p></li>); })}</ul>
        {stock && <p className="mt-10 text-sm text-slate">Some pictures on this page are stock photographs.</p>}
        <div className="mt-6"><StaffNote title="Use your own pictures" href="/admin/photos" cta="Manage Career page photos">Replace the stock photographs at the top and beside each value, and add photos of your team and office to the gallery.</StaffNote></div>
      </div></section>

      {gallery.length > 0 && <section className="pb-[clamp(4rem,8vw,7.5rem)]"><div className="wrap"><h2 className="h-lg text-navy">Life at Velora</h2>
        <ul className="mt-10 gap-5 sm:columns-2 lg:columns-3">{gallery.map((g) => <li key={g.id} className="mb-5 break-inside-avoid"><figure><Image src={g.imageUrl} alt={g.title} width={800} height={600} unoptimized className="h-auto w-full" />{g.caption && <figcaption className="mt-2 text-slate">{g.caption}</figcaption>}</figure></li>)}</ul></div></section>}

      <section className="on-dark band bg-navy text-white"><div className="wrap">
        <h2 className="h-lg max-w-3xl">Working at a startup is not for everyone. Is it for you?</h2>
        <div className="mt-12 grid gap-x-16 gap-y-12 md:grid-cols-2">{[["You will probably love it if", YES, "border-gold"], ["You will probably not if", NO, "border-white/35"]].map(([t, l, c]) => <div key={t as string}><h3 className={`border-t-4 pt-5 text-2xl ${c}`}>{t as string}</h3><ul className="mt-4">{(l as string[]).map((x) => <li key={x} className="border-b border-white/15 py-4 text-lg text-[#dbe4f5]">{x}</li>)}</ul></div>)}</div>
        <p className="mt-10 flex flex-wrap gap-x-8 gap-y-3"><Link href="/culture" className="link">Read about our culture</Link><Link href="/careers/internships" className="link">Internships for students</Link></p>
      </div></section>

      <section id="roles" className="band scroll-mt-18"><div className="wrap grid gap-x-10 gap-y-8 lg:grid-cols-12"><div className="lg:col-span-4"><h2 className="h-lg text-navy">Open roles</h2><p className="mt-4 max-w-md text-slate">Every role listed here is open today. Nothing that fits? Send a general application.</p></div><div className="lg:col-span-7 lg:col-start-6"><Openings general="#apply" />
        <div className="mt-8"><StaffNote title="Post a job" href="/admin/jobs" cta="Manage job openings">Three sample jobs are saved as drafts. Edit one, set its status to Open, and it appears here with its own page.</StaffNote></div></div></div></section>

      <section className="band bg-mist"><div className="wrap"><h2 className="h-lg text-navy">How we hire</h2><div className="mt-12"><Steps items={HIRE} /></div><p className="mt-10"><Link href="/careers/recruitment-process" className="link">How to prepare</Link></p></div></section>

      <section id="apply" className="band scroll-mt-18"><div className="wrap grid gap-10 lg:grid-cols-12"><div className="lg:col-span-4"><h2 className="h-lg text-navy">Apply here</h2><p className="mt-4 text-slate">It takes about three minutes. Keep your resume ready as a PDF or Word file.</p><p className="mt-6 border-l-4 border-gold pl-4 font-medium">Velora never asks candidates for money, at any stage.</p></div><div className="lg:col-span-8"><VeloraForm def={await getForm("job")} turnstileKey={process.env.TURNSTILE_SITE_KEY} /></div></div></section>
    </>
  );
}
