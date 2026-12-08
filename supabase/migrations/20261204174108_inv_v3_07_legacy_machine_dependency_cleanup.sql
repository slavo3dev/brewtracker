BEGIN;

CREATE OR REPLACE FUNCTION public.guard_completed_multi_machine_inventory()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_row record;
  v_visit_id text;
  v_stop_id uuid;
  v_status public.stop_status;
  v_side integer;
  v_side_count integer;
BEGIN
  v_side_count := CASE WHEN TG_OP = 'UPDATE' THEN 2 ELSE 1 END;
  FOR v_side IN 1..v_side_count LOOP
    IF TG_OP = 'DELETE' OR (TG_OP = 'UPDATE' AND v_side = 1) THEN
      v_row := OLD;
    ELSE
      v_row := NEW;
    END IF;
    v_visit_id := NULL;
    v_stop_id := NULL;
    IF TG_TABLE_NAME IN (
      'client_reserve_snapshots', 'client_deliveries',
      'machine_service_confirmations'
    ) THEN
      v_visit_id := v_row.source_visit_id;
      v_stop_id := v_row.stop_id;
    ELSIF TG_TABLE_NAME = 'client_reserve_snapshot_items' THEN
      SELECT s.source_visit_id, s.stop_id
        INTO v_visit_id, v_stop_id
      FROM public.client_reserve_snapshots s
      WHERE s.id = v_row.snapshot_id;
    ELSIF TG_TABLE_NAME = 'client_delivery_items' THEN
      SELECT d.source_visit_id, d.stop_id
        INTO v_visit_id, v_stop_id
      FROM public.client_deliveries d
      WHERE d.id = v_row.delivery_id;
    ELSE
      RAISE EXCEPTION 'Unsupported inventory trigger table';
    END IF;
    IF v_visit_id IS NULL OR v_stop_id IS NULL THEN
      RAISE EXCEPTION 'Inventory visit association is required';
    END IF;
    SELECT s.status INTO v_status
    FROM public.stops s
    WHERE s.id = v_stop_id AND s.machine_id IS NULL;
    IF FOUND AND v_status = 'completed' THEN
      IF TG_OP = 'UPDATE' AND to_jsonb(OLD) = to_jsonb(NEW) THEN
        CONTINUE;
      END IF;
      RAISE EXCEPTION
        'Inventory cannot be modified after multi-machine visit completion';
    END IF;
  END LOOP;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.remove_route_stop_exception(
  p_route_template_id uuid,
  p_exception_date date,
  p_route_template_stop_id uuid,
  p_notes text DEFAULT NULL::text,
  p_created_by uuid DEFAULT NULL::uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_template_stop public.route_template_stops%rowtype;
  v_route public.routes%rowtype;
  v_route_exists boolean := false;
  v_exception_id uuid;
  v_stop_id uuid;
BEGIN
  IF p_route_template_id IS NULL THEN
    RAISE EXCEPTION 'Route template is required.';
  END IF;
  IF p_exception_date IS NULL THEN
    RAISE EXCEPTION 'Exception date is required.';
  END IF;
  IF p_route_template_stop_id IS NULL THEN
    RAISE EXCEPTION 'Route template stop is required.';
  END IF;

  SELECT rts.* INTO v_template_stop
  FROM public.route_template_stops rts
  WHERE rts.id = p_route_template_stop_id
    AND rts.route_template_id = p_route_template_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Template stop does not belong to this route template.';
  END IF;

  SELECT r.* INTO v_route
  FROM public.routes r
  WHERE r.source_route_template_id = p_route_template_id
    AND r.route_date = p_exception_date
  FOR UPDATE;
  v_route_exists := FOUND;

  IF v_route_exists THEN
    IF v_route.status IN (
      'in_progress'::public.route_status,
      'completed'::public.route_status
    ) THEN
      RAISE EXCEPTION 'This route has already started and its stops can no longer be changed.';
    END IF;
    IF v_route.status = 'cancelled'::public.route_status THEN
      RAISE EXCEPTION 'Stops cannot be changed on a cancelled route.';
    END IF;
  END IF;

  INSERT INTO public.route_template_stop_exceptions (
    route_template_id,
    exception_date,
    exception_type,
    route_template_stop_id,
    notes,
    created_by
  )
  VALUES (
    p_route_template_id,
    p_exception_date,
    'remove'::public.route_stop_exception_type,
    nullif(trim(p_notes), ''),
    p_created_by
  )
  ON CONFLICT (
    route_template_id,
    exception_date,
    route_template_stop_id
  )
  WHERE exception_type = 'remove'::public.route_stop_exception_type
  DO UPDATE SET
    notes = excluded.notes,
    updated_at = now()
  RETURNING id INTO v_exception_id;

  IF NOT v_route_exists THEN
    RETURN v_exception_id;
  END IF;

  SELECT s.id INTO v_stop_id
  FROM public.stops s
  WHERE s.route_id = v_route.id
    AND s.source_route_template_stop_id = p_route_template_stop_id
    AND s.status = 'pending'::public.stop_status
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The generated stop could not be safely identified as a pending recurring stop. Existing routes without source identifiers require manual review.';
  END IF;

  IF EXISTS (SELECT 1 FROM public.client_deliveries WHERE stop_id = v_stop_id)
    OR EXISTS (SELECT 1 FROM public.client_reserve_snapshots WHERE stop_id = v_stop_id)
    OR EXISTS (SELECT 1 FROM public.inventory_audits WHERE stop_id = v_stop_id)
    OR EXISTS (SELECT 1 FROM public.inventory_movements WHERE stop_id = v_stop_id)
    OR EXISTS (SELECT 1 FROM public.inventory_restock_drops WHERE stop_id = v_stop_id)
    OR EXISTS (SELECT 1 FROM public.machine_service_confirmations WHERE stop_id = v_stop_id)
    OR EXISTS (SELECT 1 FROM public.machine_meter_readings WHERE service_stop_id = v_stop_id)
    OR EXISTS (SELECT 1 FROM public.service_visit_photos WHERE stop_id = v_stop_id)
    OR EXISTS (SELECT 1 FROM public.service_visit_signatures WHERE stop_id = v_stop_id)
    OR EXISTS (SELECT 1 FROM public.service_visit_summaries WHERE stop_id = v_stop_id)
    OR EXISTS (SELECT 1 FROM public.technical_tickets WHERE stop_id = v_stop_id)
    OR EXISTS (SELECT 1 FROM public.time_entries WHERE stop_id = v_stop_id)
  THEN
    RAISE EXCEPTION 'The generated stop has operational activity and cannot be removed.';
  END IF;

  DELETE FROM public.stop_machines
  WHERE stop_id = v_stop_id;

  DELETE FROM public.stops s
  WHERE s.id = v_stop_id
    AND s.route_id = v_route.id
    AND s.status = 'pending'::public.stop_status;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The generated stop could not be removed.';
  END IF;

  RETURN v_exception_id;
END;
$function$;

COMMIT;
