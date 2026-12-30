import { count, desc, eq, gte } from "drizzle-orm";
import Link from "next/link";
import { db, schema as s } from "@/db";
import { MODULES, OPEN_STATUS } from "@/lib/admin-config";
import { requireUser } from "@/lib/auth";
import { fmtDate, getSettings } from "@/lib/queries";
type Row = Record<string, string>;
export default async function Overview({ searchParams }: { searchParams: Promise<{ denied?: string; saved?: string }> }) {
  const u = await requireUser(), q = await searchParams, set = await getSettings();
  const boxes = await Promise.all(Object.entries(MODULES).filter(([, m]) => m.kind === "inbox" && u.can(m.perm)).map(async ([key, m]) => {
    const cols = m.table as never as Record<string, typeof m.table.id>;
    const [by, [{ n: month }], latest] = await Promise.all([db().select({ status: cols.status, n: count() }).from(m.table).groupBy(cols.status), db().select({ n: count() }).from(m.table).where(gte(cols.createdAt, new Date(Date.now() - 30 * 864e5).toISOString())), db().select().from(m.table).orderBy(desc(cols.createdAt)).limit(4)]);
    return { key, title: m.title, waiting: by.filter((b) => OPEN_STATUS.includes(String(b.status))).reduce((a, b) => a + b.n, 0), total: by.reduce((a, b) => a + b.n, 0), month, latest: latest as Row[] };
  }));
  const content = await Promise.all((["jobs", "products", "solutions", "blog", "news", "resources", "clients", "techpartners", "photos"] as const).filter((k) => u.can(MODULES[k].perm)).map(async (k) => { const m = MODULES[k]; const [{ n }] = await db().select({ n: count() }).from(m.table).where(k === "jobs" ? eq(s.jobOpenings.status, "Open") : m.kind === "content" ? m.where : undefined); return [k, k === "jobs" ? "Open jobs" : m.title, n] as const; }));
  const todo: [string, string, string][] = u.can("settings") ? ([[!set.notifySales, "Add an address for sales notifications", "New enquiries are saved, but nobody is told about them.", "settings"], [!process.env.SMTP_URL, "Connect email", "Set SMTP_URL and MAIL_FROM on the server. Until then messages wait in the email outbox.", "outbox"], [!set.email && !set.phone, "Add a public email or phone number", "The contact page currently shows only the address and form.", "settings"], [!set.privacyContact, "Name a privacy contact", "The privacy policy needs a person or role who answers questions.", "settings"]] as const).filter(([x]) => x).map(([, a, b, c]) => [a, b, `/admin/${c}`]) : [];
  return (
    <>
      <h1 className="h-lg text-navy">Welcome, {u.name}</h1>
      {q.denied && <p role="alert" className="mt-4 rounded-md border border-gold bg-[#fff8e8] px-4 py-3">Your role does not include that page. Ask a Super Admin if you need it.</p>}
      {q.saved && <p role="status" className="mt-4 font-medium text-[#126b3a]">Your password has been changed. Other devices were signed out.</p>}
      {boxes.length > 0 && <section className="mt-8 grid gap-4 md:grid-cols-2 2xl:grid-cols-3">{boxes.map((b) => (
        <div key={b.key} className="rounded-md bg-white p-6"><h2 className="text-lg"><Link href={`/admin/${b.key}`} className="hover:text-blue hover:underline">{b.title}</Link></h2>
          <p className="mt-2"><strong className="font-head text-4xl">{b.waiting}</strong> <span className="text-slate">waiting</span></p><p className="text-sm text-slate">{b.month} received in 30 days, {b.total} in total</p>
          <ul className="mt-4 border-t border-line">{b.latest.map((r) => <li key={r.id}><Link href={`/admin/${b.key}/${r.id}`} className="flex justify-between gap-4 border-b border-line py-2.5 hover:text-blue"><span className="truncate">{r.company || r.name}</span><span className="shrink-0 text-sm text-slate">{r.status}</span></Link></li>)}{!b.latest.length && <li className="py-3 text-slate">Nothing received yet.</li>}</ul></div>))}</section>}
      {content.length > 0 && <section className="mt-4 rounded-md bg-white p-6"><h2 className="text-lg">On the website</h2><dl className="mt-3 flex flex-wrap gap-x-12 gap-y-4">{content.map(([k, t, n]) => <div key={k} className="flex flex-col-reverse"><dt><Link href={`/admin/${k}`} className="link">{t}</Link></dt><dd className="font-head text-2xl font-bold">{n}</dd></div>)}</dl></section>}
      {todo.length > 0 && <section className="mt-4 rounded-md bg-white p-6"><h2 className="text-lg">Before you launch</h2><ul className="mt-2">{todo.map(([a, b, h]) => <li key={a} className="border-b border-line py-3 last:border-0"><Link href={h} className="link">{a}</Link><p className="text-slate">{b}</p></li>)}</ul></section>}
      <p className="mt-6 text-sm text-slate">Today is {fmtDate(new Date().toISOString())}.</p>
    </>
  );
}
