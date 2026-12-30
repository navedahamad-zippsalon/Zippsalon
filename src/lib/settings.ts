export type SettingKey = keyof typeof SETTINGS;
export const SETTINGS = {
  brandName: { group: "Brand", label: "Brand name", help: "Shown beside the emblem and in every page title. The first word is navy, the rest is gold.", value: "Velora Nexus" },
  legalName: { group: "Brand", label: "Registered company name", help: "Used in the footer and legal pages.", value: "Velora Nexus Private Limited" },
  tagline: { group: "Brand", label: "Tagline", help: "", value: "Technology That Moves Businesses Forward." },
  heroTitle: { group: "Homepage", label: "Main heading", help: "", value: "Empowering Businesses Through Intelligent Technology." },
  heroText: { group: "Homepage", label: "Text under the heading", help: "", value: "From enterprise software and cloud infrastructure to AI-powered automation, Velora helps businesses simplify operations, accelerate digital transformation and achieve sustainable growth." },
  heroNote: { group: "Homepage", label: "Small line under the buttons", help: "", value: "Serving businesses across India and the Middle East." },
  companiesCount: { group: "Homepage", label: "Companies worked with", help: "Such as 1,000+. Hidden until you fill it. Add a number only when you can show records that support it.", value: "" },
  address: { group: "Contact", label: "Office address", help: "", value: "T3, Office No. 725, Golden I, Amrapali Leisure Valley, Noida, Gautam Buddha Nagar 201318, Uttar Pradesh, India" },
  email: { group: "Contact", label: "Public email", help: "Hidden on the website until you add it.", value: "" },
  phone: { group: "Contact", label: "Public phone", help: "Hidden until you add it.", value: "" },
  whatsapp: { group: "Contact", label: "WhatsApp number", help: "Country code and digits only, such as 919876543210. Adds a WhatsApp button to the site.", value: "" },
  privacyContact: { group: "Contact", label: "Privacy contact", help: "Name or role and email of the person who answers privacy questions. Shown in the privacy policy.", value: "" },
  linkedin: { group: "Social links", label: "LinkedIn URL", help: "", value: "" },
  x: { group: "Social links", label: "X URL", help: "", value: "" },
  instagram: { group: "Social links", label: "Instagram URL", help: "", value: "" },
  facebook: { group: "Social links", label: "Facebook URL", help: "", value: "" },
  youtube: { group: "Social links", label: "YouTube URL", help: "", value: "" },
  notifySales: { group: "Notifications", label: "Sales notifications go to", help: "Demo, quote, enterprise, contact, support and vendor forms.", value: "" },
  notifyPartners: { group: "Notifications", label: "Partner notifications go to", help: "", value: "" },
  notifyHr: { group: "Notifications", label: "Job application notifications go to", help: "", value: "" },
  notifyPrivacy: { group: "Notifications", label: "Privacy request notifications go to", help: "", value: "" },
  gtmId: { group: "Analytics", label: "Google Tag Manager ID", help: "GTM-XXXXXXX. Loads only after a visitor accepts analytics cookies.", value: "" },
  gaId: { group: "Analytics", label: "Google Analytics 4 ID", help: "G-XXXXXXXXXX. Leave empty if GA4 is set up inside Tag Manager.", value: "" },
  searchConsole: { group: "Analytics", label: "Search Console verification code", help: "Only the code from the meta tag's content value.", value: "" },
  retentionLeads: { group: "Data retention", label: "Keep closed leads and enquiries for (months)", help: "Applied by the retention job.", value: "24" },
  retentionApplications: { group: "Data retention", label: "Keep closed job applications for (months)", help: "Resumes are deleted with the application.", value: "12" },
} as const;
export type Settings = Record<SettingKey, string>;
export const DEFAULTS = Object.fromEntries(Object.entries(SETTINGS).map(([k, v]) => [k, v.value])) as Settings;
/** A readable problem with a setting, or null. These values end up in links and scripts, so the format matters. */
export function settingProblem(key: string, v: string): string | null {
  if (!v) return ["brandName", "legalName", "heroTitle", "retentionLeads", "retentionApplications"].includes(key) ? "This cannot be empty." : null;
  if (["linkedin", "x", "instagram", "facebook", "youtube"].includes(key)) return /^https:\/\/[^\s"'<>]+$/.test(v) ? null : "Use a full address starting with https://";
  if (key === "email" || key.startsWith("notify")) return v.split(",").every((e) => /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(e.trim())) ? null : "Enter a valid email address.";
  if (key === "whatsapp") return /^\d{10,15}$/.test(v) ? null : "Use 10 to 15 digits with the country code.";
  if (key === "gtmId") return /^GTM-[A-Z0-9]+$/.test(v) ? null : "This should look like GTM-XXXXXXX.";
  if (key === "gaId") return /^G-[A-Z0-9]+$/.test(v) ? null : "This should look like G-XXXXXXXXXX.";
  if (key === "companiesCount") return /^\d[\d,]{0,8}\+?$/.test(v) ? null : "Use a number such as 250 or 1,000+.";
  if (key.startsWith("retention")) return /^\d{1,3}$/.test(v) && +v > 0 ? null : "Enter a number of months.";
  return null;
}
