"use client";
import Link from "next/link";
import Script from "next/script";
import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { submitForm } from "@/app/actions/public";
import type { Field, FormDef, FormState } from "@/lib/form-defs";

export function VeloraForm({ def, jobSlug = null, preset = {}, turnstileKey }: { def: FormDef; jobSlug?: string | null; preset?: Record<string, string>; turnstileKey?: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(submitForm.bind(null, def.key, jobSlug), {});
  const [started, setStarted] = useState(""), form = useRef<HTMLFormElement>(null), alert = useRef<HTMLDivElement>(null);
  useEffect(() => setStarted(String(Date.now())), []);
  useEffect(() => {
    if (!state.message) return;
    const bad = form.current?.querySelector<HTMLElement>("[aria-invalid=true]");
    (bad ?? alert.current)?.focus();
  }, [state]);
  return (
    // Sent by hand so React does not clear what the visitor typed when something needs fixing.
    <form ref={form} action={action} noValidate onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); startTransition(() => action(fd)); }}>
      <div ref={alert} tabIndex={-1} role="alert">{state.message && <p className="mb-6 rounded-md border border-[#e9a19b] bg-[#fff3f1] px-4 py-3 font-medium text-[#8f1d14]">{state.message}</p>}</div>
      <p className="mb-5 text-sm text-slate">Fields marked optional can be left empty.</p>
      <div className="grid gap-x-5 gap-y-5 md:grid-cols-2">{def.fields.map((f) => <Control key={f.name} f={f} id={`${def.key}-${f.name}`} error={state.errors?.[f.name]} value={preset[f.name]} />)}</div>
      <div className="absolute -left-[9999px]" aria-hidden="true"><label>Fax<input name="company_fax" tabIndex={-1} autoComplete="off" /></label></div>
      <input type="hidden" name="started" value={started} />
      <div className="mt-6">
        <label className="flex cursor-pointer items-start gap-3"><input type="checkbox" name="consent" value="yes" required className="mt-1 size-5 shrink-0 accent-blue" aria-invalid={Boolean(state.errors?.consent)} aria-describedby={`${def.key}-consent-err`} /><span>{def.consent} <Link href="/privacy-policy" target="_blank" className="link">Privacy policy<span className="sr-only"> (opens in a new tab)</span></Link></span></label>
        <p id={`${def.key}-consent-err`} className="mt-1 pl-8 text-sm font-medium text-[#b42318]">{state.errors?.consent}</p>
      </div>
      {turnstileKey && <><Script src="https://challenges.cloudflare.com/turnstile/v0/api.js" /><div className="cf-turnstile mt-5" data-sitekey={turnstileKey} /></>}
      <button className="btn btn-blue mt-7 w-full sm:w-auto" disabled={pending} aria-disabled={pending}>{pending ? "Sending…" : def.submit}</button>
    </form>
  );
}
function Control({ f, id, error, value }: { f: Field; id: string; error?: string; value?: string }) {
  const common = { id, name: f.name, required: f.required, "aria-invalid": Boolean(error), "aria-describedby": `${id}-help ${id}-err` };
  const label = <>{f.label}{!f.required && <span className="font-normal text-slate"> (optional)</span>}</>;
  const foot = <>{f.help && <p id={`${id}-help`} className="mt-1.5 text-sm text-slate">{f.help}</p>}<p id={`${id}-err`} className="mt-1 text-sm font-medium text-[#b42318]">{error}</p></>;
  if (f.type === "checks") return (
    <fieldset className="md:col-span-2" aria-describedby={`${id}-err`}>
      <legend className="mb-2 font-semibold">{label}</legend>
      <div className="grid gap-x-5 sm:grid-cols-2">{f.options!.map((o, i) => <label key={o} className="flex min-h-11 cursor-pointer items-center gap-3"><input type="checkbox" name={f.name} value={o} aria-invalid={i === 0 && Boolean(error)} className="size-5 shrink-0 accent-blue" />{o}</label>)}</div>{foot}
    </fieldset>
  );
  return (
    <div className={f.half ? "" : "md:col-span-2"}>
      <label htmlFor={id} className="mb-1.5 block font-semibold">{label}</label>
      {f.type === "textarea" ? <textarea {...common} rows={5} maxLength={f.max} className="input" />
        : f.type === "select" ? <select {...common} defaultValue={f.options!.includes(value ?? "") ? value : ""} className="input"><option value="">Choose an option</option>{f.options!.map((o) => <option key={o}>{o}</option>)}</select>
        : f.type === "file" ? <input {...common} type="file" accept=".pdf,.doc,.docx" className="input file:mr-4 file:rounded file:border-0 file:bg-mist file:px-3 file:py-1.5 file:font-semibold" />
        : <input {...common} type={f.type} maxLength={f.max} autoComplete={f.autoComplete} defaultValue={f.defaultValue} className="input" />}
      {foot}
    </div>
  );
}
