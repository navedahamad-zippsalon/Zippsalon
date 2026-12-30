import type { NextConfig } from "next";

const dev = process.env.NODE_ENV !== "production";
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""} https://www.googletagmanager.com https://challenges.cloudflare.com`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://www.googletagmanager.com https://*.google-analytics.com",
  "font-src 'self'",
  `connect-src 'self'${dev ? " ws:" : ""} https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com`,
  "frame-src https://challenges.cloudflare.com https://www.googletagmanager.com",
  "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
].join("; ");

const config: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ["@electric-sql/pglite", "pg", "nodemailer"],
  // Worker threads: Hostinger's build sandbox refuses the loopback TCP connections used by child-process workers.
  experimental: { serverActions: { bodySizeLimit: "7mb" }, turbopackPluginRuntimeStrategy: "workerThreads" },
  turbopack: { root: import.meta.dirname },
  outputFileTracingIncludes: { "/*": ["./drizzle/**/*"] },
  /** Old addresses from the first version of the site. All answer with a permanent redirect. */
  async redirects() {
    const v1 = "/solutions/velora-one";
    const moved: [string, string][] = [
      ["/about", "/about-us"], ["/about/our-journey", "/about-us/our-story"], ["/about/company-overview", "/about-us"], ["/about/:page", "/about-us/:page"],
      ["/solutions", v1], ["/solutions/:page(crm|hrms|cloud|digital-transformation)", `${v1}/:page`], ["/solutions/automation", `${v1}/ai-automation`],
      ["/solutions/:page(backup|cybersecurity|infrastructure)", `${v1}/cloud`], ["/solutions/:page(saas|business-software)", v1],
      ["/products/velora-one", v1], ["/products/:page(zippsalon|staybuddy|tutorconnect)", "/ventures/:page"], ["/ventures", "/about-us/ventures"],
      ["/faq", "/faqs"], ["/contact", "/contact-us"], ["/enterprise", "/enterprise-enquiry"], ["/partners/alliances", "/partners/technology-partners"],
    ];
    // Temporary, so a products page can return once the ventures are live.
    return [...moved.map(([source, destination]) => ({ source, destination, permanent: true })), { source: "/products", destination: v1, permanent: false }];
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
        ],
      },
      { source: "/admin/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }, { key: "Cache-Control", value: "no-store" }] },
    ];
  },
};
export default config;
