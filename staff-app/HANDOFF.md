# ZippSalon Partner App — Staff and Owner Handoff

Prepared: **10 December 2026, India time (IST)**  
Scope: the work from 9–10 December, the current Staff implementation, and everything needed to take over the Owner/Partner side and maintain both roles.

## 1. Read this first

This is one Expo app intended for two experiences: **Salon Owner** and **Staff**. The Staff experience has five implemented, API-connected tabs. The Owner experience has a login selector, but **no signed-in navigator or business screens yet**.

The Staff work is implemented in the local workspace, with 30 passing automated tests. It is **not a declaration that every operation works on a real device against the latest backend**. Backend permissions changed again on 10 December, and authenticated end-to-end testing is still needed.

The most important takeover facts are:

1. Copy or commit the actual working files. Most frontend implementation is untracked; cloning its current initial commit will not recover this work.
2. Use the HTML prototype for design and workflow reference. Its fake accounts, calculated values, local storage, and endpoint logs are not the backend contract.
3. Preserve the feature-local structure: each Staff module owns its screen, API, context, components, and helpers.
4. Display backend-supported information only. Preserve real numeric zeroes; do not invent missing amounts, charts, social statistics, or payout promises.
5. Yesterday's `menu_disabled` diagnosis is historical. The latest backend commit changes that authorization logic. Retest before treating the old explanation as the current cause.
6. Notifications currently come from backend-generated examples stored in memory. The frontend is API-connected, but this is not a production notification system.
7. Local data has already been seeded safely. Do not reset it or run another seed merely because a screen looks empty.

### Evidence labels used here

| Label | Meaning |
| --- | --- |
| Current source | Checked directly in these working copies on 10 December. |
| Current check | A command, HTTP read, or read-only database query was run for this handoff. |
| Historical result | Recorded in the earlier implementation sessions or supplied terminal transcript; not necessarily today's runtime state. |
| Pending verification | Implemented or inferred from source, but not verified through a current authenticated device workflow. |

No application code, database records, permissions, or subscriptions were changed while preparing this handoff. Only this document was added. No push, pull, deployment, or seed was performed.

### Quick navigation

| Orientation and implementation | Takeover and next work |
| --- | --- |
| [Project locations, references, Git state](#2-project-locations-references-and-git-state) | [Historical blockers and today's changes](#8-yesterdays-blockers-and-what-changed-today) |
| [Recent work summary](#3-work-completed-across-the-recent-sessions) | [Database and fixtures](#9-local-database-and-safe-development-fixtures) |
| [Stack, folders, auth flow](#4-stack-and-architecture) | [Frontend/backend backlog](#10-open-issues-and-pending-work) |
| [Staff module behavior](#5-staff-modules-what-exists-and-how-it-works) | [Owner roadmap](#11-owner--partner-implementation-roadmap) |
| [Exact mobile API inventory](#6-exact-api-inventory-used-by-the-mobile-app) | [Setup and run](#12-setup-and-run-instructions) |
| [Backend files and data flows](#7-backend-structure-and-the-important-data-flows) | [Verification record](#13-verification-record-and-its-limits) |
| [Debugging and maintenance](#15-practical-debugging-guide-and-maintenance-rules) | [Manual acceptance checklist](#14-manual-acceptance-checklist-for-the-coworker) |
| [Final transfer checklist](#16-final-transfer-checklist) | |

## 2. Project locations, references, and Git state

### Working copies

| Item | Location |
| --- | --- |
| Current mobile app | `D:\inven8\zipp partner app main\partner-app` |
| Shared backend | `D:\inven8\zipp app backend\Zippsalon` |
| Design/interaction prototype | `D:\inven8\zipp partner app main\ZippSalon Partner App.html` |
| Earlier structure brief | `D:\inven8\zipp partner app main\handoff.md` |
| This handoff | `partner-app/HANDOFF.md` |

In the rest of this document, **F:** means a path relative to the mobile app root, and **B:** means a path relative to the backend root. These are labels, not Windows drive letters.

The backend also contains a nested `node js/` copy. The current server, commands, source references, and package files in this handoff refer to the **top-level `Zippsalon` project**, not that nested copy.

The earlier standalone Staff experiment under `D:\inven8\native-demo` is not this app. Do not copy its Expo Router, local fixture data, or no-login assumptions into the current working app.

### Git snapshot before adding this document

| Repository | Branch / HEAD | Working changes |
| --- | --- | --- |
| Frontend | `master`, `c0b0e7d` — Initial commit | Modified `App.js`, `app.json`, `package.json`, `package-lock.json`; untracked `src/`, `tests/`, `.env`. No remote was listed by `git remote -v`. |
| Backend | `main`, `bb82157` — nearby new updated api | Modified `package.json`, `package-lock.json`; untracked `scripts/seed-partner-staff-modules.ts`. |

Backend origin: `https://github.com/navedahamad-zippsalon/Zippsalon.git`.

The backend package change currently adds `tsx` to devDependencies. Preserve the matching lockfile. The safe local Staff seed is also untracked and must be explicitly included in the transfer.

**Transfer contents:** frontend source/tests/assets/configuration/lockfile/this document; backend working copy or the correct commit plus local package changes and seed; the HTML prototype and earlier brief; access to the intended development database or an agreed database export; and any required uploaded media under the backend's `public/uploads/` directory. Transfer environment configuration and credentials separately through the team's private channel. A code checkout does not copy PostgreSQL data or local uploaded files.

The frontend `.gitignore` currently ignores `.env*.local`, but **does not ignore plain `.env`**. Its current `.env` is untracked. Review this before staging the project; public Expo variables must not contain secrets.

### Reference hierarchy

1. **Current backend routes, validators, and services** define real API behavior.
2. **Current frontend source** shows what is actually wired today.
3. **HTML prototype** defines visual direction and desired interactions.
4. **Earlier `handoff.md`** explains the initial structural intention; it is not a current completion report.

The earlier brief references `ZippSalon-Consumer-App/zippSalon-app/` as a structural reference: app entry points, navigation, auth, shared Axios client, secure token storage, feature grouping. That reference app was not re-audited for this handoff. TanStack Query was mentioned in the brief, but the current Partner app uses React Context and does not declare TanStack Query.

The current app uses **React Navigation 7**. `AGENTS.md` contains a conflicting generic instruction to use Expo Router, whereas the earlier project brief calls for React Navigation. Preserve the actual implementation when taking over; resolve the documentation inconsistency explicitly before any navigation migration.

### What the prototype contains

The single HTML file has `CONFIG.DEMO_MODE = true`, mock data, local browser state, and a candidate API base of `https://api.zippsalon.com`. That URL was not verified as the deployment target in this handoff.

| Prototype role | Screens / workflows |
| --- | --- |
| Owner | Home; Team and attendance; staff detail/performance/schedule; bookings; central new-booking action; add staff; Clients and client detail; Earnings/reports; owner menu. |
| Staff | Home; Schedule; Earnings; Portfolio; Profile; attendance/reviews; availability and service actions. |

Prototype owner/staff synchronization is a browser demonstration. It does not prove mobile realtime integration. Prototype `apiLog()` entries are reference annotations, not successful HTTP requests. Prototype credentials are not real backend login credentials.

Some prototype paths intentionally differ from the implementation. For example, the current Staff Home uses `/staff/dashboard` and `/staff/schedule`; it does not use the prototype's `/staff/me/dashboard` and `/staff/me/appointments` for those sections.

## 3. Work completed across the recent sessions

This is a workstream summary, not an exact per-file commit chronology: the frontend changes have not been committed into individual milestones.

| Workstream | What was done | Current result |
| --- | --- | --- |
| App foundation and authentication | Expo app, shared Axios client, SecureStore token helpers, Owner/Staff selection, password login, role validation, Staff tabs. | Staff navigation is connected; Owner navigation remains pending. |
| Staff Home | Built the prototype-inspired cards, reorganized Home-only files inside `home/`, then connected real profile/dashboard/schedule/earnings/notification APIs and actions. | UI and API wiring implemented; current authenticated action retest pending. |
| Staff Schedule | Added date selection, timeline, status filters, booking details, slot switches, assigned service start/completion, and request guards. | Implemented in the current tree and covered by mocked regression tests. |
| Staff Earnings | Added backend-backed period summaries, recorded commission/revenue, paid/pending commission, transaction list/details. | Unsupported financial fields were omitted. |
| Empty-data diagnosis | Checked the actual staff account, booking dates, working schedule, and commission tables. | Empty screens were traced to historical-only bookings and missing configuration/ledger rows. |
| Local fixtures | Added a restricted, additive, idempotent seed after approval. | Existing data preserved; current read-only check confirms the fixtures still exist. |
| Staff Portfolio | Added paginated posts, image selection/upload, publish, caption edit, archive/delete, and retry handling. | Frontend implemented; latest backend permissions and real-device media flow need retesting. |
| Access-blocker diagnosis | Investigated Home/Schedule service actions and Portfolio failures. | Earlier cause was STAFF menu allow-list restrictions despite enabled features. Latest backend changes revise that behavior. |
| Staff Profile | Replaced the placeholder with personal/work data, editing, reviews, attendance, bank/UPI/QR, and logout. | Implemented and included in the current 30-test regression suite. |
| Backend updates on 10 December | Shared backend was pulled forward; migrations/client generation were run in the supplied transcript; latest source includes slots/realtime and authorization changes. | Current checkout is newer than the transcript's `8a7d4d9` checkpoint. |

## 4. Stack and architecture

### Current declared versions and tools

| Frontend | Version / approach |
| --- | --- |
| Language | JavaScript / JSX |
| Expo | `~58.1.1` |
| React / React Native | `19.3.0` / `0.88.1` |
| Navigation | `@react-navigation/native` and `bottom-tabs`, major 7 |
| HTTP | Axios `^1.22.0`, one shared client |
| State | App auth context plus one feature context per Staff module |
| Styling | React Native `StyleSheet`, shared and feature-local tokens |
| Token persistence | `expo-secure-store ~58.0.3` |
| Photo selection | `expo-image-picker ~58.0.10` |
| Other UI dependencies | Safe area context, screens, SVG, Expo status bar |
| Tests | Node test runner, Babel transformation, mocked React/API/native dependencies |

Backend: Node.js, TypeScript, Express 5, Prisma 6.19, PostgreSQL; JWT authentication; Zod validation; Socket.IO slot events; optional Redis integration; Multer/local disk feed uploads. The current machine reports Node `v24.20.0`; this is the observed machine version, not an established project-wide minimum.

### Frontend folder map

```text
partner-app/
  index.js                      Expo registration
  App.js                        Providers and signed-in role switch
  app.json                      App metadata and native plugin configuration
  package.json / package-lock.json
  AGENTS.md
  assets/
  src/
    api/
      client.js                 API base URL, timeout, bearer-token attachment
      auth.js                   Password login
      tokenStore.js             Save/read/delete access token
    hooks/useAuth.js            AuthProvider, completeSignIn, signOut
    navigation/
      StaffTabNavigator.js      Home / Schedule / Earnings / Portfolio / Profile
    components/                 AppButton, AppIcon, RequestFeedback, StatusBadge
    theme/staffTheme.js         Shared Staff design tokens
    utils/
      staffFormat.js            Shared display formatting
      staffSchedule.js          Schedule normalization/status/action/date helpers
    screens/
      auth/LoginScreen.js
      staff/
        home/
          StaffHomeScreen.js
          api/homeApi.js
          context/StaffHomeContext.js
          components/
          utils/homeAdapters.js, format.js
          homeTheme.js
        schedule/
          StaffScheduleScreen.js
          api/scheduleApi.js
          context/StaffScheduleContext.js
          components/
          utils/dateHelpers.js, timelineHelpers.js
          scheduleTheme.js
        earnings/
          StaffEarningsScreen.js
          api/earningsApi.js
          context/StaffEarningsContext.js
          components/
          utils/earningsHelpers.js
        portfolio/
          StaffPortfolioScreen.js
          api/portfolioApi.js
          context/StaffPortfolioContext.js
          components/
          utils/portfolioHelpers.js
        profile/
          StaffProfileScreen.js
          api/profileApi.js
          context/StaffProfileContext.js
          components/           Includes ProfileUi.js and feature modals/forms
          utils/profileHelpers.js
        TabPlaceHolder.js       Leftover placeholder; not a registered Staff tab
  tests/
    staff-modules.test.cjs
    staff-ui.test.cjs
    staff-portfolio.test.cjs
    staff-profile.test.cjs
```

There is no Owner feature folder, RootNavigator, OwnerTabNavigator, query client, or global feature-data cache yet. Those names in the earlier brief were proposed structure, not completed files.

### Responsibility boundaries

| Layer | Responsibility |
| --- | --- |
| Screen | Arranges the page; owns small presentation state such as the open modal; refreshes on focus/foreground. |
| Feature context | Holds loaded data, errors, loading flags, action locks, stale-request checks, and mutation/refresh sequencing. |
| Feature API | Specifies endpoint, method, query/body, and response-envelope checks. |
| Helpers/adapters | Convert backend fields into display data; validate input; preserve missing values. |
| Shared Axios client | Uses the configured API base, sets a 15-second default timeout, attaches the saved access token. |
| Backend route/middleware | Authenticates, authorizes, and validates the request. |
| Controller | Reads request values, calls the service, returns the response envelope. |
| Service | Applies business rules and accesses Prisma/database or other storage. |

Do not move Home-only or Profile-only code into global folders. Extract a shared component/helper only when multiple modules actually use the same behavior. Earnings, Portfolio, and Profile currently reuse the shared Staff theme; Home and Schedule have local theme files.

### Startup and login flow

```text
index.js
  -> App.js
  -> SafeAreaProvider
  -> AuthProvider
  -> NavigationContainer
  -> AppContent
     -> user exists AND activeRole is STAFF: StaffTabNavigator
     -> otherwise: LoginScreen

LoginScreen.handleSignIn
  -> auth.login(identifier, password)
  -> POST /auth/login
  -> check returned user.roles against selected experience
  -> completeSignIn(result, selectedRole)
  -> save result.token in SecureStore
  -> set activeRole and user
  -> AppContent renders Staff tabs
```

The UI calls the Owner experience `OWNER`, while the backend role required for it is `VENDOR`. Staff requires `STAFF`. Do not send `OWNER` as an invented backend role.

`user.salonId` currently supplies the `branchId` used by Home and Schedule. There is no branch picker. Several `/staff/me/*` services choose the first active staff membership, so multi-branch behavior must be designed and tested rather than assumed.

### Existing session limitations

- SecureStore saves the token, but `AuthProvider` starts with `user = null` and `activeRole = null` and does not restore a session at launch. Reopening the app returns to login even when a token remains stored.
- There is no token-refresh flow or central Axios response interceptor. Feature contexts react to HTTP 401 by calling `signOut()`.
- Logout deletes the local token and clears auth state. It does not call a backend token-revocation endpoint.
- Current backend password-login code signs a token with a seven-day lifetime. Recheck that policy when implementing restoration; do not assume a saved token is still valid.
- A successful Owner login can save a valid user/token while leaving the UI on LoginScreen, because only the Staff branch of `AppContent` exists.

## 5. Staff modules: what exists and how it works

### Home

Entry: **F:** `src/screens/staff/home/StaffHomeScreen.js`.

Implemented: staff header; salon/branch information; profile navigation; attendance check-in/out; availability switch; current/next appointment; start/complete service; today's service count, recorded commission, upcoming count, and rating; today's booking list; notification modal and mark-all-read; loading/error/retry/pull-to-refresh states.

`StaffHomeContext` loads profile, live dashboard, daily schedule, earnings, and notifications concurrently with `Promise.allSettled`. It normalizes each section independently. It cancels superseded reads and uses request/version guards so an older notification fetch cannot overwrite a later mark-read result.

Refresh happens on tab focus, app foreground, pull-to-refresh, after mutations, and when a one-minute date check notices a new day. This is not regular minute-by-minute server polling.

Service actions require a usable current-day response; starting requires a confirmed booking, attendance check-in, no checkout, and no other service in progress. Backend authorization remains decisive. Checkout is disabled when the backend reports that it is not allowed. Completing a service prompts for confirmation.

Home may retain prior same-day section data alongside an error after a failed refresh. The error is shown and relevant actions are disabled, but the old values can remain visible. This differs from Earnings/Profile clearing failed sections and is a frontend follow-up item.

The appointment tap currently opens a summary alert, while Schedule has the fuller detail modal. Some rejected Home action prerequisites return early without a detailed reason; improve this feedback when polishing the flow.

### Schedule

Entry: **F:** `src/screens/staff/schedule/StaffScheduleScreen.js`.

Implemented: date strip/navigation; daily summary; ordered timeline; All/Upcoming/In service/Completed filters; booked/open/blocked rows; enable/disable future unbooked slots; booking details; service start; service completion with optional notes up to 1,000 characters; refresh/errors/busy states.

`StaffScheduleContext` tracks selected date, schedule, filter, loading/error state, and the active write. It cancels superseded date loads, including rapid A → B → A navigation. It prevents using a response for a different selected date.

Slot toggling is allowed only for future, unbooked OPEN/BLOCKED rows when the shift has not checked out. Treat the server's `slotId` as opaque and URL-encode it; do not construct IDs from display times.

Starting is offered for today's confirmed booking after check-in and with no service already in progress. Completion requires backend status `CHECKED_IN`. A successful write clears/disables the stale schedule until a refresh completes; a refresh failure is reported as a saved change requiring refresh, not a failed save.

The one-minute timer updates the displayed current time. It does not subscribe to backend slot events. New bookings made by another user need focus/foreground/manual refresh until realtime integration is added.

### Earnings

Entry: **F:** `src/screens/staff/earnings/StaffEarningsScreen.js`.

Implemented: Today, Recent week, and This month summary selection; recorded commission; revenue represented by commission transactions; commission-record count; configured percentage when supplied; monthly paid/pending commission; recent transaction list and details.

Data comes from `/staff/me/earnings` and `/staff/me/commissions`. The two reads fail independently. Failed sections are cleared; a successful section remains usable. Requests are cancelled/ignored when superseded or unmounted.

Keep these meanings intact:

- `periods.*.services` counts **commission records**, not necessarily unique appointments or completed services. The UI deliberately says “Commission records.”
- `thisWeek` means today plus the previous seven days. It is labelled **Recent week**, not calendar week.
- Backend earnings return up to 50 recent transactions. The recent list is not filtered by the selected summary period and has no frontend pagination.
- Monthly paid/pending values are ledger status totals. They are not proof of a bank transfer initiated by this app.
- No net-payable calculation, deductions, salary advance, payout destination/date, invented chart, or withdrawal button was added.
- A real `0` is valid data; an absent numeric field is not converted into `0`.

### Portfolio

Entry: **F:** `src/screens/staff/portfolio/StaffPortfolioScreen.js`.

Implemented: own-post gallery with pages of 20; load-more and deduplication; post details/media; image selection; upload then publish; caption edit; archive; delete with confirmation; status/visibility and returned engagement counts; loading/error/retry states.

Publish flow:

```text
Choose photos in PortfolioComposer
  -> validatePhotos
  -> portfolio context publish
  -> POST /feed/media/upload with multipart media files
  -> receive media IDs
  -> POST /staff/me/posts with caption + mediaIds
  -> show confirmed post and refresh page 1
```

Photo constraints: 1–10 images; JPG, PNG, WEBP; maximum 10 MB each. The picker can convert formats, and upload filenames are normalized to match supported MIME types. Unsupported HEIC selections are rejected with guidance. Upload timeout is 120 seconds; ordinary requests retain the shared 15-second timeout.

Successful upload IDs are retained while the composer remains open if publishing fails, so retrying does not automatically upload the same images again. Writes are locked through the follow-up refresh. Existing confirmed deletion is retained if refresh fails.

New posts are explicitly `PUBLISHED` and `PUBLIC`. Editing currently changes the caption only. There is no media replacement, draft workflow, unarchive control, story composer, video upload UI, or comment-management flow.

Actual album permission behavior, large/multiple uploads, denied permissions, media playback/links, and upload/publish against the latest entitlement rules still need device/API verification. Server-side abandoned-media cleanup is not established by this frontend retry behavior.

### Profile

Entry: **F:** `src/screens/staff/profile/StaffProfileScreen.js`. Shared Profile UI primitives/styles are in `components/ProfileUi.js`.

Implemented:

- Identity, photo when supplied, designation/status, salon, rating/review count, actual post/like counts.
- Personal/work information: email, phone, gender, DOB, bio, experience, skills/specializations, schedule/breaks, commission rate, address when available.
- Edit first name, last name, gender, DOB through `/users/profile`.
- Reviews modal and attendance-history modal loaded independently when opened.
- Bank/UPI view, add/update, delete, and QR generation.
- Logout with the existing auth state/token flow.
- Per-section loading/error/retry; stale-read cancellation; duplicate-write protection; confirmed-save feedback independent of refresh failure.

Email and phone are display-only in this app. Designation, salary, commission settings, work schedule, skills, bio, and profile photo are not self-editable through the current Profile UI. Owner/manager editing belongs to separate management flows.

DOB validation rejects impossible and future dates. Blank DOB/gender values are omitted from the update payload; this UI does not provide an explicit “clear existing DOB/gender” action.

Bank details:

- Account holder and bank name are required; IFSC is validated/uppercased; account type is selected from SAVINGS/CURRENT/SALARY/OTHER.
- A new/replacement account number must contain 8–20 digits.
- The backend returns a masked account number. Leaving the replacement input blank preserves the saved number.
- Optional UPI ID is validated and lowercased. QR generation requires a saved UPI ID.
- QR responses must be PNG data URLs. QR creation is not payment execution or payout confirmation.
- Attendance timestamps are converted into `Date` objects before time formatting; invalid timestamps are omitted.

Hardcoded follower/following/view figures, leaderboard/rank, leave balances, and support tickets were deliberately excluded. Some such fields/routes exist in the backend but are placeholders rather than supported product data.

## 6. Exact API inventory used by the mobile app

All paths below are relative to the configured base URL, which already includes **`/api/v1`**. The shared client attaches `Authorization: Bearer <token>`. JSON is the default content type; the media upload overrides it with multipart form data.

Success responses usually have `{ success: true, message, data }`; `message` is not required by every wrapper. Feature wrappers check the envelope and expected shape. Bank GET explicitly permits `data: null`; bank DELETE accepts success without a data payload.

### Shared authentication

| Method | Path | Request / use |
| --- | --- | --- |
| POST | `/auth/login` | `{ identifier, password }`; identifier is trimmed. Expects `data.token`, `data.user`, and `user.roles`. |

`GET /auth/me`, `/auth/permissions`, and `/auth/menus` exist in backend source but are **not called by the current frontend auth flow**. They are relevant to session restoration and future role/permission-aware navigation.

### Home — `home/api/homeApi.js`

| Method | Path | Query/body |
| --- | --- | --- |
| GET | `/staff/me/profile` | None |
| GET | `/staff/dashboard` | Query: `branchId` |
| GET | `/staff/schedule` | Query: `date=YYYY-MM-DD`, `branchId` |
| GET | `/staff/me/earnings` | None |
| GET | `/staff/me/notifications` | None |
| PATCH | `/staff/me/notifications/read-all` | No body |
| POST | `/staff/attendance/check-in` | `{ branchId }` |
| POST | `/staff/attendance/check-out` | `{ branchId }` |
| PUT | `/staff/availability` | Query: `branchId`; body: `{ status }`, UI sends ACTIVE/INACTIVE |
| POST | `/staff/bookings/:bookingId/start-service` | `{}` |
| POST | `/staff/bookings/:bookingId/complete-service` | `{}` |

### Schedule — `schedule/api/scheduleApi.js`

| Method | Path | Query/body |
| --- | --- | --- |
| GET | `/staff/schedule` | Query: `date`, `branchId` |
| PATCH | `/staff/availability/slots/:slotId` | `{ isEnabled: boolean }`; encode the slot ID |
| POST | `/staff/bookings/:bookingId/start-service` | `{}` |
| POST | `/staff/bookings/:bookingId/complete-service` | `{ notes }`; optional completion notes |

### Earnings — `earnings/api/earningsApi.js`

| Method | Path | Use |
| --- | --- | --- |
| GET | `/staff/me/earnings` | Period summaries and recent transaction details |
| GET | `/staff/me/commissions` | Monthly paid/pending commission summary |

No period query is sent. The backend returns multiple periods, and the selected summary is chosen locally.

### Portfolio — `portfolio/api/portfolioApi.js`

| Method | Path | Query/body |
| --- | --- | --- |
| GET | `/staff/me/posts` | Query: `page`, `limit=20` |
| POST | `/feed/media/upload` | Multipart repeated field `media`; returns media records/IDs |
| POST | `/staff/me/posts` | `{ caption, mediaIds, status: "PUBLISHED", visibility: "PUBLIC" }` |
| PUT | `/staff/me/posts/:id` | `{ caption }` |
| PATCH | `/staff/me/posts/:id/archive` | `{}` |
| DELETE | `/staff/me/posts/:id` | No body |

### Profile — `profile/api/profileApi.js`

| Method | Path | Query/body |
| --- | --- | --- |
| GET | `/staff/me/profile` | None |
| PATCH | `/users/profile` | `firstName`, `lastName`, optional `gender`, optional `dob` |
| GET | `/staff/me/reviews` | None; expects `summary` and `reviews` |
| GET | `/staff/me/attendance` | None; expects an array |
| GET | `/staff/me/bank-details` | None; null means no saved record |
| PUT | `/staff/me/bank-details` | `accountHolderName`, `bankName`, `ifscCode`, `accountType`, optional replacement `accountNumber`, `branchName`, `upiId`, `upiName` |
| DELETE | `/staff/me/bank-details` | No body |
| POST | `/staff/me/bank-details/qr` | `{}` |

### Status and ID rules

| Backend booking status | Staff display |
| --- | --- |
| PENDING | Pending |
| CONFIRMED | Confirmed |
| CHECKED_IN | In service / normalized UI value IN_PROGRESS |
| DONE | Completed / normalized UI value COMPLETED |
| CANCELLED | Cancelled |
| NO_SHOW | No-show |

Do not send the prototype/UI labels `IN_PROGRESS` or `COMPLETED` as booking-status values. The Staff app uses dedicated service-action endpoints. Booking-service line items have their own status vocabulary, which includes `COMPLETED`.

Availability values are ACTIVE, INACTIVE, BUSY, OFFLINE. Attendance, booking status, employment status, and booking availability are separate concepts. Changing availability is not the same as clocking out or deactivating a staff account.

`User.id`, `SalonStaff.id`, and `StaffProfile.id` are different IDs. Bookings/attendance use the staff membership ID; commission configuration/transactions use the staff profile ID. Do not substitute the logged-in user ID for either.

## 7. Backend structure and the important data flows

### Where to look

| Backend path | Responsibility |
| --- | --- |
| `src/server.ts` | Loads environment, creates HTTP server, starts slot realtime/configuration refresh, listens on port 4000 by default. |
| `src/app.ts` | Express middleware, CORS, JSON parsing, static `/public` files, Swagger, `/api/v1` routing, errors, `/health`. |
| `src/routes/v1/index.ts` | Mounts auth, users, staff, bookings, customers, salons, services, dashboard, reports, feed, and other domains. |
| `src/modules/staff/staff.routes.ts` | Staff route registration and access/validation middleware. |
| `src/modules/staff/staff.controller.ts` | Staff HTTP handlers; delegates live operations and booking service actions. |
| `src/modules/staff/staff-live.service.ts` | Live attendance, availability, daily schedule/slots, slot blocks, dashboard. |
| `src/modules/staff/staff.service.ts` | Profile, earnings, commissions, reviews, posts, bank/UPI, notifications, support, managed staff operations. |
| `src/modules/staff/staff-onboarding.routes.ts` and `.service.ts` | Staff invitations and onboarding flows; not yet integrated in this mobile app. |
| `src/modules/booking/booking.service.ts` | Assigned-staff service start/completion and broader booking lifecycle. |
| `src/modules/booking/booking-finance.service.ts` | Eligible booking finance and staff commission transaction creation. |
| `src/modules/feed/feed.routes.ts` | Media upload and feed endpoints; uploads currently use local disk. |
| `src/modules/user/user.routes.ts` and `.service.ts` | Personal profile updates and salon access endpoints. |
| `src/modules/auth/auth.routes.ts` and `.service.ts` | Login, current-user data, permission/menu responses. |
| `src/common/middleware/auth.middleware.ts` | JWT authentication and role checks. |
| `src/common/middleware/permission.middleware.ts` | Effective action-permission checks. |
| `src/modules/subscription/module-access.middleware.ts` | Subscription/module access and optional action permission. |
| `src/modules/subscription/subscription.service.ts` | Subscription feature/menu resolution. |
| `src/modules/rbac/rbac.service.ts` | Effective permissions and permission-denial explanations. |
| `src/validators/` | Request schemas; inspect before implementing forms or query filters. |
| `src/infrastructure/database/prisma.ts` | Shared Prisma client. |
| `src/infrastructure/realtime/slot-socket.ts` | Authenticated Socket.IO subscriptions and slot events. |
| `src/modules/admin/slot-configuration.service.ts` | Global slot configuration. |
| `prisma/schema.prisma`, `prisma/migrations/` | Database models and migration history. |

### Main data models

| Model / group | Meaning in this app |
| --- | --- |
| `User`, user roles | Login identity and personal account details. |
| `Salon`, branch relationships | Salon ownership and operating location. |
| `SalonStaff` | A user's staff membership at a salon/branch, including availability. |
| `StaffProfile` | Staff employment/business profile linked to memberships. |
| `StaffWorkingSchedule` | Working days, shift, break, availability configuration. |
| `Attendance` | Daily check-in/out and attendance history. |
| `StaffAvailabilityHistory`, `StaffSlotBlock` | Availability changes and individually blocked time slots. |
| `Booking`, `BookingService`, payments | Appointment, service lines, and payment records. |
| `StaffCommissionConfig`, `StaffCommissionRule` | Whether/how staff commission is calculated. |
| `StaffCommissionTransaction` | Recorded staff earnings and payout status; the Staff Earnings source. |
| `StaffBankDetails` | Saved bank/UPI details and QR metadata. |
| `FeedPost`, `FeedMedia`, likes/comments/views | Portfolio and social content. |
| `Review` | Client reviews and rating aggregates. |
| Staff roles, permissions, subscription/menu tables | Module entitlement, action permission, and navigation visibility. |

### Reading Home/Schedule

```text
Screen focus / refresh
  -> feature context
  -> homeApi or scheduleApi
  -> shared Axios client attaches JWT
  -> /api/v1/staff route
  -> authentication + role/validation checks
  -> staff.controller
  -> staff-live.service
  -> Prisma reads membership, working hours, attendance, bookings and blocks
  -> { success, data }
  -> frontend normalization
  -> context updates
  -> cards/timeline render
```

The server generates available slots from staff working configuration, venue working hours, bookings, blocks, and slot configuration. An empty slot list is not sufficient evidence of a rendering problem.

### Starting and completing a service

```text
Home Start / Schedule Start
  -> context validates local prerequisites and locks the action
  -> POST /staff/bookings/:bookingId/start-service
  -> booking entitlement + bookings.edit permission + STAFF role
  -> staff.controller.startAssignedService
  -> bookingService.startStaffService
  -> checks assigned active membership, branch, CONFIRMED state,
     attendance check-in and no other active service
  -> transaction updates booking to CHECKED_IN and availability to BUSY
  -> backend publishes slot change
  -> frontend refreshes its data
```

Completion calls `bookingService.completeStaffService`: it verifies assignment/state, marks service lines completed and the booking DONE, records optional notes, synchronizes inventory consumption, calls `recordEligibleBookingFinance`, restores availability from before BUSY, and publishes a slot change. The transaction guards the related database changes.

**Completing a booking does not guarantee an earnings increase.** Current `recordEligibleBookingFinance` first requires a positive booking amount and completed payments covering the final amount. Staff commission creation also requires a DONE booking, linked staff profile, no processed payment refunds, and enabled/active commission configuration effective by the booking date. Rates/rules and eligible service amounts must produce a positive commission.

The Staff app currently has no collect-payment, issue-invoice, or payout-management flow. An unpaid booking marked DONE can legitimately have no commission ledger entry yet. Old completed bookings are not automatically backfilled just because configuration is added later.

### Bank data and uploads

Staff bank numbers are encrypted in the database and serialized as masked values. The encryption helper is `src/modules/whatsapp/utils/encryption.ts`, reused by Staff banking. Its current key preference is `PAYMENT_ENCRYPTION_KEY`, then `WHATSAPP_ENCRYPTION_KEY`, then `JWT_SECRET`. When moving a database containing encrypted records, preserve the matching key material securely; changing keys without a migration can make existing records unreadable.

Portfolio uploads currently write files under `public/uploads/feed/` and store relative `/public/uploads/feed/...` URLs in `FeedMedia`. This path does not use S3 in the inspected implementation. The frontend resolves returned media paths against the API origin. Database transfer alone does not transfer media files; a hosted deployment also needs persistent file storage or a deliberate storage migration.

## 8. Yesterday's blockers and what changed today

### Empty Home, Schedule, and Earnings

Historical diagnosis for the local Staff account ending in `9876543210`:

- The account was Rahul Sharma at Zipp Salon - Gurgaon.
- There were 173 historical bookings, principally from September 2026, and no relevant current-day bookings at the time of diagnosis.
- No working schedule or commission configuration was present, and there were zero staff commission transactions.
- The screens were not populated merely by having historical bookings in the database.

After approval, a restricted local seed added the missing development fixtures. This was a data/configuration fix, not fabricated frontend state. Current database checks are recorded in section 9.

### `module_access_denied` / `menu_disabled`

Earlier backend logs denied service actions for `booking_management` and Portfolio writes for `posts`. The active plan enabled the features, but the STAFF subscription-menu rows only exposed Billing. The earlier middleware treated those rows as an allow-list and rejected missing `/bookings` and `/feed` access.

**That diagnosis describes the older implementation.** The current checkout is `bb82157`, which changes:

- `module-access.middleware.ts` to check the owner's **VENDOR** subscription-menu entitlement. STAFF subscription menus now represent navigation visibility rather than operational authorization.
- Staff service routes to use `checkModuleAccess("booking_management", "bookings.edit")`.
- Staff post listing to use the posts module check as well as post-view permission.
- Effective-permission checks and denial diagnostics in RBAC/permission middleware.
- Regression coverage in `tests/staff-subscription-menu-inheritance.test.js`.

Current authorization still requires the salon/vendor entitlement, relevant action permission, correct identity, and resource membership. `requirePermissionOrRoles` now only shortcuts permission checks for allowed ADMIN/SUPER_ADMIN actors; listing STAFF/VENDOR in its arguments does not by itself grant access. This affects retesting Portfolio, bank/QR, and management APIs as well as service actions.

Retest with a real authorized Staff session and distinguish:

| Response/log | Investigate |
| --- | --- |
| `MODULE_DISABLED`, `feature_disabled` | Vendor subscription feature entitlement. |
| `MODULE_DISABLED`, `menu_disabled` | Current vendor module-menu entitlement; do not assume the old STAFF-menu cause. |
| `PERMISSION_DENIED` / `module_operation_permission_denied` | Effective action permission, including `bookings.edit`, feed permissions, bank permissions. |
| `SALON_ACCESS_DENIED` | Requested salon/branch versus authenticated membership/ownership. |
| `BOOKING_STAFF_ASSIGNMENT_REQUIRED` | Booking belongs to another staff membership or branch. |
| `STAFF_NOT_CHECKED_IN` | Current attendance check-in/out. |
| `SERVICE_ALREADY_IN_PROGRESS` | Another booking remains CHECKED_IN. |
| HTTP 409 on a slot | Booking occupancy, past time, working hours, or checked-out shift. |

This handoff verified the updated source and backend compilation, **not successful authenticated requests through the new authorization rules**. Do not bypass middleware or change subscription/role records to hide a frontend error.

### `'tsx' is not recognized`

The supplied terminal transcript shows a fast-forward to `8a7d4d9`, package installation, successful migration/client generation, then `npm run dev` failing because `tsx` was unavailable.

Current source is newer (`bb82157`), and the local package change adds `tsx ^4.23.15`. Both the installed CLI and Windows `.bin/tsx.cmd` now exist. A server responds on local port 4000. Preserve the package/lockfile change when handing over. This confirms the dependency is now installed; it does not establish which exact source revision the already-running process loaded.

### Slots and realtime updates

The 10 December backend updates added global slot configuration and Socket.IO integration. Migration `20261210160000_global_slot_configuration` is applied in the local database.

Relevant server events include `slot:availability:updated`, booking confirmed/in-progress/completed/cancelled events, staff status events, and `slot:configuration:updated`. Subscriptions use `slot:subscribe` with authenticated room access. Inspect `slot-socket.ts` for exact payloads, scope, and acknowledgements before integration.

**The mobile app has no Socket.IO client integration yet.** The prototype's instant owner/staff synchronization is therefore not a completed mobile feature. Keep manual/focus refresh reliable while adding subscription/reconnect behavior later.

## 9. Local database and safe development fixtures

### Current read-only check, 10 December

Configured target: PostgreSQL **`localhost:5432/zipp_partner`**. Credentials were not included in this document or the check output.

| Item checked | Observed value |
| --- | --- |
| Active membership matching the seed account | One, at Zipp Salon - Gurgaon |
| Total bookings for that membership | 181 |
| Bookings dated 10 December in IST | 3: two CONFIRMED and one PENDING |
| Working schedule | 09:00–20:00; all seven days listed |
| Commission configuration | Enabled, 10% default percentage |
| Commission records | 3 |
| Revenue represented by those records | INR 1,200 |
| Recorded commission | INR 120 |
| Latest migration | `20261210160000_global_slot_configuration`, completed |
| Migration directories in checkout | 124 |

These are a local development snapshot, not production totals or a promise that today's screen will show the same values after later edits/date changes. Today's booking count and commission transaction date can differ because they represent different events.

Historical seed verification also recorded 18 remaining slots, INR 70 paid and INR 50 pending commission, and a same-day rerun creating zero duplicates. Those particular slot/payout values were not rechecked for this handoff.

### The safe seed

**B:** `scripts/seed-partner-staff-modules.ts`.

```powershell
Set-Location 'D:\inven8\zipp app backend\Zippsalon'
node -r ts-node/register/transpile-only scripts/seed-partner-staff-modules.ts
```

This command writes fixtures; it is not part of normal startup. Use only when the intended local fixture refresh is agreed and after checking the target/date/current data.

The script:

- Refuses production and any database other than local `zipp_partner` on port 5432.
- Finds the existing account by the phone suffix in the script; requires exactly one active membership with a StaffProfile.
- Requires existing suitable customers and active salon services. It is not an empty-database bootstrap script and does not create login credentials.
- Creates a missing 09:00–20:00 schedule with a 12:00–12:30 break and a missing 10% commission configuration.
- Uses deterministic IDs for eight booking fixtures spanning completed examples, today, tomorrow, and an earlier date, with three completed-booking commission examples.
- Preserves existing schedule/config values and app-edited fixture bookings; rejects incompatible configuration or overlapping bookings instead of overwriting them.
- Uses a serializable transaction and inserts explicit fixture payment/commission records. It does not move real money or backfill all historical bookings.
- Is idempotent for the same IST date. Running on another date can create a new dated fixture set; it is not permanently limited to eight total fixtures.

Do not substitute `scripts/seed-staff-demo.ts`, `seed:staff:reset`, `db:reset`, or another broad seed/reset for this script. They are different workflows. Do not restore a database dump and then blindly run `prisma db push`.

## 10. Open issues and pending work

Priorities: **P0** = necessary to transfer/start safely or avoid misleading product behavior; **P1** = needed for a reliable usable release; **P2** = enhancement/cleanup after the core flow works. These priorities are handoff recommendations, not an agreed release schedule.

### Frontend backlog

| Priority / ID | Issue or gap | Next action / main location |
| --- | --- | --- |
| P0 F1 | Work exists outside the current frontend commit, and no frontend remote is configured. | Transfer/review the complete working tree and establish the team's repository/branch workflow. Include this file and the prototype. |
| P0 F2 | Owner login has no signed-in destination. | Add the Owner navigation/screen flow and role-aware root rendering in `App.js`; preserve Staff tabs. |
| P1 F3 | Saved token is not used to restore user/active role on app launch. | Add a startup loading/session-validation flow using the existing auth contracts; handle expired/inactive accounts. |
| P1 F4 | No centralized permission/menu-aware UI. | Read effective permissions and show appropriate action availability without weakening backend checks. Retest all changed routes. |
| P1 F5 | No realtime updates between Owner/Staff sessions. | Integrate scoped slot subscriptions, reconnect/refetch, and cleanup; do not treat a socket event as permission to mutate another staff member. |
| P1 F6 | Home can display old same-day values alongside refresh errors; some action guards are silent. | Add clear stale-data/action-prerequisite feedback in Home context/components. |
| P1 F7 | Single implicit branch; `/me` data and explicit branch requests can diverge for multi-membership users. | Define branch selection and propagate a consistent scope across modules and backend contracts. |
| P1 F8 | Device walkthrough not completed for the current combined app/backend. | Execute section 14, including media, bank/QR, keyboard, permissions, backgrounding, and errors. |
| P1 F9 | ESLint/TypeScript tooling is absent in the frontend; no npm test script is declared. | Agree JS lint/static-check tooling compatible with this Expo project; expose the existing regression command through scripts if desired. |
| P2 F10 | Earnings list is a recent capped list, independent of summary selection. | Clarify product expectations; add date filtering/pagination only with backend support. |
| P2 F11 | Portfolio is photos/public publishing/caption edit only. | Confirm demand and API support for drafts, media replacement, unarchive, stories, video creation, comments. |
| P2 F12 | Profile cannot explicitly clear DOB/gender or self-edit employment/work fields. | Decide permitted edits and null/clear semantics with backend owner before adding controls. |
| P2 F13 | Placeholder remains; navigation guidance is inconsistent; Login contains an outdated navigation comment. | Remove/update only after reviewing actual usage and agreeing the maintained navigation approach. |
| P2 F14 | No release-build/store readiness established. | Confirm app identity, icons, package/bundle IDs, EAS configuration, release environment, device matrix, and distribution requirements. |

### Backend and shared integration backlog

| Priority / ID | Issue or gap | Evidence and next action |
| --- | --- | --- |
| P0 B1 | Notifications contain fabricated appointment/earnings/payout messages and in-memory read state. | `staff.service.ts`: `buildDefaultNotifications`, `notificationStore`. Replace with persistent, event-backed data before presenting these messages as real business activity. Restart loses in-memory state. |
| P1 B2 | Current authorization fix needs authenticated regression testing. | `bb82157` changes vendor entitlement versus Staff menu behavior and tightens effective permission checks. Verify allowed/denied cases for service actions, posts/media, attendance history, bank, QR, and Owner APIs. |
| P1 B3 | Commission eligibility can make completed services appear to earn zero. | Check payment completeness, profile linkage, config/effective date, refund status, rates and actual ledger rows. Do not calculate a substitute balance in the frontend. |
| P1 B4 | Earnings periods use server-local `startOfDay`/month calculations while live schedule uses an explicit timezone. | Confirm deployment timezone and align financial day/month boundaries; test near IST midnight. This is a source-observed consistency risk, not a reproduced device bug. |
| P1 B5 | `/staff/me/*` APIs have inconsistent multi-membership scoping. | Profile/earnings choose the first active membership; attendance reads records across memberships. Agree the intended behavior before adding branch switching. |
| P1 B6 | Feed media uses local server disk. | Ensure uploaded files survive server deployment/restarts and are available at the correct public origin; define storage/backup/abandoned-upload cleanup. |
| P1 B7 | Local `tsx` dependency fix is uncommitted. | Include `package.json` and `package-lock.json` together and verify a fresh developer install. |
| P1 B8 | Dependency vulnerabilities were reported in the supplied install transcript. | Historical output: 25 findings (11 moderate, 13 high, 1 critical). Run a fresh audit on the transferred lockfile and triage; this count was not refreshed here. Do not blindly force a breaking dependency upgrade. |
| P2 B9 | Support tickets use an in-memory Map with generated defaults. | Persist real tickets and define ownership/status workflows before exposing support-ticket UI. FAQ content is separate from a functioning ticket system. |
| P2 B10 | Profile includes placeholder social values and zero-rate/experience display limitations. | Followers/following/totalViews are hardcoded zero; some real zero rates/experience become null in serialization. Frontend excludes the placeholder statistics. Define truthful field semantics if expanding the profile. |
| P2 B11 | Attendance/reviews/earnings do not provide a uniform paginated self-service history contract. | Attendance currently returns all matching records; reviews and recent earnings have server caps. Agree pagination/filtering before promising full history. |
| P2 B12 | Future payout, leave, rank, and similar prototype concepts are not integrated Staff product flows. | Confirm the real backend workflow and responsible module; do not derive them from prototype math or a QR image. |

The backend already has broader finance/wallet, billing, inventory, reports, customer, and onboarding domains. Their existence is not evidence that an Owner mobile flow is implemented or that every prototype field has a matching contract. This handoff audits the paths relevant to the work above, not every unrelated backend subsystem.

## 11. Owner / Partner implementation roadmap

### Starting point

The Owner selector and VENDOR role validation already exist in LoginScreen. Everything after successful Owner authentication still needs implementation: root routing, Owner tabs, secondary screens, feature APIs/state, permissions, and real workflows.

Keep the shared entry points, Axios client, token store, auth provider, and reusable UI. Add Owner-specific feature folders and navigation alongside Staff. Do not put Owner state into Staff contexts or repurpose `/staff/me/*` endpoints as an owner's team dashboard.

A reasonable proposed organization is `src/screens/owner/<feature>/` with its own screen, API, context, components, and helpers, plus `src/navigation/OwnerTabNavigator.js`. These are proposed additions; they do not exist yet.

### Prototype-to-backend map for the next developer

All routes below are under `/api/v1`. They exist in inspected backend route source, but no Owner mobile integration or authenticated Owner walkthrough was performed for this handoff. Read the associated validators and services for exact request/response details.

| Owner feature | Backend starting points | Implementation note |
| --- | --- | --- |
| Identity, scope, navigation | `GET /auth/me`, `/auth/permissions`, `/auth/menus`; `GET /salons/my`, `/users/my-salons` | Resolve actual vendor/salon/branch scope and permissions; do not assume the first displayed salon is always the operating branch. |
| Home/dashboard | `GET /dashboard`, `/dashboard/stats`, `/dashboard/filters` | Inspect `dashboard.routes.ts`, `dashboard.service.ts`, `validators/dashboard.ts`; agree what “earnings” means for the Owner. |
| Team list and staff detail | `GET /staff`, `/staff/filter-options`, `/staff/:id` | Membership IDs, pagination, employment status and branch filters must follow the real contract. |
| Staff performance | `GET /staff/:id/performance`, `/staff/:id/bookings`, `/staff/:id/profile-completion` | Use supported aggregates; do not copy prototype-generated performance history. |
| Attendance management | `GET /staff/attendance`, `POST /staff/attendance`, `GET /staff/:id/attendance` | Separate manager marking from Staff self check-in/out; respect attendance permissions. |
| Working schedule | `GET/POST/PUT /staff/:id/schedule` | This configures working hours; it is different from the generated daily `/staff/schedule` response. |
| Live team schedule/availability | `GET /staff/schedule`, `GET/PUT /staff/availability`, slot routes | Live routes support authorized management roles; inspect `staffId` and `branchId` scoping. |
| Staff commission/salary | `GET/POST/PUT /staff/:id/commission`, `GET/PUT /staff/:id/salary`, `GET /staff/:id/commission-history`, `/staff/commission/summary` | Configuration, history, recorded earnings, and actual payouts are separate operations. |
| Add/invite staff | `POST /staff`; invitation routes under `/staff/invitations`; onboarding under `/staff/onboarding/:token` | Agree direct creation versus invitation/onboarding before building the prototype's add-staff sheet. |
| Bookings list/detail | `GET /bookings`, `/bookings/salon/:salonId`, `/bookings/:id`, `/bookings/filter-options` | Validate filters and returned status/ID shapes. |
| Create booking | `GET /bookings/lookups/:type`; `POST /bookings/salon/:salonId` | Build from backend lookups and validators; check customer, service, staff, branch and availability rules. |
| Change/cancel booking | `PATCH /bookings/:id`, `/bookings/:id/status`, `/bookings/:id/cancel` | Owner management routes differ from Staff assigned-service endpoints. |
| Record booking payment | `POST /bookings/:id/payments` | Payment method/status/amount must follow validation and finance rules; do not simulate payment success. |
| Clients | `GET /customers/salon/:salonId`, `/customers/search`, `/customers/:id/salon/:salonId/details`; `POST /customers/salon/:salonId` | Keep salon ownership and customer identity separate. |
| Earnings/reports | `GET /reports/analytics`, `/reports/filters`, `/reports/available`; Staff commission summary where relevant | Prototype charts and period parameters need mapping to real analytics fields and date filters. |
| Salon/branch settings | `GET /salons/my`, `/salons/:id`, `/salons/:id/branches`; user salon endpoints | Check branch entitlements and permissions before exposing management controls. |

One concrete prototype mismatch: Owner reports log `/reports/analytics?period=week` or similar, but the current `reportsQuerySchema` declares `startDate`, `endDate`, `month`, `year`, scope fields, and status; it does not declare `period`. Map UI period selection into the supported date parameters rather than copying the prototype URL.

### Suggested delivery order

1. Preserve/transfer the current work and establish the repository baseline.
2. Restore/validate sessions and route STAFF versus OWNER correctly. Verify owner account/permissions/salon scope.
3. Implement one complete Owner slice: login → dashboard → booking list/detail. Use real data and loading/error/empty states.
4. Add booking creation/status/payment workflows with server rules and correct branch scope.
5. Add Team, attendance, schedules, and staff detail/commission configuration.
6. Add Clients and reports, mapping each prototype value to a real field/aggregate.
7. Add scoped realtime refresh and cross-role verification.
8. Finish device, release, and operational readiness checks.

Use the Staff app as a pattern for separating screen/context/API/helpers and handling confirmed writes plus failed refreshes. Do not copy a Staff-only business rule into an Owner flow without checking its purpose.

## 12. Setup and run instructions

These commands describe the current project. Adjust the root paths on the coworker's machine. Run each stage separately and resolve its first error before proceeding.

### Backend environment

Run from the top-level `Zippsalon` folder. Obtain the correct development environment values privately; this handoff deliberately contains no database password, JWT signing secret, provider key, account password, or bearer token.

| Variable | Purpose / handoff note |
| --- | --- |
| `DATABASE_URL` | Target PostgreSQL database. Current local target is `localhost:5432/zipp_partner`; verify the destination before migrations/seeds. |
| `JWT_SECRET` | Required signing secret; must match the environment's tokens and may also be an encryption fallback. |
| `PORT` | Current local value 4000. |
| `NODE_ENV` | Use development for the local app environment. |
| `CORS_ORIGIN` | Configure appropriate browser origins if testing web. |
| `APP_PUBLIC_URL` | Server public origin where applicable; a phone cannot reach the developer laptop through its own localhost. |
| `CUSTOMER_NEARBY_TIME_ZONE` | Explicit timezone read by live scheduling configuration; defaults to Asia/Kolkata. |
| `BOOKING_SLOT_INTERVAL_MINUTES` | Fallback slot interval configuration; global slot configuration also exists. |
| `SLOT_REALTIME_ENABLED` | Slot realtime feature setting; server schema defaults it to true. |
| `PAYMENT_ENCRYPTION_KEY`, `WHATSAPP_ENCRYPTION_KEY` | Preserve keys associated with copied encrypted records. |
| `REDIS_URL` | Optional Redis connection; source includes a lazy/non-ready fallback. Check requirements of any added worker/caching flow. |
| WhatsApp, Razorpay, SMTP and other provider variables | Obtain/configure only for the workflows being tested; do not copy them into Expo public variables. |

`.env.example` is useful but is not a complete inventory of every required/core configuration value. `src/config/env.ts` explicitly requires DATABASE_URL and JWT_SECRET. Scheduling additionally reads `CUSTOMER_NEARBY_TIME_ZONE` in `src/config/customer-discovery.ts`; do not assume an `APP_TIMEZONE` setting alone controls every backend date calculation.

### Database bootstrap decision

- **Existing local database:** preserve it, inspect the target and migration state, then apply pending migrations.
- **Coworker receives an approved database export:** restore it using the team's agreed PostgreSQL process, preserve encrypted-data keys, then inspect migration history and apply only pending migrations.
- **New empty development database:** apply repository migrations and establish the required roles, owner/salon/staff/customer/service records using the team's agreed bootstrap. The restricted Staff fixture script alone cannot create a working account/salon dataset.

Do not combine a dump restore with an unplanned schema reset or `db push`. The recorded local fixtures do not automatically appear on another machine just because the source file is copied.

### Backend commands

After supplying the intended local `.env` and database:

```powershell
Set-Location 'D:\inven8\zipp app backend\Zippsalon'
npm ci --include=dev
```

The install runs the repository's Prisma generation postinstall. Stop if it fails. Once the database destination is confirmed:

```powershell
npm run db:migrate
npm run prisma:generate
node node_modules/typescript/bin/tsc --noEmit
npm run dev
```

`db:migrate` runs `prisma migrate deploy`. `dev` runs `tsx watch src/server.ts`. `npm run build` emits the TypeScript build; `npm start` invokes its prestart build and then `dist/server.js`.

If `tsx` is missing, check that the transferred package/lockfile includes the local fix and that development dependencies were installed. Do not start a second server on port 4000 if one is already running. On Windows, PostgreSQL service availability can be inspected with `Get-Service '*postgres*'`; use the actual service name for that machine when starting it.

Useful local URLs:

```text
http://localhost:4000/health
http://localhost:4000/api-docs
http://localhost:4000/api-docs.json
http://localhost:4000/api/v1
```

`/api/v1` is the route prefix, not a guaranteed index-page endpoint. A healthy `/health` response is only a basic liveness check, not proof that a particular authenticated Staff action works.

### Frontend environment and commands

Create/configure **F:** `.env` with the backend base URL including `/api/v1`. Example for a physical phone:

```dotenv
EXPO_PUBLIC_API_URL=http://<YOUR_COMPUTER_LAN_IP>:4000/api/v1
```

The inspected machine currently uses `http://192.168.1.3:4000/api/v1`. That address is machine/network-specific and must be replaced for the coworker's setup. Do not hardcode it into source.

```powershell
Set-Location 'D:\inven8\zipp partner app main\partner-app'
npm ci
npm start
```

Declared alternatives are `npm run android`, `npm run ios`, and `npm run web`. Their presence is not verification that all those platform flows work. The current code uses native SecureStore, photo picker, native alerts/modals, and native-style media objects; web compatibility needs explicit testing.

For a phone, use a reachable laptop LAN IP, the intended local network, and access to backend port 4000. `localhost` on the phone refers to the phone. Restart/reload Expo after changing its public environment configuration. Keep the `/api/v1` prefix exactly once: feature API modules already use relative paths like `/staff/schedule`.

The prototype's embedded logins are unrelated to password login against this backend. The fixture script targets an existing local Staff phone suffix `9876543210`, but does not set or reveal its password. Obtain valid Staff and Owner accounts from the project owner securely. The actual Owner account/salon to use for development still needs to be agreed.

When adding Expo/native packages, follow the repository instruction to check the matching SDK 58 documentation and use `npx expo install <package>` for compatible versions. Do not migrate navigation just because the generic AGENTS template suggests a different router.

## 13. Verification record and its limits

### Checks performed for this handoff

| Check | Result | What it proves |
| --- | --- | --- |
| Frontend regression suite | **30 passed, 0 failed** | Mocked context/API/helper/component behavior covered by the four test files. |
| Backend TypeScript | `node node_modules/typescript/bin/tsc --noEmit` exited successfully | Current backend source typechecks with installed dependencies. |
| Local HTTP health | `GET http://127.0.0.1:4000/health` → 200, `{ status: "OK" }` | A backend process responds on that port. |
| Unauthenticated protected route | `GET /api/v1/staff/me/profile` → 401 | The running route rejects a request without authentication. |
| Read-only PostgreSQL checks | Succeeded | The local fixture/configuration/migration values in section 9. |
| Frontend lint | Could not run: ESLint executable/module absent | No lint-pass claim. |
| Frontend TypeScript check | Could not run: TypeScript executable/module absent | No frontend typecheck-pass claim. |
| Repository inspection | Branches, commits, status, API wrappers, relevant backend routes/services checked | Current source and transfer requirements described above. |

The first sandboxed frontend test attempt hit Windows `spawn EPERM` before worker execution. Running the same suite with the necessary execution permission completed successfully. That initial process-launch failure was not a failing application assertion.

Current regression command:

```powershell
node --test tests/staff-modules.test.cjs tests/staff-ui.test.cjs tests/staff-portfolio.test.cjs tests/staff-profile.test.cjs
```

Coverage includes stale requests/unmounts, rapid schedule date changes, duplicate writes, read-after-write behavior, API envelopes, branch/slot payloads, error/401 states, meaningful zeroes, media limits and upload-ID reuse, profile/bank validation, and mocked loading/empty/populated UI states.

These tests transform JSX with Babel and use mocked React/native/API dependencies. They are not a real React Native device renderer, authenticated HTTP integration test, or screenshot/layout comparison. They do not prove today's backend permits the mocked successful responses.

### Earlier verification, retained as history

- Earlier Home/Earnings work passed 15 tests; the combined implementation later passed 30.
- The prior Profile session successfully exported an Android Hermes bundle, reporting 1,043 modules, to `%TEMP%\zippsalon-profile-export`.
- The supplied terminal transcript reports successful installation, migration deployment, and Prisma generation before the historical missing-tsx startup failure.
- The local fixture script's same-day rerun was previously verified to create no duplicates.

The Android export was **not rerun for this documentation-only handoff**. To reproduce the recorded style of check later:

```powershell
$env:CI='1'
$env:EXPO_OFFLINE='1'
npx --no-install expo export --platform android --output-dir "$env:TEMP\zippsalon-handoff-export" --max-workers 1
```

Use a suitable output directory and account for Windows process permissions. A successful export still does not prove device rendering or API behavior.

### Not verified here

- Current authenticated Staff login and every read/write against `bb82157`.
- Authenticated Owner behavior or an Owner screen implementation.
- Actual phone/emulator rendering, iOS, accessibility, keyboard behavior, and network transitions.
- Real photo permission/upload flow and hosted media durability.
- Real bank save/decrypt/QR flow using the transferred environment's permissions and keys.
- Cross-session Owner/Staff realtime synchronization.
- Production deployment, store builds, push notifications, money transfers, or payment-provider execution.
- Full backend integration suite or a fresh dependency security audit.

The backend test suite includes database-mutating fixtures, including the new Staff entitlement regression. Run it against an agreed isolated test database after inspecting `docs/TESTING.md`; it was not run against the existing development dataset during this handoff.

## 14. Manual acceptance checklist for the coworker

Use authorized development accounts and disposable test records for mutations. Record the account role, branch, backend commit, device/platform, date/timezone, endpoint, and actual response when reporting a failure.

### Authentication and scope

- [ ] Staff credentials open all five Staff tabs; the wrong role selection shows a clear error.
- [ ] Owner credentials reach the intended Owner experience after its navigator is implemented.
- [ ] Relaunch/session restoration, expired token, inactive account, logout, and a failed secure-storage operation behave clearly.
- [ ] A user cannot access another salon/branch or mutate another staff member's assigned booking.
- [ ] Permissions changed by the administrator are respected after refresh/relogin as appropriate.

### Home and Schedule

- [ ] A valid current working shift and today's bookings render using the intended timezone.
- [ ] No-schedule, non-working-day, zero-booking, all-completed, and failed-fetch states make sense.
- [ ] Check-in creates the expected attendance/availability state; check-out follows the remaining-appointment rules.
- [ ] Availability changes persist after a reload and do not incorrectly change attendance/employment status.
- [ ] Confirmed assigned booking starts; pending/other-staff bookings and a second simultaneous service are rejected appropriately.
- [ ] Completion persists; notes are retained; availability, inventory and eligible finance behavior are correct.
- [ ] Only future unbooked eligible slots can be toggled; booked/past/out-of-hours/checked-out cases are handled.
- [ ] Rapid date switching, background/foreground, midnight rollover, and a mutation followed by failed refresh do not expose stale actionable data.
- [ ] An Owner-created booking appears after refresh, and later through realtime once that integration exists.

### Earnings

- [ ] With no transactions, valid zero balances render correctly.
- [ ] Paid DONE bookings with effective commission configuration produce the expected ledger entries through the real backend workflow.
- [ ] Unpaid completions and missing/disabled commission configuration do not falsely appear as earned money.
- [ ] “Recent week,” month boundaries, transaction caps, paid/pending labels, and the independent recent list are understood.
- [ ] Partial API failure clears the failed financial section while preserving the successful one.

### Portfolio

- [ ] Empty gallery, pagination, existing images/video links, and engagement counts render without invented values.
- [ ] 1 and 10 supported photos upload/publish; oversized/unsupported files and permission denial show useful errors.
- [ ] A publish failure after successful upload can retry without uploading the same files again while the composer stays open.
- [ ] Caption edit, archive, delete, cancellation/discard, and duplicate taps work correctly.
- [ ] Test posts are actually public when published, and archive/delete behavior matches server visibility rules.
- [ ] Feed module, view, upload, create/update/delete permissions are tested separately.

### Profile

- [ ] Missing optional values are hidden and valid zero counts remain visible.
- [ ] Name/gender/DOB save and validation work; email/phone and work details remain correctly read-only.
- [ ] Reviews and attendance errors do not break the rest of Profile; timestamps display correctly.
- [ ] Bank create/update/delete work; a blank replacement preserves the existing masked account.
- [ ] Valid UPI saves, QR generation, QR invalidation after bank changes, and access denial behave correctly.
- [ ] Logout clears the local session and returns to login.

### Owner slice and cross-role regression

- [ ] Prototype UI values are mapped to real backend fields and supported period/date filters.
- [ ] Owner booking/customer/team actions respect salon/branch ownership and effective permissions.
- [ ] Owner changes to schedule, commission or staff state are reflected in the Staff app after an appropriate refresh.
- [ ] Reports distinguish revenue, outstanding payments, staff commission, vendor wallet and actual payout concepts.
- [ ] Staff tests still pass after shared client/auth/navigation/UI changes.

## 15. Practical debugging guide and maintenance rules

Start with the actual failing request, not a visual assumption:

```text
User action
  -> screen handler
  -> feature context and action guards
  -> API wrapper (URL, method, params/body)
  -> shared client (base URL, token, timeout)
  -> backend route/middleware
  -> controller/service
  -> database/configuration
  -> response normalization
  -> context state and screen
```

| Symptom | First checks |
| --- | --- |
| Login/network failure | Current EXPO_PUBLIC_API_URL, backend port/reachability, identifier/password, selected versus returned role. |
| UI stays on login after Owner sign-in | `AppContent` only implements the STAFF destination today. |
| Empty current-day screen | Current date/timezone, correct account/branch, booking dates/statuses, working schedule and venue hours. |
| Earnings stays zero | Actual `StaffCommissionTransaction` rows, payment eligibility, config/effective date, staffProfile linkage. |
| Service button does nothing | Frontend guards/busy/error state, check-in, appointment date/status, other active service, then the network request. |
| HTTP 403 | Response `code`, backend rejection reason, vendor entitlement, effective action permission and resource membership. |
| HTTP 409 | Business-state conflict; do not automatically retry an invalid state transition. |
| Saved change followed by an error | Determine whether the write succeeded and only the follow-up read failed before resubmitting. |
| Broken Portfolio media after transfer | Copy of `public/uploads/feed`, URL origin, accessible static files, and stored relative paths. |
| Bank details fail after database transfer | Correct encryption keys plus effective permissions; do not replace data to conceal decryption failure. |
| Yesterday's “today” data disappeared | Date-sensitive fixtures and queries; inspect dates before reseeding. |

Keep code beginner-readable, with named values and explicit conditions. Preserve existing behavior when sharing helpers. Keep server business rules authoritative, show backend error messages where appropriate, and explain unsupported data honestly. Do not seed, reset, edit entitlements, or change existing business records as an unannounced debugging shortcut.

Useful backend documentation: `docs/API.md`, `docs/RBAC.md`, `docs/TESTING.md`, `docs/VALIDATION.md`, `docs/DEPLOYMENT.md`, and generated Swagger. Use current source to resolve any discrepancy between documentation, the prototype, and actual responses.

## 16. Final transfer checklist

- [ ] Coworker has the full frontend working tree, including `src/`, `tests/`, package changes, assets, and this document.
- [ ] Coworker has the HTML prototype and knows it is a design/demo reference.
- [ ] Backend checkout/commit is recorded, with the local tsx package/lockfile change and restricted fixture script included.
- [ ] Required environment secrets, encrypted-data keys, and authorized account access are supplied privately.
- [ ] Database transfer/bootstrap method and target are agreed; uploaded files are transferred if needed.
- [ ] Machine-specific frontend API URL is updated; plain `.env` is reviewed before Git staging.
- [ ] Current Staff baseline is run before beginning Owner implementation.
- [ ] Historical menu-blocker notes are distinguished from the updated authorization implementation.
- [ ] Owner scope, initial salon/branch, first workflow, and acceptance checks are agreed.
- [ ] Production notifications, device testing, permission retesting, and release readiness remain visible work items rather than assumed completion.

