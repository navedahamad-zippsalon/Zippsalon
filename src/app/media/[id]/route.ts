import { eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { getFile } from "@/lib/storage";
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response("Not found", { status: 404 });
  const [m] = await db().select().from(s.mediaAssets).where(eq(s.mediaAssets.id, id));
  if (!m) return new Response("Not found", { status: 404 });
  try { return new Response(await getFile(m.key), { headers: { "Content-Type": m.mime, "Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" } }); } catch { return new Response("Not found", { status: 404 }); }
}
