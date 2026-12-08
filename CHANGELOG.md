# Changelog

## 1.0.1

### Added

- Initial release of the web administration dashboard and driver mobile app.

#### Mobile app

- Driver authentication and role-based access.
- Clock-in and clock-out with location checks and selfie capture.
- Assigned daily routes, stop details, and map navigation.
- Service visit arrival checks with geofence validation.
- QR scanning to identify and validate the selected machine.
- Machine digital passport with machine information.
- Before-service and after-service photo capture.
- Optional drink count recording.
- Client reserve inventory counting with case and loose-unit entry.
- Previous client reserve balances for inventory comparison.
- Stock delivery recording from driver inventory to client reserve.
- Machine refill recording from client reserve inventory.
- Service visit summary and completion.
- Technical issue reporting during service visits.
- Local service visit persistence, recovery, and synchronization.
- Driver location tracking while clocked in.

#### Web administration

- Admin authentication, password recovery, and role-based access.
- User creation, profile updates, role changes, and account activation controls.
- Daily route management and driver assignments.
- Reusable route templates and schedule exceptions.
- Warehouse and customer machine management.
- Live fleet map with realtime driver location updates.
- Time entry listing, attendance review, and time clock settings.
- Technical issue management with technician assignment and status updates.
- Service visit history and visit details.
- Inventory balance views and movement history.
- Warehouse stock transfers.
- Inventory reconciliation and reconciliation history.

#### Inventory and client communication

- Inventory tracking across warehouses, drivers, client reserves, and machines.
- Product packaging configuration and normalization into base units.
- Inventory movement validation and an immutable movement ledger.
- Service completion email integration with before/after photo links and a
  client satisfaction survey.
- Client satisfaction survey with an optional Google review prompt.

### Fixed

- MOB-FLEET-07: Retry uploading queued location pings when an authenticated
  user brings the app to the foreground. Previously, pings recorded offline
  could remain queued after connectivity returned until another location
  update or tracking lifecycle event occurred.
- Preserve queued location pings when an upload fails so they can be
  retried later.

### Deployment notes

- Apply the database migrations included in this release to the target Supabase project.
- Configure web and mobile environment variables for the target environment.
- Deploy the complete-service-visit Supabase Edge Function and configure its required secrets.
- Configure Supabase authentication URLs for the deployed web app.
- Configure Resend with a verified sending domain for client service emails.

# Changelog

## 2.0.0

### Overview

This major release introduces a redesigned client-based service visit workflow,
multi-machine route management, Inventory V3, improved product configuration,
and enhanced mobile application reliability.

The new architecture simplifies driver operations by grouping multiple machines
at the same client location into a single service visit while maintaining
individual machine identification, service confirmation, and drink count records.

### Added

#### Mobile app

- Client-based service visits supporting multiple machines at a single route stop.
- Individual machine QR code scanning and validation within a shared client
  service visit.
- Individual machine service confirmation and service outcome recording.
- Machine-level drink count recording within multi-machine service visits.
- Shared client reserve inventory counting across machines at the same
  client location.
- Consolidated client inventory delivery workflow.
- Improved service visit progress tracking across multiple machines.
- Improved product quantity entry supporting full packages and individual
  units where permitted by product configuration.
- Enhanced offline service visit persistence and synchronization.
- Cached employee profile support for authenticated offline application startup.

#### Web administration

- Multi-machine daily route stop management.
- Multi-machine recurring route template management.
- Multi-machine route template exception management.
- Client-based route planning with individual machine assignments.
- Machine-level drink count requirements within route stops and recurring
  route templates.
- Enhanced route scheduling and machine assignment conflict detection.
- Client business-type classification supporting OCS and HORECA operations.
- Inventory product availability configuration based on client business type.
- Enhanced inventory product management and packaging configuration.
- Improved service visit dashboard supporting multi-machine visits.
- Updated completed service visit history with individual machine
  service information.
- Improved inventory quantity validation and client par-level management.

#### Inventory management

- Inventory V3 architecture focused on warehouses, driver inventory,
  and client reserves.
- Client-level inventory auditing and stock delivery tracking.
- Product availability management based on client business type.
- Enhanced product catalog configuration, including base units, issue units,
  package quantities, and loose-unit support.
- Improved inventory quantity precision and whole-unit validation.
- Mandatory non-negative par levels for active client-product assignments.
- Database safeguards protecting existing inventory records and client
  par levels against incompatible product configuration changes.
- Updated OCS product catalog and additional product definitions.

#### Database and backend

- Dedicated machine assignment tables for daily route stops, recurring
  route templates, and route template exceptions.
- Dedicated machine service confirmation records.
- Enhanced route generation functions supporting multi-machine client stops.
- Improved route occurrence and machine assignment conflict validation.
- Additional database constraints and triggers protecting route and
  inventory data integrity.
- Enhanced inventory product assignment validation and business-type
  compatibility safeguards.
- Updated database functions and access policies supporting the new
  service visit and inventory architecture.

### Changed

#### Service visit workflow

- Replaced individual machine-based route stops with client-based route
  stops supporting multiple machines.
- Consolidated client inventory counting and delivery into a shared
  client service visit.
- Separated machine servicing from client inventory stock movements.
- Updated service visit completion to accommodate individual machine
  service outcomes.
- Preserved machine-specific identification and drink count requirements
  within the consolidated workflow.
- Updated service visit summaries and completed visit history to reflect
  the new architecture.

#### Route management

- Recurring route templates now support multiple machines assigned to
  a single client stop.
- Daily route generation supports both multi-machine client stops and
  existing compatible route configurations.
- Route scheduling validation now accounts for individual machine
  assignments within grouped client stops.
- Route template exceptions support machine assignments for additional
  client stops.

#### Inventory management

- Client reserve inventory is now the primary inventory tracking location
  at customer sites.
- Machine servicing is recorded independently of inventory consumption.
- Product quantities are normalized according to configured base units
  and package conversion factors.
- Product packaging changes are subject to additional safeguards when
  existing inventory or client par-level records depend on the current
  configuration.
- Client-product assignments are validated against the client's
  business type.
- Updated product catalog definitions to improve packaging consistency
  and inventory counting accuracy.

### Fixed

#### Mobile application

- Fixed service visits completed offline being lost after application
  restart before synchronization.
- Fixed authenticated application startup when network connectivity
  is unavailable.
- Prevented cached employee profiles from being incorrectly reused
  across different authenticated users.
- Improved recovery of locally persisted service visit data.
- Improved handling of queued synchronization operations.
- Improved reliability of offline service visit completion and recovery.

#### Database and inventory

- Strengthened validation of product packaging conversion factors.
- Prevented incompatible base-unit changes when existing client par
  levels depend on the current base unit.
- Improved validation of inventory quantity precision.
- Prevented invalid or incompatible client-product assignments.
- Strengthened machine ownership validation within route stops and
  recurring route templates.
- Improved protection of completed service records and cancelled routes
  against invalid modifications.

### Removed

- Legacy machine-level inventory tracking.
- Machine refill quantity recording as a mandatory service visit operation.
- Legacy machine refill tables and obsolete database functions.
- Machine inventory locations no longer required by Inventory V3.
- Redundant client inventory counting and delivery operations for machines
  grouped within the same client service visit.

### Breaking changes

- The service visit architecture has changed from machine-based visits
  to client-based multi-machine visits.
- Inventory V3 no longer maintains individual machine stock balances.
- Legacy machine refill database structures and related operations
  have been removed.
- Product packaging and quantity validation rules have been strengthened.
- Existing recurring route templates require production-specific data
  transformation to benefit from grouped client stops.
- Previous mobile application versions must not continue submitting
  legacy service visit or inventory data after the production migration.
- Existing offline service visit data and queued inventory operations
  must be resolved before transitioning to the new operational architecture.

### Production data migration

The production upgrade requires a controlled database migration and
operational data transition.

#### Master data preservation

- Preserve existing authentication accounts and application users.
- Preserve driver, technician, manager, and administrator profiles.
- Preserve existing clients and customer locations.
- Preserve existing machines, serial numbers, and QR code identifiers.
- Preserve warehouses and applicable inventory locations.
- Preserve existing inventory product identifiers and client-product
  relationships.
- Preserve recurring route schedules and applicable route template exceptions.

#### Operational data transition

- Reset legacy operational records in accordance with the approved
  production cleanup scope.
- Remove obsolete machine-level inventory locations and stock
  tracking structures.
- Establish new warehouse, driver, and client reserve opening inventory
  balances through physical inventory recounts.
- Preserve physical machine drink counters and establish appropriate
  reading baselines where required.
- Prevent obsolete offline operations from synchronizing into the
  upgraded production database.

#### Recurring route transformation

- Preserve existing driver assignments, recurring schedules, and
  client visit frequencies.
- Consolidate individual machine stops belonging to the same client
  into shared client stops.
- Preserve individual machine assignments and drink count requirements.
- Preserve existing machine QR code identifiers.
- Preserve the original client visit sequence wherever possible.
- Transform Diana's five existing recurring route templates from
  74 individual weekly machine stops into 44 client-based stops while
  retaining all 74 weekly machine service assignments.
- Regenerate daily routes using the updated recurring route configuration.

#### Product catalog transformation

- Preserve existing product identifiers and client-product assignments.
- Prevent duplicate product creation during catalog migrations.
- Update verified cup and lid packaging configurations to support
  individual-unit counting.
- Convert existing client par levels where product base units change.
- Validate product package conversion factors before initializing
  opening inventory balances.
- Resolve product business-type compatibility before resuming
  inventory operations.

### Deployment notes

- Confirm that a recoverable production database backup is available
  before applying database migrations.
- Disable automatic daily route generation during the production migration.
- Prevent legacy web and mobile applications from submitting operational
  writes during the migration.
- Apply all pending database migrations in the verified dependency order.
- Execute required production-specific product catalog and client
  par-level transformations at the appropriate migration stages.
- Execute the recurring route template transformation.
- Validate database constraints, functions, access policies, and
  migration history.
- Verify preservation of production master data.
- Configure web and mobile environment variables for the target environment.
- Deploy the updated complete-service-visit Supabase Edge Function
  and configure its required secrets.
- Verify Supabase authentication URLs for the deployed web application.
- Verify Resend configuration and the verified sending domain for
  client service emails.
- Deploy the updated web administration application.
- Distribute the updated mobile application through the configured
  release channels.
- Prevent incompatible mobile application versions from accessing
  the upgraded operational workflow.
- Establish opening inventory balances through physical inventory recounts.
- Regenerate daily routes and validate recurring route generation.
- Re-enable automatic route generation after successful production
  acceptance testing.

---

## 1.0.1

### Added

- Initial release of the web administration dashboard and driver mobile app.

#### Mobile app

- Driver authentication and role-based access.
- Clock-in and clock-out with location checks and selfie capture.
- Assigned daily routes, stop details, and map navigation.
- Service visit arrival checks with geofence validation.
- QR scanning to identify and validate the selected machine.
- Machine digital passport with machine information.
- Before-service and after-service photo capture.
- Optional drink count recording.
- Client reserve inventory counting with case and loose-unit entry.
- Previous client reserve balances for inventory comparison.
- Stock delivery recording from driver inventory to client reserve.
- Machine refill recording from client reserve inventory.
- Service visit summary and completion.
- Technical issue reporting during service visits.
- Local service visit persistence, recovery, and synchronization.
- Driver location tracking while clocked in.

#### Web administration

- Admin authentication, password recovery, and role-based access.
- User creation, profile updates, role changes, and account activation controls.
- Daily route management and driver assignments.
- Reusable route templates and schedule exceptions.
- Warehouse and customer machine management.
- Live fleet map with realtime driver location updates.
- Time entry listing, attendance review, and time clock settings.
- Technical issue management with technician assignment and status updates.
- Service visit history and visit details.
- Inventory balance views and movement history.
- Warehouse stock transfers.
- Inventory reconciliation and reconciliation history.

#### Inventory and client communication

- Inventory tracking across warehouses, drivers, client reserves, and machines.
- Product packaging configuration and normalization into base units.
- Inventory movement validation and an immutable movement ledger.
- Service completion email integration with before/after photo links and a
  client satisfaction survey.
- Client satisfaction survey with an optional Google review prompt.

### Fixed

- MOB-FLEET-07: Retry uploading queued location pings when an authenticated
  user brings the app to the foreground. Previously, pings recorded offline
  could remain queued after connectivity returned until another location
  update or tracking lifecycle event occurred.
- Preserve queued location pings when an upload fails so they can be
  retried later.

### Deployment notes

- Apply the database migrations included in this release to the target
  Supabase project.
- Configure web and mobile environment variables for the target environment.
- Deploy the complete-service-visit Supabase Edge Function and configure
  its required secrets.
- Configure Supabase authentication URLs for the deployed web app.
- Configure Resend with a verified sending domain for client service emails.
