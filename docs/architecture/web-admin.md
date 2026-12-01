# Web Admin (`apps/web`)

Next.js 16 App Router, React 19, Tailwind v4 (`@theme inline` coffee palette in
`globals.css`), Leaflet / react-leaflet for maps, `@supabase/ssr` for auth. Deployed on
Vercel. Users are managers and the CEO (`canAccessAdminApp`: active **and** manager/CEO).

## Auth and session

- **`apps/web/proxy.ts`** is Next 16's renamed `middleware.ts`; it exports `proxy`. It refreshes the Supabase session on every request and redirects unauthenticated visitors away from protected paths. Public prefixes: `/login`, `/auth`, `/forgot-password`, `/reset-password`. Marketing pages and `/survey/[token]` are also reachable without login.
- **Route handlers.** `/auth/callback` handles OAuth/PKCE. `/auth/recovery` handles password-recovery `token_hash` links.
- **Page and action guards** in `src/lib/auth/`:
  - `getCurrentUserProfile()` loads the `users` row for the session user.
  - `requireAdmin()` redirects to `/login` unless `canAccessAdminApp`.
  - `requireRouteManager()`, `requireInventoryManager()` and `requireUserManager()` are role-specific wrappers, all backed by `packages/types/src/permissions.ts`.

## Supabase clients

| File | Key | Use |
| --- | --- | --- |
| `src/lib/supabase/client.ts` | anon | Browser components |
| `src/lib/supabase/server.ts` | anon + session cookies | Server Components / Actions / Route Handlers, created per request. RLS applies. |
| `src/lib/supabase/admin.ts` | **service role** | Privileged server-side writes. Bypasses RLS. |

Modules that use the **admin** client today:
- `lib/routes/route-service.ts`
- `lib/routes/route-template-service.ts`
- `lib/routes/route-template-exception-service.ts`
- `lib/clients/client-service.ts`
- `lib/inventory/inventory-service.ts`
- `lib/inventory/inventory-product-management-service.ts`
- `lib/users/user-service.ts`
- `lib/warehouses/warehouse-service.ts`
- `lib/survey/survey-service.ts`
- `app/survey/[token]/actions.ts`

Because these bypass RLS, any region scoping for managers has to be done in code. See
[known-gaps.md](known-gaps.md#web-admin-uses-the-service-role-for-route-and-client-data).

## Pages

Navigation (`src/components/layout/navigation.config.ts`) groups the dashboard into
Operations, Inventory, Management and Reports.

| Path | Feature | Data source |
| --- | --- | --- |
| `/`, `/how-it-works`, `/get-started` | Marketing pages | static |
| `/login`, `/forgot-password`, `/reset-password/*` | Auth and recovery | Supabase Auth |
| `/dashboard` | Home: grouped navigation cards | — |
| `/dashboard/routes` | One-off routes: create, filter/search/paginate, cancel (`cancel_operational_route`), **multi-machine stops** (add via `create_multi_machine_route_stop`, reorder, remove), map preview + Google Maps link | admin client |
| `/dashboard/routes/templates` | Recurring templates: weekdays, stops (single machine per stop in the UI), activate/deactivate, date exceptions (skip / driver override), per-date stop add/remove | admin client + template RPCs |
| `/dashboard/service` | Technical tickets: status cards, assign tech, resolve | server client (RLS) |
| `/dashboard/service/visits` | Recent service visits (latest 20 stops with `arrived_at`), time on location | server client (RLS) |
| `/dashboard/fleet` | Live fleet map (`active_fleet_locations`, pings < 10 min) | server client (RLS) |
| `/dashboard/time-clock` (+ `/entries`, `/review`, `/settings`) | Time entries, selfie review queue (approve/flag/reject), shift settings | server client (RLS) |
| `/dashboard/inventory` | Inventory overview, product catalog CRUD | admin + RPCs |
| `/dashboard/inventory/warehouses` | Warehouse list and geofence edit | admin client |
| `/dashboard/inventory/machines` | Machines per client | — |
| `/dashboard/inventory/movements` | Custody-ledger movement history | RLS |
| `/dashboard/inventory/transfers` | Warehouse ↔ driver issue/return (`record_warehouse_driver_transfer[_batch]`) | RPC |
| `/dashboard/inventory/reconciliation` (+ `/history`) | Driver stock count vs expected balance, confirm variance | RPCs |
| `/dashboard/clients` (+ `/new`, `/[id]`, `/[id]/edit`) | Client CRUD, business type, geofence, service email, product par levels | admin client |
| `/dashboard/users` | User CRUD, role/region, password reset (`/api/users/*`) | admin client |
| `/dashboard/reports` | Placeholder (no KPIs yet) | — |
| `/ai-quality` | Static cards. No AI photo-QC queue exists yet. | — |
| `/survey/[token]` | Public 1–5 rating after a visit, optional Google review link | service role via server action |

## Conventions that matter here

- Business rules belong in pure modules under `src/lib/**` or `packages/types`, not in JSX.
- Server actions return `{ error, success }` state objects (`action-state.ts`) for
  `useActionState`. The e2e suite asserts on the rendered `role="alert"` / `role="status"` text.
- Mutations call `revalidatePath(...)` instead of refetching on the client.
