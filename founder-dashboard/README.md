# ZippSalon Founder Command Center

React frontend for the Founder Dashboard. `FOUNDER_HANDOFF.md` is the API contract; the HTML prototype is a visual reference.

## Run

- `npm install`
- Set `VITE_API_URL` in `.env` to the backend origin (the current API client uses paths including `/api`).
- `npm run dev`
- `npm run lint`
- `npm run build`

## Engineering conventions

Use Tailwind utilities for application styling, either in JSX or through `@apply` in component CSS files. Shared CSS is imported after Tailwind in `src/index.css`; independently imported component CSS must include `@reference "tailwindcss"`. Use Tailwind classes for responsive layouts, animations and chart colours. Keep the standalone HTML prototype as a reference, outside the application styling.

`App.jsx` defines protected nested routes and module providers. `pages/dashboard/Dashboard.jsx` is the shared layout; `DashboardHome.jsx` is its index page. `component/layout` contains sidebar and header components with separate CSS. Context files own requests, while pages own displayed data, filters, loading and errors. Shared components supply tables, pagination, metrics and loading states. `Api/api.js` supplies the Axios client. Validation schemas are centralized in `validation/formSchemas.js`.

## Current implemented screens

Login, dashboard summary and trends, Sales, Salon Acquisition, Customer Success, Product & Tech, Finance, Marketplace and Reports. QC approval, customer follow-up selection and synchronous report downloads use the documented endpoints. Requests use real API responses; failed sections show retry controls and no fabricated data.

Zippy AI, Settings & Team and WhatsApp Campaigns are excluded from the application.

## Verification boundary

Lint, production builds and local contract/render checks do not verify a running backend. Authentication session validation/refresh, calendar CRUD, notifications, global search, remaining Quick Actions and asynchronous/email report workflows require further implementation or integration before claiming the full handoff is complete.
