# ZippSalon Founder Dashboard — Master Frontend Engineering Handoff
> **Architectural Standard & AI-Agent Implementation Guide**  
> **Mandate:** Identical visual styling, ergonomics, folder structure, API consumption patterns, and code conventions between the **ZippSalon Sales CRM** and the **ZippSalon Founder Dashboard**. Both projects must look and feel as if engineered by the exact same developer.  
> **Target Audience:** Frontend Engineers & Autonomous Coding Agents (Cursor, Claude Code, Windsurf, Copilot).  
> **Specification References:** `ZippSalon_Founder_Dashboard_API_Specification.pdf` (14 Modules, 71 Endpoints) & `zippsalon-founder-dashboard (1).html` (Visual Prototype).

---

## Table of Contents
1. [Executive Summary & The "Single Developer" Directive](#1-executive-summary--the-single-developer-directive)
2. [Technology Stack & Dependency Manifesto](#2-technology-stack--dependency-manifesto)
3. [Project Architecture & Directory Layout (1:1 Parallel)](#3-project-architecture--directory-layout-11-parallel)
4. [Master Styling & CSS System (The Most Critical Section)](#4-master-styling--css-system-the-most-critical-section)
   - [4.1 Tailwind CSS v4 Hybrid Architecture](#41-tailwind-css-v4-hybrid-architecture)
   - [4.2 Master Design Tokens & Palette (Light & Dark Themes)](#42-master-design-tokens--palette-light--dark-themes)
   - [4.3 Global CSS Rules & Form States (`index.css`)](#43-global-css-rules--form-states-indexcss)
5. [Core Shared UI Components: Anatomy, Code & CSS](#5-core-shared-ui-components-anatomy-code--css)
   - [5.1 The Sidebar System (`Sidebar.jsx` & `Sidebar.css`)](#51-the-sidebar-system-sidebarjsx--sidebarcss)
   - [5.2 The Topbar & Header System (`Header.jsx` & `Header.css`)](#52-the-topbar--header-system-headerjsx--headercss)
   - [5.3 Global Search Component (`GlobalSearch.jsx` & `GlobalSearch.css`)](#53-global-search-component-globalsearchjsx--globalsearchcss)
   - [5.4 MetricCard Component (`MetricCard.jsx` & `MetricCard.css`)](#54-metriccard-component-metriccardjsx--metriccardcss)
   - [5.5 Shared Data Table (`Table.jsx` & `Table.css`)](#55-shared-data-table-tablejsx--tablecss)
   - [5.6 Dialogs & Modals (`Modal.jsx` & `Modal.css`)](#56-dialogs--modals-modaljsx--modalcss)
   - [5.7 Loading Skeletons (`LoadingSkeleton.jsx` & `LoadingSkeleton.css`)](#57-loading-skeletons-loadingskeletonjsx--loadingskeletoncss)
   - [5.8 Pagination & SearchableSelect](#58-pagination--searchableselect)
6. [API Consumption & Backend Integration Architecture](#6-api-consumption--backend-integration-architecture)
   - [6.1 Central Axios Client with Token Refresh Queue (`api.js`)](#61-central-axios-client-with-token-refresh-queue-apijs)
   - [6.2 Authentication & Session Lifecycle (`AuthContext.jsx`)](#62-authentication--session-lifecycle-authcontextjsx)
   - [6.3 Error Handling & Data Formatting Helpers](#63-error-handling--data-formatting-helpers)
7. [Screen-by-Screen Implementation Blueprint (Founder Dashboard)](#7-screen-by-screen-implementation-blueprint-founder-dashboard)
   - [7.1 Layout Shell & Navigation Routing](#71-layout-shell--navigation-routing)
   - [7.2 View 1: Dashboard Home & Calendar (`/dashboard`)](#72-view-1-dashboard-home--calendar-dashboard)
   - [7.3 View 2: Sales Command (`/dashboard/sales`)](#73-view-2-sales-command-dashboardsales)
   - [7.4 View 3: Salon Acquisition (`/dashboard/acquisition`)](#74-view-3-salon-acquisition-dashboardacquisition)
   - [7.5 View 4: Customer Success (`/dashboard/cs`)](#75-view-4-customer-success-dashboardcs)
   - [7.6 View 5: Product & Tech (`/dashboard/product`)](#76-view-5-product--tech-dashboardproduct)
   - [7.7 View 6: Finance & P&L (`/dashboard/finance`)](#77-view-6-finance--pl-dashboardfinance)
   - [7.8 View 7: Marketplace (`/dashboard/marketplace`)](#78-view-7-marketplace-dashboardmarketplace)
   - [7.9 View 8: Reports Catalogue (`/dashboard/reports`)](#79-view-8-reports-catalogue-dashboardreports)
   - [7.10 View 9: Settings & Team (`/dashboard/settings`)](#710-view-9-settings--team-dashboardsettings)
   - [7.11 Global Drawer: Zippy AI Assistant](#711-global-drawer-zippy-ai-assistant)
   - [7.12 Global Modal: Quick Actions (7 Actions)](#712-global-modal-quick-actions-7-actions)
8. [Chart.js Integration & Data Visualization Patterns](#8-chartjs-integration--data-visualization-patterns)
9. [AI Agent Prompt Scaffolding Playbook](#9-ai-agent-prompt-scaffolding-playbook)

---

## 1. Executive Summary & The "Single Developer" Directive

Our engineering manager, **Bhatma**, established a strict architectural mandate:  
> **"Both the ZippSalon Sales CRM and the ZippSalon Founder Dashboard must look identical in aesthetics, behave with identical ergonomics, and follow an identical folder, file, and code structure—so that any engineer reviewing the two projects would believe they were designed and built by the exact same developer."**

### Key Principles for the Autonomous AI Agent:
1. **Never reinvent an architecture already solved in ZippSalon.** Copy the folder structures, naming conventions, CSS layer patterns, API interceptor lifecycle, context wrappers, and component signatures verbatim.
2. **Design Language Continuity:** The dark `#101828` / `#0F172A` sidebar, `64px` sticky topbar, `#F8FAFC` background, rounded `14px` metric cards, slate tables with uppercase 10px tracking headers, and indigo/orange brand gradients must match pixel-for-pixel.
3. **Decoupled API Knowledge:** The Sales CRM specific business endpoints (e.g., `/api/leads`, `/api/proposals`) are **not** needed in the Founder Dashboard. Instead, the Founder Dashboard consumes the 14 Founder API modules documented in `ZippSalon_Founder_Dashboard_API_Specification.pdf` (`/api/v1/founder/*`, `/api/v1/auth/*`, etc.). However, the **mechanism** of connecting to the backend (Axios client, request interceptor, token rotation with refresh promise queue, and standard envelope unpackers) must be **identical**.

---

## 2. Technology Stack & Dependency Manifesto

The new Founder Dashboard must initialize with the exact same package manifest and compiler configuration as `zippSalon`.

### `package.json` Dependencies
```json
{
  "name": "zippsalon-founder-dashboard",
  "private": true,
  "version": "1.0.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "lint": "eslint .",
    "preview": "vite preview"
  },
  "dependencies": {
    "@tailwindcss/vite": "^4.3.3",
    "axios": "^1.20.0",
    "chart.js": "^4.4.4",
    "react": "^19.3.1",
    "react-chartjs-2": "^5.3.0",
    "react-dom": "^19.3.1",
    "react-hot-toast": "^2.6.1",
    "react-icons": "^5.7.0",
    "react-router": "^8.5.0",
    "react-router-dom": "^7.18.4",
    "sweetalert2": "^11.26.25",
    "tailwindcss": "^4.3.3",
    "zod": "^3.23.8"
  },
  "devDependencies": {
    "@eslint/js": "^10.0.1",
    "@types/react": "^19.3.0",
    "@types/react-dom": "^19.3.0",
    "@vitejs/plugin-react": "^6.1.2",
    "eslint": "^10.13.0",
    "eslint-plugin-react-hooks": "^7.1.1",
    "eslint-plugin-react-refresh": "^0.5.7",
    "globals": "^17.13.0",
    "vite": "^8.3.4"
  }
}
```

### `vite.config.js`
```javascript
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
  ],
  server: {
    port: 5174,
  },
})
```

### Environment Configuration (`.env`)
```ini
VITE_API_URL=http://localhost:5000/api/v1
```

---

## 3. Project Architecture & Directory Layout (1:1 Parallel)

Notice how the folder structure of the Founder Dashboard mirrors `zippSalon`:

```
zippsalon-founder-dashboard/
├── public/
│   └── favicon.ico
├── src/
│   ├── Api/
│   │   └── api.js                     <-- Central Axios client with token refresh & auth event
│   ├── assets/
│   ├── component/
│   │   ├── layout/
│   │   │   ├── Header.jsx             <-- Sticky 64px topbar with search, notifications, QA, Zippy
│   │   │   ├── Header.css
│   │   │   ├── Sidebar.jsx            <-- 248px dark navy navigation sidebar
│   │   │   ├── Sidebar.css
│   │   │   ├── SidebarButton.jsx      <-- Nav button with active/idle states & badge count
│   │   │   └── SidebarButton.css
│   │   ├── confirmAction.js           <-- SweetAlert2 unified modal confirmation helper
│   │   ├── GlobalSearch.jsx           <-- ⌘K search bar with popover & category breakdown
│   │   ├── GlobalSearch.css
│   │   ├── LoadingSkeleton.jsx        <-- CSS shimmer loading skeleton (page, table, cards)
│   │   ├── LoadingSkeleton.css
│   │   ├── MetricCard.jsx             <-- Metric KPI card (INR, count, percent, sentiment pill)
│   │   ├── MetricCard.css
│   │   ├── Modal.jsx                  <-- Native <dialog> wrapper with backdrop & keyboard handling
│   │   ├── Modal.css
│   │   ├── Pagination.jsx             <-- Records count and prev/next page navigation
│   │   ├── Pagination.css
│   │   ├── PermissionGate.jsx         <-- Conditional render based on AuthContext permission/role
│   │   ├── ProtectedRoute.jsx         <-- Route barrier verifying token & /auth/me state
│   │   ├── SearchableSelect.jsx       <-- Dropdown with search filter
│   │   ├── SearchableSelect.css
│   │   ├── Table.jsx                  <-- Standardized tabular layout with error & empty states
│   │   └── Table.css
│   ├── context API/
│   │   ├── AuthContext.jsx            <-- Session, user tokens, /auth/me, preferences, theme
│   │   ├── FounderDashboardContext.jsx<-- Home KPIs, charts, calendar, alerts, insights
│   │   ├── SalesContext.jsx           <-- Sales funnel, forecast vs won, leaderboard
│   │   ├── AcquisitionContext.jsx     <-- Salon pipeline, stage breakdown, QC approval
│   │   ├── CustomerSuccessContext.jsx <-- NPS, support tickets, low health accounts, actions
│   │   ├── ProductContext.jsx         <-- DAU/MAU, bookings split, engineering health
│   │   ├── FinanceContext.jsx         <-- P&L, 12m cash runway, financial summary, invoice gen
│   │   ├── MarketplaceContext.jsx     <-- GMV trend, categories, vendors table
│   │   ├── ReportContext.jsx          <-- Catalogue, downloads, async report jobs, email
│   │   ├── NotificationContext.jsx    <-- Bell notifications list & unread counters
│   │   ├── QuickActionsContext.jsx    <-- 7 Quick Action handlers & modals
│   │   ├── SearchContext.jsx          <-- Global search debouncer & query dispatcher
│   │   └── ZippyContext.jsx           <-- Zippy AI drawer state, suggestions & streaming chat
│   ├── pages/
│   │   ├── auth/
│   │   │   ├── Login.jsx              <-- Email/mobile + password login
│   │   │   └── Login.css
│   │   ├── dashboard/
│   │   │   ├── Dashboard.jsx          <-- Shared shell (Sidebar + Header + Outlet)
│   │   │   ├── Dashboard.css
│   │   │   ├── DashboardHome.jsx      <-- 18 KPI cards, charts, alerts, calendar
│   │   │   └── DashboardHome.css
│   │   ├── sales/
│   │   │   ├── SalesView.jsx          <-- Pipeline funnel, revenue vs forecast, leaderboard
│   │   │   └── SalesView.css
│   │   ├── acquisition/
│   │   │   ├── AcquisitionView.jsx    <-- Salon onboarding breakdown, SLA table, QC modal
│   │   │   └── AcquisitionView.css
│   │   ├── cs/
│   │   │   ├── CustomerSuccessView.jsx<-- Health scores, tickets, renewals due, outreach
│   │   │   └── CustomerSuccessView.css
│   │   ├── product/
│   │   │   ├── ProductView.jsx        <-- Engineering health block, DAU/MAU, app bookings
│   │   │   └── ProductView.css
│   │   ├── finance/
│   │   │   ├── FinanceView.jsx        <-- P&L, runway scenarios, summary table, create invoice
│   │   │   └── FinanceView.css
│   │   ├── marketplace/
│   │   │   ├── MarketplaceView.jsx    <-- GMV trend, category bars, vendor table
│   │   │   └── MarketplaceView.css
│   │   ├── reports/
│   │   │   ├── ReportsView.jsx        <-- Daily, weekly, monthly, quarterly, annual reports
│   │   │   └── ReportsView.css
│   │   └── settings/
│   │       ├── SettingsView.jsx       <-- Workspace info, team members, notification channels
│   │       └── SettingsView.css
│   ├── utils/
│   │   ├── apiErrors.js               <-- Error message parser
│   │   └── formatters.js              <-- INR Lakh/Crore formatters, ISO IST dates, percentages
│   ├── validation/
│   │   └── formSchemas.js             <-- Zod schemas for login, salon, event, invoice, etc.
│   ├── App.jsx
│   ├── App.css
│   ├── index.css
│   └── main.jsx
├── index.html
├── package.json
└── vite.config.js
```

---

## 4. Master Styling & CSS System (The Most Critical Section)

This is the single most important part of the handoff. `zippSalon` does not use generic, unconstrained utility classes; it follows a **strict hybrid CSS model** combining **Tailwind CSS v4** with **component-scoped CSS files** using `@layer utilities` and `@layer components`.

### 4.1 Tailwind CSS v4 Hybrid Architecture
1. In `src/index.css`, `@import "tailwindcss";` compiles the whole design system.
2. Individual page and component CSS files use `@reference "tailwindcss";` at the top if they need `@apply` to recognize Tailwind tokens.
3. Class naming follows a clean BEM-like semantic standard:
   - Sidebar: `.sidebar`, `.sidebar-brand`, `.sidebar-logo`, `.sidebar-button`, `.sidebar-button-active`
   - Topbar: `.crm-header` (or `.tb-*`), `.crm-header-title`, `.crm-header-actions`
   - Metric Cards: `.metric-card`, `.metric-card-top`, `.metric-card-value`, `.metric-card-icon`, `.metric-blue`, `.metric-purple`, `.metric-orange`, `.metric-green`
   - Tables: `.data-table-scroll`, `.data-table`, `.data-table-message`
   - Modals: `.shared-modal`, `.shared-modal-header`, `.shared-modal-body`
   - Skeletons: `.skeleton-loading`, `.skeleton-shape`, `.skeleton-item`

### 4.2 Master Design Tokens & Palette (Light & Dark Themes)
These tokens are defined as CSS variables and hex constants across both projects:

```css
:root {
  /* Surfaces & Backgrounds */
  --bg: #F8FAFC;
  --card: #FFFFFF;
  --card-2: #F1F5F9;
  
  /* Text & Inks */
  --ink: #0F172A;
  --ink-soft: #334155;
  --muted: #64748B;
  --line: #E2E8F0;
  
  /* Brand Blue */
  --blue: #2563EB;
  --blue-tint: #EFF4FF;
  
  /* Accent Orange */
  --orange: #F97316;
  --orange-tint: #FFF3EA;
  
  /* Success Green */
  --green: #16A34A;
  --green-tint: #EAFBF1;
  
  /* Danger Red */
  --red: #DC2626;
  --red-tint: #FEF0EF;
  
  /* Royal Purple */
  --purple: #7C3AED;
  --purple-tint: #F4EFFE;
  
  /* Sidebar Specifics (Dark Navy) */
  --sidebar: #101828;
  --sidebar-hover: #1A263A;
  --sidebar-active: #21324C;
  --sidebar-border: rgba(255, 255, 255, 0.1);
  --sidebar-text: #AAB5C8;
  --sidebar-heading: #596780;

  /* Dimensions & Shadows */
  --radius: 16px;
  --radius-sm: 10px;
  --shadow: 0 1px 2px rgba(15, 23, 42, 0.04), 0 8px 24px rgba(15, 23, 42, 0.06);
  --shadow-lg: 0 20px 48px rgba(15, 23, 42, 0.16);
}

/* Dark Theme (applied via [data-theme="dark"] on <html> or <body>) */
[data-theme="dark"] {
  --bg: #0A0F1C;
  --card: #111826;
  --card-2: #161F31;
  --ink: #EAEFF7;
  --ink-soft: #C3CCDC;
  --muted: #7C8AA5;
  --line: #232E45;
  --blue-tint: #152238;
  --orange-tint: #2A1D10;
  --green-tint: #0F2419;
  --red-tint: #2A1417;
  --purple-tint: #1D1730;
  --sidebar: #050810;
  --sidebar-hover: #101828;
  --sidebar-active: #141F33;
  --shadow: 0 1px 2px rgba(0,0,0,.3), 0 8px 24px rgba(0,0,0,.35);
}
```

### 4.3 Global CSS Rules & Form States (`src/index.css`)
```css
@import "tailwindcss";

/* Compile page and component styles so Tailwind v4 includes all tokens */
@import "./pages/auth/Login.css";
@import "./pages/dashboard/Dashboard.css";
@import "./pages/dashboard/DashboardHome.css";
@import "./component/layout/Header.css";
@import "./component/layout/Sidebar.css";
@import "./component/layout/SidebarButton.css";
@import "./component/MetricCard.css";
@import "./component/Table.css";
@import "./component/Modal.css";
@import "./component/LoadingSkeleton.css";
@import "./component/GlobalSearch.css";
@import "./component/Pagination.css";
@import "./component/SearchableSelect.css";

body {
  margin: 0;
  min-width: 320px;
  font-family: "Inter", sans-serif;
  background-color: var(--bg, #f8fafc);
  color: var(--ink, #0f172a);
  -webkit-font-smoothing: antialiased;
}

.mono {
  font-family: "IBM Plex Mono", monospace;
}

/* Consistent Pointer Feedback */
button:enabled, a[href], [role="button"]:not([aria-disabled="true"]),
input[type="submit"]:enabled, input[type="button"]:enabled,
input[type="checkbox"]:enabled, input[type="radio"]:enabled, select:enabled {
  cursor: pointer;
}

button:disabled, input:disabled, select:disabled, textarea:disabled,
[aria-disabled="true"] {
  cursor: not-allowed;
}

@layer utilities {
  /* Dynamic form validation: only show red borders after user clicks submit */
  .form-submitted input:invalid,
  .form-submitted textarea:invalid,
  .form-submitted select:invalid {
    @apply border-red-500 bg-red-50 ring-2 ring-red-200 outline-red-200;
  }
  .form-submitted label:has(input:invalid, textarea:invalid, select:invalid)::after {
    content: 'Please check this field.';
    @apply block text-xs font-medium text-red-600 mt-1;
  }
}
```

---

## 5. Core Shared UI Components: Anatomy, Code & CSS

Copy these exact implementations into `src/component/`. They are the foundational building blocks that make both applications feel identical.

### 5.1 The Sidebar System (`Sidebar.jsx` & `Sidebar.css`)

#### `src/component/layout/Sidebar.jsx`
```jsx
import { useLocation, useNavigate } from 'react-router'
import { useAuth } from '../../context API/AuthContext'
import SidebarButton from './SidebarButton'
import confirmAction from '../confirmAction'

function Sidebar({ badges = {} }) {
  const { user, logout } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()

  // Navigation schema organized into logical groups
  const groups = [
    {
      title: 'Overview',
      items: [
        { label: 'Dashboard', path: '/dashboard' },
        { label: 'Sales', path: '/dashboard/sales' },
        { label: 'Salon Acquisition', path: '/dashboard/acquisition', badgeKey: 'acquisition' },
        { label: 'Marketplace', path: '/dashboard/marketplace' },
      ],
    },
    {
      title: 'Operations',
      items: [
        { label: 'Product & Tech', path: '/dashboard/product' },
        { label: 'Customer Success', path: '/dashboard/cs', badgeKey: 'cs' },
      ],
    },
    {
      title: 'Administration',
      items: [
        { label: 'Finance', path: '/dashboard/finance' },
        { label: 'Reports', path: '/dashboard/reports' },
        { label: 'Settings & Team', path: '/dashboard/settings' },
      ],
    },
  ]

  const activePath = location.pathname.toLowerCase().replace(/\/$/, '')

  async function handleLogout() {
    if (!await confirmAction({ title: 'Logout?', text: 'Are you sure you want to end your founder session?', confirmText: 'Logout' })) return
    try {
      await logout()
      navigate('/login', { replace: true })
    } catch {
      navigate('/login', { replace: true })
    }
  }

  const founderName = user?.name || 'Suraj'
  const founderRole = user?.role || 'FOUNDER'

  return (
    <aside className="sidebar">
      {/* Brand Header */}
      <div className="sidebar-brand">
        <div className="sidebar-logo">z</div>
        <div>
          <p className="sidebar-brand-name">ZippSalon</p>
          <p className="sidebar-brand-caption">Founder Command Center</p>
        </div>
      </div>

      {/* Workspace Indicator Card */}
      <div className="sidebar-workspace">
        <div className="sidebar-workspace-icon">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 21V3h12v18M16 9h4v12M8 7h4M8 11h4M8 15h4M2 21h20" />
          </svg>
        </div>
        <div className="sidebar-workspace-details">
          <p className="sidebar-workspace-name">{user?.workspaceName || 'ZippSalon HQ'}</p>
          <p className="sidebar-workspace-caption">Executive Workspace</p>
        </div>
      </div>

      {/* Navigation Groups */}
      <nav className="sidebar-navigation">
        {groups.map((group) => (
          <div key={group.title}>
            <h2 className={group.title === 'Overview' ? 'sidebar-group-title' : 'sidebar-later-group-title'}>
              {group.title}
            </h2>
            {group.items.map((item) => (
              <SidebarButton
                key={item.label}
                label={item.label}
                active={activePath === item.path.toLowerCase()}
                badge={item.badgeKey ? badges[item.badgeKey] : undefined}
                onClick={() => navigate(item.path)}
              />
            ))}
          </div>
        ))}
      </nav>

      {/* Footer Profile & Logout */}
      <div className="sidebar-footer">
        <div className="sidebar-profile" onClick={() => navigate('/dashboard/settings')}>
          <span className="sidebar-avatar">{founderName.charAt(0).toUpperCase()}</span>
          <span className="sidebar-profile-info">
            <span className="sidebar-user-name">{founderName}</span>
            <span className="sidebar-user-role">{founderRole}</span>
          </span>
        </div>
        <button type="button" onClick={handleLogout} className="sidebar-logout">
          Logout
        </button>
      </div>
    </aside>
  )
}

export default Sidebar
```

#### `src/component/layout/Sidebar.css`
```css
@reference "tailwindcss";

@layer utilities {
  .sidebar {
    @apply flex h-dvh w-[248px] overflow-y-auto shrink-0 flex-col bg-[#101828] text-[#CBD5E1] sticky top-0;
  }
  .sidebar::-webkit-scrollbar {
    width: 0px;
  }
  .sidebar-brand {
    @apply flex h-[78px] shrink-0 items-center gap-3 border-b border-white/10 px-5;
  }
  .sidebar-logo {
    @apply flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#2563EB] to-[#7C3AED] text-xl font-extrabold text-white;
  }
  .sidebar-brand-name {
    @apply text-[15px] font-extrabold text-white tracking-tight;
  }
  .sidebar-brand-caption {
    @apply mt-0.5 text-[8px] font-bold tracking-widest text-[#738099] uppercase;
  }
  .sidebar-workspace {
    @apply mx-3 mt-4 flex items-center gap-3 rounded-xl border border-white/10 bg-white/5 p-3;
  }
  .sidebar-workspace-icon {
    @apply flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#2A3C5A] text-[#9DB8FF];
  }
  .sidebar-workspace-details {
    @apply flex-1 min-w-0;
  }
  .sidebar-workspace-name {
    @apply text-[12px] font-bold text-[#EDF1FA] truncate;
  }
  .sidebar-workspace-caption {
    @apply mt-0.5 text-[10px] text-[#79869C];
  }
  .sidebar-navigation {
    @apply px-3 pt-4;
  }
  .sidebar-group-title {
    @apply px-3 pb-2 text-[10px] font-bold tracking-widest text-[#596780] uppercase;
  }
  .sidebar-later-group-title {
    @apply mt-5 px-3 pb-2 text-[10px] font-bold tracking-widest text-[#596780] uppercase;
  }
  .sidebar-footer {
    @apply mt-auto border-t border-white/10 p-3;
  }
  .sidebar-profile {
    @apply flex w-full cursor-pointer items-center gap-3 rounded-lg p-2 text-left hover:bg-[#172337] transition-colors;
  }
  .sidebar-avatar {
    @apply flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-[#F97316] to-[#F43F5E] text-[12px] font-bold text-white;
  }
  .sidebar-profile-info {
    @apply flex-1 min-w-0;
  }
  .sidebar-user-name {
    @apply block text-[12px] font-bold text-white truncate;
  }
  .sidebar-user-role {
    @apply block text-[10px] text-[#7F8BA3] capitalize;
  }
  .sidebar-logout {
    @apply mt-2 w-full cursor-pointer rounded-lg px-3 py-2 text-left text-xs font-semibold text-[#FCA5A5] hover:bg-white/5 transition-colors;
  }
}
```

#### `src/component/layout/SidebarButton.jsx` & `SidebarButton.css`
```jsx
// SidebarButton.jsx
function SidebarButton({ label, active = false, badge, onClick, disabled = false }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-current={active ? 'page' : undefined}
      className={`sidebar-button ${active ? 'sidebar-button-active' : 'sidebar-button-idle'}`}
    >
      <span className="truncate">{label}</span>
      {badge != null && badge > 0 && (
        <span className="sidebar-button-badge">{badge}</span>
      )}
    </button>
  )
}
export default SidebarButton
```
```css
/* SidebarButton.css */
@reference "tailwindcss";

@layer utilities {
  .sidebar-button {
    @apply flex w-full cursor-pointer items-center justify-between rounded-lg px-3 py-2.5 text-left text-[13px] font-semibold transition-colors;
  }
  .sidebar-button-active {
    @apply bg-[#21324C] text-white;
  }
  .sidebar-button-idle {
    @apply text-[#AAB5C8] hover:bg-[#1A263A] hover:text-white;
  }
  .sidebar-button-badge {
    @apply ml-auto rounded-full bg-orange-500/20 px-2 py-0.5 font-mono text-[10px] font-extrabold text-[#F97316];
  }
}
```

---

### 5.2 The Topbar & Header System (`Header.jsx` & `Header.css`)

#### `src/component/layout/Header.jsx`
```jsx
import { useAuth } from '../../context API/AuthContext'
import { useNotifications } from '../../context API/NotificationContext'
import GlobalSearch from '../GlobalSearch'

function Header({ onOpenQuickActions, onOpenZippy, onToggleTheme, theme = 'light' }) {
  const { user } = useAuth()
  const { unreadCount } = useNotifications()

  return (
    <header className="crm-header">
      <div className="crm-header-left">
        <h1 className="crm-header-title">Founder Command Center</h1>
        <GlobalSearch />
      </div>

      <div className="crm-header-actions">
        {/* Zippy AI Launcher */}
        <button type="button" onClick={onOpenZippy} className="crm-header-zippy-btn">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83" />
          </svg>
          Ask Zippy
        </button>

        {/* Quick Actions Launcher */}
        <button type="button" onClick={onOpenQuickActions} className="crm-header-qa-btn">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <path d="M12 5V19M5 12H19" />
          </svg>
          Quick Actions
        </button>

        {/* Notifications Icon Button */}
        <button type="button" aria-label="Notifications" className="crm-header-icon-btn">
          {unreadCount > 0 && <span className="crm-header-dot" />}
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
            <path d="M6 9.5C6 6 8.5 3.5 12 3.5C15.5 3.5 18 6 18 9.5C18 14 19.5 15 19.5 16.5H4.5C4.5 15 6 14 6 9.5Z" />
            <path d="M10 19.5C10.4 20.4 11.1 21 12 21C12.9 21 13.6 20.4 14 19.5" />
          </svg>
        </button>

        {/* Theme Toggle (Light / Dark) */}
        <button type="button" onClick={onToggleTheme} aria-label="Toggle Theme" className="crm-header-icon-btn">
          {theme === 'dark' ? (
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="12" r="5"/><path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/></svg>
          ) : (
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>
          )}
        </button>

        {/* Founder Avatar Chip */}
        <div className="crm-header-founder-chip">
          <span className="crm-header-avatar">
            {user?.name?.charAt(0).toUpperCase() || 'S'}
          </span>
        </div>
      </div>
    </header>
  )
}

export default Header
```

#### `src/component/layout/Header.css`
```css
@reference "tailwindcss";

@layer utilities {
  .crm-header {
    @apply sticky top-0 z-30 flex h-16 items-center justify-between border-b border-[#E2E8F0] bg-white px-6;
  }
  [data-theme="dark"] .crm-header {
    @apply bg-[#111826] border-[#232E45];
  }
  .crm-header-left {
    @apply flex items-center gap-4 flex-1 min-w-0;
  }
  .crm-header-title {
    @apply text-[17px] font-extrabold tracking-tight text-[#0F172A] whitespace-nowrap;
  }
  [data-theme="dark"] .crm-header-title {
    @apply text-[#EAEFF7];
  }
  .crm-header-actions {
    @apply ml-auto flex shrink-0 items-center gap-2.5;
  }
  .crm-header-zippy-btn {
    @apply flex items-center gap-1.5 rounded-[10px] bg-gradient-to-r from-[#2563EB] to-[#7C3AED] px-3.5 py-2 text-[12.5px] font-bold text-white shadow-sm hover:opacity-95 transition-opacity;
  }
  .crm-header-qa-btn {
    @apply flex items-center gap-1.5 rounded-[10px] bg-[#0F172A] px-3.5 py-2 text-[12.5px] font-bold text-white hover:bg-[#1E293B] transition-colors;
  }
  [data-theme="dark"] .crm-header-qa-btn {
    @apply bg-[#1E293B] hover:bg-[#2A3B58];
  }
  .crm-header-icon-btn {
    @apply relative flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[10px] border border-[#E2E8F0] bg-[#F1F5F9] text-[#334155] hover:bg-[#EFF4FF] hover:text-[#2563EB] transition-colors;
  }
  [data-theme="dark"] .crm-header-icon-btn {
    @apply bg-[#161F31] border-[#232E45] text-[#C3CCDC] hover:bg-[#152238] hover:text-[#3B82F6];
  }
  .crm-header-dot {
    @apply absolute top-2 right-2 h-2 w-2 rounded-full border-2 border-white bg-[#DC2626];
  }
  .crm-header-founder-chip {
    @apply flex items-center rounded-[10px] p-0.5;
  }
  .crm-header-avatar {
    @apply flex h-8 w-8 items-center justify-center rounded-[9px] bg-gradient-to-br from-[#F97316] to-[#F43F5E] text-[13px] font-extrabold text-white;
  }
}
```

---

### 5.3 Global Search Component (`GlobalSearch.jsx` & `GlobalSearch.css`)

#### `src/component/GlobalSearch.jsx`
```jsx
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import api from '../Api/api'
import './GlobalSearch.css'

function GlobalSearch() {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [results, setResults] = useState({ salons: [], invoices: [], tickets: [], executives: [] })
  const containerRef = useRef(null)
  const navigate = useNavigate()

  useEffect(() => {
    function handleClickOutside(e) {
      if (!containerRef.current?.contains(e.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', handleClickOutside)
    return () => document.removeEventListener('pointerdown', handleClickOutside)
  }, [])

  // Keyboard shortcut: ⌘K or Ctrl+K opens and focuses search
  useEffect(() => {
    function handleKeyDown(e) {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault()
        containerRef.current?.querySelector('input')?.focus()
        setOpen(true)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  // Debounced search trigger (250ms)
  useEffect(() => {
    if (query.trim().length < 2) {
      setResults({ salons: [], invoices: [], tickets: [], executives: [] })
      return
    }
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      setLoading(true)
      try {
        const res = await api.get('/search', {
          params: { q: query.trim(), 'types[]': ['salons', 'invoices', 'tickets', 'executives'], limit: 5 },
          signal: controller.signal,
        })
        setResults(res.data?.data || { salons: [], invoices: [], tickets: [], executives: [] })
      } catch (err) {
        if (!controller.signal.aborted) console.error('Search error', err)
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }, 250)

    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [query])

  const totalHits = Object.values(results).reduce((acc, arr) => acc + (arr?.length || 0), 0)

  return (
    <div className="global-search" ref={containerRef}>
      <div className="global-search-form">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-slate-400">
          <circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" />
        </svg>
        <input
          type="search"
          placeholder="Search salons, invoices, tickets, executives..."
          value={query}
          onChange={(e) => { setQuery(e.target.value); setOpen(true) }}
          onFocus={() => setOpen(true)}
        />
        <span className="global-search-kbd">⌘K</span>
      </div>

      {open && query.trim().length >= 2 && (
        <div className="global-search-results">
          {loading && <p className="global-search-message">Searching...</p>}
          {!loading && totalHits === 0 && (
            <p className="global-search-message">No results found for "{query}".</p>
          )}
          {!loading && (
            <>
              {results.salons?.length > 0 && (
                <div className="global-search-group">
                  <h2>Salons ({results.salons.length})</h2>
                  {results.salons.map((s) => (
                    <button key={s.id} type="button" className="global-search-result" onClick={() => { setOpen(false); navigate(`/dashboard/acquisition?salonId=${s.id}`) }}>
                      <span className="global-search-avatar search-avatar-salons">{s.title.charAt(0)}</span>
                      <div className="global-search-result-text">
                        <strong>{s.title}</strong>
                        <small>{s.subtitle}</small>
                      </div>
                    </button>
                  ))}
                </div>
              )}
              {results.invoices?.length > 0 && (
                <div className="global-search-group">
                  <h2>Invoices ({results.invoices.length})</h2>
                  {results.invoices.map((inv) => (
                    <button key={inv.id} type="button" className="global-search-result" onClick={() => { setOpen(false); navigate(`/dashboard/finance`) }}>
                      <span className="global-search-avatar">₹</span>
                      <div className="global-search-result-text">
                        <strong>{inv.title}</strong>
                        <small>{inv.subtitle}</small>
                      </div>
                    </button>
                  ))}
                </div>
              )}
              {results.tickets?.length > 0 && (
                <div className="global-search-group">
                  <h2>Tickets ({results.tickets.length})</h2>
                  {results.tickets.map((t) => (
                    <button key={t.id} type="button" className="global-search-result" onClick={() => { setOpen(false); navigate(`/dashboard/cs`) }}>
                      <span className="global-search-avatar search-avatar-tickets">#</span>
                      <div className="global-search-result-text">
                        <strong>{t.title}</strong>
                        <small>{t.subtitle}</small>
                      </div>
                    </button>
                  ))}
                </div>
              )}
              {results.executives?.length > 0 && (
                <div className="global-search-group">
                  <h2>Executives ({results.executives.length})</h2>
                  {results.executives.map((exec) => (
                    <button key={exec.id} type="button" className="global-search-result" onClick={() => { setOpen(false); navigate(`/dashboard/sales`) }}>
                      <span className="global-search-avatar search-avatar-executives">{exec.title.charAt(0)}</span>
                      <div className="global-search-result-text">
                        <strong>{exec.title}</strong>
                        <small>{exec.subtitle}</small>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}

export default GlobalSearch
```

#### `src/component/GlobalSearch.css`
```css
.global-search { position: relative; flex: 1; min-width: 140px; max-width: 360px; }
.global-search-form { display: flex; align-items: center; gap: 8px; height: 38px; padding: 0 12px; background: #F1F5F9; border: 1px solid #E2E8F0; border-radius: 10px; transition: border-color .15s, box-shadow .15s; }
.global-search-form:focus-within { border-color: #9BB3EE; box-shadow: 0 0 0 3px #EEF3FF; background: #FFF; }
.global-search-form input { width: 100%; min-width: 0; border: 0; background: transparent; color: #0F172A; outline: none; font-size: 13px; font-family: 'Inter', sans-serif; }
.global-search-kbd { font-family: 'IBM Plex Mono', monospace; font-size: 10px; border: 1px solid #CBD5E1; border-radius: 5px; padding: 1px 5px; color: #64748B; flex-shrink: 0; }
.global-search-results { position: absolute; top: calc(100% + 8px); left: 0; z-index: 50; width: 100%; max-height: 420px; overflow-y: auto; background: #FFF; border: 1px solid #E2E8F0; border-radius: 12px; box-shadow: 0 12px 35px rgba(15,23,42,0.12); }
.global-search-message { padding: 16px; font-size: 12px; color: #64748B; text-align: center; }
.global-search-group { border-bottom: 1px solid #F1F5F9; padding: 6px; }
.global-search-group:last-child { border-bottom: 0; }
.global-search-group h2 { padding: 6px 8px; color: #8995A8; font-size: 9px; font-weight: 700; text-transform: uppercase; letter-spacing: .08em; }
.global-search-result { display: flex; align-items: center; gap: 10px; width: 100%; padding: 8px 8px; border: 0; border-radius: 8px; background: transparent; text-align: left; cursor: pointer; }
.global-search-result:hover { background: #F5F8FF; }
.global-search-avatar { display: grid; place-items: center; width: 28px; height: 28px; border-radius: 8px; background: #EEF3FF; color: #2563EB; font-size: 11px; font-weight: 700; flex-shrink: 0; }
.search-avatar-salons { background: #F4EFFE; color: #7C3AED; }
.search-avatar-tickets { background: #FEF0EF; color: #DC2626; }
.search-avatar-executives { background: #FFF3EA; color: #F97316; }
.global-search-result-text { flex: 1; min-width: 0; }
.global-search-result-text strong { display: block; color: #0F172A; font-size: 12px; font-weight: 600; }
.global-search-result-text small { display: block; color: #64748B; font-size: 10px; }
```

---

### 5.4 MetricCard Component (`MetricCard.jsx` & `MetricCard.css`)

In the Founder Dashboard, the backend returns raw values and unit tags (`INR`, `count`, `percent`, `months`, `days`, `score`, `rating`).  
**Crucial Architectural Fix:** `direction` (up/down arrow) and `sentiment` (good/bad/neutral) are separated. A falling burn rate is `direction: down` but `sentiment: good` (emerald green). A falling retention is `direction: down` and `sentiment: bad` (red).

#### `src/component/MetricCard.jsx`
```jsx
import { formatCurrency, formatMetricValue } from '../utils/formatters'
import './MetricCard.css'

function MetricCard({
  label,
  value,
  unit = 'count',
  delta,       // { pct: 12.4, direction: 'up' | 'down', sentiment: 'good' | 'bad' }
  spark = [],  // optional array of 7 numbers for sparkline
  tone = 'blue',
  category,
}) {
  const displayValue = unit === 'INR' ? formatCurrency(value) : formatMetricValue(value, unit)

  return (
    <article className={`metric-card metric-${tone}`}>
      <div className="metric-card-top">
        <span className="metric-card-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            {unit === 'INR' ? (
              <><rect x="3" y="5" width="18" height="14" rx="3" /><path d="M3 9h18m-6 5h3" /></>
            ) : unit === 'percent' ? (
              <><path d="m5 19 14-14" /><circle cx="7" cy="7" r="2" /><circle cx="17" cy="17" r="2" /></>
            ) : (
              <><path d="M5 19v-5m7 5V5m7 14v-9M3 21h18" /></>
            )}
          </svg>
        </span>
        {category && <span className="metric-card-category">{category}</span>}
      </div>

      <div className="metric-card-body">
        <strong className="metric-card-value">{displayValue}</strong>
        <h3>{label}</h3>
      </div>

      {delta && (
        <div className={`metric-card-delta delta-${delta.sentiment || 'good'}`}>
          <span className="delta-arrow">{delta.direction === 'up' ? '↑' : '↓'}</span>
          <span className="delta-pct">{delta.pct}%</span>
          <span className="delta-vs">vs prev</span>
        </div>
      )}
    </article>
  )
}

export default MetricCard
```

#### `src/component/MetricCard.css`
```css
.metric-card { min-width: 0; padding: 18px; border: 1px solid #E5EAF1; border-radius: 14px; background: #FFF; box-shadow: 0 3px 12px rgba(21,39,68,0.04); display: flex; flex-direction: column; }
[data-theme="dark"] .metric-card { background: #111826; border-color: #232E45; box-shadow: none; }
.metric-card-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.metric-card-icon { display: grid; place-items: center; width: 36px; height: 36px; flex-shrink: 0; border-radius: 11px; background: #EDF3FF; color: #2563EB; }
.metric-card-icon svg { width: 19px; height: 19px; }
.metric-card-category { color: #8A96A8; font-size: 10px; font-weight: 600; text-transform: uppercase; letter-spacing: .06em; }
.metric-card-value { display: block; margin-top: 14px; color: #0F172A; font-size: clamp(20px, 1.8vw, 28px); font-weight: 800; line-height: 1.2; letter-spacing: -.03em; }
[data-theme="dark"] .metric-card-value { color: #EAEFF7; }
.metric-card h3 { margin: 6px 0 0; font-size: 12px; font-weight: 600; color: #64748B; }
[data-theme="dark"] .metric-card h3 { color: #7C8AA5; }

.metric-card-delta { margin-top: 12px; display: inline-flex; align-items: center; gap: 4px; font-size: 11px; font-weight: 700; width: fit-content; padding: 2px 7px; border-radius: 6px; }
.delta-good { background: #EAFBF1; color: #16A34A; }
.delta-bad { background: #FEF0EF; color: #DC2626; }
.delta-vs { font-size: 9px; font-weight: 500; opacity: .8; }

.metric-purple .metric-card-icon { background: #F4EFFE; color: #7C3AED; }
.metric-orange .metric-card-icon { background: #FFF3EA; color: #F97316; }
.metric-green .metric-card-icon { background: #EAFBF1; color: #16A34A; }
```

---

### 5.5 Shared Data Table (`Table.jsx` & `Table.css`)

#### `src/component/Table.jsx`
```jsx
import LoadingSkeleton from './LoadingSkeleton'
import './Table.css'

function Table({
  columns,
  rows,
  loading = false,
  error = '',
  onRetry,
  emptyMessage = 'No records found.',
  label = 'Records',
  rowKey = 'id',
  minWidth = 600,
}) {
  function renderCell(row, column) {
    if (column.render) return column.render(row)
    return row[column.key] ?? '—'
  }

  return (
    <div className="data-table-scroll">
      <table className="data-table" style={{ minWidth }} aria-label={label} aria-busy={loading}>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.key} scope="col" className={column.headerClassName}>{column.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {loading && (
            <tr>
              <td colSpan={columns.length}>
                <LoadingSkeleton variant="table" label="Loading data..." />
              </td>
            </tr>
          )}

          {!loading && error && (
            <tr>
              <td colSpan={columns.length} className="data-table-message text-red-600">
                <p>{error}</p>
                {onRetry && <button type="button" className="data-table-retry mt-2" onClick={onRetry}>Retry</button>}
              </td>
            </tr>
          )}

          {!loading && !error && rows.length === 0 && (
            <tr>
              <td colSpan={columns.length} className="data-table-message">{emptyMessage}</td>
            </tr>
          )}

          {!loading && !error && rows.map((row) => (
            <tr key={typeof rowKey === 'function' ? rowKey(row) : row[rowKey]}>
              {columns.map((column) => (
                <td key={column.key} className={column.className}>
                  {renderCell(row, column)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default Table
```

#### `src/component/Table.css`
```css
@reference "tailwindcss";

.data-table-scroll { @apply overflow-x-auto; }
.data-table { @apply w-full border-collapse text-left text-xs; }
.data-table thead th { @apply border-y border-slate-200 bg-slate-50 px-5 py-3 text-[10px] font-bold tracking-wide whitespace-nowrap text-slate-500 uppercase; }
[data-theme="dark"] .data-table thead th { @apply bg-[#161F31] border-[#232E45] text-[#7C8AA5]; }
.data-table td { @apply border-b border-slate-100 px-5 py-3.5 align-middle text-slate-700; }
[data-theme="dark"] .data-table td { @apply border-[#232E45] text-[#C3CCDC]; }
.data-table tbody tr { @apply transition-colors hover:bg-blue-50/40; }
[data-theme="dark"] .data-table tbody tr { @apply hover:bg-[#152238]; }
.data-table .data-table-message { @apply py-10 text-center text-slate-400 text-sm; }
.data-table-retry { @apply rounded-lg border border-slate-200 bg-white px-4 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50; }
```

---

### 5.6 Dialogs & Modals (`Modal.jsx` & `Modal.css`)
```jsx
// Modal.jsx
import { useEffect, useId, useRef } from 'react'
import './Modal.css'

function Modal({ title, children, onClose, maxWidth = 'max-w-2xl' }) {
  const dialogRef = useRef(null)
  const titleId = useId()

  useEffect(() => {
    const dialog = dialogRef.current
    if (dialog && !dialog.open) dialog.showModal()
    return () => { if (dialog?.open) dialog.close() }
  }, [])

  return (
    <dialog
      ref={dialogRef}
      className={`shared-modal ${maxWidth}`}
      aria-labelledby={titleId}
      onCancel={(e) => { e.preventDefault(); onClose() }}
    >
      <header className="shared-modal-header">
        <h2 id={titleId}>{title}</h2>
        <button type="button" aria-label="Close dialog" onClick={onClose}>×</button>
      </header>
      <div className="shared-modal-body">{children}</div>
    </dialog>
  )
}
export default Modal
```
```css
/* Modal.css */
@reference "tailwindcss";

.shared-modal { @apply fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%_-_2rem)] overflow-y-auto rounded-xl border border-slate-200 bg-white p-0 text-slate-700 shadow-xl; }
.shared-modal::backdrop { @apply bg-slate-900/50 backdrop-blur-xs; }
.shared-modal-header { @apply sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-slate-200 bg-white px-5 py-4; }
.shared-modal-header h2 { @apply m-0 text-base font-bold text-slate-800; }
.shared-modal-header button { @apply rounded-lg px-2.5 py-0.5 text-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700; }
.shared-modal-body { @apply p-5; }
```

---

### 5.7 Loading Skeletons (`LoadingSkeleton.jsx` & `LoadingSkeleton.css`)
```jsx
// LoadingSkeleton.jsx
import './LoadingSkeleton.css'

function LoadingSkeleton({ variant = 'list', label = 'Loading content' }) {
  const count = variant === 'table' ? 5 : variant === 'cards' ? 6 : 4
  return (
    <div className={`skeleton-loading skeleton-${variant}`} role="status" aria-busy="true">
      <span className="sr-only">{label}</span>
      <div className="skeleton-content" aria-hidden="true">
        {Array.from({ length: count }, (_, i) => (
          <div className="skeleton-item" key={i}>
            <span className="skeleton-shape skeleton-short" />
            <span className="skeleton-shape skeleton-long" />
          </div>
        ))}
      </div>
    </div>
  )
}
export default LoadingSkeleton
```
```css
/* LoadingSkeleton.css */
@reference "tailwindcss";

@layer components {
  .skeleton-shape { @apply relative block overflow-hidden rounded-md bg-slate-200; }
  .skeleton-shape::after {
    content: ''; position: absolute; inset: 0;
    background: linear-gradient(90deg, transparent, rgba(255,255,255,0.75), transparent);
    transform: translateX(-100%);
    animation: skeleton-shimmer 1.5s ease-in-out infinite;
  }
  .skeleton-loading { @apply w-full p-4; }
  .skeleton-content { @apply grid gap-3; }
  .skeleton-item { @apply flex flex-col gap-2 rounded-xl border border-slate-100 p-4; }
  .skeleton-short { @apply h-3 w-1/3; }
  .skeleton-long { @apply h-4 w-full; }
  .skeleton-table .skeleton-content { @apply gap-0; }
  .skeleton-table .skeleton-item { @apply border-0 border-b border-slate-100 rounded-none py-3.5; }
}
@keyframes skeleton-shimmer { 100% { transform: translateX(100%); } }
```

---

### 5.8 Pagination & SearchableSelect
- `Pagination.jsx`: Renders `total records · Page X of Y` with disabled checks on `page <= 1` and `page >= pages`.
- `confirmAction.js`: Integrates `sweetalert2` fire with `#3569e8` confirm button, targeting `document.querySelector('dialog[open]') || document.body`.

---

## 6. API Consumption & Backend Integration Architecture

The backend communication follows a rock-solid, production-tested architecture implemented in `zippSalon`.

### 6.1 Central Axios Client with Token Refresh Queue (`src/Api/api.js`)
```javascript
import axios from 'axios'
import toast from 'react-hot-toast'

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1',
  timeout: 25000,
  headers: {
    'Content-Type': 'application/json',
  },
})

export const AUTH_CHANGED_EVENT = 'auth-session-changed'

let refreshPromise = null

function readSession() {
  try {
    return JSON.parse(localStorage.getItem('auth'))
  } catch {
    return null
  }
}

function expireSession() {
  const hadSession = Boolean(localStorage.getItem('auth'))
  localStorage.removeItem('auth')
  window.dispatchEvent(new Event(AUTH_CHANGED_EVENT))
  if (hadSession) toast.error('Your founder session expired. Please log in again.', { id: 'session-expired' })
}

async function refreshAccessToken(session) {
  try {
    // Direct call avoids triggering the axios interceptor on itself
    const response = await axios.post('/auth/refresh', {
      refreshToken: session.refreshToken,
    }, { baseURL: api.defaults.baseURL, timeout: 25000 })

    const tokens = response.data?.data
    if (!tokens?.accessToken || !tokens?.refreshToken) {
      throw new Error('Refresh response missing token pair.')
    }

    const current = readSession()
    const updated = {
      ...current,
      token: tokens.accessToken,
      refreshToken: tokens.refreshToken,
    }
    localStorage.setItem('auth', JSON.stringify(updated))
    window.dispatchEvent(new Event(AUTH_CHANGED_EVENT))
    return updated.token
  } catch (error) {
    if ([400, 401, 403].includes(error.response?.status)) {
      expireSession()
    }
    throw error
  }
}

// 1. Request Interceptor: Attach Bearer Token & User ID
api.interceptors.request.use((config) => {
  const auth = readSession()
  if (auth?.token && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${auth.token}`
    config._sessionUserId = auth.user?.id
  }
  return config
})

// 2. Response Interceptor: 401 Interception & Queued Re-auth
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config
    const authEndpoints = ['/auth/login', '/auth/logout', '/auth/refresh']
    if (error.response?.status !== 401 || !originalRequest || originalRequest.skipAuthRefresh ||
        originalRequest.signal?.aborted || authEndpoints.some(ep => originalRequest.url?.includes(ep))) {
      throw error
    }

    const session = readSession()
    if (!session?.token || originalRequest._sessionUserId !== session.user?.id) throw error

    if (originalRequest._retry || !session.refreshToken) {
      expireSession()
      throw error
    }
    originalRequest._retry = true

    if (!refreshPromise) {
      refreshPromise = refreshAccessToken(session).finally(() => { refreshPromise = null })
    }

    const newToken = await refreshPromise
    originalRequest.headers.Authorization = `Bearer ${newToken}`
    return api(originalRequest)
  }
)

export default api
```

---

### 6.2 Authentication & Session Lifecycle (`AuthContext.jsx`)
`AuthContext` provides:
1. `auth`: `{ user, token, refreshToken, permissions, preferences }`
2. `isAuthenticated`: Boolean
3. `login({ email, password })`: Calls `POST /auth/login`, stores session, loads `/auth/me` and `/me/preferences`.
4. `logout()`: Calls `POST /auth/logout` and purges `localStorage.auth`.
5. `toggleTheme()`: Swaps light/dark, sets `data-theme` on `document.documentElement`, and persists via `PUT /me/preferences`.

---

### 6.3 Error Handling & Data Formatting Helpers
Create `src/utils/formatters.js`:
```javascript
// Rupee Formatter: Converts raw INR to Lakhs (₹X.XX L) or Crores (₹X.XX Cr)
export function formatCurrency(amount) {
  const val = Number(amount) || 0
  if (Math.abs(val) >= 10000000) {
    return `₹${(val / 10000000).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Cr`
  }
  if (Math.abs(val) >= 100000) {
    return `₹${(val / 100000).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} L`
  }
  return val.toLocaleString('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })
}

// Formats metric units: count, percent, months, days, score
export function formatMetricValue(value, unit) {
  const num = Number(value) || 0
  if (unit === 'percent') return `${num.toFixed(1)}%`
  if (unit === 'months') return `${num.toFixed(1)} mos`
  if (unit === 'days') return `${Math.round(num)} d`
  if (unit === 'score' || unit === 'rating') return num.toFixed(1)
  return num.toLocaleString('en-IN')
}

// Converts ISO 8601 timestamp (+05:30) to human date string
export function formatDate(isoString) {
  if (!isoString) return '—'
  return new Date(isoString).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}
```

---

## 7. Screen-by-Screen Implementation Blueprint (Founder Dashboard)

The Founder Dashboard contains **9 Core Views** + **Global Overlays**. Here is the specification for each:

### 7.1 Layout Shell & Navigation Routing
- Route path: `/dashboard` wraps all views.
- Shell component: `Dashboard.jsx` mounts `<Sidebar />` on the left and `<Header />` + `<Outlet />` on the right.
- Badge synchronization: Sidebar receives `badges: { acquisition: count, cs: count }` from `FounderDashboardContext`.

---

### 7.2 View 1: Dashboard Home & Calendar (`/dashboard`)
- **Range Control:** `Today` | `7D` | `30D` | `QTD` (default `30D` per spec).
- **18 KPI Cards (3 Groups from `GET /founder/dashboard/kpis?range=...`):**
  1. *Today's Traction:* `revenue_today` (INR), `bookings_today` (count), `gmv_today` (INR), `new_salons_today` (count), `new_customers_today` (count), `renewals_today` (count).
  2. *Growth & Financial:* `mrr` (INR), `arr` (INR), `burn_rate` (INR), `cash_in_bank` (INR), `cash_runway_months` (months), `outstanding_payments` (INR).
  3. *Platform & Operations:* `active_salons` (count), `inactive_salons` (count), `pending_go_live` (count), `trial_users` (count), `conversion_rate` (percent), `customer_retention` (percent).
- **Charts:**
  - *Monthly Revenue vs Target:* Grouped bar chart (`GET /founder/dashboard/revenue-vs-target`) with headline `₹1.38Cr (+11.3% vs previous month)`.
  - *MRR Trend Line:* Line chart (`GET /founder/dashboard/mrr-trend`).
  - *Growth Trend Line:* Dual-axis line chart (`GET /founder/dashboard/growth-trend`), Salons on left axis, Customers on right axis.
  - *Revenue Mix Doughnut:* Doughnut chart (`GET /founder/dashboard/revenue-mix`) showing Staff Subscription, Marketplace, Payment Gateway, Consumer App.
  - *Funnel Mini:* 5-stage cumulative funnel bars (`GET /founder/dashboard/funnel`).
  - *Renewal Forecast:* Stacked bars for 0-30, 31-60, 61-90 days (`GET /founder/dashboard/renewal-forecast`).
- **Right Column Panels:**
  - *Zippy Insights Card:* Generated insights list (`GET /founder/dashboard/insights`).
  - *Critical Alerts Card:* Open alerts with severity dot & count (`GET /founder/dashboard/alerts`).
  - *Founder Calendar Card:* Today's agenda with "+ Add Event" modal (`GET/POST /founder/calendar`).

---

### 7.3 View 2: Sales Command (`/dashboard/sales`)
- **Period Filter:** `This Quarter` | `Last Quarter` | `YTD`.
- **6 KPIs (`GET /founder/sales/kpis?period=...`):** Total Leads, Qualified Leads, Demos Scheduled, In Negotiation, Won, Lost.
- **Charts:**
  - *Full Pipeline Funnel:* Cumulative funnel stage breakdown (`GET /founder/sales/funnel`).
  - *Forecast vs Won:* Revenue Forecast (dashed line) vs Closed-Won (solid line) (`GET /founder/sales/forecast-vs-won`).
- **Leaderboard Table (`GET /founder/sales/leaderboard`):**
  - Columns: Rank, Executive Name, Region, Deals Won, Revenue (INR), Quota Attainment (`%` with visual progress bar).

---

### 7.4 View 3: Salon Acquisition (`/dashboard/acquisition`)
- **6 KPIs (`GET /founder/acquisition/kpis`):** Salons Waiting, KYC Pending, Agreement Pending, QC Pending, Go Live Pending, Avg Onboarding Time.
- **Charts:**
  - *Onboarding Stage Breakdown:* Horizontal count bars (`GET /founder/acquisition/funnel`).
  - *Avg Days in Stage:* Bar chart (`GET /founder/acquisition/onboarding-time`).
- **Salons in Pipeline Table (`GET /founder/acquisition/salons`):**
  - Columns: Salon Name, City, Stage Badge, Days in Stage, Owner, Status (`on_track` [green] vs `delayed` [red]).
  - Action button on QC Pending rows: **"Approve QC"** triggers modal calling `PUT /founder/acquisition/salons/:id/qc`.

---

### 7.5 View 4: Customer Success (`/dashboard/cs`)
- **6 KPIs (`GET /founder/cs/kpis`):** NPS, Support Tickets Open, Escalations, Training Pending, Low Health Accounts, Renewals Due (30d).
- **Charts:**
  - *NPS Trend Line:* Monthly Net Promoter Score (`GET /founder/cs/nps-trend`).
  - *Tickets & SLA Breaches:* Bar and line combo (`GET /founder/cs/tickets-trend`).
- **Low Health Accounts Table (`GET /founder/cs/low-health-accounts?threshold=55`):**
  - Columns: Salon Name, City, Health Score (0-100 visual bar), NPS, Renewal Due, Action (`Call Scheduled`, `Needs outreach`).
  - Action button triggers next action dialog (`PUT /founder/cs/accounts/:salonId/action`).

---

### 7.6 View 5: Product & Tech (`/dashboard/product`)
- **6 KPIs (`GET /founder/product/kpis`):** Active CRM Users, DAU, MAU, Bookings via App, Avg App Rating, Crash Rate.
- **Charts:**
  - *DAU & MAU Trend:* Dual-axis line chart (`GET /founder/product/dau-mau`).
  - *Bookings Split:* Stacked bar chart: App vs CRM Walk-in (`GET /founder/product/bookings-split`).
- **Engineering Health Card Block (`GET /founder/product/engineering-health`):**
  - Display cards: API Health (`99.97%`), Server Uptime (`99.99%`), Sprint Progress (`68%`), Crash Rate (`0.04%`), Release Version (`v3.4.2`), Critical Bugs Open (`2`).

---

### 7.7 View 6: Finance & P&L (`/dashboard/finance`)
- **Granularity Filter:** `Monthly` | `Quarterly`.
- **6 KPIs (`GET /founder/finance/kpis`):** Monthly Revenue, Monthly Expense, Net Profit, GST Liability, Outstanding Receivables, Payroll.
- **Charts:**
  - *P&L Bars:* Monthly Revenue vs Expense vs Net Profit (`GET /founder/finance/pnl`).
  - *Cash Runway Projection:* 12-month forward forecast with scenario tabs: Base, Best, Worst (`GET /founder/finance/runway-projection`).
- **Monthly Financial Summary Table (`GET /founder/finance/summary`):**
  - Columns: Period, Revenue, Expense, Profit, GST Liability, GST Status (Filed / Pending / Overdue), Invoice Link.
- **Action:** "Create Invoice" modal calling `POST /founder/finance/invoices`.

---

### 7.8 View 7: Marketplace (`/dashboard/marketplace`)
- **6 KPIs (`GET /founder/marketplace/kpis`):** Orders (MTD), Commission Earned, Products Sold, Top Vendors Active, Settlement Pending, GMV (MTD).
- **Charts:**
  - *GMV Trend:* Monthly Gross Merchandise Value (`GET /founder/marketplace/gmv-trend`).
  - *Top Categories:* Horizontal bar breakdown (`GET /founder/marketplace/categories`).
- **Top Vendors Table (`GET /founder/marketplace/vendors`):**
  - Columns: Vendor Name, Category, Orders, Commission Earned, Settlement Status (Paid / Pending).

---

### 7.9 View 8: Reports Catalogue (`/dashboard/reports`)
- **Report Cards (`GET /founder/reports`):**
  - Daily Digest (Auto 8 AM IST), Weekly Executive Summary (Mondays), Monthly Board Pack, Quarterly Investor Letter, Annual Report.
- **Actions:**
  - Instant Download: `GET /founder/reports/:type/download?format=pdf`
  - On-Demand Generation: `POST /founder/reports/generate` -> polls `GET /founder/reports/jobs/:jobId` every 3 seconds until `status: 'done'`.
  - Email Report Modal: `POST /founder/reports/email`.

---

### 7.10 View 9: Settings & Team (`/dashboard/settings`)
- **Workspace Settings Card (`GET/PUT /settings/workspace`):** Workspace Name, Logo URL, Timezone, Currency.
- **Team Management Table (`GET /settings/team`):** Seat Usage indicator, Add Member modal (`POST /users`), Edit Member (`PUT /users/:id`), Deactivate (`DELETE /users/:id`).
- **Notification Channels (`GET/PUT /settings/notification-channels`):** Email, WhatsApp, SMS, Push switches.

---

### 7.11 Global Drawer: Zippy AI Assistant
- Triggered by Topbar "Ask Zippy" button or Sidebar AI prompt.
- Slides out as a 420px drawer from the right.
- Fetches suggestion chips from `GET /zippy/suggestions`.
- Chat input posts to `POST /zippy/ask` with payload `{ question: string }`.
- Displays streaming or formatted answer, timestamp, and `isEstimate` badge when the answer is a predictive projection.

---

### 7.12 Global Modal: Quick Actions (7 Actions)
Triggered by Topbar "Quick Actions" button. Opens a clean grid modal offering:
1. **Add Salon:** Name, owner, mobile, email, city, address, gst, plan -> `POST /salons`
2. **Schedule Meeting:** Title, start, end, attendees -> `POST /founder/calendar`
3. **Approve QC:** Salon selector, decision, notes -> `PUT /founder/acquisition/salons/:id/qc`
4. **Generate Report:** Report type, period, format -> `POST /founder/reports/generate`
5. **Send WhatsApp Campaign:** Template selector, segment filter -> `POST /campaigns/whatsapp`
6. **Create Invoice:** Salon selector, items list, GST% -> `POST /founder/finance/invoices`
7. **Launch New Feature:** Feature key, rollout %, target audience -> `POST /founder/product/launches`

---

## 8. Chart.js Integration & Data Visualization Patterns

Both applications use **Chart.js** via `react-chartjs-2` for crisp, hardware-accelerated dashboard charting.

### Chart Defaults & Palette Helper
Create `src/utils/chartDefaults.js`:
```javascript
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  PointElement,
  LineElement,
  ArcElement,
  Title,
  Tooltip,
  Legend,
  Filler,
} from 'chart.js'

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  PointElement,
  LineElement,
  ArcElement,
  Title,
  Tooltip,
  Legend,
  Filler
)

export const chartColors = {
  blue: '#2563EB',
  blueLight: '#93C5FD',
  purple: '#7C3AED',
  purpleLight: '#C4B5FD',
  orange: '#F97316',
  green: '#16A34A',
  line: '#E2E8F0',
  textMuted: '#64748B',
}

export const defaultOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: {
      position: 'top',
      labels: {
        boxWidth: 12,
        font: { family: 'Inter', size: 11, weight: 600 },
        color: '#64748B',
      },
    },
    tooltip: {
      backgroundColor: '#0F172A',
      titleFont: { family: 'Inter', size: 12, weight: 700 },
      bodyFont: { family: 'Inter', size: 11 },
      padding: 10,
      cornerRadius: 8,
    },
  },
  scales: {
    x: {
      grid: { display: false },
      ticks: { font: { family: 'Inter', size: 10 }, color: '#8A96A8' },
    },
    y: {
      grid: { color: '#F1F5F9' },
      ticks: { font: { family: 'Inter', size: 10 }, color: '#8A96A8' },
    },
  },
}
```

---

## 9. AI Agent Prompt Scaffolding Playbook

Give this sequence of prompts to your AI agent (Cursor / Windsurf / Claude Code) to build out the project incrementally:

### Prompt 1: Project Scaffolding & Design Foundation
> "Initialize the project according to `FOUNDER_DASHBOARD_AGENT_HANDOFF.md`. Setup `package.json` with React 19, Vite, Tailwind CSS v4, Axios, React Router v7, and Chart.js. Configure `vite.config.js` with `@tailwindcss/vite`. Create `src/index.css` containing the CSS variables, font families, and utility layers. Scaffold the folder structure matching Section 3."

### Prompt 2: Core Shared UI Components
> "Generate the core shared component library matching Section 5 of `FOUNDER_DASHBOARD_AGENT_HANDOFF.md`: `Sidebar.jsx`, `Sidebar.css`, `SidebarButton.jsx`, `SidebarButton.css`, `Header.jsx`, `Header.css`, `GlobalSearch.jsx`, `GlobalSearch.css`, `MetricCard.jsx`, `MetricCard.css`, `Table.jsx`, `Table.css`, `Modal.jsx`, `Modal.css`, and `LoadingSkeleton.jsx`. Ensure exact CSS classes and hover/focus ergonomics are respected."

### Prompt 3: API Client & Auth Provider
> "Implement `src/Api/api.js` and `src/context API/AuthContext.jsx` matching Section 6 of `FOUNDER_DASHBOARD_AGENT_HANDOFF.md`. Include the automatic 401 token refresh promise queue, request authorization header injection, `AUTH_CHANGED_EVENT` synchronization, and `formatters.js` for Rupee currency and metric values."

### Prompt 4: Dashboard Home View & Calendar
> "Build `src/pages/dashboard/DashboardHome.jsx` and `DashboardHome.css` for View 1. Connect to endpoints `GET /founder/dashboard/summary`, `GET /founder/dashboard/kpis`, `GET /founder/dashboard/revenue-vs-target`, `GET /founder/dashboard/mrr-trend`, `GET /founder/dashboard/growth-trend`, `GET /founder/dashboard/revenue-mix`, `GET /founder/dashboard/funnel`, `GET /founder/dashboard/alerts`, and `GET /founder/calendar`. Render the 18 MetricCards, 4 Chart.js charts, and right-column alert and calendar panels."

### Prompt 5: Sales, Acquisition & Customer Success Views
> "Implement the Sales (`/dashboard/sales`), Acquisition (`/dashboard/acquisition`), and Customer Success (`/dashboard/cs`) views matching Sections 7.3, 7.4, and 7.5. Build the pipeline funnels, the Leaderboard table, the Salons in Pipeline table with QC Approval modal, and the Low Health Accounts table with outreach triggers."

### Prompt 6: Finance, Marketplace, Reports & Settings
> "Implement Finance (`/dashboard/finance`), Marketplace (`/dashboard/marketplace`), Reports (`/dashboard/reports`), and Settings (`/dashboard/settings`) views matching Sections 7.6 through 7.10. Include the cash runway scenario projection, invoice creation modal, async report job poller, and team member management table."

### Prompt 7: Global Overlays (Zippy AI, Quick Actions, Theme Toggle)
> "Implement the Zippy AI 420px slide-out drawer, the 7-action Quick Actions modal, notifications dropdown, and theme switcher syncing with `[data-theme='dark']`."

