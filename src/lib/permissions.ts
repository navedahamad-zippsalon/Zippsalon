export const PERMISSIONS = {
  leads: "Lead management", enquiries: "Contact enquiries", partners: "Partner management", jobs: "Job management", applications: "Career applications",
  products: "Product management", solutions: "Solution management", pages: "Page content", blog: "Blog management", news: "News management",
  resources: "Resource management", seo: "SEO management", media: "Media library", users: "User management", settings: "Website settings",
  privacy: "Privacy requests", logs: "Activity logs",
} as const;
export type Permission = keyof typeof PERMISSIONS;
export const ROLES: Record<string, { name: string; description: string; permissions: Permission[] }> = {
  super_admin: { name: "Super Admin", description: "Full website access.", permissions: Object.keys(PERMISSIONS) as Permission[] },
  marketing_admin: { name: "Marketing Admin", description: "Content, blogs, SEO and media.", permissions: ["products", "solutions", "pages", "blog", "news", "resources", "seo", "media"] },
  sales_manager: { name: "Sales Manager", description: "Leads, enquiries and sales-related information.", permissions: ["leads", "enquiries"] },
  partner_manager: { name: "Partner Manager", description: "Partner applications and partner communication.", permissions: ["partners"] },
  hr_admin: { name: "HR Admin", description: "Careers and recruitment.", permissions: ["jobs", "applications"] },
};
export const LEAD_STATUSES = ["New", "Contacted", "Qualified", "Proposal", "Won", "Lost"];
export const ENQUIRY_STATUSES = ["New", "In progress", "Resolved", "Spam"];
export const PRIVACY_STATUSES = ["New", "Verifying identity", "In progress", "Completed", "Declined"];
// The allowed moves for each workflow. Anything else is rejected on the server.
export const PARTNER_FLOW: Record<string, string[]> = { New: ["Under Review"], "Under Review": ["Approved", "Rejected"], Approved: [], Rejected: ["Under Review"] };
export const APPLICATION_FLOW: Record<string, string[]> = { Applied: ["Screening", "Rejected"], Screening: ["Interview", "Rejected"], Interview: ["Selected", "Rejected"], Selected: [], Rejected: ["Screening"] };
