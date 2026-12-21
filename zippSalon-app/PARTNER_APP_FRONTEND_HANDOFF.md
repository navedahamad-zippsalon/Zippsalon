# Partner App Frontend Handoff

## Goal

Build the partner-facing mobile app against the shared ZippSalon backend. Keep the same project shape and conventions as the customer app so both frontends are familiar to maintain, while keeping partner-specific screens, API calls, theme choices, and product behavior in the partner app.

Reference app: `ZippSalon-Consumer-App/zippSalon-app/` (Expo + React Native).

## Stack and conventions to mirror

- Expo / React Native JavaScript app. The reference currently uses Expo SDK 58, React Native 0.88, React Navigation 7, Axios, and TanStack Query 5. Align the new app's Expo-compatible versions with the reference when creating it.
- Keep the root entry points: `index.js` registers `App.js`; `App.js` owns app-wide providers and the root navigation container.
- Use React Navigation. Keep navigators in `src/navigation/` and screens in `src/screens/`.
- Use one shared Axios instance in `src/api/client.js`; put endpoint-specific functions in small modules under `src/api/`.
- Keep shared UI in `src/components/`, reusable stateful logic in `src/hooks/`, app-wide design tokens in `src/theme/`, and small pure helpers in `src/utils/`.
- Follow the local `AGENTS.md` guidance: mobile-first, cross-platform, readable code; check the Expo SDK's versioned docs before using Expo APIs.

## Suggested initial folder structure

```text
partner-app/
├── App.js
├── index.js
├── app.json
├── package.json
├── AGENTS.md
├── assets/
└── src/
    ├── api/
    │   ├── client.js
    │   ├── tokenStore.js
    │   ├── auth.js
    │   ├── partner.js
    │   ├── services.js
    │   ├── bookings.js
    │   ├── payouts.js
    │   └── index.js
    ├── components/
    │   ├── index.js
    │   └── ... shared partner-app UI components
    ├── hooks/
    │   ├── index.js
    │   ├── useAuth.js
    │   └── ... reusable hooks
    ├── navigation/
    │   ├── RootNavigator.jsx
    │   ├── TabNavigator.jsx
    │   └── ref.js                 # only if navigation needs an external ref
    ├── screens/
    │   ├── auth/
    │   ├── dashboard/
    │   ├── bookings/
    │   ├── services/
    │   ├── staff/
    │   ├── schedule/
    │   ├── payouts/
    │   └── profile/
    ├── theme/
    │   ├── colors.js
    │   ├── fonts.js
    │   └── index.js
    └── utils/
        ├── index.js
        ├── format.js
        └── validate.js
```

The feature folders above are a starting point for partner workflows. Add, rename, or remove them to match the product scope, while preserving the same top-level organization and keeping screens grouped by feature.

## App wiring

1. `index.js` registers `App.js` with Expo.
2. `App.js` sets up the app-wide providers (safe area, query client, auth, toast if used, and `NavigationContainer`) and renders the root navigator.
3. `src/navigation/RootNavigator.jsx` switches between the signed-out auth flow and the signed-in app.
4. A signed-in navigator can expose the partner's main tabs, with secondary flows (for example booking details or editing a service) on a stack.
5. Screens call hooks or API modules; keep raw endpoint details out of UI components.

The customer app uses an auth context in `src/hooks/useAuth.js`, token persistence in `src/api/tokenStore.js`, an Axios client in `src/api/client.js`, and separate auth/feature API modules. Use that pattern, but agree with the backend owner on partner login, token claims, roles, and endpoint contracts before implementing each flow.

## Backend integration

- Both apps use the same backend service, but they represent different actors. Do not reuse customer-only endpoints or assume customer response shapes apply to partner accounts.
- Confirm with the backend owner: partner authentication and onboarding, role/permission checks, partner resource IDs, request/response examples, pagination, upload behavior, and error formats.
- Keep the API base URL configurable with `EXPO_PUBLIC_API_URL` for local, staging, and production environments. Do not hard-code a developer machine's LAN address into the partner app.
- Attach the partner access token in the shared client and handle expired sessions centrally. Store secrets using the same secure-storage approach as the reference app.
- Use feature API modules such as `services.js`, `bookings.js`, and `payouts.js`; add modules only for backend domains the app actually uses.
- Treat backend API documentation or agreed example payloads as the contract. Avoid inventing routes or fields in the frontend.

## UI consistency

Match the customer app's code organization and component practices, not necessarily its customer-facing design. Partners may need a distinct visual hierarchy for operational tasks. Establish reusable tokens in `src/theme/`, then build common controls in `src/components/` and keep feature-specific UI beside its screens where appropriate.

## First implementation steps

1. Create the Expo app and establish the folders above.
2. Copy the structural patterns from the customer app for `App.js`, the navigation setup, the auth context, token storage, and API client; adapt identifiers and partner auth behavior.
3. Agree the first partner workflow and API contract with the backend owner (a practical starting slice is sign-in → dashboard → view/update bookings).
4. Implement that vertical slice with screen files under the corresponding feature folder and endpoint calls under `src/api/`.
5. Keep naming consistent: PascalCase screen/component files, `useX` hook names, and lower camel case API module filenames, following the existing app.

## Reference locations

- App bootstrap and providers: `App.js`
- Root and tab navigation: `src/navigation/RootNavigator.jsx`, `src/navigation/TabNavigator.jsx`
- API client and auth API: `src/api/client.js`, `src/api/auth.js`
- Auth state and persistence: `src/hooks/useAuth.js`, `src/api/tokenStore.js`
- Shared components, theme, and helpers: `src/components/`, `src/theme/`, `src/utils/`
- Project-specific guidance: `AGENTS.md`
