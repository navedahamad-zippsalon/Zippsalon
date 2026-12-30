import { eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { currentUser } from "@/lib/auth";
import { audit } from "@/lib/log";
import { getFile } from "@/lib/storage";
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await currentUser(), { id } = await params;
  if (!u || u.mustChangePassword || !u.can("applications")) return new Response("Not allowed", { status: 403 });
  const [a] = /^[0-9a-f-]{36}$/.test(id) ? await db().select().from(s.jobApplications).where(eq(s.jobApplications.id, id)) : [];
  if (!a) return new Response("Not found", { status: 404 });
  const body = await getFile(a.resumeKey).catch(() => null);
  if (!body) return new Response("The file could not be found in storage.", { status: 404 });
  await audit(u, "downloaded resume", "applications", id, `${a.ref}: resume downloaded`);
  return new Response(body, { headers: { "Content-Type": a.resumeMime, "Content-Disposition": `attachment; filename="${a.ref}.${a.resumeKey.split(".").pop()}"`, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
}
