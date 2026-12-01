# Mobile App (`apps/mobile`)

Expo SDK 54, React Native 0.81, React 19.1. Used by drivers and techs (`canAccessDriverApp`).
State lives in React Context (`AuthProvider`, `ServiceVisitProvider`); there is no Redux,
Zustand or React Query. All paths below are relative to `apps/mobile/`.

## Navigation

There is **no Expo Router**. `index.js` registers the background location task, then
`App.tsx`. `App.tsx` switches screens with `useState<Screen>`:

| Screen | File | Purpose |
| --- | --- | --- |
| Login / Access denied | `src/screens/LoginScreen.tsx`, `AccessDeniedScreen.tsx` | Email+password; non-field roles are blocked |
| Home | `src/screens/HomeScreen.tsx` | Open shift, clock-out, today's route (`features/routes/TodayRouteCard.tsx`), resume selfie/visit |
| Clock-in → Selfie → Clocked-in | `ClockInScreen.tsx`, `SelfieCaptureScreen.tsx`, `ClockedInScreen.tsx` | Start shift |
| Stop details | `StopDetailsScreen.tsx` | Map, external navigation, Start/Resume service |
| Service visit | `UnifiedServiceVisitScreen.tsx` | Renders `features/service-visit/*Step.tsx` |

`App.tsx` routes straight to the visit if one is restored in progress, or completed but not
yet synced. `features/technical-tickets/TechBridge.tsx` exists but no screen links to it.

## Service-visit state machine

Defined in `src/features/service-visit/state/`. Full end-to-end view:
[service-visit-flow.md](service-visit-flow.md).

```
arrival → inventory_audit → restock → machine_service (× N machines) → reserve_after → summary
                                         │
                                         └─ per machine: machine_scan → before_photos
                                            → drink_count (if required) → machine_refill → after_service
```

- **Visit stages:** `VISIT_STEPS` in `multi-machine-visit.workflow.ts`.
- **Per-machine steps:** `getRequiredMachineSteps` in `multi-machine-visit.transitions.ts`.
- **Enforcement:**
  - `advanceMultiMachineVisitStep` does not advance until the current stage is **synced** (arrival, audit, restock and reserve-after each need a server id).
  - `assertMachineStepComplete` checks that the QR matches the machine, before photos are uploaded, the drink count is synced, `unable_to_refill` has a reason, and the after photo exists.
  - `multi-machine-visit.completion.ts` also requires the uploaded signature.
- **Machines for a stop:** `features/routes/route.service.ts#fetchStopMachines` reads `stop_machines`. If there are none, it falls back to the legacy `stops.machine_id`.
- **Resume after kill:** the whole visit is a JSON blob in AsyncStorage, key `brewtracker:service-visit:v2:<userId>` (`multi-machine-visit.storage.ts`). Writes are serialized, and only one unfinished visit per user is allowed. On restore, photos stuck in `uploading` become `failed` and are retried.

## Offline behavior

| Data | Where | Notes |
| --- | --- | --- |
| Visit in progress | AsyncStorage blob (above) | Each step carries `syncStatus: pending_sync / synced / failed` and its own sync/retry module (`inventory-audit.sync.ts`, `restock-drop.sync.ts`, `client-reserve-after.unified-sync.ts`, …). Retries are user-initiated. |
| Today's route | `@brewtracker/today-route:<userId>:<date>` | Shown with a warning when offline |
| Open shift | `brewtracker:open-shift:v1:<userId>` | |
| Profile | `brewtracker:auth-profile:v1:<userId>` | Used for offline start (`auth.service.ts`, `allowCached`) |
| Location pings | `@brewtracker/location-ping-queue` (max 500) | The only real write queue. Flushed before each ping and on foreground. |

Background work: one `expo-task-manager` task, `brewtracker-background-location-tracking`
(60 s / 50 m). There is **no SQLite mirror, no generic write queue and no background visit
sync**. These differ from `AGENTS.md`; see [known-gaps.md](known-gaps.md).

## Geofencing, clock-in, selfie

- `src/hooks/useGeofence.ts` uses `checkGeofences` / `distanceMeters` from `@brewtracker/types`. The radius comes from `geofence_radius_meters` on `warehouses` and `clients`.
- **Arrival at a stop is gated.** `ArrivalStep.tsx` offers a manual override that needs a 10–300 character reason. `completeUnifiedArrival` re-checks the result and then calls `mark_service_stop_arrived` (idempotent; also moves the route to `in_progress`).
- **Clock-in is not gated.** `ClockInScreen.tsx` enables clock-in with any GPS fix, and `createClockIn` always writes `is_geofence_override: false`. See [known-gaps.md](known-gaps.md).
- **Selfie.** Taken with the front camera (`expo-camera`), resized, and uploaded to `time-entry-selfies/<uid>/<timeEntryId>/…`. Clock-out is blocked until the selfie is `uploaded` or `waived`.

## Supabase surface used by mobile

- **Tables:** `users`, `routes`, `stops`, `stop_machines`, `warehouses`, `clients`, `machines`, `time_entries`, `location_pings`, `client_inventory_products`, `machine_meter_readings`, `service_visit_photos`, `service_visit_signatures`.
- **RPCs:** `mark_service_stop_arrived`, `get_previous_client_reserve_balance`, `save_client_reserve_before_service_v2`, `save_client_delivery`, `save_machine_service_confirmation`, `save_client_reserve_after_service`, `upsert_service_visit_photo`, `attach_technical_ticket_photo`.
- **Edge Function:** `complete-service-visit`.
- **Buckets:** `service-visit-photos`, `service-visit-signatures`, `time-entry-selfies`, `technical-ticket-photos`.
- **Realtime:** not used.

## Tests

No unit tests in `apps/mobile` (no jest, no test script). The e2e suite only drives the web
admin; it covers mobile-created data by seeding it directly.
