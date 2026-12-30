import { and, asc, count, desc, eq, ilike, or } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/db";
import { MODULES } from "@/lib/admin-config";
import { requireUser } from "@/lib/auth";
import { show, Status } from "@/components/admin-bits";
const SIZE = 25;
type Props = { params: Promise<{ module: string }>; searchParams: Promise<Record<string, string | undefined>> };
export default async function List({ params, searchParams }: Props) {
  const key = (await params).module, m = Object.hasOwn(MODULES, key) ? MODULES[key] : null;
  if (!m) notFound();
  await requireUser(m.perm);
  const sp = await searchParams, q = String(sp.q ?? "").trim().slice(0, 80), status = m.kind === "inbox" && m.statuses.includes(sp.status ?? "") ? sp.status! : "", page = Math.max(1, Math.min(9999, parseInt(sp.page ?? "1") || 1));
  const cols = m.table as never as Record<string, typeof m.table.id>, like = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
  const where = and(m.kind === "content" ? m.where : undefined, q ? or(...m.search.map((c) => ilike(c, like))) : undefined, status ? eq(cols.status, status) : undefined);
  const [rows, [{ n }]] = await Promise.all([db().select().from(m.table).where(where).orderBy(m.desc ? desc(m.order) : asc(m.order)).limit(SIZE).offset((page - 1) * SIZE), db().select({ n: count() }).from(m.table).where(where)]);
  const url = (p: number) => `/admin/${key}?${new URLSearchParams({ ...(q && { q }), ...(status && { status }), page: String(p) })}`, inbox = m.kind === "inbox";
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4"><div><h1 className="h-lg text-navy">{m.title}</h1><p className="mt-2 max-w-2xl text-slate">{m.intro}</p></div>
        {m.kind === "content" ? m.create && <Link href={`/admin/${key}/new`} className="btn btn-blue">New {m.one === "SEO entry" ? m.one : m.one.toLowerCase()}</Link> : <a href={`/admin/export/${key}${status ? `?status=${encodeURIComponent(status)}` : ""}`} className="btn btn-line">Download CSV</a>}</div>
      {sp.saved && <p role="status" className="mt-4 font-medium text-[#126b3a]">{sp.saved === "deleted" ? "Deleted." : "Saved."}</p>}
      <form className="mt-6 flex flex-wrap items-end gap-3"><label><span className="mb-1 block text-sm font-semibold">Search</span><input name="q" type="search" defaultValue={q} className="input" /></label>{inbox && <label><span className="mb-1 block text-sm font-semibold">Status</span><select name="status" defaultValue={status} className="input"><option value="">All</option>{m.statuses.map((x) => <option key={x}>{x}</option>)}</select></label>}<button className="btn btn-line">Show</button></form>
      <div className="relative mt-6 overflow-x-auto rounded-md bg-white" tabIndex={0} role="region" aria-label={m.title}>
        <table className="w-full text-left"><thead><tr className="border-b border-line text-sm text-slate">{inbox && <th scope="col" className="px-5 py-3 font-semibold">Reference</th>}{m.columns.map(([, l]) => <th scope="col" key={l} className="px-5 py-3 font-semibold">{l}</th>)}{inbox && <th scope="col" className="px-5 py-3 font-semibold">Status</th>}</tr></thead>
          <tbody>{(rows as Record<string, unknown>[]).map((r) => <tr key={String(r.id)} className="border-b border-line last:border-0 hover:bg-mist">{inbox && <td className="px-5 py-3.5"><Link href={`/admin/${key}/${r.id}`} className="link whitespace-nowrap">{String(r.ref)}</Link></td>}{m.columns.map(([k], i) => <td key={k} className="max-w-sm px-5 py-3.5">{!inbox && i === 0 ? <Link href={`/admin/${key}/${r.id}`} className="link">{show(k, r[k])}</Link> : show(k, r[k])}</td>)}{inbox && <td className="px-5 py-3.5 whitespace-nowrap"><Status v={String(r.status)} /></td>}</tr>)}</tbody></table>
        {!rows.length && <p className="px-5 py-10 text-slate">{q || status ? "Nothing matches these filters." : inbox ? "Nothing received yet. New submissions from the website appear here." : "Nothing here yet."}</p>}
      </div>
      <div className="mt-4 flex items-center justify-between text-slate"><p>{n} {n === 1 ? "item" : "items"}</p><nav aria-label="Pages" className="flex gap-5">{page > 1 && <Link className="link" href={url(page - 1)}>Previous</Link>}{page * SIZE < n && <Link className="link" href={url(page + 1)}>Next</Link>}</nav></div>
    </>
  );
}
