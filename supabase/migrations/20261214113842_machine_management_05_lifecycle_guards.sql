BEGIN;

-- ============================================================
-- MACHINE MANAGEMENT 05
-- Machine lifecycle and transfer guards
-- ============================================================


-- ============================================================
-- 1. Validate machine destination and regional ownership
-- ============================================================

CREATE OR REPLACE FUNCTION
    public.machine_management_validate_destination()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_destination_region text;
BEGIN

    -- Prevent simultaneous client and warehouse assignment.
    IF NEW.client_id IS NOT NULL
       AND NEW.warehouse_id IS NOT NULL THEN

        RAISE EXCEPTION
            'Machine cannot belong to a client and warehouse simultaneously'
            USING ERRCODE = '23514';

    END IF;


    -- --------------------------------------------------------
    -- Validate client destination
    -- --------------------------------------------------------

    IF NEW.client_id IS NOT NULL THEN

        SELECT c.region
        INTO v_destination_region
        FROM public.clients c
        WHERE c.id = NEW.client_id
        FOR SHARE;

        IF NOT FOUND THEN

            RAISE EXCEPTION
                'Machine destination client does not exist'
                USING ERRCODE = '23503';

        END IF;


    -- --------------------------------------------------------
    -- Validate warehouse destination
    -- --------------------------------------------------------

    ELSIF NEW.warehouse_id IS NOT NULL THEN

        SELECT w.region
        INTO v_destination_region
        FROM public.warehouses w
        WHERE w.id = NEW.warehouse_id
        FOR SHARE;

        IF NOT FOUND THEN

            RAISE EXCEPTION
                'Machine destination warehouse does not exist'
                USING ERRCODE = '23503';

        END IF;

    END IF;


    -- --------------------------------------------------------
    -- Validate destination region
    -- --------------------------------------------------------

    IF NEW.client_id IS NOT NULL
       OR NEW.warehouse_id IS NOT NULL THEN

        IF v_destination_region IS NULL
           OR pg_catalog.btrim(v_destination_region) = '' THEN

            RAISE EXCEPTION
                'Machine destination must have a valid region'
                USING ERRCODE = '23514';

        END IF;

        -- Derive region for new machine registrations.
        IF TG_OP = 'INSERT' AND NEW.region IS NULL THEN

            NEW.region := v_destination_region;

        END IF;

        -- Reject inconsistent regional ownership.
        IF NEW.region IS DISTINCT FROM v_destination_region THEN

            RAISE EXCEPTION
                'Machine region must match destination region'
                USING ERRCODE = '23514';

        END IF;

    END IF;


    -- --------------------------------------------------------
    -- Preserve ownership when removing a machine from location
    -- --------------------------------------------------------

    IF TG_OP = 'UPDATE' THEN

        IF NEW.client_id IS NULL
           AND NEW.warehouse_id IS NULL
           AND NEW.region IS DISTINCT FROM OLD.region THEN

            RAISE EXCEPTION
                'Unassigned machine must preserve its existing region'
                USING ERRCODE = '23514';

        END IF;

    END IF;


    -- --------------------------------------------------------
    -- Every new or lifecycle-modified machine requires region
    -- --------------------------------------------------------

    IF NEW.region IS NULL
       OR pg_catalog.btrim(NEW.region) = '' THEN

        RAISE EXCEPTION
            'Machine region is required'
            USING ERRCODE = '23514';

    END IF;


    -- --------------------------------------------------------
    -- Validate active machine location
    -- --------------------------------------------------------

    IF NEW.status = 'active' THEN

        IF NEW.client_id IS NULL
           OR NEW.warehouse_id IS NOT NULL THEN

            RAISE EXCEPTION
                'Active machine must be assigned to a client'
                USING ERRCODE = '23514';

        END IF;

    END IF;


    -- --------------------------------------------------------
    -- Validate stored machine location
    -- --------------------------------------------------------

    IF NEW.status = 'stored' THEN

        IF NEW.warehouse_id IS NULL
           OR NEW.client_id IS NOT NULL THEN

            RAISE EXCEPTION
                'Stored machine must be assigned to a warehouse'
                USING ERRCODE = '23514';

        END IF;

    END IF;

    RETURN NEW;

END;
$function$;


-- ============================================================
-- 2. Install destination validation trigger
-- ============================================================

DROP TRIGGER IF EXISTS
    machine_management_validate_destination_trigger
ON public.machines;

CREATE TRIGGER
    machine_management_validate_destination_trigger

BEFORE INSERT OR UPDATE OF
    client_id,
    warehouse_id,
    region,
    status

ON public.machines

FOR EACH ROW

EXECUTE FUNCTION
    public.machine_management_validate_destination();


-- ============================================================
-- 3. Validate recurring route dependencies
-- ============================================================

CREATE OR REPLACE FUNCTION
    public.machine_management_assert_no_recurring_dependencies(
        p_machine_id uuid
    )
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_template_name text;
    v_exception_date date;
BEGIN

    -- --------------------------------------------------------
    -- Legacy recurring template assignments
    -- --------------------------------------------------------

    SELECT rt.name
    INTO v_template_name
    FROM public.route_template_stops rts
    JOIN public.route_templates rt
        ON rt.id = rts.route_template_id
    WHERE rts.machine_id = p_machine_id
      AND rt.is_active = true
    ORDER BY rt.id, rts.id
    LIMIT 1;

    IF FOUND THEN

        RAISE EXCEPTION
            'Cannot change machine lifecycle: assigned to active recurring template "%"',
            v_template_name
            USING ERRCODE = '23514';

    END IF;


    -- --------------------------------------------------------
    -- Multi-machine recurring template assignments
    -- --------------------------------------------------------

    SELECT rt.name
    INTO v_template_name
    FROM public.route_template_stop_machines rtsm
    JOIN public.route_template_stops rts
        ON rts.id = rtsm.route_template_stop_id
    JOIN public.route_templates rt
        ON rt.id = rts.route_template_id
    WHERE rtsm.machine_id = p_machine_id
      AND rt.is_active = true
    ORDER BY rt.id, rts.id
    LIMIT 1;

    IF FOUND THEN

        RAISE EXCEPTION
            'Cannot change machine lifecycle: assigned to active recurring template "%"',
            v_template_name
            USING ERRCODE = '23514';

    END IF;


    -- --------------------------------------------------------
    -- Legacy current or future ADD exceptions
    -- --------------------------------------------------------

    SELECT
        rt.name,
        rtse.exception_date
    INTO
        v_template_name,
        v_exception_date
    FROM public.route_template_stop_exceptions rtse
    JOIN public.route_templates rt
        ON rt.id = rtse.route_template_id
    WHERE rtse.machine_id = p_machine_id
      AND rtse.exception_type = 'add'
      AND rtse.exception_date >= CURRENT_DATE
      AND rt.is_active = true
    ORDER BY rtse.exception_date, rtse.id
    LIMIT 1;

    IF FOUND THEN

        RAISE EXCEPTION
            'Cannot change machine lifecycle: ADD exception on template "%" for %',
            v_template_name,
            v_exception_date
            USING ERRCODE = '23514';

    END IF;


    -- --------------------------------------------------------
    -- Multi-machine current or future ADD exceptions
    -- --------------------------------------------------------

    SELECT
        rt.name,
        rtse.exception_date
    INTO
        v_template_name,
        v_exception_date
    FROM public.route_template_stop_exception_machines rtsem
    JOIN public.route_template_stop_exceptions rtse
        ON rtse.id = rtsem.route_template_stop_exception_id
    JOIN public.route_templates rt
        ON rt.id = rtse.route_template_id
    WHERE rtsem.machine_id = p_machine_id
      AND rtse.exception_type = 'add'
      AND rtse.exception_date >= CURRENT_DATE
      AND rt.is_active = true
    ORDER BY rtse.exception_date, rtse.id
    LIMIT 1;

    IF FOUND THEN

        RAISE EXCEPTION
            'Cannot change machine lifecycle: ADD exception on template "%" for %',
            v_template_name,
            v_exception_date
            USING ERRCODE = '23514';

    END IF;

END;
$function$;


-- ============================================================
-- 4. Extend existing Inventory V3 machine transfer guard
-- ============================================================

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
    -- Preserve existing Inventory V3 locking behavior
    -- --------------------------------------------------------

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

    FOR SHARE OF s, r;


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


-- ============================================================
-- 5. Extend existing machine transfer trigger
-- ============================================================

DROP TRIGGER IF EXISTS
    inv_v3_guard_machine_transfer_trigger
ON public.machines;

CREATE TRIGGER
    inv_v3_guard_machine_transfer_trigger

BEFORE UPDATE OF
    client_id,
    warehouse_id,
    region,
    status

ON public.machines

FOR EACH ROW

EXECUTE FUNCTION
    public.inv_v3_guard_machine_transfer();


-- ============================================================
-- 6. Restrict direct execution of internal functions
-- ============================================================

REVOKE ALL ON FUNCTION
    public.machine_management_validate_destination()
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
    public.machine_management_assert_no_recurring_dependencies(uuid)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
    public.inv_v3_guard_machine_transfer()
FROM PUBLIC, anon, authenticated;


COMMIT;