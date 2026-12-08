# BrewTracker Architecture

BrewTracker is Reliant's field-operations platform for servicing coffee machines. Drivers
and techs use the **mobile app** on site; managers and the CEO use the **web admin**. Both
talk directly to **Supabase**. Row-Level Security (RLS) is the access-control layer.

This folder describes the system **as it is in code** (snapshot: 2026-12-01, `main` @
`d603aec`). Where the code differs from the target rules in [`AGENTS.md`](../../AGENTS.md),
the gap is recorded in [known-gaps.md](known-gaps.md) rather than hidden.

## Documents

| Document | What it covers |
| --- | --- |
| [system-overview.md](system-overview.md) | Monorepo layout, runtime topology, request paths, roles |
| [web-admin.md](web-admin.md) | `apps/web`: pages, auth/proxy, Supabase clients, service layer |
| [mobile-app.md](mobile-app.md) | `apps/mobile`: screens, service-visit state machine, offline behavior, geofencing |
| [backend-supabase.md](backend-supabase.md) | Data model by domain, RLS, RPCs, triggers, Edge Function, storage, cron |
| [service-visit-flow.md](service-visit-flow.md) | End-to-end multi-machine service visit (INV-V3-04/05), from route planning to the client email |
| [testing-e2e.md](testing-e2e.md) | Playwright suite: how to run it, conventions, coverage map |
| [known-gaps.md](known-gaps.md) | Defects and deviations from `AGENTS.md` found during this review |

## Feature map

| Area | Web admin | Mobile | Backend |
| --- | --- | --- | --- |
| Auth & users | Login, password recovery, user CRUD, roles/regions | Login, cached-profile offline start | `users`, `app_role`, `on_auth_user_created` |
| Time clock | Entries, selfie review queue, settings | Clock-in/out, selfie, background location | `time_entries`, `location_pings`, `time-entry-selfies` bucket |
| Live fleet | Leaflet map of active drivers | Background location task | `active_fleet_locations` view |
| Routes | One-off routes, multi-machine stops, recurring templates and exceptions | Today's route, stop details, navigation | `routes`, `stops`, `stop_machines`, templates, `generate_routes_from_templates` (pg_cron) |
| Service visit | Visits list, technical tickets | Unified multi-machine visit flow (arrival → summary) | Visit RPCs, `complete-service-visit` Edge Function |
| Inventory | Products, warehouses, machines, movements, transfers, driver reconciliation | Audit, client delivery, per-machine refill, reserve-after | Custody ledger (`inventory_locations` / `inventory_movements`) and visit snapshots |
| Client feedback | Public `/survey/[token]` page, Google review prompt | — | `service_visit_summaries`, `service_visit_surveys` |
| Reporting | `/dashboard/reports` (placeholder), `/ai-quality` (static) | — | — |

## Updating these docs

- Change a doc in the same PR as the behavior it describes.
- Name the ticket (e.g. `INV-V3-05`) next to anything tied to one.
- When you fix an item in [known-gaps.md](known-gaps.md), delete it there and update the
  matching e2e test / CSV row (see [testing-e2e.md](testing-e2e.md#known-defect-tests)).
