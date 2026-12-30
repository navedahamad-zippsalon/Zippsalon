import { and, asc, desc, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { convertToLead, deleteContent, emailPerson, erasePerson, saveContent, updateItem } from "@/app/actions/admin";
import { ActionForm, Confirm, ImagePicker, ShapeEditor } from "@/components/admin";
import { show, Status } from "@/components/admin-bits";
import { db, schema as s } from "@/db";
import { MODULES, type AdminField, type ContentModule, type InboxModule } from "@/lib/admin-config";
import { requireUser, type CurrentUser } from "@/lib/auth";
import { fmtDate } from "@/lib/queries";
import { SHAPES } from "@/lib/shapes";
type Row = Record<string, unknown>;
type Props = { params: Promise<{ module: string; id: string }>; searchParams: Promise<{ saved?: string }> };
export default async function Item({ params, searchParams }: Props) {
  const { module: key, id } = await params, m = Object.hasOwn(MODULES, key) ? MODULES[key] : null;
  if (!m) notFound();
  const u = await requireUser(m.perm), isNew = id === "new" && m.kind === "content" && m.create;
  if (!isNew && !/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [row] = isNew ? [{} as Row] : ((await db().select().from(m.table).where(and(eq(m.table.id, id), m.kind === "content" ? m.where : undefined))) as Row[]);
  if (!row) notFound();
  const saved = (await searchParams).saved, name = String(row.title || row.name || row.question || row.path || "");
  const view = m.kind === "content" && !isNew ? m.view?.(row) : null;
  return (
    <>
      <Link href={`/admin/${key}`} className="link">Back to {m.title.toLowerCase()}</Link>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-4"><h1 className="h-lg text-navy">{isNew ? `New ${m.one.toLowerCase()}` : name}</h1>{m.kind === "inbox" ? <Status v={String(row.status)} /> : view && <a href={view} target="_blank" className="link">View on website<span className="sr-only"> (new tab)</span></a>}</div>
      {saved && <p role="status" className={`mt-4 font-medium ${saved === "files" ? "text-[#b42318]" : "text-[#126b3a]"}`}>{saved === "erased" ? "All records for this person have been erased." : saved === "files" ? "The records were erased, but at least one resume file could not be deleted. Check the server log." : "Saved."}</p>}
      {m.kind === "content" ? <ContentForm k={key} m={m} id={isNew ? null : id} row={row} /> : <Inbox k={key} m={m} id={id} row={row} u={u} />}
    </>
  );
}
async function ContentForm({ k, m, id, row }: { k: string; m: ContentModule; id: string | null; row: Row }) {
  const has = (t: string, n?: string) => m.fields.some((f) => f.type === t || f.name === n);
  const [media, cats, sols] = await Promise.all([has("image") ? db().select({ id: s.mediaAssets.id, filename: s.mediaAssets.filename, alt: s.mediaAssets.alt }).from(s.mediaAssets).orderBy(desc(s.mediaAssets.createdAt)) : [], has("-", "categoryId") ? db().select().from(s.blogCategories).orderBy(asc(s.blogCategories.sort)) : [], has("-", "relatedSolution") ? db().select({ slug: s.solutions.slug, title: s.solutions.navTitle }).from(s.solutions).orderBy(asc(s.solutions.sort)) : []]);
  const control = (f: AdminField) => {
    const v = row[f.name], c = { id: `f-${f.name}`, name: f.name, className: "input", "aria-describedby": f.help ? `h-${f.name}` : undefined };
    if (f.type === "shape") return <ShapeEditor name={f.name} template={(f.shape === "blocks" ? "blocks" : SHAPES[f.shape!]) as never} value={(v ?? (f.shape === "blocks" || f.shape === "screenshots" ? [] : Object.fromEntries(Object.entries(SHAPES[f.shape!]).map(([a, b]) => [a, Array.isArray(b) ? [] : ""])))) as never} />;
    if (f.type === "image") return <ImagePicker key={String(v ?? "")} name={f.name} value={String(v ?? "")} media={media} />;
    if (f.type === "textarea") return <textarea {...c} rows={3} defaultValue={String(v ?? "")} />;
    if (f.type === "lines") return <textarea {...c} rows={4} defaultValue={((v as string[]) ?? []).join("\n")} />;
    if (f.type === "markdown") return <textarea {...c} rows={20} defaultValue={String(v ?? "")} />;
    if (f.type === "number") return <input {...c} type="number" defaultValue={Number(v ?? 0)} />;
    if (f.type === "color") return <input {...c} type="color" className="input h-12 p-1" defaultValue={String(v ?? "#2563eb")} />;
    if (f.type === "date") return <input {...c} type="date" defaultValue={v ? (String(v).length === 10 ? String(v) : new Date(String(v)).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })) : f.required ? new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) : ""} />;
    if (f.type === "select") { const o: [string, string][] = f.name === "categoryId" ? cats.map((x) => [x.id, x.name]) : f.name === "relatedSolution" ? sols.map((x) => [x.slug, x.title]) : f.options!.map((x) => (Array.isArray(x) ? x : [x, x]) as [string, string]); return <select {...c} defaultValue={String(v ?? (f.required ? o[0]?.[0] : ""))}>{!f.required && <option value="">None</option>}{o.map(([a, b]) => <option key={a} value={a}>{b}</option>)}</select>; }
    return <input {...c} defaultValue={String(v ?? "")} />;
  };
  return (
    <>
      <ActionForm action={saveContent.bind(null, k, id)} submit={id ? "Save changes" : `Create ${m.one === "SEO entry" ? m.one : m.one.toLowerCase()}`} className="mt-6 max-w-5xl rounded-md bg-white p-6 lg:p-8">
        <div className="grid gap-5 md:grid-cols-2">{m.fields.map((f) => <div key={f.name} className={f.half ? "" : "md:col-span-2"}>
          {f.type === "checkbox" ? <label className="flex min-h-11 cursor-pointer items-center gap-3 font-semibold"><input type="checkbox" id={`f-${f.name}`} name={f.name} defaultChecked={Boolean(row[f.name] ?? (!id && f.name === "published" && !["team", "stories", "clients", "techpartners", "photos"].includes(k)))} className="size-5 accent-blue" />{f.label}</label>
            : f.type === "shape" ? <div id={`f-${f.name}`} role="group" aria-label={f.label} className="border-t-4 border-blue pt-4"><h2 className="mb-3 text-xl">{f.label}</h2>{control(f)}</div>
            : <><label htmlFor={`f-${f.name}`} className="mb-1.5 block font-semibold">{f.label}{!f.required && <span className="font-normal text-slate"> (optional)</span>}</label>{control(f)}</>}
          {f.help && <p id={`h-${f.name}`} className="mt-1 text-sm text-slate">{f.help}</p>}{f.type === "markdown" && <p className="mt-1 text-sm text-slate">Use ## for a heading, - for a list, **bold** and [link text](/address).</p>}
        </div>)}</div>
      </ActionForm>
      {id && m.remove && <div className="mt-6 max-w-5xl"><Confirm action={deleteContent.bind(null, k, id)} label={`Delete this ${m.one.toLowerCase()}`} question="This removes it from the website and cannot be undone." yes="Delete" /></div>}
    </>
  );
}
async function Inbox({ k, m, id, row, u }: { k: string; m: InboxModule; id: string; row: Row; u: CurrentUser }) {
  const [team, history] = await Promise.all([k === "leads" ? db().select({ id: s.users.id, name: s.users.name }).from(s.users).innerJoin(s.roles, eq(s.roles.id, s.users.roleId)).innerJoin(s.rolePermissions, eq(s.rolePermissions.roleId, s.roles.id)).innerJoin(s.permissions, eq(s.permissions.id, s.rolePermissions.permissionId)).where(and(eq(s.permissions.key, "leads"), eq(s.users.active, true))) : [], db().select().from(s.activityLogs).where(eq(s.activityLogs.entityId, id)).orderBy(desc(s.activityLogs.createdAt)).limit(20)]);
  const cur = String(row.status), options = m.flow ? [cur, ...m.flow[cur]] : m.statuses, details = Object.entries((row.details as Record<string, string>) ?? {}), nice = (x: string) => x.replace(/([A-Z])/g, " $1").toLowerCase().replace(/^./, (c) => c.toUpperCase());
  const erased = row.email === "erased", link = String(row.linkedin ?? "");
  return (
    <div className="mt-6 grid items-start gap-5 xl:grid-cols-[1.5fr_1fr]">
      <div className="space-y-5">
        <section className="rounded-md bg-white p-6 lg:p-8"><h2 className="text-xl">Details</h2><p className="mt-1 text-sm text-slate">{String(row.ref)}, received {fmtDate(String(row.createdAt))}. Consent recorded.</p>
          <dl className="mt-4">{[...m.details.map(([a, b]) => [b, show(a, row[a])]), ...details.map(([a, b]) => [nice(a), b])].filter(([, v]) => v).map(([l, v]) => <div key={l} className="grid gap-x-6 border-t border-line py-3 sm:grid-cols-[10rem_1fr]"><dt className="text-slate">{l}</dt><dd className="break-words whitespace-pre-wrap">{l === "LinkedIn" && /^https?:\/\//.test(link) ? <a className="link" href={link} rel="noopener noreferrer nofollow" target="_blank">{link}</a> : v}</dd></div>)}</dl>
          {k === "applications" && <a href={`/admin/files/${id}`} className="btn btn-blue mt-5">Download resume</a>}
        </section>
        {!erased && <section className="rounded-md bg-white p-6 lg:p-8"><h2 className="mb-4 text-xl">Email {String(row.name)}</h2><ActionForm action={emailPerson.bind(null, k, id)} submit="Send email"><label htmlFor="subject" className="mb-1.5 block font-semibold">Subject</label><input id="subject" name="subject" className="input" defaultValue={k === "applications" ? `Your application for ${row.position} (${row.ref})` : `Your request ${row.ref}`} maxLength={200} /><label htmlFor="body" className="mt-4 mb-1.5 block font-semibold">Message</label><textarea id="body" name="body" rows={7} className="input" maxLength={10000} defaultValue={`Hello ${row.name},\n\n`} /></ActionForm></section>}
      </div>
      <div className="space-y-5">
        <section className="rounded-md bg-white p-6"><h2 className="mb-4 text-xl">Progress</h2>
          <ActionForm action={updateItem.bind(null, k, id)} submit="Save"><label htmlFor="status" className="mb-1.5 block font-semibold">Status</label><select key={cur} id="status" name="status" defaultValue={cur} className="input">{options.map((o) => <option key={o}>{o}</option>)}</select>
            {k === "partners" && cur === "Under Review" && <p className="mt-1.5 text-sm text-slate">Approving or rejecting emails the applicant.</p>}
            {k === "leads" && <><label htmlFor="assignedTo" className="mt-4 mb-1.5 block font-semibold">Owner</label><select id="assignedTo" name="assignedTo" defaultValue={String(row.assignedTo ?? "")} className="input"><option value="">Nobody yet</option>{team.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></>}
            <label htmlFor="notes" className="mt-4 mb-1.5 block font-semibold">Internal notes</label><textarea id="notes" name="notes" rows={5} className="input" defaultValue={String(row.notes ?? "")} /></ActionForm>
        </section>
        {k === "enquiries" && u.can("leads") && <form action={convertToLead.bind(null, id)} className="rounded-md bg-white p-6"><h2 className="text-xl">Sales opportunity?</h2><p className="mt-1 mb-4 text-slate">Copy this enquiry to leads and mark it resolved here.</p><button className="btn btn-line">Convert to lead</button></form>}
        {k === "privacy" && !erased && row.requestType === "Delete my data" && <section className="rounded-md bg-white p-6"><h2 className="text-xl">Erase this person’s data</h2><p className="mt-1 mb-3 text-slate">Deletes every enquiry, lead, partner record, job application and resume linked to {String(row.email)}. Confirm identity first, and check whether the law requires you to keep anything.</p><Confirm action={erasePerson.bind(null, id)} label="Erase all records" question={`Everything held for ${row.email} will be permanently deleted. This cannot be undone.`} yes="Erase permanently" /></section>}
        <section className="rounded-md bg-white p-6"><h2 className="text-xl">History</h2>{history.length ? <ul className="mt-3 text-sm">{history.map((h) => <li key={h.id} className="border-t border-line py-2.5">{h.summary}<br /><span className="text-slate">{h.actor}, {fmtDate(h.createdAt)}</span></li>)}</ul> : <p className="mt-2 text-slate">No changes yet.</p>}</section>
      </div>
    </div>
  );
}
