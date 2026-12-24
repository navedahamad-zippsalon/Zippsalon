# ZippSalon Backend — Comprehensive Frontend Integration Handoff

> **Target Audience:** Frontend Engineers (React, TypeScript, Next.js, Mobile)  
> **API Version:** REST API v1 (`/api/...`)  
> **Backend Default URL:** `http://localhost:5000` | **API Base:** `http://localhost:5000/api`  
> **Codebase Verified:** Live `backend/src` routes and controllers  
> **Note:** Founder-specific endpoints (`/api/founder/*`) are intentionally excluded per specification.

---

## Table of Contents
1. [Global Architecture & Standard Envelope Formats](#1-global-architecture--standard-envelope-formats)
2. [Authentication & Session Tokens (`/api/auth`)](#2-authentication--session-tokens-apiauth)
3. [User & Team Management (`/api/user`)](#3-user--team-management-apiuser)
4. [Roles & Permissions (`/api/roles`)](#4-roles--permissions-apiroles)
5. [Master Data & Lookup Tables (`/api/masters`)](#5-master-data--lookup-tables-apimasters)
6. [Leads CRM Core (`/api/leads`)](#6-leads-crm-core-apileads)
   - [6.1 List & Kanban (`/api/leads`, `/api/leads/kanban`)](#61-list--kanban)
   - [6.2 Import & Export (`/api/leads/import`, `/api/leads/export`)](#62-import--export)
   - [6.3 Single Lead CRUD (`/api/leads/:id`, `/stage`, `/assign`)](#63-single-lead-crud)
   - [6.4 Activity Timeline (`/api/leads/:id/timeline`)](#64-activity-timeline)
   - [6.5 Go-Live Checklist (`/api/leads/:id/checklist`)](#65-go-live-checklist)
   - [6.6 Lead Notes (`/api/leads/:id/notes`)](#66-lead-notes)
   - [6.7 Lead Attachments & Files (`/api/leads/:id/attachments`)](#67-lead-attachments--files)
7. [Meetings Management (`/api/meetings`)](#7-meetings-management-apimeetings)
8. [Tasks & Kanban Board (`/api/tasks`)](#8-tasks--kanban-board-apitasks)
9. [Quotations & Proposals (`/api/proposals`)](#9-quotations--proposals-apiproposals)
10. [Dashboard Analytics (`/api/dashboard`)](#10-dashboard-analytics-apidashboard)
11. [Reports & Exports (`/api/reports`)](#11-reports--exports-apireports)
12. [Sales Leaderboard (`/api/leaderboard`)](#12-sales-leaderboard-apileaderboard)
13. [In-App Notifications (`/api/notifications`)](#13-in-app-notifications-apinotifications)
14. [Global Search (`/api/search`)](#14-global-search-apisearch)
15. [Master Enums & Allowed Field Values Reference](#15-master-enums--allowed-field-values-reference)
16. [Axios & Auth Interceptor Client Implementation](#16-axios--auth-interceptor-client-implementation)

---

## 1. Global Architecture & Standard Envelope Formats

### 1.1 HTTP Headers
All protected routes require:
```http
Authorization: Bearer <accessToken>
Content-Type: application/json
```
For file upload routes (`/api/leads/import`, `/api/leads/:id/attachments`), use `multipart/form-data`. Do **NOT** set `Content-Type` manually in Axios/Fetch; let the browser/runtime set the boundary automatically.

### 1.2 Standard Success Response Envelope
The majority of JSON endpoints follow this standard envelope:
```json
{
  "success": true,
  "data": {}, // Object or Array
  "meta": {}  // Pagination, counts, or filter parameters
}
```
*Exceptions:* Binary file stream endpoints (`/api/leads/export`, `/api/proposals/:id/pdf`, `/api/reports/:type/download`) return raw binary buffers with dedicated `Content-Type` and `Content-Disposition` headers.

### 1.3 Standard Error Response Envelope
Handled by global error middleware (`error.middleware.js` and `fail()` helper):
```json
{
  "success": false,
  "message": "Human readable error description",
  "errors": ["Optional array of sub-errors / invalid keys"]
}
```
*HTTP Error Codes returned by the backend:*
- `400 Bad Request`: Missing mandatory fields, syntax error, invalid format (e.g., non-UUID ID, invalid date/time/regex).
- `401 Unauthorized`: Token missing, malformed, expired, or invalid refresh session.
- `403 Forbidden`: Account inactive, insufficient permissions, editing protected roles, or attempting to modify someone else's note/attachment.
- `404 Not Found`: Resource does not exist or invalid UUID route param.
- `409 Conflict`: Unique constraint violation (duplicate email or mobile number).
- `422 Unprocessable Entity`: Business logic failure (password too short, transition not allowed, master value in use).
- `500 / 502 / 503 Internal / Upstream Error`: Unhandled server exception, email SMTP failure, or Supabase connection timeout.

---

## 2. Authentication & Session Tokens (`/api/auth`)

Mounted at `/api/auth`. Public endpoints require no Bearer token except `/me`.

### Context & Token Lifecycle
- **Access Token:** JWT signed with `JWT_SECRET`, payload `{ sub: user.id }`. Expires in **10 hours**.
- **Refresh Token:** 48-byte cryptographically random hex string stored SHA-256 hashed in database table `RefreshToken`. Lifetime: **7 days**.
- **Token Rotation:** Every call to `POST /api/auth/refresh` revokes the old refresh token and creates a new pair.

---

### 2.1 Register User
- **Method & Path:** `POST /api/auth/register`
- **Auth:** Public
- **Request Body:**
```json
{
  "name": "Jane Doe",
  "email": "jane@zippsalon.com",
  "mobile": "9876543210",
  "password": "Password123",
  "role": "SALES_EXECUTIVE" // Optional, defaults to "SALES_EXECUTIVE"
}
```
*Validation:*
- `name`: string, required, non-empty.
- `email`: string, required, normalized to lowercase.
- `mobile`: string/number, required, normalized string.
- `password`: string, required, minimum 4 characters.
- `role`: optional UserRole enum value.

- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "accessToken": "eyJhbGciOiJIUzI1NiIsIn...",
    "refreshToken": "7f9c8d3e2a1b...",
    "user": {
      "id": "e4b2d358-1549-411a-8e7c-8646b971a629",
      "name": "Jane Doe",
      "email": "jane@zippsalon.com",
      "mobile": "9876543210",
      "role": "SALES_EXECUTIVE"
    }
  },
  "meta": {}
}
```
- **Error Responses:**
  - `400 Bad Request`: `{"success": false, "message": "Name, email, mobile, and password are required"}`
  - `400 Bad Request`: `{"success": false, "message": "Password must be at least 4 characters"}`
  - `400 Bad Request`: `{"success": false, "message": "Invalid user role"}`
  - `409 Conflict`: `{"success": false, "message": "Email already registered"}` or `{"success": false, "message": "Mobile number already registered"}`

---

### 2.2 Login
- **Method & Path:** `POST /api/auth/login`
- **Auth:** Public
- **Request Body:**
```json
{
  "email": "jane@zippsalon.com",
  "password": "Password123"
}
```
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "accessToken": "eyJhbGciOiJIUzI1NiIsIn...",
    "refreshToken": "4a7b9c1d...",
    "user": {
      "id": "e4b2d358-1549-411a-8e7c-8646b971a629",
      "name": "Jane Doe",
      "email": "jane@zippsalon.com",
      "mobile": "9876543210",
      "role": "SALES_EXECUTIVE"
    }
  },
  "meta": {}
}
```
- **Error Responses:**
  - `400 Bad Request`: `{"success": false, "message": "Email or mobile and password are required"}`
  - `401 Unauthorized`: `{"success": false, "message": "Invalid credentials"}`
  - `403 Forbidden`: `{"success": false, "message": "Account is inactive"}`

---

### 2.3 Refresh Access Token
- **Method & Path:** `POST /api/auth/refresh`
- **Auth:** Public
- **Request Body:**
```json
{
  "refreshToken": "4a7b9c1d..."
}
```
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "accessToken": "eyJhbGciOiJIUzI1NiIsIn...",
    "refreshToken": "8c3d1f0e..." // NEW rotated refresh token!
  },
  "meta": {}
}
```
- **Error Responses:**
  - `400 Bad Request`: `{"success": false, "message": "Refresh token is required"}`
  - `401 Unauthorized`: `{"success": false, "message": "Invalid or expired refresh token"}`
  - `401 Unauthorized`: `{"success": false, "message": "Session is no longer valid"}`

---

### 2.4 Logout
- **Method & Path:** `POST /api/auth/logout`
- **Auth:** Public (client sends refresh token to invalidate)
- **Request Body:**
```json
{
  "refreshToken": "8c3d1f0e..."
}
```
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "message": "Logged out successfully"
  },
  "meta": {}
}
```
- **Error Responses:**
  - `400 Bad Request`: `{"success": false, "message": "Refresh token is required"}`

---

### 2.5 Get Current User & Permissions (`/me`)
- **Method & Path:** `GET /api/auth/me`
- **Auth:** Bearer Token (`authMiddleware`)
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "user": {
      "id": "e4b2d358-1549-411a-8e7c-8646b971a629",
      "name": "Jane Doe",
      "email": "jane@zippsalon.com",
      "mobile": "9876543210",
      "role": "SALES_EXECUTIVE",
      "isActive": true,
      "isEmailVerified": false,
      "createdAt": "2026-10-21T08:10:31.000Z",
      "permissions": [
        "dashboard.read",
        "leads.read",
        "leads.create",
        "leads.update",
        "meetings.read",
        "meetings.create",
        "proposals.read",
        "tasks.read"
      ]
    },
    "permissions": [
      "dashboard.read",
      "leads.read",
      "leads.create",
      "leads.update",
      "meetings.read",
      "meetings.create",
      "proposals.read",
      "tasks.read"
    ]
  },
  "meta": {}
}
```
- **Error Responses:**
  - `401 Unauthorized`: `{"success": false, "message": "Invalid or expired access token"}`
  - `403 Forbidden`: `{"success": false, "message": "Account is inactive"}`
  - `404 Not Found`: `{"success": false, "message": "User not found"}`

---

### 2.6 Forgot Password
- **Method & Path:** `POST /api/auth/forgot-password`
- **Auth:** Public
- **Request Body:**
```json
{
  "email": "jane@zippsalon.com"
}
```
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "message": "If the account exists, password-reset instructions will be sent"
  },
  "meta": {}
}
```
*(Always returns 200 for security to prevent user enumeration)*

---

### 2.7 Reset Password
- **Method & Path:** `POST /api/auth/reset-password` OR `POST /api/auth/reset-password/:token`
- **Auth:** Public
- **Request Body:**
```json
{
  "token": "d7a4f91b...", // Optional in body if provided in URL parameter
  "newPassword": "NewSecurePassword123" // Note: accepts "newPassword" or "password"
}
```
*Validation:* Password must be at least 8 characters.
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "message": "Password reset successfully"
  },
  "meta": {}
}
```
- **Error Responses:**
  - `400 Bad Request`: `{"success": false, "message": "Token and newPassword are required"}`
  - `400 Bad Request`: `{"success": false, "message": "Invalid or expired reset token"}`
  - `422 Unprocessable Entity`: `{"success": false, "message": "Password must contain at least 8 characters"}`

---

## 3. User & Team Management (`/api/user`)

Mounted at `/api/user`. Requires `authMiddleware`.

### 3.1 Get All Users (Paginated List)
- **Method & Path:** `GET /api/user`
- **Required Permission:** `users.read`
- **Query Parameters:**
  | Parameter | Type | Required | Default | Description |
  |---|---|---|---|---|
  | `page` | integer | No | `1` | Page number (min: 1) |
  | `limit` | integer | No | `10` | Records per page (min: 1, max: 100) |
  | `q` | string | No | `""` | Search text; case-insensitive match on `name`, `email`, or `mobile` |
  | `role` | string | No | `undefined` | Filter by `UserRole` enum (e.g. `SALES_EXECUTIVE`) |
  | `status` | string | No | `undefined` | Filter by status: `"active"` or `"inactive"` |
  | `sort` | string | No | `"createdAt:desc"` | Format: `<field>:<asc\|desc>`. Allowed fields: `name`, `email`, `mobile`, `role`, `createdAt` |
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": [
    {
      "id": "e4b2d358-1549-411a-8e7c-8646b971a629",
      "name": "Jane Doe",
      "email": "jane@zippsalon.com",
      "mobile": "9876543210",
      "role": "SALES_EXECUTIVE",
      "isActive": true,
      "isEmailVerified": false,
      "createdAt": "2026-10-21T08:10:31.000Z",
      "updatedAt": "2026-10-21T08:10:31.000Z"
    }
  ],
  "meta": {
    "page": 1,
    "limit": 10,
    "total": 1,
    "totalPages": 1
  }
}
```
- **Error Responses:**
  - `400 Bad Request`: `{"success": false, "message": "Invalid sort parameter"}`
  - `400 Bad Request`: `{"success": false, "message": "Status must be active or inactive"}`

---

### 3.2 Get User By ID
- **Method & Path:** `GET /api/user/:id`
- **Required Permission:** `users.read`
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "id": "e4b2d358-1549-411a-8e7c-8646b971a629",
    "name": "Jane Doe",
    "email": "jane@zippsalon.com",
    "mobile": "9876543210",
    "role": "SALES_EXECUTIVE",
    "isActive": true,
    "isEmailVerified": false,
    "createdAt": "2026-10-21T08:10:31.000Z",
    "updatedAt": "2026-10-21T08:10:31.000Z"
  },
  "meta": {}
}
```
- **Error Responses:**
  - `404 Not Found`: `{"success": false, "message": "User not found"}`

---

### 3.3 Create New User
- **Method & Path:** `POST /api/user`
- **Required Permission:** `users.create`
- **Request Body:**
```json
{
  "name": "Rahul Sharma",
  "email": "rahul@zippsalon.com",
  "mobile": "9812345678",       // Optional (null/empty allowed)
  "role": "SALES_EXECUTIVE",     // Required UserRole enum
  "password": "Password123"      // Required, minimum 8 characters
}
```
- **Success Response (`201 Created`):**
```json
{
  "success": true,
  "data": {
    "id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
    "name": "Rahul Sharma",
    "email": "rahul@zippsalon.com",
    "mobile": "9812345678",
    "role": "SALES_EXECUTIVE",
    "isActive": true,
    "isEmailVerified": false,
    "createdAt": "2026-11-11T10:00:00.000Z",
    "updatedAt": "2026-11-11T10:00:00.000Z"
  },
  "meta": {}
}
```
- **Error Responses:**
  - `400 Bad Request`: `{"success": false, "message": "Name, email, role, and password are required"}`
  - `409 Conflict`: `{"success": false, "message": "Email is already registered"}`
  - `422 Unprocessable Entity`: `{"success": false, "message": "Password must be at least 8 characters"}`

---

### 3.4 Update User
- **Method & Path:** `PUT /api/user/:id`
- **Required Permission:** `users.update`
- **Request Body:** (All fields optional; only sent fields are updated)
```json
{
  "name": "Rahul Kumar Sharma",
  "email": "rahul.k@zippsalon.com",
  "mobile": "9812345679",
  "role": "SALES_HEAD",
  "password": "NewPassword123" // Minimum 8 characters if provided
}
```
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
    "name": "Rahul Kumar Sharma",
    "email": "rahul.k@zippsalon.com",
    "mobile": "9812345679",
    "role": "SALES_HEAD",
    "isActive": true,
    "isEmailVerified": false,
    "createdAt": "2026-11-11T10:00:00.000Z",
    "updatedAt": "2026-11-11T10:05:00.000Z"
  },
  "meta": {}
}
```
- **Error Responses:**
  - `404 Not Found`: `{"success": false, "message": "User not found"}`
  - `409 Conflict`: `{"success": false, "message": "Email already exists"}`
  - `422 Unprocessable Entity`: `{"success": false, "message": "Password must contain at least 8 characters"}`

---

### 3.5 Deactivate / Reactivate User (Soft Delete)
- **Method & Path:** `DELETE /api/user/:id` OR `PATCH /api/user/:id` OR `PATCH /api/user/:id/status`
- **Required Permission:** `users.delete`
- **Query or Body:** (Optional)
```json
{
  "isActive": false // boolean: false = deactivate, true = reactivate. Defaults to false if omitted.
}
```
*Important:* When deactivating a user, all active refresh tokens for that user are immediately revoked, kicking them out of current sessions.
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "message": "User deactivated successfully" // or "User reactivated successfully"
  },
  "meta": {}
}
```
- **Error Responses:**
  - `404 Not Found`: `{"success": false, "message": "User not found"}`
  - `422 Unprocessable Entity`: `{"success": false, "message": "User is already inactive"}` (or `"User is already active"`)

---

## 4. Roles & Permissions (`/api/roles`)

Mounted at `/api/roles`. Requires `authMiddleware`.

### 4.1 Get All Roles & Available Permission Catalog
- **Method & Path:** `GET /api/roles`
- **Required Permission:** `permissions.read`
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "roles": [
      {
        "id": "SALES_EXECUTIVE",
        "name": "SALES EXECUTIVE",
        "permissions": [
          "dashboard.read",
          "leads.read",
          "leads.create",
          "leads.update",
          "meetings.read",
          "meetings.create",
          "proposals.read",
          "tasks.read"
        ]
      },
      {
        "id": "ADMIN",
        "name": "ADMIN",
        "permissions": ["*"]
      }
    ],
    "scopes": [
      {
        "key": "leads.read",
        "module": "leads",
        "action": "read",
        "description": "View leads list and details"
      },
      {
        "key": "leads.create",
        "module": "leads",
        "action": "create",
        "description": "Create new leads"
      }
    ]
  },
  "meta": {
    "total": 9
  }
}
```

---

### 4.2 Update Role Permissions
- **Method & Path:** `PUT /api/roles/:id/permissions`
- **Required Permission:** `permissions.manage`
- **Path Parameter:** `:id` is the `UserRole` enum string (e.g. `SALES_EXECUTIVE`).
- **Request Body:**
```json
{
  "permissions": [
    "leads.read",
    "leads.create",
    "leads.update",
    "dashboard.read"
  ]
}
```
*Validation:*
- Role `FOUNDER` is protected and cannot be modified.
- Wildcard `*` cannot be manually assigned through this API.
- All strings must exist as active keys in the permissions catalog.
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "role": "SALES_EXECUTIVE",
    "permissions": [
      "leads.read",
      "leads.create",
      "leads.update",
      "dashboard.read"
    ]
  },
  "meta": {}
}
```
- **Error Responses:**
  - `400 Bad Request`: `{"success": false, "message": "permissions must be an array of unique strings"}`
  - `400 Bad Request`: `{"success": false, "message": "Unknown or inactive permissions supplied", "errors": ["invalid.perm"]}`
  - `403 Forbidden`: `{"success": false, "message": "This role is protected"}`
  - `403 Forbidden`: `{"success": false, "message": "Wildcard permission cannot be assigned"}`
  - `404 Not Found`: `{"success": false, "message": "Role not found"}`

---

## 5. Master Data & Lookup Tables (`/api/masters`)

Mounted at `/api/masters`. Controls dropdowns across the CRM.

### Valid Master Types:
1. `stages` (Lead pipeline stages, e.g. "New Lead", "Contacted", "Won", "Lost")
2. `sources` (Lead acquisition sources, e.g. "Instagram", "Referral", "Cold Call")
3. `cities` (Operating cities/territories, e.g. "Mumbai", "Delhi NCR", "Bengaluru")
4. `lost-reasons` (Reasons for losing deals, e.g. "Budget Constraints", "Chose Competitor")
5. `plans` (Commercial subscription packages, e.g. "Starter", "Growth", "Enterprise")

---

### 5.1 Get Masters by Type
- **Method & Path:** `GET /api/masters/:type`
- **Required Permission:** `masters.read`
- **Query Parameters:**
  | Parameter | Type | Required | Default | Description |
  |---|---|---|---|---|
  | `includeInactive` | boolean | No | `false` | If `"true"`, includes disabled master rows |
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": [
    {
      "id": "c1f7b029-7d8f-4903-8d6f-8703f848e025",
      "type": "stages",
      "label": "New Lead",
      "sortOrder": 1,
      "active": true
    },
    {
      "id": "e2a1b3c4-d5e6-47f8-9a0b-1c2d3e4f5a6b",
      "type": "stages",
      "label": "Contacted",
      "sortOrder": 2,
      "active": true
    }
  ],
  "meta": {
    "total": 2
  }
}
```
- **Error Responses:**
  - `400 Bad Request`: `{"success": false, "message": "Type must be one of: stages, sources, cities, lost-reasons, plans"}`

---

### 5.2 Create Master Entry
- **Method & Path:** `POST /api/masters/:type`
- **Required Permission:** `masters.manage`
- **Request Body:**
```json
{
  "label": "Pipedrive Inbound",
  "sortOrder": 10 // Optional integer; auto-increments to last if omitted
}
```
- **Success Response (`201 Created`):**
```json
{
  "success": true,
  "data": {
    "id": "9a8b7c6d-5e4f-3a2b-1c0d-ef9876543210",
    "type": "sources",
    "label": "Pipedrive Inbound",
    "sortOrder": 10,
    "active": true
  },
  "meta": {}
}
```
- **Error Responses:**
  - `400 Bad Request`: `{"success": false, "message": "Label is required"}`
  - `409 Conflict`: `{"success": false, "message": "This value already exists in the list"}`

---

### 5.3 Update Master Entry
- **Method & Path:** `PUT /api/masters/:type/:id`
- **Required Permission:** `masters.manage`
- **Request Body:**
```json
{
  "label": "Instagram & Meta Ads", // Optional
  "sortOrder": 3,                  // Optional integer
  "active": true                   // Optional boolean
}
```
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "id": "9a8b7c6d-5e4f-3a2b-1c0d-ef9876543210",
    "type": "sources",
    "label": "Instagram & Meta Ads",
    "sortOrder": 3,
    "active": true
  },
  "meta": {}
}
```
- **Error Responses:**
  - `400 Bad Request`: `{"success": false, "message": "Label cannot be empty"}`
  - `404 Not Found`: `{"success": false, "message": "Master value not found"}`

---

### 5.4 Delete Master Entry
- **Method & Path:** `DELETE /api/masters/:type/:id`
- **Required Permission:** `masters.manage`
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "message": "Master value deleted successfully"
  },
  "meta": {}
}
```
- **Error Responses:**
  - `404 Not Found`: `{"success": false, "message": "Master value not found"}`
  - `422 Unprocessable Entity`: `{"success": false, "message": "Cannot delete: this value is used by one or more leads"}`

---

## 6. Leads CRM Core (`/api/leads`)

Mounted at `/api/leads`. All lead sub-routes require `authMiddleware`.

### Lead Scoring & Calculation Context:
- `score` (0-100) and `probability` (0-100) are **calculated automatically on the server**:
  - Stage probability: "New Lead": 10%, "Contacted": 20%, "Qualified": 30%, "Meeting Scheduled": 40%, "Meeting Completed": 50%, "Demo Scheduled": 55%, "Demo Completed": 60%, "Proposal Shared": 70%, "Negotiation": 80%, "Verbal Confirmation": 90%, "Agreement Sent": 95%, "Payment Pending": 98%, "Won": 100%, "Lost": 0%.
  - Score components: Stage weight (60%), priority bonus (High: +15, Medium: +8), expected revenue (>₹5L: +15, >₹1L: +10, >0: +5), profile completeness (GST, PAN, staff, current software: +2 each, max 10).
- New leads automatically enter the `New Lead` stage and are assigned to the user creating them.

---

### 6.1 List & Kanban

#### 6.1.1 Get Leads (Paginated List)
- **Method & Path:** `GET /api/leads`
- **Required Permission:** `leads.read`
- **Query Parameters:**
  | Parameter | Type | Required | Default | Description |
  |---|---|---|---|---|
  | `page` | integer | No | `1` | Page number |
  | `limit` | integer | No | `10` | Page limit (max 100) |
  | `status` | string | No | `"ACTIVE"` | `"ACTIVE"` or `"ARCHIVED"` |
  | `q` | string | No | `""` | Search text; searches `salon`, `owner`, `mobile`, `email` |
  | `filter` | string | No | `undefined` | Quick filters: `"all"`, `"high-priority"`, `"hot"` (score >= 80), `"overdue"` |
  | `overdue` | boolean | No | `undefined` | If `"true"`, filters nextFollowup < now for non-closed leads |
  | `priority` | string | No | `undefined` | `"HIGH"`, `"MEDIUM"`, `"LOW"` |
  | `minScore` | integer | No | `undefined` | 0 to 100 |
  | `city` | UUID | No | `undefined` | Filter by `cityId` |
  | `stage` | UUID | No | `undefined` | Filter by `stageId` |
  | `source` | UUID | No | `undefined` | Filter by `sourceId` |
  | `exec` | UUID | No | `undefined` | Filter by assigned user (`execId`) |
  | `sort` | string | No | `"createdAt:desc"` | Format: `<field>:<asc\|desc>`. Allowed fields: `createdAt`, `score`, `expectedRevenue`, `nextFollowup`, `salon` |

- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": [
    {
      "id": "6a9e1d2c-3b4a-5f6e-7d8c-9b0a1f2e3d4c",
      "salon": "Glamour Cuts & Spa",
      "owner": "Suresh Raina",
      "mobile": "9876543210",
      "email": "suresh@glamourcuts.com",
      "state": "Maharashtra",
      "score": 85,
      "probability": 70,
      "expectedRevenue": "350000.00",
      "priority": "HIGH",
      "status": "ACTIVE",
      "riskLevel": "LOW",
      "lastFollowup": "2026-11-08T10:00:00.000Z",
      "nextFollowup": "2026-11-15T10:00:00.000Z",
      "createdAt": "2026-11-01T08:30:00.000Z",
      "updatedAt": "2026-11-08T10:00:00.000Z",
      "city": { "id": "c1f7b029-...", "label": "Mumbai" },
      "source": { "id": "9a8b7c6d-...", "label": "Instagram" },
      "stage": { "id": "e2a1b3c4-...", "label": "Proposal Shared" },
      "exec": { "id": "e4b2d358-...", "name": "Jane Doe" }
    }
  ],
  "meta": {
    "page": 1,
    "limit": 10,
    "total": 1,
    "totalPages": 1
  }
}
```

#### 6.1.2 Get Leads Kanban Board
- **Method & Path:** `GET /api/leads/kanban`
- **Required Permission:** `leads.read`
- **Query Parameters:** Supports the same filtering parameters as `GET /api/leads` (`status`, `q`, `filter`, `priority`, `minScore`, `overdue`, `city`, `stage`, `source`, `exec`).
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": [
    {
      "stage": {
        "id": "c1f7b029-7d8f-4903-8d6f-8703f848e025",
        "label": "New Lead",
        "sortOrder": 1
      },
      "count": 1,
      "leads": [
        {
          "id": "6a9e1d2c-3b4a-5f6e-7d8c-9b0a1f2e3d4c",
          "salon": "Glamour Cuts & Spa",
          "owner": "Suresh Raina",
          "mobile": "9876543210",
          "email": "suresh@glamourcuts.com",
          "state": "Maharashtra",
          "score": 35,
          "probability": 10,
          "expectedRevenue": "150000.00",
          "priority": "HIGH",
          "status": "ACTIVE",
          "riskLevel": null,
          "lastFollowup": null,
          "nextFollowup": "2026-11-14T10:00:00.000Z",
          "createdAt": "2026-11-01T08:30:00.000Z",
          "updatedAt": "2026-11-01T08:30:00.000Z",
          "city": { "id": "c1f7b029-...", "label": "Mumbai" },
          "source": { "id": "9a8b7c6d-...", "label": "Instagram" },
          "stage": { "id": "c1f7b029-...", "label": "New Lead" },
          "exec": { "id": "e4b2d358-...", "name": "Jane Doe" }
        }
      ]
    }
  ],
  "meta": {
    "totalLeads": 1
  }
}
```

---

### 6.2 Import & Export

#### 6.2.1 Bulk Import Leads from CSV
- **Method & Path:** `POST /api/leads/import`
- **Required Permission:** `leads.import`
- **Request Format:** `multipart/form-data`
- **Form Field:** `file` (a `.csv` file buffer, max 500 rows).
- **Required CSV Header Columns:** `salon`, `owner`, `mobile`.
- **Optional CSV Header Columns:** `email`, `city`, `source`, `state`, `address`, `expectedRevenue`, `priority`.
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "imported": 48,
    "skipped": 2,
    "errors": [
      {
        "row": 5,
        "message": "City \"Pune\" not found"
      },
      {
        "row": 12,
        "message": "Mobile number already exists"
      }
    ]
  },
  "meta": {
    "totalRows": 50
  }
}
```
- **Error Responses:**
  - `400 Bad Request`: `{"success": false, "message": "Upload a CSV file in the 'file' field"}`
  - `400 Bad Request`: `{"success": false, "message": "Missing column(s): salon, owner, mobile"}`
  - `400 Bad Request`: `{"success": false, "message": "Too many rows. The maximum is 500 per file"}`

#### 6.2.2 Export Leads
- **Method & Path:** `GET /api/leads/export`
- **Required Permission:** `leads.export`
- **Query Parameters:**
  | Parameter | Type | Required | Default | Description |
  |---|---|---|---|---|
  | `format` | string | No | `"xlsx"` | `"xlsx"` or `"csv"` |
  | *all list filters* | - | No | - | Supports all filters from `GET /api/leads` |
- **Success Response (`200 OK`):**
  - **Returns:** Binary file stream.
  - **Headers:**
    - If format is `"csv"`: `Content-Type: text/csv; charset=utf-8`, `Content-Disposition: attachment; filename="leads-YYYY-MM-DD.csv"`
    - If format is `"xlsx"`: `Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`, `Content-Disposition: attachment; filename="leads-YYYY-MM-DD.xlsx"`

---

### 6.3 Single Lead CRUD

#### 6.3.1 Create Lead
- **Method & Path:** `POST /api/leads`
- **Required Permission:** `leads.create`
- **Request Body:**
```json
{
  "salon": "Enrich Salon Bandra",              // Required, string
  "owner": "Vikram Mehta",                     // Required, string
  "mobile": "+919820012345",                  // Required, phone regex: ^\+?[0-9\s-]{7,15}$
  "email": "vikram@enrichbandra.com",         // Optional, valid email regex
  "cityId": "c1f7b029-7d8f-4903-8d6f-8703f848e025", // Optional UUID (Master city)
  "sourceId": "9a8b7c6d-5e4f-3a2b-1c0d-ef9876543210", // Optional UUID (Master source)
  "address": "Hill Road, Bandra West",        // Optional string
  "state": "Maharashtra",                     // Optional string
  "expectedRevenue": 250000,                  // Optional number >= 0
  "monthlyRevenue": 800000,                   // Optional number >= 0
  "priority": "HIGH",                         // Optional: "HIGH" | "MEDIUM" | "LOW" (default "MEDIUM")
  "status": "ACTIVE",                         // Optional: "ACTIVE" | "ARCHIVED" (default "ACTIVE")
  "riskLevel": "LOW",                         // Optional: "LOW" | "MEDIUM" | "HIGH"
  "nextFollowup": "2026-11-20T10:00:00.000Z", // Optional ISO date
  "gst": "27AAAAA0000A1Z5",                   // Optional, auto-uppercased
  "pan": "ABCDE1234F",                        // Optional, auto-uppercased
  "salonType": "Unisex Premium",              // Optional string
  "staff": 12,                                // Optional integer >= 0
  "branches": 2,                              // Optional integer >= 0
  "currentSoftware": "Zenoti",                // Optional string
  "competitor": "Fresha",                     // Optional string
  "painPoints": "Slow billing and no CRM",    // Optional string
  "requirements": "Automated WhatsApp marketing" // Optional string
}
```
- **Success Response (`201 Created`):**
```json
{
  "success": true,
  "data": {
    "id": "6a9e1d2c-3b4a-5f6e-7d8c-9b0a1f2e3d4c",
    "salon": "Enrich Salon Bandra",
    "owner": "Vikram Mehta",
    "mobile": "+919820012345",
    "email": "vikram@enrichbandra.com",
    "address": "Hill Road, Bandra West",
    "state": "Maharashtra",
    "cityId": "c1f7b029-7d8f-4903-8d6f-8703f848e025",
    "sourceId": "9a8b7c6d-5e4f-3a2b-1c0d-ef9876543210",
    "execId": "e4b2d358-1549-411a-8e7c-8646b971a629",
    "stageId": "c1f7b029-7d8f-4903-8d6f-8703f848e025",
    "lostReasonId": null,
    "score": 45,
    "probability": 10,
    "expectedRevenue": "250000.00",
    "monthlyRevenue": "800000.00",
    "priority": "HIGH",
    "status": "ACTIVE",
    "riskLevel": "LOW",
    "gst": "27AAAAA0000A1Z5",
    "pan": "ABCDE1234F",
    "salonType": "Unisex Premium",
    "staff": 12,
    "branches": 2,
    "currentSoftware": "Zenoti",
    "competitor": "Fresha",
    "painPoints": "Slow billing and no CRM",
    "requirements": "Automated WhatsApp marketing",
    "lastFollowup": null,
    "nextFollowup": "2026-11-20T10:00:00.000Z",
    "createdAt": "2026-11-11T11:00:00.000Z",
    "updatedAt": "2026-11-11T11:00:00.000Z",
    "city": { "id": "c1f7b029-...", "label": "Mumbai" },
    "source": { "id": "9a8b7c6d-...", "label": "Instagram" },
    "stage": { "id": "c1f7b029-...", "label": "New Lead" },
    "lostReason": null,
    "exec": {
      "id": "e4b2d358-...",
      "name": "Jane Doe",
      "email": "jane@zippsalon.com"
    },
    "checklist": {
      "leadId": "6a9e1d2c-...",
      "gst": false,
      "pan": false,
      "agreement": false,
      "payment": false,
      "documents": false,
      "menu": false,
      "staff": false,
      "brandAssets": false,
      "googleBusinessProfile": false
    }
  },
  "meta": {}
}
```
- **Error Responses:**
  - `400 Bad Request`: `{"success": false, "message": "salon is required"}`
  - `400 Bad Request`: `{"success": false, "message": "Mobile number is not valid"}`
  - `400 Bad Request`: `{"success": false, "message": "City not found"}`

#### 6.3.2 Get Lead By ID
- **Method & Path:** `GET /api/leads/:id`
- **Required Permission:** `leads.read`
- **Success Response (`200 OK`):** Returns full lead detail object with relations (same shape as Create response above).
- **Error Responses:**
  - `404 Not Found`: `{"success": false, "message": "Lead not found"}`

#### 6.3.3 Update Lead Details
- **Method & Path:** `PUT /api/leads/:id`
- **Required Permission:** `leads.update`
- **Request Body:** Partial profile fields. Stage and owner **CANNOT** be updated here (use `/stage` and `/assign`). Score and probability are recalculated automatically.
- **Success Response (`200 OK`):** Returns updated lead detail object.
- **Error Responses:**
  - `400 Bad Request`: `{"success": false, "message": "No valid fields to update"}`
  - `404 Not Found`: `{"success": false, "message": "Lead not found"}`

#### 6.3.4 Update Lead Stage
- **Method & Path:** `PUT /api/leads/:id/stage`
- **Required Permission:** `leads.update`
- **Request Body:**
```json
{
  "stageId": "e2a1b3c4-d5e6-47f8-9a0b-1c2d3e4f5a6b",     // Required UUID
  "lostReasonId": "5f6e7d8c-9b0a-1f2e-3d4c-6a9e1d2c3b4a", // Required IF moving to "Lost"
  "comment": "Client agreed to sign after demo"          // Optional string for timeline
}
```
*Business Logic:* Automatically creates a timeline entry of type `stage_change` ("Stage changed from X to Y") and triggers notification if moved to `Won` or `Lost`.
- **Success Response (`200 OK`):** Returns updated lead detail object.
- **Error Responses:**
  - `400 Bad Request`: `{"success": false, "message": "stageId is required"}`
  - `400 Bad Request`: `{"success": false, "message": "Stage not found"}`
  - `422 Unprocessable Entity`: `{"success": false, "message": "Lead is already in this stage"}`
  - `422 Unprocessable Entity`: `{"success": false, "message": "A valid lostReasonId is required when moving a lead to Lost"}`

#### 6.3.5 Assign Lead Executive
- **Method & Path:** `PUT /api/leads/:id/assign`
- **Required Permission:** `leads.assign`
- **Request Body:**
```json
{
  "execId": "a1b2c3d4-e5f6-7890-abcd-ef1234567890" // Required User UUID
}
```
- **Success Response (`200 OK`):** Returns updated lead detail object.
- **Error Responses:**
  - `400 Bad Request`: `{"success": false, "message": "execId is required"}`
  - `400 Bad Request`: `{"success": false, "message": "User not found or inactive"}`
  - `422 Unprocessable Entity`: `{"success": false, "message": "Lead is already assigned to this person"}`

#### 6.3.6 Delete / Archive Lead
- **Method & Path:** `DELETE /api/leads/:id`
- **Required Permission:** `leads.delete`
- **Query Parameters:**
  | Parameter | Type | Required | Default | Description |
  |---|---|---|---|---|
  | `permanent` | boolean | No | `false` | If `"true"`, hard deletes row (FOUNDER or ADMIN role only). If false, sets status to `ARCHIVED`. |
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "message": "Lead archived successfully" // or "Lead deleted permanently"
  },
  "meta": {}
}
```
- **Error Responses:**
  - `403 Forbidden`: `{"success": false, "message": "Only a Founder or Admin can delete permanently"}`
  - `404 Not Found`: `{"success": false, "message": "Lead not found"}`

---

### 6.4 Activity Timeline

#### 6.4.1 Get Timeline Entries
- **Method & Path:** `GET /api/leads/:id/timeline`
- **Required Permission:** `leads.read`
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": [
    {
      "id": "3b4a5f6e-7d8c-9b0a-1f2e-3d4c6a9e1d2c",
      "type": "call",
      "text": "Spoke to salon owner Vikram about pricing plans",
      "sub": "Follow up next Tuesday with tailored proposal",
      "createdAt": "2026-11-10T14:30:00.000Z",
      "createdBy": {
        "id": "e4b2d358-1549-411a-8e7c-8646b971a629",
        "name": "Jane Doe"
      }
    }
  ],
  "meta": {
    "total": 1
  }
}
```

#### 6.4.2 Add Timeline Entry
- **Method & Path:** `POST /api/leads/:id/timeline`
- **Required Permission:** `leads.update`
- **Request Body:**
```json
{
  "type": "call", // Allowed: "call", "visit", "demo", "meeting", "whatsapp", "email", "note", "other"
  "text": "Discussed feature requirements", // Required string
  "sub": "Wants multi-branch inventory support" // Optional string
}
```
*Note:* Also updates the lead's `lastFollowup` timestamp to current time.
- **Success Response (`201 Created`):**
```json
{
  "success": true,
  "data": {
    "id": "7d8c9b0a-1f2e-3d4c-6a9e-1d2c3b4a5f6e",
    "type": "call",
    "text": "Discussed feature requirements",
    "sub": "Wants multi-branch inventory support",
    "createdAt": "2026-11-11T12:00:00.000Z",
    "createdBy": {
      "id": "e4b2d358-1549-411a-8e7c-8646b971a629",
      "name": "Jane Doe"
    }
  },
  "meta": {}
}
```

---

### 6.5 Go-Live Checklist

#### 6.5.1 Get Checklist
- **Method & Path:** `GET /api/leads/:id/checklist`
- **Required Permission:** `leads.read`
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "leadId": "6a9e1d2c-3b4a-5f6e-7d8c-9b0a1f2e3d4c",
    "gst": true,
    "pan": true,
    "agreement": false,
    "payment": false,
    "documents": false,
    "menu": false,
    "staff": false,
    "brandAssets": false,
    "googleBusinessProfile": false,
    "updatedAt": "2026-11-10T12:00:00.000Z",
    "completed": 2,
    "total": 9
  },
  "meta": {}
}
```

#### 6.5.2 Update Checklist Item
- **Method & Path:** `PUT /api/leads/:id/checklist`
- **Required Permission:** `leads.update`
- **Request Body:**
```json
{
  "key": "agreement", // One of: "gst", "pan", "agreement", "payment", "documents", "menu", "staff", "brandAssets", "googleBusinessProfile"
  "done": true        // Required boolean
}
```
- **Success Response (`200 OK`):** Returns the full checklist with updated `completed` count (same shape as 6.5.1).

---

### 6.6 Lead Notes

#### 6.6.1 Get Notes
- **Method & Path:** `GET /api/leads/:id/notes`
- **Required Permission:** `leads.read`
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": [
    {
      "id": "f2e3d4c6-a9e1-d2c3-b4a5-f6e7d8c9b0a1",
      "text": "Owner requested a discount on annual subscription",
      "createdAt": "2026-11-09T11:00:00.000Z",
      "updatedAt": "2026-11-09T11:00:00.000Z",
      "author": {
        "id": "e4b2d358-1549-411a-8e7c-8646b971a629",
        "name": "Jane Doe"
      }
    }
  ],
  "meta": { "total": 1 }
}
```

#### 6.6.2 Create Note
- **Method & Path:** `POST /api/leads/:id/notes`
- **Required Permission:** `leads.update`
- **Request Body:**
```json
{
  "text": "Client wants demonstration on mobile tablet interface" // Max 5000 chars
}
```
- **Success Response (`201 Created`):** Returns created note object with `author`.

#### 6.6.3 Update Note
- **Method & Path:** `PUT /api/leads/:id/notes/:noteId`
- **Required Permission:** `leads.update`
- **Request Body:** `{ "text": "Updated content" }`
*Rule:* Users can only edit their **own** notes (returns `403` otherwise).

#### 6.6.4 Delete Note
- **Method & Path:** `DELETE /api/leads/:id/notes/:noteId`
- **Required Permission:** `leads.update`
*Rule:* Users can only delete their **own** notes (returns `403` otherwise).
- **Success Response (`200 OK`):** `{"success": true, "data": {"message": "Note deleted successfully"}, "meta": {}}`

---

### 6.7 Lead Attachments & Files

#### 6.7.1 Get Attachments
- **Method & Path:** `GET /api/leads/:id/attachments`
- **Required Permission:** `leads.read`
*Note:* The backend automatically generates temporary **Supabase pre-signed download URLs** (valid for 1 hour).
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": [
    {
      "id": "5f6e7d8c-9b0a-1f2e-3d4c-6a9e1d2c3b4a",
      "type": "FILE", // "FILE" or "VOICE_NOTE"
      "name": "salon-menu.pdf",
      "url": "https://xyz.supabase.co/storage/v1/object/sign/lead-attachments/leads/...?token=...",
      "size": 245120,
      "createdAt": "2026-11-05T10:00:00.000Z",
      "uploadedBy": {
        "id": "e4b2d358-1549-411a-8e7c-8646b971a629",
        "name": "Jane Doe"
      }
    }
  ],
  "meta": { "total": 1 }
}
```

#### 6.7.2 Upload Attachment
- **Method & Path:** `POST /api/leads/:id/attachments`
- **Required Permission:** `leads.update`
- **Format:** `multipart/form-data`
- **Form Fields:**
  - `file`: file buffer (binary).
  - `type`: `"FILE"` or `"VOICE_NOTE"` (optional, defaults to `"FILE"`).
*Validation:* If `type === "VOICE_NOTE"`, `file.mimetype` must start with `audio/`.
- **Success Response (`201 Created`):** Returns uploaded attachment object with pre-signed URL (same format as 6.7.1).

#### 6.7.3 Delete Attachment
- **Method & Path:** `DELETE /api/leads/:id/attachments/:attId`
- **Required Permission:** `leads.update`
*Rule:* Users can only delete their **own** uploads.
- **Success Response (`200 OK`):** `{"success": true, "data": {"message": "Attachment deleted successfully"}, "meta": {}}`

---

## 7. Meetings Management (`/api/meetings`)

Mounted at `/api/meetings`. All routes require `authMiddleware`.

### 7.1 Get Meetings List
- **Method & Path:** `GET /api/meetings`
- **Required Permission:** `meetings.read`
- **Query Parameters:**
  | Parameter | Type | Required | Default | Description |
  |---|---|---|---|---|
  | `leadId` | UUID | No | `undefined` | Filter by specific lead |
  | `status` | string | No | `undefined` | `"SCHEDULED"`, `"COMPLETED"`, `"NO_SHOW"`, `"CANCELLED"` |
  | `from` | string | No | `undefined` | `YYYY-MM-DD` |
  | `to` | string | No | `undefined` | `YYYY-MM-DD` |
  | `q` | string | No | `""` | Search text; matches salon, owner, mobile, email, link/location, notes, outcome |
  | `sort` | string | No | `"date:asc"` | `<field>:<asc\|desc>`. Allowed fields: `date`, `time`, `createdAt`, `status`, `type` |
  | `page` | integer | No | `1` | Page number |
  | `limit` | integer/string | No | `10` | 1-100 or `"all"` |
  | `all` | boolean | No | `false` | If `"true"`, disables pagination |
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": [
    {
      "id": "1a2b3c4d-5e6f-7a8b-9c0d-1e2f3a4b5c6d",
      "leadId": "6a9e1d2c-3b4a-5f6e-7d8c-9b0a1f2e3d4c",
      "execId": "e4b2d358-1549-411a-8e7c-8646b971a629",
      "date": "2026-11-15T00:00:00.000Z",
      "time": "14:30",
      "type": "GOOGLE_MEET", // "OFFLINE_VISIT" | "GOOGLE_MEET" | "ZOOM"
      "linkOrLocation": "https://meet.google.com/abc-defg-hij",
      "notes": "Show inventory reporting module",
      "status": "SCHEDULED", // "SCHEDULED" | "COMPLETED" | "NO_SHOW" | "CANCELLED"
      "outcome": null,
      "createdAt": "2026-11-11T12:00:00.000Z",
      "lead": {
        "id": "6a9e1d2c-...",
        "salon": "Glamour Cuts & Spa",
        "owner": "Suresh Raina"
      },
      "exec": {
        "id": "e4b2d358-...",
        "name": "Jane Doe"
      }
    }
  ],
  "meta": {
    "page": 1,
    "limit": 10,
    "total": 1,
    "totalPages": 1
  }
}
```

---

### 7.2 Get Meeting KPI Stats
- **Method & Path:** `GET /api/meetings/stats`
- **Required Permission:** `meetings.read`
- **Query Parameters:**
  | Parameter | Type | Required | Default | Description |
  |---|---|---|---|---|
  | `range` | string | No | `"month"` | `"today"`, `"week"`, `"month"`, `"all"` |
  | `from` | string | No | `undefined` | Custom date `YYYY-MM-DD` |
  | `to` | string | No | `undefined` | Custom date `YYYY-MM-DD` |
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "range": {
      "type": "month",
      "from": "2026-11-01",
      "to": "2026-11-30"
    },
    "scheduled": 8,
    "completed": 15,
    "noShows": 2,
    "cancelled": 1,
    "total": 26,
    "demoConversion": {
      "converted": 10,
      "completedLeads": 15,
      "rate": 66.7
    }
  }
}
```

---

### 7.3 Get Meeting By ID
- **Method & Path:** `GET /api/meetings/:id`
- **Required Permission:** `meetings.read`
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "id": "1a2b3c4d-5e6f-7a8b-9c0d-1e2f3a4b5c6d",
    "leadId": "6a9e1d2c-3b4a-5f6e-7d8c-9b0a1f2e3d4c",
    "execId": "e4b2d358-1549-411a-8e7c-8646b971a629",
    "date": "2026-11-15T00:00:00.000Z",
    "time": "14:30",
    "type": "GOOGLE_MEET",
    "linkOrLocation": "https://meet.google.com/abc-defg-hij",
    "notes": "Show inventory reporting module",
    "status": "SCHEDULED",
    "outcome": null,
    "createdAt": "2026-11-11T12:00:00.000Z",
    "lead": { "id": "6a9e1d2c-...", "salon": "Glamour Cuts & Spa", "owner": "Suresh Raina" },
    "exec": { "id": "e4b2d358-...", "name": "Jane Doe" }
  }
}
```

---

### 7.4 Create Meeting
- **Method & Path:** `POST /api/meetings`
- **Required Permission:** `meetings.create`
- **Request Body:**
```json
{
  "leadId": "6a9e1d2c-3b4a-5f6e-7d8c-9b0a1f2e3d4c", // Required UUID
  "date": "2026-11-20",                              // Required "YYYY-MM-DD"
  "time": "15:00",                                   // Required "HH:mm" (24-hour)
  "type": "OFFLINE_VISIT",                           // Required: "OFFLINE_VISIT" | "GOOGLE_MEET" | "ZOOM"
  "linkOrLocation": "Shop 4, Phoenix Mall, Mumbai", // Optional string
  "notes": "Bring sample product brochure",          // Optional string
  "execId": "e4b2d358-1549-411a-8e7c-8646b971a629"  // Optional UUID (defaults to creator)
}
```
- **Success Response (`201 Created`):** Returns meeting object (same format as 7.3).

---

### 7.5 Update Meeting
- **Method & Path:** `PUT /api/meetings/:id`
- **Required Permission:** `meetings.update`
- **Request Body:** Any of `{ date, time, type, linkOrLocation, notes, execId }`.
- **Success Response (`200 OK`):** Returns updated meeting object.

---

### 7.6 Update Meeting Status & Outcome
- **Method & Path:** `PUT /api/meetings/:id/outcome`
- **Required Permission:** `meetings.update`
- **Request Body:**
```json
{
  "status": "COMPLETED", // Required: "SCHEDULED" | "COMPLETED" | "NO_SHOW" | "CANCELLED"
  "outcome": "Owner was impressed; sending proposal for Growth Plan" // Optional string
}
```
- **Success Response (`200 OK`):** Returns updated meeting object.

---

### 7.7 Delete Meeting
- **Method & Path:** `DELETE /api/meetings/:id`
- **Required Permission:** `meetings.delete`
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "message": "Meeting deleted"
  }
}
```

---

## 8. Tasks & Kanban Board (`/api/tasks`)

Mounted at `/api/tasks`. All routes require `authMiddleware`.

### 8.1 Get Tasks (List View)
- **Method & Path:** `GET /api/tasks`
- **Required Permission:** `tasks.read`
- **Query Parameters:**
  | Parameter | Type | Required | Default | Description |
  |---|---|---|---|---|
  | `status` | string | No | `undefined` | `"TODO"`, `"IN_PROGRESS"`, `"DONE"` |
  | `assignee` | string | No | `undefined` | User UUID or `"me"` (resolves to logged-in user) |
  | `leadId` | UUID | No | `undefined` | Filter by related lead |
  | `due` | string | No | `undefined` | `"overdue"`, `"today"`, `"week"`, `"none"` |
  | `q` | string | No | `""` | Search title, salon, owner, mobile, assignee name |
  | `sort` | string | No | `"dueDate:asc"` | Fields: `createdAt`, `dueDate`, `priority`, `status`, `title`, `completedAt` |
  | `page` | integer | No | `1` | Page number |
  | `limit` | integer/string | No | `10` | 1-100 or `"all"` |
  | `all` | boolean | No | `false` | Disables pagination |
  | `view` / `board` | string/bool | No | `undefined` | If `view=board` or `board=true`, switches to Kanban Board output |
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": [
    {
      "id": "2b3c4d5e-6f7a-8b9c-0d1e-2f3a4b5c6d7e",
      "title": "Send updated quotation with 10% discount",
      "leadId": "6a9e1d2c-3b4a-5f6e-7d8c-9b0a1f2e3d4c",
      "assigneeId": "e4b2d358-1549-411a-8e7c-8646b971a629",
      "priority": "HIGH", // "HIGH" | "MEDIUM" | "LOW"
      "dueDate": "2026-11-14T00:00:00.000Z",
      "status": "TODO",   // "TODO" | "IN_PROGRESS" | "DONE"
      "createdAt": "2026-11-11T12:00:00.000Z",
      "completedAt": null,
      "lead": {
        "id": "6a9e1d2c-...",
        "salon": "Glamour Cuts & Spa",
        "owner": "Suresh Raina"
      },
      "assignee": {
        "id": "e4b2d358-...",
        "name": "Jane Doe"
      }
    }
  ],
  "meta": {
    "page": 1,
    "limit": 10,
    "total": 1,
    "totalPages": 1
  }
}
```

---

### 8.2 Get Tasks Kanban Board
- **Method & Path:** `GET /api/tasks/board` OR `GET /api/tasks/kanban` OR `GET /api/tasks?view=board`
- **Required Permission:** `tasks.read`
- **Query Parameters:** Supports same filters (`assignee`, `leadId`, `due`, `q`).
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "TODO": [ /* Array of Task objects */ ],
    "IN_PROGRESS": [ /* Array of Task objects */ ],
    "DONE": [ /* Array of Task objects */ ]
  },
  "counts": {
    "TODO": 4,
    "IN_PROGRESS": 2,
    "DONE": 8
  },
  "total": 14
}
```

---

### 8.3 Get Task By ID
- **Method & Path:** `GET /api/tasks/:id`
- **Required Permission:** `tasks.read`
- **Success Response (`200 OK`):** Returns `{ "success": true, "data": <TaskObject> }`.

---

### 8.4 Create Task
- **Method & Path:** `POST /api/tasks`
- **Required Permission:** `tasks.create`
- **Request Body:**
```json
{
  "title": "Call manager regarding KYC approval", // Required string, max 200 chars
  "priority": "HIGH",                             // Optional: "HIGH" | "MEDIUM" | "LOW" (default "MEDIUM")
  "dueDate": "2026-11-18",                        // Optional "YYYY-MM-DD" or ISO string
  "leadId": "6a9e1d2c-3b4a-5f6e-7d8c-9b0a1f2e3d4c", // Optional UUID
  "assigneeId": "e4b2d358-1549-411a-8e7c-8646b971a629" // Optional UUID (defaults to creator; send null for unassigned)
}
```
*Note:* Triggers in-app notification to the assigned user.
- **Success Response (`201 Created`):** Returns `{ "success": true, "data": <TaskObject> }`.

---

### 8.5 Update Task
- **Method & Path:** `PUT /api/tasks/:id`
- **Required Permission:** `tasks.update`
- **Request Body:** Any of `{ title, priority, dueDate, leadId, assigneeId }`.
- **Success Response (`200 OK`):** Returns `{ "success": true, "data": <TaskObject> }`.

---

### 8.6 Update Task Status (Drag & Drop)
- **Method & Path:** `PUT /api/tasks/:id/status`
- **Required Permission:** `tasks.update`
- **Request Body:**
```json
{
  "status": "DONE" // "TODO" | "IN_PROGRESS" | "DONE"
}
```
*Note:* Automatically sets `completedAt` to current timestamp if moved to `DONE`, or `null` otherwise.
- **Success Response (`200 OK`):** Returns `{ "success": true, "data": <TaskObject> }`.

---

### 8.7 Delete Task
- **Method & Path:** `DELETE /api/tasks/:id`
- **Required Permission:** `tasks.delete`
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "message": "Task deleted"
}
```

---

## 9. Quotations & Proposals (`/api/proposals`)

Mounted at `/api/proposals`. All routes require `authMiddleware`.

### State Machine & Edit Rules:
- **Status Lifecycle:** `DRAFT` ➔ `SENT` ➔ `VIEWED` ➔ `NEGOTIATION` ➔ `SIGNED`.
- **DRAFT Lock:** Field editing (`amount`, `discount`, `planId`, `validTill`, `terms`) and deletion are **ONLY** permitted while status is `DRAFT`.
- Once sent or signed, only valid forward state transitions are allowed.

---

### 9.1 Get Proposals List
- **Method & Path:** `GET /api/proposals`
- **Required Permission:** `proposals.read`
- **Query Parameters:**
  | Parameter | Type | Required | Default | Description |
  |---|---|---|---|---|
  | `status` | string | No | `undefined` | `"DRAFT"`, `"SENT"`, `"VIEWED"`, `"NEGOTIATION"`, `"SIGNED"` |
  | `leadId` | UUID | No | `undefined` | Filter proposals for a lead |
  | `q` | string | No | `""` | Search text; matches signerName, terms, salon, owner, mobile, email, plan label |
  | `sort` | string | No | `"createdAt:desc"` | Fields: `createdAt`, `amount`, `discount`, `validTill`, `sentAt`, `signedAt`, `status` |
  | `page` | integer | No | `1` | Page number |
  | `limit` | integer/string | No | `10` | 1-100 or `"all"` |
  | `all` | boolean | No | `false` | Disables pagination |
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": [
    {
      "id": "3c4d5e6f-7a8b-9c0d-1e2f-3a4b5c6d7e8f",
      "leadId": "6a9e1d2c-3b4a-5f6e-7d8c-9b0a1f2e3d4c",
      "planId": "8f7e6d5c-4b3a-2f1e-0d9c-8b7a6f5e4d3c",
      "amount": "120000.00",
      "discount": "10000.00",
      "terms": "Annual billing upfront. Includes 3 staff onboarding sessions.",
      "status": "SENT",
      "sentAt": "2026-11-10T14:00:00.000Z",
      "viewedAt": null,
      "signedAt": null,
      "signerName": null,
      "pdfUrl": null,
      "signatureUrl": null,
      "validTill": "2026-12-10T00:00:00.000Z",
      "createdById": "e4b2d358-1549-411a-8e7c-8646b971a629",
      "createdAt": "2026-11-10T12:00:00.000Z",
      "updatedAt": "2026-11-10T14:00:00.000Z",
      "lead": {
        "id": "6a9e1d2c-...",
        "salon": "Glamour Cuts & Spa",
        "owner": "Suresh Raina",
        "mobile": "9876543210",
        "email": "suresh@glamourcuts.com"
      },
      "plan": {
        "id": "8f7e6d5c-...",
        "label": "Growth"
      },
      "createdBy": {
        "id": "e4b2d358-...",
        "name": "Jane Doe"
      }
    }
  ],
  "meta": {
    "page": 1,
    "limit": 10,
    "total": 1,
    "totalPages": 1
  },
  "page": 1,
  "limit": 10,
  "total": 1,
  "pages": 1
}
```

---

### 9.2 Get Proposal KPI Stats
- **Method & Path:** `GET /api/proposals/stats`
- **Required Permission:** `proposals.read`
- **Query Parameters:**
  | Parameter | Type | Required | Default | Description |
  |---|---|---|---|---|
  | `range` | string | No | `"month"` | `"today"`, `"week"`, `"month"`, `"all"` |
  | `from` | string | No | `undefined` | Custom date `YYYY-MM-DD` |
  | `to` | string | No | `undefined` | Custom date `YYYY-MM-DD` |
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "range": {
    "type": "month",
    "start": "2026-11-01T00:00:00.000Z",
    "end": "2026-11-30T00:00:00.000Z"
  },
  "sent": 8,
  "signed": 4,
  "awaiting": 3,
  "pipelineValue": 330000
}
```

---

### 9.3 Get Proposal By ID
- **Method & Path:** `GET /api/proposals/:id`
- **Required Permission:** `proposals.read`
- **Success Response (`200 OK`):** Returns `{ "success": true, "data": <ProposalObject> }`.

---

### 9.4 Create Proposal
- **Method & Path:** `POST /api/proposals`
- **Required Permission:** `proposals.create`
- **Request Body:**
```json
{
  "leadId": "6a9e1d2c-3b4a-5f6e-7d8c-9b0a1f2e3d4c", // Required UUID
  "amount": 120000,                                 // Required number > 0
  "planId": "8f7e6d5c-4b3a-2f1e-0d9c-8b7a6f5e4d3c", // Optional UUID (Master plan)
  "discount": 10000,                                // Optional number >= 0 (cannot exceed amount)
  "validTill": "2026-12-15",                        // Optional "YYYY-MM-DD"
  "terms": "Payment due within 15 days of signing"  // Optional string
}
```
- **Success Response (`201 Created`):** Returns `{ "success": true, "data": <ProposalObject> }`.
- **Error Responses:**
  - `400 Bad Request`: `{"success": false, "message": "leadId is required"}`
  - `400 Bad Request`: `{"success": false, "message": "amount must be a positive number"}`
  - `400 Bad Request`: `{"success": false, "message": "discount cannot be more than the amount"}`

---

### 9.5 Update Proposal
- **Method & Path:** `PUT /api/proposals/:id`
- **Required Permission:** `proposals.update`
- **Request Body:** Any of `{ amount, discount, planId, validTill, terms, status }`.
*Rule:* Content edits allowed only in `DRAFT`.
- **Success Response (`200 OK`):** Returns `{ "success": true, "data": <ProposalObject> }`.
- **Error Responses:**
  - `400 Bad Request`: `{"success": false, "message": "Only draft proposals can be edited"}`
  - `400 Bad Request`: `{"success": false, "message": "Cannot move from SENT to DRAFT"}`

---

### 9.6 Send Proposal (Email or WhatsApp)
- **Method & Path:** `POST /api/proposals/:id/send`
- **Required Permission:** `proposals.send`
- **Request Body:**
```json
{
  "channel": "email" // "email" or "whatsapp"
}
```
*Behavior:*
- If `email`: Sends formatted proposal HTML to `lead.email` via SMTP.
- If `whatsapp`: Generates a `https://wa.me/...` prefilled link.
- Automatically transitions status from `DRAFT` to `SENT` and stamps `sentAt`.
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": { /* Updated ProposalObject (status: SENT) */ },
  "sentTo": "suresh@glamourcuts.com" // If channel is "email"
  // OR "whatsappLink": "https://wa.me/919876543210?text=..." // If channel is "whatsapp"
}
```
- **Error Responses:**
  - `400 Bad Request`: `{"success": false, "message": "This lead has no email address"}`
  - `400 Bad Request`: `{"success": false, "message": "Signed proposals cannot be re-sent"}`

---

### 9.7 Download Proposal PDF
- **Method & Path:** `GET /api/proposals/:id/pdf`
- **Required Permission:** `proposals.read`
- **Success Response (`200 OK`):**
  - **Returns:** Streamed PDF document.
  - **Headers:** `Content-Type: application/pdf`, `Content-Disposition: attachment; filename="proposal-<id8>.pdf"`

---

### 9.8 Digital Sign Proposal
- **Method & Path:** `POST /api/proposals/:id/sign`
- **Required Permission:** `proposals.sign`
- **Request Body:**
```json
{
  "signerName": "Suresh Raina",                        // Required string
  "signatureImage": "data:image/png;base64,iVBORw0..." // Required base64 PNG data URI (max 2MB)
}
```
*Behavior:* Uploads signature PNG to Supabase storage, updates status to `SIGNED`, records `signedAt`, and dispatches notification to proposal creator and lead owner.
- **Success Response (`200 OK`):** Returns `{ "success": true, "data": <ProposalObject> }`.
- **Error Responses:**
  - `400 Bad Request`: `{"success": false, "message": "signerName is required"}`
  - `400 Bad Request`: `{"success": false, "message": "signatureImage must be a PNG under 2 MB"}`
  - `400 Bad Request`: `{"success": false, "message": "Cannot sign a draft proposal"}`

---

### 9.9 Delete Proposal
- **Method & Path:** `DELETE /api/proposals/:id`
- **Required Permission:** `proposals.delete`
*Rule:* Only proposals in `DRAFT` status can be deleted.
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "message": "Proposal deleted"
}
```
- **Error Responses:**
  - `400 Bad Request`: `{"success": false, "message": "Only draft proposals can be deleted"}`

---

## 10. Dashboard Analytics (`/api/dashboard`)

Mounted at `/api/dashboard`. All routes require `authMiddleware` and `dashboard.read`.

### 10.1 KPI Summary Cards (Pipeline & Revenue)
- **Method & Path:** `GET /api/dashboard/kpis`
- **Required Permission:** `dashboard.read`
- **Query Parameters:**
  | Parameter | Type | Required | Default | Description |
  |---|---|---|---|---|
  | `range` | string | No | `"mtd"` | `"today"`, `"7d"`, `"mtd"`, `"qtd"` |
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "pipeline": [
      { "key": "newLeads", "label": "New leads", "value": 24, "format": "number" },
      { "key": "openLeads", "label": "Open leads", "value": 52, "format": "number" },
      { "key": "hotLeads", "label": "Hot leads (score 80+)", "value": 11, "format": "number" },
      { "key": "overdueFollowups", "label": "Follow-ups overdue", "value": 6, "format": "number" },
      { "key": "meetingsCompleted", "label": "Meetings completed", "value": 18, "format": "number" },
      { "key": "pipelineValue", "label": "Pipeline value", "value": 1850000, "format": "currency" }
    ],
    "revenue": [
      { "key": "revenueSigned", "label": "Revenue signed", "value": 480000, "format": "currency" },
      { "key": "dealsWon", "label": "Deals won", "value": 8, "format": "number" },
      { "key": "dealsLost", "label": "Deals lost", "value": 2, "format": "number" },
      { "key": "winRate", "label": "Win rate", "value": 80.0, "format": "percent" },
      { "key": "proposalsAwaitingValue", "label": "Proposals awaiting signature", "value": 220000, "format": "currency" },
      { "key": "forecastRevenue", "label": "Forecast revenue", "value": 720000, "format": "currency" }
    ]
  },
  "meta": {
    "range": "mtd",
    "from": "2026-11-01T00:00:00.000Z",
    "to": "2026-11-11T16:20:00.000Z",
    "counts": {
      "signedProposals": 8,
      "awaitingProposals": 4
    }
  }
}
```

---

### 10.2 Conversion Funnel
- **Method & Path:** `GET /api/dashboard/funnel`
- **Required Permission:** `dashboard.read`
- **Query Parameters:**
  | Parameter | Type | Required | Default | Description |
  |---|---|---|---|---|
  | `range` | string | No | `"qtd"` | `"today"`, `"7d"`, `"mtd"`, `"qtd"` |
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": [
    { "stage": "New Lead", "count": 120, "percentOfTotal": 100, "percentOfPrevious": null },
    { "stage": "Qualified", "count": 84, "percentOfTotal": 70.0, "percentOfPrevious": 70.0 },
    { "stage": "Meeting Completed", "count": 55, "percentOfTotal": 45.8, "percentOfPrevious": 65.5 },
    { "stage": "Demo Completed", "count": 38, "percentOfTotal": 31.7, "percentOfPrevious": 69.1 },
    { "stage": "Proposal Shared", "count": 22, "percentOfTotal": 18.3, "percentOfPrevious": 57.9 },
    { "stage": "Won", "count": 14, "percentOfTotal": 11.7, "percentOfPrevious": 63.6 }
  ],
  "meta": {
    "range": "qtd",
    "from": "2026-10-01T00:00:00.000Z",
    "to": "2026-11-11T16:20:00.000Z",
    "totalCreated": 120
  }
}
```

---

### 10.3 Monthly Revenue vs Target
- **Method & Path:** `GET /api/dashboard/revenue-vs-target`
- **Required Permission:** `dashboard.read`
- **Query Parameters:**
  | Parameter | Type | Required | Default | Description |
  |---|---|---|---|---|
  | `months` | integer | No | `6` | Number of previous months to chart (1-12) |
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": [
    {
      "month": "2026-06",
      "label": "Jun 2026",
      "closed": 420000,
      "target": 500000,
      "attainmentPercent": 84.0
    },
    {
      "month": "2026-07",
      "label": "Jul 2026",
      "closed": 510000,
      "target": 500000,
      "attainmentPercent": 102.0
    }
  ],
  "meta": {
    "months": 6
  }
}
```

---

### 10.4 Lead Sources Distribution
- **Method & Path:** `GET /api/dashboard/lead-sources`
- **Required Permission:** `dashboard.read`
- **Query Parameters:**
  | Parameter | Type | Required | Default | Description |
  |---|---|---|---|---|
  | `range` | string | No | `"mtd"` | `"today"`, `"7d"`, `"mtd"`, `"qtd"` |
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": [
    { "source": "Instagram Ads", "count": 42, "percent": 52.5 },
    { "source": "Direct Referral", "count": 22, "percent": 27.5 },
    { "source": "Cold Outreach", "count": 16, "percent": 20.0 }
  ],
  "meta": {
    "range": "mtd",
    "from": "2026-11-01T00:00:00.000Z",
    "to": "2026-11-11T16:20:00.000Z",
    "total": 80
  }
}
```

---

### 10.5 Smart Team Insights & Alerts
- **Method & Path:** `GET /api/dashboard/insights`
- **Required Permission:** `dashboard.read`
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": [
    {
      "type": "overdue_followups",
      "severity": "warning",
      "title": "4 follow-ups are overdue",
      "detail": "These open leads have a follow-up date that has already passed."
    },
    {
      "type": "hot_leads_waiting",
      "severity": "warning",
      "title": "2 hot leads need attention",
      "detail": "Leads with a score of 80+ and no activity in the last 3 days."
    },
    {
      "type": "top_performer",
      "severity": "success",
      "title": "Rahul Sharma is the top performer this month",
      "detail": "5 deals won, ₹4,20,000 in expected revenue."
    }
  ],
  "meta": {
    "total": 3
  }
}
```

---

## 11. Reports & Exports (`/api/reports`)

Mounted at `/api/reports`. All routes require `authMiddleware`.

### 11.1 City Revenue Breakdown
- **Method & Path:** `GET /api/reports/city-revenue`
- **Required Permission:** `reports.read`
- **Query Parameters:**
  | Parameter | Type | Required | Default | Description |
  |---|---|---|---|---|
  | `range` | string | No | `"mtd"` | `"today"`, `"7d"`, `"mtd"`, `"qtd"` |
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": [
    {
      "city": "Mumbai",
      "revenue": 550000,
      "deals": 6,
      "percent": 55.0
    },
    {
      "city": "Delhi NCR",
      "revenue": 300000,
      "deals": 3,
      "percent": 30.0
    },
    {
      "city": "Bengaluru",
      "revenue": 150000,
      "deals": 2,
      "percent": 15.0
    }
  ],
  "meta": {
    "range": "mtd",
    "from": "2026-11-01T00:00:00.000Z",
    "to": "2026-11-11T16:20:00.000Z",
    "total": 1000000
  }
}
```

---

### 11.2 Lost Reasons Analysis
- **Method & Path:** `GET /api/reports/lost-reasons`
- **Required Permission:** `reports.read`
- **Query Parameters:**
  | Parameter | Type | Required | Default | Description |
  |---|---|---|---|---|
  | `range` | string | No | `"mtd"` | `"today"`, `"7d"`, `"mtd"`, `"qtd"` |
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": [
    { "reason": "Pricing too high", "count": 8, "percent": 53.3 },
    { "reason": "Chose competitor Zenoti", "count": 4, "percent": 26.7 },
    { "reason": "Not ready for cloud software", "count": 3, "percent": 20.0 }
  ],
  "meta": {
    "range": "mtd",
    "from": "2026-11-01T00:00:00.000Z",
    "to": "2026-11-11T16:20:00.000Z",
    "total": 15
  }
}
```

---

### 11.3 Download Formatted Report (PDF or Excel)
- **Method & Path:** `GET /api/reports/:type/download`
- **Required Permission:** `reports.download`
- **Path Parameter:** `:type` is one of:
  - `daily` (Default range: `"today"`)
  - `weekly` (Default range: `"7d"`)
  - `executive-performance` (Default range: `"mtd"`)
  - `lost-reason` (Default range: `"mtd"`)
- **Query Parameters:**
  | Parameter | Type | Required | Default | Description |
  |---|---|---|---|---|
  | `format` | string | No | `"pdf"` | `"pdf"` or `"xlsx"` |
  | `range` | string | No | (see above) | `"today"`, `"7d"`, `"mtd"`, `"qtd"` |
- **Success Response (`200 OK`):**
  - **Returns:** Streamed binary file.
  - **Headers:**
    - PDF: `Content-Type: application/pdf`, `Content-Disposition: attachment; filename="<type>-report-YYYY-MM-DD.pdf"`
    - Excel: `Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`, `Content-Disposition: attachment; filename="<type>-report-YYYY-MM-DD.xlsx"`

---

### 11.4 Email Report to Stakeholders
- **Method & Path:** `POST /api/reports/email`
- **Required Permission:** `reports.email`
- **Request Body:**
```json
{
  "type": "executive-performance", // "daily" | "weekly" | "executive-performance" | "lost-reason"
  "recipients": ["founder@zippsalon.com", "saleshead@zippsalon.com"], // Array of email strings (max 10)
  "range": "mtd",                  // "today" | "7d" | "mtd" | "qtd"
  "format": "pdf"                  // "pdf" | "xlsx" (default "pdf")
}
```
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "message": "Report sent to 2 recipients"
}
```
- **Error Responses:**
  - `400 Bad Request`: `{"success": false, "message": "recipients must be a non-empty array of email addresses"}`
  - `400 Bad Request`: `{"success": false, "message": "Invalid email address: abc@invalid"}`
  - `502 Bad Gateway`: `{"success": false, "message": "The report was created but the email could not be sent. Check EMAIL_USER and EMAIL_PASS in your .env file."}`

---

## 12. Sales Leaderboard (`/api/leaderboard`)

Mounted at `/api/leaderboard`. All routes require `authMiddleware` and `leaderboard.read`.

### 12.1 Leaderboard Ranking Table
- **Method & Path:** `GET /api/leaderboard`
- **Required Permission:** `leaderboard.read`
- **Query Parameters:**
  | Parameter | Type | Required | Default | Description |
  |---|---|---|---|---|
  | `period` | string | No | `"mtd"` | `"today"`, `"7d"`, `"mtd"`, `"qtd"` |
  | `limit` | integer | No | `10` | 1-50 (top N executives) |
  | `region` | string | No | `undefined` | Only `"all"` supported; returns 400 if another region passed |
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": [
    {
      "rank": 1,
      "user": {
        "id": "e4b2d358-1549-411a-8e7c-8646b971a629",
        "name": "Rahul Sharma",
        "role": "SALES_EXECUTIVE"
      },
      "meetings": 14,
      "deals": 6,
      "lostDeals": 1,
      "revenue": 480000,
      "conversion": 85.7,
      "avgDaysToClose": 9.4,
      "quota": 500000,
      "quotaAttainment": 96.0
    }
  ],
  "meta": {
    "period": "mtd",
    "from": "2026-11-01T00:00:00.000Z",
    "to": "2026-11-11T16:20:00.000Z",
    "limit": 10,
    "total": 12,
    "myRank": 1 // The requesting user's actual rank, even if they fall outside the top limit!
  }
}
```

---

### 12.2 Leaderboard Performance Highlights (Award Badges)
- **Method & Path:** `GET /api/leaderboard/highlights`
- **Required Permission:** `leaderboard.read`
- **Query Parameters:**
  | Parameter | Type | Required | Default | Description |
  |---|---|---|---|---|
  | `period` | string | No | `"mtd"` | `"today"`, `"7d"`, `"mtd"`, `"qtd"` |
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": [
    {
      "key": "topPerformer",
      "label": "Top performer",
      "user": { "id": "e4b2d358-...", "name": "Rahul Sharma" },
      "value": 6,
      "format": "number",
      "detail": "6 deals won, ₹4,80,000 signed"
    },
    {
      "key": "mostMeetings",
      "label": "Most meetings",
      "user": { "id": "a1b2c3d4-...", "name": "Priya Singh" },
      "value": 18,
      "format": "number",
      "detail": "18 meetings completed"
    },
    {
      "key": "highestRevenue",
      "label": "Highest revenue",
      "user": { "id": "e4b2d358-...", "name": "Rahul Sharma" },
      "value": 480000,
      "format": "currency",
      "detail": "6 deals won"
    },
    {
      "key": "bestConversion",
      "label": "Best conversion",
      "user": { "id": "c1f7b029-...", "name": "Amit Patel" },
      "value": 85.7,
      "format": "percent",
      "detail": "6 won, 1 lost"
    },
    {
      "key": "fastestClosure",
      "label": "Fastest closure",
      "user": { "id": "d9e8f7a6-...", "name": "Neha Gupta" },
      "value": 5.2,
      "format": "days",
      "detail": "5.2 days on average from new lead to won"
    }
  ],
  "meta": {
    "period": "mtd",
    "from": "2026-11-01T00:00:00.000Z",
    "to": "2026-11-11T16:20:00.000Z",
    "minClosedDealsForConversion": 3
  }
}
```

---

## 13. In-App Notifications (`/api/notifications`)

Mounted at `/api/notifications`. All queries are scoped strictly to the currently logged-in user.

### 13.1 Get Notifications List
- **Method & Path:** `GET /api/notifications`
- **Required Permission:** `notifications.read`
- **Query Parameters:**
  | Parameter | Type | Required | Default | Description |
  |---|---|---|---|---|
  | `unread` | string | No | `undefined` | `"true"` (unread only), `"false"` (read only), or omit for all |
  | `page` | integer | No | `1` | Page number |
  | `limit` | integer | No | `10` | 1-50 |
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": [
    {
      "id": "7b8c9d0e-1f2a-3b4c-5d6e-7f8a9b0c1d2e",
      "type": "lead_assigned", // "deal_won", "deal_lost", "lead_assigned", "meeting_scheduled", "task_assigned", "proposal_signed"
      "title": "A lead was assigned to you",
      "subtitle": "Glamour Cuts & Spa",
      "read": false,
      "entityType": "lead", // What entity to navigate to when clicked
      "entityId": "6a9e1d2c-3b4a-5f6e-7d8c-9b0a1f2e3d4c",
      "createdAt": "2026-11-11T12:00:00.000Z"
    }
  ],
  "meta": {
    "page": 1,
    "limit": 10,
    "total": 1,
    "totalPages": 1,
    "unreadCount": 1 // Perfect for rendering the notification bell badge number!
  }
}
```

---

### 13.2 Mark All Notifications as Read
- **Method & Path:** `PUT /api/notifications/read-all`
- **Required Permission:** `notifications.read`
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "updated": 5
  },
  "meta": {
    "unreadCount": 0
  }
}
```

---

### 13.3 Mark Single Notification as Read
- **Method & Path:** `PUT /api/notifications/:id/read`
- **Required Permission:** `notifications.read`
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "id": "7b8c9d0e-1f2a-3b4c-5d6e-7f8a9b0c1d2e",
    "type": "lead_assigned",
    "title": "A lead was assigned to you",
    "subtitle": "Glamour Cuts & Spa",
    "read": true,
    "entityType": "lead",
    "entityId": "6a9e1d2c-3b4a-5f6e-7d8c-9b0a1f2e3d4c",
    "createdAt": "2026-11-11T12:00:00.000Z"
  },
  "meta": {
    "unreadCount": 0
  }
}
```

---

### 13.4 Delete / Dismiss Notification
- **Method & Path:** `DELETE /api/notifications/:id`
- **Required Permission:** `notifications.read`
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "message": "Notification deleted successfully"
  },
  "meta": {
    "unreadCount": 0
  }
}
```

---

## 14. Global Search (`/api/search`)

Mounted at `/api/search`. Power the global navbar/top-bar quick search bar.

### 14.1 Execute Multi-Entity Search
- **Method & Path:** `GET /api/search`
- **Required Permission:** `search.use`
- **Query Parameters:**
  | Parameter | Type | Required | Default | Description |
  |---|---|---|---|---|
  | `q` | string | **Yes** | - | Search query text (minimum 2 chars, maximum 100 chars) |
  | `types` | string / array | No | all three | Search domains: `leads`, `salons`, `executives`. Supports `?types=leads,salons` or `?types[]=leads&types[]=salons` |
  | `limit` | integer | No | `5` | Maximum results **per domain** (max 10) |

- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "leads": [
      {
        "type": "lead",
        "id": "6a9e1d2c-3b4a-5f6e-7d8c-9b0a1f2e3d4c",
        "title": "Suresh Raina",
        "subtitle": "Glamour Cuts & Spa · 9876543210",
        "stage": "Proposal Shared",
        "city": "Mumbai",
        "exec": { "id": "e4b2d358-...", "name": "Jane Doe" }
      }
    ],
    "salons": [
      {
        "type": "salon",
        "id": "6a9e1d2c-3b4a-5f6e-7d8c-9b0a1f2e3d4c",
        "title": "Glamour Cuts & Spa",
        "subtitle": "Mumbai · Suresh Raina",
        "stage": "Proposal Shared",
        "city": "Mumbai",
        "exec": { "id": "e4b2d358-...", "name": "Jane Doe" }
      }
    ],
    "executives": [
      {
        "type": "executive",
        "id": "e4b2d358-1549-411a-8e7c-8646b971a629",
        "title": "Jane Doe",
        "subtitle": "sales executive",
        "role": "SALES_EXECUTIVE"
      }
    ]
  },
  "meta": {
    "q": "glamour",
    "types": ["leads", "salons", "executives"],
    "limit": 5,
    "total": 3
  }
}
```
- **Error Responses:**
  - `400 Bad Request`: `{"success": false, "message": "q must be at least 2 characters"}`
  - `400 Bad Request`: `{"success": false, "message": "types must be any of: leads, salons, executives"}`

---

## 15. Master Enums & Allowed Field Values Reference

### 15.1 UserRole
- `FOUNDER`
- `SALES_HEAD`
- `REGIONAL_SALES_MANAGER`
- `SALES_EXECUTIVE`
- `INSIDE_SALES_EXECUTIVE`
- `BUSINESS_DEVELOPMENT_EXECUTIVE`
- `PARTNER_MANAGER`
- `CUSTOMER_SUCCESS`
- `ADMIN`

### 15.2 Priority
- `HIGH`
- `MEDIUM`
- `LOW`

### 15.3 LeadStatus
- `ACTIVE`
- `ARCHIVED`

### 15.4 RiskLevel
- `LOW`
- `MEDIUM`
- `HIGH`

### 15.5 MeetingType
- `OFFLINE_VISIT`
- `GOOGLE_MEET`
- `ZOOM`

### 15.6 MeetingStatus
- `SCHEDULED`
- `COMPLETED`
- `NO_SHOW`
- `CANCELLED`

### 15.7 TaskStatus
- `TODO`
- `IN_PROGRESS`
- `DONE`

### 15.8 ProposalStatus
- `DRAFT`
- `SENT`
- `VIEWED`
- `NEGOTIATION`
- `SIGNED`

### 15.9 AttachmentType
- `FILE`
- `VOICE_NOTE`

### 15.10 Master Types
- `stages`
- `sources`
- `cities`
- `lost-reasons`
- `plans`

### 15.11 Checklist Keys
- `gst`
- `pan`
- `agreement`
- `payment`
- `documents`
- `menu`
- `staff`
- `brandAssets`
- `googleBusinessProfile`

### 15.12 Standard Timeline Types
- `call`
- `visit`
- `demo`
- `meeting`
- `whatsapp`
- `email`
- `note`
- `other`

---

## 16. Axios & Auth Interceptor Client Implementation

To ensure seamless automatic token refresh without race conditions, use the following production-tested Axios client in your React application:

```javascript
// src/api/axios.js
import axios from "axios";

const SESSION_KEY = "zippsalon_session";

export const readSession = () => {
  try {
    return JSON.parse(localStorage.getItem(SESSION_KEY)) || null;
  } catch {
    return null;
  }
};

export const saveSession = (session) => {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
};

export const clearSession = () => {
  localStorage.removeItem(SESSION_KEY);
};

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || "http://localhost:5000/api",
  timeout: 15000,
});

// 1. Request Interceptor: Injects Authorization Header
api.interceptors.request.use((config) => {
  const session = readSession();
  if (session?.accessToken) {
    config.headers.Authorization = `Bearer ${session.accessToken}`;
  }
  return config;
});

// 2. Response Interceptor: Handles 401 & Rotates Token
let refreshingPromise = null;

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    const session = readSession();
    const isAuthRoute = originalRequest?.url?.includes("/auth/");

    // If 401 occurs and we have a refresh token (and haven't already retried)
    if (
      error.response?.status === 401 &&
      !originalRequest?._retried &&
      !isAuthRoute &&
      session?.refreshToken
    ) {
      originalRequest._retried = true;

      try {
        refreshingPromise ??= axios
          .post(`${api.defaults.baseURL}/auth/refresh`, {
            refreshToken: session.refreshToken,
          })
          .then(({ data }) => {
            const updatedSession = {
              ...readSession(),
              accessToken: data.data.accessToken,
              refreshToken: data.data.refreshToken,
            };
            saveSession(updatedSession);
            return data.data.accessToken;
          })
          .finally(() => {
            refreshingPromise = null;
          });

        const newAccessToken = await refreshingPromise;
        originalRequest.headers.Authorization = `Bearer ${newAccessToken}`;
        return api(originalRequest);
      } catch (refreshError) {
        clearSession();
        window.location.assign("/login");
        return Promise.reject(refreshError);
      }
    }

    return Promise.reject(error);
  }
);

export const getApiErrorMessage = (error) => {
  return (
    error.response?.data?.message ||
    error.message ||
    "An unexpected error occurred. Please try again."
  );
};

export default api;
```
