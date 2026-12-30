import { asc, eq } from "drizzle-orm";
import { saveUser } from "@/app/actions/admin";
import { ActionForm } from "@/components/admin";
import { db, schema as s } from "@/db";
import { requireUser } from "@/lib/auth";
import { fmtDate } from "@/lib/queries";
export default async function Users({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  await requireUser("users");
  const [users, roles] = await Promise.all([db().select({ u: s.users, role: s.roles.name }).from(s.users).innerJoin(s.roles, eq(s.roles.id, s.users.roleId)).orderBy(asc(s.users.name)), db().select().from(s.roles).orderBy(asc(s.roles.createdAt), asc(s.roles.name))]);
  const fields = (id: string, u?: (typeof users)[number]["u"]) => <div className="grid gap-4 md:grid-cols-2">{([["name", "Name", "text", u?.name], ["email", "Email", "email", u?.email], ["password", u ? "New temporary password (optional)" : "Temporary password", "password", ""]] as const).map(([n, l, t, v]) => <div key={n}><label htmlFor={`${n}-${id}`} className="mb-1.5 block font-semibold">{l}</label><input id={`${n}-${id}`} name={n} type={t} defaultValue={v} autoComplete={t === "password" ? "new-password" : "off"} className="input" /></div>)}<div><label htmlFor={`role-${id}`} className="mb-1.5 block font-semibold">Role</label><select id={`role-${id}`} name="roleId" defaultValue={u?.roleId ?? ""} className="input"><option value="">Choose a role</option>{roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></div>{u && <label className="flex min-h-11 items-center gap-3 font-semibold"><input type="checkbox" name="active" defaultChecked={u.active} className="size-5 accent-blue" />Can sign in</label>}</div>;
  return (
    <><h1 className="h-lg text-navy">Users</h1><p className="mt-2 text-slate">New users must replace their temporary password when they first sign in.</p>{(await searchParams).saved && <p role="status" className="mt-4 font-medium text-[#126b3a]">Saved.</p>}
      <ul className="mt-6 space-y-3">{users.map(({ u, role }) => <li key={u.id} className="rounded-md bg-white"><details><summary className="flex flex-wrap items-center justify-between gap-3 p-5"><span><strong>{u.name}</strong><br /><span className="text-slate">{u.email}</span></span><span className="text-right">{role}<br /><span className="text-sm text-slate">{!u.active ? "Deactivated" : u.lastLoginAt ? `Last signed in ${fmtDate(u.lastLoginAt)}` : "Has not signed in"}</span></span></summary><div className="border-t border-line p-5"><ActionForm key={u.updatedAt} action={saveUser.bind(null, u.id)} submit="Save user">{fields(u.id, u)}</ActionForm></div></details></li>)}</ul>
      <section className="mt-8 max-w-4xl rounded-md bg-white p-6"><h2 className="mb-4 text-xl">Add a user</h2><ActionForm key={users.length} action={saveUser.bind(null, null)} submit="Add user">{fields("new")}</ActionForm></section>
      <section className="mt-6 max-w-4xl rounded-md bg-white p-6"><h2 className="text-xl">What each role can do</h2><dl className="mt-3">{roles.map((r) => <div key={r.id} className="grid border-t border-line py-3 sm:grid-cols-[12rem_1fr]"><dt className="font-semibold">{r.name}</dt><dd className="text-slate">{r.description}</dd></div>)}</dl></section></>
  );
}
