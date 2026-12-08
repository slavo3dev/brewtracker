# System Overview

## Monorepo

npm workspaces (`apps/*`, `packages/*`). Root scripts: `dev:web`, `dev:mobile`,
`build:web`, `typecheck`, `lint`.

```
apps/
  web/        Next.js 16 (App Router) admin — TypeScript, Tailwind v4, Leaflet, @supabase/ssr
  mobile/     Expo SDK 54 / React Native 0.81 field app — TypeScript, React Context state
  e2e/        Playwright end-to-end suite against the web admin (see testing-e2e.md)
packages/
  types/      @brewtracker/types — generated DB types + shared pure logic
supabase/
  migrations/ ~110 versioned SQL migrations (schema, RLS, RPCs, triggers, cron)
  functions/  Edge Functions (complete-service-visit)
  seed.sql    Dev demo data
docs/         Internal docs (this folder), never bundled
```

`packages/types/src` holds more than generated types:

| File | Purpose |
| --- | --- |
| `database.ts` | Output of `supabase gen types typescript`. Never hand-edit. |
| `permissions.ts` | Role predicates: `canAccessAdminApp`, `canAccessDriverApp`, `canManageRoutes`, `canReviewClockIns`, … |
| `geofence.ts` | `checkGeofences`, `distanceMeters` (used by mobile) |
| `inventory.ts`, `inventory-movement.ts`, `units.ts`, `client-reserve.ts` | Inventory and unit math shared by both apps |

## Runtime topology

```mermaid
flowchart LR
  subgraph Field
    M[Mobile app<br/>Expo / RN]
  end
  subgraph Office
    W[Web admin<br/>Next.js on Vercel]
    P[Public survey page<br/>/survey/token]
  end
  subgraph Supabase
    A[Auth]
    DB[(Postgres + RLS<br/>RPCs, triggers)]
    S[(Storage<br/>photos, signatures, selfies)]
    EF[Edge Function<br/>complete-service-visit]
    CR[pg_cron<br/>generate-daily-routes 05:00 UTC]
  end
  RS[Resend email API]

  M -- anon key + user JWT --> A
  M -- tables / RPCs --> DB
  M -- uploads --> S
  M -- POST visit completion --> EF
  EF -- RPC as user --> DB
  EF -- signed photo URLs --> S
  EF -- service summary email --> RS
  W -- server client, user session --> DB
  W -- admin client, service role --> DB
  P -- server action, service role --> DB
  CR --> DB
```

## Request paths

- **Web: reads under the user session.** Server Components use `lib/supabase/server.ts`, created per request with the user's cookies. RLS applies.
- **Web: privileged mutations.** Many service modules use `lib/supabase/admin.ts` (service-role key, bypasses RLS) after a role guard (`requireAdmin`, `requireRouteManager`, …). See [web-admin.md](web-admin.md#supabase-clients) for the list and [known-gaps.md](known-gaps.md) for the region-scoping consequence.
- **Mobile.** A single anon-key client (`src/lib/supabase.ts`) with the session in AsyncStorage. All access goes through RLS or `SECURITY DEFINER` RPCs granted to `authenticated`.
- **Edge Function.** Verifies the caller's JWT and calls `complete_multi_machine_service_visit` **as that user**. It uses the service role only for the notification email side effect.

## Roles

| Role | App | Data scope (RLS intent) |
| --- | --- | --- |
| `driver` | Mobile | Own routes / stops / time entries / visit records |
| `tech` | Mobile | Same as driver (`is_field_staff()`) |
| `manager` | Web | Clients/warehouses whose `region` equals `users.region` |
| `ceo` | Web | Everything |

Roles live in `public.users.role` (`app_role` enum). Regions are free text with no
`regions` table, compared with `=`. A new auth user is inserted as `driver` with a `NULL`
region by the `on_auth_user_created` trigger.
