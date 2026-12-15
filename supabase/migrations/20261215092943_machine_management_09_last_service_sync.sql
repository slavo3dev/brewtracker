-- ============================================================
-- MACHINE-1.9
-- Machine Management: Last Service Synchronization
-- ============================================================

BEGIN;


-- ============================================================
-- 1. Resolve machines associated with a completed service visit
--
-- Legacy visits:
--   service_visit_summaries.machine_id
--
-- Multi-machine visits:
--   machine_service_confirmations
-- ============================================================

CREATE OR REPLACE FUNCTION
    public.machine_management_get_serviced_machines(
        p_summary_id uuid
    )

RETURNS TABLE (
    machine_id uuid,
    completed_at timestamptz
)

LANGUAGE sql

STABLE

SECURITY DEFINER

SET search_path = ''

AS $function$

    -- Legacy single-machine service visit.

    SELECT
        s.machine_id,
        s.completed_at

    FROM public.service_visit_summaries s

    WHERE s.id = p_summary_id
      AND s.machine_id IS NOT NULL

    UNION

    -- Inventory V3 multi-machine service visit.

    SELECT
        c.machine_id,
        s.completed_at

    FROM public.service_visit_summaries s

    JOIN public.machine_service_confirmations c
        ON c.source_visit_id = s.source_visit_id
       AND c.stop_id = s.stop_id
       AND c.client_id = s.client_id
       AND c.confirmed_by = s.completed_by

    JOIN public.stop_machines sm
        ON sm.stop_id = s.stop_id
       AND sm.machine_id = c.machine_id

    WHERE s.id = p_summary_id
      AND s.machine_id IS NULL
      AND c.confirmed_at <= s.completed_at
      AND c.outcome IN (
          'refilled',
          'not_needed',
          'unable_to_refill'
      );

$function$;


-- ============================================================
-- 2. Synchronize last service timestamp
--
-- Only move last_service_at forward.
-- Never overwrite a newer service date with an older one.
-- ============================================================

CREATE OR REPLACE FUNCTION
    public.machine_management_sync_last_service()

RETURNS trigger

LANGUAGE plpgsql

SECURITY DEFINER

SET search_path = ''

AS $function$

DECLARE

    v_service record;

BEGIN

    -- Ignore updates that do not affect service completion.

    IF TG_OP = 'UPDATE' THEN

        IF NEW.completed_at IS NOT DISTINCT FROM OLD.completed_at
           AND NEW.machine_id IS NOT DISTINCT FROM OLD.machine_id
           AND NEW.source_visit_id
               IS NOT DISTINCT FROM OLD.source_visit_id
           AND NEW.stop_id IS NOT DISTINCT FROM OLD.stop_id
           AND NEW.client_id IS NOT DISTINCT FROM OLD.client_id
           AND NEW.completed_by
               IS NOT DISTINCT FROM OLD.completed_by THEN

            RETURN NEW;

        END IF;

    END IF;


    -- Process machines in deterministic order.

    FOR v_service IN

        SELECT
            serviced.machine_id,
            serviced.completed_at

        FROM public.machine_management_get_serviced_machines(
            NEW.id
        ) serviced

        ORDER BY serviced.machine_id

    LOOP

        UPDATE public.machines m

        SET
            last_service_at = v_service.completed_at,
            updated_at = pg_catalog.clock_timestamp()

        WHERE m.id = v_service.machine_id

          AND (
              m.last_service_at IS NULL
              OR m.last_service_at < v_service.completed_at
          );

    END LOOP;

    RETURN NEW;

END;

$function$;


-- ============================================================
-- 3. Synchronize automatically after summary persistence
--
-- Notification updates do not invoke this trigger.
-- ============================================================

CREATE TRIGGER machine_management_last_service_trigger

AFTER INSERT OR UPDATE OF
    completed_at,
    machine_id,
    source_visit_id,
    stop_id,
    client_id,
    completed_by

ON public.service_visit_summaries

FOR EACH ROW

EXECUTE FUNCTION
    public.machine_management_sync_last_service();


-- ============================================================
-- 4. Backfill historical last service dates
-- ============================================================

WITH historical_services AS (

    -- Legacy single-machine visits.

    SELECT
        s.machine_id,
        s.completed_at

    FROM public.service_visit_summaries s

    WHERE s.machine_id IS NOT NULL

    UNION ALL

    -- Inventory V3 multi-machine visits.

    SELECT
        c.machine_id,
        s.completed_at

    FROM public.service_visit_summaries s

    JOIN public.machine_service_confirmations c
        ON c.source_visit_id = s.source_visit_id
       AND c.stop_id = s.stop_id
       AND c.client_id = s.client_id
       AND c.confirmed_by = s.completed_by

    JOIN public.stop_machines sm
        ON sm.stop_id = s.stop_id
       AND sm.machine_id = c.machine_id

    WHERE s.machine_id IS NULL
      AND c.confirmed_at <= s.completed_at
      AND c.outcome IN (
          'refilled',
          'not_needed',
          'unable_to_refill'
      )

),

latest_services AS (

    SELECT
        machine_id,
        max(completed_at) AS last_service_at

    FROM historical_services

    GROUP BY machine_id

)

UPDATE public.machines m

SET
    last_service_at = latest.last_service_at,
    updated_at = pg_catalog.clock_timestamp()

FROM latest_services latest

WHERE m.id = latest.machine_id

  AND (
      m.last_service_at IS NULL
      OR m.last_service_at < latest.last_service_at
  );


-- ============================================================
-- 5. Restrict internal function execution
-- ============================================================

REVOKE ALL ON FUNCTION
    public.machine_management_get_serviced_machines(uuid),
    public.machine_management_sync_last_service()

FROM PUBLIC, anon, authenticated, service_role;


COMMIT;