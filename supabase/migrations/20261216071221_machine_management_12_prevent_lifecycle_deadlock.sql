BEGIN;

CREATE OR REPLACE FUNCTION
    public.inv_v3_guard_machine_transfer()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$

DECLARE
    v_location_changed boolean;
    v_region_changed boolean;
    v_became_unavailable boolean;

BEGIN

    -- --------------------------------------------------------
    -- Determine whether operational eligibility is affected
    -- --------------------------------------------------------

    v_location_changed :=
        NEW.client_id IS DISTINCT FROM OLD.client_id
        OR
        NEW.warehouse_id IS DISTINCT FROM OLD.warehouse_id;

    v_region_changed :=
        NEW.region IS DISTINCT FROM OLD.region;

    v_became_unavailable :=
        OLD.status = 'active'
        AND NEW.status <> 'active';


    -- Metadata updates and status changes that do not remove
    -- operational eligibility do not require dependency checks.

    IF NOT (
        v_location_changed
        OR v_region_changed
        OR v_became_unavailable
    ) THEN

        RETURN NEW;

    END IF;


    -- --------------------------------------------------------
    -- Acquire dependency locks without waiting
    --
    -- Service completion locks routes and stops before machines.
    -- Management operations lock machines before routes and stops.
    --
    -- NOWAIT prevents a circular waiting dependency while
    -- preserving transactional dependency validation.
    -- --------------------------------------------------------

    BEGIN

        PERFORM 1
        FROM public.stops s
        JOIN public.routes r
            ON r.id = s.route_id
        WHERE s.machine_id = OLD.id

           OR EXISTS (
                SELECT 1
                FROM public.stop_machines sm
                WHERE sm.stop_id = s.id
                  AND sm.machine_id = OLD.id
           )

        ORDER BY s.id, r.id

        FOR SHARE OF s, r NOWAIT;

    EXCEPTION

        WHEN lock_not_available THEN

            RAISE EXCEPTION
                'Machine has a concurrent route operation. Please retry shortly.'
                USING ERRCODE = '55P03';

    END;


    -- --------------------------------------------------------
    -- Protect unresolved legacy operational assignments
    -- --------------------------------------------------------

    IF EXISTS (
        SELECT 1
        FROM public.stops s
        JOIN public.routes r
            ON r.id = s.route_id
        WHERE s.machine_id = OLD.id

          AND (
              s.status = 'in_progress'
              OR (
                  s.status = 'pending'
                  AND r.status::text <> 'cancelled'
              )
          )

    ) THEN

        RAISE EXCEPTION
            'Cannot change machine lifecycle: unresolved legacy stop assignment'
            USING ERRCODE = '23514';

    END IF;


    -- --------------------------------------------------------
    -- Protect unresolved multi-machine operational assignments
    -- --------------------------------------------------------

    IF EXISTS (
        SELECT 1
        FROM public.stop_machines sm
        JOIN public.stops s
            ON s.id = sm.stop_id
        JOIN public.routes r
            ON r.id = s.route_id
        WHERE sm.machine_id = OLD.id

          AND (
              s.status = 'in_progress'
              OR (
                  s.status = 'pending'
                  AND r.status::text <> 'cancelled'
              )
          )

    ) THEN

        RAISE EXCEPTION
            'Cannot change machine lifecycle: unresolved multi-machine stop assignment'
            USING ERRCODE = '23514';

    END IF;


    -- --------------------------------------------------------
    -- Protect active recurring route assignments
    -- --------------------------------------------------------

    PERFORM
        public.machine_management_assert_no_recurring_dependencies(
            OLD.id
        );

    RETURN NEW;

END;

$function$;

COMMIT;