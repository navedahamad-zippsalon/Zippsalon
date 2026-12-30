import { boolean, index, integer, jsonb, pgTable, primaryKey, serial, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import type { Block, IndustryContent, ProductContent, SolutionContent } from "../content/types";

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "string" });
const id = () => uuid("id").primaryKey().defaultRandom();
const stamps = {
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow().$onUpdate(() => new Date().toISOString()),
};

/* ---------- access ---------- */
export const roles = pgTable("roles", { id: id(), key: text("key").notNull().unique(), name: text("name").notNull(), description: text("description").notNull().default(""), ...stamps });
export const permissions = pgTable("permissions", { id: id(), key: text("key").notNull().unique(), name: text("name").notNull(), ...stamps });
export const rolePermissions = pgTable("role_permissions", {
  roleId: uuid("role_id").notNull().references(() => roles.id, { onDelete: "cascade" }),
  permissionId: uuid("permission_id").notNull().references(() => permissions.id, { onDelete: "cascade" }),
}, (t) => [primaryKey({ columns: [t.roleId, t.permissionId] })]);
export const users = pgTable("users", {
  id: id(), name: text("name").notNull(), email: text("email").notNull().unique(), passwordHash: text("password_hash").notNull(),
  roleId: uuid("role_id").notNull().references(() => roles.id), active: boolean("active").notNull().default(true),
  mustChangePassword: boolean("must_change_password").notNull().default(true), lastLoginAt: ts("last_login_at"), ...stamps,
});
export const sessions = pgTable("sessions", {
  tokenHash: text("token_hash").primaryKey(), userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: ts("expires_at").notNull(), createdAt: ts("created_at").notNull().defaultNow(),
});

/* ---------- enquiries, leads, partners ---------- */
export const enquiries = pgTable("enquiries", {
  id: id(), ref: text("ref").notNull().unique(), type: text("type").notNull(), name: text("name").notNull(), company: text("company"),
  email: text("email").notNull(), phone: text("phone"), country: text("country"), subject: text("subject"), message: text("message").notNull(),
  details: jsonb("details").$type<Record<string, string>>().notNull().default({}), status: text("status").notNull().default("New"),
  notes: text("notes").notNull().default(""), consentAt: ts("consent_at").notNull(), ...stamps,
}, (t) => [index("enquiries_status").on(t.status), index("enquiries_email").on(t.email)]);
export const leads = pgTable("leads", {
  id: id(), ref: text("ref").notNull().unique(), enquiryId: uuid("enquiry_id").references(() => enquiries.id, { onDelete: "set null" }),
  source: text("source").notNull(), name: text("name").notNull(), company: text("company"), email: text("email").notNull(), phone: text("phone"),
  country: text("country"), interest: text("interest"), budget: text("budget"), message: text("message").notNull(),
  details: jsonb("details").$type<Record<string, string>>().notNull().default({}), status: text("status").notNull().default("New"),
  assignedTo: uuid("assigned_to").references(() => users.id, { onDelete: "set null" }), notes: text("notes").notNull().default(""),
  consentAt: ts("consent_at").notNull(), ...stamps,
}, (t) => [index("leads_status").on(t.status), index("leads_email").on(t.email)]);
export const partnerApplications = pgTable("partner_applications", {
  id: id(), ref: text("ref").notNull().unique(), name: text("name").notNull(), company: text("company").notNull(), email: text("email").notNull(),
  phone: text("phone").notNull(), city: text("city").notNull(), state: text("state").notNull(), country: text("country").notNull(),
  businessType: text("business_type").notNull(), customerBase: text("customer_base").notNull(), categories: jsonb("categories").$type<string[]>().notNull(),
  expectedVolume: text("expected_volume").notNull(), message: text("message").notNull().default(""), status: text("status").notNull().default("New"),
  notes: text("notes").notNull().default(""), reviewedBy: uuid("reviewed_by").references(() => users.id, { onDelete: "set null" }), reviewedAt: ts("reviewed_at"),
  consentAt: ts("consent_at").notNull(), ...stamps,
}, (t) => [index("partner_apps_status").on(t.status)]);
export const partners = pgTable("partners", {
  id: id(), applicationId: uuid("application_id").unique().references(() => partnerApplications.id, { onDelete: "cascade" }),
  company: text("company").notNull(), contactName: text("contact_name").notNull(), email: text("email").notNull(), businessType: text("business_type").notNull(),
  active: boolean("active").notNull().default(true), ...stamps,
});

/* ---------- catalogue ---------- */
export const solutions = pgTable("solutions", {
  id: id(), slug: text("slug").notNull().unique(), title: text("title").notNull(), navTitle: text("nav_title").notNull(), summary: text("summary").notNull(),
  glyph: text("glyph").notNull().default("merge"), content: jsonb("content").$type<SolutionContent>().notNull(), sort: integer("sort").notNull().default(0),
  published: boolean("published").notNull().default(true), ...stamps,
});
export const products = pgTable("products", {
  id: id(), slug: text("slug").notNull().unique(), title: text("title").notNull(), category: text("category").notNull(), summary: text("summary").notNull(),
  accent: text("accent").notNull().default("#2563EB"), websiteUrl: text("website_url").notNull().default(""), screenshots: jsonb("screenshots").$type<{ url: string; alt: string }[]>().notNull().default([]),
  featuresVerified: boolean("features_verified").notNull().default(false), content: jsonb("content").$type<ProductContent>().notNull(),
  sort: integer("sort").notNull().default(0), published: boolean("published").notNull().default(true), ...stamps,
});
export const industries = pgTable("industries", {
  id: id(), slug: text("slug").notNull().unique(), title: text("title").notNull(), summary: text("summary").notNull(),
  needs: jsonb("needs").$type<string[]>().notNull(), solutionSlugs: jsonb("solution_slugs").$type<string[]>().notNull(),
  imageUrl: text("image_url").notNull().default(""), content: jsonb("content").$type<IndustryContent>().notNull().default({ intro: "", challenges: [], helps: [] }), sort: integer("sort").notNull().default(0),
  published: boolean("published").notNull().default(true), ...stamps,
});

/* ---------- editorial ---------- */
export const blogCategories = pgTable("blog_categories", { id: id(), slug: text("slug").notNull().unique(), name: text("name").notNull(), sort: integer("sort").notNull().default(0), ...stamps });
export const blogs = pgTable("blogs", {
  id: id(), type: text("type").notNull().default("blog"), slug: text("slug").notNull(), title: text("title").notNull(), excerpt: text("excerpt").notNull(),
  body: text("body").notNull(), author: text("author").notNull(), categoryId: uuid("category_id").references(() => blogCategories.id, { onDelete: "set null" }),
  coverUrl: text("cover_url").notNull().default(""), coverAlt: text("cover_alt").notNull().default(""), relatedSolution: text("related_solution").notNull().default(""),
  published: boolean("published").notNull().default(false), publishedAt: ts("published_at").notNull().defaultNow(), ...stamps,
}, (t) => [uniqueIndex("blogs_type_slug").on(t.type, t.slug)]);
export const faqs = pgTable("faqs", { id: id(), topic: text("topic").notNull(), question: text("question").notNull(), answer: text("answer").notNull(), sort: integer("sort").notNull().default(0), published: boolean("published").notNull().default(true), ...stamps });
export const testimonials = pgTable("testimonials", { id: id(), name: text("name").notNull(), role: text("role").notNull(), kind: text("kind").notNull().default("employee"), quote: text("quote").notNull(), photoUrl: text("photo_url").notNull().default(""), sort: integer("sort").notNull().default(0), published: boolean("published").notNull().default(false), ...stamps });
export const clients = pgTable("clients", { id: id(), name: text("name").notNull(), logoUrl: text("logo_url").notNull().default(""), websiteUrl: text("website_url").notNull().default(""), storyUrl: text("story_url").notNull().default(""), sort: integer("sort").notNull().default(0), published: boolean("published").notNull().default(false), ...stamps });
export const technologyPartners = pgTable("technology_partners", { id: id(), name: text("name").notNull().unique(), category: text("category").notNull(), logoUrl: text("logo_url").notNull().default(""), websiteUrl: text("website_url").notNull().default(""), description: text("description").notNull().default(""), sort: integer("sort").notNull().default(0), published: boolean("published").notNull().default(false), ...stamps });
export const culturePhotos = pgTable("culture_photos", { id: id(), title: text("title").notNull(), imageUrl: text("image_url").notNull(), caption: text("caption").notNull().default(""), place: text("place").notNull().default("Gallery"), sort: integer("sort").notNull().default(0), published: boolean("published").notNull().default(false), ...stamps });
export const teamMembers = pgTable("team_members", { id: id(), name: text("name").notNull(), role: text("role").notNull(), bio: text("bio").notNull(), photoUrl: text("photo_url").notNull().default(""), linkedin: text("linkedin").notNull().default(""), sort: integer("sort").notNull().default(0), published: boolean("published").notNull().default(false), ...stamps });
export const pageContent = pgTable("page_content", {
  id: id(), path: text("path").notNull().unique(), title: text("title").notNull(), description: text("description").notNull(),
  blocks: jsonb("blocks").$type<Block[]>().notNull(), published: boolean("published").notNull().default(true), ...stamps,
});
export const seoMetadata = pgTable("seo_metadata", {
  id: id(), path: text("path").notNull().unique(), title: text("title").notNull().default(""), description: text("description").notNull().default(""),
  canonical: text("canonical").notNull().default(""), ogImage: text("og_image").notNull().default(""), noindex: boolean("noindex").notNull().default(false), ...stamps,
});
export const mediaAssets = pgTable("media_assets", {
  id: id(), key: text("key").notNull().unique(), filename: text("filename").notNull(), mime: text("mime").notNull(), size: integer("size").notNull(),
  alt: text("alt").notNull().default(""), uploadedBy: uuid("uploaded_by").references(() => users.id, { onDelete: "set null" }), ...stamps,
});

/* ---------- careers ---------- */
export const jobOpenings = pgTable("job_openings", {
  id: id(), slug: text("slug").notNull().unique(), title: text("title").notNull(), department: text("department").notNull(), location: text("location").notNull(),
  employmentType: text("employment_type").notNull(), experience: text("experience").notNull(), summary: text("summary").notNull(), description: text("description").notNull(),
  status: text("status").notNull().default("Draft"), closesAt: text("closes_at").notNull().default(""), postedAt: ts("posted_at").notNull().defaultNow(), ...stamps,
});
export const jobApplications = pgTable("job_applications", {
  id: id(), ref: text("ref").notNull().unique(), jobId: uuid("job_id").references(() => jobOpenings.id, { onDelete: "set null" }), position: text("position").notNull(),
  name: text("name").notNull(), email: text("email").notNull(), phone: text("phone").notNull(), location: text("location").notNull(), experience: text("experience").notNull(),
  linkedin: text("linkedin").notNull().default(""), coverLetter: text("cover_letter").notNull().default(""), resumeKey: text("resume_key").notNull(), resumeName: text("resume_name").notNull(),
  resumeMime: text("resume_mime").notNull(), status: text("status").notNull().default("Applied"), notes: text("notes").notNull().default(""), consentAt: ts("consent_at").notNull(), ...stamps,
}, (t) => [index("job_apps_status").on(t.status), index("job_apps_job").on(t.jobId)]);

/* ---------- compliance & system ---------- */
export const cookieConsents = pgTable("cookie_consents", { id: id(), visitorId: text("visitor_id").notNull(), analytics: boolean("analytics").notNull(), marketing: boolean("marketing").notNull(), policyVersion: text("policy_version").notNull(), ...stamps });
export const privacyRequests = pgTable("privacy_requests", { id: id(), ref: text("ref").notNull().unique(), name: text("name").notNull(), email: text("email").notNull(), requestType: text("request_type").notNull(), message: text("message").notNull().default(""), status: text("status").notNull().default("New"), notes: text("notes").notNull().default(""), consentAt: ts("consent_at").notNull(), completedAt: ts("completed_at"), ...stamps });
export const activityLogs = pgTable("activity_logs", { id: id(), userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }), actor: text("actor").notNull(), action: text("action").notNull(), entity: text("entity").notNull(), entityId: text("entity_id").notNull().default(""), summary: text("summary").notNull(), createdAt: ts("created_at").notNull().defaultNow() }, (t) => [index("logs_created").on(t.createdAt)]);
export const websiteSettings = pgTable("website_settings", { id: serial("id").primaryKey(), key: text("key").notNull().unique(), value: text("value").notNull(), ...stamps });
export const emailOutbox = pgTable("email_outbox", { id: id(), to: text("to").notNull(), subject: text("subject").notNull(), body: text("body").notNull(), replyTo: text("reply_to").notNull().default(""), status: text("status").notNull(), error: text("error").notNull().default(""), ...stamps });
export const rateLimits = pgTable("rate_limits", { key: text("key").primaryKey(), count: integer("count").notNull(), resetAt: ts("reset_at").notNull() });
