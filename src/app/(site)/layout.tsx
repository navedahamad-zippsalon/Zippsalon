import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Consent, CookieButton } from "@/components/consent";
import { Brand, Header, type NavItem } from "@/components/header";
import { getSettings, getSolutions } from "@/lib/queries";
import { jsonLd, siteUrl } from "@/lib/seo";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  const s = await getSettings();
  return { title: s.brandName, metadataBase: new URL(siteUrl()), verification: s.searchConsole ? { google: s.searchConsole } : undefined };
}
export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const [s, solutions] = await Promise.all([getSettings(), getSolutions()]);
  const nav: NavItem[] = [
    { label: "Home", href: "/" },
    { label: "About Us", href: "/about-us", base: ["/why-velora", "/culture", "/ventures"], children: [{ label: "Company", href: "/about-us" }, { label: "Leadership", href: "/about-us/leadership" }, { label: "Ventures", href: "/about-us/ventures" }, { label: "Culture", href: "/culture" }, { label: "Our presence", href: "/about-us/our-presence" }, { label: "Why Velora", href: "/why-velora" }] },
    { label: "Solutions", href: "/solutions/velora-one", base: ["/industries"], children: [...solutions.map((x) => ({ label: x.navTitle, href: `/solutions/velora-one/${x.slug}`, note: x.summary })), { label: "Industries", href: "/industries", note: "Common problems and first steps for your industry." }] },
    { label: "Partners", href: "/partners", children: [{ label: "Partner with us", href: "/partners" }, { label: "Technology partners", href: "/partners/technology-partners" }, { label: "Partner benefits", href: "/partners/benefits" }, { label: "Partner program", href: "/partners/program" }, { label: "Become a partner", href: "/partners/become-a-partner" }] },
    { label: "Resources", href: "/resources", base: ["/blog", "/insights", "/news", "/case-studies", "/faqs"], children: [{ label: "Blog", href: "/blog" }, { label: "Insights", href: "/insights" }, { label: "Case studies", href: "/case-studies" }, { label: "News", href: "/news" }, { label: "FAQs", href: "/faqs" }, { label: "All resources", href: "/resources" }] },
    { label: "Careers", href: "/careers" },
    { label: "Contact Us", href: "/contact-us", base: ["/request-demo", "/request-quote", "/enterprise-enquiry", "/support"], children: [{ label: "Send an enquiry", href: "/contact-us" }, { label: "Request a demo", href: "/request-demo" }, { label: "Request a quote", href: "/request-quote" }, { label: "Enterprise enquiry", href: "/enterprise-enquiry" }] },
  ];
  const cols: [string, [string, string][]][] = [
    ["Solutions", [["Velora One", "/solutions/velora-one"], ...solutions.map((x): [string, string] => [x.navTitle, `/solutions/velora-one/${x.slug}`]), ["Industries", "/industries"]]],
    ["Company", [["About us", "/about-us"], ["Leadership", "/about-us/leadership"], ["Ventures", "/about-us/ventures"], ["Our presence", "/about-us/our-presence"], ["Culture", "/culture"], ["Partners", "/partners"], ["News", "/news"], ["Blog", "/blog"], ["Case studies", "/case-studies"]]],
    ["Careers", [["Work with us", "/careers"], ["Open positions", "/careers/jobs"], ["Internships", "/careers/internships"], ["How we hire", "/careers/recruitment-process"], ["Our values", "/culture/values"]]],
    ["Contact", [["Contact us", "/contact-us"], ["Request a demo", "/request-demo"], ["Request a quote", "/request-quote"], ["Enterprise enquiry", "/enterprise-enquiry"], ["Customer support", "/support"], ["Vendor enquiry", "/vendor-enquiry"], ["FAQs", "/faqs"], ["Search", "/search"]]],
  ];
  const legal: [string, string][] = [["Privacy policy", "/privacy-policy"], ["Terms and conditions", "/terms-and-conditions"], ["Cookie policy", "/cookie-policy"], ["Disclaimer", "/disclaimer"], ["Refund policy", "/refund-policy"], ["Accessibility", "/accessibility"], ["Intellectual property", "/intellectual-property"], ["Data requests", "/data-deletion"], ["Legal notice", "/legal-notice"], ["Sitemap", "/sitemap"]];
  const social = ([["LinkedIn", s.linkedin], ["X", s.x], ["Instagram", s.instagram], ["Facebook", s.facebook], ["YouTube", s.youtube]] as const).filter(([, u]) => u);
  return (
    <>
      <a href="#main" className="sr-only z-60 rounded bg-navy px-5 py-3 text-white focus:not-sr-only focus:fixed focus:top-3 focus:left-3">Skip to content</a>
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd({ "@context": "https://schema.org", "@type": "Organization", name: s.brandName, legalName: s.legalName, slogan: s.tagline, url: siteUrl(), logo: `${siteUrl()}/brand/emblem.png`, address: s.address, ...(s.email ? { email: s.email } : {}), ...(s.phone ? { telephone: s.phone } : {}), ...(social.length ? { sameAs: social.map(([, u]) => u) } : {}) })} />
      <Header brand={s.brandName} nav={nav} />
      <main id="main" tabIndex={-1} className="outline-none">{children}</main>
      <footer className="on-dark bg-navy text-[#cbd6ea]">
        <div className="wrap grid gap-12 py-16 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <Brand name={s.brandName} dark />
            <p className="mt-6 max-w-xs font-head text-2xl leading-tight font-bold text-white">{s.tagline}</p>
            <address className="mt-6 max-w-xs text-[.95rem] not-italic">{s.address}</address>
            {(s.email || s.phone) && <p className="mt-3 text-[.95rem]">{s.email && <a className="link block" href={`mailto:${s.email}`}>{s.email}</a>}{s.phone && <a className="link block" href={`tel:${s.phone.replace(/[^\d+]/g, "")}`}>{s.phone}</a>}</p>}
            {social.length > 0 && <ul className="mt-5 flex flex-wrap gap-x-5 gap-y-2">{social.map(([n, u]) => <li key={n}><a className="link" href={u} rel="noopener noreferrer">{n}</a></li>)}</ul>}
          </div>
          <nav aria-label="Footer" className="grid grid-cols-2 gap-x-6 gap-y-10 md:grid-cols-4 lg:col-span-8">
            {cols.map(([t, l]) => <div key={t}><h2 className="text-base text-white">{t}</h2><ul className="mt-3">{l.map(([n, h]) => <li key={h}><Link href={h} className="block py-1.5 text-[.95rem] hover:text-white hover:underline">{n}</Link></li>)}</ul></div>)}
          </nav>
        </div>
        <div className="border-t border-white/15"><div className="wrap py-7 text-sm">
          <ul className="flex flex-wrap gap-x-6 gap-y-2">{legal.map(([n, h]) => <li key={h}><Link href={h} className="inline-block py-1 hover:text-white hover:underline">{n}</Link></li>)}<li className="py-1"><CookieButton /></li></ul>
          <p className="mt-5">© {new Date().getFullYear()} {s.legalName}</p>
        </div></div>
      </footer>
      {/^\d{10,15}$/.test(s.whatsapp) && <a href={`https://wa.me/${s.whatsapp}`} rel="noopener noreferrer" target="_blank" className="no-print fixed right-4 bottom-4 z-30 flex min-h-12 items-center gap-2 rounded-full bg-[#0b7a43] px-5 font-semibold text-white shadow-lg hover:bg-[#075e34]"><svg viewBox="0 0 24 24" className="size-5" aria-hidden="true"><path d="M4 20l1.3-4.2A8.2 8.2 0 1 1 8.4 19z" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" /></svg>WhatsApp<span className="sr-only"> us (opens in a new tab)</span></a>}
      <Consent gtmId={s.gtmId} gaId={s.gaId} />
    </>
  );
}
