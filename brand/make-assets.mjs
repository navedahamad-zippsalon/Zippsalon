// Turns the supplied logo (white background) into transparent web assets.
import sharp from "sharp";
const { data, info } = await sharp("brand/logo-original.webp").ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const { width: W, height: H } = info;
const seen = new Uint8Array(W * H), q = [];
const light = (p) => Math.min(data[p * 4], data[p * 4 + 1], data[p * 4 + 2]);
const push = (p) => { if (!seen[p] && light(p) > 232) { seen[p] = 1; q.push(p); } };
for (let x = 0; x < W; x++) { push(x); push((H - 1) * W + x); }
for (let y = 0; y < H; y++) { push(y * W); push(y * W + W - 1); }
// letter counters and the gap by the orbit are enclosed, so seed any large pure-white area too
for (let p = 0; p < W * H; p++) if (light(p) >= 254) push(p);
while (q.length) { const p = q.pop(), x = p % W; if (x) push(p - 1); if (x < W - 1) push(p + 1); if (p >= W) push(p - W); if (p < W * (H - 1)) push(p + W); }
for (let p = 0; p < W * H; p++) {
  if (seen[p]) { data[p * 4 + 3] = 0; continue; }
  const x = p % W; let edge = false;
  for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1],[2,0],[-2,0],[0,2],[0,-2]]) { const n = p + dx + dy * W; if (n >= 0 && n < W * H && Math.abs((n % W) - x) < 3 && seen[n]) edge = true; }
  if (edge) { // un-blend white on the antialiased rim
    const a = Math.max(0.12, Math.min(1, (255 - light(p)) / 150));
    for (let c = 0; c < 3; c++) data[p * 4 + c] = Math.max(0, Math.min(255, (data[p * 4 + c] - 255 * (1 - a)) / a));
    data[p * 4 + 3] = Math.round(a * 255);
  }
}
const img = () => sharp(data, { raw: { width: W, height: H, channels: 4 } });
const emblem = await img().extract({ left: 480, top: 78, width: 950, height: 482 }).png().toBuffer();
await sharp(emblem).resize(480).webp({ quality: 92 }).toFile("public/brand/emblem.webp");
await sharp(emblem).resize(480).png().toFile("public/brand/emblem.png");
await img().extract({ left: 310, top: 78, width: 1310, height: 725 }).resize(900).webp({ quality: 92 }).toFile("public/brand/logo-full.webp");
const icon = (s, bg) => sharp(emblem).resize(Math.round(s * 0.86), Math.round(s * 0.86), { fit: "contain", background: "#0000" }).toBuffer()
  .then((b) => sharp({ create: { width: s, height: s, channels: 4, background: bg } }).composite([{ input: b }]).png());
await (await icon(96, "#ffffff")).toFile("src/app/icon.png");
await (await icon(180, "#ffffff")).toFile("src/app/apple-icon.png");
await sharp({ create: { width: 1000, height: 420, channels: 4, background: "#101D35" } }).composite([{ input: await sharp(emblem).resize(420).toBuffer(), left: 40, top: 90 }, { input: await sharp("public/brand/logo-full.webp").resize(480).toBuffer(), left: 490, top: 60 }]).png().toFile(process.argv[2] ?? "preview.png");
