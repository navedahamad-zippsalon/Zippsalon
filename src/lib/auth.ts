import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { db, schema as s } from "@/db";
import type { Permission } from "./permissions";

const COOKIE = "velora_session", HOURS = 12;
const sha = (t: string) => createHash("sha256").update(t).digest("hex");
export type CurrentUser = { id: string; name: string; email: string; role: string; roleKey: string; mustChangePassword: boolean; can: (p: Permission) => boolean };

export async function startSession(userId: string) {
  const token = randomBytes(32).toString("base64url"), expires = new Date(Date.now() + HOURS * 3600_000);
  await db().insert(s.sessions).values({ tokenHash: sha(token), userId, expiresAt: expires.toISOString() });
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", expires });
}
export async function endSession() {
  const jar = await cookies(), token = jar.get(COOKIE)?.value;
  if (token) await db().delete(s.sessions).where(eq(s.sessions.tokenHash, sha(token)));
  jar.delete(COOKIE);
}
export const currentUser = cache(async (): Promise<CurrentUser | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const [row] = await db().select({ id: s.users.id, name: s.users.name, email: s.users.email, mustChangePassword: s.users.mustChangePassword, roleId: s.roles.id, role: s.roles.name, roleKey: s.roles.key })
    .from(s.sessions).innerJoin(s.users, eq(s.users.id, s.sessions.userId)).innerJoin(s.roles, eq(s.roles.id, s.users.roleId))
    .where(and(eq(s.sessions.tokenHash, sha(token)), gt(s.sessions.expiresAt, new Date().toISOString()), eq(s.users.active, true)));
  if (!row) return null;
  const perms = await db().select({ key: s.permissions.key }).from(s.rolePermissions).innerJoin(s.permissions, eq(s.permissions.id, s.rolePermissions.permissionId)).where(eq(s.rolePermissions.roleId, row.roleId));
  const set = new Set(perms.map((p) => p.key));
  return { ...row, can: (p) => set.has(p) };
});
/** For pages and actions. Without a permission it only requires a signed-in user. */
export async function requireUser(permission?: Permission, opts: { allowPasswordChange?: boolean } = {}) {
  const user = await currentUser();
  if (!user) redirect("/admin/login");
  if (user.mustChangePassword && !opts.allowPasswordChange) redirect("/admin/account");
  if (permission && !user.can(permission)) redirect("/admin?denied=1");
  return user;
}
