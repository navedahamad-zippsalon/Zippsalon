import { saveSettings } from "@/app/actions/admin";
import { ActionForm } from "@/components/admin";
import { db, schema as s } from "@/db";
import { requireUser } from "@/lib/auth";
import { DEFAULTS, SETTINGS } from "@/lib/settings";
export default async function SettingsPage() {
  await requireUser("settings");
  const v: Record<string, string> = { ...DEFAULTS, ...Object.fromEntries((await db().select().from(s.websiteSettings)).map((r) => [r.key, r.value])) }, all = Object.entries(SETTINGS), groups = [...new Set(all.map(([, x]) => x.group))];
  return <><h1 className="h-lg text-navy">Settings</h1><ActionForm action={saveSettings} submit="Save settings" className="mt-6 max-w-4xl">{groups.map((g) => <fieldset key={g} className="mb-5 rounded-md bg-white p-6"><legend className="float-left mb-4 w-full font-head text-xl font-bold">{g}</legend><div className="clear-both grid gap-5 md:grid-cols-2">{all.filter(([, x]) => x.group === g).map(([k, x]) => <div key={k} className={k === "address" || k === "heroTitle" || k === "heroText" ? "md:col-span-2" : ""}><label htmlFor={`f-${k}`} className="mb-1.5 block font-semibold">{x.label}</label>{k === "heroText" ? <textarea id={`f-${k}`} name={k} rows={3} maxLength={500} defaultValue={v[k]} className="input" /> : <input id={`f-${k}`} name={k} defaultValue={v[k]} className="input" aria-describedby={x.help ? `h-${k}` : undefined} />}{x.help && <p id={`h-${k}`} className="mt-1 text-sm text-slate">{x.help}</p>}</div>)}</div></fieldset>)}</ActionForm></>;
}
