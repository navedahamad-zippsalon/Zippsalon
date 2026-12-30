// Copies the embedded database and local files. With DATABASE_URL, use your provider's backups or pg_dump instead.
import { cpSync, existsSync, mkdirSync } from "node:fs";
if (existsSync(".env.local")) process.loadEnvFile(".env.local");
if (process.env.DATABASE_URL) { console.log('DATABASE_URL is set. Run: pg_dump --format=custom --file=velora.dump "$DATABASE_URL"'); process.exit(0); }
const running = await fetch("http://localhost:3100/api/health", { signal: AbortSignal.timeout(3000) }).then(() => true, () => false);
if (running) { console.error("Stop the website first. Copying a database that is in use can damage the copy."); process.exit(1); }
if (!existsSync(".data/pg")) { console.error("There is no embedded database to back up."); process.exit(1); }
const dir = `backups/${new Date().toISOString().replace(/[:.]/g, "-")}`;
mkdirSync(dir, { recursive: true });
cpSync(".data/pg", `${dir}/data/pg`, { recursive: true });
if (existsSync("storage")) cpSync("storage", `${dir}/storage`, { recursive: true });
console.log(`Backup saved in ${dir}. To restore, stop the website and copy data/pg back to .data/pg, and storage back to storage.`);
export {};
