-- INV-V3-05: Activate the parent route on a valid stop arrival.
-- Supports idempotent recovery of previously recorded arrivals.

CREATE OR REPLACE FUNCTION public.mark_service_stop_arrived(
  p_stop_id uuid,
  p_arrived_at timestamptz
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_route_id uuid;
  v_route_status public.route_status;
  v_stop_status public.stop_status;
  v_existing_arrival timestamptz;
BEGIN
  IF p_stop_id IS NULL OR p_arrived_at IS NULL THEN
    RAISE EXCEPTION 'Stop ID and arrival timestamp are required';
  END IF;

  -- Resolve the route before acquiring locks.
  SELECT s.route_id
  INTO v_route_id
  FROM public.stops s
  WHERE s.id = p_stop_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Service stop not found';
  END IF;

  IF NOT (
    public.is_field_staff()
    AND public.current_user_has_route(v_route_id)
  ) THEN
    RAISE EXCEPTION 'Not authorized to update this service stop'
      USING ERRCODE = '42501';
  END IF;

  -- Lock the route before the stop to preserve lock ordering.
  SELECT r.status
  INTO v_route_status
  FROM public.routes r
  WHERE r.id = v_route_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Service route not found';
  END IF;

  SELECT s.status, s.arrived_at
  INTO v_stop_status, v_existing_arrival
  FROM public.stops s
  WHERE s.id = p_stop_id
    AND s.route_id = v_route_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION
      'Service stop changed during arrival synchronization';
  END IF;

  IF v_route_status NOT IN ('scheduled', 'in_progress') THEN
    RAISE EXCEPTION
      'Only scheduled or in-progress routes can record arrival';
  END IF;

  IF v_stop_status IN ('completed', 'skipped') THEN
    RAISE EXCEPTION
      'Cannot record arrival for a closed stop';
  END IF;

  IF v_existing_arrival IS NOT NULL THEN
    -- Accept only an exact retry of the original arrival.
    IF v_existing_arrival <> p_arrived_at THEN
      RAISE EXCEPTION
        'Stop already has a different arrival timestamp';
    END IF;

    -- A previously arrived stop must already be in progress.
    IF v_stop_status <> 'in_progress' THEN
      RAISE EXCEPTION
        'An arrived stop must be in progress';
    END IF;
  ELSE
    IF v_stop_status <> 'pending' THEN
      RAISE EXCEPTION
        'Only pending stops can record their first arrival';
    END IF;

    UPDATE public.stops
    SET status = 'in_progress',
        arrived_at = p_arrived_at
    WHERE id = p_stop_id
      AND arrived_at IS NULL;
  END IF;

  -- Also repairs scheduled routes whose arrival was recorded
  -- before this migration, when the exact timestamp is retried.
  IF v_route_status = 'scheduled' THEN
    UPDATE public.routes
    SET status = 'in_progress',
        updated_at = now()
    WHERE id = v_route_id
      AND status = 'scheduled';
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.mark_service_stop_arrived(
  uuid, timestamptz
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.mark_service_stop_arrived(
  uuid, timestamptz
) TO authenticated;