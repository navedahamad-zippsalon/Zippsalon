import Link from "next/link";
import { RibbonCorner } from "@/components/strands";
import { seo } from "@/lib/seo";
export const generateMetadata = () => seo("/thank-you", "Thank you", "Your details have been received.", { noindex: true });
const TEXT: Record<string, [string, string, string, string]> = {
  demo: ["Your demo request is with us", "Our team will confirm what is available and suggest a time.", "/solutions/velora-one", "Explore Velora One"], quote: ["Your quote request is with us", "We may reply with a few questions before we send an estimate.", "/solutions/velora-one", "Explore solutions"],
  enterprise: ["Your enterprise enquiry is with us", "Someone from our team will contact you to arrange a first conversation.", "/why-velora", "See how we work"], support: ["Your support request is with us", "We will read the details and reply by email or phone.", "/faqs", "Read the FAQs"],
  vendor: ["Your vendor details are with us", "We will contact you when there is a suitable requirement.", "/about-us", "About Velora"], partner: ["Your partner application is with us", "The next step is a review by our partner team. We will email you when there is a decision.", "/partners/program", "See the partner program"],
  "partner-enquiry": ["Your question is with our partner team", "They will reply by email.", "/partners/faq", "Read the partner FAQs"], job: ["Your application is with us", "HR will review it against the role and contact you about the next step.", "/careers/recruitment-process", "See the recruitment process"],
  privacy: ["Your data request is with us", "We may contact you to confirm your identity before we act on it.", "/privacy-policy", "Read the privacy policy"], contact: ["Your message is with us", "The right person will read it and reply.", "/resources", "Visit the knowledge centre"],
};
export default async function ThankYou({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = await searchParams, [title, text, href, cta] = TEXT[String(q.type)] ?? TEXT.contact, ref = /^[A-Z]{2}-[A-Z0-9]{8}$/.test(String(q.ref)) ? String(q.ref) : null;
  return (
    <section className="on-dark relative overflow-hidden bg-navy text-white"><RibbonCorner className="absolute inset-y-0 right-0 hidden h-full w-[45%] lg:block" />
      <div className="wrap relative py-20 lg:py-32"><h1 className="h-xl max-w-[11em]">{title}</h1><p className="lede mt-6 text-[#d6e2fb]">Thank you. {text}</p>
        {ref && <p className="mt-8 inline-block border-l-4 border-gold bg-navy-2 px-6 py-4">Your reference number<br /><strong className="font-head text-2xl tracking-wide">{ref}</strong></p>}
        <div className="mt-10 flex flex-wrap gap-3"><Link href={href} className="btn btn-gold">{cta}</Link><Link href="/" className="btn btn-ghost">Back to home</Link></div></div>
    </section>
  );
}
