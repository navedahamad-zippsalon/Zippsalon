import type { Metadata } from "next";
import { count, inArray } from "drizzle-orm";
import { logout } from "@/app/actions/admin";
import { SideNav } from "@/components/admin";
import { Brand } from "@/components/header";
import { db } from "@/db";
import { MODULES, NAV, OPEN_STATUS } from "@/lib/admin-config";
import { requireUser } from "@/lib/auth";
import { getSettings } from "@/lib/queries";
export const metadata: Metadata = { title: "Velora admin", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";
export default async function Panel({ children }: { children: React.ReactNode }) {
  const u = await requireUser(undefined, { allowPasswordChange: true }), s = await getSettings();
  const groups = u.mustChangePassword ? [] : await Promise.all(NAV.map(async ([g, items]): Promise<[string, [string, string, number][]]> => [g, await Promise.all(items.filter((i) => u.can(i[2])).map(async ([k, l]): Promise<[string, string, number]> => {
    const m = MODULES[k];
    if (m?.kind !== "inbox") return [k, l, 0];
    const [{ n }] = await db().select({ n: count() }).from(m.table).where(inArray((m.table as never as Record<string, typeof m.table.id>).status, OPEN_STATUS));
    return [k, l, n];
  }))]));
  return (
    <div className="min-h-svh bg-mist lg:grid lg:grid-cols-[17rem_1fr]">
      <a href="#main" className="sr-only z-60 rounded bg-white px-5 py-3 focus:not-sr-only focus:fixed focus:top-3 focus:left-3">Skip to content</a>
      <aside className="on-dark bg-navy p-5 text-white lg:sticky lg:top-0 lg:h-svh lg:overflow-y-auto">
        <div className="mb-4"><Brand name={s.brandName} dark /></div>
        <SideNav groups={groups.filter(([, i]) => i.length)} />
        <div className="mt-8 hidden border-t border-white/15 pt-5 text-sm lg:block"><p className="font-semibold">{u.name}</p><p className="text-[#9fb0cf]">{u.role}</p></div>
        <div className="mt-3 flex flex-wrap gap-x-5 text-sm"><a className="py-2 underline underline-offset-4" href="/admin/account">Change password</a><form action={logout}><button className="py-2 underline underline-offset-4">Sign out</button></form></div>
      </aside>
      <main id="main" tabIndex={-1} className="min-w-0 p-5 outline-none lg:p-10">{children}</main>
    </div>
  );
}
