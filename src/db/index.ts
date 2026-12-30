import { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzlePg, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { drizzle as drizzleLite } from "drizzle-orm/pglite";
import { mkdirSync } from "node:fs";
import pg from "pg";
import * as schema from "./schema";

export type DB = NodePgDatabase<typeof schema>;
type Handle = { db: DB; lite?: PGlite; pool?: pg.Pool };
const store = globalThis as unknown as { __velora?: Handle };

/** DATABASE_URL → real PostgreSQL. Without it, an embedded PostgreSQL stored in .data/pg (one process at a time). */
export function handle(): Handle {
  if (store.__velora) return store.__velora;
  const url = process.env.DATABASE_URL;
  if (url) {
    const pool = new pg.Pool({ connectionString: url, max: Number(process.env.DATABASE_POOL ?? 5) });
    pool.on("error", (e) => console.error("[db] idle client error", e.message));
    return (store.__velora = { db: drizzlePg(pool, { schema }), pool });
  }
  mkdirSync(".data", { recursive: true });
  const lite = new PGlite(".data/pg");
  return (store.__velora = { db: drizzleLite(lite, { schema }) as unknown as DB, lite });
}
export const db = () => handle().db;
export async function closeDb() { const h = store.__velora; await h?.pool?.end(); await h?.lite?.close(); store.__velora = undefined; }
export { schema };
