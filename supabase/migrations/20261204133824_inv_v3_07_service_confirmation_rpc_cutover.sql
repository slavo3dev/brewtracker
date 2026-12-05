-- INV-V3-07-C Stage 2: coordinated service confirmation cutover.
-- Requires 20261204132044_inv_v3_07_machine_service_confirmations.sql.
-- Legacy refill schema intentionally retained until Stage 3.

-- Preserve historical confirmation-only records and offline retry identities.
-- Backfill before enabling the completed-stop INSERT guard.
DO $backfill$
DECLARE
  v_expected integer;
  v_matched integer;
BEGIN
  SELECT count(*) INTO v_expected
  FROM public.machine_refills WHERE outcome IS NOT NULL;

  IF EXISTS (
    SELECT 1 FROM public.machine_refills mr
    WHERE mr.outcome IS NOT NULL
      AND (mr.refilled_by IS NULL OR mr.confirmed_at IS NULL
           OR NULLIF(btrim(mr.source_visit_id), '') IS NULL)
  ) THEN
    RAISE EXCEPTION 'Legacy confirmation records have missing required values';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.machine_refills mr
    JOIN public.machine_service_confirmations c
      ON c.source_visit_id = mr.source_visit_id
     AND c.machine_id = mr.machine_id
    WHERE mr.outcome IS NOT NULL
      AND (c.id IS DISTINCT FROM mr.id
        OR c.client_id IS DISTINCT FROM mr.client_id
        OR c.stop_id IS DISTINCT FROM mr.stop_id
        OR c.confirmed_by IS DISTINCT FROM mr.refilled_by
        OR c.confirmed_at IS DISTINCT FROM mr.confirmed_at
        OR c.outcome IS DISTINCT FROM mr.outcome
        OR c.reason IS DISTINCT FROM mr.reason
        OR c.created_at IS DISTINCT FROM mr.created_at)
  ) THEN
    RAISE EXCEPTION 'Conflicting existing machine service confirmation';
  END IF;

  INSERT INTO public.machine_service_confirmations (
    id, source_visit_id, client_id, stop_id, machine_id,
    confirmed_by, confirmed_at, outcome, reason, created_at
  )
  SELECT mr.id, mr.source_visit_id, mr.client_id, mr.stop_id,
         mr.machine_id, mr.refilled_by, mr.confirmed_at,
         mr.outcome, mr.reason, mr.created_at
  FROM public.machine_refills mr
  WHERE mr.outcome IS NOT NULL
  ON CONFLICT (source_visit_id, machine_id) DO NOTHING;

  SELECT count(*) INTO v_matched
  FROM public.machine_refills mr
  JOIN public.machine_service_confirmations c
    ON c.source_visit_id = mr.source_visit_id
   AND c.machine_id = mr.machine_id
  WHERE mr.outcome IS NOT NULL
    AND c.id = mr.id
    AND c.client_id = mr.client_id
    AND c.stop_id = mr.stop_id
    AND c.confirmed_by = mr.refilled_by
    AND c.confirmed_at = mr.confirmed_at
    AND c.outcome = mr.outcome
    AND c.reason IS NOT DISTINCT FROM mr.reason
    AND c.created_at = mr.created_at;

  IF v_matched <> v_expected THEN
    RAISE EXCEPTION 'Confirmation backfill mismatch: expected %, matched %',
      v_expected, v_matched;
  END IF;
END;
$backfill$;

CREATE OR REPLACE FUNCTION public.save_machine_service_confirmation(
  p_source_visit_id text,
  p_client_id uuid,
  p_stop_id uuid,
  p_machine_id uuid,
  p_confirmed_at timestamptz,
  p_outcome text,
  p_reason text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_visit_id text := NULLIF(btrim(p_source_visit_id), '');
  v_reason text := NULLIF(btrim(p_reason), '');
  v_existing public.machine_service_confirmations%ROWTYPE;
  v_confirmation_id uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication is required';
  END IF;
  IF v_visit_id IS NULL THEN
    RAISE EXCEPTION 'A service visit ID is required';
  END IF;
  IF p_client_id IS NULL OR p_stop_id IS NULL OR p_machine_id IS NULL THEN
    RAISE EXCEPTION 'Client, stop and machine IDs are required';
  END IF;
  IF p_confirmed_at IS NULL THEN
    RAISE EXCEPTION 'A confirmation timestamp is required';
  END IF;
  IF p_outcome IS DISTINCT FROM 'refilled'
    AND p_outcome IS DISTINCT FROM 'not_needed'
    AND p_outcome IS DISTINCT FROM 'unable_to_refill' THEN
    RAISE EXCEPTION 'Invalid machine service outcome';
  END IF;
  IF p_outcome = 'unable_to_refill' THEN
    IF v_reason IS NULL THEN
      RAISE EXCEPTION 'A reason is required when unable to refill';
    END IF;
  ELSIF v_reason IS NOT NULL THEN
    RAISE EXCEPTION 'A reason is only allowed when unable to refill';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.stops s
    JOIN public.routes r ON r.id = s.route_id
    WHERE s.id = p_stop_id
      AND s.client_id = p_client_id
      AND r.driver_id = v_user_id
      AND (
        (s.machine_id = p_machine_id
         AND EXISTS (
           SELECT 1 FROM public.machines m
           WHERE m.id = p_machine_id AND m.client_id = p_client_id
         ))
        OR
        (s.machine_id IS NULL
         AND EXISTS (
           SELECT 1 FROM public.stop_machines sm
           JOIN public.machines m ON m.id = sm.machine_id
           WHERE sm.stop_id = s.id
             AND sm.machine_id = p_machine_id
             AND m.client_id = p_client_id
         )
         AND (SELECT COUNT(*) FROM public.stop_machines sm
              WHERE sm.stop_id = s.id) >= 1)
      )
  ) THEN
    RAISE EXCEPTION 'The service stop is not assigned to the current driver';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.stops s
    WHERE s.id = p_stop_id AND s.machine_id IS NOT NULL
  ) THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.client_reserve_snapshots snapshot
      WHERE snapshot.source_visit_id = v_visit_id
        AND snapshot.client_id = p_client_id
        AND snapshot.stop_id = p_stop_id
        AND snapshot.machine_id = p_machine_id
        AND snapshot.stage = 'after_service'
        AND snapshot.recorded_by = v_user_id
    ) THEN
      RAISE EXCEPTION
        'Client reserve after service must be synced before machine confirmation';
    END IF;
  ELSE
    IF NOT EXISTS (
      SELECT 1
      FROM public.client_reserve_snapshots snapshot
      JOIN public.client_deliveries delivery
        ON delivery.reserve_snapshot_id = snapshot.id
      WHERE snapshot.source_visit_id = v_visit_id
        AND snapshot.client_id = p_client_id
        AND snapshot.stop_id = p_stop_id
        AND snapshot.machine_id IS NULL
        AND snapshot.stage = 'before_service'
        AND snapshot.recorded_by = v_user_id
        AND delivery.source_visit_id = v_visit_id
        AND delivery.client_id = p_client_id
        AND delivery.stop_id = p_stop_id
        AND delivery.machine_id IS NULL
        AND delivery.delivered_by = v_user_id
    ) THEN
      RAISE EXCEPTION
        'Shared inventory audit and client delivery must be synced before machine confirmation';
    END IF;
  END IF;

  PERFORM public.lock_multi_machine_inventory_stop(v_visit_id, p_stop_id);

  -- Transitional guard until the legacy movement enum is removed.
  IF EXISTS (
    SELECT 1 FROM public.inventory_movements m
    WHERE m.source_visit_id = v_visit_id
      AND m.movement_type = 'machine_refill'
  ) THEN
    RAISE EXCEPTION
      'This visit already contains legacy machine refill inventory movements';
  END IF;

  SELECT * INTO v_existing
  FROM public.machine_service_confirmations
  WHERE source_visit_id = v_visit_id
    AND machine_id = p_machine_id
  FOR UPDATE;

  IF FOUND THEN
    IF v_existing.confirmed_by IS DISTINCT FROM v_user_id
       OR v_existing.client_id IS DISTINCT FROM p_client_id
       OR v_existing.stop_id IS DISTINCT FROM p_stop_id
       OR v_existing.machine_id IS DISTINCT FROM p_machine_id THEN
      RAISE EXCEPTION
        'An existing machine service record belongs to a different visit or driver';
    END IF;
    IF v_existing.outcome = p_outcome
       AND v_existing.reason IS NOT DISTINCT FROM v_reason
       AND v_existing.confirmed_at = p_confirmed_at THEN
      RETURN v_existing.id;
    END IF;
    RAISE EXCEPTION
      'A different machine service confirmation already exists for this visit';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.stops s
    WHERE s.id = p_stop_id AND s.machine_id IS NULL
  ) AND EXISTS (
    SELECT 1 FROM public.client_reserve_snapshots snapshot
    WHERE snapshot.source_visit_id = v_visit_id
      AND snapshot.client_id = p_client_id
      AND snapshot.stop_id = p_stop_id
      AND snapshot.machine_id IS NULL
      AND snapshot.stage = 'after_service'
      AND snapshot.recorded_by = v_user_id
  ) THEN
    RAISE EXCEPTION
      'Cannot add a machine confirmation after shared reserve-after completion';
  END IF;

  INSERT INTO public.machine_service_confirmations (
    source_visit_id, client_id, stop_id, machine_id,
    confirmed_by, confirmed_at, outcome, reason
  ) VALUES (
    v_visit_id, p_client_id, p_stop_id, p_machine_id,
    v_user_id, p_confirmed_at, p_outcome, v_reason
  ) RETURNING id INTO v_confirmation_id;

  RETURN v_confirmation_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.complete_multi_machine_service_visit(
  p_source_visit_id text,
  p_route_id uuid,
  p_stop_id uuid,
  p_client_id uuid,
  p_completed_at timestamptz,
  p_summary jsonb
)
RETURNS TABLE (
  summary_id uuid,
  survey_token uuid,
  notification_status text,
  email_sent_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_visit_id text := NULLIF(btrim(p_source_visit_id), '');
  v_stop public.stops%ROWTYPE;
  v_route_status public.route_status;
  v_signature public.service_visit_signatures%ROWTYPE;
  v_before_id uuid;
  v_existing public.service_visit_summaries%ROWTYPE;
  v_summary jsonb;
  v_machine_count integer;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication is required';
  END IF;

  IF v_visit_id IS NULL
     OR p_route_id IS NULL
     OR p_stop_id IS NULL
     OR p_client_id IS NULL
     OR p_completed_at IS NULL
     OR p_summary IS NULL
     OR jsonb_typeof(p_summary) <> 'object' THEN
    RAISE EXCEPTION 'Invalid multi-machine completion payload';
  END IF;

  -- Match the locking convention used by machine confirmations and
  -- shared after-service inventory persistence.
  PERFORM pg_advisory_xact_lock(hashtextextended(v_visit_id, 0));

  -- Coordinate completion with inventory writes across visit IDs.
  -- Lock order: visit first, then multi-machine stop.
  PERFORM pg_advisory_xact_lock(
    hashtextextended('multi_machine_stop:' || p_stop_id::text, 0)
  );

-- Acquire an exclusive row lock on the parent route before
-- locking the stop. This serializes concurrent completions
-- and avoids upgrading a shared route lock later.
SELECT r.status
INTO v_route_status
FROM public.routes r
WHERE r.id = p_route_id
FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Service route not found';
  END IF;

  SELECT s.*
  INTO v_stop
  FROM public.stops s
  WHERE s.id = p_stop_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Service stop not found';
  END IF;

  SELECT r.status
  INTO v_route_status
  FROM public.routes r
  WHERE r.id = v_stop.route_id
    AND r.id = p_route_id
    AND r.driver_id = v_user_id;

  IF NOT FOUND
     OR v_stop.client_id IS DISTINCT FROM p_client_id
     OR v_stop.machine_id IS NOT NULL THEN
    RAISE EXCEPTION 'Invalid multi-machine stop assignment';
  END IF;

  -- Idempotent retry: use the persisted completion without requiring
  -- inventory and machine confirmations to be revalidated.
  SELECT *
  INTO v_existing
  FROM public.service_visit_summaries s
  WHERE s.source_visit_id = v_visit_id
  FOR UPDATE;

  IF FOUND THEN
    IF v_existing.stop_id IS DISTINCT FROM p_stop_id
       OR v_existing.client_id IS DISTINCT FROM p_client_id
       OR v_existing.machine_id IS NOT NULL
       OR v_existing.completed_by IS DISTINCT FROM v_user_id
       OR v_existing.completed_at IS DISTINCT FROM p_completed_at
       OR v_stop.status <> 'completed'
       OR v_stop.completed_at IS DISTINCT FROM p_completed_at THEN
      RAISE EXCEPTION 'Conflicting completion already exists';
    END IF;

    -- Verify the original client confirmation and submitted summary.
    SELECT *
    INTO v_signature
    FROM public.service_visit_signatures sig
    WHERE sig.source_visit_id = v_visit_id
      AND sig.stop_id = p_stop_id
      AND sig.client_id = p_client_id
      AND sig.machine_id IS NULL
      AND sig.signed_by = v_user_id;

    IF NOT FOUND
       OR NULLIF(btrim(v_signature.storage_path), '') IS NULL THEN
      RAISE EXCEPTION 'Original client confirmation is missing';
    END IF;

    v_summary := p_summary || jsonb_build_object(
      'clientConfirmation',
      jsonb_build_object(
        'signatureId', v_signature.id,
        'storagePath', v_signature.storage_path,
        'signedAt', v_signature.signed_at,
        'confirmedAt', v_signature.signed_at
      )
    );

    IF v_existing.summary IS DISTINCT FROM v_summary THEN
      RAISE EXCEPTION 'Conflicting completion summary already exists';
    END IF;

    -- Repair the parent route on a valid idempotent completion retry.
    -- Do not repeat inventory operations or create another summary.
    IF v_route_status = 'in_progress'
      AND NOT EXISTS (
        SELECT 1
        FROM public.stops s
        WHERE s.route_id = p_route_id
          AND s.status <> 'completed'
      ) THEN
      UPDATE public.routes
      SET status = 'completed',
          updated_at = now()
      WHERE id = p_route_id
        AND status = 'in_progress';
    END IF;

    RETURN QUERY
    SELECT v_existing.id,
          v_existing.survey_token,
          v_existing.notification_status,
          v_existing.email_sent_at;
    RETURN;
  END IF;

  -- Preserve the original completion time for offline synchronization.
  -- Reject completion before arrival when arrival is recorded.
  IF v_stop.arrived_at IS NOT NULL
     AND p_completed_at < v_stop.arrived_at THEN
    RAISE EXCEPTION 'Completion time cannot precede arrival time';
  END IF;

  SELECT count(*)
  INTO v_machine_count
  FROM public.stop_machines sm
  JOIN public.machines m ON m.id = sm.machine_id
  WHERE sm.stop_id = p_stop_id
    AND m.client_id = p_client_id;

  IF v_machine_count < 1
     OR v_machine_count <> (
       SELECT count(*)
       FROM public.stop_machines sm
       WHERE sm.stop_id = p_stop_id
     ) THEN
    RAISE EXCEPTION 'At least one valid assigned machine is required';
  END IF;

  SELECT *
  INTO v_signature
  FROM public.service_visit_signatures sig
  WHERE sig.source_visit_id = v_visit_id
    AND sig.stop_id = p_stop_id
    AND sig.client_id = p_client_id
    AND sig.machine_id IS NULL
    AND sig.signed_by = v_user_id;

  IF NOT FOUND
     OR NULLIF(btrim(v_signature.storage_path), '') IS NULL
     OR v_signature.signed_at > p_completed_at THEN
    RAISE EXCEPTION 'A valid shared client signature is required';
  END IF;

  SELECT snapshot.id
  INTO v_before_id
  FROM public.client_reserve_snapshots snapshot
  WHERE snapshot.source_visit_id = v_visit_id
    AND snapshot.stop_id = p_stop_id
    AND snapshot.client_id = p_client_id
    AND snapshot.machine_id IS NULL
    AND snapshot.stage = 'before_service'
    AND snapshot.recorded_by = v_user_id;

  IF v_before_id IS NULL THEN
    RAISE EXCEPTION 'Shared before-service inventory is required';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.client_deliveries d
    WHERE d.source_visit_id = v_visit_id
      AND d.reserve_snapshot_id = v_before_id
      AND d.stop_id = p_stop_id
      AND d.client_id = p_client_id
      AND d.machine_id IS NULL
      AND d.delivered_by = v_user_id
  ) THEN
    RAISE EXCEPTION 'Shared client delivery is required';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.stop_machines sm
    WHERE sm.stop_id = p_stop_id
      AND NOT EXISTS (
        SELECT 1
        FROM public.machine_service_confirmations mr
        WHERE mr.source_visit_id = v_visit_id
          AND mr.stop_id = p_stop_id
          AND mr.client_id = p_client_id
          AND mr.machine_id = sm.machine_id
          AND mr.confirmed_by = v_user_id
          AND mr.confirmed_at IS NOT NULL
          AND mr.outcome IN (
            'refilled', 'not_needed', 'unable_to_refill'
          )
      )
  ) THEN
    RAISE EXCEPTION 'Every assigned machine requires confirmation';
  END IF;

  -- Machine confirmations must not occur after visit completion.
  IF EXISTS (
    SELECT 1
    FROM public.machine_service_confirmations mr
    WHERE mr.source_visit_id = v_visit_id
      AND mr.stop_id = p_stop_id
      AND mr.confirmed_at > p_completed_at
  ) THEN
    RAISE EXCEPTION 'Machine confirmation cannot follow visit completion';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.machine_service_confirmations mr
    WHERE mr.source_visit_id = v_visit_id
      AND (
        mr.stop_id IS DISTINCT FROM p_stop_id
        OR mr.client_id IS DISTINCT FROM p_client_id
        OR mr.confirmed_by IS DISTINCT FROM v_user_id
        OR NOT EXISTS (
          SELECT 1
          FROM public.stop_machines sm
          WHERE sm.stop_id = p_stop_id
            AND sm.machine_id = mr.machine_id
        )
      )
  ) THEN
    RAISE EXCEPTION 'Unexpected machine confirmation for this visit';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.client_reserve_snapshots snapshot
    WHERE snapshot.source_visit_id = v_visit_id
      AND snapshot.stop_id = p_stop_id
      AND snapshot.client_id = p_client_id
      AND snapshot.machine_id IS NULL
      AND snapshot.stage = 'after_service'
      AND snapshot.recorded_by = v_user_id
  ) THEN
    RAISE EXCEPTION 'Shared after-service inventory is required';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.inventory_movements movement
    WHERE movement.source_visit_id = v_visit_id
      AND movement.movement_type = 'machine_refill'
  ) THEN
    RAISE EXCEPTION 'Legacy machine refill movements are not allowed';
  END IF;

  -- The signature is server-verified, not trusted from the request.
  v_summary := p_summary || jsonb_build_object(
    'clientConfirmation',
    jsonb_build_object(
      'signatureId', v_signature.id,
      'storagePath', v_signature.storage_path,
      'signedAt', v_signature.signed_at,
      'confirmedAt', v_signature.signed_at
    )
  );

  IF v_route_status <> 'in_progress'
     OR v_stop.status <> 'in_progress' THEN
    RAISE EXCEPTION 'Route and stop must be in progress';
  END IF;

  -- A different visit ID must never complete the same stop.
  IF EXISTS (
    SELECT 1
    FROM public.service_visit_summaries existing
    WHERE existing.stop_id = p_stop_id
      AND existing.source_visit_id <> v_visit_id
  ) THEN
    RAISE EXCEPTION
      'This stop already has a summary for another service visit';
  END IF;

  INSERT INTO public.service_visit_summaries (
    source_visit_id,
    stop_id,
    client_id,
    machine_id,
    completed_by,
    completed_at,
    summary
  )
  VALUES (
    v_visit_id,
    p_stop_id,
    p_client_id,
    NULL,
    v_user_id,
    p_completed_at,
    v_summary
  )
  RETURNING *
  INTO v_existing;

  UPDATE public.stops
  SET status = 'completed',
      completed_at = p_completed_at
  WHERE id = p_stop_id;

  -- Complete the parent route only when every stop is completed.
  -- The parent route is already locked FOR UPDATE.
  IF NOT EXISTS (
    SELECT 1
    FROM public.stops s
    WHERE s.route_id = p_route_id
      AND s.status <> 'completed'
  ) THEN
    UPDATE public.routes
    SET status = 'completed',
        updated_at = now()
    WHERE id = p_route_id
      AND status = 'in_progress';
  END IF;

  RETURN QUERY
  SELECT v_existing.id,
        v_existing.survey_token,
        v_existing.notification_status,
        v_existing.email_sent_at;
END;
$function$;

-- Preserve restricted access to the completion RPC.
REVOKE ALL ON FUNCTION public.complete_multi_machine_service_visit(
  text, uuid, uuid, uuid, timestamptz, jsonb
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.complete_multi_machine_service_visit(
  text, uuid, uuid, uuid, timestamptz, jsonb
) TO authenticated;


create or replace function public.remove_route_stop_exception(
  p_route_template_id uuid,
  p_exception_date date,
  p_route_template_stop_id uuid,
  p_notes text default null,
  p_created_by uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_template_stop public.route_template_stops%rowtype;
  v_route public.routes%rowtype;

  v_route_exists boolean := false;
  v_exception_id uuid;
  v_stop_id uuid;
begin

  -- ----------------------------------------------------------
  -- Validate input
  -- ----------------------------------------------------------

  if p_route_template_id is null then
    raise exception
      'Route template is required.';
  end if;


  if p_exception_date is null then
    raise exception
      'Exception date is required.';
  end if;


  if p_route_template_stop_id is null then
    raise exception
      'Route template stop is required.';
  end if;


  -- ----------------------------------------------------------
  -- Validate template stop
  -- ----------------------------------------------------------

  select rts.*
  into v_template_stop

  from public.route_template_stops rts

  where rts.id =
      p_route_template_stop_id

    and rts.route_template_id =
      p_route_template_id;


  if not found then

    raise exception
      'Template stop does not belong to this route template.';

  end if;


  -- ----------------------------------------------------------
  -- Find and lock generated route
  -- ----------------------------------------------------------

  select r.*
  into v_route

  from public.routes r

  where r.source_route_template_id =
      p_route_template_id

    and r.route_date =
      p_exception_date

  for update;


  v_route_exists := found;


  -- ----------------------------------------------------------
  -- Protect immutable operational states
  -- ----------------------------------------------------------

  if v_route_exists then

    if v_route.status in (
      'in_progress'::public.route_status,
      'completed'::public.route_status
    ) then

      raise exception
        'This route has already started and its stops can no longer be changed.';

    end if;


    if v_route.status =
      'cancelled'::public.route_status then

      raise exception
        'Stops cannot be changed on a cancelled route.';

    end if;

  end if;


  -- ----------------------------------------------------------
  -- Save REMOVE exception
  -- ----------------------------------------------------------

  insert into public.route_template_stop_exceptions (
    route_template_id,
    exception_date,
    exception_type,
    route_template_stop_id,
    notes,
    created_by
  )
  values (
    p_route_template_id,
    p_exception_date,
    'remove'::public.route_stop_exception_type,
    p_route_template_stop_id,

    nullif(
      trim(p_notes),
      ''
    ),

    p_created_by
  )

  on conflict (
    route_template_id,
    exception_date,
    route_template_stop_id
  )

  where exception_type =
    'remove'::public.route_stop_exception_type

  do update set

    notes =
      excluded.notes,

    updated_at =
      now()

  returning id
  into v_exception_id;


  -- ----------------------------------------------------------
  -- No generated route yet.
  -- Generator will exclude this template stop later.
  -- ----------------------------------------------------------

  if not v_route_exists then
    return v_exception_id;
  end if;


  -- ----------------------------------------------------------
  -- Locate the exact recurring operational snapshot.
  -- Never infer identity from legacy machine_id or sequence_number.
  -- ----------------------------------------------------------

  select s.id
  into v_stop_id
  from public.stops s
  where s.route_id = v_route.id
    and s.source_route_template_stop_id = p_route_template_stop_id
    and s.status = 'pending'::public.stop_status
  for update;

  if not found then
    raise exception
      'The generated stop could not be safely identified as a pending recurring stop. Existing routes without source identifiers require manual review.';
  end if;

  -- ----------------------------------------------------------
  -- Reject any operational activity, including rows that would
  -- otherwise be silently deleted by ON DELETE CASCADE or
  -- detached by ON DELETE SET NULL.
  -- The stop row lock prevents concurrent FK child inserts
  -- from committing while this transaction removes the stop.
  -- ----------------------------------------------------------

  if exists (select 1 from public.client_deliveries where stop_id = v_stop_id)
    or exists (select 1 from public.client_reserve_snapshots where stop_id = v_stop_id)
    or exists (select 1 from public.inventory_audits where stop_id = v_stop_id)
    or exists (select 1 from public.inventory_movements where stop_id = v_stop_id)
    or exists (select 1 from public.inventory_restock_drops where stop_id = v_stop_id)
    or exists (select 1 from public.machine_service_confirmations where stop_id = v_stop_id)
    or exists (select 1 from public.machine_refills where stop_id = v_stop_id)
    or exists (select 1 from public.machine_meter_readings where service_stop_id = v_stop_id)
    or exists (select 1 from public.service_visit_photos where stop_id = v_stop_id)
    or exists (select 1 from public.service_visit_signatures where stop_id = v_stop_id)
    or exists (select 1 from public.service_visit_summaries where stop_id = v_stop_id)
    or exists (select 1 from public.technical_tickets where stop_id = v_stop_id)
    or exists (select 1 from public.time_entries where stop_id = v_stop_id)
  then
    raise exception
      'The generated stop has operational activity and cannot be removed.';
  end if;

  -- Expected machine assignments are not service history.
  -- Remove them first because their FK to stops uses RESTRICT.
  delete from public.stop_machines
  where stop_id = v_stop_id;

  delete from public.stops s
  where s.id = v_stop_id
    and s.route_id = v_route.id
    and s.status = 'pending'::public.stop_status;

  if not found then
    raise exception 'The generated stop could not be removed.';
  end if;


  -- Preserve the remaining stop sequence numbers.
  -- Gaps are intentional and do not affect stop ordering.

  return v_exception_id;

end;
$$;
CREATE OR REPLACE FUNCTION public.guard_completed_multi_machine_inventory()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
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
      'machine_refills', 'machine_service_confirmations'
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
    ELSIF TG_TABLE_NAME = 'machine_refill_items' THEN
      SELECT r.source_visit_id, r.stop_id
        INTO v_visit_id, v_stop_id
      FROM public.machine_refills r
      WHERE r.id = v_row.machine_refill_id;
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


-- Protect new confirmation inserts against completed multi-machine stops.
CREATE TRIGGER guard_completed_multi_machine_confirmations
BEFORE INSERT ON public.machine_service_confirmations
FOR EACH ROW
EXECUTE FUNCTION public.guard_completed_multi_machine_inventory();

-- Preserve API grants for both RPCs.
REVOKE ALL ON FUNCTION public.save_machine_service_confirmation(
  text, uuid, uuid, uuid, timestamptz, text, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_machine_service_confirmation(
  text, uuid, uuid, uuid, timestamptz, text, text
) TO authenticated;

