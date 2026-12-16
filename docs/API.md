# Zippsalon API Documentation & App Developer Guide

Welcome to the Zippsalon API reference. This document provides everything needed to integrate web, iOS, Android, and Flutter client applications with the Zippsalon backend.

---

## 1. Overview & Base URLs

- **Interactive Swagger UI**: `http://localhost:4000/api-docs/` (or `PORT` specified in environment)
- **OpenAPI JSON Spec**: `http://localhost:4000/api-docs.json`
- **Health Check**: `GET /health`
- **API Base Prefix**: `/api/v1`

---

## 2. Authentication & Headers

Zippsalon uses Bearer JWT tokens for authenticated routes.

### Standard Request Headers
```http
Content-Type: application/json
Authorization: Bearer <your-jwt-token>
Accept-Language: hi
```

### Response Language

REST responses support `en`, `hi` (Hindi), and Hinglish. Set `Accept-Language` to choose a language for the request; `hinglish` and `hi-Latn` are both accepted. The optional `language`, `lang`, or `locale` query parameter and the `X-Language` header are also supported. Explicit request language takes precedence over the authenticated user's saved preference. Requests without an explicit language use the saved preference, then the legacy language cookie, then English.

Authenticated users can read and update their saved preference:

```http
GET /api/v1/settings/language
PUT /api/v1/settings/language
Content-Type: application/json

{"language":"hinglish"}
```

The preference is stored using the existing user language field. API property names, identifiers, enum values, and user-entered content are not translated.

### File Upload Headers
```http
Authorization: Bearer <your-jwt-token>
Content-Type: multipart/form-data
```

---

## 3. Standard Response Format

### Success Response
```json
{
  "success": true,
  "message": "Operation completed successfully",
  "data": { ... }
}
```

### Validation Error Response (HTTP 400)
```json
{
  "success": false,
  "message": "Validation Error",
  "errors": [
    {
      "field": "email",
      "message": "Invalid email format"
    }
  ]
}
```

### Unauthorized Error Response (HTTP 401)
```json
{
  "success": false,
  "message": "Unauthorized"
}
```

### Forbidden Error Response (HTTP 403)
```json
{
  "success": false,
  "message": "Forbidden: Insufficient permissions"
}
```

---

## 4. Real-Time Slot Updates (Socket.IO)

Connect to the server's `/socket.io` endpoint and authenticate the handshake with the same JWT used by REST:

```js
const socket = io(API_BASE_URL, { auth: { token: jwt } });
```

The server validates the token and rechecks the active user and roles. Subscribe with `slot:subscribe`, supplying one or more authorized room IDs:

```js
socket.emit("slot:subscribe", { salonIds: [salonId], branchIds: [branchId] }, console.log);
```

Supported rooms are `salon:{salonId}`, `branch:{branchId}`, `staff:{staffId}`, and `booking:{bookingId}`. Only Super Admin may join `slot:global`. Owners, staff, and customers are checked against salon/branch membership and public-availability access. Use `slot:unsubscribe` with the same ID fields to leave rooms.

Client events:

- `slot:availability:request`: `{ slug, date: "YYYY-MM-DD", serviceIds, branchId?, staffId? }`; returns a sanitized staff-by-staff slot snapshot.
- `slot:staff:availability:update`: `{ slotId, status: "BUSY" | "AVAILABLE", reason? }`; uses the existing staff slot rules and permissions.

Server events include `slot:availability:updated`, `slot:staff:status:updated`, `slot:staff:activated`, `slot:staff:deactivated`, `slot:configuration:updated`, and booking lifecycle events (`slot:booking:confirmed`, `slot:booking:in_progress`, `slot:booking:completed`, `slot:booking:cancelled`). Availability and status events contain no customer information; booking IDs are restricted to authorized staff and booking rooms. A successful booking confirmation is still enforced transactionally by REST/database logic; socket broadcasts are notifications, not a reservation mechanism.

Global slot settings are stored in the database and managed by Super Admin at `GET`/`PATCH /api/v1/admin/slot-configuration`. Defaults are a 30-minute interval, no buffer, 90 days of advance booking, and realtime enabled. Existing `BOOKING_SLOT_INTERVAL_MINUTES` remains a compatibility fallback until a Super Admin saves the configuration. `SLOT_REALTIME_ENABLED=false` is an emergency environment override and cannot be re-enabled through the API. Salon and staff schedule updates do not overwrite global settings.

## 5. API Modules Summary

| Module | Base Path | Description |
| :--- | :--- | :--- |
| **Auth** | `/api/v1/auth` | User registration, login, password reset, and token verification |
| **Users** | `/api/v1/users`, `/api/v1/me` | Profile updates, salon owner settings, profile completion |
| **Feed** | `/api/v1/feed` | Social feed posts, media uploads, likes, comments, shares, 24h stories |
| **Salons** | `/api/v1/salons` | Salons, branch outlets, addresses, timings, and owner salons |
| **Bookings**| `/api/v1/bookings` | Appointment bookings, status transitions, payments, cancellations |
| **Customers** | `/api/v1/customers` | Customer lookup, search by phone/email, salon customer mappings |
| **Staff** | `/api/v1/staff` | Staff members, roles, daily attendance marking, and reports |
| **Services**| `/api/v1/services` | Service categories, salon services, and combo packages |
| **GST** | `/api/v1/gst` | Tax configuration (CGST, SGST, IGST) and printable tax invoices |
| **Dashboard** | `/api/v1/dashboard` | Salon analytics, revenue, appointment metrics, and attendance summary |
| **Inventory** | `/api/v1/inventory` | Catalog brands/categories, vendor products, salon stock, low-stock alerts |
| **Upload** | `/api/v1/upload` | Secure image/media file upload endpoint |
| **Generative AI** | `/api/v1/generate` | AI hairstyle generation and style transformations |
| **Leads** | `/api/v1/leads` | Public inquiry submission and sales lead tracking |
| **RBAC** | `/api/v1/rbac` | Dynamic navigation menus, permissions list, and staff roles |
| **WhatsApp**| `/api/v1/whatsapp` | Multi-tenant WhatsApp Cloud API, templates, campaigns, webhook |
| **Master Data** | `/api/v1/master` | Countries, states, and cities reference lists |
| **Customer** | `/api/v1/customer` | OTP login, customer-safe catalog, profile, permissions, and own bookings |

`GET /api/v1/rbac/menus`, `/api/v1/access-control/my-menu`, and the menus in `/api/v1/rbac/me` return recursively localized `label` and `localizedLabel` values. Each node also includes `originalLabel` and a stable `translationKey`; menu IDs, parent IDs, children, and permission metadata are unchanged.

### Customer OTP Authentication

Customer accounts use the existing JWT format but are issued only the `CUSTOMER` role and explicit `customer.*` permissions.

- `POST /api/v1/customer/auth/register` — create a customer mapping to a validated vendor salon/branch and request email OTP.
- `POST /api/v1/customer/auth/otp/email/request` — request email OTP by identifier.
- `POST /api/v1/customer/auth/otp/email/verify` — verify OTP and receive `accessToken`.
- `POST /api/v1/customer/auth/otp/whatsapp/request` — request WhatsApp OTP when WhatsApp OTP configuration is available.
- `POST /api/v1/customer/auth/otp/whatsapp/verify` — verify WhatsApp OTP.

In development, the response may include `testOtp`; production never exposes OTP values. OTPs expire after five minutes, are hashed, rate-limited, attempt-limited, and single-use.

### Customer APIs

Customer JWTs can access only customer-scoped endpoints:

- `GET/PUT /api/v1/customer/me`
- `GET /api/v1/customer/me/permissions`
- `GET /api/v1/customer/me/menu`
- `GET /api/v1/customer/salons`
- `GET /api/v1/customer/branches`
- `GET /api/v1/customer/services`
- `GET /api/v1/customer/products` — customer-safe fields only; no costs, suppliers, or stock adjustments.
- `GET/POST /api/v1/customer/bookings`
- `POST /api/v1/customer/bookings/:id/cancel`

---

## 6. Feed & Social Integration Guide (For App Developers)

### 5.1 Upload Media for Post or Story
`POST /api/v1/feed/media/upload` (Requires authenticated staff/vendor/admin with RBAC permission `feed.media.upload`)
- **Form Data**: `media` (files, up to 10 images/videos)
- **Accepted formats**: `.jpg`, `.jpeg`, `.png`, `.webp` (<= 10MB), `.mp4`, `.mov` (<= 50MB)
- **Response**:
```json
{
  "success": true,
  "data": [
    {
      "url": "/public/uploads/feed/3f28a9b2-uuid.jpg",
      "type": "IMAGE",
      "fileName": "3f28a9b2-uuid.jpg",
      "mimeType": "image/jpeg",
      "fileSize": 2048576
    }
  ]
}
```

### 5.2 Staff-Owned Feed Posts
These endpoints are for the authenticated staff member and must be scoped to that staff member's own content.

- `GET /api/v1/staff/me/posts` — list own posts (`feed.posts.view`)
- `POST /api/v1/staff/me/posts` — create own post (`feed.posts.create`)
- `PUT /api/v1/staff/me/posts/:id` — update own post (`feed.posts.update_own`)
- `DELETE /api/v1/staff/me/posts/:id` — delete own post (`feed.posts.delete_own`)
- `PATCH /api/v1/staff/me/posts/:id/archive` — archive own post (owner-only enforcement)

#### Example: create a staff post
```json
{
  "caption": "Behind the scenes with our bridal styling team ✨",
  "visibility": "PUBLIC",
  "status": "PUBLISHED",
  "mediaIds": ["<uuid-returned-from-feed-media-upload>"]
}
```

#### Example: update a staff post
```json
{
  "caption": "Updated lookbook content for today",
  "visibility": "PRIVATE",
  "status": "DRAFT"
}
```

### 5.3 Staff-Owned Stories
- `GET /api/v1/staff/me/stories` — list own stories (`feed.stories.view`)
- `POST /api/v1/staff/me/stories` — create own story (`feed.stories.create`)
- `PUT /api/v1/staff/me/stories/:id` — update own story (`feed.stories.update_own`)
- `DELETE /api/v1/staff/me/stories/:id` — delete own story (`feed.stories.delete_own`)

#### Example: create a staff story
```json
{
  "caption": "Today's salon mood ✨",
  "mediaIds": ["<uuid-returned-from-feed-media-upload>"]
}
```

### 5.4 Create Feed Post
`POST /api/v1/feed/posts`
```json
{
  "salonId": "00000000-0000-4000-8000-000000000001",
  "branchId": "00000000-0000-4000-8000-000000000002",
  "caption": "Check out our latest bridal transformation! ✨",
  "visibility": "PUBLIC",
  "status": "PUBLISHED",
  "media": [
    {
      "url": "/public/uploads/feed/3f28a9b2-uuid.jpg",
      "type": "IMAGE"
    }
  ]
}
```

### 5.5 List Feed Posts
`GET /api/v1/feed/posts?page=1&limit=10&salonId=<uuid>`
- Returns list of posts with author details, media array, `likeCount`, `commentCount`, and `isLiked` boolean for the current user.

### 5.6 Like / Unlike Post
- **Like**: `POST /api/v1/feed/posts/:id/like`
- **Unlike**: `DELETE /api/v1/feed/posts/:id/like`

### 5.7 Comments
- **List**: `GET /api/v1/feed/posts/:id/comments`
- **Add**: `POST /api/v1/feed/posts/:id/comments` -> `{ "message": "Great work!" }`
- **Edit**: `PUT /api/v1/feed/comments/:commentId` -> `{ "message": "Updated comment" }`
- **Delete**: `DELETE /api/v1/feed/comments/:commentId`

### 5.8 24-Hour Stories
- **List Stories**: `GET /api/v1/feed/stories`
- **Create Story**: `POST /api/v1/feed/stories` -> `{ "salonId": "<uuid>", "caption": "Morning vibe", "media": [{ "url": "...", "type": "IMAGE" }] }`
- **Update Story**: `PUT /api/v1/feed/stories/:id` -> `{ "caption": "Updated story caption" }`
- **View Story**: `POST /api/v1/feed/stories/:id/view`

### 5.9 Staff API Reference
The staff module exposes both salon-admin staff management routes and authenticated staff self-service routes.

#### 5.9.1 Staff Management Routes
- `POST /api/v1/staff` — add a new staff member to a salon (`ADMIN` / `VENDOR`)
- `GET /api/v1/staff` — list staff members scoped by the acting admin/vendor (`ADMIN` / `VENDOR`)
- `PATCH /api/v1/staff/:id` — update a staff member's details or status (`ADMIN` / `VENDOR`)
- `POST /api/v1/staff/attendance` — mark attendance (`ADMIN` / `VENDOR`)
- `GET /api/v1/staff/attendance` — get salon attendance summary (`ADMIN` / `VENDOR`)

#### 5.9.2 Authenticated Staff Self-Service Endpoints
- `GET /api/v1/staff/me/profile` — read the logged-in staff profile
- `GET /api/v1/staff/me/dashboard` — dashboard stats and overview
- `GET /api/v1/staff/me/appointments` — list assigned appointments
- `GET /api/v1/staff/me/earnings` — earnings summary
- `GET /api/v1/staff/me/commissions` — commission history
- `GET /api/v1/staff/me/schedule` — schedule and working hours
- `GET /api/v1/staff/me/reviews` — reviews and ratings summary
- `GET /api/v1/staff/me/attendance` — own attendance records
- `GET /api/v1/staff/me/posts` — list own feed posts (`feed.posts.view`)
- `POST /api/v1/staff/me/posts` — create own post (`feed.posts.create`)
- `PUT /api/v1/staff/me/posts/:id` — update own post (`feed.posts.update_own`)
- `DELETE /api/v1/staff/me/posts/:id` — delete own post (`feed.posts.delete_own`)
- `PATCH /api/v1/staff/me/posts/:id/archive` — archive own post
- `GET /api/v1/staff/me/stories` — list own stories (`feed.stories.view`)
- `POST /api/v1/staff/me/stories` — create own story (`feed.stories.create`)
- `DELETE /api/v1/staff/me/stories/:id` — delete own story (`feed.stories.delete_own`)
- `GET /api/v1/staff/me/notifications` — list notifications
- `PATCH /api/v1/staff/me/notifications/:id/read` — mark one notification as read

## Review Management

Customer reviews require a completed booking owned by the authenticated customer. Ratings are required (1–5); `reviewText` is optional, and empty text is stored as no written comment. New reviews enter `PENDING` moderation. The legacy `comment` property remains accepted and returned for compatibility.

Customer endpoints:
- `POST /api/v1/customer/reviews` — submit a rating and optional review text
- `GET /api/v1/customer/reviews` and `GET /api/v1/customer/reviews/:id` — list or view owned reviews
- `PUT /api/v1/customer/reviews/:id` — update an owned review
- `DELETE /api/v1/customer/reviews/:id` — soft-delete an owned review

Administrator endpoints require an `ADMIN` or `SUPER_ADMIN` role and the matching `review-manage.view` or `review-manage.edit` permission:
- `GET /api/v1/admin/reviews` — paginated review list with salon, rating, status, visibility, date, and search filters
- `GET /api/v1/admin/reviews/salons` and `GET /api/v1/admin/reviews/summary` — salon rating and moderation summaries
- `GET /api/v1/admin/reviews/:id` — review and moderation audit history
- `PATCH /api/v1/admin/reviews/:id/{approve|hide|reject|restore|visibility}` — moderate or change visibility
- `GET /api/v1/admin/reviews/moderation-requests` and `PATCH /api/v1/admin/reviews/moderation-requests/:requestId/{approve|reject}` — process salon-owner requests

Salon owners can submit `POST /api/v1/vendor/reviews/:id/moderation-request` and inspect request history at `GET /api/v1/vendor/reviews/:id/moderation-requests`. Owners cannot change review status or visibility. Only `APPROVED` reviews with `PUBLIC` visibility contribute to public listings, counts, and ratings.
- `PATCH /api/v1/staff/me/notifications/read-all` — mark all notifications as read
- `GET /api/v1/staff/me/bank-details` — read bank details
- `PATCH /api/v1/staff/me/bank-details` — update bank details
- `GET /api/v1/staff/me/support/faqs` — support FAQs
- `GET /api/v1/staff/me/support/tickets` — list support tickets
- `POST /api/v1/staff/me/support/tickets` — create a support ticket

#### 5.9.3 Staff Feed Permission Keys
The staff feed APIs rely on the following RBAC permission keys:

- `feed.posts.view`
- `feed.posts.create`
- `feed.posts.update_own`
- `feed.posts.delete_own`
- `feed.stories.view`
- `feed.stories.create`
- `feed.stories.update_own`
- `feed.stories.delete_own`
- `feed.media.upload`

These are returned by `GET /api/v1/rbac/permissions/me` for authenticated staff users after seeding the staff demo role.

---

## 7. Appointment Booking Flow

1. **Get Available Services**: `GET /api/v1/services/salon/:salonId`
2. **Get Salon Staff**: `GET /api/v1/staff?salonId=:salonId`
3. **Get Available Slots**: `GET /api/v1/customer/salons/:salonId/availability?appointmentDate=YYYY-MM-DD&serviceIds=<comma-separated-ids>&branchId=<optional>&staffId=<optional>`. `date` is still accepted as an alias. Slots use configured salon/branch hours and the global `slotIntervalMinutes` setting (default `30`); responses retain `slots` and also include `availableSlots`. Pending requests and completed bookings do not reserve a staff member; confirmed and in-progress bookings block only their assigned staff for the combined service duration plus configured buffer. Confirmation rechecks availability transactionally.
4. **Create Booking**: `POST /api/v1/bookings/salon/:salonId`
```json
{
  "customerData": {
    "firstName": "Rohan",
    "lastName": "Verma",
    "phone": "9812345678",
    "countryCode": "+91"
  },
  "staffId": "00000000-0000-4000-8000-000000000004",
  "bookingDate": "2026-10-15T10:30:00.000Z",
  "items": [
    {
      "name": "Standard Haircut",
      "price": 300
    }
  ],
  "discount": 10,
  "taxType": "CGST_SGST",
  "payment": {
    "amount": 318.6,
    "method": "UPI",
    "transactionId": "UPI-123456789"
  },
  "notes": "Prefers scissors only"
}
```
5. **Fetch Booking Details**: `GET /api/v1/bookings/:id`
6. **Print GST Invoice**: `GET /api/v1/gst/print/:bookingId`

## 8. Inventory Units, Service Products, and Consumption

Inventory product variants may optionally define `unitCategory`, `baseUnit`, `purchaseUnit`, `stockUnit`, `packageSize`, `defaultConsumptionQuantity`, and `defaultConsumptionUnit`. These fields are optional for compatibility with existing products. When configured, stock is stored in `stockUnit`; package purchases are converted using `packageSize`. For example, a variant with `purchaseUnit: "BOTTLE"`, `stockUnit: "ML"`, and `packageSize: 1000` adds 5000 ml for a purchase of five bottles. A product default is used when a service mapping omits its quantity or unit; an explicit service mapping always takes priority.

Supported units include MG/G/KG, ML/L, PCS/PIECE/UNIT/NOS, PACK/PACKET/BOX/BOTTLE/TUBE/SET, CUSTOM, and INCH/FOOT/METRE. Unit conversions are restricted to compatible dimensions. Package units require a configured package size when converting to a stock unit. `CUSTOM` units require a custom unit name and do not convert to other dimensions without an explicit product conversion.

### Unit and purchase endpoints

- `GET /api/v1/inventory/units` — list supported units and their categories.
- `GET /api/v1/inventory/units/conversions?quantity=1&fromUnit=L&toUnit=ML` — convert compatible units; incompatible dimensions return HTTP 400.
- `POST /api/v1/inventory/stock/:id/purchases` — add a purchase to an existing stock record. Body:

```json
{
  "quantity": "5",
  "unit": "BOTTLE",
  "remarks": "Supplier invoice 1024"
}
```

The purchase updates stock and creates a `PURCHASE` inventory transaction in the same database transaction. Stock adjustment and transaction history are available through the existing salon/vendor stock and inventory report endpoints.

- `GET /api/v1/inventory/transactions` — paginated transaction ledger. Supports `salonId`, `branchId`, `vendorId`, `productId`, `bookingId`, `invoiceId`, `customerId`, `staffId`, `serviceId`, `type`, `startDate`, `endDate`, `page`, and `limit`. Results are restricted to the authenticated user's inventory scope.

### Legacy service product mappings

Service create/update requests no longer require product-consumption configuration. Automatic consumption is configured on the salon- or branch-specific inventory stock item. Existing mapping endpoints and records remain available for backward compatibility, but are deprecated and are not used for automatic deductions.

Mappings use the existing inventory stock records, so products can be scoped to a salon branch:

- `GET /api/v1/services/:id/products` — list mapped products.
- `POST /api/v1/services/:id/products` — add one mapping.
- `PUT /api/v1/services/:id/products` — replace the service's complete mapping list with `{ "items": [...] }`.
- `PUT /api/v1/services/:id/products/:mappingId` — update a mapping.
- `DELETE /api/v1/services/:id/products/:mappingId` — remove a mapping.

Mapping example:

```json
{
  "productId": "00000000-0000-4000-8000-000000000010",
  "variantId": "00000000-0000-4000-8000-000000000011",
  "branchId": null,
  "quantityPerService": "20",
  "unit": "ML"
}
```

Bulk replacement accepts the same mapping fields for each element of `items`; omit `quantityPerService` and/or `unit` to use the product default. The API rejects duplicate products/stock records, inactive or out-of-scope stock, incompatible units, and non-positive quantities. Product/variant selection resolves to the current salon or authorized branch stock.

- `POST /api/v1/services/:id/inventory/copy` — copy active inventory mappings from another service in the same salon/branch scope. Body: `{ "sourceServiceId": "<uuid>" }`.

### Inventory consumption settings and booking consumption

Set defaults independently on each inventory stock record, including each branch-specific stock item:

- `GET /api/v1/inventory/:id/consumption-settings`
- `POST /api/v1/inventory/:id/consumption-settings`
- `PUT /api/v1/inventory/:id/consumption-settings`

The settings include the default quantity and unit, automatic deduction switch, minimum stock threshold, and low-stock notification switch. The stock record's existing `reorderLevel` remains the threshold source.

Creating or rescheduling a booking does not deduct stock. The authoritative event is service completion: configured stock defaults are deducted transactionally, and repeated completion/API retries do not duplicate deductions. Eligible cancellation or reversal paths create compensating ledger entries. Extra product usage can be recorded with `POST /api/v1/inventory/consumption/extra`; provide an `Idempotency-Key` header and `bookingId`, then list audit records via `GET /api/v1/inventory/consumption/extra`. Each entry records its quantity, unit, reason, staff member, and timestamp. Extra usage is added to the inventory defaults rather than replacing them.

A draft of actual consumption can be read or saved using:

- `GET /api/v1/inventory/consumption?bookingId=:bookingId`
- `POST /api/v1/inventory/consumption` with `{ "bookingId": "...", "items": [{ "serviceId": "...", "stockId": "...", "quantity": "20", "unit": "ML" }] }`
- `PATCH /api/v1/bookings/:id/inventory-consumption` accepts an `items` array of consumption item `id`, actual `quantity`, and optional `adjustmentReason`. `PATCH /api/v1/bookings/:id/inventory-consumption/:consumptionId` accepts the same `quantity` and optional reason for one item. Actual quantities are converted to the product stock unit; ledger entries preserve default quantity, actual quantity, signed difference, and reason.

Inventory, service, and branch permissions and subscription feature access are enforced by the authenticated APIs.

The scoped stock summary, transaction ledger, low-stock list, and WhatsApp alert preferences/history are available at `/api/v1/inventory/stock-summary`, `/api/v1/inventory/transactions`, `/api/v1/inventory/low-stock`, `/api/v1/inventory/notifications`, and `/api/v1/inventory/notifications/settings`. Low-stock WhatsApp notifications use the existing WhatsApp message worker. Deploy and run it as a separate process with `npm run worker:whatsapp`; it is not started inside the HTTP server.

## 9. Inventory Reports and Billing Upsells

### Scheduled daily WhatsApp inventory report

The WhatsApp worker (`npm run worker:whatsapp`) checks enabled report settings and sends reports on independent morning/evening schedules in the configured IANA timezone (default `Asia/Kolkata`). The 9:00 AM morning report covers the previous local calendar day; the 9:00 PM evening report covers the current local day. Each schedule can be enabled and timed separately. Reports are built from inventory ledger transactions and include opening/closing stock, receipts, returns, reversals, consumption, wastage, stock-outs, low-stock alerts, and service/staff summaries. Settings and report history can be scoped to an individual branch.

Configure reports with an already connected WhatsApp number and an approved `UTILITY` template whose body includes `{{1}}`:

- `GET /api/v1/inventory/reports/daily/settings?salonId=:salonId&branchId=:branchId` (`branchId` is optional).
- `PUT /api/v1/inventory/reports/daily/settings` with `{ "salonId": "...", "branchId": "...", "connectionId": "...", "templateId": "...", "recipient": "+919876543210", "timezone": "Asia/Kolkata", "morningEnabled": true, "morningReportTime": "09:00", "eveningEnabled": true, "eveningReportTime": "21:00", "enabled": true }`. The legacy `reportTime` property remains accepted and sets the evening time when `eveningReportTime` is omitted.
- `GET /api/v1/inventory/reports/daily/preview?salonId=:salonId&branchId=:branchId&reportDate=YYYY-MM-DD` generates a preview.
- `POST /api/v1/inventory/reports/daily/test` with `{ "salonId": "...", "branchId": "..." }` queues a test message.
- `GET /api/v1/inventory/reports/daily/history?salonId=:salonId&branchId=:branchId&period=MORNING&limit=30` (`branchId` and `period` are optional).
- `POST /api/v1/inventory/reports/daily/history/:id/retry` retries a failed report.

The report ledger has a unique `(salonId, scopeKey, reportDate, period)` key to prevent duplicate sends per salon/branch, local report date, and period. Reports use the existing WhatsApp message worker and webhook delivery updates; history status reflects the least-advanced delivery state across all message parts (`QUEUED`, `PROCESSING`, `SENT`, `DELIVERED`, `READ`, or `FAILED`). Unknown provider outcomes are marked failed and are never automatically resent; an authorized user may explicitly retry failed message parts. WhatsApp subscription, connection, template, salon scope, and RBAC checks apply.

### Billing customer lookup and history

- `GET /api/v1/billing/search-customer?search=...` searches customer name and mobile together. Use `name` and/or `mobile` for separate filters; the legacy `?mobile=...` request remains supported. Optional `salonId`, `branchId`, `page`, and `limit` filters are salon/branch scoped.
- `GET /api/v1/billing/customers/:customerId/history` returns paginated issued-invoice visits, line items, assigned staff, payment methods, totals, and date/branch filters.
- `GET /api/v1/billing/customers/:customerId/visits` returns the paginated visit rows, and `GET /api/v1/billing/customers/:customerId/summary` returns completed visit count, lifetime paid amount, outstanding balance, and the most recent visit/staff.

Booking invoices are linked to their customer; direct invoices are linked when a unique matching customer is already associated with the salon. Existing invoice snapshots remain unchanged.

### POS catalogs and invoice revisions

- `GET /api/v1/billing/services?search=&categoryId=&branchId=&page=&limit=` returns active salon services with existing image URLs and configured prices.
- `GET /api/v1/billing/products?search=&categoryId=&branchId=&page=&limit=` reuses the inventory catalog and returns active product variants, image, SKU/barcode, branch stock, selling price, and configured GST rate.
- `GET /api/v1/billing/staff?search=&branchId=&page=&limit=` returns active staff available for individual invoice-item assignment.
- Independent invoice product lines can use `variantId` to use the configured branch price and inventory record. Stock is deducted only when the invoice is issued; legacy `productId` snapshot-only lines remain supported.
- `PATCH /api/v1/billing/invoices/:id` accepts an `Idempotency-Key`, a required `reason`, and `changes` with `ADD_SERVICE`, `ADD_PRODUCT`, `UPDATE`, or `REMOVE` actions. Issued invoices retain the original total and immutable before/after snapshots with actor and timestamp. Product additions and quantity changes update branch inventory and the inventory transaction ledger in the same transaction. GST mode and stored tax rates are not changed by revisions.
- `GET /api/v1/billing/invoices/:id/revisions` returns invoice revision history. Revisions that would reduce the invoice below amounts already paid are rejected pending the established refund or customer-credit workflow.

The payment confirmation response retains the payment fields and includes the updated invoice state, including paid amount and outstanding balance.

### Per-service completion

`PATCH /api/v1/bookings/:id/services/:bookingServiceId/status` accepts `{ "status": "PENDING" | "COMPLETED" | "CANCELLED" }`. Existing booking services retain their current completion behavior. Upsold services start as pending, do not consume stock while the invoice is a draft, and only consume their mapped inventory after completion with an issued invoice. Stock changes remain transactional and idempotent; completed-service inventory adjustments and reversals are recorded in the ledger.

### Service recommendations and upselling

- `GET /api/v1/billing/upsell-services?bookingId=:bookingId` returns active services available at the booking salon/branch, ranked using configured recommendations, category, and prior customer purchases. Results include price, duration, and mapped consumption estimates.
- `PUT /api/v1/billing/upsell-recommendations` replaces configured recommendation pairs:

```json
{
  "salonId": "00000000-0000-4000-8000-000000000001",
  "items": [
    {
      "sourceServiceId": "00000000-0000-4000-8000-000000000002",
      "recommendedServiceId": "00000000-0000-4000-8000-000000000003",
      "priority": 10
    }
  ]
}
```

- `POST /api/v1/billing/invoices/:id/add-services` adds services to a draft booking invoice. Compatibility alias: `POST /api/v1/billing/:id/add-services` accepts the requested `services` array. Include an `Idempotency-Key` header and objects with `serviceId`, `quantity`, optional `unitPrice` (must match the configured price), optional `discountAmount`, and optional `staffId`. The backend validates salon/branch availability, staff, price, and discount access; records invoice items and pending booking service rows; recalculates tax, totals, paid amount, and balance without changing payment records.
- `DELETE /api/v1/billing/invoices/:id/upsell-services/:itemId` removes an upsold service before invoice finalization. Supply a unique `Idempotency-Key` header. The line item and audit history are retained; the booking service is cancelled and invoice totals are recalculated.
- `GET /api/v1/billing/upsell-history?invoiceId=:invoiceId` returns add/remove audit history.

All billing operations remain salon/branch scoped and require applicable Billing, Service, Inventory, and Staff permissions and subscription access. Draft upsell changes use the existing service history; issued invoice changes use the immutable invoice revision snapshots described above.

