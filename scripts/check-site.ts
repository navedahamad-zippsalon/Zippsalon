// Crawls a running site: broken links, missing or duplicate metadata, heading and image checks.
const base = process.argv[2] ?? "http://localhost:3100", problems: string[] = [], titles = new Map<string, string>(), descs = new Map<string, string>();
const map = await (await fetch(`${base}/sitemap.xml`)).text(), queue = [...map.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => new URL(m[1]).pathname), listed = new Set(queue), seen = new Set<string>();
while (queue.length) {
  const p = queue.shift()!;
  if (seen.has(p)) continue;
  seen.add(p);
  const r = await fetch(base + p, { redirect: "manual" }), html = await r.text();
  if (r.status !== 200) { problems.push(`${p}: status ${r.status}`); continue; }
  if (!r.headers.get("content-type")?.includes("html")) continue;
  const one = (re: RegExp) => html.match(re)?.[1] ?? "", title = one(/<title>(.*?)<\/title>/), desc = one(/<meta name="description" content="(.*?)"/);
  if (listed.has(p)) {
    if (!title || !desc) problems.push(`${p}: missing title or description`);
    for (const [m, v, n] of [[titles, title, "title"], [descs, desc, "description"]] as const) { if (m.has(v)) problems.push(`${p}: same ${n} as ${m.get(v)}`); m.set(v, p); }
    if (!one(/<link rel="canonical" href="(.*?)"/) || !one(/<meta property="og:image" content="(.*?)"/)) problems.push(`${p}: missing canonical or social image`);
    if (p !== "/" && !html.includes("BreadcrumbList")) problems.push(`${p}: no breadcrumbs`);
  }
  if ((html.match(/<h1[\s>]/g) ?? []).length !== 1) problems.push(`${p}: needs exactly one h1`);
  if (/<img(?![^>]*\salt=)/.test(html)) problems.push(`${p}: image without alt`);
  for (const m of html.matchAll(/<a[^>]+href="(\/[^"#?]*)/g)) if (!m[1].startsWith("/_next") && !seen.has(m[1])) queue.push(m[1]);
}
console.log(`${seen.size} pages checked, ${problems.length} problems`);
problems.forEach((p) => console.log(" -", p));
process.exit(problems.length ? 1 : 0);
export {};
