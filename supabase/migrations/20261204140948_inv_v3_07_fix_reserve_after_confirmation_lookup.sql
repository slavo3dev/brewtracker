-- INV-V3-07-C — Stage 3.3A
-- Switch shared reserve-after validation to the new
-- machine_service_confirmations table.
-- Preserve the rest of the existing RPC.

DO $migration$
DECLARE
  v_definition text;
  v_updated text;
BEGIN
  SELECT pg_get_functiondef(p.oid)
  INTO STRICT v_definition
  FROM pg_proc p
  JOIN pg_namespace n
    ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.proname = 'save_client_reserve_after_service'
    AND p.prokind = 'f'
    AND pg_get_function_identity_arguments(p.oid) =
      'p_source_visit_id text, p_client_id uuid, p_stop_id uuid, p_machine_id uuid, p_calculated_at timestamp with time zone';

  -- Ensure the expected legacy lookup exists exactly once.
  IF (
    length(v_definition)
    - length(replace(v_definition, 'from public.machine_refills mr', ''))
  ) / length('from public.machine_refills mr') <> 1
  THEN
    RAISE EXCEPTION
      'Unexpected legacy confirmation lookup; review RPC before migration';
  END IF;

  IF (
    length(v_definition)
    - length(replace(v_definition, 'mr.refilled_by = v_user_id', ''))
  ) / length('mr.refilled_by = v_user_id') <> 1
  THEN
    RAISE EXCEPTION
      'Unexpected driver confirmation field; review RPC before migration';
  END IF;

  v_updated := replace(
    v_definition,
    'from public.machine_refills mr',
    'from public.machine_service_confirmations mr'
  );

  v_updated := replace(
    v_updated,
    'mr.refilled_by = v_user_id',
    'mr.confirmed_by = v_user_id'
  );

  EXECUTE v_updated;
END;
$migration$;

-- Retire direct access to legacy quantity-based refill RPCs.
-- Keep the functions temporarily for dependency inspection.
REVOKE ALL ON FUNCTION public.save_machine_refill(
  text, uuid, uuid, uuid, timestamptz, jsonb
) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.save_machine_refill_legacy_impl(
  text, uuid, uuid, uuid, timestamptz, jsonb
) FROM PUBLIC, anon, authenticated;