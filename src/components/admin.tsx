"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { startTransition, useActionState, useState, type ReactNode } from "react";
import type { AdminState } from "@/app/actions/admin";
import { BLOCK_NAMES, BLOCKS } from "@/lib/shapes";

export function SideNav({ groups }: { groups: [string, [string, string, number][]][] }) {
  const path = usePathname(), [open, setOpen] = useState(false);
  const list = (
    <div className="space-y-6">
      <Link href="/admin" onClick={() => setOpen(false)} aria-current={path === "/admin" ? "page" : undefined} className="block rounded-md px-3 py-2 font-semibold hover:bg-white/10 aria-[current]:bg-blue">Overview</Link>
      {groups.map(([g, items]) => <div key={g}><p className="px-3 pb-1 text-sm text-[#9fb0cf]">{g}</p><ul>{items.map(([k, l, n]) => { const on = path === `/admin/${k}` || path.startsWith(`/admin/${k}/`); return <li key={k}><Link href={`/admin/${k}`} onClick={() => setOpen(false)} aria-current={on ? "page" : undefined} className="flex items-center justify-between rounded-md px-3 py-2 hover:bg-white/10 aria-[current]:bg-blue aria-[current]:font-semibold">{l}{n > 0 && <span className="rounded-full bg-gold px-2 text-sm font-bold text-navy" title={`${n} new`}>{n}<span className="sr-only"> new</span></span>}</Link></li>; })}</ul></div>)}
    </div>
  );
  return (
    <>
      <button className="btn btn-ghost min-h-11! w-full lg:hidden" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Close menu" : "Menu"}</button>
      <nav aria-label="Admin" className={`mt-4 lg:mt-8 lg:block ${open ? "" : "hidden"}`}>{list}</nav>
    </>
  );
}
type Act = (s: AdminState, fd: FormData) => Promise<AdminState>;
/** Wraps a server action, keeps what was typed and shows the result. */
export function ActionForm({ action, children, submit, className = "" }: { action: Act; children: ReactNode; submit: string; className?: string }) {
  const [state, run, busy] = useActionState(action, {});
  return (
    <form action={run} className={className} noValidate onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); startTransition(() => run(fd)); }}>
      {state.fields && <ul className="mb-5 list-disc rounded-md border border-[#e9a19b] bg-[#fff3f1] py-3 pr-4 pl-9 text-[#8f1d14]">{Object.entries(state.fields).map(([k, v]) => <li key={k}><a href={`#f-${k}`} className="underline">{v}</a></li>)}</ul>}
      {children}
      <div className="mt-6 flex flex-wrap items-center gap-4"><button className="btn btn-blue min-h-11! py-2!" disabled={busy}>{busy ? "Working…" : submit}</button><p role="status" className={`font-medium ${state.error ? "text-[#b42318]" : "text-[#126b3a]"}`}>{state.error ?? state.ok}</p></div>
    </form>
  );
}
export function Confirm({ action, label, question, yes }: { action: () => Promise<void>; label: string; question: string; yes: string }) {
  const [ask, setAsk] = useState(false);
  if (!ask) return <button type="button" className="min-h-11 rounded-md px-3 font-semibold text-[#b42318] underline underline-offset-4 hover:bg-[#fff3f1]" onClick={() => setAsk(true)}>{label}</button>;
  return <form action={action} className="rounded-md border border-[#e9a19b] bg-[#fff3f1] p-4"><p className="mb-3">{question}</p><div className="flex gap-3"><button className="btn min-h-11! bg-[#b42318] py-2! text-white hover:bg-[#8f1d14]">{yes}</button><button type="button" className="btn btn-line min-h-11! py-2!" onClick={() => setAsk(false)}>Keep it</button></div></form>;
}
export function ImagePicker({ name, value, media }: { name: string; value: string; media: { id: string; filename: string; alt: string }[] }) {
  const [v, setV] = useState(value), [file, setFile] = useState(""), shown = file || v;
  // eslint-disable-next-line @next/next/no-img-element
  return <><select id={`f-${name}`} name={name} value={v} onChange={(e) => { setV(e.target.value); setFile(""); const i = document.getElementById(`f-${name}-file`) as HTMLInputElement | null; if (i) i.value = ""; }} className="input"><option value="">No image</option>{media.map((m) => <option key={m.id} value={`/media/${m.id}`}>{m.filename}</option>)}{v && !media.some((m) => v.endsWith(m.id)) && <option value={v}>Current image</option>}</select><label className="mt-3 block text-sm font-semibold">Or upload a new image<input id={`f-${name}-file`} name={`${name}__file`} type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => { const f = e.target.files?.[0]; setFile(f ? URL.createObjectURL(f) : ""); }} className="mt-1 block w-full font-normal file:mr-3 file:min-h-11 file:cursor-pointer file:rounded-md file:border file:border-line file:bg-mist file:px-4 file:font-semibold" /></label><p className="mt-1 text-sm text-slate">PNG, JPG or WebP, up to 5 MB.</p>{shown && <img src={shown} alt="Selected image" className="mt-2 h-28 max-w-full rounded border border-line object-contain" />}</>;
}

/* ---------- structured content ---------- */
type J = string | J[] | { [k: string]: J };
const LABEL: Record<string, string> = { q: "Question", a: "Answer", href: "Link", cta: "Button text", ctaLabel: "Main button text", items: "Items", body: "Text (use ## for headings, - for lists)", text: "Text", note: "Small heading", approach: "Approach (in order)", industries: "Industry addresses", helps: "How Velora can help", relatedSolutions: "Related solution addresses", faqs: "Questions", url: "Image address", alt: "Image description", updated: "Last updated (YYYY-MM-DD)", topic: "FAQ topic" };
const nice = (k: string) => LABEL[k] ?? k.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase());
const LONG = ["text", "body", "overview", "intro", "problem", "a"];
const move = <T,>(l: T[], i: number, d: number) => { const n = [...l], [x] = n.splice(i, 1); n.splice(i + d, 0, x); return n; };
const Tools = ({ i, n, set, what }: { i: number; n: number; set: (f: "up" | "down" | "del") => void; what: string }) => (
  <span className="flex shrink-0 gap-1">{([["up", "Move up", i > 0, "M8 13V3M4 7l4-4 4 4"], ["down", "Move down", i < n - 1, "M8 3v10M4 9l4 4 4-4"], ["del", "Remove", true, "M3 3l10 10M13 3L3 13"]] as const).map(([k, l, ok, d]) => <button key={k} type="button" disabled={!ok} aria-label={`${l}: ${what}`} title={l} onClick={() => set(k)} className="grid size-9 place-items-center rounded hover:bg-mist disabled:opacity-25"><svg viewBox="0 0 16 16" className="size-4" aria-hidden="true"><path d={d} fill="none" stroke="currentColor" strokeWidth="2" /></svg></button>)}</span>
);
const apply = <T,>(l: T[], i: number, f: "up" | "down" | "del") => (f === "del" ? l.filter((_, j) => j !== i) : move(l, i, f === "up" ? -1 : 1));
function Node({ k, t, v, set }: { k: string; t: J; v: J; set: (v: J) => void }) {
  if (typeof t === "string") return <label className="block"><span className="mb-1 block text-sm font-semibold">{nice(k)}</span>{LONG.includes(k) ? <textarea className="input" rows={k === "body" ? 14 : 3} value={v as string} onChange={(e) => set(e.target.value)} /> : <input className="input" value={v as string} onChange={(e) => set(e.target.value)} />}</label>;
  if (Array.isArray(t)) {
    const list = v as J[], p = t[0];
    return (
      <fieldset className="border-t border-line pt-4"><legend className="pr-3 font-head text-lg font-bold">{nice(k)}</legend>
        <ul className="space-y-3">{list.map((x, i) => <li key={i} className="flex items-start gap-2"><div className="min-w-0 grow">{typeof p === "string" ? <input aria-label={`${nice(k)} ${i + 1}`} className="input" value={x as string} onChange={(e) => set(list.map((y, j) => (j === i ? e.target.value : y)))} /> : <div className="grid gap-3 rounded-md border border-line p-4 md:grid-cols-2">{Object.keys(p).map((q) => <Node key={q} k={q} t={(p as Record<string, J>)[q]} v={(x as Record<string, J>)[q] ?? ""} set={(nv) => set(list.map((y, j) => (j === i ? { ...(y as object), [q]: nv } : y)))} />)}</div>}</div><Tools i={i} n={list.length} what={`${nice(k)} ${i + 1}`} set={(f) => set(apply(list, i, f))} /></li>)}</ul>
        <button type="button" className="mt-3 min-h-11 font-semibold text-blue underline underline-offset-4" onClick={() => set([...list, structuredClone(p)])}>Add to {nice(k).toLowerCase()}</button>
      </fieldset>
    );
  }
  return <div className="space-y-5">{Object.keys(t).filter((q) => !["type", "form", "name"].includes(q)).map((q) => <Node key={q} k={q} t={t[q]} v={(v as Record<string, J>)[q] ?? (Array.isArray(t[q]) ? [] : "")} set={(nv) => set({ ...(v as object), [q]: nv })} />)}</div>;
}
export function ShapeEditor({ name, template, value }: { name: string; template: J | "blocks"; value: J }) {
  const [v, set] = useState<J>(value), [add, setAdd] = useState("text");
  const hidden = <input type="hidden" name={name} value={JSON.stringify(v)} />;
  if (template !== "blocks") return <div className="space-y-6">{hidden}<Node k={name} t={template} v={v} set={set} /></div>;
  const list = v as Record<string, J>[];
  return (
    <div>{hidden}
      <ol className="space-y-3">{list.map((b, i) => { const label = BLOCK_NAMES[b.type as keyof typeof BLOCK_NAMES] ?? (b.type === "legal" ? "Policy text" : b.type === "form" ? `Form: ${b.form}` : `Automatic section: ${b.name}`); return (
        <li key={i} className="rounded-md border border-line bg-white"><details><summary className="flex items-center justify-between gap-4 px-4 py-2"><span className="min-w-0 truncate"><strong>{label}</strong> <span className="text-slate">{String(b.title || b.text || "").slice(0, 70)}</span></span><Tools i={i} n={list.length} what={label} set={(f) => set(apply(list, i, f))} /></summary><div className="border-t border-line p-4"><Node k="" t={BLOCKS[b.type as keyof typeof BLOCKS] as J} v={b} set={(nv) => set(list.map((x, j) => (j === i ? (nv as Record<string, J>) : x)))} /></div></details></li>); })}</ol>
      <div className="mt-4 flex max-w-md items-end gap-3"><label className="grow"><span className="mb-1 block text-sm font-semibold">Add a section</span><select className="input" value={add} onChange={(e) => setAdd(e.target.value)}>{Object.entries(BLOCK_NAMES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label><button type="button" className="btn btn-line" onClick={() => set([...list, structuredClone(BLOCKS[add as keyof typeof BLOCKS]) as Record<string, J>])}>Add</button></div>
    </div>
  );
}
