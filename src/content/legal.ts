import type { PageSeed } from "./pages";
const page = (path: string, title: string, description: string, body: string): PageSeed => ({ path, title, description, blocks: [{ type: "legal", updated: "2026-12-24", body: body.trim() }] });
const contact = `Write to us at {address}, or use the [contact page](/contact-us).`;
export const legal: PageSeed[] = [
  page("/privacy-policy", "Privacy policy", "What personal data Velora collects, why, how long it is kept and the choices you have.", `
This policy explains how {legal} ("Velora", "we") handles personal data collected through this website. It is written with India's Digital Personal Data Protection Act, 2023 and the Digital Personal Data Protection Rules, 2025 in mind. Those rules come into force in phases, with most duties applying from 13 May 2027.

## Information we collect

- **Enquiry, demo, quote, enterprise, support and vendor forms:** name, company, email, phone, country and what you tell us about your requirement.
- **Partner applications:** the details above, plus your city, state, business type, customer base, product interests and expected volume.
- **Job applications:** name, email, mobile number, location, experience, resume and, if you choose, your LinkedIn profile and cover letter.
- **Privacy requests:** name, email and the details of your request.
- **Cookie choices:** a random visitor identifier, your choices and the date.
- **Security data:** a scrambled version of your network address, held briefly to limit repeated submissions. We do not store the address itself in our database. Our hosting provider may keep standard server logs.

Please do not send identity numbers, bank details, health information or passwords through our forms.

## Why we use it

- To reply to you and provide what you asked for
- To review partner and job applications
- To protect the website from spam and misuse
- To understand how the website is used, only if you allow analytics cookies
- To meet legal obligations

We ask for your consent on each form. We do not sell personal data, and we do not use it to make automated decisions about you.

## Cookies and tracking

Essential cookies keep the website working. Analytics and marketing tools load only if you accept them. See the [cookie policy](/cookie-policy).

## Who we share it with

We share data with service providers that host this website, store files, send email and, with your consent, provide analytics. They may process it only for us. We may also disclose data where the law requires it. Some providers may process data outside India, subject to any restrictions set by the Central Government.

## Third-party services

Depending on what is enabled, this website can use Google Analytics, Google Tag Manager, Cloudflare Turnstile and WhatsApp links. Their own privacy terms apply when you use them.

## How long we keep it

- Closed enquiries, leads and declined partner applications: up to {retentionLeads} months
- Closed job applications and resumes: up to {retentionApplications} months
- Active partner records: for as long as the partnership continues and as the law requires afterwards

We delete data sooner if you ask and we have no legal reason to keep it.

## How we protect it

Access is limited by role, passwords are hashed, connections are encrypted and administrative actions are logged. Resumes are kept in private storage. No system is completely secure. If a breach affects your personal data, we will inform you and the authorities as the law requires.

## Your rights

You can ask for a summary of your data, ask us to correct or erase it, withdraw consent, nominate someone to act for you, and raise a grievance. Withdrawing consent does not affect processing that has already taken place.

To correct or delete data, use the [data request form](/data-deletion). We may need to confirm your identity.

## Children

This website is intended for businesses and job applicants aged 18 or over. We do not knowingly collect children's data.

## Contact for privacy matters

{privacyContact} You can also use the [data request form](/data-deletion) or write to {address}. If you are not satisfied with our response, you may approach the Data Protection Board of India as the law provides.

## Changes to this policy

We will publish changes here and update the date at the top of this page.`),
  page("/terms-and-conditions", "Terms and conditions", "The terms that apply when you use the Velora website.", `
These terms apply to your use of this website, operated by {legal}. If you do not agree with them, please do not use the website. Products and services are covered by separate agreements.

## Using this website

You may browse the website and use its forms for genuine business, partnership, recruitment and support purposes.

## Your responsibilities

- Provide accurate information
- Submit only information and files that you have the right to share
- Keep any account details given to you confidential

## Intellectual property

The Velora name, logo, design, text, graphics and software on this website belong to {legal} or its licensors. See the [intellectual property notice](/intellectual-property).

## Content ownership

You keep ownership of what you submit. You allow us to use it to respond to you and to provide what you requested, as described in the [privacy policy](/privacy-policy).

## Prohibited activities

You must not:

- Attempt to gain unauthorised access or disrupt the website
- Upload malicious code or misleading material
- Collect data from the website by automated means without permission, other than normal search engine indexing
- Impersonate another person or misrepresent a connection with Velora

## Third-party links

We may link to websites that we do not control. We are not responsible for their content or practices.

## Limitation of liability

The website is provided as it is, for general information. To the extent permitted by law, Velora is not liable for indirect or consequential loss arising from use of the website. Nothing in these terms excludes liability that cannot legally be excluded.

## Changes to these terms

We may update these terms. The version published here applies from its update date.

## Governing law and disputes

These terms are governed by the laws of India. We ask that you contact us first so we can try to resolve the matter. Unresolved disputes are subject to the courts with jurisdiction over Gautam Buddha Nagar, Uttar Pradesh.

## Contact

${contact}`),
  page("/cookie-policy", "Cookie policy", "The cookies this website uses and how to change your choices.", `
Cookies are small files stored by your browser. This page lists what this website uses.

## Essential cookies

These are always on, because the website cannot work properly without them.

- **velora_consent** remembers your cookie choices for 6 months.
- **velora_visitor** is a random identifier that links your choice to our consent record, for 6 months.
- **velora_session** keeps authorised staff signed in to the administration area, for up to 12 hours.

## Analytics cookies

If you accept analytics, Google Analytics may set cookies such as **_ga** to measure visits and page use. These can last up to two years. They are not loaded before you accept.

## Marketing cookies

If you accept marketing, tags managed through Google Tag Manager may use cookies to measure campaigns. We load none before you accept.

## Third-party cookies

Google sets its own cookies when analytics or marketing is enabled. Cloudflare Turnstile may use strictly necessary storage to tell people from bots, if that protection is active.

## Your choices

Select **Cookie settings** in the footer at any time to change your mind. Turning a category off stops its tools on your next page load.

You can also delete or block cookies in your browser settings. Blocking essential cookies means that we will ask for your choices on every visit.`),
  page("/disclaimer", "Disclaimer", "Important information about the content on the Velora website.", `
## General information

The content of this website is for general information. It is not legal, tax, financial or professional advice.

## Product availability

Features, prices and availability change, and may differ by location. Descriptions of what a product is designed to do are not a commitment that a feature is available today. The written proposal or agreement you receive from us is what counts.

## Third-party services

Names of third-party products belong to their owners. Mentioning them does not imply a partnership or endorsement unless we say so.

## Accuracy

We take care to keep the website correct, but it may contain errors or out-of-date information. Please [tell us](/contact-us) if you find something wrong.

## No guaranteed outcomes

Results depend on many factors outside our control. We do not guarantee any particular saving, revenue or business outcome.

## External websites

Links are provided for convenience. We are not responsible for external websites.`),
  page("/refund-policy", "Refund and cancellation policy", "How refunds and cancellations work for Velora products and services.", `
## No payments on this website

This website does not sell products or accept payments. Submitting a form does not create an order or a subscription.

## Where your terms are written

Refund and cancellation terms depend on what you buy. They are set out in the proposal, order form or agreement you receive before paying. Please read them before you accept, and ask us if anything is unclear.

## Third-party products

If we help you obtain software or hardware from another company, that company's refund and cancellation terms may also apply. We will point you to them.

## Asking about a refund or cancellation

Contact us through [customer support](/support) with your order or agreement reference. We will reply on the basis of your written terms.

Nothing here limits the rights you have under applicable consumer law.`),
  page("/accessibility", "Accessibility statement", "Velora's commitment to an accessible website and how to report a barrier.", `
We want everyone to be able to use this website. Our target standard is the Web Content Accessibility Guidelines (WCAG) 2.2, level AA.

## What we have done

- Pages work with a keyboard and show a clear focus outline
- Headings, landmarks and form labels are structured for screen readers
- Text and controls are designed for sufficient contrast
- Animation is reduced if your device asks for it
- Layouts adapt to small screens and larger text

## Known limitations

The website has not yet had an independent accessibility audit. Documents or websites from third parties may not meet the same standard.

## Report a barrier

If something is difficult to use, [contact us](/contact-us). Tell us the page, what you were trying to do and any assistive technology you use. We will also help you get the information in another way.`),
  page("/intellectual-property", "Intellectual property notice", "Ownership and permitted use of Velora names, logos and content.", `
## Ownership

The Velora name and logo, product names, website design, text, illustrations and software belong to {legal} or are used with permission.

## What you may do

- View and print pages for personal or internal business use
- Link to our pages, without suggesting an endorsement
- Quote short passages with credit and a link

## What needs written permission

- Using our logo or product names in your own marketing
- Republishing or adapting our content
- Registering names or domains that could be confused with ours

Approved partners may use our brand as described in their agreement.

## Reporting a concern

If you believe that something on this website infringes your rights, [contact us](/contact-us) with the page address, details of your work and proof of ownership.`),
  page("/legal-notice", "Legal notice", "Company and publication details for the Velora website.", `
## Website operator

{legal}

{address}

## Contact

Use the [contact page](/contact-us) for general matters and the [data request form](/data-deletion) for personal data.

## Related documents

- [Privacy policy](/privacy-policy)
- [Terms and conditions](/terms-and-conditions)
- [Cookie policy](/cookie-policy)
- [Disclaimer](/disclaimer)
- [Intellectual property notice](/intellectual-property)`),
  { path: "/sitemap", title: "Sitemap", description: "Every page on the Velora website.", blocks: [{ type: "dynamic", name: "sitemap", title: "", text: "" }] },
];
