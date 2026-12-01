# Backend: Supabase

Postgres + Auth + Storage + one Edge Function. All schema changes are versioned SQL in
`supabase/migrations/` (~110 files). Types are regenerated into
`packages/types/src/database.ts` (39 tables, 1 view, 59 RPCs, 18 enums).

## Data model by domain

```mermaid
erDiagram
  users ||--o{ routes : drives
  warehouses ||--o{ routes : "starts from"
  routes ||--o{ stops : "CASCADE"
  clients ||--o{ stops : visited
  stops ||--o{ stop_machines : "RESTRICT"
  machines ||--o{ stop_machines : "RESTRICT"
  clients ||--o{ machines : owns
  route_templates ||--o{ route_template_stops : has
  route_template_stops ||--o{ route_template_stop_machines : has
  route_templates ||--o{ routes : generates
  machines ||--o{ machine_meter_readings : "monotonic"
  stops ||--o{ machine_refills : "per machine"
  inventory_locations ||--o{ inventory_movements : "from/to"
```

| Domain | Tables | Status enums / checks |
| --- | --- | --- |
| Identity | `users` (FK `auth.users`, `role`, `region`, `is_active`), `warehouses`, `clients` (region, lat/lng, `geofence_radius_meters`, `business_type`, `service_email`) | `app_role`, `inventory_business_type` |
| Routes | `routes`, `stops` (legacy `machine_id`, `drink_count_required`), **`stop_machines`** (INV-V3-02/05: 1–N machines per stop, `sequence_number`, `drink_count_required`) | `route_status` (draft/scheduled/in_progress/completed/cancelled), `stop_status` (pending/in_progress/completed/skipped) |
| Route templates | `route_templates` (weekday flags, `is_active`), `route_template_stops`, `route_template_stop_machines`, `route_template_exceptions` (skip / driver override), `route_template_stop_exceptions` (+ `_machines`) | `route_stop_exception_type` (add/remove) |
| Service visit | `service_visit_photos` (stage/kind/`machine_id`), `service_visit_signatures`, `service_visit_summaries` (`summary jsonb`, `survey_token`, notification claim columns), `service_visit_surveys` | `service_photo_stage`, `service_photo_kind`; `notification_status` is a text CHECK |
| Machines | `machines` (`qr_code`, `serial_number` unique), `machine_meter_readings` (`reading`, `archive_total`, unique per visit+machine) | `machine_status` |
| Inventory catalog | `inventory_products`, `inventory_product_business_types`, `client_inventory_products` (par levels) | `inventory_product_category` |
| Custody ledger | `inventory_locations` (one per warehouse / driver / client reserve / machine, auto-created by trigger), `inventory_movements` (immutable) | `inventory_location_type`, `movement_type` |
| Visit inventory | `inventory_audits`, `inventory_restock_drops`, `client_reserve_snapshots`, `client_deliveries`, `machine_refills` (+ `_items` each) | `client_reserve_snapshot_stage`; `machine_refills.outcome` text CHECK (refilled/not_needed/unable_to_refill) |
| Reconciliation | `inventory_reconciliations`, `inventory_reconciliation_items` | `inventory_reconciliation_status` |
| Time clock | `time_entries` (one open per driver, override fields, selfie status), `location_pings`, view `active_fleet_locations` | `time_entry_status`, `time_entry_review_status`, `selfie_verification_status` |
| Tickets | `technical_tickets` | `technical_ticket_status` |
| Settings | `app_settings` (single row, `google_review_url`) | — |

Most visit records carry a client-generated `source_visit_id` (text) so mobile retries are
idempotent.

## RLS model

All 39 tables have RLS enabled. Helper functions (`SECURITY DEFINER`, `STABLE`):

- `current_user_role()`, `current_user_region()`, `is_ceo()`, `is_manager()`, `is_driver()`, `is_field_staff()`
- `current_user_has_route(route)`, `current_user_has_client_stop(client)`, `current_user_has_machine_stop(machine)` (also matches `stop_machines` since `20261123185838`)
- `client_is_in_current_user_region(client)`, `warehouse_is_in_current_user_region(wh)`, `current_user_has_route_for_warehouse(wh)`. These exist to break RLS recursion.

Policy pattern:
- **CEO:** `FOR ALL` using `is_ceo()`.
- **Manager:** region-scoped through the related client or warehouse.
- **Field staff:** `SELECT` (sometimes insert/update) on rows tied to their own routes or `auth.uid()`.
- **Ledger and visit-inventory tables:** only `SELECT` policies. Writes go through `SECURITY DEFINER` RPCs.

`app_settings` and `service_visit_surveys` have RLS on but **no policies**, so only the
service role can reach them. That is intended: the survey page writes through a server action.

## RPCs (by domain)

`SR` = service_role only. `auth` = granted to `authenticated`.

- **Routes and templates (SR):**
  - `generate_routes_from_templates(date, template_id?)`
  - `create_multi_machine_route_stop`
  - `cancel_operational_route`
  - Template edits: `add_route_template_stop_checked`, `update_route_template_checked`, `set_route_template_active`, `create_multi_machine_template_stop`, `delete_route_template`
  - Exceptions: `apply_route_template_exception`, `add_route_stop_exception` / `remove_route_stop_exception`, `create_multi_machine_add_exception`
  - Conflict checks: `assert_route_template_has_no_conflicts`, `assert_route_occurrence_has_no_conflicts`
- **Service visit (auth):**
  - `mark_service_stop_arrived`: idempotent; activates the route.
  - `upsert_service_visit_photo`
  - `save_machine_service_confirmation`
  - `complete_multi_machine_service_visit`: validates everything, writes the summary, completes the stop and, after the last stop, the route.
  - `attach_technical_ticket_photo`
  - `claim_multi_machine_notification` / `finalize_multi_machine_notification` (SR): 5-minute email lease.
- **Inventory (auth unless noted):**
  - `save_inventory_audit`, `save_inventory_restock_drop`
  - `save_client_reserve_before_service[_v2]`, `save_client_reserve_after_service`
  - `save_client_delivery` (idempotent), `save_machine_refill`
  - `record_warehouse_driver_transfer[_batch]`: the caller's role is checked inside the function.
  - `create_` / `confirm_driver_inventory_reconciliation`: active CEO or manager only.
  - `get_driver_inventory_expected_balance` (SR)
  - `create_` / `update_inventory_product`

## Invariants enforced by triggers

- **`inv_v3_validate_stop_machine`** (on `stop_machines`):
  - The machine must belong to the stop's client.
  - No changes on a completed/skipped stop or a cancelled route.
- **`inv_v3_guard_stop`:**
  - Closed stops cannot be deleted.
  - Historical identity is immutable.
  - A completed stop cannot be reopened.
  - Nothing can be created or reopened on a cancelled route.
- **`inv_v3_guard_route_reactivation`:** a cancelled route can never go back to another status.
- **`inv_v3_guard_machine_transfer`:** a machine cannot change client while it has unresolved stop assignments.
- **`validate_machine_meter_reading`:** rejects a reading lower than the latest one for that machine (`23514`), under a per-machine advisory lock. This is AGENTS.md rule 7.
- **Inventory ledger:**
  - `validate_inventory_movement_path` limits which location-type pairs each movement type may use.
  - Movements are immutable (`prevent_inventory_movement_update/delete`).
  - `guard_completed_multi_machine_inventory` freezes visit inventory once the stop completes.
  - Confirmed reconciliations are immutable.

> **Test/cleanup consequence:** `routes → stops` cascades, but `stops → stop_machines` is
> `RESTRICT`. To delete a route or stop that has machine assignments, delete its
> `stop_machines` first. After a route is cancelled, its assignments can never be deleted.

## Edge Function: `complete-service-visit`

1. Receives an HTTP POST with the user JWT and a `schemaVersion: 2` payload. `completedBy` must be the caller.
2. Calls `complete_multi_machine_service_visit` as the user.
3. With the service role: claims the notification, loads machines, refills and photos, and creates 24-hour signed photo URLs.
4. Emails `clients.service_email` via Resend, with the survey link `${WEB_APP_URL}/survey/{token}`.
5. Finalizes the claim. A failed email never undoes the completion.

Secrets: `RESEND_API_KEY`, `SERVICE_EMAIL_FROM`, `WEB_APP_URL`.

## Storage

All buckets are private, and paths are scoped by first folder = `auth.uid()`:
- `time-entry-selfies`: jpeg
- `service-visit-photos`: jpeg
- `service-visit-signatures`: png, 2 MB limit
- `technical-ticket-photos`: has policies in migrations, but the bucket itself is not created by any migration.

## Scheduled jobs

`generate-daily-routes` (pg_cron, `0 5 * * *` UTC) runs
`generate_routes_from_templates(current_date)`. A unique index prevents double generation.
No auto-close job exists for forgotten clock-outs; the columns exist but are never set.

## Migration timeline

| Phase | Dates (2026) | Highlights |
| --- | --- | --- |
| FOUND | Jun 23–24 | Schema v1, base RLS |
| AUTH | Jun 26–Jul 21 | User profile trigger, time entries, clock-in, selfies, review queue, RLS recursion fixes |
| ROUTE-7 | Jul–Aug | Location pings, fleet view |
| FLOW | Jul 27–Sep 7 | Service flow steps: photos, meter, audit, restock, signature, summary, client reserve, delivery, refill |
| INV | Aug 28–Sep 24 | Packaging, custody ledger, reserve snapshots, transfers, reconciliation |
| Templates | Sep 17–Oct 6 | Recurring templates, cron generation, exceptions, conflict checks |
| Hardening | Sep 29–Nov 10 | Precision validation, idempotency, generator scoping |
| INV-V3 | Nov 9–30 | `stop_machines`, machine service confirmation (04), 14 × multi-machine migrations (05), meter-reading RLS fixes |
