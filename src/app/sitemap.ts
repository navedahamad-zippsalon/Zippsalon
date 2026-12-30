import type { MetadataRoute } from "next";
import { allRoutes, siteUrl } from "@/lib/seo";
export const dynamic = "force-dynamic";
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  return (await allRoutes()).filter((r) => !r.noindex).map((r) => ({ url: siteUrl() + (r.path === "/" ? "" : r.path), lastModified: new Date(r.updated) }));
}
