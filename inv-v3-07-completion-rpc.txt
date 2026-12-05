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
        FROM public.machine_refills mr
        WHERE mr.source_visit_id = v_visit_id
          AND mr.stop_id = p_stop_id
          AND mr.client_id = p_client_id
          AND mr.machine_id = sm.machine_id
          AND mr.refilled_by = v_user_id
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
    FROM public.machine_refills mr
    WHERE mr.source_visit_id = v_visit_id
      AND mr.stop_id = p_stop_id
      AND mr.confirmed_at > p_completed_at
  ) THEN
    RAISE EXCEPTION 'Machine confirmation cannot follow visit completion';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.machine_refills mr
    WHERE mr.source_visit_id = v_visit_id
      AND (
        mr.stop_id IS DISTINCT FROM p_stop_id
        OR mr.client_id IS DISTINCT FROM p_client_id
        OR mr.refilled_by IS DISTINCT FROM v_user_id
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

