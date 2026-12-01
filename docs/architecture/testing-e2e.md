# End-to-End Tests (`apps/e2e`)

Playwright (Chromium) against the **web admin**, running on `http://localhost:3000`, with a
**shared remote Supabase test project**. 228 tests in 24 spec files. Mobile-only behavior
(arrival, visit steps) is covered by seeding the rows the app would write, then checking
how the web admin and the database react.

## Running

```bash
# 1. Web app pointed at the approved test project (apps/web/.env.local)
npm run dev:web

# 2. In another terminal
cd apps/e2e
npx playwright install chromium      # first time only
npx playwright test                   # full suite (sequential, 1 worker)
npx playwright test tests/web-route-stops.spec.ts
npx playwright test -g "WEB-RT-2"     # by ID prefix
npm run test:regression               # full run + HTML regression table (test-results/regression-table.html)
npm run typecheck                     # strict tsc over the suite (also part of root `npm run typecheck`)
```

### Safety guard

`helpers/supabaseAdmin.ts` uses the service-role key and bypasses RLS. `global-setup.ts`
stops the whole run unless:
- `SUPABASE_URL` has exactly the origin `https://ybsrvlwgnxkutqhmcvdu.supabase.co`, and
- `NEXT_PUBLIC_SUPABASE_URL` in `apps/web/.env.local` is the same project.

Change `ALLOWED_TEST_PROJECT_REF` only after confirming the new project is an isolated test
project.

### `apps/e2e/.env` (not committed)

| Variable | Used for |
| --- | --- |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY` | Admin seeding; signed-in RLS checks (`helpers/userClient.ts`, `helpers/fleetSeed.ts`) |
| `QA_MANAGER_EMAIL` / `_PASSWORD` | Default admin login (manager, region Italy) |
| `QA_CEO_EMAIL` / `_PASSWORD`, `QA_INACTIVE_MANAGER_*` | Role-specific checks |
| `QA_DRIVER_EMAIL` / `_PASSWORD`, `QA_DRIVER_ID` | Main field-staff fixture (region Italy) |
| `QA_DRIVER_TRANSFERS_*`, `QA_DRIVER_OTHER_REGION_*`, `QA_DRIVER_TCSET_*`, `QA_DRIVER_RECON*`, `QA_DRIVER_REFRESH_TEST_EMAIL` | Drivers dedicated to specific suites so their data doesn't collide |
| `QA_GENOVA_TEST_WAREHOUSE_ID`, `QA_GENOVA_TEST_CLIENT_ID`, `QA_GENOVA_TEST_MACHINE_ID` | Clean client/machine pair with no unrelated history |
| `QA_WAREHOUSE_ID`, `QA_NO_REGION_WAREHOUSE_ID`, `QA_DIANA_*` | Region-scoping and template fixtures |

## Layout

```
playwright.config.ts   workers: 1, fullyParallel: false (fixtures are shared across files)
global-setup.ts        project allowlist preflight
fixtures/test.ts       extended `test` that annotates every result (pass note / failure + "How to fix")
pages/*.ts             page objects (one per admin page)
helpers/*Seed.ts       service-role seeding and cleanup per domain
helpers/userClient.ts  signed-in (RLS-enforced) client for "who can see what" assertions
tests/web-*.spec.ts    specs, test titles start with a stable ID: WEB-<AREA>-<NN>
automated_test_status.csv     last known status per test ID
scripts/generate-regression-table.ts  JSON report → HTML/English regression table
```

## Conventions

- **Stable IDs.** Every `test()` title starts with `WEB-<AREA>-<NN>:`. Add new tests with the next free number and add a row to `automated_test_status.csv`.
- **Isolate your data.**
  - Tag created routes with a unique `QA-<ID>-${Date.now()}` note, then find them with `searchRoutes(noteTag)` / `getRouteIdByNotes`. Never use "latest route for driver".
  - Prefer creating a throwaway fixture (e.g. `createMultiMachineClient`) over depending on how many machines a shared client happens to have.
- **Always clean up in `finally`, in FK order.** For stops with machines: `deleteRoute()` (which removes `stop_machines` first) → `deleteMultiMachineClient()` (machine inventory locations → machines → client reserve location → client). `deleteRoute()` now throws on real failures instead of silently leaking routes.
- **Remember the DB guards.** Cancelled routes can't be reactivated, and their machine assignments can't be deleted. Closed stops can't be deleted. Seed helpers keep fixture stops `pending` / `in_progress` so they stay deletable.
- **Prove RLS with a signed-in client** (`signedInClient(email, password)`), never with `supabaseAdmin()`.

### Known-defect tests

A test that exposes a confirmed app defect is **not** wrapped in `test.fail()`. It stays red
until the app is fixed, and pushes a `note` annotation at the top:
`Known app defect: … Fix: …`. The fixture reuses the `Fix:` sentence as the "How to fix"
hint in the report. When the defect is fixed, the test turns green on its own; then update
the CSV row and remove the entry from [known-gaps.md](known-gaps.md).

## Coverage map

| Area (ID prefix) | Spec | Tests |
| --- | --- | --- |
| Auth, recovery, not-authorized (AUTH, NA, AIQ) | `web-auth.spec.ts` | 19 |
| Marketing / home (MKT, HOME) | `web-marketing.spec.ts`, `web-dashboard-home.spec.ts` | 11 |
| Users (USR) | `web-users.spec.ts` | 13 |
| Clients (CLI) | `web-clients.spec.ts` | 8 |
| Routes (RT-01…21) | `web-routes.spec.ts` | 20 |
| **Multi-machine stops (RT-13, RT-22…26)** | `web-route-stops.spec.ts` | 6 |
| Templates, exceptions (TPL, TPLEX, STOPEX) | `web-templates.spec.ts` | 28 |
| Service visits (SV) | `web-service-visits.spec.ts` | 8 |
| Technical tickets (TT) | `web-service.spec.ts` | 10 |
| Survey (SURV) | `web-survey.spec.ts` | 10 |
| Fleet (FLEET) | `web-fleet.spec.ts` | 8 |
| Time clock (TCENT, TCREV, TCSET) | `web-timeclock-*.spec.ts` | 25 |
| Inventory, products, machines (INV, INVP, INVM) | `web-inventory.spec.ts` | 16 |
| Movements (MVMT) | `web-movements*.spec.ts` | 3 |
| Transfers (XFER) | `web-transfers.spec.ts` | 12 |
| Reconciliation (RECON, RECH) | `web-recon.spec.ts`, `web-reconciliation-history.spec.ts` | 20 |
| Warehouses (WH) | `web-warehouses.spec.ts` | 3 |
| Reports (RPT) | `web-reports.spec.ts` | 2 |

### INV-V3-05 additions (2026-12-01)

| ID | What it proves |
| --- | --- |
| WEB-RT-13 | (rewritten) Machine checkboxes appear only after a client is picked, list only that client's machines, and submit needs at least 1 machine |
| WEB-RT-22 | A stop can have N machines with per-machine Drink Count. The card shows `Machines (N)` and the badges. `stop_machines` rows have the right sequence and flags, and `stops.machine_id` is `NULL`. |
| WEB-RT-23 | Switching client clears the selection. Unticking a machine drops its Drink Count flag. |
| WEB-RT-24 | A client with no machines can't be added |
| WEB-RT-25 | The RPC rejects a machine of another client, an empty list, a malformed entry, a duplicate machine, and a cancelled route, with no partial stop left behind |
| WEB-RT-26 | A driver sees `stop_machines` only for their own routes (RLS) |
| WEB-RT-14 | (regression guard) Removing a stop that has machine assignments works |
| WEB-SV-08 | (regression guard) Multi-machine visits list every machine on the Service Visits page |

## Not covered

- **The mobile app.** There is no Detox/Maestro suite. Visit-step sequencing, offline resume and the arrival geofence are only exercised through seeded data.
- **`complete-service-visit` Edge Function and email.**
- **Multi-machine template stops.** The web UI can't create them yet.
- **Unit tests for pure business logic** (`packages/types`). There are none anywhere in the repo.
