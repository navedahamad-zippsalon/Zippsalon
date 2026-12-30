import { desc, ilike, or } from "drizzle-orm";
import Link from "next/link";
import { db, schema as s } from "@/db";
import { requireUser } from "@/lib/auth";
export default async function Logs({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  await requireUser("logs");
  const sp = await searchParams, q = String(sp.q ?? "").slice(0, 80), page = Math.max(1, parseInt(sp.page ?? "1") || 1), like = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
  const rows = await db().select().from(s.activityLogs).where(q ? or(ilike(s.activityLogs.summary, like), ilike(s.activityLogs.actor, like)) : undefined).orderBy(desc(s.activityLogs.createdAt)).limit(51).offset((page - 1) * 50);
  return <><h1 className="h-lg text-navy">Activity logs</h1><p className="mt-2 text-slate">Who did what, and when. Entries cannot be edited here.</p><form className="mt-6 flex items-end gap-3"><label><span className="mb-1 block text-sm font-semibold">Search</span><input name="q" type="search" defaultValue={q} className="input" /></label><button className="btn btn-line">Show</button></form>
    <div className="mt-6 overflow-x-auto rounded-md bg-white" tabIndex={0} role="region" aria-label="Activity"><table className="w-full text-left"><thead><tr className="border-b border-line text-sm text-slate">{["When", "Who", "What"].map((h) => <th scope="col" key={h} className="px-5 py-3 font-semibold">{h}</th>)}</tr></thead><tbody>{rows.slice(0, 50).map((r) => <tr key={r.id} className="border-b border-line last:border-0"><td className="px-5 py-3 whitespace-nowrap">{new Date(r.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })}</td><td className="px-5 py-3">{r.actor}</td><td className="px-5 py-3">{r.summary}</td></tr>)}</tbody></table>{!rows.length && <p className="p-5 text-slate">Nothing matches.</p>}</div>
    <nav aria-label="Pages" className="mt-4 flex gap-5">{page > 1 && <Link className="link" href={`?${new URLSearchParams({ q, page: String(page - 1) })}`}>Newer</Link>}{rows.length > 50 && <Link className="link" href={`?${new URLSearchParams({ q, page: String(page + 1) })}`}>Older</Link>}</nav></>;
}
