-- MACHINE-1.3
-- Introduce physical warehouse assignment and regional ownership.
--
-- Preserve existing machine identities, client assignments,
-- service history and Inventory V3 transfer protection.

BEGIN;

-- =========================================================
-- 1. Extend the machine table
-- =========================================================

ALTER TABLE public.machines
  ADD COLUMN warehouse_id uuid,
  ADD COLUMN region text;


-- =========================================================
-- 2. Add warehouse foreign key
-- =========================================================

ALTER TABLE public.machines
  ADD CONSTRAINT machines_warehouse_id_fkey
    FOREIGN KEY (warehouse_id)
    REFERENCES public.warehouses(id)
    ON DELETE RESTRICT;


-- =========================================================
-- 3. Backfill regional ownership from existing clients
-- =========================================================

UPDATE public.machines AS m
SET region = c.region
FROM public.clients AS c
WHERE c.id = m.client_id
  AND c.region IS NOT NULL
  AND BTRIM(c.region) <> '';


-- =========================================================
-- 4. Allow machines without a client assignment
-- =========================================================

ALTER TABLE public.machines
  ALTER COLUMN client_id DROP NOT NULL;


-- =========================================================
-- 5. Prevent simultaneous client and warehouse assignment
-- =========================================================

ALTER TABLE public.machines
  ADD CONSTRAINT machines_exclusive_location_check
  CHECK (
    client_id IS NULL
    OR warehouse_id IS NULL
  );


-- =========================================================
-- 6. Active machines must belong to a client
-- =========================================================

ALTER TABLE public.machines
  ADD CONSTRAINT machines_active_location_check
  CHECK (
    status <> 'active'::public.machine_status
    OR (
      client_id IS NOT NULL
      AND warehouse_id IS NULL
    )
  );


-- =========================================================
-- 7. Stored machines must belong to a warehouse
-- =========================================================

ALTER TABLE public.machines
  ADD CONSTRAINT machines_stored_location_check
  CHECK (
    status <> 'stored'::public.machine_status
    OR (
      client_id IS NULL
      AND warehouse_id IS NOT NULL
    )
  );


-- =========================================================
-- 8. Prevent empty regional ownership values
-- =========================================================

ALTER TABLE public.machines
  ADD CONSTRAINT machines_region_not_blank_check
  CHECK (
    region IS NULL
    OR BTRIM(region) <> ''
  );


-- =========================================================
-- 9. Add indexes for warehouse and regional queries
-- =========================================================

CREATE INDEX machines_warehouse_idx
  ON public.machines (warehouse_id);

CREATE INDEX machines_region_idx
  ON public.machines (region);

COMMIT;