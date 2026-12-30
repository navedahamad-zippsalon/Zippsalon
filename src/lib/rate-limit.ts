import "server-only";
import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { headers } from "next/headers";
import { db, schema as s } from "@/db";

export async function clientKey() {
  const h = await headers();
  const ip = (process.env.VERCEL ? h.get("x-vercel-forwarded-for") : null) ?? // only Vercel sets this one, elsewhere a visitor could fake it
     h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",").at(-1)?.trim() ?? "local";
  return createHash("sha256").update(`${process.env.APP_SECRET ?? ""}:${ip}`).digest("hex").slice(0, 32); // the IP itself is never stored
}
/** Counts one hit and returns false once the limit for the window is passed. */
export async function allow(key: string, limit: number, minutes: number) {
  const now = new Date().toISOString(), reset = new Date(Date.now() + minutes * 60_000).toISOString();
  const [row] = await db().insert(s.rateLimits).values({ key, count: 1, resetAt: reset }).onConflictDoUpdate({
    target: s.rateLimits.key,
    set: { count: sql`case when ${s.rateLimits.resetAt} < ${now}::timestamptz then 1 else ${s.rateLimits.count} + 1 end`, resetAt: sql`case when ${s.rateLimits.resetAt} < ${now}::timestamptz then ${reset}::timestamptz else ${s.rateLimits.resetAt} end` },
  }).returning();
  return row.count <= limit;
}
