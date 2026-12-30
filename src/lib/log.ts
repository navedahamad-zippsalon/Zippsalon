import "server-only";
import { db, schema as s } from "@/db";
export async function audit(user: { id: string; email: string } | null, action: string, entity: string, entityId: string, summary: string) {
  await db().insert(s.activityLogs).values({ userId: user?.id ?? null, actor: user?.email ?? "Website visitor", action, entity, entityId, summary: summary.slice(0, 300) });
}
