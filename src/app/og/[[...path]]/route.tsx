import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import { getSettings } from "@/lib/queries";
import { allRoutes } from "@/lib/seo";
export async function GET(_: Request, { params }: { params: Promise<{ path?: string[] }> }) {
  const p = `/${((await params).path ?? []).join("/")}`, [routes, s, logo] = await Promise.all([allRoutes(), getSettings(), readFile(path.join(process.cwd(), "public/brand/emblem.png"))]);
  const title = routes.find((r) => r.path === p)?.title ?? s.tagline;
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#101d35", color: "#fff", padding: 72 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 24, fontSize: 36 }}>{/* eslint-disable-next-line */}<img src={`data:image/png;base64,${logo.toString("base64")}`} width={142} height={72} alt="" />{s.brandName}</div>
      <div style={{ display: "flex", fontSize: title.length > 50 ? 64 : 80, lineHeight: 1.1, letterSpacing: -2, maxWidth: 1000 }}>{title}</div>
      <div style={{ display: "flex", height: 14, width: "100%", borderRadius: 7, background: "linear-gradient(90deg,#2563eb,#6ea0ff,#f0b43c)" }} />
    </div>, { width: 1200, height: 630, headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400" } });
}
