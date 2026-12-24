# ZippSalon Founder Command Center: Complete API & Developer Handoff

> **Audience:** Frontend Engineers, Full-Stack Developers, QA Engineers, and Technical Interns.  
> **Backend Base URL:** `http://localhost:5000/api/v1` (also aliased at `/api` for backward compatibility)  
> **Authentication:** Standard HTTP Bearer Token header (`Authorization: Bearer <accessToken>`)  
> **Required Scope:** `FOUNDER` role required on all `/founder/*` endpoints. Non-founders receive a `403 Forbidden`.  
> **Deferred Modules:** Zippy AI (Module 14), Settings & Team (Module 12), and WhatsApp Campaigns (Quick Action 11.3) are deferred.

---

# Table of Contents
1. [Global Standards, Conventions & Formats](#1-global-standards-conventions--formats)
2. [Module 1: Session & Preferences](#module-1-session--preferences)
3. [Module 2: Dashboard Home & Calendar](#module-2-dashboard-home--calendar)
4. [Module 3: Sales](#module-3-sales)
5. [Module 4: Salon Acquisition](#module-4-salon-acquisition)
6. [Module 5: Customer Success & Health Scores](#module-5-customer-success--health-scores)
7. [Module 6: Product & Technology](#module-6-product--technology)
8. [Module 7: Finance & Runway](#module-7-finance--runway)
9. [Module 8: Marketplace](#module-8-marketplace)
10. [Module 9: Reports (PDF & Excel Pipeline)](#module-9-reports-pdf--excel-pipeline)
11. [Module 10: Notifications & Background Alerts Engine](#module-10-notifications--background-alerts-engine)
12. [Module 11: Quick Actions](#module-11-quick-actions)
13. [Module 13: Global Search (⌘K)](#module-13-global-search-k)
14. [Exhaustive Calculation Formulas & Logic Deep-Dive](#14-exhaustive-calculation-formulas--logic-deep-dive)
15. [Frontend State Management & Best Practices](#15-frontend-state-management--best-practices)

---

# 1. Global Standards, Conventions & Formats

### 1.1 The Standard Response Envelope
Every endpoint in this platform returns the exact same envelope structure:

#### Success Envelope (`200 OK`, `201 Created`, `202 Accepted`)
```json
{
  "success": true,
  "data": { ... },
  "meta": {
    "asOf": "2026-11-14T02:30:00.000+05:30",
    "cached": false
  }
}
```
* `success`: Always boolean `true`.
* `data`: Can be an Object `{ ... }` or an Array `[ ... ]` containing the requested payload.
* `meta.asOf`: ISO-8601 string with `+05:30` offset specifying the exact timestamp when this payload was built.
* `meta.cached`: Boolean flag. `true` if returned from backend in-memory cache, `false` if freshly queried.

#### Error Envelope (`400`, `401`, `403`, `404`, `409`, `422`, `500`)
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "title, start, and end are required",
    "details": [
      { "path": "start", "message": "Expected valid date string" }
    ]
  },
  "message": "title, start, and end are required"
}
```
* `error.code`: Standard machine-readable enum:
  - `VALIDATION_ERROR` (400): Request parameters or body failed schema checks.
  - `UNAUTHENTICATED` (401): Missing, malformed, or expired Bearer token.
  - `FORBIDDEN` (403): User is authenticated, but their role is not `FOUNDER`.
  - `NOT_FOUND` (404): Resource ID does not exist in PostgreSQL.
  - `CONFLICT` (409): Duplicate record (e.g. invoice number or feature key already exists).
  - `BUSINESS_RULE_ERROR` (422): Business logic invariant violation.
  - `INTERNAL_SERVER_ERROR` (500): Unhandled exception.

### 1.2 Data Formatting Rules (Frontend UI Guidelines)
1. **Currency (Rupees):**  
   Money is **always returned as a plain number in Rupees** (`482000`). It is **never** returned as a pre-formatted string like `"₹4.82L"`. The frontend is responsible for formatting:
   - Values $\ge 10,000,000$ (1 Crore): Format as `₹(value / 1e7).toFixed(2) + "Cr"` (e.g. `13800000` $\to$ **₹1.38Cr**).
   - Values $\ge 100,000$ (1 Lakh): Format as `₹(value / 1e5).toFixed(2) + "L"` (e.g. `482000` $\to$ **₹4.82L**).
   - Values $< 100,000$: Format as standard Indian Rupee with commas (e.g. `15000` $\to$ **₹15,000**).
2. **Percentages:**  
   Percentages are numbers (`12.4` means $12.4\%$, not `0.124`).
3. **Decoupled KPI Direction vs. Sentiment:**  
   KPI delta objects contain both `direction` and `sentiment`:
   ```json
   {
     "delta": {
       "pct": 14.2,
       "direction": "up",
       "sentiment": "bad"
     }
   }
   ```
   - `direction`: Controls the icon arrow (`"up"`, `"down"`, `"flat"`).
   - `sentiment`: Controls the badge color:
     - `"good"`: Green badge (indicates healthy business outcome).
     - `"bad"`: Red badge (indicates warning/risk, e.g. burn rate went up or retention dipped).
     - `"neutral"`: Gray badge.
4. **Timezone:**  
   All date boundaries (`today`, `7d`, `30d`, `qtd`) are calculated in **IST (+05:30)** on the server. Months are represented as `"YYYY-MM"`.
5. **Caching & Live Refresh:**  
   All aggregate founder endpoints are cached for **60 seconds** in-memory. Frontend can bypass cache when the user clicks a "Refresh" button by passing `?refresh=true` in the query string.


---


# Module 1: Session & Preferences

---

### 1.1 Get Current User (`GET /api/v1/auth/me`)
* **Why It Exists & What It Powers:** Powers the top navigation bar user identity, header greeting ("Hi, Suraj"), avatar letter pill ("S"), role badge ("FOUNDER"), and workspace branding ("ZippSalon HQ"). It also provides client-side permission evaluation.
* **HTTP Method:** `GET`
* **Route:** `/api/v1/auth/me`
* **Authentication:** `Authorization: Bearer <accessToken>` (Any valid authenticated user)
* **Path Parameters:** None.
* **Query Parameters:** None.
* **Request Body:** None.
* **Response Body:**
```json
{
  "success": true,
  "data": {
    "id": "e2c349d7-8488-4663-8d69-5a13317c469b",
    "name": "Suraj (Founder)",
    "email": "founder@zippsalon.com",
    "mobile": "9999900001",
    "role": "FOUNDER",
    "region": "Delhi NCR",
    "avatar": "S",
    "workspaceName": "ZippSalon HQ",
    "permissions": ["*"]
  },
  "meta": {}
}
```
* **Field Dictionary:**
  | Field | Type | Description |
  | :--- | :--- | :--- |
  | `id` | String (UUID) | Unique user ID in `users` table |
  | `name` | String | Full name displayed in top header |
  | `email` | String | Account login email |
  | `mobile` | String | Primary mobile phone |
  | `role` | String | User role (`FOUNDER`, `ADMIN`, etc.) |
  | `region` | String / null | Assigned regional hub |
  | `avatar` | String | First uppercase letter of name for initials avatar |
  | `workspaceName` | String | Default workspace name ("ZippSalon HQ") |
  | `permissions` | Array<String> | Granular permission keys; `["*"]` signifies superuser |
* **Calculation & DB Logic:** Reads user row from `users` where `id = req.userId`. Generates avatar letter using `name.charAt(0).toUpperCase()`. Attaches default workspace string.

---

### 1.2 Get User Preferences (`GET /api/v1/me/preferences`)
* **Why It Exists & What It Powers:** Fetches the founder's stored workspace layout preferences so the browser can immediately restore their preferred theme (`dark` or `light`), active range filter tab (`today`, `7d`, `30d`, `qtd`), and default view.
* **HTTP Method:** `GET`
* **Route:** `/api/v1/me/preferences`
* **Authentication:** `Authorization: Bearer <accessToken>`
* **Path Parameters:** None.
* **Query Parameters:** None.
* **Request Body:** None.
* **Response Body:**
```json
{
  "success": true,
  "data": {
    "theme": "dark",
    "defaultRange": "today",
    "lastView": "dashboard",
    "notifications": {
      "email": true,
      "inApp": true
    }
  },
  "meta": {
    "asOf": "2026-11-14T02:30:00.000+05:30",
    "cached": false
  }
}
```
* **Field Dictionary:**
  | Field | Type | Description |
  | :--- | :--- | :--- |
  | `theme` | String | Preferred UI theme (`"dark"` or `"light"`) |
  | `defaultRange` | String | Default time filter on dashboard (`"today"`, `"7d"`, `"30d"`, `"qtd"`) |
  | `lastView` | String | Last active tab or page route |
  | `notifications` | Object | Notification delivery preferences |
* **Calculation & DB Logic:** Queries `user_preferences` by `userId = req.userId`. If no row exists, returns system defaults (`theme: "dark"`, `defaultRange: "today"`, `lastView: "dashboard"`).

---

### 1.3 Update User Preferences (`PUT /api/v1/me/preferences`)
* **Why It Exists & What It Powers:** Persists whenever the founder toggles the dark/light mode switch in the header, changes their default date range, or switches views.
* **HTTP Method:** `PUT`
* **Route:** `/api/v1/me/preferences`
* **Authentication:** `Authorization: Bearer <accessToken>`
* **Path Parameters:** None.
* **Query Parameters:** None.
* **Request Body:**
```json
{
  "theme": "light",
  "defaultRange": "30d",
  "lastView": "sales"
}
```
* **Request Body Fields:**
  | Field | Type | Required | Allowed Values / Validation |
  | :--- | :--- | :--- | :--- |
  | `theme` | String | Optional | `"dark"` or `"light"` |
  | `defaultRange` | String | Optional | `"today"`, `"7d"`, `"30d"`, `"qtd"` |
  | `lastView` | String | Optional | Any valid dashboard route name |
* **Response Body:**
```json
{
  "success": true,
  "data": {
    "theme": "light",
    "defaultRange": "30d",
    "lastView": "sales",
    "updatedAt": "2026-11-14T02:30:00.000+05:30"
  },
  "meta": {
    "asOf": "2026-11-14T02:30:00.000+05:30",
    "cached": false
  }
}
```
* **Calculation & DB Logic:** Executes an `upsert` against `user_preferences` matching on `userId = req.userId`.

---

# Module 2: Dashboard Home & Calendar

---

### 2.1 Full Dashboard Summary (`GET /api/v1/founder/dashboard/summary`)
* **Why It Exists & What It Powers:** Powers the **single-call first paint** of the main founder dashboard. Instead of firing 5 distinct HTTP requests on page load, the frontend makes this single call to render all 18 KPI cards, sidebar alert notification badges, rule-based business insights, and open operational alerts immediately.
* **HTTP Method:** `GET`
* **Route:** `/api/v1/founder/dashboard/summary`
* **Authentication:** `Authorization: Bearer <accessToken>` (Role: `FOUNDER`)
* **Path Parameters:** None.
* **Query Parameters:**
  | Parameter | Type | Default | Allowed Values | Description |
  | :--- | :--- | :--- | :--- | :--- |
  | `range` | String | `"today"` | `"today"`, `"7d"`, `"30d"`, `"qtd"` | Time window for the Group 1 "Today" KPI cards |
  | `refresh` | Boolean | `false` | `true`, `false` | Pass `true` to bypass in-memory 60s cache |
* **Request Body:** None.
* **Response Body:**
```json
{
  "success": true,
  "data": {
    "kpis": [
      {
        "key": "revenue_today",
        "label": "Today's Revenue",
        "value": 482000,
        "unit": "INR",
        "prev": 422000,
        "delta": { "pct": 14.2, "direction": "up", "sentiment": "good" },
        "spark": [410000, 430000, 420000, 450000, 482000]
      },
      {
        "key": "bookings_today",
        "label": "Bookings",
        "value": 1420,
        "unit": "count",
        "prev": 1280,
        "delta": { "pct": 10.9, "direction": "up", "sentiment": "good" },
        "spark": [1200, 1310, 1280, 1390, 1420]
      },
      {
        "key": "gmv_today",
        "label": "Today's GMV",
        "value": 2450000,
        "unit": "INR",
        "prev": 2200000,
        "delta": { "pct": 11.4, "direction": "up", "sentiment": "good" },
        "spark": [2100000, 2300000, 2200000, 2450000]
      },
      {
        "key": "new_salons_today",
        "label": "New Salons",
        "value": 4,
        "unit": "count",
        "prev": 3,
        "delta": { "pct": 33.3, "direction": "up", "sentiment": "good" },
        "spark": [2, 3, 1, 3, 4]
      },
      {
        "key": "new_customers_today",
        "label": "New Customers",
        "value": 310,
        "unit": "count",
        "prev": 280,
        "delta": { "pct": 10.7, "direction": "up", "sentiment": "good" },
        "spark": [260, 290, 280, 300, 310]
      },
      {
        "key": "renewals_today",
        "label": "Renewals",
        "value": 6,
        "unit": "count",
        "prev": 5,
        "delta": { "pct": 20.0, "direction": "up", "sentiment": "good" },
        "spark": [4, 5, 3, 5, 6]
      },
      {
        "key": "mrr",
        "label": "Monthly Recurring Revenue",
        "value": 4200000,
        "unit": "INR",
        "prev": null,
        "delta": null,
        "spark": null
      },
      {
        "key": "arr",
        "label": "Annual Recurring Revenue",
        "value": 50400000,
        "unit": "INR",
        "prev": null,
        "delta": null,
        "spark": null
      },
      {
        "key": "burn_rate",
        "label": "Monthly Burn Rate",
        "value": 850000,
        "unit": "INR",
        "prev": null,
        "delta": null,
        "spark": null
      },
      {
        "key": "cash_in_bank",
        "label": "Cash in Bank",
        "value": 32400000,
        "unit": "INR",
        "prev": null,
        "delta": null,
        "spark": null
      },
      {
        "key": "cash_runway_months",
        "label": "Cash Runway",
        "value": 38.1,
        "unit": "months",
        "prev": null,
        "delta": null,
        "spark": null
      },
      {
        "key": "outstanding_payments",
        "label": "Outstanding Payments",
        "value": 820000,
        "unit": "INR",
        "prev": null,
        "delta": null,
        "spark": null
      },
      {
        "key": "active_salons",
        "label": "Active Salons",
        "value": 184,
        "unit": "count",
        "prev": null,
        "delta": null,
        "spark": null
      },
      {
        "key": "inactive_salons",
        "label": "Inactive Salons",
        "value": 12,
        "unit": "count",
        "prev": null,
        "delta": null,
        "spark": null
      },
      {
        "key": "pending_go_live",
        "label": "Pending Go Live",
        "value": 8,
        "unit": "count",
        "prev": null,
        "delta": null,
        "spark": null
      },
      {
        "key": "trial_users",
        "label": "Trial Users",
        "value": 42,
        "unit": "count",
        "prev": null,
        "delta": null,
        "spark": null
      },
      {
        "key": "conversion_rate",
        "label": "Trial Conversion",
        "value": 34.2,
        "unit": "percent",
        "prev": null,
        "delta": null,
        "spark": null
      },
      {
        "key": "customer_retention",
        "label": "Customer Retention",
        "value": 94.8,
        "unit": "percent",
        "prev": null,
        "delta": null,
        "spark": null
      }
    ],
    "badges": {
      "acquisition": 6,
      "cs": 3
    },
    "insights": [
      {
        "id": "insight-1",
        "title": "Delhi NCR leads Q4 revenue growth",
        "detail": "Delhi NCR salon subscriptions grew 18.4% month-over-month, generating ₹48.2L in ARR.",
        "impact": "positive"
      },
      {
        "id": "insight-2",
        "title": "Low Health Accounts Alert",
        "detail": "4 salons have health score < 55 due to reduced booking volume. Outreach suggested.",
        "impact": "warning"
      }
    ],
    "alerts": [
      {
        "id": "al-101",
        "severity": "critical",
        "source": "acquisition",
        "title": "QC Waiting > 48h",
        "subtitle": "Enrich Salon Saket waiting in QC for 3.2 days",
        "createdAt": "2026-11-14T01:15:00.000+05:30",
        "link": "/acquisition/salons/s-101"
      }
    ],
    "meta": {
      "newAlertsCount": 1,
      "range": "today"
    }
  },
  "meta": {
    "asOf": "2026-11-14T02:30:00.000+05:30",
    "cached": false
  }
}
```
* **Field Dictionary:**
  | Field | Type | Description |
  | :--- | :--- | :--- |
  | `kpis` | Array<Object> | All 18 cards across Group 1 (Today), Group 2 (Growth), Group 3 (Platform) |
  | `badges.acquisition` | Number | Unapproved salons waiting in `QC_PENDING` |
  | `badges.cs` | Number | Open escalated CS tickets |
  | `insights` | Array<Object> | Actionable business insights with severity tag |
  | `alerts` | Array<Object> | Operational alerts requiring attention |
* **Calculation & DB Logic:** Combines in-process service calls `getDashboardKpis(range)`, `getSidebarBadges()`, `getInsights()`, and `getAlerts("open")` within a `Promise.all()`.

---

### 2.2 Get Dashboard KPIs (`GET /api/v1/founder/dashboard/kpis`)
* **Why It Exists & What It Powers:** Powers the 18 KPI metric cards on the home screen. Re-invoked independently when the user clicks range filter pills (`Today` | `7D` | `30D` | `QTD`).
* **HTTP Method:** `GET`
* **Route:** `/api/v1/founder/dashboard/kpis`
* **Authentication:** `Authorization: Bearer <accessToken>` (Role: `FOUNDER`)
* **Query Parameters:**
  | Parameter | Type | Default | Allowed Values | Description |
  | :--- | :--- | :--- | :--- | :--- |
  | `range` | String | `"today"` | `"today"`, `"7d"`, `"30d"`, `"qtd"` | Filters Group 1 cards |
* **Request Body:** None.
* **Response Body:** Array of 18 KPI objects (identical to `data.kpis` in 2.1).
* **Calculation Logic:**
  - Group 1 (Range-sensitive): Sums revenue events and booking records between `start` and `end` in IST, compares with previous period (`prevStart` to `prevEnd`), and calculates percentage delta and direction.
  - Group 2 (Growth & Capital): Calculates active subscriptions for MRR/ARR, 3-month trailing burn rate from cash ledger, and current bank balance.
  - Group 3 (Platform & Salons): Counts salons with $\ge 1$ booking in last 30d (Active) vs 0 bookings (Inactive), plus trial conversion rate.

---

### 2.3 Revenue vs. Target Chart (`GET /api/v1/founder/dashboard/revenue-vs-target`)
* **Why It Exists & What It Powers:** Powers the main bar chart comparing monthly revenue achieved vs budget targets set by the board over the past 6 months.
* **HTTP Method:** `GET`
* **Route:** `/api/v1/founder/dashboard/revenue-vs-target`
* **Authentication:** `Authorization: Bearer <accessToken>`
* **Query Parameters:**
  | Parameter | Type | Default | Allowed Values | Description |
  | :--- | :--- | :--- | :--- | :--- |
  | `months` | Integer | `6` | `1` to `12` | Historical monthly window |
* **Response Body:**
```json
{
  "success": true,
  "data": {
    "labels": ["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"],
    "series": [
      {
        "key": "actual",
        "label": "Actual Revenue",
        "data": [8500000, 9200000, 10400000, 11800000, 12900000, 13800000]
      },
      {
        "key": "target",
        "label": "Target Revenue",
        "data": [9000000, 9500000, 10500000, 11500000, 12500000, 13500000]
      }
    ],
    "headline": {
      "value": 13800000,
      "deltaPct": 7.0,
      "vs": "previous month"
    }
  },
  "meta": {
    "asOf": "2026-11-14T02:30:00.000+05:30",
    "cached": false
  }
}
```
* **Calculation & DB Logic:** Reads target values from `revenue_targets` table for each `month` (`YYYY-MM`). Reads actual revenue aggregates from `metric_snapshots` where `metricKey = "revenue"`. Computes `headline.deltaPct` as $\frac{\text{latest} - \text{previous}}{\text{previous}} \times 100$.

---

### 2.4 MRR Trend Line (`GET /api/v1/founder/dashboard/mrr-trend`)
* **Why It Exists & What It Powers:** Powers the 6-month MRR curve showing the trajectory of recurring SaaS software revenue.
* **HTTP Method:** `GET`
* **Route:** `/api/v1/founder/dashboard/mrr-trend`
* **Authentication:** `Authorization: Bearer <accessToken>`
* **Query Parameters:** `months` (Default: `6`, Max: `12`).
* **Response Body:**
```json
{
  "success": true,
  "data": {
    "labels": ["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"],
    "series": [
      {
        "key": "mrr",
        "label": "MRR",
        "data": [3200000, 3400000, 3650000, 3900000, 4100000, 4200000]
      }
    ]
  },
  "meta": {
    "asOf": "2026-11-14T02:30:00.000+05:30",
    "cached": false
  }
}
```
* **Calculation & DB Logic:** Pulls monthly MRR snapshots from `metric_snapshots` where `metricKey = "mrr"`.

---

### 2.5 Growth Trend: Salons vs. Customers (`GET /api/v1/founder/dashboard/growth-trend`)
* **Why It Exists & What It Powers:** Powers the dual-axis growth chart showing expansion of both sides of the marketplace: Live Salon Partners (left axis) and Registered Consumers (right axis).
* **HTTP Method:** `GET`
* **Route:** `/api/v1/founder/dashboard/growth-trend`
* **Query Parameters:** `months` (Default: `6`).
* **Response Body:**
```json
{
  "success": true,
  "data": {
    "labels": ["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"],
    "series": [
      {
        "key": "salons",
        "label": "Live Salons",
        "data": [115, 130, 148, 162, 175, 184]
      },
      {
        "key": "customers",
        "label": "Consumers",
        "data": [16500, 18200, 20400, 22600, 24100, 25800]
      }
    ]
  },
  "meta": {
    "asOf": "2026-11-14T02:30:00.000+05:30",
    "cached": false
  }
}
```
* **Calculation Logic:** Reads historical snapshot counts from `metric_snapshots` for keys `"active_salons"` and `"customers"`.

---

### 2.6 Revenue Mix Doughnut (`GET /api/v1/founder/dashboard/revenue-mix`)
* **Why It Exists & What It Powers:** Powers the revenue distribution doughnut chart showing contribution of the 4 business lines: Staff SaaS Subscriptions, Marketplace Commissions, Payment Gateway Surcharges, and Consumer App Convenience Fees.
* **HTTP Method:** `GET`
* **Route:** `/api/v1/founder/dashboard/revenue-mix`
* **Query Parameters:** `range` (`"today"`, `"7d"`, `"30d"`, `"qtd"`).
* **Response Body:**
```json
{
  "success": true,
  "data": {
    "items": [
      { "key": "subscription", "label": "Staff Subscription", "amount": 6900000, "pct": 50.0 },
      { "key": "marketplace", "label": "Marketplace", "amount": 3450000, "pct": 25.0 },
      { "key": "gateway", "label": "Payment Gateway", "amount": 2070000, "pct": 15.0 },
      { "key": "app", "label": "Consumer App", "amount": 1380000, "pct": 10.0 }
    ]
  },
  "meta": {
    "asOf": "2026-11-14T02:30:00.000+05:30",
    "cached": false
  }
}
```
* **Calculation Logic:** Aggregates `revenue_events` grouped by `line` where `capturedAt` falls in the specified range. Rounds percentages and applies an offset check to guarantee percentages sum strictly to $100.0\%$.

---

### 2.7 Quarterly Funnel (`GET /api/v1/founder/dashboard/funnel`)
* **Why It Exists & What It Powers:** Powers the home dashboard sales pipeline widget showing overall lead volume and drop-off rates through the stages.
* **HTTP Method:** `GET`
* **Route:** `/api/v1/founder/dashboard/funnel`
* **Query Parameters:** `range` (Default: `"qtd"`).
* **Response Body:**
```json
{
  "success": true,
  "data": {
    "stages": [
      { "key": "leads", "label": "Leads", "count": 158, "pctOfTop": 100.0 },
      { "key": "qualified", "label": "Qualified", "count": 130, "pctOfTop": 82.3 },
      { "key": "demo", "label": "Demo Scheduled", "count": 92, "pctOfTop": 58.2 },
      { "key": "negotiation", "label": "In Negotiation", "count": 55, "pctOfTop": 34.8 },
      { "key": "won", "label": "Won", "count": 35, "pctOfTop": 22.2 }
    ]
  },
  "meta": {
    "asOf": "2026-11-14T02:30:00.000+05:30",
    "cached": false
  }
}
```
* **Calculation Logic:** Uses cumulative reach logic enforced with a running `Math.min()` so stage counts are strictly non-increasing ($Leads \ge Qualified \ge Demo \ge Negotiation \ge Won$).

---

### 2.8 Renewal Forecast Aging (`GET /api/v1/founder/dashboard/renewal-forecast`)
* **Why It Exists & What It Powers:** Powers the upcoming cash inflow forecast bar chart showing SaaS subscription renewals due across 3 aging buckets: 0-30 days, 31-60 days, and 61-90 days.
* **HTTP Method:** `GET`
* **Route:** `/api/v1/founder/dashboard/renewal-forecast`
* **Query Parameters:** `days` (Default: `90`).
* **Response Body:**
```json
{
  "success": true,
  "data": [
    { "bucket": "0-30 days", "count": 28, "value": 784000 },
    { "bucket": "31-60 days", "count": 45, "value": 1260000 },
    { "bucket": "61-90 days", "count": 38, "value": 1064000 }
  ],
  "meta": {
    "asOf": "2026-11-14T02:30:00.000+05:30",
    "cached": false
  }
}
```
* **Calculation Logic:** Queries `subscriptions` where `status = 'ACTIVE'` and `renewsAt` falls within the respective date intervals (`now` to `now + 30d`, `30d` to `60d`, `60d` to `90d`).

---

### 2.9 Business Insights (`GET /api/v1/founder/dashboard/insights`)
* **Why It Exists & What It Powers:** Powers the founder's Executive Summary briefing cards. Generated using deterministic rule-based algorithms (no third-party browser AI or API keys required).
* **HTTP Method:** `GET`
* **Route:** `/api/v1/founder/dashboard/insights`
* **Query Parameters:** `limit` (Default: `5`).
* **Response Body:**
```json
{
  "success": true,
  "data": [
    {
      "id": "insight-1",
      "title": "Delhi NCR leads Q4 revenue growth",
      "detail": "Delhi NCR salon subscriptions grew 18.4% month-over-month, generating ₹48.2L in ARR.",
      "impact": "positive"
    },
    {
      "id": "insight-2",
      "title": "Low Health Accounts Alert",
      "detail": "4 salons have health score < 55 due to reduced booking volume. Outreach suggested.",
      "impact": "warning"
    },
    {
      "id": "insight-3",
      "title": "Cash Runway Stable at 38.1 Months",
      "detail": "Operating cash burn remained steady with positive gross transaction margins.",
      "impact": "neutral"
    }
  ],
  "meta": {
    "asOf": "2026-11-14T02:30:00.000+05:30",
    "cached": false
  }
}
```
* **Field Dictionary:**
  | Field | Type | Description |
  | :--- | :--- | :--- |
  | `id` | String | Identifier for client keying |
  | `title` | String | Bold takeaway headline |
  | `detail` | String | Supporting statistical detail |
  | `impact` | String | Visual severity: `"positive"` (green), `"warning"` (amber), `"neutral"` (blue) |

---

### 2.10 Operational Alerts (`GET /api/v1/founder/dashboard/alerts`)
* **Why It Exists & What It Powers:** Powers the Urgent Alerts card on the home screen and surfaces SLA delays, payment failures, and churn risks.
* **HTTP Method:** `GET`
* **Route:** `/api/v1/founder/dashboard/alerts`
* **Query Parameters:** `status` (Default: `"open"`).
* **Response Body:**
```json
{
  "success": true,
  "data": {
    "alerts": [
      {
        "id": "al-101",
        "severity": "critical",
        "source": "acquisition",
        "title": "QC Waiting > 48h",
        "subtitle": "Enrich Salon Saket waiting in QC for 3.2 days",
        "createdAt": "2026-11-14T01:15:00.000+05:30",
        "link": "/acquisition/salons/s-101"
      },
      {
        "id": "al-102",
        "severity": "warning",
        "source": "customer-success",
        "title": "Churn Risk Detected",
        "subtitle": "Looks Salon CP health score dropped to 42",
        "createdAt": "2026-11-14T00:30:00.000+05:30",
        "link": "/cs/low-health-accounts"
      }
    ],
    "meta": {
      "newCount": 2
    }
  },
  "meta": {
    "asOf": "2026-11-14T02:30:00.000+05:30",
    "cached": false
  }
}
```

---

### 2.11–2.14 Calendar CRUD Lifecycle
* **Why It Exists & What It Powers:** Powers the Founder's personal schedule, investor syncs, salon audits, and board meetings widget on the dashboard.
* **Authentication:** `Authorization: Bearer <accessToken>` (Role: `FOUNDER`)

#### 2.11 List Calendar Events (`GET /api/v1/founder/dashboard/calendar`)
* **Query Parameters:**
  | Parameter | Type | Default | Description |
  | :--- | :--- | :--- | :--- |
  | `start` | ISO-8601 String | Beginning of current month | Window start |
  | `end` | ISO-8601 String | End of current month | Window end |
* **Response Body:**
```json
{
  "success": true,
  "data": [
    {
      "id": "evt-201",
      "title": "Board of Directors Q4 Review",
      "start": "2026-11-15T14:00:00.000+05:30",
      "end": "2026-11-15T15:30:00.000+05:30",
      "type": "meeting",
      "attendees": ["Suraj", "Investor Partner A", "CFO"],
      "location": "HQ Boardroom & Zoom",
      "notes": "Review runway projection and Delhi expansion"
    }
  ],
  "meta": {
    "asOf": "2026-11-14T02:30:00.000+05:30",
    "cached": false
  }
}
```

#### 2.12 Create Calendar Event (`POST /api/v1/founder/dashboard/calendar`)
* **Request Body:**
```json
{
  "title": "Investor Strategy Dinner",
  "start": "2026-11-18T19:30:00+05:30",
  "end": "2026-11-18T21:30:00+05:30",
  "type": "meeting",
  "attendees": ["Suraj", "Lead Partner"],
  "location": "The Oberoi, New Delhi",
  "notes": "Discuss Series B expansion round"
}
```
* **Response Body (`201 Created`):**
```json
{
  "success": true,
  "data": {
    "id": "evt-202",
    "title": "Investor Strategy Dinner",
    "start": "2026-11-18T19:30:00.000+05:30",
    "end": "2026-11-18T21:30:00.000+05:30",
    "type": "meeting",
    "attendees": ["Suraj", "Lead Partner"],
    "location": "The Oberoi, New Delhi",
    "notes": "Discuss Series B expansion round",
    "userId": "e2c349d7-8488-4663-8d69-5a13317c469b"
  },
  "meta": {
    "asOf": "2026-11-14T02:30:00.000+05:30",
    "cached": false
  }
}
```

#### 2.13 Update Calendar Event (`PUT /api/v1/founder/dashboard/calendar/:id`)
* **Path Parameters:** `id` (Event UUID).
* **Request Body:** Partial object containing updated fields (`title`, `start`, `end`, `notes`, etc.).
* **Response Body (`200 OK`):** Returns updated event record.

#### 2.14 Delete Calendar Event (`DELETE /api/v1/founder/dashboard/calendar/:id`)
* **Path Parameters:** `id` (Event UUID).
* **Response Body (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "id": "evt-202",
    "deleted": true
  },
  "meta": {
    "asOf": "2026-11-14T02:30:00.000+05:30",
    "cached": false
  }
}
```


---


# Module 3: Sales

---

### 3.1 Sales KPIs (`GET /api/v1/founder/sales/kpis`)
* **Why It Exists & What It Powers:** Powers the high-level summary cards at the top of the **Sales Pipeline** view, giving the founder an instant pulse on lead volume, conversion progress, and lost deal count for the selected time horizon.
* **HTTP Method:** `GET`
* **Route:** `/api/v1/founder/sales/kpis`
* **Authentication:** `Authorization: Bearer <accessToken>` (Role: `FOUNDER` or `ADMIN`)
* **Path Parameters:** None.
* **Query Parameters:**
  | Parameter | Type | Default | Allowed Values | Description |
  | :--- | :--- | :--- | :--- | :--- |
  | `period` | String | `"quarter"` | `"month"`, `"quarter"`, `"year"`, `"last-quarter"`, `"ytd"` | Time cohort filter for when leads were created |
* **Request Body:** None.
* **Response Body:**
```json
{
  "success": true,
  "data": [
    { "key": "total_leads", "label": "Total Leads", "value": 158, "unit": "count" },
    { "key": "qualified_leads", "label": "Qualified Leads", "value": 130, "unit": "count" },
    { "key": "demos_scheduled", "label": "Demos Scheduled", "value": 92, "unit": "count" },
    { "key": "in_negotiation", "label": "In Negotiation", "value": 55, "unit": "count" },
    { "key": "won", "label": "Won", "value": 35, "unit": "count" },
    { "key": "lost", "label": "Lost", "value": 14, "unit": "count" }
  ],
  "meta": {
    "period": "quarter",
    "from": "2026-10-01T00:00:00.000Z",
    "to": "2026-12-31T23:59:59.999Z"
  }
}
```
* **Field Dictionary:**
  | Field | Type | Description |
  | :--- | :--- | :--- |
  | `key` | String | Unique metric identifier |
  | `label` | String | UI card title |
  | `value` | Number | Stage count for this cohort |
  | `unit` | String | Unit of measurement (`"count"`) |
* **Calculation & DB Logic:** Reads leads created between `start` and `end` of the period. Tracks their furthest forward stage progression using `LeadTimeline` historical logs. A running `Math.min()` is applied to guarantee that stage counts decrease monotonically.

---

### 3.2 Full Sales Funnel (`GET /api/v1/founder/sales/funnel`)
* **Why It Exists & What It Powers:** Powers the full-width visual funnel diagram on the Sales tab. Frontend renders this as a tapering funnel graphic showing drop-offs and stage-to-stage conversion efficiency.
* **HTTP Method:** `GET`
* **Route:** `/api/v1/founder/sales/funnel`
* **Authentication:** `Authorization: Bearer <accessToken>`
* **Query Parameters:**
  | Parameter | Type | Default | Allowed Values | Description |
  | :--- | :--- | :--- | :--- | :--- |
  | `period` | String | `"quarter"` | `"month"`, `"quarter"`, `"year"`, `"last-quarter"`, `"ytd"` | Cohort creation window |
* **Request Body:** None.
* **Response Body:**
```json
{
  "success": true,
  "data": {
    "stages": [
      { "key": "leads", "label": "Leads", "count": 158, "pctOfTop": 100.0 },
      { "key": "qualified", "label": "Qualified", "count": 130, "pctOfTop": 82.3 },
      { "key": "demo", "label": "Demo", "count": 92, "pctOfTop": 58.2 },
      { "key": "negotiation", "label": "Negotiation", "count": 55, "pctOfTop": 34.8 },
      { "key": "won", "label": "Won", "count": 35, "pctOfTop": 22.2 }
    ]
  },
  "meta": {
    "period": "quarter",
    "from": "2026-10-01T00:00:00.000Z",
    "to": "2026-12-31T23:59:59.999Z"
  }
}
```
* **Field Dictionary:**
  | Field | Type | Description |
  | :--- | :--- | :--- |
  | `stages[].key` | String | Milestone key |
  | `stages[].label` | String | Milestone display name |
  | `stages[].count` | Number | Leads in cohort that reached or passed this stage |
  | `stages[].pctOfTop` | Number | Conversion percentage relative to total cohort leads ($rac{\text{count}}{\text{total}} \times 100$) |
* **Calculation & DB Logic:** Every lead created in the period is evaluated. If a lead reached "Demo Scheduled", it automatically counts toward "Leads" and "Qualified". Monotonicity is strictly enforced so counts never invert.

---

### 3.3 Forecast vs. Closed-Won (`GET /api/v1/founder/sales/forecast-vs-won`)
* **Why It Exists & What It Powers:** Powers the dual-series line or grouped bar chart showing weighted pipeline forecast revenue versus actual signed closed-won revenue over the trailing months.
* **HTTP Method:** `GET`
* **Route:** `/api/v1/founder/sales/forecast-vs-won`
* **Authentication:** `Authorization: Bearer <accessToken>`
* **Query Parameters:**
  | Parameter | Type | Default | Allowed Values | Description |
  | :--- | :--- | :--- | :--- | :--- |
  | `months` | Integer | `6` | `1` to `12` | Trailing monthly window |
* **Request Body:** None.
* **Response Body:**
```json
{
  "success": true,
  "data": {
    "labels": ["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"],
    "series": [
      {
        "key": "forecast",
        "label": "Forecast",
        "data": [4500000, 4800000, 5200000, 5600000, 6000000, 6400000]
      },
      {
        "key": "closedWon",
        "label": "Closed-Won",
        "data": [4200000, 4700000, 5100000, 5500000, 5900000, 6300000]
      }
    ]
  },
  "meta": {
    "months": 6,
    "from": "2026-06-01T00:00:00.000Z",
    "to": "2026-11-30T23:59:59.999Z"
  }
}
```
* **Calculation Logic:**
  - `forecast`: Sum of $(\text{expectedRevenue} \times \frac{\text{probability}}{100})$ for all active leads with `expectedCloseDate` in that month.
  - `closedWon`: Net value (amount minus discount) for all `proposals` with `status = 'SIGNED'` in that month.

---

### 3.4 Sales Executive Leaderboard (`GET /api/v1/founder/sales/leaderboard`)
* **Why It Exists & What It Powers:** Powers the sales team performance ranking table. Shows which sales representatives are closing the most deals, their signed revenue, and their quota attainment percentage against target.
* **HTTP Method:** `GET`
* **Route:** `/api/v1/founder/sales/leaderboard`
* **Authentication:** `Authorization: Bearer <accessToken>`
* **Query Parameters:**
  | Parameter | Type | Default | Allowed Values | Description |
  | :--- | :--- | :--- | :--- | :--- |
  | `period` | String | `"quarter"` | `"month"`, `"quarter"`, `"year"`, `"last-quarter"`, `"ytd"` | Aggregation period |
  | `limit` | Integer | `10` | `1` to `50` | Number of named reps to rank before grouping |
* **Request Body:** None.
* **Response Body:**
```json
{
  "success": true,
  "data": [
    {
      "rank": 1,
      "userId": "usr-01",
      "name": "Aarav Sharma",
      "region": null,
      "dealsWon": 12,
      "revenue": 1450000,
      "quotaAttainmentPct": 120.8
    },
    {
      "rank": 2,
      "userId": "usr-02",
      "name": "Vikram Malhotra",
      "region": null,
      "dealsWon": 10,
      "revenue": 1100000,
      "quotaAttainmentPct": 98.5
    },
    {
      "rank": 3,
      "userId": "others",
      "name": "Others",
      "region": "Other Regions",
      "dealsWon": 13,
      "revenue": 1250000,
      "quotaAttainmentPct": 0
    }
  ],
  "meta": {
    "period": "quarter",
    "from": "2026-10-01T00:00:00.000Z",
    "to": "2026-12-31T23:59:59.999Z",
    "limit": 10,
    "total": 14,
    "totals": {
      "dealsWon": 35,
      "revenue": 3800000
    }
  }
}
```
* **Field Dictionary:**
  | Field | Type | Description |
  | :--- | :--- | :--- |
  | `rank` | Integer | Position on leaderboard (1, 2, 3...) |
  | `userId` | String | Sales rep user ID, or `"others"` for pooled tail |
  | `name` | String | Sales rep name |
  | `dealsWon` | Integer | Number of proposals signed by this executive |
  | `revenue` | Number (INR) | Total revenue value closed in Rupees |
  | `quotaAttainmentPct` | Number | Attainment percentage against quarterly target (e.g. `120.8` means 120.8%) |
  | `meta.totals` | Object | Sum totals of `dealsWon` and `revenue` across the entire sales floor |
* **Frontend UI Rule:** `quotaAttainmentPct` can exceed 100%. The progress bar width should be clamped at 100% in CSS (`Math.min(100, val)`) while the numerical text displays the actual percentage (`120.8%`).

---

# Module 4: Salon Acquisition

---

### 4.1 Acquisition KPIs (`GET /api/v1/founder/acquisition/kpis`)
* **Why It Exists & What It Powers:** Powers the top KPI metric row of the **Salon Onboarding Pipeline** screen. Shows the live count of salons currently waiting in each stage plus company-wide average onboarding cycle time.
* **HTTP Method:** `GET`
* **Route:** `/api/v1/founder/acquisition/kpis`
* **Authentication:** `Authorization: Bearer <accessToken>` (Role: `FOUNDER` or `ADMIN`)
* **Query Parameters:** None.
* **Request Body:** None.
* **Response Body:**
```json
{
  "success": true,
  "data": [
    { "key": "waiting", "label": "Waiting", "value": 14, "unit": "count" },
    { "key": "kyc_pending", "label": "KYC Pending", "value": 8, "unit": "count" },
    { "key": "agreement_pending", "label": "Agreement Pending", "value": 11, "unit": "count" },
    { "key": "qc_pending", "label": "QC Pending", "value": 6, "unit": "count" },
    { "key": "go_live_pending", "label": "Go Live Pending", "value": 8, "unit": "count" },
    { "key": "avg_onboarding_time", "label": "Avg Onboarding Time", "value": 8.4, "unit": "days" }
  ],
  "meta": {
    "asOf": "2026-11-14T02:30:00.000+05:30",
    "cached": false
  }
}
```
* **Calculation Logic:** Reads all salons in onboarding from `salons` table, aggregates counts grouped by `onboardingStage`, and computes `avg_onboarding_time` as $\frac{\sum \text{daysInStage}}{\text{total salons}}$.

---

### 4.2 Onboarding Stage Breakdown (`GET /api/v1/founder/acquisition/funnel`)
* **Why It Exists & What It Powers:** Powers the stage distribution breakdown widget. Note: Unlike the sales funnel, this represents a **point-in-time stage census** of where salons are right now.
* **HTTP Method:** `GET`
* **Route:** `/api/v1/founder/acquisition/funnel`
* **Query Parameters:** None.
* **Response Body:**
```json
{
  "success": true,
  "data": {
    "stages": [
      { "key": "waiting", "label": "Waiting", "count": 14 },
      { "key": "kyc_pending", "label": "KYC Pending", "count": 8 },
      { "key": "agreement_pending", "label": "Agreement Pending", "count": 11 },
      { "key": "qc_pending", "label": "QC Pending", "count": 6 },
      { "key": "go_live", "label": "Go Live Pending", "count": 8 }
    ]
  },
  "meta": {
    "asOf": "2026-11-14T02:30:00.000+05:30",
    "cached": false
  }
}
```

---

### 4.3 Onboarding Time vs. SLA (`GET /api/v1/founder/acquisition/onboarding-time`)
* **Why It Exists & What It Powers:** Powers the horizontal bar chart comparing the actual average days spent in each onboarding stage against company SLA targets. Enables founders to identify operational bottlenecks (e.g. KYC document verification lag).
* **HTTP Method:** `GET`
* **Route:** `/api/v1/founder/acquisition/onboarding-time`
* **Query Parameters:** None.
* **Response Body:**
```json
{
  "success": true,
  "data": {
    "stages": [
      { "key": "waiting", "label": "Waiting", "avgDays": 1.4, "targetSla": 2.0 },
      { "key": "kyc_pending", "label": "KYC Pending", "avgDays": 3.8, "targetSla": 3.0 },
      { "key": "agreement_pending", "label": "Agreement Pending", "avgDays": 2.9, "targetSla": 4.0 },
      { "key": "qc_pending", "label": "QC Pending", "avgDays": 2.4, "targetSla": 2.0 },
      { "key": "go_live", "label": "Go Live Pending", "avgDays": 1.8, "targetSla": 2.0 }
    ]
  },
  "meta": {
    "asOf": "2026-11-14T02:30:00.000+05:30",
    "cached": false
  }
}
```
* **Field Dictionary:**
  | Field | Type | Description |
  | :--- | :--- | :--- |
  | `stages[].key` | String | Stage identifier |
  | `stages[].avgDays` | Number | Actual average days salons have spent in this stage |
  | `stages[].targetSla` | Number | Target SLA threshold in days (defined in `founder.config.js`) |
* **Frontend UI Rule:** If `avgDays > targetSla`, frontend highlights the bar in Amber/Red to visually flag an operational bottleneck.

---

### 4.4 Salon Pipeline Table (`GET /api/v1/founder/acquisition/salons`)
* **Why It Exists & What It Powers:** Powers the main data table listing all salons currently progressing through onboarding, with SLA delay badges and direct QC action buttons.
* **HTTP Method:** `GET`
* **Route:** `/api/v1/founder/acquisition/salons`
* **Query Parameters:**
  | Parameter | Type | Default | Allowed Values | Description |
  | :--- | :--- | :--- | :--- | :--- |
  | `stage` | String | All | `"WAITING"`, `"KYC_PENDING"`, `"AGREEMENT_PENDING"`, `"QC_PENDING"`, `"GO_LIVE"` | Filter by onboarding stage |
  | `status` | String | All | `"on_track"`, `"delayed"` | Filter by SLA breach status |
  | `city` | String | All | Any city string (e.g. `"Delhi"`) | Case-insensitive city search |
  | `page` | Integer | `1` | $\ge 1$ | Pagination page number |
  | `limit` | Integer | `20` | `1` to `100` | Page size |
* **Request Body:** None.
* **Response Body:**
```json
{
  "success": true,
  "data": [
    {
      "salonId": "s-101",
      "name": "Enrich Salon Saket",
      "city": "Delhi NCR",
      "stage": "QC Pending",
      "daysInStage": 4,
      "owner": "Vikram Malhotra",
      "status": "delayed"
    },
    {
      "salonId": "s-102",
      "name": "Geetanjali Salon CyberHub",
      "city": "Gurugram",
      "stage": "Agreement Pending",
      "daysInStage": 2,
      "owner": "Aarav Sharma",
      "status": "on_track"
    }
  ],
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 47,
    "asOf": "2026-11-14T02:30:00.000+05:30",
    "cached": false
  }
}
```
* **Field Dictionary:**
  | Field | Type | Description |
  | :--- | :--- | :--- |
  | `salonId` | String (UUID) | Unique salon identifier |
  | `name` | String | Salon partner trade name |
  | `city` | String | Location city |
  | `stage` | String | Human-readable stage label |
  | `daysInStage` | Integer | Number of elapsed calendar days in current stage |
  | `owner` | String | Assigned account executive |
  | `status` | String | Lowercase SLA badge: `"on_track"` (green) or `"delayed"` (red) |
* **Calculation & Business Rule:** A salon is marked `status: "delayed"` if its `daysInStage` exceeds the SLA for its current stage:
  $$\text{status} = \begin{cases} \text{"delayed"} & \text{if } \text{daysInStage} > \text{STAGE\_SLA}[\text{stage}] \\ \text{"on\_track"} & \text{otherwise} \end{cases}$$

---

### 4.5 Quick Action: Approve QC (`PUT /api/v1/founder/acquisition/salons/:id/qc`)
* **Why It Exists & What It Powers:** Powers the one-click **"Approve QC"** button on the salon row. Executes an atomic transaction to approve onboarding documentation, transition the salon to `GO_LIVE`, write an audit log, and notify the onboarding team.
* **HTTP Method:** `PUT`
* **Route:** `/api/v1/founder/acquisition/salons/:id/qc`
* **Authentication:** `Authorization: Bearer <accessToken>` (Role: `FOUNDER` or `ADMIN`)
* **Path Parameters:**
  | Parameter | Type | Example | Description |
  | :--- | :--- | :--- | :--- |
  | `id` | String (UUID) | `"s-101"` | Target salon ID |
* **Query Parameters:** None.
* **Request Body:**
```json
{
  "decision": "approve",
  "notes": "Verified GST registration and master service agreement."
}
```
* **Request Body Fields:**
  | Field | Type | Required | Description |
  | :--- | :--- | :--- | :--- |
  | `decision` | String | Optional (Default: `"approve"`) | `"approve"` or `"reject"` |
  | `notes` | String | Optional | Audit trail remarks |
* **Response Body (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "salonId": "s-101",
    "name": "Enrich Salon Saket",
    "stage": "Go Live Pending",
    "message": "QC approved. Salon moved to Go Live Pending."
  },
  "meta": {
    "asOf": "2026-11-14T02:30:00.000+05:30",
    "cached": false
  }
}
```
* **Calculation & DB Transaction:**
  1. Checks if salon exists.
  2. Executes `prisma.$transaction` updating salon `onboardingStage = 'GO_LIVE'`, resetting `daysInStage = 0`, and setting `stageEnteredAt = now()`.
  3. Writes historical transition record to `salon_stage_logs` with previous stage and elapsed days.
  4. Dispatches an in-app notification to the salon's assigned account executive (`ownerExecId`).


---


# Module 5: Customer Success & Health Scores

---

### 5.1 CS KPIs (`GET /api/v1/founder/cs/kpis`)
* **Why It Exists & What It Powers:** Powers the top KPI header of the **Customer Success & Retention** screen. Surfaces customer satisfaction (NPS), open support volume, unresolved escalations, pending training requests, at-risk salons count, and near-term renewals.
* **HTTP Method:** `GET`
* **Route:** `/api/v1/founder/cs/kpis`
* **Authentication:** `Authorization: Bearer <accessToken>` (Role: `FOUNDER`)
* **Path Parameters:** None.
* **Query Parameters:** None.
* **Request Body:** None.
* **Response Body:**
```json
{
  "success": true,
  "data": [
    {
      "key": "nps",
      "label": "Average NPS",
      "value": 4.6,
      "unit": "rating",
      "prev": null,
      "delta": null,
      "spark": null
    },
    {
      "key": "support_tickets_open",
      "label": "Open Tickets",
      "value": 18,
      "unit": "count",
      "prev": null,
      "delta": null,
      "spark": null
    },
    {
      "key": "escalations",
      "label": "Escalations",
      "value": 3,
      "unit": "count",
      "prev": null,
      "delta": null,
      "spark": null
    },
    {
      "key": "training_pending",
      "label": "Training Pending",
      "value": 5,
      "unit": "count",
      "prev": null,
      "delta": null,
      "spark": null
    },
    {
      "key": "low_health_accounts",
      "label": "Low Health Accounts",
      "value": 4,
      "unit": "count",
      "prev": null,
      "delta": null,
      "spark": null
    },
    {
      "key": "renewals_due_30d",
      "label": "Renewals (30d)",
      "value": 28,
      "unit": "count",
      "prev": null,
      "delta": null,
      "spark": null
    }
  ],
  "meta": {
    "asOf": "2026-11-14T02:30:00.000+05:30",
    "cached": false
  }
}
```
* **Calculation Logic:**
  - `nps`: Average of all `nps_responses` ratings (scale 1 to 5 or 0 to 10).
  - `support_tickets_open`: Count of tickets where `status IN ('OPEN', 'IN_PROGRESS')`.
  - `escalations`: Count of open tickets where `escalated = true`.
  - `low_health_accounts`: Distinct count of live salons whose latest computed `health_scores.score < 55`.
  - `renewals_due_30d`: Count of active subscriptions renewing within the next 30 days.

---

### 5.2 NPS Satisfaction Trend (`GET /api/v1/founder/cs/nps-trend`)
* **Why It Exists & What It Powers:** Powers the 6-month historical customer satisfaction trend chart, helping the founder monitor whether product enhancements and CS training are improving salon sentiment.
* **HTTP Method:** `GET`
* **Route:** `/api/v1/founder/cs/nps-trend`
* **Authentication:** `Authorization: Bearer <accessToken>`
* **Query Parameters:**
  | Parameter | Type | Default | Allowed Values | Description |
  | :--- | :--- | :--- | :--- | :--- |
  | `months` | Integer | `6` | `1` to `12` | Historical monthly window |
* **Request Body:** None.
* **Response Body:**
```json
{
  "success": true,
  "data": {
    "labels": ["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"],
    "series": [
      {
        "key": "nps",
        "label": "NPS",
        "data": [4.2, 4.4, 4.5, 4.3, 4.6, 4.7]
      }
    ]
  },
  "meta": {
    "asOf": "2026-11-14T02:30:00.000+05:30",
    "cached": false
  }
}
```

---

### 5.3 Ticket Volume & SLA Breaches Trend (`GET /api/v1/founder/cs/tickets-trend`)
* **Why It Exists & What It Powers:** Powers the stacked bar / dual-line chart showing total customer support tickets raised versus how many breached the resolution SLA over time.
* **HTTP Method:** `GET`
* **Route:** `/api/v1/founder/cs/tickets-trend`
* **Authentication:** `Authorization: Bearer <accessToken>`
* **Query Parameters:** `months` (Default: `6`).
* **Request Body:** None.
* **Response Body:**
```json
{
  "success": true,
  "data": {
    "labels": ["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"],
    "series": [
      {
        "key": "volume",
        "label": "Ticket Volume",
        "data": [24, 28, 32, 26, 30, 25]
      },
      {
        "key": "breaches",
        "label": "SLA Breaches",
        "data": [2, 1, 3, 0, 1, 0]
      }
    ]
  },
  "meta": {
    "asOf": "2026-11-14T02:30:00.000+05:30",
    "cached": false
  }
}
```

---

### 5.4 Low Health Accounts Table (`GET /api/v1/founder/cs/low-health-accounts`)
* **Why It Exists & What It Powers:** Powers the **At-Risk Accounts** table on the Customer Success page. Every salon with a composite Health Score $< 55$ is highlighted here so the founder and CS leads can take immediate retention action before churn occurs.
* **HTTP Method:** `GET`
* **Route:** `/api/v1/founder/cs/low-health-accounts`
* **Authentication:** `Authorization: Bearer <accessToken>`
* **Query Parameters:**
  | Parameter | Type | Default | Allowed Values | Description |
  | :--- | :--- | :--- | :--- | :--- |
  | `threshold` | Number | `55.0` | `0` to `100` | Health score threshold below which accounts are flagged |
  | `limit` | Integer | `20` | `1` to `50` | Maximum rows to return |
* **Request Body:** None.
* **Response Body:**
```json
{
  "success": true,
  "data": [
    {
      "salonId": "s-201",
      "name": "Looks Salon CP",
      "city": "Delhi NCR",
      "healthScore": 42.5,
      "nps": 3.0,
      "renewalInDays": 14,
      "action": "Needs outreach"
    },
    {
      "salonId": "s-204",
      "name": "Toni&Guy GK-2",
      "city": "Delhi NCR",
      "healthScore": 48.0,
      "nps": 4.0,
      "renewalInDays": 8,
      "action": "Call scheduled"
    }
  ],
  "meta": {
    "asOf": "2026-11-14T02:30:00.000+05:30",
    "cached": false
  }
}
```
* **Field Dictionary:**
  | Field | Type | Description |
  | :--- | :--- | :--- |
  | `salonId` | String (UUID) | Unique salon ID |
  | `name` | String | Salon partner name |
  | `city` | String | City location |
  | `healthScore` | Number | Composite score from 0.0 to 100.0 ($< 55$ triggers alert) |
  | `nps` | Number | Latest customer rating given by this salon |
  | `renewalInDays` | Integer | Calendar days until subscription renews or expires |
  | `action` | String | Current retention status (`"Needs outreach"`, `"Call scheduled"`, etc.) |
* **Calculation Deep-Dive (5-Factor Health Formula):**
  $$\text{Health Score} = 0.35 \cdot S_{\text{booking}} + 0.25 \cdot S_{\text{feature}} + 0.20 \cdot S_{\text{support}} + 0.10 \cdot S_{\text{nps}} + 0.10 \cdot S_{\text{payment}}$$
  1. **$S_{\text{booking}}$ (35%):** $\min(100, \frac{\text{Bookings in last 30d}}{\text{Bookings in prev 30d}} \times 100)$.
  2. **$S_{\text{feature}}$ (25%):** $\frac{\text{Days with } \ge 1 \text{ booking in last 30d}}{30} \times 100$.
  3. **$S_{\text{support}}$ (20%):** $\max(0, 100 - 20 \times \text{CriticalTickets} - 30 \times \text{Escalations})$.
  4. **$S_{\text{nps}}$ (10%):** $\text{Rating} \times 10$ (defaults to 50 if no rating recorded).
  5. **$S_{\text{payment}}$ (10%):** 100 if paid on time, falling linearly to 0 if an invoice is 15+ days overdue.

---

### 5.5 Schedule CS Outreach Action (`PUT /api/v1/founder/cs/accounts/:salonId/action`)
* **Why It Exists & What It Powers:** Powers the action dropdown / modal on the At-Risk Accounts table, allowing the founder to assign immediate interventions (e.g. "Call scheduled", "In-person visit", "Training assigned").
* **HTTP Method:** `PUT`
* **Route:** `/api/v1/founder/cs/accounts/:salonId/action`
* **Authentication:** `Authorization: Bearer <accessToken>` (Role: `FOUNDER`)
* **Path Parameters:**
  | Parameter | Type | Example | Description |
  | :--- | :--- | :--- | :--- |
  | `salonId` | String (UUID) | `"s-201"` | Target salon identifier |
* **Query Parameters:** None.
* **Request Body:**
```json
{
  "action": "Call scheduled",
  "note": "Founder calling owner Rohit to review low appointment volume",
  "dueDate": "2026-11-16T11:00:00+05:30"
}
```
* **Request Body Fields:**
  | Field | Type | Required | Description |
  | :--- | :--- | :--- | :--- |
  | `action` | String | Yes | Action type (`"Call scheduled"`, `"Needs outreach"`, `"Training assigned"`) |
  | `note` | String | Optional | Notes describing the intervention |
  | `dueDate` | ISO-8601 String | Optional | Target completion date |
* **Response Body (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "salonId": "s-201",
    "action": "Call scheduled",
    "note": "Founder calling owner Rohit to review low appointment volume",
    "dueDate": "2026-11-16T11:00:00+05:30",
    "status": "scheduled"
  },
  "meta": {
    "asOf": "2026-11-14T02:30:00.000+05:30",
    "cached": false
  }
}
```
* **Calculation & DB Logic:** Verifies salon existence. Creates an operational alert in `alerts` table with `severity: "info"` and source `"customer-success"` to track this follow-up item.

---

# Module 6: Product & Technology

---

### 6.1 Product KPIs (`GET /api/v1/founder/product/kpis`)
* **Why It Exists & What It Powers:** Powers the top KPI metric row on the **Product & Tech Command** tab. Monitors consumer mobile app adoption, daily and monthly active engagement, and mobile application stability.
* **HTTP Method:** `GET`
* **Route:** `/api/v1/founder/product/kpis`
* **Authentication:** `Authorization: Bearer <accessToken>` (Role: `FOUNDER`)
* **Path Parameters:** None.
* **Query Parameters:** None.
* **Request Body:** None.
* **Response Body:**
```json
{
  "success": true,
  "data": [
    { "key": "active_crm_users", "label": "Active CRM Users", "value": 412, "unit": "count" },
    { "key": "dau", "label": "Daily Active Users (DAU)", "value": 1850, "unit": "count" },
    { "key": "mau", "label": "Monthly Active Users (MAU)", "value": 24500, "unit": "count" },
    { "key": "bookings_via_app", "label": "Bookings via App", "value": 14200, "unit": "count" },
    { "key": "avg_app_rating", "label": "Avg App Rating", "value": 4.6, "unit": "rating" },
    { "key": "crash_rate", "label": "Crash Rate", "value": 0.04, "unit": "percent", "higherIsBetter": false }
  ],
  "meta": {
    "asOf": "2026-11-14T02:30:00.000+05:30",
    "cached": false
  }
}
```
* **Calculation Logic:** Reads active staff logins from `users`, queries latest telemetry record in `app_metrics_daily` for DAU/MAU, crash rates, and Play Store ratings, and counts app-originated appointments in `bookings`.

---

### 6.2 DAU and MAU Trend (`GET /api/v1/founder/product/dau-mau`)
* **Why It Exists & What It Powers:** Powers the 6-month dual-line engagement chart comparing Daily Active Users (left axis) against Monthly Active Users (right axis) to evaluate user stickiness and retention.
* **HTTP Method:** `GET`
* **Route:** `/api/v1/founder/product/dau-mau`
* **Query Parameters:** `months` (Default: `6`).
* **Response Body:**
```json
{
  "success": true,
  "data": {
    "labels": ["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"],
    "series": [
      {
        "key": "dau",
        "label": "DAU",
        "data": [1200, 1350, 1500, 1650, 1780, 1850]
      },
      {
        "key": "mau",
        "label": "MAU",
        "data": [15000, 17000, 19200, 21400, 23100, 24500]
      }
    ]
  },
  "meta": {
    "asOf": "2026-11-14T02:30:00.000+05:30",
    "cached": false
  }
}
```

---

### 6.3 Stacked Bookings Split: App vs. CRM (`GET /api/v1/founder/product/bookings-split`)
* **Why It Exists & What It Powers:** Powers the stacked bar chart demonstrating how appointments are booked: digitally through the Consumer Mobile App versus in-salon walk-ins recorded via the Salon Desktop POS.
* **HTTP Method:** `GET`
* **Route:** `/api/v1/founder/product/bookings-split`
* **Query Parameters:** `months` (Default: `6`).
* **Response Body:**
```json
{
  "success": true,
  "data": {
    "labels": ["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"],
    "series": [
      {
        "key": "app",
        "label": "App Bookings",
        "data": [1400, 1620, 1840, 2060, 2280, 2500]
      },
      {
        "key": "crm",
        "label": "CRM Walk-in",
        "data": [950, 1030, 1110, 1190, 1270, 1350]
      }
    ]
  },
  "meta": {
    "asOf": "2026-11-14T02:30:00.000+05:30",
    "cached": false
  }
}
```

---

### 6.4 Engineering Health Block (`GET /api/v1/founder/product/engineering-health`)
* **Why It Exists & What It Powers:** Powers the **Engineering & Infrastructure Health** diagnostic panel. Displays server uptime, API gateway latency, current production release tag, sprint completion, and open Sentry crash bugs.
* **HTTP Method:** `GET`
* **Route:** `/api/v1/founder/product/engineering-health`
* **Authentication:** `Authorization: Bearer <accessToken>`
* **Query Parameters:** None.
* **Response Body:**
```json
{
  "success": true,
  "data": {
    "apiHealthPct": 99.97,
    "uptimePct": 99.99,
    "sprintProgressPct": 68.0,
    "crashRatePct": 0.04,
    "release": "v3.4.2",
    "criticalBugsOpen": 2,
    "appRating": 4.6,
    "downloadsMtd": 18420
  },
  "meta": {
    "asOf": "2026-11-14T02:30:00.000+05:30",
    "cached": false
  }
}
```
* **Field Dictionary:**
  | Field | Type | Description |
  | :--- | :--- | :--- |
  | `apiHealthPct` | Number | API gateway success percentage (2xx responses) |
  | `uptimePct` | Number | Infrastructure uptime across cloud pods |
  | `sprintProgressPct` | Number | Engineering sprint milestone completion |
  | `crashRatePct` | Number | Crash-free sessions percentage ($< 0.1\%$ is production healthy) |
  | `release` | String | Current deployed release semantic tag |
  | `criticalBugsOpen` | Integer | Open P0/P1 issues tracked in release ledger |
  | `appRating` | Number | Consumer app average store rating |
  | `downloadsMtd` | Integer | Month-to-date app installs |


---


# Module 7: Finance & Runway

---

### 7.1 Finance KPIs (`GET /api/v1/founder/finance/kpis`)
* **Why It Exists & What It Powers:** Powers the top KPI header row of the **Finance Command Center**. Gives the founder instant visibility into company revenue, expenses, net profitability, statutory GST liabilities, pending collections (receivables), and monthly employee payroll commitments.
* **HTTP Method:** `GET`
* **Route:** `/api/v1/founder/finance/kpis`
* **Authentication:** `Authorization: Bearer <accessToken>` (Role: `FOUNDER`)
* **Path Parameters:** None.
* **Query Parameters:**
  | Parameter | Type | Default | Allowed Values | Description |
  | :--- | :--- | :--- | :--- | :--- |
  | `granularity` | String | `"monthly"` | `"monthly"`, `"quarterly"` | Time scale for financial rollups |
* **Request Body:** None.
* **Response Body:**
```json
{
  "success": true,
  "data": [
    { "key": "monthly_revenue", "label": "Monthly Revenue", "value": 13800000, "unit": "INR" },
    { "key": "monthly_expense", "label": "Monthly Expense", "value": 9640000, "unit": "INR", "higherIsBetter": false },
    { "key": "net_profit", "label": "Net Profit", "value": 4160000, "unit": "INR" },
    { "key": "gst_liability", "label": "GST Liability", "value": 450000, "unit": "INR", "higherIsBetter": false },
    { "key": "outstanding_receivables", "label": "Outstanding Receivables", "value": 820000, "unit": "INR", "higherIsBetter": false },
    { "key": "payroll", "label": "Payroll Total", "value": 1850000, "unit": "INR", "higherIsBetter": false }
  ],
  "meta": {
    "asOf": "2026-11-14T02:30:00.000+05:30",
    "cached": false
  }
}
```
* **Calculation Logic:**
  - `monthly_revenue`: Aggregate of all captured `revenue_events` for current month.
  - `monthly_expense`: Sum of `expenses` records for current month.
  - `net_profit`: Revenue minus Expense.
  - `gst_liability`: Unfiled or current tax obligation from `gst_filings`.
  - `outstanding_receivables`: Unpaid invoices with `dueDate < now()`.
  - `payroll`: Base salaries and disbursements from `payroll` ledger.

---

### 7.2 Revenue vs Expense vs Profit Bars (`GET /api/v1/founder/finance/pnl`)
* **Why It Exists & What It Powers:** Powers the 6-month grouped bar chart showing historical Profit & Loss (P&L) trends: Total Inflow (Revenue), Operating Outflow (Expense), and Net Retained Earnings (Profit).
* **HTTP Method:** `GET`
* **Route:** `/api/v1/founder/finance/pnl`
* **Authentication:** `Authorization: Bearer <accessToken>`
* **Query Parameters:**
  | Parameter | Type | Default | Allowed Values | Description |
  | :--- | :--- | :--- | :--- | :--- |
  | `periods` | Integer | `6` | `1` to `12` | Trailing monthly periods |
* **Request Body:** None.
* **Response Body:**
```json
{
  "success": true,
  "data": {
    "labels": ["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"],
    "series": [
      {
        "key": "revenue",
        "label": "Revenue",
        "data": [8600000, 9550000, 10500000, 11450000, 12400000, 13350000]
      },
      {
        "key": "expense",
        "label": "Expense",
        "data": [6400000, 6750000, 7100000, 7450000, 7800000, 8150000]
      },
      {
        "key": "profit",
        "label": "Net Profit",
        "data": [2200000, 2800000, 3400000, 4000000, 4600000, 5200000]
      }
    ]
  },
  "meta": {
    "asOf": "2026-11-14T02:30:00.000+05:30",
    "cached": false
  }
}
```

---

### 7.3 Cash Runway 12-Month Projections (`GET /api/v1/founder/finance/runway-projection`)
* **Why It Exists & What It Powers:** Powers the forward-looking 12-month Runway Simulation line chart. Displays future bank balances across 3 macroeconomic operating scenarios: Base Case, Best Case, and Worst Case.
* **HTTP Method:** `GET`
* **Route:** `/api/v1/founder/finance/runway-projection`
* **Authentication:** `Authorization: Bearer <accessToken>`
* **Query Parameters:**
  | Parameter | Type | Default | Allowed Values | Description |
  | :--- | :--- | :--- | :--- | :--- |
  | `scenario` | String | `"all"` | `"all"`, `"base"`, `"best"`, `"worst"` | Which scenario lines to return |
  | `months` | Integer | `12` | `6` to `24` | Projection duration in months |
* **Request Body:** None.
* **Response Body:**
```json
{
  "success": true,
  "data": {
    "labels": [
      "2026-12", "2027-01", "2027-02", "2027-03", "2027-04", "2027-05",
      "2027-06", "2027-07", "2027-08", "2027-09", "2027-10", "2027-11"
    ],
    "series": [
      {
        "key": "base",
        "label": "Base Scenario",
        "data": [36560000, 40996000, 45708720, 50708094, 56004256, 61607541, 67528392, 73777360, 80365107, 87302309, 94600656, 102271869]
      },
      {
        "key": "best",
        "label": "Best (+15% Rev, Exp flat)",
        "data": [38630000, 45177000, 52044540, 59242431, 66780280, 74667885, 82915143, 91532046, 100528688, 109915262, 119702068, 129900311]
      },
      {
        "key": "worst",
        "label": "Worst (-10% Rev, +10% Exp)",
        "data": [34216000, 36279920, 38590638, 41147771, 43950926, 46999745, 50293940, 53833219, 57617283, 61645829, 65918546, 70435116]
      }
    ],
    "startingCash": 32400000
  },
  "meta": {
    "asOf": "2026-11-14T02:30:00.000+05:30",
    "cached": false
  }
}
```
* **Calculation Deep-Dive:**
  Iterates forward month-by-month: $C_m = C_{m-1} + \text{Revenue}_m - \text{Expenses}_m$.
  - **Starting Cash ($C_0$):** Most recent balance from `cash_ledger` (e.g. ₹3,24,00,000).
  - **Base Case:** Multipliers $= (1.0 \times \text{Rev}, 1.0 \times \text{Exp})$ with organic $+2\%$ month-over-month compounding top-line growth.
  - **Best Case:** Top-line outperformance ($+15\%$ over base), expenses held flat.
  - **Worst Case:** Revenue headwinds ($-10\%$ below base), expenses increase $+10\%$.

---

### 7.4 Monthly Financial Summary Table (`GET /api/v1/founder/finance/summary`)
* **Why It Exists & What It Powers:** Powers the accounting audit table showing verified monthly numbers, expense breakdowns, and Indian GST filing completion status (`"filed"` vs `"pending"`).
* **HTTP Method:** `GET`
* **Route:** `/api/v1/founder/finance/summary`
* **Query Parameters:** `periods` (Default: `6`).
* **Response Body:**
```json
{
  "success": true,
  "data": [
    {
      "period": "2026-11",
      "revenue": 13350000,
      "expense": 8150000,
      "profit": 5200000,
      "gstLiability": 450000,
      "gstStatus": "filed"
    },
    {
      "period": "2026-10",
      "revenue": 12400000,
      "expense": 7800000,
      "profit": 4600000,
      "gstLiability": 420000,
      "gstStatus": "filed"
    }
  ],
  "meta": {
    "asOf": "2026-11-14T02:30:00.000+05:30",
    "cached": false
  }
}
```
* **Field Dictionary:**
  | Field | Type | Description |
  | :--- | :--- | :--- |
  | `period` | String | Year and Month (`"YYYY-MM"`) |
  | `revenue` | Number (INR) | Gross inflows collected |
  | `expense` | Number (INR) | Total operating outflow |
  | `profit` | Number (INR) | Net earnings ($Revenue - Expense$) |
  | `gstLiability` | Number (INR) | Statutory GST due |
  | `gstStatus` | String | Status pill: `"filed"` (green) or `"pending"` (amber) |

---

### 7.5 Create Invoice Quick Action (`POST /api/v1/founder/finance/invoices`)
* **Why It Exists & What It Powers:** Powers the **"Create Invoice"** modal on the finance tab. Immediately generates a sequential GST-compliant invoice record, applies tax calculation, and generates a downloadable PDF URL.
* **HTTP Method:** `POST`
* **Route:** `/api/v1/founder/finance/invoices`
* **Authentication:** `Authorization: Bearer <accessToken>` (Role: `FOUNDER` or `ADMIN`)
* **Request Body:**
```json
{
  "salonId": "s-101",
  "items": [
    { "description": "ZippSalon Enterprise SaaS (Annual)", "amount": 60000 },
    { "description": "POS Terminal Setup & Onboarding Fee", "amount": 10000 }
  ],
  "gstPercent": 18,
  "dueDate": "2026-11-30T23:59:59+05:30",
  "notes": "Net 15 payment terms. Bank details on invoice."
}
```
* **Request Body Fields:**
  | Field | Type | Required | Description |
  | :--- | :--- | :--- | :--- |
  | `salonId` | String (UUID) | Yes | Target salon ID |
  | `items` | Array<Object> | Yes | Line items with `description` and `amount` |
  | `gstPercent` | Number | Optional (Default: `18`) | Tax percentage rate |
  | `dueDate` | ISO-8601 String | Optional | Due date (defaults to $+15$ days) |
  | `notes` | String | Optional | Payment instructions |
* **Response Body (`201 Created`):**
```json
{
  "success": true,
  "data": {
    "invoiceId": "inv-501",
    "number": "INV-2026-0042",
    "amount": 82600,
    "gst": 12600,
    "status": "pending",
    "pdfUrl": "/invoices/INV-2026-0042.pdf",
    "salonName": "Enrich Salon Saket"
  },
  "meta": {
    "asOf": "2026-11-14T02:30:00.000+05:30",
    "cached": false
  }
}
```
* **Calculation Logic:**
  - $\text{Subtotal} = \sum \text{items.amount} = 60,000 + 10,000 = 70,000$.
  - $\text{GST Amount} = 70,000 \times 0.18 = 12,600$.
  - $\text{Total Invoice Amount} = 70,000 + 12,600 = 82,600$.
  - Generates sequential invoice number `INV-2026-XXXX` and persists to `invoices` table.

---

# Module 8: Marketplace

---

### 8.1 Marketplace KPIs (`GET /api/v1/founder/marketplace/kpis`)
* **Why It Exists & What It Powers:** Powers the summary cards of the **B2B Product Marketplace** screen. Tracks GMV of hair products and salon tools sold through the app, commission revenue earned, and vendor payouts pending.
* **HTTP Method:** `GET`
* **Route:** `/api/v1/founder/marketplace/kpis`
* **Authentication:** `Authorization: Bearer <accessToken>` (Role: `FOUNDER`)
* **Path Parameters:** None.
* **Query Parameters:**
  | Parameter | Type | Default | Allowed Values | Description |
  | :--- | :--- | :--- | :--- | :--- |
  | `range` | String | `"30d"` | `"today"`, `"7d"`, `"30d"`, `"qtd"` | Time filter window |
* **Request Body:** None.
* **Response Body:**
```json
{
  "success": true,
  "data": [
    { "key": "orders_mtd", "label": "Orders (MTD)", "value": 142, "unit": "count" },
    { "key": "commission_earned", "label": "Commission Earned", "value": 82080, "unit": "INR" },
    { "key": "products_sold", "label": "Products Sold", "value": 426, "unit": "count" },
    { "key": "vendors_active", "label": "Active Vendors", "value": 18, "unit": "count" },
    { "key": "settlement_pending", "label": "Settlement Pending", "value": 125000, "unit": "INR", "higherIsBetter": false },
    { "key": "gmv_mtd", "label": "Marketplace GMV", "value": 684000, "unit": "INR" }
  ],
  "meta": {
    "asOf": "2026-11-14T02:30:00.000+05:30",
    "cached": false
  }
}
```
* **Calculation Logic:** Aggregates records in `marketplace_orders` between `start` and `end` in IST. Calculates take-rate commission as $\sum \text{commission}$, sums unsettled vendor payouts from `settlements`, and counts active suppliers.

---

### 8.2 GMV Trend Line (`GET /api/v1/founder/marketplace/gmv-trend`)
* **Why It Exists & What It Powers:** Powers the 6-month historical GMV growth curve for the product marketplace.
* **HTTP Method:** `GET`
* **Route:** `/api/v1/founder/marketplace/gmv-trend`
* **Query Parameters:** `months` (Default: `6`).
* **Response Body:**
```json
{
  "success": true,
  "data": {
    "labels": ["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"],
    "series": [
      {
        "key": "gmv",
        "label": "Marketplace GMV",
        "data": [480000, 525000, 570000, 615000, 660000, 705000]
      }
    ]
  },
  "meta": {
    "asOf": "2026-11-14T02:30:00.000+05:30",
    "cached": false
  }
}
```

---

### 8.3 Categories Breakdown (`GET /api/v1/founder/marketplace/categories`)
* **Why It Exists & What It Powers:** Powers the horizontal bar chart showing sales volume and percentage share across beauty product categories.
* **HTTP Method:** `GET`
* **Route:** `/api/v1/founder/marketplace/categories`
* **Query Parameters:**
  | Parameter | Type | Default | Allowed Values | Description |
  | :--- | :--- | :--- | :--- | :--- |
  | `range` | String | `"30d"` | `"today"`, `"7d"`, `"30d"`, `"qtd"` | Time window |
  | `limit` | Integer | `5` | `1` to `20` | Category count |
* **Response Body:**
```json
{
  "success": true,
  "data": [
    { "key": "hair_care", "label": "Hair Care & Styling", "amount": 284000, "pct": 41.5 },
    { "key": "color", "label": "Color & Highlights", "amount": 168000, "pct": 24.6 },
    { "key": "appliances", "label": "Appliances & Tools", "amount": 122000, "pct": 17.8 },
    { "key": "skin_spa", "label": "Skin & Spa Essentials", "amount": 72000, "pct": 10.5 },
    { "key": "nails", "label": "Nails & Care", "amount": 38000, "pct": 5.6 }
  ],
  "meta": {
    "asOf": "2026-11-14T02:30:00.000+05:30",
    "cached": false
  }
}
```

---

### 8.4 Top Vendors Directory (`GET /api/v1/founder/marketplace/vendors`)
* **Why It Exists & What It Powers:** Powers the supplier directory table showing active brands (L'Oréal, Schwarzkopf, Dyson), total orders routed, commission generated, and escrow settlement status.
* **HTTP Method:** `GET`
* **Route:** `/api/v1/founder/marketplace/vendors`
* **Query Parameters:**
  | Parameter | Type | Default | Description |
  | :--- | :--- | :--- | :--- |
  | `range` | String | `"30d"` | Date filter |
  | `limit` | Integer | `10` | Row limit |
* **Response Body:**
```json
{
  "success": true,
  "data": [
    {
      "vendorId": "v-101",
      "name": "L'Oréal Professional India",
      "category": "Hair Care",
      "orders": 64,
      "commissionEarned": 42000,
      "settlement": "paid"
    },
    {
      "vendorId": "v-102",
      "name": "Schwarzkopf Professional",
      "category": "Color",
      "orders": 48,
      "commissionEarned": 28500,
      "settlement": "pending"
    }
  ],
  "meta": {
    "asOf": "2026-11-14T02:30:00.000+05:30",
    "cached": false
  }
}
```
* **Field Dictionary:**
  | Field | Type | Description |
  | :--- | :--- | :--- |
  | `vendorId` | String (UUID) | Unique supplier record ID |
  | `name` | String | Brand / Supplier commercial name |
  | `category` | String | Primary inventory domain |
  | `orders` | Integer | Fulfilled orders count in range |
  | `commissionEarned` | Number (INR) | ZippSalon gross take-rate margin |
  | `settlement` | String | Payout status badge (`"paid"`, `"pending"`) |


---


# Module 9: Reports (PDF & Excel Pipeline)

---

### 9.1 Report Catalogue & Generation History (`GET /api/v1/founder/reports`)
* **Why It Exists & What It Powers:** Powers the **Reports & Exports** tab. Displays the library of available report templates (Monthly Board Deck, P&L Statement, Salon Audit) and lists the history of previously generated reports available for download.
* **HTTP Method:** `GET`
* **Route:** `/api/v1/founder/reports`
* **Authentication:** `Authorization: Bearer <accessToken>` (Role: `FOUNDER`)
* **Path Parameters:** None.
* **Query Parameters:** None.
* **Request Body:** None.
* **Response Body:**
```json
{
  "success": true,
  "data": {
    "catalogue": [
      {
        "type": "monthly_board",
        "title": "Monthly Board Executive Deck",
        "description": "Consolidated overview of revenue, ARR, cohort retention, and burn rate.",
        "formats": ["pdf", "xlsx"],
        "defaultPeriod": "2026-11"
      },
      {
        "type": "financial_pnl",
        "title": "Detailed P&L & GST Schedule",
        "description": "Itemized income, operational expense ledgers, and input tax credits.",
        "formats": ["pdf", "xlsx"],
        "defaultPeriod": "2026-Q4"
      },
      {
        "type": "salon_retention",
        "title": "Salon Health & Churn Risk Audit",
        "description": "Full census of live salons with 5-factor health score breakdowns.",
        "formats": ["xlsx"],
        "defaultPeriod": "current"
      }
    ],
    "history": [
      {
        "jobId": "job-901",
        "type": "monthly_board",
        "title": "Monthly Board Executive Deck",
        "period": "2026-10",
        "format": "pdf",
        "status": "done",
        "fileUrl": "/reports/monthly_board_2026_10.pdf",
        "createdAt": "2026-11-01T08:00:00.000+05:30"
      }
    ]
  },
  "meta": {
    "asOf": "2026-11-14T02:30:00.000+05:30",
    "cached": false
  }
}
```

---

### 9.2 Direct Synchronous Download (`GET /api/v1/founder/reports/:type/download`)
* **Why It Exists & What It Powers:** Powers direct one-click **"Download PDF"** and **"Export Excel"** buttons. Streams binary file data directly into the user's browser without requiring async polling.
* **HTTP Method:** `GET`
* **Route:** `/api/v1/founder/reports/:type/download`
* **Authentication:** `Authorization: Bearer <accessToken>`
* **Path Parameters:**
  | Parameter | Type | Example | Description |
  | :--- | :--- | :--- | :--- |
  | `type` | String | `"monthly_board"` | Report template identifier |
* **Query Parameters:**
  | Parameter | Type | Default | Allowed Values | Description |
  | :--- | :--- | :--- | :--- | :--- |
  | `format` | String | `"pdf"` | `"pdf"`, `"xlsx"` | Binary output format |
  | `period` | String | Current quarter | e.g. `"2026-11"` or `"2026-Q4"` | Target report period |
* **Request Body:** None.
* **Response:**
  - **For PDF (`format=pdf`):**  
    - Headers: `Content-Type: application/pdf`, `Content-Disposition: attachment; filename="zippsalon-monthly_board-2026-11.pdf"`
    - Body: Binary PDF stream dynamically compiled with **PDFKit** containing corporate headers, KPI summaries, and financial tables.
  - **For Excel (`format=xlsx`):**  
    - Headers: `Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`, `Content-Disposition: attachment; filename="zippsalon-monthly_board-2026-11.xlsx"`
    - Body: Binary XLSX workbook generated with **ExcelJS** containing formatted tabular sheets.

---

### 9.3 Trigger Asynchronous Report Job (`POST /api/v1/founder/reports/generate`)
* **Why It Exists & What It Powers:** Powers heavy multi-year annual report generation requests that could take several seconds. Returns an instant `202 Accepted` response with a tracking job ID so the frontend can display a progress spinner.
* **HTTP Method:** `POST`
* **Route:** `/api/v1/founder/reports/generate`
* **Authentication:** `Authorization: Bearer <accessToken>`
* **Request Body:**
```json
{
  "type": "annual_consolidated",
  "period": "2026",
  "format": "pdf"
}
```
* **Request Body Fields:**
  | Field | Type | Required | Description |
  | :--- | :--- | :--- | :--- |
  | `type` | String | Yes | Report identifier (`"annual_consolidated"`, `"monthly_board"`) |
  | `period` | String | Optional (Default: `"2026"`) | Target period |
  | `format` | String | Optional (Default: `"pdf"`) | `"pdf"` or `"xlsx"` |
* **Response Body (`202 Accepted`):**
```json
{
  "success": true,
  "data": {
    "jobId": "job-902",
    "status": "queued",
    "type": "annual_consolidated",
    "period": "2026",
    "format": "pdf",
    "message": "Report queued for generation"
  },
  "meta": {
    "asOf": "2026-11-14T02:30:00.000+05:30",
    "cached": false
  }
}
```
* **Calculation & DB Logic:** Creates an entry in `report_jobs` with status `"queued"` and executes generation in-process asynchronously.

---

### 9.4 Poll Report Job Status (`GET /api/v1/founder/reports/jobs/:jobId`)
* **Why It Exists & What It Powers:** Polled by the frontend (every 2-3 seconds) while awaiting the completion of an asynchronous report generation request.
* **HTTP Method:** `GET`
* **Route:** `/api/v1/founder/reports/jobs/:jobId`
* **Authentication:** `Authorization: Bearer <accessToken>`
* **Path Parameters:**
  | Parameter | Type | Example | Description |
  | :--- | :--- | :--- | :--- |
  | `jobId` | String (UUID) | `"job-902"` | Background task ID |
* **Query Parameters:** None.
* **Request Body:** None.
* **Response Body (When Completed):**
```json
{
  "success": true,
  "data": {
    "jobId": "job-902",
    "status": "done",
    "type": "annual_consolidated",
    "period": "2026",
    "format": "pdf",
    "fileUrl": "/reports/annual_consolidated_2026.pdf",
    "error": null
  },
  "meta": {
    "asOf": "2026-11-14T02:30:00.000+05:30",
    "cached": false
  }
}
```
* **Field Dictionary:**
  | Field | Type | Description |
  | :--- | :--- | :--- |
  | `status` | String | Job state: `"queued"`, `"running"`, `"done"`, or `"failed"` |
  | `fileUrl` | String / null | Relative download link once `status === "done"` |
  | `error` | String / null | Failure description if `status === "failed"` |

---

### 9.5 Email Report Dispatch (`POST /api/v1/founder/reports/email`)
* **Why It Exists & What It Powers:** Powers the "Email to Board" button on the reports screen. Queues automated email dispatch of the generated report to designated founder and investor email inboxes.
* **HTTP Method:** `POST`
* **Route:** `/api/v1/founder/reports/email`
* **Authentication:** `Authorization: Bearer <accessToken>`
* **Request Body:**
```json
{
  "type": "monthly_board",
  "period": "2026-11",
  "format": "pdf",
  "recipients": ["founder@zippsalon.com", "investors@zippsalon.com"]
}
```
* **Response Body (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "queued": true,
    "type": "monthly_board",
    "period": "2026-11",
    "format": "pdf",
    "recipients": ["founder@zippsalon.com", "investors@zippsalon.com"],
    "message": "Report queued for dispatch to founders"
  },
  "meta": {
    "asOf": "2026-11-14T02:30:00.000+05:30",
    "cached": false
  }
}
```

---

# Module 10: Notifications & Background Alerts Engine

---

### 10.1 Get Notifications Feed (`GET /api/v1/notifications`)
* **Why It Exists & What It Powers:** Powers the top navigation bar bell icon dropdown and notification feed screen. Surfaces real-time alerts scoped to the logged-in user.
* **HTTP Method:** `GET`
* **Route:** `/api/v1/notifications`
* **Authentication:** `Authorization: Bearer <accessToken>` (Permission: `notifications.read`)
* **Query Parameters:**
  | Parameter | Type | Default | Description |
  | :--- | :--- | :--- | :--- |
  | `page` | Integer | `1` | Pagination page index |
  | `limit` | Integer | `20` | Items per page |
  | `unreadOnly` | Boolean | `false` | If `true`, returns unread items only |
* **Request Body:** None.
* **Response Body:**
```json
{
  "success": true,
  "data": [
    {
      "id": "notif-101",
      "type": "qc_waiting",
      "title": "QC Waiting > 48 Hours",
      "subtitle": "Enrich Salon Saket has been waiting in QC for 3.2 days",
      "read": false,
      "createdAt": "2026-11-14T01:15:00.000+05:30"
    },
    {
      "id": "notif-102",
      "type": "churn_risk",
      "title": "Salon Churn Risk Alert",
      "subtitle": "Looks Salon CP health score dipped below 55 (Score: 42.5)",
      "read": false,
      "createdAt": "2026-11-14T00:30:00.000+05:30"
    }
  ],
  "meta": {
    "unreadCount": 2,
    "total": 14
  }
}
```

---

### 10.2 Mark All Notifications Read (`PUT /api/v1/notifications/read-all`)
* **Why It Exists & What It Powers:** Powers the "Mark all as read" link in the bell popover.
* **HTTP Method:** `PUT`
* **Route:** `/api/v1/notifications/read-all`
* **Authentication:** `Authorization: Bearer <accessToken>`
* **Request Body:** None.
* **Response Body (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "updatedCount": 2
  },
  "meta": {}
}
```

---

### 10.3 Mark Single Notification Read (`PUT /api/v1/notifications/:id/read`)
* **Why It Exists & What It Powers:** Triggered when the founder clicks an individual notification item.
* **HTTP Method:** `PUT`
* **Route:** `/api/v1/notifications/:id/read`
* **Path Parameters:** `id` (Notification UUID).
* **Request Body:** None.
* **Response Body (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "id": "notif-101",
    "read": true
  },
  "meta": {}
}
```

---

### 10.4 Dismiss / Delete Notification (`DELETE /api/v1/notifications/:id`)
* **Why It Exists & What It Powers:** Powers the "×" dismiss icon on each notification item.
* **HTTP Method:** `DELETE`
* **Route:** `/api/v1/notifications/:id`
* **Path Parameters:** `id` (Notification UUID).
* **Response Body (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "id": "notif-101",
    "deleted": true
  },
  "meta": {}
}
```

---

### 10.5 Background 15-Minute Operational Alerts Engine (Cron Job)
* **What It Does:** Runs automatically on the backend server every 15 minutes (`*/15 * * * *`) in IST.
* **Detection Rules:**
  1. **QC Waiting Breaches:** Scans `salons` where `onboardingStage = 'QC_PENDING'` and `daysInStage > 2`. Creates alert and founder notification.
  2. **Churn Risk Detection:** Scans latest `health_scores` where `score < 55`. Creates alert and founder notification.
  3. **Expiring Subscriptions:** Scans active subscriptions where `renewsAt` is within the next 7 days without auto-renew.
  4. **Payment Failures:** Scans overdue invoices where `dueDate < now() - 15 days`.


---


# Module 11: Quick Actions

---

### 11.1 Get Quick Actions Registry (`GET /api/v1/founder/quick-actions`)
* **Why It Exists & What It Powers:** Powers the **Quick Actions** floating launcher or top header action buttons ("+ Add Salon", "Schedule Meeting", "Create Invoice", "Generate Report", etc.). Dynamically tells the frontend which actions are available and enabled.
* **HTTP Method:** `GET`
* **Route:** `/api/v1/founder/quick-actions`
* **Authentication:** `Authorization: Bearer <accessToken>` (Role: `FOUNDER`)
* **Path Parameters:** None.
* **Query Parameters:** None.
* **Request Body:** None.
* **Response Body:**
```json
{
  "success": true,
  "data": [
    {
      "key": "add_salon",
      "label": "Add Salon",
      "description": "Register a new salon partner directly into onboarding pipeline",
      "enabled": true,
      "endpoint": "/api/v1/salons",
      "method": "POST"
    },
    {
      "key": "schedule_meeting",
      "label": "Schedule Meeting",
      "description": "Create an investor review, salon visit, or strategic deadline",
      "enabled": true,
      "endpoint": "/api/v1/founder/calendar",
      "method": "POST"
    },
    {
      "key": "approve_qc",
      "label": "Approve QC",
      "description": "Validate salon documents and approve for Go Live",
      "enabled": true,
      "endpoint": "/api/v1/founder/acquisition/salons/:id/qc",
      "method": "PUT"
    },
    {
      "key": "generate_report",
      "label": "Generate Report",
      "description": "Trigger on-demand PDF / Excel financial and board reports",
      "enabled": true,
      "endpoint": "/api/v1/founder/reports/generate",
      "method": "POST"
    },
    {
      "key": "create_invoice",
      "label": "Create Invoice",
      "description": "Issue a new GST-compliant SaaS subscription invoice",
      "enabled": true,
      "endpoint": "/api/v1/founder/finance/invoices",
      "method": "POST"
    },
    {
      "key": "launch_feature",
      "label": "Launch New Feature",
      "description": "Control gradual feature rollout percentage and audience",
      "enabled": true,
      "endpoint": "/api/v1/founder/product/launches",
      "method": "POST"
    },
    {
      "key": "send_whatsapp",
      "label": "Send WhatsApp Campaign",
      "description": "Automated broadcast marketing messaging to salon networks",
      "enabled": false,
      "endpoint": "/api/v1/campaigns/whatsapp",
      "method": "POST"
    }
  ],
  "meta": {
    "asOf": "2026-11-14T02:30:00.000+05:30",
    "cached": false
  }
}
```
* **Frontend Handling:** Note that `send_whatsapp` has `enabled: false`. The frontend should render it in a disabled/grayed-out state with a "Coming Soon" badge.

---

### 11.2 Add Salon Quick Action (`POST /api/v1/salons` & `POST /api/v1/founder/salons`)
* **Why It Exists & What It Powers:** Powers the **"Add Salon"** modal. Directly registers a newly acquired salon franchise into the system and places it into the `WAITING` onboarding pipeline stage.
* **HTTP Method:** `POST`
* **Route:** `/api/v1/salons` (or `/api/v1/founder/salons`)
* **Authentication:** `Authorization: Bearer <accessToken>` (Role: `FOUNDER` or `ADMIN`)
* **Request Body:**
```json
{
  "name": "Affinity Salon South Ex",
  "owner": "Rajesh Kapoor",
  "mobile": "9811122233",
  "email": "rajesh@affinitysalon.in",
  "city": "Delhi NCR",
  "address": "F-24, South Extension Part 1, New Delhi",
  "gst": "07AAAAA0000A1Z5",
  "plan": "enterprise",
  "ownerExecId": "usr-01"
}
```
* **Request Body Fields:**
  | Field | Type | Required | Description |
  | :--- | :--- | :--- | :--- |
  | `name` | String | Yes | Commercial salon branch name |
  | `owner` | String | Yes | Primary salon owner / franchisee name |
  | `mobile` | String | Yes | 10-digit mobile number |
  | `city` | String | Yes | Operational city |
  | `email` | String | Optional | Owner email |
  | `address` | String | Optional | Physical street address |
  | `gst` | String | Optional | 15-character GST identification number |
  | `plan` | String | Optional (Default: `"growth"`) | SaaS tier (`"starter"`, `"growth"`, `"enterprise"`) |
  | `ownerExecId` | String (UUID) | Optional | Assigned sales/onboarding executive user ID |
* **Response Body (`201 Created`):**
```json
{
  "success": true,
  "data": {
    "id": "s-305",
    "name": "Affinity Salon South Ex",
    "owner": "Rajesh Kapoor",
    "mobile": "9811122233",
    "email": "rajesh@affinitysalon.in",
    "city": "Delhi NCR",
    "address": "F-24, South Extension Part 1, New Delhi",
    "gst": "07AAAAA0000A1Z5",
    "plan": "enterprise",
    "onboardingStage": "WAITING",
    "daysInStage": 0,
    "ownerExecId": "usr-01",
    "createdAt": "2026-11-14T02:30:00.000+05:30"
  },
  "meta": {
    "asOf": "2026-11-14T02:30:00.000+05:30",
    "cached": false
  }
}
```
* **Calculation & DB Logic:** Validates required fields (`name`, `owner`, `mobile`, `city`). Creates salon row with `onboardingStage: "WAITING"` and `daysInStage: 0`. Automatically writes an initial entry into `salon_stage_logs` for cycle-time tracking.

---

### 11.4 Feature Flag Rollout Quick Action (`POST /api/v1/founder/product/launches`)
* **Why It Exists & What It Powers:** Powers the **"Feature Rollout"** control slider in Product Tech settings. Allows founders to deploy canary releases or gradually roll out features (e.g. 10% to beta salons, then 50%, then 100%).
* **HTTP Method:** `POST`
* **Route:** `/api/v1/founder/product/launches`
* **Authentication:** `Authorization: Bearer <accessToken>` (Role: `FOUNDER`)
* **Request Body:**
```json
{
  "featureKey": "smart_slot_booking_v2",
  "rolloutPct": 25,
  "audience": "delhi_beta_salons",
  "notes": "Gradual rollout of AI smart time-slot scheduling algorithm"
}
```
* **Response Body (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "id": "flag-401",
    "featureKey": "smart_slot_booking_v2",
    "rolloutPct": 25,
    "audience": "delhi_beta_salons",
    "notes": "Gradual rollout of AI smart time-slot scheduling algorithm",
    "isEnabled": true,
    "updatedAt": "2026-11-14T02:30:00.000+05:30"
  },
  "meta": {
    "asOf": "2026-11-14T02:30:00.000+05:30",
    "cached": false
  }
}
```

---

# Module 13: Global Search (⌘K)

---

### 13.1 Global Search Command (`GET /api/v1/search`)
* **Why It Exists & What It Powers:** Powers the global quick-find search modal triggered by clicking the top search bar or pressing keyboard shortcut **⌘K** (Mac) or **Ctrl+K** (Windows/Linux). Performs unified multi-entity matching across Salons, Invoices, Support Tickets, Executives, and Leads in a single debounced query.
* **HTTP Method:** `GET`
* **Route:** `/api/v1/search` (also aliased at `/api/search`)
* **Authentication:** `Authorization: Bearer <accessToken>` (Permission: `search.use`)
* **Path Parameters:** None.
* **Query Parameters:**
  | Parameter | Type | Default | Allowed Values | Description |
  | :--- | :--- | :--- | :--- | :--- |
  | `q` | String | Required | $\ge 2$ characters | Search keywords (e.g. `"enrich"`, `"INV-2026"`, `"Vikram"`) |
  | `types` | String | `"leads,salons,executives,invoices,tickets"` | Comma-separated entity types | Target entities to scan |
  | `limit` | Integer | `5` | `1` to `10` | Maximum results returned per entity group |
* **Request Body:** None.
* **Response Body:**
```json
{
  "success": true,
  "data": {
    "salons": [
      {
        "type": "salon",
        "id": "s-101",
        "title": "Enrich Salon Saket",
        "subtitle": "Delhi NCR · Vikram Malhotra",
        "link": "/acquisition/salons/s-101"
      }
    ],
    "invoices": [
      {
        "type": "invoice",
        "id": "inv-501",
        "title": "INV-2026-0042",
        "subtitle": "₹82600 · Enrich Salon Saket · pending",
        "link": "/finance/invoices/inv-501"
      }
    ],
    "tickets": [
      {
        "type": "ticket",
        "id": "t-301",
        "title": "POS Terminal Barcode Scanner Sync Failure",
        "subtitle": "Enrich Salon Saket · HIGH · OPEN",
        "link": "/cs/tickets/t-301"
      }
    ],
    "executives": [
      {
        "type": "executive",
        "id": "usr-01",
        "title": "Vikram Malhotra",
        "subtitle": "sales executive",
        "link": "/settings/team/usr-01",
        "role": "SALES_EXECUTIVE"
      }
    ]
  },
  "meta": {
    "q": "enrich",
    "types": ["salons", "invoices", "tickets", "executives"],
    "limit": 5,
    "total": 4
  }
}
```
* **Field Dictionary:**
  | Field | Type | Description |
  | :--- | :--- | :--- |
  | `data.<entity>[].type` | String | Entity name (`"salon"`, `"invoice"`, `"ticket"`, `"executive"`, `"lead"`) |
  | `data.<entity>[].id` | String | Primary resource ID |
  | `data.<entity>[].title` | String | Main bold text in the search popover |
  | `data.<entity>[].subtitle` | String | Secondary metadata row separated by middle-dots (`·`) |
  | `data.<entity>[].link` | String | Target internal router path to navigate upon selection |
  | `meta.total` | Integer | Combined count of results matched across all queried groups |
* **Frontend UI Implementation Guide:**
  1. Debounce user keystrokes by **250ms**.
  2. Do not fire request if `q.trim().length < 2`.
  3. Render search results grouped by category headers (`SALONS`, `INVOICES`, `TICKETS`, `TEAM`).
  4. Allow arrow keys (Up / Down) to navigate results and `Enter` to navigate to `link`.


---


# 14. Exhaustive Calculation Formulas & Logic Deep-Dive

This section provides complete mathematical and database query transparency so that full-stack developers, backend engineers, and interns can verify or recreate all calculations.

---

### 14.1 Revenue & Lines of Business
Company gross revenue is the sum of four distinct business lines captured in `revenue_events`:
$$\text{Total Revenue} = \text{Subscriptions} + \text{Marketplace Commission} + \text{Payment Gateway Surcharges} + \text{Consumer App Fees}$$
* **Subscriptions (`subscription`):** B2B SaaS recurring license fees paid by salons for POS, appointment scheduling, and CRM software.
* **Marketplace (`marketplace`):** Commission take-rate earned on beauty products and inventory ordered through the B2B marketplace.
* **Gateway (`gateway`):** Payment processing fee share ($1.5\% - 2.0\%$) collected on customer UPI/Card transactions processed through salon POS terminals.
* **App (`app`):** Consumer convenience fees collected when end-customers book appointments directly through the ZippSalon consumer mobile app.

---

### 14.2 MRR (Monthly Recurring Revenue) & ARR
Normalized recurring software revenue from all currently active salon subscriptions:
$$\text{MRR} = \sum_{s \in \text{Active Subscriptions}} \begin{cases} \text{amount} & \text{if interval} = \text{MONTHLY} \\ \frac{\text{amount}}{12} & \text{if interval} = \text{ANNUAL} \end{cases}$$

$$\text{ARR} = \text{MRR} \times 12$$

---

### 14.3 Monthly Burn Rate & Cash Runway
To prevent artificial monthly swings caused by one-off annual vendor payments, **Monthly Burn Rate** is strictly defined as the **3-month trailing average of net cash outflow**:
$$\text{Net Outflow}_m = \max(0, \text{Monthly Operating Outflows}_m - \text{Cash Inflows Collected}_m)$$
$$\text{Burn Rate} = \frac{\sum_{m=1}^{3} \text{Net Outflow}_m}{3}$$

**Cash Runway (in Months):**
$$\text{Runway (Months)} = \begin{cases} \text{"Not applicable"} & \text{if Burn Rate} = 0 \text{ (company is cash-flow positive)} \\ \frac{\text{Cash in Bank}}{\text{Burn Rate}} & \text{if Burn Rate} > 0 \end{cases}$$
* `Cash in Bank`: Most recent ending cash balance recorded in `cash_ledger`.

---

### 14.4 Active vs. Inactive Salons (The 30-Day Rule)
* **Active Salon:** A live salon (`onboardingStage = 'GO_LIVE'`) that has recorded **at least 1 completed booking/appointment within the last 30 calendar days**.
* **Inactive Salon:** A live salon that has recorded **0 bookings within the last 30 calendar days**. Indicates severe disengagement or operational churn risk.

---

### 14.5 Trial Conversion Rate & Customer Retention
* **Trial Conversion Rate:**
  $$\text{Conversion Rate (\%)} = \frac{\text{Salons converted to paid subscription in range}}{\text{Total trial periods ending in range}} \times 100$$
* **Customer Retention:**
  $$\text{Retention (\%)} = \frac{\text{Salons active at start of month that remain active at end of month}}{\text{Salons active at start of month}} \times 100$$

---

### 14.6 Monotonic Cumulative Sales Funnel Cohort Math
To ensure that sales figures remain mathematically valid and never produce inverted metrics (e.g. Demos Scheduled showing higher counts than Total Leads):
1. **Cohort Isolation:** Only leads created within the selected date window (`createdAt >= start AND createdAt < end`) are evaluated.
2. **Cumulative Stage Progression:** A lead counts toward a stage if it is **currently at or has ever passed through that milestone** (recorded in `LeadTimeline`).
3. **Running Min Clamp:**
   $$\text{Qualified} = \min(\text{Leads}, \text{rawQualified})$$
   $$\text{Demo} = \min(\text{Qualified}, \text{rawDemo})$$
   $$\text{Negotiation} = \min(\text{Demo}, \text{rawNegotiation})$$
   $$\text{Won} = \min(\text{Negotiation}, \text{rawWon})$$
   This guarantees that $Leads \ge Qualified \ge Demo \ge Negotiation \ge Won$.

---

### 14.7 5-Factor Composite Salon Health Score Formula
A nightly background job (`00:30 IST`) calculates a composite Health Score from $0.0$ to $100.0$ for every live salon:
$$\text{Health Score} = 0.35 \cdot S_{\text{booking}} + 0.25 \cdot S_{\text{feature}} + 0.20 \cdot S_{\text{support}} + 0.10 \cdot S_{\text{nps}} + 0.10 \cdot S_{\text{payment}}$$

| Factor | Weight | Scoring Algorithm |
| :--- | :--- | :--- |
| **Booking Velocity ($S_{\text{booking}}$)** | $35\%$ | $\min\left(100, \frac{\text{Bookings in last 30d}}{\text{Bookings in prev 30d}} \times 100\right)$. If previous 30d was 0, scores 100 if last 30d $>0$, else 0. |
| **Feature Adoption ($S_{\text{feature}}$)** | $25\%$ | Percentage of active calendar days in the last 30 days with $\ge 1$ booking: $\frac{\text{Active Days}}{30} \times 100$. |
| **Support Health ($S_{\text{support}}$)** | $20\%$ | Starts at 100; penalizes 20 points per open critical ticket and 30 points per escalation: $\max(0, 100 - 20 \times \text{Critical} - 30 \times \text{Escalations})$. |
| **Customer NPS ($S_{\text{nps}}$)** | $10\%$ | Normalized satisfaction score: $\text{NPS Rating (0–10)} \times 10$. Defaults to 50 if no survey submitted yet. |
| **Payment Discipline ($S_{\text{payment}}$)** | $10\%$ | Scores 100 if all invoices are paid on time. Drops linearly to 0 as an unpaid invoice reaches 15+ days overdue. |

* **Alert Trigger:** Any salon scoring $< 55.0$ is automatically classified as a **Churn Risk** and routed to the Customer Success outreach queue.

---

### 14.8 Runway Scenarios Forward Projection Math
Forward simulation projecting bank balance month-by-month for 12 months:
$$C_m = C_{m-1} + \text{Revenue}_m - \text{Expenses}_m$$
* **Base Case:** Multipliers $= (1.0, 1.0)$. Organic revenue compounding at $+2\%$ month-over-month; expenses run at current historical 3-month trailing average run-rate.
* **Best Case:** Multipliers $= (1.15, 1.00)$. Revenue grows $+15\%$ above base case due to strong sales acceleration; expenses held flat.
* **Worst Case:** Multipliers $= (0.90, 1.10)$. Revenue faces $-10\%$ headwinds; expenses increase $+10\%$ due to server scale and unexpected hiring.

---

### 14.9 Stage SLA Thresholds & Breach Detection
Defined in `backend/src/config/founder.config.js`:
| Stage Key | Label | SLA Target | Delay Threshold |
| :--- | :--- | :--- | :--- |
| `WAITING` | Waiting for Lead Assignment | 2 Calendar Days | `daysInStage > 2` |
| `KYC_PENDING` | KYC Document Verification | 3 Calendar Days | `daysInStage > 3` |
| `AGREEMENT_PENDING` | Master Service Agreement Sign | 4 Calendar Days | `daysInStage > 4` |
| `QC_PENDING` | Hardware & Menu Quality Check | 2 Calendar Days | `daysInStage > 2` |
| `GO_LIVE` | POS Go-Live Training & Launch | 2 Calendar Days | `daysInStage > 2` |

$$\text{Pipeline Status} = \begin{cases} \text{"delayed"} & \text{if } \text{daysInStage} > \text{STAGE\_SLA}[\text{stage}] \\ \text{"on\_track"} & \text{otherwise} \end{cases}$$

---

# 15. Frontend State Management & Best Practices

1. **Initial Screen Paint:**  
   Call `GET /api/v1/founder/dashboard/summary?range=today` first. Render the entire screen from this single response. Do not fire separate calls on initial load.
2. **Date Range Filter Changes:**  
   When the founder clicks range toggle pills (`Today` | `7D` | `30D` | `QTD`), re-fetch only:
   - `/api/v1/founder/dashboard/kpis?range=...`
   - `/api/v1/founder/dashboard/revenue-mix?range=...`
   - `/api/v1/founder/dashboard/funnel?range=...`  
   Keep the cached values for point-in-time widgets (MRR trend, runway projection, growth lines).
3. **Lazy-Load Secondary Views:**  
   When the user navigates into tabs like **Sales**, **Finance**, **Acquisition**, or **Customer Success**, fetch that tab's data on-demand.
4. **Refreshing Live Data:**  
   When the user clicks the "Refresh" button in the header, pass `?refresh=true` on the query string to bypass server-side caching.
5. **Debounce Global Search:**  
   Debounce the ⌘K input by `250ms` and only fire the request when the input length is $\ge 2$ characters.

---

*This document is the complete, fully implemented REST API contract for the ZippSalon Founder Command Center. All endpoints, parameter rules, and calculations described above are active and verified by the test suite.*
