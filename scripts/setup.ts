import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
if (!existsSync(".env.local")) {
  const secret = () => randomBytes(24).toString("base64url");
  writeFileSync(".env.local", readFileSync(".env.example", "utf8").replace("APP_SECRET=", `APP_SECRET=${secret()}`).replace("ADMIN_PASSWORD=", `ADMIN_PASSWORD=${randomBytes(12).toString("base64url")}-7x`));
  console.log("Created .env.local with new random secrets.");
}
process.loadEnvFile(".env.local");
const { handle, closeDb, schema: s } = await import("../src/db/index");
const { eq } = await import("drizzle-orm");
const { hashPassword } = await import("../src/lib/password");
const { PERMISSIONS, ROLES } = await import("../src/lib/permissions");
const { DEFAULTS } = await import("../src/lib/settings");
const { db, lite } = handle();
if (lite) await (await import("drizzle-orm/pglite/migrator")).migrate(db as never, { migrationsFolder: "drizzle" });
else await (await import("drizzle-orm/node-postgres/migrator")).migrate(db, { migrationsFolder: "drizzle" });
console.log("Database is up to date.");

// Safe to run again: existing rows are never overwritten.
await db.insert(s.permissions).values(Object.entries(PERMISSIONS).map(([key, name]) => ({ key, name }))).onConflictDoNothing();
await db.insert(s.roles).values(Object.entries(ROLES).map(([key, r]) => ({ key, name: r.name, description: r.description }))).onConflictDoNothing();
const perms = await db.select().from(s.permissions), roles = await db.select().from(s.roles);
await db.insert(s.rolePermissions).values(roles.flatMap((r) => (ROLES[r.key]?.permissions ?? []).map((p) => ({ roleId: r.id, permissionId: perms.find((x) => x.key === p)!.id })))).onConflictDoNothing();
await db.insert(s.websiteSettings).values(Object.entries(DEFAULTS).map(([key, value]) => ({ key, value }))).onConflictDoNothing();

const { solutions } = await import("../src/content/solutions");
const { products } = await import("../src/content/products");
const { industries } = await import("../src/content/industries");
const { pages } = await import("../src/content/pages");
const { legal } = await import("../src/content/legal");
const { posts } = await import("../src/content/posts");
const m = await import("../src/content/misc");
await db.insert(s.solutions).values(solutions.map((x, sort) => ({ ...x, sort }))).onConflictDoNothing();
await db.insert(s.products).values(products.map((x, sort) => ({ ...x, sort }))).onConflictDoNothing();
await db.insert(s.industries).values(industries.map((x, sort) => ({ ...x, sort }))).onConflictDoNothing();
await db.insert(s.pageContent).values([...pages, ...legal]).onConflictDoNothing();
await db.insert(s.seoMetadata).values((await import("../src/content/seo")).seoRows).onConflictDoNothing();
await db.insert(s.blogCategories).values(m.categories.map((name, sort) => ({ name, sort, slug: name.toLowerCase().replace(/ /g, "-") }))).onConflictDoNothing();
const cats = await db.select().from(s.blogCategories);
await db.insert(s.blogs).values(posts.map(({ category, related, body, ...p }) => ({ ...p, body: body.trim(), author: "Velora editorial team", relatedSolution: related, categoryId: cats.find((c) => c.name === category)?.id, published: true }))).onConflictDoNothing();
await db.insert(s.jobOpenings).values(m.draftJobs).onConflictDoNothing();
await db.insert(s.technologyPartners).values(m.draftPartners.map((x, sort) => ({ ...x, sort }))).onConflictDoNothing();
if (!(await db.select().from(s.culturePhotos).limit(1)).length) await db.insert(s.culturePhotos).values(m.stockPhotos.map((x, sort) => ({ ...x, sort, published: true })));
if (!(await db.select().from(s.faqs).limit(1)).length) await db.insert(s.faqs).values(m.faqs.map(([topic, question, answer], sort) => ({ topic, question, answer, sort })));

if (!(await db.select().from(s.users).limit(1)).length) {
  const email = process.env.ADMIN_EMAIL!.toLowerCase(), pw = process.env.ADMIN_PASSWORD!;
  if (!email || !pw) throw new Error("Set ADMIN_EMAIL and ADMIN_PASSWORD in .env.local first.");
  const [role] = await db.select().from(s.roles).where(eq(s.roles.key, "super_admin"));
  await db.insert(s.users).values({ name: "Super Admin", email, passwordHash: await hashPassword(pw), roleId: role.id });
  console.log(`Created the first Super Admin (${email}). The password is ADMIN_PASSWORD in .env.local.`);
}
await closeDb();
console.log("Setup complete. Run: npm run dev");
