-- INV-V3-07-C Stage 3.4B
-- Development/test data has been explicitly reset. No DROP CASCADE.
-- Apply only after Stage 3.4A and after checking application callers.
BEGIN;

DO $check$
DECLARE
  v_count bigint;
BEGIN
  IF to_regclass('public.machine_refills') IS NULL
     OR to_regclass('public.machine_refill_items') IS NULL
     OR to_regclass('public.machine_service_confirmations') IS NULL THEN
    RAISE EXCEPTION 'Unexpected schema: legacy/new confirmation tables not found';
  END IF;

  SELECT count(*) INTO v_count FROM public.machine_refills;
  IF v_count <> 0 THEN RAISE EXCEPTION 'machine_refills still contains % rows', v_count; END IF;
  SELECT count(*) INTO v_count FROM public.machine_refill_items;
  IF v_count <> 0 THEN RAISE EXCEPTION 'machine_refill_items still contains % rows', v_count; END IF;
  SELECT count(*) INTO v_count FROM public.inventory_movements;
  IF v_count <> 0 THEN RAISE EXCEPTION 'inventory_movements still contains % rows', v_count; END IF;
  SELECT count(*) INTO v_count FROM public.machine_service_confirmations;
  IF v_count <> 0 THEN RAISE EXCEPTION 'machine_service_confirmations still contains % rows', v_count; END IF;

  -- Refuse to proceed if any other table has an FK to either legacy table.
  IF EXISTS (
    SELECT 1 FROM pg_constraint c
    WHERE c.contype = 'f'
      AND c.confrelid IN ('public.machine_refills'::regclass, 'public.machine_refill_items'::regclass)
      AND c.conrelid NOT IN ('public.machine_refills'::regclass, 'public.machine_refill_items'::regclass)
  ) THEN
    RAISE EXCEPTION 'External FK still references a legacy refill table';
  END IF;

  -- Machine inventory locations should be empty and unused.
  IF EXISTS (
    SELECT 1 FROM public.inventory_movements m
    JOIN public.inventory_locations l
      ON l.id IN (m.from_location_id, m.to_location_id)
    WHERE l.location_type::text = 'machine'
  ) THEN
    RAISE EXCEPTION 'Machine inventory locations still referenced by movements';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.inventory_reconciliations r
    JOIN public.inventory_locations l ON l.id = r.inventory_location_id
    WHERE l.location_type::text = 'machine'
  ) THEN
    RAISE EXCEPTION 'Machine inventory locations still referenced by reconciliations';
  END IF;

  -- Stage 3.4A must have removed direct references from active functions.
  IF EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN ('guard_completed_multi_machine_inventory', 'remove_route_stop_exception')
      AND (pg_get_functiondef(p.oid) ILIKE '%machine_refills%'
           OR pg_get_functiondef(p.oid) ILIKE '%machine_refill_items%')
  ) THEN
    RAISE EXCEPTION 'Stage 3.4A active function cleanup is missing';
  END IF;
END;
$check$;

-- Old movement guard checks legacy refill records; path validation already rejects new machine_refill movements.
DROP TRIGGER IF EXISTS guard_machine_service_confirmation_movements ON public.inventory_movements;

-- Drop old tables without CASCADE; their table-bound triggers disappear with them.
DROP TABLE public.machine_refill_items;
DROP TABLE public.machine_refills;

-- Retire obsolete functions. These are exact known signatures, not wildcard drops.
DROP FUNCTION IF EXISTS public.save_machine_refill(text, uuid, uuid, uuid, timestamptz, jsonb);
DROP FUNCTION IF EXISTS public.save_machine_refill_legacy_impl(text, uuid, uuid, uuid, timestamptz, jsonb);
DROP FUNCTION IF EXISTS public.was_machine_refilled(uuid);
DROP FUNCTION IF EXISTS public.guard_machine_service_confirmation();
DROP FUNCTION IF EXISTS public.guard_machine_service_confirmation_items();
DROP FUNCTION IF EXISTS public.guard_machine_service_confirmation_movements();

-- Keep warehouse, driver, and client reserve locations unchanged.
DELETE FROM public.inventory_locations WHERE location_type::text = 'machine';

DO $verify$
BEGIN
  IF EXISTS (SELECT 1 FROM public.inventory_locations WHERE location_type::text = 'machine') THEN
    RAISE EXCEPTION 'Machine locations remain after cleanup';
  END IF;
  IF to_regclass('public.machine_refills') IS NOT NULL
     OR to_regclass('public.machine_refill_items') IS NOT NULL THEN
    RAISE EXCEPTION 'Legacy refill tables still exist';
  END IF;
  IF to_regclass('public.machine_service_confirmations') IS NULL THEN
    RAISE EXCEPTION 'New machine confirmations table is missing';
  END IF;
END;
$verify$;

COMMIT;
