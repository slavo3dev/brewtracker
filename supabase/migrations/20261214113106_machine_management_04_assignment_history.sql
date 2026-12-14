-- MACHINE-1.4
-- Introduce permanent machine location assignment history.
--
-- Existing machine locations are recorded as initial snapshots.
-- No historical installation dates are inferred.

BEGIN;

-- =========================================================
-- 1. Create machine assignment history
-- =========================================================

CREATE TABLE public.machine_assignment_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

  machine_id uuid NOT NULL,

  client_id uuid,

  warehouse_id uuid,

  region text,

  assigned_at timestamptz NOT NULL DEFAULT now(),

  unassigned_at timestamptz,

  assigned_by uuid,

  unassigned_by uuid,

  is_initial_snapshot boolean NOT NULL DEFAULT false,

  notes text,

  created_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT machine_assignment_history_machine_id_fkey
    FOREIGN KEY (machine_id)
    REFERENCES public.machines(id)
    ON DELETE RESTRICT,

  CONSTRAINT machine_assignment_history_client_id_fkey
    FOREIGN KEY (client_id)
    REFERENCES public.clients(id)
    ON DELETE RESTRICT,

  CONSTRAINT machine_assignment_history_warehouse_id_fkey
    FOREIGN KEY (warehouse_id)
    REFERENCES public.warehouses(id)
    ON DELETE RESTRICT,

  CONSTRAINT machine_assignment_history_assigned_by_fkey
    FOREIGN KEY (assigned_by)
    REFERENCES public.users(id)
    ON DELETE SET NULL,

  CONSTRAINT machine_assignment_history_unassigned_by_fkey
    FOREIGN KEY (unassigned_by)
    REFERENCES public.users(id)
    ON DELETE SET NULL,

  CONSTRAINT machine_assignment_history_location_check
    CHECK (
      num_nonnulls(client_id, warehouse_id) = 1
    ),

  CONSTRAINT machine_assignment_history_period_check
    CHECK (
      unassigned_at IS NULL
      OR unassigned_at >= assigned_at
    ),

  CONSTRAINT machine_assignment_history_region_check
    CHECK (
      region IS NULL
      OR BTRIM(region) <> ''
    ),

  CONSTRAINT machine_assignment_history_open_actor_check
    CHECK (
      unassigned_at IS NOT NULL
      OR unassigned_by IS NULL
    )
);


-- =========================================================
-- 2. Allow only one open assignment per machine
-- =========================================================

CREATE UNIQUE INDEX machine_assignment_history_open_idx
  ON public.machine_assignment_history (machine_id)
  WHERE unassigned_at IS NULL;


-- =========================================================
-- 3. Add indexes for history queries
-- =========================================================

CREATE INDEX machine_assignment_history_machine_date_idx
  ON public.machine_assignment_history (
    machine_id,
    assigned_at DESC
  );

CREATE INDEX machine_assignment_history_client_idx
  ON public.machine_assignment_history (client_id);

CREATE INDEX machine_assignment_history_warehouse_idx
  ON public.machine_assignment_history (warehouse_id);

CREATE INDEX machine_assignment_history_region_idx
  ON public.machine_assignment_history (region);

CREATE INDEX machine_assignment_history_assigned_by_idx
  ON public.machine_assignment_history (assigned_by);

CREATE INDEX machine_assignment_history_unassigned_by_idx
  ON public.machine_assignment_history (unassigned_by);


-- =========================================================
-- 4. Enable Row Level Security
-- =========================================================

ALTER TABLE public.machine_assignment_history
  ENABLE ROW LEVEL SECURITY;


-- =========================================================
-- 5. Restrict direct application access
-- =========================================================

REVOKE ALL
  ON TABLE public.machine_assignment_history
  FROM PUBLIC, anon, authenticated;


-- =========================================================
-- 6. Backfill existing machine assignments
-- =========================================================

INSERT INTO public.machine_assignment_history (
  machine_id,
  client_id,
  warehouse_id,
  region,
  assigned_at,
  assigned_by,
  is_initial_snapshot,
  notes
)
SELECT
  m.id,
  m.client_id,
  m.warehouse_id,
  m.region,
  now(),
  NULL,
  true,
  'Initial assignment snapshot created during machine management migration.'
FROM public.machines AS m
WHERE num_nonnulls(m.client_id, m.warehouse_id) = 1;


-- =========================================================
-- 7. Document assignment history semantics
-- =========================================================

COMMENT ON TABLE public.machine_assignment_history IS
  'Historical physical location assignments for machines.';

COMMENT ON COLUMN
  public.machine_assignment_history.is_initial_snapshot IS
  'True when the record represents a migrated baseline rather than a known historical assignment event.';

COMMENT ON COLUMN
  public.machine_assignment_history.assigned_at IS
  'Assignment start timestamp, or baseline observation timestamp for initial snapshots.';

COMMENT ON COLUMN
  public.machine_assignment_history.region IS
  'Regional ownership recorded at the time of assignment.';

COMMIT;