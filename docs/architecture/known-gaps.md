# Known Gaps and Defects

These came out of the 2026-12-01 architecture review. Each item gives the evidence in code
and, where one exists, the e2e test that will turn green when it's fixed. Delete an item in
the PR that fixes it.

## Defects introduced by INV-V3-05

Items 1–2 (stop removal FK error, "No machine" on Service Visits) were fixed on
2026-12-01 and are guarded by WEB-RT-14 and WEB-SV-08. Follow-up for item 1: the fix is
two statements plus a compensating restore in `deleteRouteStop`; replace it with a
single-transaction `remove_route_stop` RPC once a migration can be applied.

### 3. Web template UI is still single-machine (scope gap)

- **Backend support:** `create_multi_machine_template_stop` and `create_multi_machine_add_exception` exist, and the generator copies `route_template_stop_machines`.
- **The gap:** `add-template-stop-form.tsx` and `route-stop-exception-form.tsx` still post a single `machineId` to the legacy RPCs.
- **Next step:** port the checkbox UI from `routes/add-stop-form.tsx`, or record the decision to defer it.

## Deviations from `AGENTS.md`

### 4. Web admin uses the service role for route and client data

- **Where:** `getRouteBuilderData()` and the client, warehouse, user and inventory services use `lib/supabase/admin.ts`, which bypasses RLS.
- **Guards:** pages are protected by `requireRouteManager()` etc., which check the **role** but not the **region**.
- **Effect:** a manager sees and can edit routes, clients and machines in **every** region on these pages.
- **Rule broken:** AGENTS.md rule 2 (managers see their assigned region).
- **Fix options:** switch reads to the server client so RLS applies, or add explicit region filters plus a test like WEB-FLEET's region check.

### 5. Clock-in is not geofence-gated (rule 3)

- **Where:** `apps/mobile/src/screens/ClockInScreen.tsx` enables clock-in on any GPS fix, whatever `useGeofence` returns. `time-clock.service.ts#createClockIn` always writes `is_geofence_override: false` and never collects a reason.
- **Arrival at a stop is correctly gated** (`ArrivalStep.tsx`, with a 10–300 character override reason).

### 6. Mobile offline model differs from the documented one (stack section)

- **AGENTS.md describes:** a local SQLite mirror, a write queue and a background sync worker.
- **The code has:**
  - an AsyncStorage visit blob with per-step `syncStatus` and user-triggered retries;
  - AsyncStorage caches for the route, shift and profile;
  - a real queue only for location pings.
- **Consequences:**
  - A visit can't move past a stage until that stage syncs, so a driver with no signal is blocked mid-visit. This conflicts with rule 5 (never block on a slow network).
  - No expo-sqlite or background visit sync exists.
- **Next step:** update either the code or AGENTS.md so they agree.

### 7. No unit tests for business logic, no CI (rule 8)

- There are no `*.test.ts` files in `packages/types` (geofence, unit and inventory math), `apps/web/src/lib` or `apps/mobile`.
- There are no GitHub Actions workflows, so `typecheck`, `lint` and e2e are never run automatically.
- `npm run lint` currently crashes before linting: `eslint-config-next` can't resolve
  `next/dist/compiled/babel/eslint-parser` from the hoisted root `node_modules`. This is a
  dependency-setup problem, not lint findings.

### 8. AGENTS.md facts that are out of date

- **Proxy path:** AGENTS.md says `apps/web/src/proxy.ts`; the file is `apps/web/proxy.ts`.
- **Navigation:** AGENTS.md says the mobile app uses Expo Router; it doesn't (`App.tsx` switches screens by state).
- **Flow length:** AGENTS.md describes an "8-step workflow". The code has 6 visit stages, plus 4–5 steps per machine (see [service-visit-flow.md](service-visit-flow.md)).

## Smaller findings

- **9. Technical tickets in mobile:** `features/technical-tickets/TechBridge.tsx` is not reachable from any screen.
- **10. Ticket photo bucket:** the `technical-ticket-photos` bucket has storage policies, but no migration creates it.
- **11. Forgotten clock-outs:** `time_entries.auto_closed_at` / `auto_close_reason` exist, but no job ever sets them.
- **12. Stale e2e failures:** WEB-AUTH-12 and WEB-WH-01/03 were last recorded as failing
  before their fixes landed (the `token_hash` link helper; migration `20261116154201`).
  They are marked "Not run" until the next full run confirms them.
