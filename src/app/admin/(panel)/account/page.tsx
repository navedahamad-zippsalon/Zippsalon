import { changePassword } from "@/app/actions/admin";
import { ActionForm } from "@/components/admin";
import { requireUser } from "@/lib/auth";
export default async function Account() {
  const u = await requireUser(undefined, { allowPasswordChange: true });
  return <><h1 className="h-lg text-navy">{u.mustChangePassword ? "Choose your own password" : "Change password"}</h1><p className="mt-2 text-slate">{u.mustChangePassword ? "You signed in with a temporary password. Replace it to continue." : "Other devices will be signed out."}</p>
    <ActionForm action={changePassword} submit="Change password" className="mt-6 max-w-lg rounded-md bg-white p-6"><input type="hidden" name="username" autoComplete="username" value={u.email} readOnly />{[["current", "Current password", "current-password"], ["next", "New password", "new-password"], ["again", "New password again", "new-password"]].map(([n, l, a]) => <div key={n} className="mb-4"><label htmlFor={n} className="mb-1.5 block font-semibold">{l}</label><input id={n} name={n} type="password" autoComplete={a} className="input" />{n === "next" && <p className="mt-1 text-sm text-slate">At least 12 characters, mixing letters with numbers or symbols.</p>}</div>)}</ActionForm></>;
}
