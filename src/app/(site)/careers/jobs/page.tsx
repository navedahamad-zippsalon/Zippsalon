import { VeloraForm } from "@/components/form";
import { Openings } from "@/components/blocks";
import { PageHero } from "@/components/ui";
import { getForm } from "@/lib/forms";
import { getOpenJobs } from "@/lib/queries";
import { seo } from "@/lib/seo";
export const generateMetadata = () => seo("/careers/jobs", "Open positions", "Current job openings and internships at Velora in Noida. Apply online or send a general application.");
export default async function Jobs({ searchParams }: { searchParams: Promise<{ department?: string }> }) {
  const depts = [...new Set((await getOpenJobs()).map((j) => j.department))], q = (await searchParams).department, picked = depts.find((d) => d === q);
  return (
    <>
      <PageHero path="/careers/jobs" title="Open positions" intro="Every role listed here is open for applications today." compact />
      <section className="py-14"><div className="wrap">
        <h2 className="sr-only">Vacancies by department</h2>
        {depts.length > 1 && <form className="mb-10 flex max-w-md items-end gap-3"><div className="grow"><label htmlFor="department" className="mb-1.5 block font-semibold">Department</label><select id="department" name="department" defaultValue={picked ?? ""} className="input"><option value="">All departments</option>{depts.map((d) => <option key={d}>{d}</option>)}</select></div><button className="btn btn-line">Show</button></form>}
        <Openings filter={picked} />
      </div></section>
      <section id="general" className="bg-mist py-14 lg:py-20"><div className="wrap grid gap-10 lg:grid-cols-12"><div className="lg:col-span-4"><h2 className="h-md">General application</h2><p className="mt-3 text-slate">Tell us what you do well. We keep your details for a limited time and contact you if a suitable role opens.</p><p className="mt-3 text-slate">Velora never asks candidates for money.</p></div><div className="lg:col-span-8"><VeloraForm def={await getForm("job")} turnstileKey={process.env.TURNSTILE_SITE_KEY} /></div></div></section>
    </>
  );
}
