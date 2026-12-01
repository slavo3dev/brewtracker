# Multi-Machine Service Visit (INV-V3-04 / INV-V3-05)

This is the core business flow: a manager plans a stop at a client with one or more
machines, a driver services each machine on site, and the client gets a summary email and
a survey link.

```mermaid
sequenceDiagram
  autonumber
  actor Mgr as Manager (web)
  participant DB as Postgres
  actor Drv as Driver (mobile)
  participant EF as complete-service-visit
  actor Cli as Client

  Mgr->>DB: create one-off route / template
  Mgr->>DB: create_multi_machine_route_stop(route, client, [{machine_id, drink_count_required}])
  Note over DB: stops row (machine_id NULL) + stop_machines rows 1..N
  DB-->>DB: pg_cron 05:00 UTC generate_routes_from_templates (copies template machines)
  Drv->>DB: read routes / stops / stop_machines (RLS: own routes)
  Drv->>DB: mark_service_stop_arrived (geofence or reasoned override). Route → in_progress
  Drv->>DB: inventory audit, client delivery (restock)
  loop each machine in stop_machines order
    Drv->>Drv: QR scan must match machines.qr_code (checked on device)
    Drv->>DB: before photos (exterior, interior_hopper) to Storage + upsert_service_visit_photo
    Drv->>DB: meter reading if drink_count_required (monotonic)
    Drv->>DB: save_machine_service_confirmation (refilled / not_needed / unable_to_refill + reason)
    Drv->>DB: after photo
  end
  Drv->>DB: client reserve after service, signature upload
  Drv->>EF: POST completion (schemaVersion 2)
  EF->>DB: complete_multi_machine_service_visit (as driver). Stop completed; route completed after last stop
  EF->>Cli: summary email + /survey/{token}
  Cli->>DB: rating via /survey page
```

## Planning (web)

- `/dashboard/routes` → expand a route → **Add stop**. Pick a client; every machine of that client appears as a checkbox, each with its own **Require Drink Count** toggle. Submit stays disabled until at least one machine is ticked.
- `addStopAction` (`app/dashboard/routes/actions.ts`) → `addRouteStop` (`lib/routes/route-service.ts`) → RPC `create_multi_machine_route_stop`. The RPC:
  - locks the route;
  - requires the route to be `draft` or `scheduled`;
  - checks every machine belongs to the client;
  - inserts the stop with `machine_id NULL` and `drink_count_required false`;
  - inserts `stop_machines` in submission order.

  It runs as one transaction, so any rejection leaves nothing behind.
- The route card shows **Machines (N)** with a **Drink Count** badge per machine.
- **Templates.** The backend supports multi-machine template stops (`create_multi_machine_template_stop`, `create_multi_machine_add_exception`). The web template UI still offers **one machine per stop**, through the legacy `add_route_template_stop_checked`.

## On site (mobile)

See [mobile-app.md](mobile-app.md#service-visit-state-machine) for the state machine and
persistence. Points to keep in mind:

- **Machine list.** The mobile app builds it from `stop_machines`, falling back to `stops.machine_id` for older stops. The web Service Visits page uses the same rule (`getVisitMachineIds` in `service-visit.service.ts`).
- **Server-side order.** Each stage has to sync before the next one starts. The server re-checks everything in `complete_multi_machine_service_visit`, so a modified client still cannot skip steps.
- **Idempotency.** `source_visit_id` on visit rows, `mark_service_stop_arrived`, `save_client_delivery` and the photo upsert are all safe to retry.

## Data written per visit

| Stage | Table(s) |
| --- | --- |
| Arrival | `stops.arrived_at`, `routes.status` |
| Inventory audit | `inventory_audits(_items)`, `client_reserve_snapshots` (before) |
| Client delivery | `client_deliveries(_items)`, `inventory_movements` |
| Per machine | `service_visit_photos` (with `machine_id`), `machine_meter_readings`, `machine_refills(_items)`, `inventory_movements` |
| Reserve after | `client_reserve_snapshots` (after) |
| Completion | `service_visit_signatures`, `service_visit_summaries`, `stops.completed_at` / `status`, `routes.status` |
| Feedback | `service_visit_surveys` |
