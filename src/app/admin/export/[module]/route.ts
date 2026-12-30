import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { MODULES } from "@/lib/admin-config";
import { currentUser } from "@/lib/auth";
import { cell } from "@/lib/csv";
import { audit } from "@/lib/log";
export async function GET(req: Request, { params }: { params: Promise<{ module: string }> }) {
  const u = await currentUser(), key = (await params).module, m = Object.hasOwn(MODULES, key) ? MODULES[key] : null;
  if (!m || m.kind !== "inbox") return new Response("Not found", { status: 404 });
  if (!u || u.mustChangePassword || !u.can(m.perm)) return new Response("Not allowed", { status: 403 });
  const st = new URL(req.url).searchParams.get("status"), col = (m.table as never as Record<string, typeof m.table.id>).status;
  const rows = (await db().select().from(m.table).where(st ? eq(col, st) : undefined).orderBy(desc(m.order)).limit(10000)) as Record<string, unknown>[];
  const cols: [string, string][] = [["ref", "Reference"], ["createdAt", "Received"], ["status", "Status"], ["name", "Name"], ...m.details, ["notes", "Notes"]];
  await audit(u, "exported", key, "", `Exported ${rows.length} ${m.title.toLowerCase()}`);
  const csv = "\ufeff" + [cols.map(([, l]) => cell(l)), ...rows.map((r) => cols.map(([k]) => cell(r[k])))].map((l) => l.join(",")).join("\r\n");
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="velora-${key}.csv"`, "Cache-Control": "no-store" } });
}
