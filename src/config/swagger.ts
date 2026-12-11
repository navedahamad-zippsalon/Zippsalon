import swaggerJsdoc from "swagger-jsdoc";
import swaggerUi from "swagger-ui-express";
import { Express } from "express";
import path from "path";
import { openapiSchemas } from "../docs/openapi/schemas";
import { openapiPaths } from "../docs/openapi/paths";
import { additionalOpenapiPaths } from "../docs/openapi/additional-paths";

const options = {
    definition: {
        openapi: "3.0.0",
        info: {
            title: "Zippsalon API",
            version: "1.0.0",
            description: "Production API documentation for Zippsalon backend",
        },
        servers: [
            {
                url: "/",
                description: "Current Server",
            },
            {
                url: "http://localhost:4000",
                description: "Local Development Server",
            },
            {
                url: "https://api.zippsalon.com",
                description: "Production",
            },
        ],
        tags: [
            { name: "Auth", description: "Authentication, user login, registration, password management, and JWT tokens" },
            { name: "Customer Authentication", description: "Customer OTP authentication and initial password setup" },
            { name: "Users", description: "User profiles, accounts, avatar upload, and salon profile completion" },
            { name: "Feed", description: "Salon social feed, posts, comments, likes, shares, views, and 24-hour stories" },
            { name: "Salons", description: "Salons management, branch outlets, addresses, operating hours, and contacts" },
            { name: "Bookings", description: "Appointment bookings, scheduling, service selection, and status updates" },
            { name: "Booking", description: "Booking lifecycle and booking-linked inventory consumption" },
            { name: "Direct Booking", description: "Public guest booking links, availability, customer lookup, Razorpay checkout, and owner link configuration" },
            { name: "Booking Finance", description: "Booking commissions, vendor wallet ledger, approval workflows, settlement reporting, and RazorpayX payouts" },
            { name: "Customers", description: "Customer management, search, salon mapping, and profile details" },
            { name: "Staff", description: "Salon staff and stylists management, roles, and attendance tracking" },
            { name: "Staff Attendance", description: "Staff check-in and check-out sessions, working duration, and attendance status" },
            { name: "Staff Leave", description: "Staff leave balances, requests, policies, and approval workflows" },
            { name: "Staff Payouts", description: "Staff payout summaries, deductions, and payout administration" },
            { name: "Notifications", description: "User notifications, read state, and partner app push tokens" },
            { name: "Partner App", description: "Mobile partner app aggregates for salon owners and staff" },
            { name: "Staff Availability", description: "Live staff booking availability and availability change history" },
            { name: "Staff Dashboard", description: "Live staff attendance, active service, checkout eligibility, and remaining slots" },
            { name: "Staff Schedule", description: "Staff shifts, daily schedules, booking totals, earnings, and appointment timeline" },
            { name: "Staff Slot Management", description: "Generated staff open slots and individual slot blocking" },
            { name: "Staff Service Management", description: "Assigned staff service start and completion lifecycle" },
            { name: "Services", description: "Salon service catalog, categories, pricing, durations, and combo packages" },
            { name: "Service Inventory Mapping", description: "Service-level mappings to dynamically configured inventory stock" },
            { name: "Inventory Consumption", description: "Booking inventory previews, completion deductions, and actual-usage adjustments" },
            { name: "Billing", description: "Independent invoice creation and management for completed bookings" },
            { name: "Billing Payments", description: "Invoice payment collection, history, and refund operations" },
            { name: "Billing Reports", description: "Billing revenue and outstanding balance reports" },
            { name: "GST", description: "GST tax configuration (CGST, SGST, IGST), tax calculations, and printable tax invoices" },
            { name: "Dashboard", description: "Business analytics, revenue summaries, appointments metrics, and attendance overview" },
            { name: "Reports", description: "Vendor, salon, branch, booking, revenue, staff, and review analytics" },
            { name: "Inventory - Vendor", description: "Vendor product listings, SKU catalog, and owned stock management" },
            { name: "Inventory - Catalog", description: "Product categories and brand management" },
            { name: "Inventory - Salon", description: "Salon in-house products and stock management" },
            { name: "Inventory - Admin", description: "Admin product overview, approval workflows, and low-stock alerts" },
            { name: "Upload", description: "File and media upload service for images, avatars, and attachments" },
            { name: "Generative AI", description: "AI hairstyle generation and transformation previews" },
            { name: "Leads", description: "Inquiry leads collection and status tracking pipeline" },
            { name: "RBAC", description: "Role-Based Access Control, navigation menus, and permission management" },
            { name: "WhatsApp", description: "Tenant WhatsApp messaging, contacts, templates, campaigns, and webhook" },
            { name: "WhatsApp Admin", description: "Provider configuration, pricing, system templates, and usage reporting" },
            { name: "Subscriptions", description: "Vendor plans, checkout, payment history, invoices, and entitlements" },
            { name: "Subscription Admin", description: "Plan, feature, subscriber, payment, invoice, and audit management" },
            { name: "Admin", description: "Administrative endpoints for salon approvals, content moderation, and reports" },
            { name: "Master Data", description: "Geographical master reference data for countries, states, and cities" },
            { name: "Settings", description: "Tenant-scoped SMTP and WhatsApp delivery configuration" },
            { name: "Tracking", description: "Admin-only CRM and customer app session, activity, location, and usage analytics" },
            { name: "Payments", description: "Razorpay orders, payment links, QR codes, reconciliation and payment status" },
            { name: "Razorpay Webhooks", description: "Signed platform and vendor Razorpay webhook events" },
            { name: "Billing Coupons", description: "Billing coupon visibility, availability and booking invoice coupon support" },
            { name: "Booking Engine", description: "Unified multi-channel booking creation and lifecycle" },
        ],
        components: {
            securitySchemes: {
                bearerAuth: {
                    type: "http",
                    scheme: "bearer",
                    bearerFormat: "JWT",
                },
            },
            schemas: openapiSchemas,
        },
        paths: { ...openapiPaths, ...additionalOpenapiPaths },
        "x-webhooks": {
            platform: { url: "/webhooks/razorpay", account: "PLATFORM", events: ["payment.authorized", "payment.captured", "payment.failed", "order.paid", "refund.created", "refund.processed", "refund.failed", "payment_link.paid", "payment_link.expired", "payment_link.cancelled", "qr_code.credited", "qr_code.closed", "payment.dispute.created", "payment.dispute.won", "payment.dispute.lost"] },
            vendor: { url: "/webhooks/razorpay/accounts/{configId}", account: "VENDOR", secret: "Per-vendor webhook secret" },
        },
        "x-socket-io": {
            endpoint: "/socket.io",
            authentication: {
                transport: "Socket.IO handshake",
                token: "JWT in auth.token or Authorization: Bearer header",
            },
            rooms: {
                salon: "salon:{salonId}",
                branch: "branch:{branchId}",
                availabilityDate: "salon:{salonId}:branch:{branchId|all}:date:{YYYY-MM-DD}",
                staff: "staff:{staffId}",
                booking: "booking:{bookingId}",
                global: "slot:global (SUPER_ADMIN only)",
            },
            clientEvents: {
                "slot:subscribe": "Subscribe to authorized room IDs; accepts salonIds, branchIds, staffIds, bookingIds, dateRooms [{ salonId, branchId?, date }], or global.",
                "slot:unsubscribe": "Leave the supplied rooms.",
                "slot:request-availability": "Request a sanitized snapshot using slug, date, serviceIds, and optional branchId/staffId.",
                "slot:availability:request": "Request a sanitized snapshot using slug, date, serviceIds, and optional branchId/staffId.",
                "slot:staff:availability:update": "Update an eligible staff member's individual slot using slotId, status (BUSY or AVAILABLE), and optional reason.",
            },
            serverEvents: [
                "slot:availability",
                "slot:availability:updated",
                "slot:staff:status:updated",
                "slot:staff:activated",
                "slot:staff:deactivated",
                "slot:reserved",
                "slot:booked",
                "slot:confirmed",
                "slot:in-progress",
                "slot:completed",
                "slot:cancelled",
                "slot:released",
                "slot:booking:confirmed",
                "slot:booking:in_progress",
                "slot:booking:completed",
                "slot:booking:cancelled",
                "slot:configuration:updated",
                "staff:attendance:updated",
                "notification:new",
            ],
            privacy: "Public salon and branch events omit customer details and booking IDs. Booking IDs are sent only to authorized staff and booking rooms.",
        },
        security: [
            {
                bearerAuth: [],
            },
        ],
    },
    apis: [
        path.join(__dirname, "../modules/**/*.routes.ts"),
        path.join(__dirname, "../modules/**/*.routes.js"),
    ],
};

export const swaggerSpec = swaggerJsdoc(options);

export const setupSwagger = (app: Express) => {
    app.get("/api-docs.json", (_req, res) => res.json(swaggerSpec));
    app.use(
        "/api-docs",
        swaggerUi.serve,
        swaggerUi.setup(swaggerSpec, {
            swaggerOptions: {
                persistAuthorization: true,
                displayRequestDuration: true,
                docExpansion: "list",
                filter: true,
                showExtensions: true,
                showCommonExtensions: true,
            },
            customSiteTitle: "Zippsalon API Documentation",
        })
    );
};
