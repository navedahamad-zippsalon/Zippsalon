import { reportDefinitions } from "../../modules/reports/reports.access";

type Method = "get" | "post" | "put" | "patch" | "delete";

type PathDefinition = [path: string, method: Method, summary: string, tag: string, body?: boolean];

const definitions: PathDefinition[] = [
  ["/api/v1/whatsapp/campaigns/preview", "post", "Preview eligible WhatsApp recipients and current estimated charges", "WhatsApp", true],
  ["/api/v1/whatsapp/campaigns/{id}/schedule", "post", "Schedule an owned draft WhatsApp campaign", "WhatsApp", true],
  ["/api/v1/whatsapp/campaigns/{id}", "delete", "Safely delete a draft or archive a campaign with message/billing history", "WhatsApp"],
  ["/api/v1/admin/whatsapp/campaigns/{id}", "delete", "Safely delete a draft or archive a campaign while preserving its history", "WhatsApp Admin"],
  ["/api/v1/whatsapp/messages/{id}", "get", "Get an owned WhatsApp message with masked recipient details", "WhatsApp"],
  ["/api/v1/whatsapp/status", "get", "Get WhatsApp configuration status for an authorized salon", "WhatsApp"],
  ["/api/v1/whatsapp/readiness", "get", "Check vendor campaign sending readiness", "WhatsApp"],
  ["/api/v1/whatsapp/contacts/{id}/messages", "get", "List paginated messages for an owned contact", "WhatsApp"],
  ["/api/v1/whatsapp/campaigns/{id}", "get", "Get an owned campaign and billing summary", "WhatsApp"],
  ["/api/v1/whatsapp/campaigns/{id}", "put", "Edit an owned draft campaign", "WhatsApp", true],
  ["/api/v1/whatsapp/campaigns/{id}/messages", "get", "List messages for an owned campaign", "WhatsApp"],
  ["/api/v1/whatsapp/campaigns/{id}/analytics", "get", "Get analytics for an owned campaign", "WhatsApp"],
  ["/api/v1/whatsapp/messages", "get", "List paginated WhatsApp messages", "WhatsApp"],
  ["/api/v1/whatsapp/analytics", "get", "Get WhatsApp campaign analytics", "WhatsApp"],
  ["/api/v1/admin/whatsapp/config/status", "get", "Get WhatsApp configuration health status", "WhatsApp Admin"],
  ["/api/v1/admin/whatsapp/templates/{id}/submit", "post", "Submit a WhatsApp template to Meta", "WhatsApp Admin"],
  ["/api/v1/admin/whatsapp/campaigns/{id}", "get", "Get an administrative campaign detail", "WhatsApp Admin"],
  ["/api/v1/admin/whatsapp/analytics", "get", "Get global WhatsApp analytics", "WhatsApp Admin"],
  ["/api/v1/admin/whatsapp/webhooks", "get", "List paginated WhatsApp webhook events", "WhatsApp Admin"],
  ["/api/v1/admin/whatsapp/webhooks/{id}", "get", "Inspect a WhatsApp webhook event", "WhatsApp Admin"],
  ["/api/v1/admin/whatsapp/webhooks/{id}/retry", "post", "Retry an unprocessed WhatsApp webhook event", "WhatsApp Admin"],
  ["/api/v1/whatsapp/billing", "get", "View WhatsApp billing for the authenticated vendor", "WhatsApp"],
  ["/api/v1/admin/whatsapp/billing", "get", "Filter WhatsApp campaign billing across vendors", "WhatsApp Admin"],
  ["/api/v1/advertisements", "get", "List active advertisements for the authenticated audience", "Advertisements"],
  ["/api/v1/admin/advertisements", "get", "List advertisements for administrators", "Admin"],
  ["/api/v1/admin/advertisements", "post", "Create an advertisement", "Admin", true],
  ["/api/v1/admin/advertisements/{id}", "get", "Get advertisement details", "Admin"],
  ["/api/v1/admin/advertisements/{id}", "put", "Update an advertisement", "Admin", true],
  ["/api/v1/admin/advertisements/{id}", "delete", "Soft-delete an advertisement", "Admin"],
  ["/api/v1/admin/advertisements/{id}/status", "patch", "Change advertisement status", "Admin", true],
  ["/api/v1/admin/advertisements/reorder", "put", "Reorder advertisements atomically", "Admin", true],
  ["/api/v1/customer/coupons", "get", "List applicable customer coupons", "Customer"],
  ["/api/v1/customer/coupons/validate", "post", "Validate a coupon for a booking", "Customer", true],
  ["/api/v1/customer/coupons/apply", "post", "Apply a coupon to an unpaid customer booking", "Customer", true],
  ["/api/v1/customer/coupons/remove", "delete", "Remove a coupon from an unpaid customer booking", "Customer", true],
  ["/api/v1/customer/salons/{salonId}/reviews", "get", "List salon reviews", "Customer"],
  ["/api/v1/customer/staff/{staffId}/reviews", "get", "List staff reviews", "Customer"],
  ["/api/v1/customer/reviews", "get", "List the authenticated customer's reviews", "Customer"],
  ["/api/v1/customer/reviews", "post", "Create a review for a completed booking", "Customer", true],
  ["/api/v1/customer/reviews/{id}", "get", "Get an owned customer review", "Customer"],
  ["/api/v1/customer/reviews/{id}", "put", "Update the customer review", "Customer", true],
  ["/api/v1/customer/reviews/{id}", "delete", "Delete the customer review", "Customer"],
  ["/api/v1/customer/bookings/{bookingId}/review-eligibility", "get", "Check review eligibility after payment or finalized billing", "Customer"],
  ["/api/v1/customer/bookings/{bookingId}/reviews", "get", "Get booking review status and eligible services", "Customer"],
  ["/api/v1/admin/reviews", "get", "Search and filter salon reviews", "Review Management"],
  ["/api/v1/admin/reviews/{id}", "get", "Get a review and its moderation audit history", "Review Management"],
  ["/api/v1/admin/reviews/{id}", "delete", "Soft-delete a review with moderation audit history", "Review Management", true],
  ["/api/v1/admin/reviews/{id}/status", "patch", "Publish, hide, or reject a review", "Review Management", true],
  ["/api/v1/admin/reviews/{id}/approve", "patch", "Approve a pending review", "Review Management", true],
  ["/api/v1/admin/reviews/{id}/hide", "patch", "Hide a review from public listings", "Review Management", true],
  ["/api/v1/admin/reviews/{id}/reject", "patch", "Reject a review", "Review Management", true],
  ["/api/v1/admin/reviews/{id}/restore", "patch", "Restore a hidden or rejected review", "Review Management", true],
  ["/api/v1/admin/reviews/{id}/visibility", "patch", "Update review visibility", "Review Management", true],
  ["/api/v1/admin/reviews/summary", "get", "Get review and moderation summary metrics", "Review Management"],
  ["/api/v1/admin/reviews/salons", "get", "List salons with review rating summaries", "Review Management"],
  ["/api/v1/admin/reviews/moderation-requests", "get", "List salon-owner review moderation requests", "Review Management"],
  ["/api/v1/admin/reviews/moderation-requests/{requestId}/approve", "patch", "Approve a salon-owner moderation request", "Review Management", true],
  ["/api/v1/admin/reviews/moderation-requests/{requestId}/reject", "patch", "Reject a salon-owner moderation request", "Review Management", true],
  ["/api/v1/vendor/reviews/{id}/moderation-request", "post", "Request review moderation for an owned salon", "Vendor", true],
  ["/api/v1/vendor/reviews/{id}/moderation-requests", "get", "Get moderation request history for an owned review", "Vendor"],
  ["/api/v1/public/salons/{salonId}/reviews", "get", "List public salon and service reviews with separate ratings", "Public"],
  ["/api/v1/public/services/{serviceId}/reviews", "get", "List public reviews for a service", "Public"],
  ["/api/v1/customer/wallet", "get", "Get the customer wallet balance", "Customer"],
  ["/api/v1/customer/wallet/transactions", "get", "List customer wallet transactions", "Customer"],
  ["/api/v1/customer/referral", "get", "Get customer referral records", "Customer"],
  ["/api/v1/customer/referral/history", "get", "Get customer referral history", "Customer"],
  ["/api/v1/customer/referral", "post", "Create a customer referral code", "Customer"],
  ["/api/v1/customer/referral/validate", "post", "Validate a referral code", "Customer", true],
  ["/api/v1/customer/referral/apply", "post", "Apply a referral code", "Customer", true],
  ["/api/v1/customer/advertisements", "get", "List active advertisements", "Customer"],
  ["/api/v1/customer/addresses", "get", "List saved customer addresses", "Customer"],
  ["/api/v1/customer/addresses", "post", "Create a saved customer address", "Customer", true],
  ["/api/v1/customer/addresses/{id}", "put", "Update a saved customer address", "Customer", true],
  ["/api/v1/customer/addresses/{id}", "delete", "Delete a saved customer address", "Customer"],
  ["/api/v1/customer/addresses/{id}/default", "patch", "Set a saved address as default", "Customer"],
  ["/api/v1/customer/me", "put", "Update the customer profile", "Customer", true],
  ["/api/v1/customer/me/permissions", "get", "Get customer permissions", "Customer"],
  ["/api/v1/customer/me/menu", "get", "Get the customer menu", "Customer"],
  ["/api/v1/customer/salons", "get", "List salons associated with the customer", "Customer"],
  ["/api/v1/customer/branches", "get", "List branches associated with the customer", "Customer"],
  ["/api/v1/customer/services", "get", "List customer-visible salon services", "Customer"],
  ["/api/v1/customer/products", "get", "List customer-visible products", "Customer"],
  ["/api/v1/customer/bookings", "get", "List customer bookings", "Customer"],
  ["/api/v1/customer/bookings", "post", "Create a customer booking", "Customer", true],
  ["/api/v1/customer/bookings/{id}/cancel", "post", "Cancel a customer booking", "Customer"],
  ["/api/v1/subscriptions/change-plan", "post", "Change the vendor subscription plan", "Subscriptions", true],
  ["/api/v1/admin/settings/smtp", "get", "Get SMTP settings", "Settings"],
  ["/api/v1/admin/settings/smtp", "post", "Create SMTP settings", "Settings", true],
  ["/api/v1/admin/settings/smtp", "put", "Update SMTP settings", "Settings", true],
  ["/api/v1/admin/settings/smtp/test", "post", "Test SMTP settings", "Settings", true],
  ["/api/v1/admin/settings/smtp/test-email", "post", "Send an SMTP test email", "Settings", true],
  ["/api/v1/admin/settings/smtp", "delete", "Delete SMTP settings", "Settings"],
  ["/api/v1/admin/settings/whatsapp", "get", "Get WhatsApp delivery settings", "Settings"],
  ["/api/v1/admin/settings/whatsapp", "post", "Create WhatsApp delivery settings", "Settings", true],
  ["/api/v1/admin/settings/whatsapp", "put", "Update WhatsApp delivery settings", "Settings", true],
  ["/api/v1/admin/settings/whatsapp/test", "post", "Test WhatsApp delivery settings", "Settings", true],
  ["/api/v1/admin/settings/whatsapp/test-message", "post", "Send a WhatsApp test message", "Settings", true],
  ["/api/v1/admin/settings/whatsapp", "delete", "Delete WhatsApp delivery settings", "Settings"],
  ["/api/v1/config/smtp", "get", "Get SMTP settings", "Settings"],
  ["/api/v1/config/smtp", "post", "Create SMTP settings", "Settings", true],
  ["/api/v1/config/smtp", "put", "Update SMTP settings", "Settings", true],
  ["/api/v1/config/smtp", "delete", "Delete SMTP settings", "Settings"],
  ["/api/v1/config/smtp/test", "post", "Test SMTP settings", "Settings", true],
  ["/api/v1/config/smtp/test-email", "post", "Send an SMTP test email", "Settings", true],
  ["/api/v1/config/smtp/status", "patch", "Change SMTP status", "Settings", true],
  ["/api/v1/config/whatsapp", "get", "Get WhatsApp settings", "Settings"],
  ["/api/v1/config/whatsapp", "post", "Create WhatsApp settings", "Settings", true],
  ["/api/v1/config/whatsapp", "put", "Update WhatsApp settings", "Settings", true],
  ["/api/v1/config/whatsapp", "delete", "Delete WhatsApp settings", "Settings"],
  ["/api/v1/config/whatsapp/test", "post", "Test WhatsApp settings", "Settings", true],
  ["/api/v1/config/whatsapp/test-message", "post", "Send a WhatsApp test message", "Settings", true],
  ["/api/v1/config/whatsapp/status", "patch", "Change WhatsApp status", "Settings", true],
  ["/api/v1/tracking/heartbeat", "post", "Update the authenticated user's active tracking session", "Tracking", true],
  ["/api/v1/tracking/activity", "post", "Record a meaningful CRM or customer app activity", "Tracking", true],
  ["/api/v1/tracking/logout", "post", "Close the authenticated user's tracking session", "Tracking", true],
  ["/api/v1/tracking/overview", "get", "Get global login and usage analytics", "Tracking"],
  ["/api/v1/tracking/users", "get", "List tracked users with paginated usage summaries", "Tracking"],
  ["/api/v1/tracking/users/{userId}", "get", "Get a user's tracking sessions and activity", "Tracking"],
  ["/api/v1/tracking/sessions", "get", "List paginated tracking sessions", "Tracking"],
  ["/api/v1/tracking/activity", "get", "List paginated tracking activity", "Tracking"],
  ["/api/v1/tracking/menu-usage", "get", "Get CRM menu usage analytics", "Tracking"],
  ["/api/v1/tracking/customer-app", "get", "Get customer app screen usage analytics", "Tracking"],
  ["/api/v1/tracking/customer-app-usage", "get", "Get customer app screen usage analytics", "Tracking"],
  ["/api/v1/tracking/vendors", "get", "List vendor tracking summaries", "Tracking"],
  ["/api/v1/tracking/vendors/{id}", "get", "Get vendor tracking history", "Tracking"],
  ["/api/v1/tracking/staff", "get", "List staff tracking summaries", "Tracking"],
  ["/api/v1/tracking/staff/{id}", "get", "Get staff tracking history", "Tracking"],
  ["/api/v1/tracking/customers", "get", "List customer app tracking summaries", "Tracking"],
  ["/api/v1/tracking/customers/{id}", "get", "Get customer tracking history", "Tracking"],
  ["/api/v1/tracking/location-device", "get", "List approximate location and device history", "Tracking"],
  ["/api/v1/tracking/analytics", "get", "Get daily, weekly, or monthly tracking analytics", "Tracking"],
  ["/api/v1/tracking/export", "get", "Stream filtered tracking data as CSV", "Tracking"],
];

export const additionalOpenapiPaths: Record<string, Record<string, unknown>> = {};
additionalOpenapiPaths["/api/v1/admin/slot-configuration"] = {
  get: {
    summary: "Get global booking slot settings",
    description: "Super Admin only. Returns the platform-wide slot interval, post-service buffer, advance-booking limit, pending reservation expiry, and realtime availability switch.",
    tags: ["Admin"],
    security: [{ bearerAuth: [] }],
    responses: {
      "200": { description: "Current global slot configuration." },
      "401": { description: "Authentication required." },
      "403": { description: "Super Admin role required." },
    },
  },
  patch: {
    summary: "Update global booking slot settings",
    description: "Super Admin only. Changes apply to booking availability and confirmation; salon and staff working schedules are not overwritten.",
    tags: ["Admin"],
    security: [{ bearerAuth: [] }],
    requestBody: {
      required: true,
      content: {
        "application/json": {
          schema: {
            type: "object",
            minProperties: 1,
            additionalProperties: false,
            properties: {
              slotIntervalMinutes: { type: "integer", enum: [15, 30, 45, 60] },
              bufferMinutes: { type: "integer", minimum: 0, maximum: 180 },
              maximumAdvanceBookingDays: { type: "integer", minimum: 1, maximum: 365 },
              reservationExpiryMinutes: { type: "integer", minimum: 1, maximum: 1440, default: 15 },
              realtimeEnabled: { type: "boolean" },
            },
          },
        },
      },
    },
    responses: {
      "200": { description: "Updated global slot configuration." },
      "400": { description: "Invalid setting values or empty update." },
      "401": { description: "Authentication required." },
      "403": { description: "Super Admin role required." },
    },
  },
};
additionalOpenapiPaths["/api/v1/customer/auth/setup-password"] = {
  post: {
    summary: "Configure an initial customer password",
    description: "Requires an authenticated customer account without a configured password. This endpoint cannot replace an existing password; use the existing password-management endpoints for password changes and recovery.",
    tags: ["Customer Authentication"],
    security: [{ bearerAuth: [] }],
    requestBody: {
      required: true,
      content: {
        "application/json": {
          schema: {
            type: "object",
            required: ["password", "confirmPassword"],
            properties: {
              password: {
                type: "string",
                minLength: 8,
                maxLength: 128,
                format: "password",
                description: "Must include lowercase, uppercase, numeric, and symbol characters.",
              },
              confirmPassword: { type: "string", format: "password" },
            },
          },
        },
      },
    },
    responses: {
      "200": { description: "Initial password configured; profile completion status returned." },
      "400": { description: "Password does not meet strength requirements or confirmation does not match." },
      "401": { description: "Authentication required." },
      "403": { description: "A customer account is required." },
      "409": { description: "The account already has a configured password." },
    },
  },
};
additionalOpenapiPaths["/api/v1/languages"] = {
  get: {
    summary: "List supported application languages",
    tags: ["Languages"],
    security: [],
    responses: { "200": { description: "English, Hindi, and Hinglish language options" } },
  },
};
additionalOpenapiPaths["/api/v1/customer/salons/top-rated"] = {
  get: {
    summary: "List top-rated salons with active paid subscriptions",
    description: "Returns active root salons with published reviews and active paid owner subscriptions. Search matches salon name, city, or street address; optional coordinates include salon distance.",
    tags: ["Customer"],
    security: [{ bearerAuth: [] }],
    parameters: [
      { name: "page", in: "query", schema: { type: "integer", minimum: 1, default: 1 } },
      { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100, default: 10 } },
      { name: "search", in: "query", schema: { type: "string", maxLength: 120 }, description: "Matches salon name, city, or address line 1; blank values are ignored." },
      { name: "categoryId", in: "query", schema: { type: "string", format: "uuid" } },
      { name: "category", in: "query", schema: { type: "string", maxLength: 120 } },
      { name: "latitude", in: "query", schema: { type: "number", minimum: -90, maximum: 90 } },
      { name: "longitude", in: "query", schema: { type: "number", minimum: -180, maximum: 180 } },
    ],
    responses: {
      "200": { description: "Paginated top-rated salons with optional distance." },
      "400": { description: "Invalid search, coordinates, pagination, or service category filter." },
      "401": { description: "Authentication required." },
      "500": { description: "Unable to load top-rated salons." },
    },
  },
};

additionalOpenapiPaths["/api/v1/customer/availability"] = {
  get: {
    summary: "Get available appointment slots for a salon or branch",
    description: "Uses the selected local appointment date, applicable weekly operating hours, service duration, staff schedules, attendance, and staff-specific bookings. Unpaid pending bookings reserve staff time for the configured expiry window; confirmation does not release a reservation. Completion, cancellation, and no-show release it. The public response contains no customer details.",
    tags: ["Customer"],
    security: [{ bearerAuth: [] }],
    parameters: [
      { in: "query", name: "salonId", required: true, schema: { type: "string", format: "uuid" } },
      { in: "query", name: "branchId", schema: { type: "string", format: "uuid" } },
      { in: "query", name: "appointmentDate", schema: { type: "string", format: "date" } },
      { in: "query", name: "date", schema: { type: "string", format: "date", description: "Backward-compatible alias for appointmentDate" } },
      { in: "query", name: "serviceIds", required: true, schema: { type: "string", example: "uuid1,uuid2" } },
      { in: "query", name: "staffId", schema: { type: "string" } },
      { in: "query", name: "includeStaffAvailability", schema: { type: "boolean", default: false } },
    ],
    responses: {
      "200": { description: "Available and unavailable appointment slots with applicable operating hours." },
      "400": { description: "Invalid salon, date, service, branch, or staff parameters." },
      "409": { description: "Working hours are missing or unavailable for the selected date." },
      "401": { description: "Authentication required." },
      "403": { description: "Availability permission denied." },
    },
    "x-socket-io": {
      clientEvents: [
        { event: "slot:subscribe", payload: { dateRooms: [{ salonId: "uuid", branchId: "uuid (optional)", date: "YYYY-MM-DD" }] } },
        { event: "slot:unsubscribe", payload: { dateRooms: [{ salonId: "uuid", branchId: "uuid (optional)", date: "YYYY-MM-DD" }] } },
        { event: "slot:request-availability", payload: { slug: "booking-link", branchId: "uuid (optional)", date: "YYYY-MM-DD", serviceIds: ["uuid"], staffId: "uuid | ANY_AVAILABLE (optional)" } },
      ],
      serverEvents: [
        { event: "slot:availability", payload: { salonId: "uuid", branchId: "uuid | null", staffId: "uuid | null", date: "YYYY-MM-DD", status: "updated status", updatedAt: "ISO-8601" } },
        { event: "slot:reserved", payload: { salonId: "uuid", branchId: "uuid | null", staffId: "uuid", date: "YYYY-MM-DD", startAt: "ISO-8601", endAt: "ISO-8601", bookingStatus: "PENDING" } },
        { event: "slot:booked", payload: { salonId: "uuid", branchId: "uuid | null", staffId: "uuid", date: "YYYY-MM-DD", startAt: "ISO-8601", endAt: "ISO-8601", bookingStatus: "PENDING" } },
        { event: "slot:confirmed | slot:completed | slot:cancelled | slot:released", payload: { salonId: "uuid", branchId: "uuid | null", staffId: "uuid", date: "YYYY-MM-DD", startAt: "ISO-8601", endAt: "ISO-8601", bookingStatus: "BookingStatus" } },
      ],
    },
  },
};

additionalOpenapiPaths["/api/v1/direct-booking-links/{salonId}"] = {
  get: {
    summary: "Get direct booking links configured for an owned salon",
    tags: ["Direct Booking"],
    security: [{ bearerAuth: [] }],
    parameters: [{ in: "path", name: "salonId", required: true, schema: { type: "string", format: "uuid" } }],
    responses: { "200": { description: "Configured salon and branch booking links" }, "403": { description: "Salon access denied" } },
  },
  put: {
    summary: "Create or update a salon or branch direct booking link",
    tags: ["Direct Booking"],
    security: [{ bearerAuth: [] }],
    parameters: [{ in: "path", name: "salonId", required: true, schema: { type: "string", format: "uuid" } }],
    requestBody: { required: true, content: { "application/json": { schema: { type: "object", properties: { branchId: { type: "string", nullable: true }, isActive: { type: "boolean" }, whatsappMessage: { type: "string", nullable: true } } } } } },
    responses: { "200": { description: "Link and public URL returned" } },
  },
};
additionalOpenapiPaths["/api/v1/direct-booking-links/{linkId}/regenerate"] = {
  post: { summary: "Regenerate a direct booking link slug", tags: ["Direct Booking"], security: [{ bearerAuth: [] }], parameters: [{ in: "path", name: "linkId", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "New link and public URL" } } },
};
additionalOpenapiPaths["/api/v1/direct-booking-links/{linkId}/status"] = {
  patch: { summary: "Activate or deactivate a direct booking link", tags: ["Direct Booking"], security: [{ bearerAuth: [] }], parameters: [{ in: "path", name: "linkId", required: true, schema: { type: "string", format: "uuid" } }], requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["isActive"], properties: { isActive: { type: "boolean" } } } } } }, responses: { "200": { description: "Updated link" } } },
};
additionalOpenapiPaths["/api/v1/direct-booking-links/{linkId}/whatsapp"] = {
  get: { summary: "Generate a WhatsApp sharing link and message", tags: ["Direct Booking"], security: [{ bearerAuth: [] }], parameters: [{ in: "path", name: "linkId", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Mobile and desktop WhatsApp sharing URLs" } } },
};
additionalOpenapiPaths["/api/v1/public/booking/{slug}"] = {
  get: { summary: "Get public salon and booking-link details", tags: ["Direct Booking"], security: [], parameters: [{ in: "path", name: "slug", required: true, schema: { type: "string" } }], responses: { "200": { description: "Public salon details" }, "404": { description: "Inactive or unknown booking link" } } },
};
additionalOpenapiPaths["/api/v1/public/booking/{slug}/services"] = {
  get: { summary: "List active public services", tags: ["Direct Booking"], security: [], parameters: [{ in: "path", name: "slug", required: true, schema: { type: "string" } }, { in: "query", name: "branchId", schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Active services" } } },
};
additionalOpenapiPaths["/api/v1/public/booking/{slug}/staff"] = {
  get: { summary: "List public available staff", tags: ["Direct Booking"], security: [], parameters: [{ in: "path", name: "slug", required: true, schema: { type: "string" } }, { in: "query", name: "branchId", schema: { type: "string", format: "uuid" } }, { in: "query", name: "serviceIds", schema: { type: "string" } }], responses: { "200": { description: "Staff list including Any Available Staff" } } },
};
additionalOpenapiPaths["/api/v1/public/booking/{slug}/availability"] = {
  get: { summary: "Get available direct-booking slots", description: "Unpaid pending bookings reserve only the assigned staff member for the configured expiry window; confirmed and in-progress bookings remain reserved for the full service duration. Confirmation does not release a reservation; completion and cancellation do. Availability is validated again when a booking is confirmed.", tags: ["Direct Booking"], security: [], parameters: [{ in: "path", name: "slug", required: true, schema: { type: "string" } }, { in: "query", name: "branchId", schema: { type: "string", format: "uuid" } }, { in: "query", name: "serviceIds", required: true, schema: { type: "string" } }, { in: "query", name: "staffId", schema: { type: "string" } }, { in: "query", name: "date", schema: { type: "string", format: "date" } }, { in: "query", name: "appointmentDate", schema: { type: "string", format: "date" } }, { in: "query", name: "includeStaffAvailability", schema: { type: "boolean", default: false } }], responses: { "200": { description: "Available and unavailable time slots, opening hours, duration, per-staff slot statuses when requested, and configurable interval" }, "409": { description: "Configured salon or branch operating hours are unavailable." } } },
};
additionalOpenapiPaths["/api/v1/public/booking/check-customer"] = {
  post: { summary: "Check whether a mobile number exists for a salon", tags: ["Direct Booking"], security: [], requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["mobile", "salonId"], properties: { mobile: { type: "string" }, salonId: { type: "string", format: "uuid" } } } } } }, responses: { "200": { description: "Boolean existence result without exposing customer details" } } },
};
additionalOpenapiPaths["/api/v1/public/booking/create"] = {
  post: { summary: "Create a guest direct-link booking", tags: ["Direct Booking"], security: [], requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["slug", "customer", "services", "bookingDate", "startTime", "paymentMethod"], properties: { slug: { type: "string" }, branchId: { type: "string", nullable: true }, customer: { type: "object", required: ["mobile"], properties: { mobile: { type: "string" }, firstName: { type: "string" }, lastName: { type: "string" }, gender: { type: "string" }, age: { type: "integer" }, address: { type: "string" } } }, services: { type: "array", items: { type: "object", required: ["serviceId"], properties: { serviceId: { type: "string", format: "uuid" } } } }, staffId: { type: "string" }, bookingDate: { type: "string", format: "date" }, startTime: { type: "string", example: "15:00" }, paymentMethod: { type: "string", enum: ["pay_later", "pay_online"] }, idempotencyKey: { type: "string" }, source: { type: "string", enum: ["DIRECT_LINK", "WHATSAPP"] } } } } } }, responses: { "201": { description: "Guest booking created with appointmentLocalDate, startTime, durationMinutes, and service-duration-derived endTime; Razorpay checkout is returned for pay_online" } } },
};
additionalOpenapiPaths["/api/v1/public/booking/verify-payment"] = {
  post: { summary: "Verify Razorpay payment signature for a guest booking", description: "Rechecks the assigned staff member's schedule, salon or branch hours, and overlapping confirmed or in-progress appointments before confirming the booking.", tags: ["Direct Booking"], security: [], requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["bookingId", "razorpayOrderId", "razorpayPaymentId", "razorpaySignature"], properties: { bookingId: { type: "string", format: "uuid" }, razorpayOrderId: { type: "string" }, razorpayPaymentId: { type: "string" }, razorpaySignature: { type: "string" } } } } } }, responses: { "200": { description: "Verified payment status" }, "400": { description: "Invalid signature" }, "409": { description: "Booking is cancelled, past, or the selected staff time is no longer available." } } },
};
additionalOpenapiPaths["/api/v1/languages/coverage"] = {
  get: {
    summary: "Report translation coverage and missing translation keys",
    tags: ["Languages"],
    security: [],
    responses: { "200": { description: "Translation key totals, per-language coverage, and missing keys" } },
  },
};
additionalOpenapiPaths["/api/v1/me/language"] = {
  get: {
    summary: "Get the authenticated user's saved language",
    tags: ["Languages"],
    security: [{ bearerAuth: [] }],
    responses: { "200": { description: "Saved language preference" }, "401": { description: "Unauthorized" } },
  },
  put: {
    summary: "Update the authenticated user's language preference",
    tags: ["Languages"],
    security: [{ bearerAuth: [] }],
    requestBody: {
      required: true,
      content: { "application/json": { schema: { type: "object", required: ["language"], properties: { language: { type: "string", enum: ["en", "hi", "hi-Latn", "hi-en"], description: "hi-en is accepted as a backward-compatible alias for hi-Latn." } } } } },
    },
    responses: { "200": { description: "Language preference updated" }, "400": { description: "Unsupported language" }, "401": { description: "Unauthorized" } },
  },
};
additionalOpenapiPaths["/api/v1/settings/languages"] = {
  get: {
    summary: "Get available languages and the authenticated user's selected language",
    tags: ["Languages"],
    security: [{ bearerAuth: [] }],
    responses: {
      "200": { description: "Available languages, the default language, and the saved user language" },
      "401": { description: "Authentication required" },
    },
  },
};
additionalOpenapiPaths["/api/v1/settings/language"] = {
  get: {
    summary: "Get the authenticated user's saved language",
    tags: ["Languages"],
    security: [{ bearerAuth: [] }],
    responses: { "200": { description: "Saved language preference" }, "401": { description: "Unauthorized" } },
  },
  put: {
    summary: "Update the authenticated user's language preference",
    tags: ["Languages"],
    security: [{ bearerAuth: [] }],
    requestBody: {
      required: true,
      content: { "application/json": { schema: { type: "object", required: ["language"], properties: { language: { type: "string", enum: ["en", "hi", "hi-Latn", "hi-en"] } } } } },
    },
    responses: { "200": { description: "Language preference updated" }, "400": { description: "Unsupported language" }, "401": { description: "Unauthorized" } },
  },
};

const reportParameters = ["vendorId", "salonId", "branchId", "countryId", "cityId", "startDate", "endDate", "status"].map((name) => ({
  name,
  in: "query",
  required: false,
  schema: { type: "string", ...(name.endsWith("Date") ? { format: "date" } : {}) },
}));

additionalOpenapiPaths["/api/v1/reports/analytics"] = {
  get: {
    summary: "Get vendor and salon analytics",
    tags: ["Reports"],
    security: [{ bearerAuth: [] }],
    parameters: reportParameters,
    responses: { "200": { description: "Analytics report" }, "400": { description: "Validation error" }, "401": { description: "Unauthorized" }, "403": { description: "Forbidden" } },
  },
};
additionalOpenapiPaths["/api/v1/reports/filters"] = {
  get: {
    summary: "Get cascading report filter options",
    tags: ["Reports"],
    security: [{ bearerAuth: [] }],
    parameters: reportParameters.filter((parameter) => !["startDate", "endDate", "status"].includes(parameter.name)),
    responses: { "200": { description: "Report filter options" }, "400": { description: "Validation error" }, "401": { description: "Unauthorized" }, "403": { description: "Forbidden" } },
  },
};
additionalOpenapiPaths["/api/v1/reports/available"] = {
  get: {
    summary: "Discover available reports from authorized salon data",
    description: "Returns report types supported by the controlled report registry and visible to the authenticated user. Counts are scoped to authorized locations; empty reports remain available with dataAvailable=false. Export formats are omitted when reports.export is not granted.",
    tags: ["Reports"],
    security: [{ bearerAuth: [] }],
    parameters: reportParameters,
    responses: {
      "200": { description: "Available reports with record counts, data availability, source, and permitted export formats." },
      "400": { description: "Invalid location or date filters." },
      "401": { description: "Authentication required." },
      "403": { description: "Reports permission, module entitlement, or location access denied." },
    },
  },
};

const reportApiParameters = [
  ...reportParameters,
  ...["staffId", "customerId", "serviceId", "productId", "categoryId", "bookingId", "invoiceId", "search", "status", "bookingStatus", "attendanceStatus", "paymentStatus", "transactionStatus", "paymentMethod", "bookingSource", "designation", "timezone"].map((name) => ({
    name,
    in: "query",
    required: false,
    schema: { type: "string" },
  })),
  { name: "period", in: "query", required: false, schema: { type: "string", enum: ["today", "yesterday", "last7days", "last30days", "thisWeek", "lastWeek", "thisMonth", "lastMonth", "custom"] } },
  { name: "page", in: "query", required: false, schema: { type: "integer", minimum: 1, default: 1 } },
  { name: "limit", in: "query", required: false, schema: { type: "integer", minimum: 1, maximum: 100, default: 20 } },
];

additionalOpenapiPaths["/api/v1/reports/whatsapp/status"] = {
  get: {
    summary: "Check report-sharing availability",
    description: "Reports WhatsApp Web sharing is available for authorized users. Meta document delivery is available only when an authorized salon has a connected Meta WhatsApp Business phone number.",
    tags: ["Reports"],
    security: [{ bearerAuth: [] }],
    parameters: reportParameters,
    responses: {
      "200": { description: "Web and Meta report-sharing configuration status." },
      "401": { description: "Authentication required." },
      "403": { description: "Reports access or location access denied." },
    },
  },
};

for (const report of reportDefinitions) {
  const path = `/api/v1/reports${report.path}`;
  additionalOpenapiPaths[path] = {
    get: {
      summary: `Get ${report.label.toLowerCase()} report`,
      description: `Requires the Reports module, ${report.reportPermission}, and ${report.modulePermission}. Results are salon/branch scoped and paginated where the report contains detailed records.`,
      tags: ["Reports"],
      security: [{ bearerAuth: [] }],
      parameters: reportApiParameters,
      responses: {
        "200": { description: "Report data with actual database records and pagination metadata where applicable." },
        "400": { description: "Invalid filters or date range." },
        "401": { description: "Authentication required." },
        "403": { description: "Report permission, module entitlement, or location access denied." },
      },
    },
  };
  additionalOpenapiPaths[`${path}/export`] = {
    get: {
      summary: `Export ${report.label.toLowerCase()} report`,
      description: `Requires the same report permissions plus reports.export. Applies report filters and generates a downloadable file without exposing internal record IDs.`,
      tags: ["Reports"],
      security: [{ bearerAuth: [] }],
      parameters: [
        ...reportApiParameters,
        { name: "format", in: "query", required: false, schema: { type: "string", enum: ["csv", "xlsx", "pdf", "html"], default: "csv" } },
      ],
      responses: {
        "200": {
          description: "Downloadable CSV, XLSX, PDF, or print-friendly HTML report.",
          content: {
            "text/csv": { schema: { type: "string", format: "binary" } },
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": { schema: { type: "string", format: "binary" } },
            "application/pdf": { schema: { type: "string", format: "binary" } },
            "text/html": { schema: { type: "string", format: "binary" } },
          },
        },
        "400": { description: "Invalid filters or export format." },
        "401": { description: "Authentication required." },
        "403": { description: "Export permission, module entitlement, or location access denied." },
      },
    },
  };
  additionalOpenapiPaths[`${path}/whatsapp/share`] = {
    get: {
      summary: `Prepare ${report.label.toLowerCase()} for WhatsApp Web`,
      description: "Returns a prefilled WhatsApp Web message and the authenticated export path. WhatsApp Web cannot attach a locally downloaded file automatically; download the report and attach it in the chat.",
      tags: ["Reports"],
      security: [{ bearerAuth: [] }],
      parameters: [
        ...reportApiParameters,
        { name: "recipient", in: "query", required: false, schema: { type: "string", example: "+919876543210" } },
        { name: "format", in: "query", required: false, schema: { type: "string", enum: ["csv", "xlsx", "pdf", "html"], default: "pdf" } },
      ],
      responses: {
        "200": { description: "Prefilled WhatsApp Web URL, report summary, and authenticated download path." },
        "400": { description: "Invalid recipient or report filters." },
        "403": { description: "Report view, export, module, or location access denied." },
      },
    },
  };
  additionalOpenapiPaths[`${path}/whatsapp`] = {
    post: {
      summary: `Send ${report.label.toLowerCase()} through Meta WhatsApp`,
      description: "Uploads a complete PDF or XLSX report to the configured Meta WhatsApp Cloud API and submits it as a document. Direct attachments are limited to 500 records and 15 MiB; larger reports remain available through the normal streaming export and WhatsApp Web workflow.",
      tags: ["Reports"],
      security: [{ bearerAuth: [] }],
      requestBody: {
        required: true,
        content: {
          "application/json": {
            schema: {
              type: "object",
              required: ["recipient"],
              properties: {
                recipient: { type: "string", example: "+919876543210" },
                format: { type: "string", enum: ["pdf", "xlsx"], default: "pdf" },
                filters: { type: "object", description: "The same report filters accepted by the report preview endpoint." },
                includeSummary: { type: "boolean", default: true },
                templateId: { type: "string", format: "uuid", description: "Optional approved document-header template required outside Meta's 24-hour customer-care window." },
                templateVariables: {
                  oneOf: [
                    { type: "array", items: { type: "string" } },
                    { type: "object", additionalProperties: { type: "string" } },
                  ],
                },
              },
            },
          },
        },
      },
      responses: {
        "200": { description: "The report document was submitted to Meta; this is not a delivery confirmation." },
        "400": { description: "Invalid recipient or WhatsApp is not configured." },
        "403": { description: "Report, export, WhatsApp, module, or location access denied." },
        "413": { description: "The report exceeds the WhatsApp attachment limit; use the streaming export and manual attachment workflow." },
        "502": { description: "Meta rejected the upload or message submission." },
      },
    },
  };
  const summaryPath = `${path}/summary`;
  const summaryConflict = reportDefinitions.some((candidate) => `/api/v1/reports${candidate.path}` === summaryPath);
  if (!summaryConflict) {
    additionalOpenapiPaths[summaryPath] = {
      get: {
        summary: `Get ${report.label.toLowerCase()} report summary`,
        description: `Requires the same report permissions and location scope as ${path}. Returns aggregate summary fields and pagination totals without a detailed record page.`,
        tags: ["Reports"],
        security: [{ bearerAuth: [] }],
        parameters: reportApiParameters,
        responses: {
          "200": { description: "Report aggregate summary and total record count." },
          "400": { description: "Invalid filters or date range." },
          "401": { description: "Authentication required." },
          "403": { description: "Report permission, module entitlement, or location access denied." },
        },
      },
    };
  }
}

const financePaginationParameters = [
  { name: "page", in: "query", schema: { type: "integer", minimum: 1, default: 1 } },
  { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100, default: 20 } },
  { name: "search", in: "query", schema: { type: "string", maxLength: 200 } },
];
const financeFilterParameters = [
  ...financePaginationParameters,
  ...["vendorId", "salonId", "branchId", "customerId", "staffId", "bookingId"].map((name) => ({
    name, in: "query", schema: { type: "string" },
  })),
  ...["startDate", "endDate"].map((name) => ({ name, in: "query", schema: { type: "string", format: "date-time" } })),
  ...["from", "to"].map((name) => ({ name, in: "query", schema: { type: "string", format: "date-time" }, description: "Accepted date filter alias" })),
  ...["approvalStatus", "settlementStatus", "paymentStatus"].map((name) => ({ name, in: "query", schema: { type: "string" } })),
  { name: "transactionType", in: "query", schema: { type: "string" } },
  { name: "sortBy", in: "query", schema: { type: "string", enum: ["createdAt", "bookingAmount", "commissionAmount", "vendorPayableAmount", "approvalStatus", "settlementStatus"] } },
  { name: "sortOrder", in: "query", schema: { type: "string", enum: ["asc", "desc"], default: "desc" } },
];
const financeSettlementFilters = [
  ...financePaginationParameters.filter((item) => item.name !== "search"),
  { name: "vendorId", in: "query", schema: { type: "string", format: "uuid" } },
  { name: "status", in: "query", schema: { type: "string", enum: ["PROCESSING", "PENDING", "QUEUED", "PAID", "FAILED", "REVERSED", "MANUAL_REVIEW"] } },
  ...["startDate", "endDate"].map((name) => ({ name, in: "query", schema: { type: "string", format: "date-time" } })),
  ...["from", "to", "salonId", "branchId"].map((name) => ({ name, in: "query", schema: { type: "string", ...(name.endsWith("Id") ? { format: "uuid" } : { format: "date-time" }) } })),
];
const financeReportFilters = [
  { name: "period", in: "query", schema: { type: "string", enum: ["today", "yesterday", "week", "lastWeek", "last_week", "month", "lastMonth", "last_month", "year", "custom"], default: "month" } },
  { name: "granularity", in: "query", schema: { type: "string", enum: ["daily", "weekly", "monthly", "yearly"], default: "daily" } },
  ...["startDate", "endDate", "from", "to"].map((name) => ({ name, in: "query", schema: { type: "string", format: "date-time" }, description: "Required date range for period=custom; use from/to or startDate/endDate" })),
];
const financeTrendFilters = [
  { name: "period", in: "query", schema: { type: "string", enum: ["today", "yesterday", "week", "lastWeek", "last_week", "month", "lastMonth", "last_month", "year", "custom"], default: "month" } },
  { name: "groupBy", in: "query", schema: { type: "string", enum: ["day", "week", "month", "year"], default: "day" } },
  ...["from", "to"].map((name) => ({ name, in: "query", schema: { type: "string", format: "date-time" }, description: "Required for period=custom" })),
];

function financeBody(properties: Record<string, unknown>, required: string[] = []) {
  return {
    required: true,
    content: {
      "application/json": {
        schema: { type: "object", required, properties },
        example: { remarks: "Approved after payment and booking verification" },
      },
    },
  };
}
function financeSuccessExample(schemaName?: string) {
  const transaction = {
    transactionId: "7a9b29b4-8617-4f80-96a1-791eab7ad43a",
    bookingId: "4856f6c4-29ce-45aa-8468-a8a537ae7110",
    bookingAmount: "1000.00",
    commissionRate: "30.00",
    commissionAmount: "300.00",
    vendorGrossAmount: "1000.00",
    vendorPayableAmount: "700.00",
    transactionType: "BOOKING_PENDING_CREDIT",
    paymentStatus: "COMPLETED",
    approvalStatus: "PENDING",
    settlementStatus: "NOT_READY",
    razorpayReference: null,
    createdAt: "2026-10-06T10:00:00.000Z",
    approvedAt: null,
    settledAt: null,
    actions: {
      approve: { visible: true, allowed: true, label: "Approve" },
      hold: { visible: true, allowed: true, label: "Hold" },
    },
  };
  const pagination = { page: 1, limit: 20, total: 1, totalPages: 1, hasNextPage: false, hasPreviousPage: false };
  const examples: Record<string, unknown> = {
    FinancialDashboardResponse: {
      summary: { totalBookingAmount: "1000.00", totalCommission: "300.00", totalVendorGross: "1000.00", totalVendorPayable: "700.00", totalPendingWallet: "1000.00", totalAvailableWallet: "0.00", totalPendingSettlement: "0.00", totalSettled: "0.00", totalRefunded: "0.00", totalFailedSettlement: "0.00" },
      today: { bookingAmount: "1000.00", commission: "300.00", vendorPayable: "700.00", pending: "1000.00", settled: "0.00" },
      week: { bookingAmount: "1000.00", commission: "300.00", vendorPayable: "700.00", pending: "1000.00", settled: "0.00" },
      month: { bookingAmount: "1000.00", commission: "300.00", vendorPayable: "700.00", pending: "1000.00", settled: "0.00" },
      year: { bookingAmount: "1000.00", commission: "300.00", vendorPayable: "700.00", pending: "1000.00", settled: "0.00" },
      settlement: { readyToSendToday: "0.00", pendingApproval: "1000.00", processing: "0.00", settledToday: "0.00", eligibleVendorCount: 0, eligibleTransactionCount: 0 },
    },
    FinancialSummaryResponse: { period: { from: "2026-10-01T00:00:00.000Z", to: "2026-10-06T23:59:59.999Z" }, bookingAmount: "1000.00", commission: "300.00", vendorPayable: "700.00", pending: "1000.00", approved: "0.00", processing: "0.00", settled: "0.00", failed: "0.00" },
    FinancialTrendsResponse: { period: { from: "2026-10-01T00:00:00.000Z", to: "2026-10-06T23:59:59.999Z" }, groupBy: "day", data: [{ period: "2026-10-06T00:00:00.000Z", bookingAmount: "1000.00", commission: "300.00", vendorPayable: "700.00", pending: "1000.00", approved: "0.00", processing: "0.00", settled: "0.00", failed: "0.00" }] },
    PaginatedFinancialTransactionResponse: { data: [transaction], items: [transaction], pagination },
    FinancialTransactionDetailResponse: { ...transaction, customer: { id: "customer-id", firstName: "Ananya" }, vendor: { id: "vendor-id", firstName: "Rahul" }, salon: { id: "salon-id", name: "Example Salon" }, branch: null, walletEntries: [], settlements: [], auditLogs: [] },
    PendingSettlementResponse: { totalEligibleAmount: "0.00", todaySettlementAmount: "0.00", pendingApprovalAmount: "1000.00", processingAmount: "0.00", failedAmount: "0.00", eligibleVendorCount: 0, eligibleTransactionCount: 0, nextSettlementAt: null, data: [], pagination },
    CommissionSettingsResponse: { commissionType: "PERCENTAGE", commissionValue: 30, currency: "INR", status: "ACTIVE", effectiveFrom: "2026-10-01T00:00:00.000Z" },
    SettlementSettingsResponse: { settlementMode: "MANUAL", intervalValue: 1, intervalUnit: "DAYS", minimumSettlementAmount: "0.00", autoSettlementEnabled: false, nextSettlementAt: null, sourceAccountNumber: null, sourceAccountConfigured: false },
    PaginatedSettlementResponse: { data: [], items: [], pagination },
    SettlementResponse: { settlementId: "7a9b29b4-8617-4f80-96a1-791eab7ad43a", vendor: { id: "vendor-id", firstName: "Rahul" }, salon: null, branch: null, amount: "700.00", status: "PROCESSING", razorpayReference: null, initiatedAt: "2026-10-06T10:00:00.000Z", completedAt: null, failureReason: null },
    VendorWalletSummaryResponse: { wallet: { pendingBalance: 1000, availableBalance: 0, processingBalance: 0, paidBalance: 0, currency: "INR" }, totals: { totalBookingValue: 1000, totalCommission: 300, totalVendorPayable: 700, totalCredited: 1000, totalDebited: 300, commissionDeducted: 300, totalSettled: 0 } },
  };
  return { success: true, data: examples[schemaName ?? ""] ?? { message: "Financial operation completed successfully" } };
}
function financePath(path: string, method: "get" | "post" | "put", summary: string, options: {
  parameters?: any[];
  body?: Record<string, unknown>;
  required?: string[];
  example?: Record<string, unknown>;
  responseSchema?: string;
  permission: string;
}) {
  const pathParameters = [...path.matchAll(/\{([^}]+)\}/g)].map((match) => ({
    name: match[1],
    in: "path",
    required: true,
    schema: { type: "string", format: "uuid" },
  }));
  const defaultSchema = path.endsWith("/dashboard") || path.endsWith("/reports")
    ? "FinancialDashboardResponse"
    : path.endsWith("/trends")
      ? "FinancialTrendsResponse"
      : path.endsWith("/summary") && path.includes("/booking/commission/")
        ? "FinancialSummaryResponse"
        : path.endsWith("/pending-settlement") || path.endsWith("/pending-settlements")
          ? "PendingSettlementResponse"
          : path.includes("/transactions/") && method === "get"
            ? "FinancialTransactionDetailResponse"
            : path.endsWith("/transactions") && method === "get"
              ? "PaginatedFinancialTransactionResponse"
              : path.includes("/settlements") && path.endsWith("/settlements") && method === "get"
                ? "PaginatedSettlementResponse"
                : path.includes("/settlements/") && method === "get"
                  ? "SettlementResponse"
                  : path.endsWith("/settings") && (path.includes("/booking/commission/") || path.endsWith("/commission"))
                    ? "CommissionSettingsResponse"
                    : path.endsWith("/commission")
                      ? "CommissionSettingsResponse"
                      : path.includes("settlement-settings") || path.endsWith("/settings")
                        ? "SettlementSettingsResponse"
                        : path.endsWith("/wallet") || path.endsWith("/wallet/summary")
                          ? "VendorWalletSummaryResponse"
                          : undefined;
  const operation: Record<string, unknown> = {
    summary,
    description: `Requires the ${options.permission} permission. Vendor endpoints are scoped to the authenticated vendor account.`,
    tags: ["Booking Finance"],
    security: [{ bearerAuth: [] }],
    parameters: [...pathParameters, ...(options.parameters ?? [])],
    responses: {
      "200": {
        description: "Successful operation",
        content: {
          "application/json": {
            schema: options.responseSchema || defaultSchema
              ? { $ref: `#/components/schemas/${options.responseSchema ?? defaultSchema}` }
              : {
              type: "object",
              properties: {
                success: { type: "boolean", example: true },
                data: { type: "object" },
              },
            },
            example: financeSuccessExample(options.responseSchema ?? defaultSchema),
          },
        },
      },
      "400": { description: "Validation error", content: { "application/json": { schema: { $ref: "#/components/schemas/ValidationError" }, example: { success: false, message: "Validation Error", errors: [{ field: "limit", message: "Too big: expected number to be <=100" }] } } } },
      "401": { description: "Missing or invalid authentication token", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" }, example: { success: false, message: "Unauthorized" } } } },
      "403": { description: "Role or permission denied", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" }, example: { success: false, message: "Forbidden" } } } },
      "404": { description: "Resource not found", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" }, example: { success: false, message: "Financial transaction not found" } } } },
      "409": { description: "Invalid financial state transition", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" }, example: { success: false, message: "This transaction has already been decided" } } } },
    },
  };
  if (options.body) {
    const body = financeBody(options.body, options.required ?? []) as any;
    if (options.example) body.content["application/json"].example = options.example;
    operation.requestBody = body;
  }
  additionalOpenapiPaths[path] ??= {};
  additionalOpenapiPaths[path][method] = operation;
}

const commissionBody = {
  commissionType: { type: "string", enum: ["PERCENTAGE", "FIXED"] },
  commissionValue: { type: "number", minimum: 0, description: "Percentage (0-100) or fixed amount in the configured currency" },
  currency: { type: "string", minLength: 3, maxLength: 3, default: "INR" },
  effectiveFrom: { type: "string", format: "date-time" },
};
const decisionBody = { remarks: { type: "string", maxLength: 500 }, reason: { type: "string", maxLength: 500, description: "Backward-compatible alias of remarks" } };
const settlementSettingsBody = {
  settlementMode: { type: "string", enum: ["MANUAL", "AUTOMATIC"] },
  intervalValue: { type: "integer", minimum: 1 },
  intervalUnit: { type: "string", enum: ["SECONDS", "MINUTES", "HOURS", "DAYS", "WEEKS", "MONTHS"] },
  minimumSettlementAmount: { type: "number", minimum: 0 },
  autoSettlementEnabled: { type: "boolean" },
  sourceAccountNumber: { type: "string", writeOnly: true, description: "Encrypted at rest and never returned in full" },
  payoutMode: { type: "string", enum: ["IMPS", "NEFT", "RTGS", "UPI"] },
};
const razorpayXBody = {
  environment: { type: "string", enum: ["TEST", "LIVE"] },
  keyId: { type: "string" },
  keySecret: { type: "string", writeOnly: true },
  webhookSecret: { type: "string", writeOnly: true },
  enabled: { type: "boolean" },
};
const payoutAccountBody = {
  accountHolderName: { type: "string", minLength: 3, maxLength: 120 },
  bankName: { type: "string", minLength: 2, maxLength: 120 },
  accountNumber: { type: "string", writeOnly: true },
  ifscCode: { type: "string" },
  accountType: { type: "string", enum: ["SAVINGS", "CURRENT", "SALARY", "OTHER"] },
};
const financePathGroups = [
  { base: "/api/v1/admin/booking-finance", aliases: false },
  { base: "/api/v1/booking/commission", aliases: true },
];
for (const { base, aliases } of financePathGroups) {
  if (aliases) {
    financePath(`${base}/dashboard`, "get", "Get finance dashboard totals and date-wise series", { parameters: financeReportFilters, permission: "booking-finance.view" });
    financePath(`${base}/summary`, "get", "Get financial summary for a period", { parameters: financeReportFilters, permission: "booking-finance.view" });
    financePath(`${base}/trends`, "get", "Get database-aggregated booking, commission, payable, pending, and settled chart data", { parameters: financeTrendFilters, permission: "booking-finance.view" });
    financePath(`${base}/pending-settlement`, "get", "Get payable balances eligible for settlement and today's settlement totals", { parameters: financePaginationParameters, permission: "booking-finance.view" });
    financePath(`${base}/pending-settlements`, "get", "Get paginated eligible vendor and transaction settlement records", { parameters: financePaginationParameters, permission: "booking-finance.view" });
    financePath(`${base}/settlement-settings`, "get", "Get settlement schedule and mode settings", { permission: "booking-finance.view" });
    financePath(`${base}/settlement-settings`, "put", "Update settlement schedule and mode settings", { body: settlementSettingsBody, example: { settlementMode: "MANUAL", intervalValue: 1, intervalUnit: "DAYS", minimumSettlementAmount: 0, autoSettlementEnabled: false, payoutMode: "IMPS" }, required: ["settlementMode", "intervalValue", "intervalUnit", "minimumSettlementAmount", "autoSettlementEnabled", "payoutMode"], permission: "booking-finance.configure" });
  }

  if (!aliases) {
    financePath(`${base}/commission`, "get", "Get the active booking commission rule", { permission: "booking-finance.view" });
    financePath(`${base}/commission`, "put", "Create a new effective-dated commission rule", { body: commissionBody, example: { commissionType: "PERCENTAGE", commissionValue: 30, currency: "INR" }, required: ["commissionType", "commissionValue"], permission: "booking-finance.configure" });
  }
  financePath(`${base}/transactions`, "get", "List booking financial transactions with filters and pagination", { parameters: financeFilterParameters, permission: "booking-finance.view" });
  financePath(`${base}/transactions/{id}`, "get", "Get a booking financial transaction and audit timeline", { permission: "booking-finance.view" });
  financePath(`${base}/transactions/{id}/approve`, "post", "Approve a pending or held booking finance transaction; repeated approval returns 409 COMMISSION_ALREADY_APPROVED", { body: decisionBody, example: { remarks: "Approved after payment verification" }, permission: "booking-finance.approve" });
  financePath(`${base}/transactions/{id}/reject`, "post", "Reject a pending booking finance transaction", { body: decisionBody, example: { remarks: "Payment requires review" }, permission: "booking-finance.approve" });
  if (!aliases) financePath(`${base}/transactions/{id}/hold`, "post", "Place a pending booking finance transaction on hold; repeated hold returns 409 COMMISSION_ALREADY_ON_HOLD", { body: decisionBody, example: { remarks: "Hold for supporting documentation" }, permission: "booking-finance.approve" });
  financePath(`${base}/settlements`, "get", "List vendor settlements with filters and pagination", { parameters: financeSettlementFilters, permission: "booking-finance.view" });
  financePath(`${base}/settlements/{id}`, "get", "Get settlement details, related bookings, and audit history", { permission: "booking-finance.view" });
  financePath(`${base}/settlements/{id}/process`, "post", "Process an existing eligible settlement through RazorpayX", { permission: "booking-finance.settle" });
  financePath(`${base}/settlements/{id}/retry`, "post", "Retry a failed or reversed settlement using a new idempotent payout", { permission: "booking-finance.settle" });
  if (!aliases) {
    financePath(`${base}/ledger`, "get", "List vendor wallet ledger entries", { parameters: [...financePaginationParameters, ...financeSettlementFilters.slice(-3), { name: "bookingId", in: "query", schema: { type: "string" } }, { name: "type", in: "query", schema: { type: "string" } }, { name: "bucket", in: "query", schema: { type: "string" } }], permission: "booking-finance.view" });
    financePath(`${base}/reports`, "get", "Get wallet totals, period summaries, and date-wise financial reporting", { parameters: financeReportFilters, permission: "booking-finance.view" });
    financePath(`${base}/pending-settlement`, "get", "Get eligible settlement totals and counts", { permission: "booking-finance.view" });
    financePath(`${base}/vendor-summary`, "get", "Get paginated vendor-level booking, commission, wallet, and settlement summaries", { parameters: financeFilterParameters, permission: "booking-finance.view" });
    financePath(`${base}/vendors/{vendorId}/payout-account`, "get", "Get masked payout account details for a vendor", { permission: "booking-finance.view" });
    financePath(`${base}/vendors/{vendorId}/payout-account`, "put", "Save encrypted vendor bank details; when RazorpayX is configured, create and verify the provider fund account", { body: payoutAccountBody, example: { accountHolderName: "Example Vendor", bankName: "Example Bank", accountNumber: "1234567890", ifscCode: "ABCD0123456", accountType: "CURRENT" }, required: ["accountHolderName", "bankName", "accountNumber", "ifscCode"], permission: "booking-finance.payout-account.manage" });
    financePath(`${base}/settlements/vendors/{vendorId}`, "post", "Initiate settlement for a vendor", { permission: "booking-finance.settle" });
    financePath(`${base}/settings`, "get", "Get settlement settings", { permission: "booking-finance.view" });
    financePath(`${base}/settings`, "put", "Update settlement settings", { body: settlementSettingsBody, example: { settlementMode: "MANUAL", intervalValue: 1, intervalUnit: "DAYS", minimumSettlementAmount: 0, autoSettlementEnabled: false, payoutMode: "IMPS" }, required: ["settlementMode", "intervalValue", "intervalUnit", "minimumSettlementAmount", "autoSettlementEnabled", "payoutMode"], permission: "booking-finance.configure" });
    financePath(`${base}/razorpayx`, "get", "Get RazorpayX environment, payout readiness, and missing configuration fields without exposing secrets", { permission: "booking-finance.view" });
    financePath(`${base}/razorpayx`, "put", "Configure RazorpayX payout credentials", { body: razorpayXBody, example: { environment: "TEST", keyId: "rzp_test_configured_key", keySecret: "replace-with-secret", webhookSecret: "replace-with-webhook-secret", enabled: false }, required: ["environment", "keyId", "enabled"], permission: "booking-finance.configure" });
  } else {
    financePath(`${base}/vendor-summary`, "get", "Get paginated vendor-level financial summaries", { parameters: financeFilterParameters, permission: "booking-finance.view" });
    financePath(`${base}/settings`, "get", "Get the active booking commission rule", { permission: "booking-finance.view" });
    financePath(`${base}/settings`, "put", "Update booking commission settings", { body: commissionBody, example: { commissionType: "PERCENTAGE", commissionValue: 30, currency: "INR" }, required: ["commissionType", "commissionValue"], permission: "booking-finance.configure" });
  }
}

const vendorFinanceBase = "/api/v1/vendor/finance";
financePath(`${vendorFinanceBase}/wallet`, "get", "Get the authenticated vendor's wallet balances and lifetime totals", { permission: "booking-finance.wallet.view" });
financePath(`${vendorFinanceBase}/lookups/{type}`, "get", "Search only the authenticated vendor's own salons or branches", { parameters: [
  { name: "type", in: "path", required: true, schema: { type: "string", enum: ["salons", "branches"] } },
  { name: "search", in: "query", schema: { type: "string", maxLength: 160 } },
  { name: "salonId", in: "query", schema: { type: "string", format: "uuid" }, description: "Limit branch results to the selected owned salon" },
  { name: "page", in: "query", schema: { type: "integer", minimum: 1, default: 1 } },
  { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100, default: 10 } },
], permission: "booking-finance.wallet.view" });
financePath(`${vendorFinanceBase}/transactions`, "get", "List only the authenticated vendor's financial transactions", { parameters: financeFilterParameters, permission: "booking-finance.wallet.view" });
financePath(`${vendorFinanceBase}/wallet/entries`, "get", "List only the authenticated vendor's wallet ledger entries", { parameters: financePaginationParameters, permission: "booking-finance.wallet.view" });
financePath(`${vendorFinanceBase}/settlements`, "get", "List only the authenticated vendor's settlements", { parameters: financeSettlementFilters, permission: "booking-finance.wallet.view" });
financePath(`${vendorFinanceBase}/payout-account`, "get", "Get masked payout account details for the authenticated vendor", { permission: "booking-finance.payout-account.view" });
financePath(`${vendorFinanceBase}/payout-account`, "put", "Create or update the authenticated vendor's payout account", { body: payoutAccountBody, example: { accountHolderName: "Example Vendor", bankName: "Example Bank", accountNumber: "1234567890", ifscCode: "ABCD0123456", accountType: "CURRENT" }, required: ["accountHolderName", "bankName", "accountNumber", "ifscCode"], permission: "booking-finance.payout-account.manage" });

const canonicalVendorWalletBase = "/api/v1/vendor/wallet";
financePath(`${canonicalVendorWalletBase}/summary`, "get", "Get the authenticated vendor's pending, available, processing, and settled wallet totals", { permission: "booking-finance.wallet.view" });
financePath(`${canonicalVendorWalletBase}/transactions`, "get", "List only the authenticated vendor's transactions with filters and pagination", { parameters: financeFilterParameters, permission: "booking-finance.wallet.view" });
financePath(`${canonicalVendorWalletBase}/transactions/{id}`, "get", "Get a transaction only when it belongs to the authenticated vendor", { permission: "booking-finance.wallet.view" });
financePath(`${canonicalVendorWalletBase}/settlements`, "get", "List only the authenticated vendor's settlement history", { parameters: financeSettlementFilters, permission: "booking-finance.wallet.view" });

for (const [path, method, summary, tag, body] of definitions) {
  const operation: Record<string, unknown> = {
    summary,
    tags: [tag],
    security: [{ bearerAuth: [] }],
    responses: {
      "200": { description: "Successful operation" },
      "400": { description: "Validation error" },
      "401": { description: "Unauthorized" },
      "403": { description: "Forbidden" },
      "404": { description: "Resource not found" },
    },
  };
  if (body) operation.requestBody = { required: true, content: { "application/json": { schema: { type: "object" } } } };
  additionalOpenapiPaths[path] ??= {};
  additionalOpenapiPaths[path][method] = operation;
}

const reviewIdParameter = { in: "path", name: "id", required: true, schema: { type: "string", format: "uuid" } };
const moderationRequestIdParameter = { in: "path", name: "requestId", required: true, schema: { type: "string", format: "uuid" } };
const reviewAdminResponses = {
  "200": { description: "Successful review management operation." },
  "400": { description: "Invalid filters, rating, or moderation input." },
  "401": { description: "Authentication required." },
  "403": { description: "Administrator role and review-management permission required." },
  "404": { description: "Review not found." },
  "409": { description: "Review state conflicts with the requested action." },
  "500": { description: "Unable to process the review request." },
};
const reviewDecisionBody = {
  required: false,
  content: {
    "application/json": {
      schema: {
        type: "object",
        additionalProperties: false,
        properties: {
          reason: { type: "string", maxLength: 1000 },
          notes: { type: "string", maxLength: 5000 },
        },
      },
    },
  },
};
const reviewAdminOperation = (
  summary: string,
  options: { parameters?: unknown[]; requestBody?: unknown } = {},
) => ({
  summary,
  tags: ["Review Management"],
  security: [{ bearerAuth: [] }],
  ...(options.parameters ? { parameters: options.parameters } : {}),
  ...(options.requestBody ? { requestBody: options.requestBody } : {}),
  responses: reviewAdminResponses,
});

additionalOpenapiPaths["/api/v1/customer/reviews"] = {
  get: {
    summary: "List the authenticated customer's reviews",
    tags: ["Customer"],
    security: [{ bearerAuth: [] }],
    parameters: [
      { in: "query", name: "page", schema: { type: "integer", minimum: 1, default: 1 } },
      { in: "query", name: "limit", schema: { type: "integer", minimum: 1, maximum: 100, default: 20 } },
      { in: "query", name: "salonId", schema: { type: "string", format: "uuid" } },
      { in: "query", name: "serviceId", schema: { type: "string", format: "uuid" } },
      { in: "query", name: "reviewType", schema: { type: "string", enum: ["SALON", "SERVICE"] } },
      { in: "query", name: "status", schema: { type: "string", enum: ["PENDING", "APPROVED", "PUBLISHED", "HIDDEN", "REJECTED"] } },
    ],
    responses: { "200": { description: "Paginated reviews owned by the authenticated customer." }, "401": { description: "Authentication required." }, "403": { description: "Customer role required." } },
  },
  post: {
    summary: "Submit a rating for a completed customer booking",
    description: "Customers may submit one SALON review per completed booking and one SERVICE review per booking service. New submissions are published immediately. A written review is optional.",
    tags: ["Customer"],
    security: [{ bearerAuth: [] }],
    requestBody: {
      required: true,
      content: {
        "application/json": {
          schema: {
            type: "object",
            required: ["bookingId", "rating"],
            additionalProperties: false,
            properties: {
              bookingId: { type: "string", format: "uuid" },
              salonId: { type: "string", format: "uuid" },
              reviewType: { type: "string", enum: ["SALON", "SERVICE"], default: "SALON" },
              bookingServiceId: { type: "string", format: "uuid", description: "Required for SERVICE reviews." },
              serviceId: { type: "string", format: "uuid", description: "Must be part of the selected booking service." },
              rating: { type: "integer", minimum: 1, maximum: 5 },
              reviewText: { type: "string", maxLength: 5000 },
              comment: { type: "string", maxLength: 5000, description: "Backward-compatible alias for reviewText." },
              staffId: { type: "string", format: "uuid" },
            },
          },
        },
      },
    },
    responses: { "201": { description: "Review saved and published immediately." }, "400": { description: "Invalid rating or service is not part of the booking." }, "401": { description: "Authentication required." }, "403": { description: "Booking belongs to another customer." }, "409": { description: "Duplicate review exists." }, "422": { description: "Payment or finalized bill is required, or the booking was cancelled." } },
  },
};
additionalOpenapiPaths["/api/v1/customer/bookings/{bookingId}/reviews"] = {
  get: {
    summary: "Check review eligibility and review status for a completed booking",
    tags: ["Customer"],
    security: [{ bearerAuth: [] }],
    parameters: [{ in: "path", name: "bookingId", required: true, schema: { type: "string", format: "uuid" } }],
    responses: {
      "200": { description: "Payment or finalized-bill eligibility, salon review status, and each eligible booking service." },
      "401": { description: "Authentication required." },
      "403": { description: "Booking belongs to another customer." },
      "404": { description: "Booking not found." },
    },
  },
};
additionalOpenapiPaths["/api/v1/customer/bookings/{bookingId}/review-eligibility"] = {
  get: {
    summary: "Check review eligibility after successful payment or finalized invoice",
    description: "A completed payment or an ISSUED invoice qualifies the booking. DRAFT and CANCELLED invoices do not. Cancelled bookings are never eligible.",
    tags: ["Customer"],
    security: [{ bearerAuth: [] }],
    parameters: [{ in: "path", name: "bookingId", required: true, schema: { type: "string", format: "uuid" } }],
    responses: {
      "200": { description: "Review eligibility reason, salon review submission state, and per-service eligibility and submission state." },
      "401": { description: "Authentication required." },
      "403": { description: "Booking belongs to another customer." },
      "404": { description: "Booking not found." },
    },
  },
};
additionalOpenapiPaths["/api/v1/customer/reviews/{id}"] = {
  get: {
    summary: "Get an owned customer review",
    tags: ["Customer"],
    security: [{ bearerAuth: [] }],
    parameters: [reviewIdParameter],
    responses: { "200": { description: "Customer-owned review, without private moderation notes." }, "401": { description: "Authentication required." }, "404": { description: "Review not found." } },
  },
  put: {
    summary: "Update an owned customer review",
    tags: ["Customer"],
    security: [{ bearerAuth: [] }],
    parameters: [reviewIdParameter],
    requestBody: {
      required: true,
      content: {
        "application/json": {
          schema: {
            type: "object",
            minProperties: 1,
            additionalProperties: false,
            properties: {
              rating: { type: "integer", minimum: 1, maximum: 5 },
              reviewText: { type: "string", maxLength: 5000 },
              comment: { type: "string", maxLength: 5000, description: "Backward-compatible alias for reviewText." },
            },
          },
        },
      },
    },
    responses: { "200": { description: "Review updated." }, "400": { description: "Invalid review input." }, "401": { description: "Authentication required." }, "404": { description: "Review not found." } },
  },
  delete: {
    summary: "Soft-delete an owned customer review",
    tags: ["Customer"],
    security: [{ bearerAuth: [] }],
    parameters: [reviewIdParameter],
    responses: { "200": { description: "Review removed from public listings." }, "401": { description: "Authentication required." }, "404": { description: "Review not found." } },
  },
};
additionalOpenapiPaths["/api/v1/admin/reviews"] = {
  get: reviewAdminOperation("Search, paginate, and filter reviews across salons", {
    parameters: [
      ...["page", "limit"].map((name) => ({ in: "query", name, schema: { type: "integer", minimum: 1, ...(name === "limit" ? { maximum: 100, default: 20 } : { default: 1 }) } })),
      ...["search", "customerName", "customerMobile", "salonName", "serviceName", "salonId", "serviceId", "customerId", "reviewType", "rating", "status", "visibility", "startDate", "endDate", "sortBy", "sortOrder"].map((name) => ({ in: "query", name, schema: { type: name === "rating" ? "integer" : "string" } })),
    ],
  }),
};
additionalOpenapiPaths["/api/v1/admin/reviews/{id}"] = {
  get: reviewAdminOperation("Get review details and immutable moderation audit history", { parameters: [reviewIdParameter] }),
  delete: reviewAdminOperation("Soft-delete a review and retain its moderation audit history", {
    parameters: [reviewIdParameter],
    requestBody: reviewDecisionBody,
  }),
};
additionalOpenapiPaths["/api/v1/admin/reviews/{id}/status"] = {
  patch: reviewAdminOperation("Publish, hide, or reject a review", {
    parameters: [reviewIdParameter],
    requestBody: {
      required: true,
      content: {
        "application/json": {
          schema: {
            type: "object",
            required: ["status"],
            additionalProperties: false,
            properties: {
              status: { type: "string", enum: ["PUBLISHED", "HIDDEN", "REJECTED"] },
              reason: { type: "string", maxLength: 1000 },
              notes: { type: "string", maxLength: 5000 },
            },
          },
        },
      },
    },
  }),
};
for (const [action, summary] of [
  ["approve", "Approve a pending review"],
  ["hide", "Hide a review from public listings"],
  ["reject", "Reject a review"],
  ["restore", "Restore a hidden or rejected review"],
] as const) {
  additionalOpenapiPaths[`/api/v1/admin/reviews/{id}/${action}`] = {
    patch: reviewAdminOperation(summary, { parameters: [reviewIdParameter], requestBody: reviewDecisionBody }),
  };
}
additionalOpenapiPaths["/api/v1/admin/reviews/{id}/visibility"] = {
  patch: reviewAdminOperation("Update review visibility", {
    parameters: [reviewIdParameter],
    requestBody: {
      required: true,
      content: {
        "application/json": {
          schema: {
            type: "object",
            required: ["visibility"],
            additionalProperties: false,
            properties: { visibility: { type: "string", enum: ["PUBLIC", "PRIVATE"] }, reason: { type: "string", maxLength: 1000 } },
          },
        },
      },
    },
  }),
};
additionalOpenapiPaths["/api/v1/public/salons/{salonId}/reviews"] = {
  get: {
    summary: "List published salon and service reviews with independent rating summaries",
    tags: ["Public"],
    parameters: [
      { in: "path", name: "salonId", required: true, schema: { type: "string", format: "uuid" } },
      { in: "query", name: "page", schema: { type: "integer", minimum: 1, default: 1 } },
      { in: "query", name: "limit", schema: { type: "integer", minimum: 1, maximum: 100, default: 20 } },
      { in: "query", name: "reviewType", schema: { type: "string", enum: ["SALON", "SERVICE"] } },
      { in: "query", name: "serviceId", schema: { type: "string", format: "uuid" } },
      { in: "query", name: "rating", schema: { type: "integer", minimum: 1, maximum: 5 } },
    ],
    responses: {
      "200": { description: "Published reviews, salon rating distribution, and service-wise ratings. Hidden, rejected, and deleted reviews are excluded." },
      "404": { description: "Salon not found." },
    },
  },
};
additionalOpenapiPaths["/api/v1/public/services/{serviceId}/reviews"] = {
  get: {
    summary: "List published reviews and rating summary for a service",
    tags: ["Public"],
    parameters: [
      { in: "path", name: "serviceId", required: true, schema: { type: "string", format: "uuid" } },
      { in: "query", name: "page", schema: { type: "integer", minimum: 1, default: 1 } },
      { in: "query", name: "limit", schema: { type: "integer", minimum: 1, maximum: 100, default: 20 } },
    ],
    responses: {
      "200": { description: "Published service reviews, average rating, total reviews, and rating distribution." },
      "404": { description: "Service not found." },
    },
  },
};
additionalOpenapiPaths["/api/v1/admin/reviews/summary"] = {
  get: reviewAdminOperation("Get review totals, rating distribution, moderation status, and pending requests", {
    parameters: [{ in: "query", name: "salonId", schema: { type: "string", format: "uuid" } }],
  }),
};
additionalOpenapiPaths["/api/v1/admin/reviews/salons"] = {
  get: reviewAdminOperation("Search salons with review totals and public average ratings", {
    parameters: [
      { in: "query", name: "search", schema: { type: "string", maxLength: 120 } },
      { in: "query", name: "page", schema: { type: "integer", minimum: 1, default: 1 } },
      { in: "query", name: "limit", schema: { type: "integer", minimum: 1, maximum: 100, default: 20 } },
    ],
  }),
};
additionalOpenapiPaths["/api/v1/admin/reviews/services"] = {
  get: reviewAdminOperation("Search services for review filtering", {
    parameters: [
      { in: "query", name: "search", schema: { type: "string", maxLength: 120 } },
      { in: "query", name: "salonId", schema: { type: "string", format: "uuid" } },
      { in: "query", name: "page", schema: { type: "integer", minimum: 1, default: 1 } },
      { in: "query", name: "limit", schema: { type: "integer", minimum: 1, maximum: 100, default: 20 } },
    ],
  }),
};
additionalOpenapiPaths["/api/v1/admin/reviews/export"] = {
  get: reviewAdminOperation("Export filtered reviews as CSV or PDF", {
    parameters: [
      ...["customerName", "customerMobile", "salonName", "serviceName", "salonId", "serviceId", "reviewType", "status", "visibility", "startDate", "endDate"].map((name) => ({ in: "query", name, schema: { type: "string" } })),
      { in: "query", name: "rating", schema: { type: "integer", minimum: 1, maximum: 5 } },
      { in: "query", name: "format", required: true, schema: { type: "string", enum: ["csv", "pdf"] } },
    ],
  }),
};
additionalOpenapiPaths["/api/v1/admin/reviews/moderation-requests"] = {
  get: reviewAdminOperation("List salon-owner review moderation requests", {
    parameters: [
      { in: "query", name: "page", schema: { type: "integer", minimum: 1, default: 1 } },
      { in: "query", name: "limit", schema: { type: "integer", minimum: 1, maximum: 100, default: 20 } },
      { in: "query", name: "status", schema: { type: "string", enum: ["PENDING", "APPROVED", "REJECTED"] } },
      { in: "query", name: "salonId", schema: { type: "string", format: "uuid" } },
    ],
  }),
};
for (const [action, summary] of [
  ["approve", "Approve a salon-owner moderation request and hide its review"],
  ["reject", "Reject a salon-owner moderation request"],
] as const) {
  additionalOpenapiPaths[`/api/v1/admin/reviews/moderation-requests/{requestId}/${action}`] = {
    patch: reviewAdminOperation(summary, { parameters: [moderationRequestIdParameter], requestBody: reviewDecisionBody }),
  };
}
additionalOpenapiPaths["/api/v1/vendor/reviews/{id}/moderation-request"] = {
  post: {
    summary: "Request moderation for a review on an owned salon",
    tags: ["Vendor"],
    security: [{ bearerAuth: [] }],
    parameters: [reviewIdParameter],
    requestBody: {
      required: true,
      content: {
        "application/json": {
          schema: {
            type: "object",
            required: ["reason"],
            additionalProperties: false,
            properties: { reason: { type: "string", minLength: 3, maxLength: 500 }, description: { type: "string", maxLength: 2000 } },
          },
        },
      },
    },
    responses: { "201": { description: "Moderation request submitted for administrator review." }, "401": { description: "Authentication required." }, "403": { description: "Salon owner role required." }, "404": { description: "Review not found for an owned salon." }, "409": { description: "A request is already pending." } },
  },
};
additionalOpenapiPaths["/api/v1/vendor/reviews/{id}/moderation-requests"] = {
  get: {
    summary: "Get moderation-request history for an owned review",
    tags: ["Vendor"],
    security: [{ bearerAuth: [] }],
    parameters: [reviewIdParameter],
    responses: { "200": { description: "Request history for the authenticated salon owner." }, "401": { description: "Authentication required." }, "403": { description: "Salon owner role required." }, "404": { description: "Review not found for an owned salon." } },
  },
};

const paymentWalletQueryParameters = [
  ...["page", "limit"].map((name) => ({
    name,
    in: "query",
    schema: { type: "integer", minimum: 1, ...(name === "limit" ? { maximum: 100, default: 10 } : { default: 1 }) },
  })),
  ...["search", "vendorName", "salonName", "branchName", "customerName", "customerContact", "bookingNumber", "transactionReference"].map((name) => ({
    name,
    in: "query",
    schema: { type: "string", maxLength: 200 },
  })),
  ...["startDate", "endDate", "from", "to"].map((name) => ({
    name,
    in: "query",
    schema: { type: "string", format: "date-time" },
  })),
  ...["status", "refundStatus", "approvalStatus", "settlementStatus", "settlementRecordStatus", "paymentMethod", "paymentTransactionType", "transactionType", "walletTransactionType", "walletTransactionStatus", "customerStatus", "customerId", "ledgerStatus", "period", "sortBy", "sortOrder"].map((name) => ({
    name,
    in: "query",
    schema: { type: "string" },
  })),
];
const paymentWalletPaths: Array<[string, "get" | "put" | "post", string, boolean?]> = [
  ["/api/v1/admin/payment-wallet/overview", "get", "Get Payment & Wallet overview metrics"],
  ["/api/v1/admin/payment-wallet/payments", "get", "List payments with readable name/reference filters"],
  ["/api/v1/admin/payment-wallet/payments/{reference}", "get", "Get a payment by payment or transaction reference"],
  ["/api/v1/admin/payment-wallet/transactions", "get", "List payment transactions"],
  ["/api/v1/admin/payment-wallet/gateway", "get", "Get sanitized payment gateway configuration"],
  ["/api/v1/admin/payment-wallet/gateway", "put", "Update payment gateway configuration", true],
  ["/api/v1/admin/payment-wallet/gateway/test", "post", "Test payment gateway configuration"],
  ["/api/v1/admin/payment-wallet/refunds", "get", "List refund records"],
  ["/api/v1/admin/payment-wallet/refunds/{reference}", "get", "Get a refund by refund or gateway reference"],
  ["/api/v1/admin/payment-wallet/refunds", "post", "Submit a payment gateway refund", true],
  ["/api/v1/admin/payment-wallet/customer-wallets", "get", "List customer wallets"],
  ["/api/v1/admin/payment-wallet/customer-wallets/{customerId}", "get", "Get a customer wallet and balance totals"],
  ["/api/v1/admin/payment-wallet/customer-wallets/{customerId}/transactions", "get", "List a customer's wallet transactions"],
  ["/api/v1/admin/payment-wallet/customer-wallets/{customerId}/transactions/{transactionId}", "get", "Get a customer wallet transaction"],
  ["/api/v1/admin/payment-wallet/customer-wallet-transactions", "get", "List customer wallet transactions"],
  ["/api/v1/admin/payment-wallet/wallet/overview", "get", "Get vendor wallet balances and finance totals"],
  ["/api/v1/admin/payment-wallet/wallet/transactions", "get", "List vendor wallet ledger entries"],
  ["/api/v1/admin/payment-wallet/commission", "get", "Get booking commission dashboard"],
  ["/api/v1/admin/payment-wallet/commission/transactions", "get", "List commission transactions"],
  ["/api/v1/admin/payment-wallet/commission/transactions/{id}/approve", "post", "Approve a pending or held commission transaction; repeated approval returns 409 COMMISSION_ALREADY_APPROVED", true],
  ["/api/v1/admin/payment-wallet/commission/transactions/{id}/hold", "post", "Hold a pending commission transaction; repeated hold returns 409 COMMISSION_ALREADY_ON_HOLD", true],
  ["/api/v1/admin/payment-wallet/commission/transactions/{id}/reject", "post", "Reject a commission transaction", true],
  ["/api/v1/admin/payment-wallet/settlements/pending", "get", "List eligible pending settlements"],
  ["/api/v1/admin/payment-wallet/settlements/vendors/{vendorId}", "post", "Start settlement for a vendor"],
  ["/api/v1/admin/payment-wallet/settlements/history", "get", "List settlement history"],
  ["/api/v1/admin/payment-wallet/settlements/history/{id}/process", "post", "Process a settlement"],
  ["/api/v1/admin/payment-wallet/settlements/history/{id}/retry", "post", "Retry a failed settlement"],
  ["/api/v1/admin/payment-wallet/settlements/settings", "get", "Get settlement settings"],
  ["/api/v1/admin/payment-wallet/settlements/settings", "put", "Update settlement settings", true],
  ["/api/v1/admin/payment-wallet/commission/settings", "get", "Get commission settings"],
  ["/api/v1/admin/payment-wallet/commission/settings", "put", "Update commission settings", true],
  ["/api/v1/admin/payment-wallet/reports", "get", "Get financial report aggregates"],
];
for (const [path, method, summary, hasBody] of paymentWalletPaths) {
  const operation: Record<string, unknown> = {
    summary,
    description: "Requires an authenticated administrator and the route's existing payment/finance permission.",
    tags: ["Payment & Wallet"],
    security: [{ bearerAuth: [] }],
    ...(method === "get" && !path.includes("{reference}") ? { parameters: paymentWalletQueryParameters } : {}),
    responses: {
      "200": { description: "Successful operation" },
      "400": { description: "Validation error" },
      "401": { description: "Unauthorized" },
      "403": { description: "Forbidden" },
      "404": { description: "Resource not found" },
    },
  };
  if (hasBody) operation.requestBody = { required: true, content: { "application/json": { schema: { type: "object" } } } };
  additionalOpenapiPaths[path] ??= {};
  additionalOpenapiPaths[path][method] = operation;
}
for (const type of ["salons", "branches", "vendors", "customers"]) {
  const path = `/api/v1/admin/payment-wallet/lookups/${type}`;
  additionalOpenapiPaths[path] = {
    get: {
      summary: `Search Payment & Wallet ${type} by display name or contact`,
      tags: ["Payment & Wallet"],
      security: [{ bearerAuth: [] }],
      parameters: [
        { name: "search", in: "query", schema: { type: "string", maxLength: 160 } },
        { name: "salonName", in: "query", schema: { type: "string", maxLength: 160 }, description: "Optional parent salon name for branch results" },
        { name: "page", in: "query", schema: { type: "integer", minimum: 1, default: 1 } },
        { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100, default: 10 } },
      ],
      responses: {
        "200": { description: "Lookup results include internal IDs for selection and human-readable labels for display" },
        "401": { description: "Unauthorized" },
        "403": { description: "Forbidden" },
      },
    },
  };
}

const resourcePermissionByPath: Record<string, string> = {
  "/api/v1/payments/summary": "payment-wallet.overview.view",
  "/api/v1/payments": "payment-wallet.payments.view",
  "/api/v1/payments/{reference}": "payment-wallet.payments.view",
  "/api/v1/payments/transactions": "payment-wallet.transactions.view",
  "/api/v1/payments/transactions/{reference}": "payment-wallet.transactions.view",
  "/api/v1/refunds": "payment-wallet.refunds.view",
  "/api/v1/refunds/summary": "payment-wallet.refunds.view",
  "/api/v1/refunds/{reference}": "payment-wallet.refunds.view",
  "/api/v1/customer-wallet": "payment-wallet.customer-wallet.view",
  "/api/v1/customer-wallet/transactions": "payment-wallet.customer-wallet.view",
  "/api/v1/customer-wallet/{customerId}": "payment-wallet.customer-wallet.view",
  "/api/v1/customer-wallet/{customerId}/transactions": "payment-wallet.customer-wallet.view",
  "/api/v1/customer-wallet/{customerId}/transactions/{transactionId}": "payment-wallet.customer-wallet.view",
  "/api/v1/booking/commission/settings": "booking-finance.view",
  "/api/v1/vendor/finance/wallet/transactions": "booking-finance.wallet.view",
  "/api/v1/vendor/finance/wallet/transactions/{id}": "booking-finance.wallet.view",
};
for (const [path, permission] of Object.entries(resourcePermissionByPath)) {
  const isRefundCreate = path === "/api/v1/refunds";
  const methods = path === "/api/v1/refunds"
    ? ["get", "post"]
    : path === "/api/v1/booking/commission/settings"
      ? ["get", "put"]
      : ["get"];
  for (const method of methods) {
    const parameters = method === "get" && [
      "/api/v1/payments",
      "/api/v1/payments/summary",
      "/api/v1/payments/transactions",
      "/api/v1/refunds",
      "/api/v1/refunds/summary",
      "/api/v1/customer-wallet",
      "/api/v1/customer-wallet/transactions",
      "/api/v1/customer-wallet/{customerId}/transactions",
      "/api/v1/vendor/finance/wallet/transactions",
    ].includes(path) ? paymentWalletQueryParameters : [];
    const operation: Record<string, unknown> = {
      summary: method === "post" ? "Create a real Razorpay refund for a completed payment" : `Get ${path.split("/").filter(Boolean).pop()} Payment & Wallet data`,
      description: path.startsWith("/api/v1/vendor/")
        ? `Requires an authenticated vendor and the ${permission} permission. Data is scoped to the authenticated vendor.`
        : path.startsWith("/api/v1/refunds")
          ? `Requires an authenticated administrator and the ${permission} permission. Seeded development fixtures are marked with developmentRecord: true.`
          : `Requires an authenticated administrator and the ${permission} permission.`,
      tags: ["Payment & Wallet"],
      security: [{ bearerAuth: [] }],
      parameters: [
        ...(path.includes("{reference}") ? [{ name: "reference", in: "path", required: true, schema: { type: "string" } }] : []),
        ...(path.includes("{customerId}") ? [{ name: "customerId", in: "path", required: true, schema: { type: "string", format: "uuid" } }] : []),
        ...(path.includes("{transactionId}") ? [{ name: "transactionId", in: "path", required: true, schema: { type: "string", format: "uuid" } }] : []),
        ...(path.includes("{id}") ? [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }] : []),
        ...parameters,
      ],
      responses: {
        "200": { description: "Successful operation" },
        "201": { description: "Refund submitted to Razorpay" },
        "400": { description: "Validation error" },
        "401": { description: "Unauthorized" },
        "403": { description: "Permission denied" },
        "404": { description: "Resource not found" },
        "409": { description: "Refund request requires reconciliation or violates idempotency" },
        "422": { description: "Payment cannot be refunded or refund amount is invalid" },
        "502": { description: "Razorpay did not confirm the refund" },
      },
    };
    if (isRefundCreate && method === "post") {
      operation.requestBody = {
        required: true,
        content: { "application/json": { schema: { type: "object", required: ["paymentReference", "reason", "idempotencyKey"], properties: {
          paymentReference: { type: "string", description: "Payment ID or gateway payment reference" },
          amount: { type: "number", exclusiveMinimum: 0, description: "Refund amount in INR; defaults to remaining refundable balance" },
          reason: { type: "string", minLength: 3, maxLength: 500 },
          idempotencyKey: { type: "string", minLength: 8, maxLength: 100 },
        } } } },
      };
    }
    additionalOpenapiPaths[path] ??= {};
    additionalOpenapiPaths[path][method] = operation;
  }
}
additionalOpenapiPaths["/api/v1/booking/commission/settings"].put = {
  summary: "Update the effective-dated global booking commission rule",
  tags: ["Booking Finance"],
  security: [{ bearerAuth: [] }],
  parameters: [],
  requestBody: {
    required: true,
    content: { "application/json": { schema: { type: "object", required: ["commissionType", "commissionValue"], properties: commissionBody } } },
  },
  responses: { "200": { description: "Commission settings updated; existing booking finance snapshots are retained" }, "400": { description: "Validation error" }, "401": { description: "Unauthorized" }, "403": { description: "Permission denied" } },
};

additionalOpenapiPaths["/api/v1/customer/me"].put = {
  summary: "Update the authenticated customer's profile",
  tags: ["Customer"],
  security: [{ bearerAuth: [] }],
  requestBody: {
    required: true,
    content: {
      "application/json": {
        schema: {
          type: "object",
          properties: {
            firstName: { type: "string", minLength: 2, maxLength: 50 },
            lastName: { type: "string", minLength: 2, maxLength: 50 },
            dob: { type: "string", format: "date", description: "YYYY-MM-DD; today or earlier." },
            gender: { type: "string", enum: ["MALE", "FEMALE", "OTHER", "PREFER_NOT_TO_SAY"] },
          },
        },
      },
    },
  },
  responses: { "200": { description: "Updated profile and backend-calculated completion status." }, "400": { description: "Invalid profile fields." }, "401": { description: "Unauthorized." } },
};
additionalOpenapiPaths["/api/v1/customer/me"].get = {
  summary: "Get the authenticated customer's profile and onboarding status",
  tags: ["Customer"],
  security: [{ bearerAuth: [] }],
  responses: { "200": { description: "Customer profile, primary address, passwordConfigured, profileCompleted, and missingFields. No password hash is returned." }, "401": { description: "Unauthorized." } },
};
additionalOpenapiPaths["/api/v1/customer/salons/nearby"] = {
  get: {
    summary: "Discover nearby salons and branches",
    description: "Searches valid salon GPS coordinates by geographic distance, applies salon visibility and branch access rules, and expands through configured radius bands as cursor pages are exhausted. The customer account must be authenticated and its profile completed.",
    tags: ["Customer"],
    security: [{ bearerAuth: [] }],
    parameters: [
      { name: "latitude", in: "query", required: true, schema: { type: "number", minimum: -90, maximum: 90 }, example: 28.6139 },
      { name: "longitude", in: "query", required: true, schema: { type: "number", minimum: -180, maximum: 180 }, example: 77.209 },
      { name: "radius", in: "query", schema: { type: "number", minimum: 0, exclusiveMinimum: true, maximum: 100, default: 5 }, description: "Initial cumulative search radius in kilometres; later cursor pages expand automatically." },
      { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 50, default: 20 } },
      { name: "cursor", in: "query", schema: { type: "string", minLength: 1, maxLength: 4096 }, description: "Opaque continuation token returned by the previous response. Use this instead of page-based pagination." },
      { name: "search", in: "query", schema: { type: "string", maxLength: 120 }, description: "Match salon name, city, or street address." },
      { name: "city", in: "query", schema: { type: "string", maxLength: 120 }, description: "Filter to a city name." },
      { name: "categoryId", in: "query", schema: { type: "string", format: "uuid" }, description: "Filter to salons offering active services in this service category." },
      { name: "category", in: "query", schema: { type: "string", maxLength: 120 }, description: "Case-insensitive service category name. If categoryId is also supplied, both must identify the same category." },
      { name: "serviceIds", in: "query", schema: { type: "string", example: "uuid1,uuid2" }, description: "Comma-separated service UUIDs; all requested services must be offered." },
      { name: "minRating", in: "query", schema: { type: "number", minimum: 0, maximum: 5 } },
      { name: "isOpen", in: "query", schema: { type: "boolean" } },
      { name: "sortBy", in: "query", schema: { type: "string", enum: ["distance", "rating", "popularity"], default: "distance" } },
      { name: "sortOrder", in: "query", schema: { type: "string", enum: ["asc", "desc"], default: "asc" } },
    ],
    responses: {
      "200": {
        description: "Nearby salon results with actual distance, radius progression, pagination, rating, and open status.",
        content: {
          "application/json": {
            example: {
              success: true,
              message: "Nearby salons fetched successfully",
              data: {
                customerLocation: { latitude: 28.6139, longitude: 77.209 },
                searchRadius: 5,
                nextRadius: 10,
                total: 40,
                hasMore: true,
                nextCursor: "opaque-cursor",
                salons: [{
                  salonId: "SALON_ID",
                  branchId: null,
                  salonName: "Royal Hair Studio",
                  address: "Connaught Place, New Delhi",
                  latitude: 28.6315,
                  longitude: 77.2167,
                  distanceKm: 2.15,
                  distanceText: "2.2 km away",
                  coverImage: "https://example.test/cover.jpg",
                  logo: "https://example.test/logo.jpg",
                  rating: 4.5,
                  reviewCount: 12,
                  isOpen: true,
                  popularity: 30,
                }],
              },
            },
          },
        },
      },
      "400": { description: "Invalid coordinates, filters, pagination, or cursor." },
      "401": { description: "Authentication required." },
      "403": { description: "Customer role or completed profile required." },
    },
  },
};
additionalOpenapiPaths["/api/v1/customer/addresses"].get = {
  summary: "List the authenticated customer's addresses",
  tags: ["Customer"],
  security: [{ bearerAuth: [] }],
  responses: { "200": { description: "Customer-owned addresses; the default address is first." } },
};
additionalOpenapiPaths["/api/v1/customer/addresses"].post = {
  summary: "Create a customer address",
  description: "Use isDefault=true to save the primary onboarding address. Retrying an identical default-address request returns the existing address.",
  tags: ["Customer"],
  security: [{ bearerAuth: [] }],
  requestBody: {
    required: true,
    content: {
      "application/json": {
        schema: {
          type: "object",
          required: ["addressLine1", "city", "state", "postalCode"],
          properties: {
            label: { type: "string", default: "Home" },
            addressLine1: { type: "string", maxLength: 255 },
            addressLine2: { type: "string", maxLength: 255 },
            city: { type: "string", maxLength: 120 },
            state: { type: "string", maxLength: 120 },
            postalCode: { type: "string", description: "Six digits when country is India." },
            country: { type: "string", default: "India" },
            isDefault: { type: "boolean", default: false },
          },
        },
      },
    },
  },
  responses: { "201": { description: "Address created or matching default address returned." }, "400": { description: "Invalid address or Indian PIN code." } },
};

for (const channel of ["email", "whatsapp"] as const) {
  const identifierDescription = channel === "email" ? "Customer email address" : "Customer phone number";
  additionalOpenapiPaths[`/api/v1/customer/auth/otp/${channel}/request`] = {
    post: {
      summary: `Request a customer ${channel} OTP`,
      tags: ["Customer Authentication"],
      security: [],
      requestBody: {
        required: true,
        content: {
          "application/json": {
            schema: {
              type: "object",
              required: ["identifier"],
              properties: { identifier: { type: "string", description: identifierDescription } },
            },
          },
        },
      },
      responses: {
        "200": { description: "OTP requested; includes challengeId and expiresInSeconds." },
        "404": { description: "No customer account is registered for this identifier." },
        "429": { description: "OTP request rate limit reached." },
      },
    },
  };
  additionalOpenapiPaths[`/api/v1/customer/auth/otp/${channel}/verify`] = {
    post: {
      summary: `Verify a customer ${channel} OTP`,
      tags: ["Customer Authentication"],
      security: [],
      requestBody: {
        required: true,
        content: {
          "application/json": {
            schema: {
              type: "object",
              required: ["identifier", "code"],
              properties: {
                identifier: { type: "string", description: identifierDescription },
                code: { type: "string", minLength: 6, maxLength: 6, pattern: "^\\d{6}$" },
                challengeId: { type: "string", format: "uuid" },
              },
            },
          },
        },
      },
      responses: {
        "200": { description: "JWT session and customer object with profileCompleted, passwordConfigured, and missingFields for post-login routing." },
        "400": { description: "Invalid, expired, or exhausted OTP challenge." },
      },
    },
  };
}

additionalOpenapiPaths["/api/v1/invites/generate"] = {
  post: {
    summary: "Generate a staff invitation code",
    description: "Creates a staff onboarding invitation, an opaque URL token, and a unique one-time-display code. Vendors are restricted to their salons; staff require staff.create permission for their active salon.",
    tags: ["Staff"],
    security: [{ bearerAuth: [] }],
    requestBody: {
      required: true,
      content: { "application/json": { schema: { type: "object", properties: {
        salonId: { type: "string", format: "uuid", description: "Optional salon scope; admin users must select a salon when more than one exists." },
        staffName: { type: "string", maxLength: 200 },
        email: { type: "string", format: "email" },
        phone: { type: "string" },
        branchId: { type: "string", format: "uuid", nullable: true },
        designation: { type: "string", maxLength: 120 },
        expiresInHours: { type: "integer", minimum: 1, maximum: 720, default: 72 },
      } } } },
    },
    responses: { "201": { description: "Invitation created with a ZIPP-XXXXXX code and onboarding URL." }, "400": { description: "Invalid salon, branch, or expiry." }, "401": { description: "Authentication required." }, "403": { description: "Permission or salon scope denied." }, "503": { description: "Unable to allocate a unique invitation code." } },
  },
};

additionalOpenapiPaths["/api/v1/invites"] = {
  get: {
    summary: "List authorized staff invitation codes",
    description: "Returns codes only for salons owned by the vendor or accessible to the authenticated staff member. Supports pagination, status, branch, date, and search filters.",
    tags: ["Staff"],
    security: [{ bearerAuth: [] }],
    parameters: [
      { name: "status", in: "query", schema: { type: "string", enum: ["PENDING", "IN_PROGRESS", "COMPLETED", "EXPIRED", "REVOKED"] } },
      { name: "branchId", in: "query", schema: { type: "string", format: "uuid" } },
      { name: "page", in: "query", schema: { type: "integer", minimum: 1, default: 1 } },
      { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100, default: 20 } },
    ],
    responses: { "200": { description: "Paginated invitations including authorized display codes." }, "401": { description: "Authentication required." }, "403": { description: "Permission denied." } },
  },
};

additionalOpenapiPaths["/api/v1/invites/validate"] = {
  post: {
    summary: "Validate a staff invitation code",
    tags: ["Staff"],
    security: [],
    requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["inviteCode"], properties: { inviteCode: { type: "string", pattern: "^ZIPP-[A-Z0-9]{6}$", example: "ZIPP-A8K92X" } } } } } },
    responses: { "200": { description: "Code is active and onboarding context is returned." }, "400": { description: "Invalid code format." }, "404": { description: "Code not found." }, "409": { description: "Invitation already accepted." }, "410": { description: "Code expired or revoked." }, "429": { description: "Rate limit reached." } },
  },
};

additionalOpenapiPaths["/api/v1/invites/accept"] = {
  post: {
    summary: "Accept a completed staff onboarding invitation",
    description: "Submits the saved onboarding draft and creates the staff account in the invitation's salon within a single database transaction.",
    tags: ["Staff"],
    security: [],
    requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["inviteCode"], properties: { inviteCode: { type: "string", pattern: "^ZIPP-[A-Z0-9]{6}$", example: "ZIPP-A8K92X" } } } } } },
    responses: { "201": { description: "Staff account created and invitation marked completed." }, "400": { description: "Onboarding draft is incomplete or invalid." }, "409": { description: "Duplicate account details or invitation already accepted." }, "410": { description: "Invitation expired or revoked." }, "429": { description: "Rate limit reached." } },
  },
};

additionalOpenapiPaths["/api/v1/invites/{id}/revoke"] = {
  patch: {
    summary: "Revoke an active staff invitation",
    tags: ["Staff"],
    security: [{ bearerAuth: [] }],
    parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
    responses: { "200": { description: "Invitation revoked and code invalidated." }, "401": { description: "Authentication required." }, "403": { description: "Permission or salon scope denied." }, "404": { description: "Invitation not found." }, "409": { description: "Only active invitations can be revoked." } },
  },
};

additionalOpenapiPaths["/api/v1/staff/invitations"] = {
  post: {
    summary: "Generate a secure staff onboarding invitation",
    description: "Requires staff.create permission and is automatically associated with an authorized salon. Returns both the onboarding URL and a unique inviteCode.",
    tags: ["Staff"],
    security: [{ bearerAuth: [] }],
    requestBody: {
      required: true,
      content: { "application/json": { schema: { type: "object", properties: {
        staffName: { type: "string", maxLength: 200 },
        email: { type: "string", format: "email" },
        phone: { type: "string" },
        branchId: { type: "string", format: "uuid", nullable: true },
        designation: { type: "string", maxLength: 120 },
        expiresInHours: { type: "integer", minimum: 1, maximum: 720, default: 72 },
      } } } },
    },
    responses: { "201": { description: "Invitation generated with a secret URL and one-time-display code; only hashes and encrypted code are stored." }, "400": { description: "Invalid branch or expiry." }, "401": { description: "Authentication required." }, "403": { description: "Permission or salon scope denied." } },
  },
  get: {
    summary: "List staff onboarding invitations",
    description: "Requires staff.view permission and is scoped to accessible salon accounts. Invite codes are decrypted only for authorized accounts.",
    tags: ["Staff"],
    security: [{ bearerAuth: [] }],
    parameters: [
      { name: "search", in: "query", schema: { type: "string", maxLength: 160 } },
      { name: "branchId", in: "query", schema: { type: "string", format: "uuid" } },
      { name: "status", in: "query", schema: { type: "string", enum: ["PENDING", "IN_PROGRESS", "COMPLETED", "EXPIRED", "REVOKED"] } },
      { name: "dateFrom", in: "query", schema: { type: "string", format: "date" } },
      { name: "dateTo", in: "query", schema: { type: "string", format: "date" } },
      { name: "page", in: "query", schema: { type: "integer", minimum: 1, default: 1 } },
      { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100, default: 20 } },
    ],
    responses: { "200": { description: "Paginated invitation list without secret URL token hashes." }, "401": { description: "Authentication required." }, "403": { description: "Permission denied." } },
  },
};

additionalOpenapiPaths["/api/v1/staff/invitations/{id}"] = {
  get: {
    summary: "Get staff invitation details",
    tags: ["Staff"],
    security: [{ bearerAuth: [] }],
    parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
    responses: { "200": { description: "Invitation details, invite code, and draft progress." }, "404": { description: "Invitation not found or outside salon scope." } },
  },
  delete: {
    summary: "Revoke a staff onboarding invitation",
    description: "Requires staff.delete permission and immediately invalidates the invitation token. Only active invitations may be revoked.",
    tags: ["Staff"],
    security: [{ bearerAuth: [] }],
    parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
    responses: { "200": { description: "Invitation revoked." }, "404": { description: "Invitation not found." }, "409": { description: "Only active invitations can be revoked." } },
  },
};

additionalOpenapiPaths["/api/v1/staff/invitations/{id}/resend"] = {
  post: {
    summary: "Resend a staff onboarding invitation",
    description: "Requires staff.edit permission. Generates a new token and invalidates the previous token.",
    tags: ["Staff"],
    security: [{ bearerAuth: [] }],
    parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
    responses: { "200": { description: "New invitation URL and unique invite code returned; previous credentials are invalidated." }, "409": { description: "Completed invitation cannot be resent." }, "404": { description: "Invitation not found." } },
  },
};

additionalOpenapiPaths["/api/v1/staff/onboarding/{token}"] = {
  get: {
    summary: "Validate a public staff onboarding invitation URL token or code",
    tags: ["Staff"],
    security: [],
    parameters: [{ name: "token", in: "path", required: true, schema: { type: "string" } }],
    responses: { "200": { description: "Public salon and onboarding status." }, "404": { description: "Unknown invitation." }, "410": { description: "Expired or revoked invitation." }, "429": { description: "Public rate limit reached." } },
  },
};

additionalOpenapiPaths["/api/v1/staff/onboarding/{token}/config"] = {
  get: {
    summary: "Get public staff onboarding form configuration",
    tags: ["Staff"],
    security: [],
    parameters: [{ name: "token", in: "path", required: true, schema: { type: "string" } }],
    responses: { "200": { description: "Eight-section configuration, required fields, and permitted selectable options." }, "410": { description: "Expired or revoked invitation." } },
  },
};

additionalOpenapiPaths["/api/v1/staff/onboarding/{token}/draft"] = {
  put: {
    summary: "Save an incomplete public staff onboarding draft",
    tags: ["Staff"],
    security: [],
    parameters: [{ name: "token", in: "path", required: true, schema: { type: "string" } }],
    requestBody: {
      required: true,
      content: { "application/json": { schema: { type: "object", properties: {
        personal: { type: "object" },
        employment: { type: "object" },
        professional: { type: "object" },
        bankDetails: { type: "object" },
        salary: { type: "object" },
        commission: { type: "object" },
        schedule: { type: "object" },
        documents: { type: "array", items: { type: "object" } },
        access: { type: "object", properties: { requestAccountAccess: { type: "boolean" } } },
        completed: { type: "array", items: { type: "string", enum: ["personal", "employment", "professional", "bank", "salaryCommission", "schedule", "documents", "access"] } },
      } } } },
    },
    responses: { "200": { description: "Draft saved; no active staff account is created." }, "400": { description: "Invalid partial section data." }, "410": { description: "Expired or revoked invitation." } },
  },
};

additionalOpenapiPaths["/api/v1/staff/onboarding/{token}/documents"] = {
  post: {
    summary: "Upload a staff onboarding document",
    description: "Multipart upload. PDF, JPEG, and PNG are accepted up to 10 MB. Files remain private until final submission.",
    tags: ["Staff"],
    security: [],
    parameters: [{ name: "token", in: "path", required: true, schema: { type: "string" } }],
    requestBody: {
      required: true,
      content: { "multipart/form-data": { schema: { type: "object", required: ["file", "documentType"], properties: {
        file: { type: "string", format: "binary" },
        documentType: { type: "string", enum: ["AADHAAR", "PAN", "ADDRESS_PROOF", "PROFESSIONAL_CERTIFICATE", "EXPERIENCE_LETTER", "BANK_PROOF", "EMPLOYMENT_AGREEMENT", "OTHER"] },
        documentNumber: { type: "string", maxLength: 100 },
        expiryDate: { type: "string", format: "date" },
      } } } },
    },
    responses: { "201": { description: "Private document staged for invitation submission." }, "400": { description: "Invalid document type or file." }, "410": { description: "Expired or revoked invitation." } },
  },
};

additionalOpenapiPaths["/api/v1/staff/onboarding/{token}/submit"] = {
  post: {
    summary: "Submit and create the complete staff profile",
    description: "Validates the complete eight-section draft, creates the staff record in one transactional workflow, transfers staged documents, and prevents duplicate retry submission.",
    tags: ["Staff"],
    security: [],
    parameters: [{ name: "token", in: "path", required: true, schema: { type: "string" } }],
    requestBody: { required: false, content: { "application/json": { schema: { type: "object", description: "Submission uses the previously saved draft. No salonId, vendorId, role, branchId, or permissions are accepted from the guest." } } } },
    responses: { "201": { description: "Staff created and invitation marked COMPLETED." }, "400": { description: "Required onboarding fields or relationships are invalid." }, "409": { description: "Duplicate staff or already completed invitation." }, "410": { description: "Expired or revoked invitation." }, "429": { description: "Public rate limit reached." } },
  },
};

additionalOpenapiPaths["/api/v1/customers/lookup"] = {
  post: {
    summary: "Look up a customer by mobile within an authorized salon",
    description: "Requires customer or booking access to the supplied salon. Results are scoped to that salon and never reveal records belonging only to another salon.",
    tags: ["Customers"],
    security: [{ bearerAuth: [] }],
    requestBody: {
      required: true,
      content: { "application/json": { schema: {
        type: "object",
        required: ["mobile", "salonId"],
        properties: {
          mobile: { type: "string", minLength: 8, maxLength: 20, example: "9876543210" },
          countryCode: { type: "string", example: "+91" },
          salonId: { type: "string", format: "uuid" },
        },
      } } },
    },
    responses: {
      "200": { description: "Returns exists=true with minimal customer fields, or exists=false with data=null." },
      "400": { description: "Invalid mobile number or request." },
      "401": { description: "Authentication required." },
      "403": { description: "Salon permission denied." },
      "404": { description: "Salon not found." },
    },
  },
};

additionalOpenapiPaths["/api/v1/customers"] ??= {};
additionalOpenapiPaths["/api/v1/customers"].get = {
  summary: "List customers visible to the authenticated salon user",
  tags: ["Customers"],
  security: [{ bearerAuth: [] }],
  parameters: [
    { name: "salonId", in: "query", schema: { type: "string", format: "uuid" } },
    { name: "branchId", in: "query", schema: { type: "string", format: "uuid" } },
    { name: "search", in: "query", schema: { type: "string" } },
    { name: "page", in: "query", schema: { type: "integer", minimum: 1 } },
    { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100 } },
  ],
  responses: { "200": { description: "Paginated customer list, scoped to the user's authorized salon." }, "401": { description: "Authentication required." }, "403": { description: "Permission or salon access denied." } },
};
additionalOpenapiPaths["/api/v1/customers"].post = {
    summary: "Create or return a salon-scoped customer",
    description: "Requires customers.create permission. Mobile is mandatory unless an already-mapped customerId is supplied. Optional fields are only filled when the existing profile has no value.",
    tags: ["Customers"],
    security: [{ bearerAuth: [] }],
    requestBody: {
      required: true,
      content: { "application/json": { schema: {
        type: "object",
        required: ["salonId"],
        properties: {
          salonId: { type: "string", format: "uuid" },
          userId: { type: "string", format: "uuid", description: "Must already be associated with the selected salon." },
          mobile: { type: "string", minLength: 8, maxLength: 20, example: "9876543210" },
          countryCode: { type: "string", example: "+91" },
          firstName: { type: "string", maxLength: 80 },
          lastName: { type: "string", maxLength: 80 },
          email: { type: "string", format: "email" },
          gender: { type: "string", enum: ["MALE", "FEMALE", "OTHER", "PREFER_NOT_TO_SAY", "Male", "Female", "Other"] },
          address: { type: "string", maxLength: 500 },
        },
      } } },
    },
    responses: {
      "200": { description: "Existing salon customer returned without creating a duplicate." },
      "201": { description: "Customer created and associated with the salon." },
      "400": { description: "Invalid request or mobile number." },
      "401": { description: "Authentication required." },
      "403": { description: "Salon permission denied." },
      "404": { description: "Salon or customer not found." },
      "409": { description: "Email address is already associated with another account." },
    },
};
additionalOpenapiPaths["/api/v1/customers/all"] = {
  get: {
    summary: "List customers visible to the authenticated salon user",
    tags: ["Customers"],
    security: [{ bearerAuth: [] }],
    parameters: [
      { name: "salonId", in: "query", schema: { type: "string", format: "uuid" } },
      { name: "branchId", in: "query", schema: { type: "string", format: "uuid" } },
      { name: "search", in: "query", schema: { type: "string" } },
      { name: "page", in: "query", schema: { type: "integer", minimum: 1 } },
      { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100 } },
    ],
    responses: { "200": { description: "Paginated customer list, scoped to the user's authorized salon." }, "401": { description: "Authentication required." }, "403": { description: "Permission or salon access denied." } },
  },
};

additionalOpenapiPaths["/api/v1/bookings/salon/{salonId}"] ??= {};
additionalOpenapiPaths["/api/v1/bookings/salon/{salonId}"].post = {
    summary: "Create a salon booking and resolve its salon-scoped customer",
    description: "Requires bookings.create permission. Use customerId for an existing customer already associated with this salon, or provide customer.mobile/customerData.phone; existing customers are reused by normalized mobile and new accounts receive a random, unconfigured password.",
    tags: ["Bookings"],
    security: [{ bearerAuth: [] }],
    parameters: [{ name: "salonId", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
    requestBody: {
      required: true,
      content: { "application/json": { schema: {
        type: "object",
        required: ["staffId", "bookingDate", "items"],
        properties: {
          customerId: { type: "string", format: "uuid" },
          customer: { type: "object", properties: {
            mobile: { type: "string", example: "9876543210" },
            countryCode: { type: "string", example: "+91" },
            firstName: { type: "string" },
            lastName: { type: "string" },
            email: { type: "string", format: "email" },
            gender: { type: "string" },
            address: { type: "string" },
          } },
          customerData: { type: "object", description: "Backward-compatible form; phone may be used instead of mobile." },
          staffId: { type: "string" },
          bookingDate: { type: "string", format: "date-time" },
          items: { type: "array", minItems: 1, items: { type: "object" } },
        },
      } } },
    },
    responses: {
      "201": { description: "Booking created with the resolved salon customer." },
      "400": { description: "Invalid booking or customer details." },
      "401": { description: "Authentication required." },
      "403": { description: "Salon permission denied." },
      "404": { description: "Salon or salon-associated customer not found." },
      "409": { description: "Customer email conflict or booking conflict." },
    },
};

type ApiDocParameter = {
  name: string;
  in: "path" | "query";
  required?: boolean;
  schema: Record<string, unknown>;
  description?: string;
};

const apiPathId = (name: string): ApiDocParameter => ({
  name,
  in: "path",
  required: true,
  schema: { type: "string", format: "uuid" },
});
const apiQuery = (name: string, schema: Record<string, unknown> = { type: "string" }): ApiDocParameter => ({
  name,
  in: "query",
  schema,
});
const staffId = apiPathId("id");
const documentId = apiPathId("documentId");
const staffPageParameters = [
  apiQuery("page", { type: "integer", minimum: 1, default: 1 }),
  apiQuery("limit", { type: "integer", minimum: 1, maximum: 100, default: 20 }),
];
const staffBankDetailsSchema = {
  type: "object",
  properties: {
    accountHolderName: { type: "string", maxLength: 120 },
    bankName: { type: "string", maxLength: 120 },
    accountNumber: { type: "string", description: "8–20 digits, or a masked value ending in four digits" },
    ifscCode: { type: "string", pattern: "^[A-Z]{4}0[A-Z0-9]{6}$" },
    accountType: { type: "string", enum: ["SAVINGS", "CURRENT", "SALARY", "OTHER"] },
    branchName: { type: "string", maxLength: 120, nullable: true },
    upiId: { type: "string", nullable: true },
    upiName: { type: "string", maxLength: 120, nullable: true },
  },
};
const staffScheduleSchema = {
  type: "object",
  properties: {
    workingDays: { type: "array", items: { type: "string", enum: ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"] } },
    weeklyOffDays: { type: "array", items: { type: "string", enum: ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"] } },
    shiftStartTime: { type: "string", pattern: "^(?:[01]\\d|2[0-3]):[0-5]\\d$" },
    shiftEndTime: { type: "string", pattern: "^(?:[01]\\d|2[0-3]):[0-5]\\d$" },
    breakStartTime: { type: "string", pattern: "^(?:[01]\\d|2[0-3]):[0-5]\\d$" },
    breakEndTime: { type: "string", pattern: "^(?:[01]\\d|2[0-3]):[0-5]\\d$" },
    leaveEligibility: { type: "boolean" },
    appointmentAvailability: { type: "boolean" },
    maximumDailyBookings: { type: "integer", minimum: 1, maximum: 500, nullable: true },
    isActive: { type: "boolean" },
  },
};
const staffCommissionSchema = {
  type: "object",
  required: ["enabled", "commissionType", "effectiveDate"],
  properties: {
    enabled: { type: "boolean" },
    commissionType: { type: "string", enum: ["PERCENTAGE", "FIXED_PER_SERVICE", "SERVICE_WISE", "CATEGORY_WISE"] },
    defaultCommissionPercent: { type: "number", minimum: 0, maximum: 100 },
    defaultFixedCommission: { type: "number", minimum: 0 },
    effectiveDate: { type: "string", format: "date" },
    isActive: { type: "boolean" },
    rules: { type: "array", items: { type: "object", properties: {
      serviceId: { type: "string", format: "uuid" },
      categoryId: { type: "string", format: "uuid" },
      rateType: { type: "string", enum: ["PERCENTAGE", "FIXED"] },
      rate: { type: "number", minimum: 0 },
    } } },
  },
};

function documentedOperation(
  summary: string,
  tag: string,
  parameters: ApiDocParameter[] = [],
  requestBody?: Record<string, unknown>,
  successCode = "200",
  successDescription = "Successful operation.",
) {
  return {
    summary,
    tags: [tag],
    security: [{ bearerAuth: [] }],
    ...(parameters.length ? { parameters } : {}),
    ...(requestBody ? { requestBody } : {}),
    responses: {
      [successCode]: { description: successDescription },
      "400": { description: "Validation error." },
      "401": { description: "Authentication required." },
      "403": { description: "Permission denied." },
      "404": { description: "Resource not found or outside the user's access scope." },
    },
  };
}
const jsonRequest = (schema: Record<string, unknown>) => ({
  required: true,
  content: { "application/json": { schema } },
});
const staffOperation = (
  summary: string,
  parameters: ApiDocParameter[] = [],
  requestBody?: Record<string, unknown>,
  successCode = "200",
  successDescription?: string,
) => documentedOperation(summary, "Staff", parameters, requestBody, successCode, successDescription);

const feedFilterParameters: ApiDocParameter[] = [
  ...staffPageParameters,
  ...["search", "countryId", "cityId"].map((name) => apiQuery(name)),
  ...["vendorId", "salonId", "branchId", "staffId"].map((name) => apiQuery(name, { type: "string", format: "uuid" })),
];
additionalOpenapiPaths["/api/v1/admin/filters"] = {
  get: documentedOperation("Get administrative feed filter metadata", "Admin", feedFilterParameters, undefined, "200", "Countries, cities, vendors, salons, branches, staff, and status options."),
};
additionalOpenapiPaths["/api/v1/admin/filters/{type}"] = {
  get: documentedOperation("Get a paginated administrative feed filter option list", "Admin", [
    { ...apiPathId("type"), schema: { type: "string", enum: ["countries", "cities", "vendors", "salons", "branches", "staff"] } },
    ...feedFilterParameters,
  ], undefined, "200", "Filter options and pagination metadata for the selected type."),
};
additionalOpenapiPaths["/api/v1/admin/posts/{id}"] = {
  get: documentedOperation("Get administrative feed post details", "Admin", [apiPathId("id")], undefined, "200", "Post details with salon, branch, author, and moderation metadata."),
  patch: documentedOperation("Update an administrative feed post", "Admin", [apiPathId("id")], jsonRequest({
    type: "object",
    properties: {
      caption: { type: "string", maxLength: 2200, nullable: true },
      salonId: { type: "string", format: "uuid" },
      branchId: { type: "string", format: "uuid", nullable: true },
      visibility: { type: "string", enum: ["PUBLIC", "SALON", "BRANCH", "PRIVATE"] },
      status: { type: "string", enum: ["ACTIVE", "INACTIVE", "DRAFT", "PUBLISHED", "ARCHIVED", "DELETED"] },
      mediaIds: { type: "array", items: { type: "string", format: "uuid" } },
    },
  }), "200", "Updated post."),
  delete: documentedOperation("Delete an administrative feed post", "Admin", [apiPathId("id")], undefined, "200", "Post deleted or archived according to its history and ownership rules."),
};
additionalOpenapiPaths["/api/v1/admin/stories/{id}"] = {
  get: documentedOperation("Get administrative feed story details", "Admin", [apiPathId("id")], undefined, "200", "Story details with salon, branch, author, and moderation metadata."),
  patch: documentedOperation("Update an administrative feed story", "Admin", [apiPathId("id")], jsonRequest({
    type: "object",
    properties: {
      caption: { type: "string", maxLength: 2200, nullable: true },
      status: { type: "string", enum: ["ACTIVE", "INACTIVE", "PUBLISHED", "ARCHIVED", "DELETED", "REJECTED"] },
    },
  }), "200", "Updated story."),
  delete: documentedOperation("Delete an administrative feed story", "Admin", [apiPathId("id")], undefined, "200", "Story deleted or archived according to its history and ownership rules."),
};
additionalOpenapiPaths["/api/v1/admin/demo-data/import"] = {
  post: documentedOperation("Import dashboard demo data", "Admin", [], undefined, "201", "Import summary for the demo data created."),
};

additionalOpenapiPaths["/api/v1/staff/filter-options"] = {
  get: staffOperation("Get staff list filter options", [], undefined, "200", "Salon, branch, role, status, and designation options available to the authenticated user."),
};
additionalOpenapiPaths["/api/v1/staff/{id}"] ??= {};
additionalOpenapiPaths["/api/v1/staff/{id}"].put = staffOperation("Replace editable staff member details", [staffId], jsonRequest({
  type: "object",
  properties: {
    role: { type: "string" },
    isActive: { type: "boolean" },
    staffRoleId: { type: "string", format: "uuid" },
    salonId: { type: "string", format: "uuid" },
    branchId: { type: "string", format: "uuid", nullable: true },
    user: { type: "object", description: "Editable name, email, phone, gender, and date-of-birth fields." },
    profile: { type: "object", description: "Optional personal, employment, professional, salary, commission, and schedule profile sections." },
  },
}), "200", "Updated staff member.");
additionalOpenapiPaths["/api/v1/staff/{id}/status"] = {
  patch: staffOperation("Update staff employment status", [staffId], jsonRequest({
    type: "object",
    required: ["status"],
    properties: { status: { type: "string", enum: ["ACTIVE", "INACTIVE", "ON_LEAVE", "SUSPENDED"] } },
  })),
};
additionalOpenapiPaths["/api/v1/staff/{id}"].delete = staffOperation("Delete a staff member", [staffId], undefined, "200", "Staff member deleted.");
additionalOpenapiPaths["/api/v1/staff/commission/summary"] = {
  get: staffOperation("Get staff commission summary"),
};
additionalOpenapiPaths["/api/v1/staff/{id}/bank-details"] = {
  get: staffOperation("Get a staff member's masked bank details", [staffId]),
  post: staffOperation("Create a staff member's bank details", [staffId], jsonRequest(staffBankDetailsSchema), "201", "Bank details created; sensitive values are masked."),
  put: staffOperation("Update a staff member's bank details", [staffId], jsonRequest(staffBankDetailsSchema), "200", "Bank details updated; sensitive values are masked."),
};
additionalOpenapiPaths["/api/v1/staff/{id}/salary"] = {
  get: staffOperation("Get a staff member's salary configuration", [staffId]),
  put: staffOperation("Save a staff member's salary configuration", [staffId], jsonRequest({
    type: "object",
    required: ["salaryType", "effectiveDate"],
    properties: {
      salaryType: { type: "string", enum: ["FIXED", "HOURLY", "DAILY", "COMMISSION_BASED"] },
      basicSalary: { type: "number", minimum: 0, nullable: true },
      allowances: { type: "number", minimum: 0 },
      incentives: { type: "number", minimum: 0 },
      paymentFrequency: { type: "string", enum: ["MONTHLY", "WEEKLY", "DAILY"], nullable: true },
      paymentMethod: { type: "string", enum: ["BANK_TRANSFER", "CASH", "UPI", "CHEQUE", "OTHER"], nullable: true },
      effectiveDate: { type: "string", format: "date" },
      status: { type: "string", enum: ["ACTIVE", "ON_HOLD", "ENDED"] },
      notes: { type: "string", maxLength: 2000, nullable: true },
    },
  })),
};
additionalOpenapiPaths["/api/v1/staff/{id}/commission"] = {
  get: staffOperation("Get a staff member's commission configuration", [staffId]),
  post: staffOperation("Save a staff member's commission configuration", [staffId], jsonRequest(staffCommissionSchema)),
  put: staffOperation("Update a staff member's commission configuration", [staffId], jsonRequest(staffCommissionSchema)),
};
additionalOpenapiPaths["/api/v1/staff/{id}/commission-history"] = {
  get: staffOperation("List a staff member's commission history", [staffId, ...staffPageParameters]),
};
additionalOpenapiPaths["/api/v1/staff/{id}/schedule"] = {
  get: staffOperation("Get a staff member's schedule", [staffId]),
  post: staffOperation("Save a staff member's schedule", [staffId], jsonRequest(staffScheduleSchema)),
  put: staffOperation("Update a staff member's schedule", [staffId], jsonRequest(staffScheduleSchema)),
};
additionalOpenapiPaths["/api/v1/staff/{id}/documents"] = {
  post: staffOperation("Upload a private staff document", [staffId], {
    required: true,
    content: { "multipart/form-data": { schema: {
      type: "object",
      required: ["file", "documentType"],
      properties: {
        file: { type: "string", format: "binary" },
        documentType: { type: "string", enum: ["AADHAAR", "PAN", "ADDRESS_PROOF", "PROFESSIONAL_CERTIFICATE", "EXPERIENCE_LETTER", "BANK_PROOF", "EMPLOYMENT_AGREEMENT", "OTHER"] },
        documentNumber: { type: "string", maxLength: 100 },
        expiryDate: { type: "string", format: "date" },
      },
    } } },
  }, "201", "Private document metadata returned; file contents are not exposed."),
  get: staffOperation("List a staff member's document metadata", [staffId]),
};
additionalOpenapiPaths["/api/v1/staff/{id}/documents/{documentId}/download"] = {
  get: {
    ...staffOperation("Download a private staff document", [staffId, documentId], undefined, "200", "Private document file."),
    responses: {
      "200": { description: "Private document file.", content: { "application/octet-stream": { schema: { type: "string", format: "binary" } } } },
      "401": { description: "Authentication required." },
      "403": { description: "Permission denied." },
      "404": { description: "Document not found or outside the user's access scope." },
    },
  },
};
additionalOpenapiPaths["/api/v1/staff/{id}/documents/{documentId}"] = {
  delete: staffOperation("Delete a staff member's document", [staffId, documentId]),
};
const staffRecordQueryParameters = [
  ...staffPageParameters,
  apiQuery("startDate", { type: "string", format: "date" }),
  apiQuery("endDate", { type: "string", format: "date" }),
  apiQuery("status"),
];
additionalOpenapiPaths["/api/v1/staff/{id}/bookings"] = {
  get: staffOperation(
    "List bookings assigned to a staff member",
    [staffId, ...staffRecordQueryParameters],
    undefined,
    "200",
    "Paginated booking records include customer id, name, firstName, lastName, phone, and email.",
  ),
};
additionalOpenapiPaths["/api/v1/staff/{id}/attendance"] = {
  get: staffOperation("List attendance records for a staff member", [staffId, ...staffRecordQueryParameters]),
};
additionalOpenapiPaths["/api/v1/staff/{id}/performance"] = {
  get: staffOperation("Get a staff member's performance summary", [staffId]),
};
additionalOpenapiPaths["/api/v1/staff/{id}/profile-completion"] = {
  get: staffOperation("Get a staff member's profile completion status", [staffId]),
};

const bookingFilterParameters: ApiDocParameter[] = [
  ...staffPageParameters,
  ...["search", "status", "paymentStatus", "bookingSource", "source", "startDate", "endDate", "dateFrom", "dateTo", "createdFrom", "createdTo", "updatedFrom", "updatedTo", "sortBy"].map((name) => apiQuery(name)),
  apiQuery("sortOrder", { type: "string", enum: ["asc", "desc"] }),
  ...["vendorId", "salonId", "branchId", "staffId", "serviceId", "customerId"].map((name) => apiQuery(name, { type: "string", format: "uuid" })),
];
const bookingListOperation = documentedOperation(
  "List bookings visible to the authenticated user",
  "Bookings",
  bookingFilterParameters,
  undefined,
  "200",
  "Paginated booking list, scoped by the caller's booking permissions and salon ownership.",
);
additionalOpenapiPaths["/api/v1/bookings"] = { get: bookingListOperation };
additionalOpenapiPaths["/api/v1/bookings/all"] = { get: bookingListOperation };

additionalOpenapiPaths["/api/v1/customer-invitations/generate"] = {
  post: {
    summary: "Generate a salon customer invitation",
    description: "Requires customers.create permission and access to the selected active salon. Contact details are optional; invitation codes and tokens are stored only as hashes plus encrypted values. WhatsApp delivery is best-effort and requires an opted-in contact and approved template.",
    tags: ["Customer Invitations"],
    security: [{ bearerAuth: [] }],
    requestBody: {
      required: true,
      content: { "application/json": { schema: {
        type: "object",
        required: ["salonId"],
        properties: {
          salonId: { type: "string", format: "uuid" },
          customerName: { type: "string", maxLength: 120 },
          mobile: { type: "string", minLength: 5, maxLength: 20 },
          email: { type: "string", format: "email", maxLength: 254 },
          expiresAt: { type: "string", format: "date-time", nullable: true },
          sendWhatsApp: { type: "boolean", default: false },
          whatsAppConnectionId: { type: "string", format: "uuid" },
          whatsAppTemplateId: { type: "string", format: "uuid" },
        },
      } } },
    },
    responses: {
      "201": { description: "Invitation code, shareable URL, pending status, and optional WhatsApp queue status." },
      "400": { description: "Invalid salon, contact details, or expiration." },
      "401": { description: "Authentication required." },
      "403": { description: "Create permission or salon access denied." },
      "404": { description: "Salon not found or inactive." },
      "409": { description: "An active invitation already exists for the supplied contact details." },
      "503": { description: "Invitation URL configuration or unique-code allocation is unavailable." },
    },
  },
};

additionalOpenapiPaths["/api/v1/customer-invitations"] = {
  get: {
    summary: "List customer invitations for authorized salons",
    description: "Requires customers.view permission. Results are scoped to active salons owned by or accessible to the authenticated user.",
    tags: ["Customer Invitations"],
    security: [{ bearerAuth: [] }],
    parameters: [
      { name: "salonId", in: "query", schema: { type: "string", format: "uuid" } },
      { name: "search", in: "query", schema: { type: "string", maxLength: 100, description: "Search by customer name, mobile number, or email." } },
      { name: "status", in: "query", schema: { type: "string", enum: ["PENDING", "ACCEPTED", "EXPIRED", "REVOKED"] } },
      { name: "page", in: "query", schema: { type: "integer", minimum: 1, default: 1 } },
      { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100, default: 20 } },
    ],
    responses: {
      "200": { description: "Newest-first paginated invitations with customer, accepted, created, and expiration details." },
      "401": { description: "Authentication required." },
      "403": { description: "View permission or salon access denied." },
    },
  },
};

additionalOpenapiPaths["/api/v1/customer-invitations/validate"] = {
  post: {
    summary: "Validate a customer invitation code",
    description: "Public, rate-limited validation. Returns only the salon identity and invitation status; optional mobile/email fields are checked against preassigned details.",
    tags: ["Customer Invitations"],
    security: [],
    requestBody: {
      required: true,
      content: { "application/json": { schema: {
        type: "object",
        required: ["inviteCode"],
        properties: {
          inviteCode: { type: "string", pattern: "^CUST-[A-Z0-9]{6}$", example: "CUST-A82K91" },
          inviteToken: { type: "string", description: "Optional token from the invitation link." },
          mobile: { type: "string" },
          email: { type: "string", format: "email" },
        },
      } } },
    },
    responses: {
      "200": { description: "Invitation is pending and unexpired; safe salon name and logo are returned." },
      "400": { description: "Invalid code format or preassigned contact mismatch." },
      "404": { description: "Invitation code or token is invalid." },
      "409": { description: "Invitation is already accepted." },
      "410": { description: "Invitation expired, revoked, or salon inactive." },
      "429": { description: "Invitation validation rate limit reached." },
    },
  },
};

additionalOpenapiPaths["/api/v1/customer-invitations/accept"] = {
  post: {
    summary: "Accept a customer invitation for the authenticated customer",
    description: "Requires a customer JWT. The SalonCustomer relationship and invitation status are updated atomically; an existing mapping is retained without duplication.",
    tags: ["Customer Invitations"],
    security: [{ bearerAuth: [] }],
    requestBody: {
      required: true,
      content: { "application/json": { schema: {
        type: "object",
        required: ["inviteCode"],
        properties: {
          inviteCode: { type: "string", pattern: "^CUST-[A-Z0-9]{6}$" },
          inviteToken: { type: "string" },
        },
      } } },
    },
    responses: {
      "200": { description: "Customer is linked to the invited salon and the invitation is marked accepted." },
      "401": { description: "Customer authentication required." },
      "403": { description: "Customer account or preassigned contact mismatch." },
      "404": { description: "Invitation or customer not found." },
      "409": { description: "Invitation has already been accepted or is otherwise unavailable." },
      "410": { description: "Invitation expired, revoked, or salon inactive." },
    },
  },
};

additionalOpenapiPaths["/api/v1/customer-invitations/{id}/resend"] = {
  post: {
    summary: "Resend an active customer invitation",
    description: "Requires customers.edit permission and salon access. Rotates the invitation token while preserving the invitation record and history.",
    tags: ["Customer Invitations"],
    security: [{ bearerAuth: [] }],
    parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
    responses: {
      "200": { description: "Updated shareable invitation URL." },
      "401": { description: "Authentication required." },
      "403": { description: "Edit permission or salon access denied." },
      "404": { description: "Invitation not found." },
      "409": { description: "Accepted or revoked invitation cannot be resent." },
      "410": { description: "Expired invitation; generate a new invitation instead." },
    },
  },
};

additionalOpenapiPaths["/api/v1/customer-invitations/{id}/revoke"] = {
  patch: {
    summary: "Revoke a pending customer invitation",
    description: "Requires customers.delete permission and salon access. Revocation is terminal and the invitation record is retained.",
    tags: ["Customer Invitations"],
    security: [{ bearerAuth: [] }],
    parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
    responses: {
      "200": { description: "Invitation marked revoked." },
      "401": { description: "Authentication required." },
      "403": { description: "Delete permission or salon access denied." },
      "404": { description: "Invitation not found." },
      "409": { description: "Only pending invitations can be revoked." },
      "410": { description: "Expired invitation cannot be revoked." },
    },
  },
};

additionalOpenapiPaths["/api/v1/customer/auth/register"] = {
  post: {
    summary: "Register a customer and request email OTP",
    description: "Use vendorId/branchId for existing salon registration or inviteCode for invitation-based registration. Invitation-based registration creates the salon relationship and accepts the invite only after successful OTP verification.",
    tags: ["Customer Authentication"],
    security: [],
    requestBody: {
      required: true,
      content: { "application/json": { schema: {
        type: "object",
        required: ["firstName", "email", "phone", "countryCode"],
        properties: {
          firstName: { type: "string", minLength: 2 },
          lastName: { type: "string" },
          email: { type: "string", format: "email" },
          phone: { type: "string" },
          countryCode: { type: "string" },
          vendorId: { type: "string", format: "uuid", description: "Required unless inviteCode is supplied." },
          branchId: { type: "string", format: "uuid" },
          inviteCode: { type: "string", pattern: "^CUST-[A-Z0-9]{6}$" },
          inviteToken: { type: "string" },
        },
      } } },
    },
    responses: {
      "200": { description: "Customer created and email OTP challenge issued." },
      "400": { description: "Invalid registration or invitation details." },
      "409": { description: "Customer already exists or invitation unavailable." },
      "503": { description: "OTP delivery unavailable." },
    },
  },
};
