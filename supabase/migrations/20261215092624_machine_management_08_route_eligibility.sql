-- ============================================================
-- MACHINE-1.8
-- Machine Management: Route Eligibility Protection
-- ============================================================

BEGIN;


-- ============================================================
-- 1. Shared machine eligibility validation
-- ============================================================

CREATE OR REPLACE FUNCTION
    public.machine_management_assert_route_eligible(
        p_machine_id uuid,
        p_client_id uuid
    )

RETURNS void

LANGUAGE plpgsql

SECURITY DEFINER

SET search_path = ''

AS $function$

DECLARE
    v_machine public.machines%ROWTYPE;

BEGIN

    IF p_machine_id IS NULL THEN
        RETURN;
    END IF;

    SELECT *
    INTO v_machine
    FROM public.machines
    WHERE id = p_machine_id
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'Machine not found: %', p_machine_id
            USING ERRCODE = '23503';
    END IF;

    IF v_machine.status IS DISTINCT FROM 'active' THEN
        RAISE EXCEPTION
            'Machine "%" is not eligible for route assignment. Current status: %',
            v_machine.name,
            v_machine.status
            USING ERRCODE = '23514';
    END IF;

    IF p_client_id IS NULL
       OR v_machine.client_id IS DISTINCT FROM p_client_id
       OR v_machine.warehouse_id IS NOT NULL THEN

        RAISE EXCEPTION
            'Machine "%" is not assigned to the selected client',
            v_machine.name
            USING ERRCODE = '23514';

    END IF;

END;

$function$;


-- ============================================================
-- 2. Operational legacy stop eligibility
-- ============================================================

CREATE OR REPLACE FUNCTION
    public.machine_management_guard_stop_eligibility()

RETURNS trigger

LANGUAGE plpgsql

SECURITY DEFINER

SET search_path = ''

AS $function$

DECLARE
    v_route_status text;
    v_machine_id uuid;

BEGIN

    -- Preserve historical stops.

    IF NEW.status::text NOT IN (
        'pending',
        'in_progress'
    ) THEN
        RETURN NEW;
    END IF;

    -- Ignore unrelated updates.

    IF TG_OP = 'UPDATE' THEN

        IF NEW.machine_id IS NOT DISTINCT FROM OLD.machine_id
           AND NEW.client_id IS NOT DISTINCT FROM OLD.client_id
           AND NEW.route_id IS NOT DISTINCT FROM OLD.route_id
           AND NEW.status IS NOT DISTINCT FROM OLD.status THEN

            RETURN NEW;

        END IF;

    END IF;

    SELECT r.status::text
    INTO v_route_status
    FROM public.routes r
    WHERE r.id = NEW.route_id
    FOR SHARE;

    IF v_route_status = 'cancelled' THEN
        RETURN NEW;
    END IF;

    -- Validate legacy machine assignment.

    PERFORM public.machine_management_assert_route_eligible(
        NEW.machine_id,
        NEW.client_id
    );

    -- Validate existing multi-machine assignments when
    -- the parent stop changes.

    IF TG_OP = 'UPDATE' THEN

        FOR v_machine_id IN

            SELECT sm.machine_id
            FROM public.stop_machines sm
            WHERE sm.stop_id = NEW.id
            ORDER BY sm.machine_id

        LOOP

            PERFORM public.machine_management_assert_route_eligible(
                v_machine_id,
                NEW.client_id
            );

        END LOOP;

    END IF;

    RETURN NEW;

END;

$function$;


CREATE TRIGGER machine_management_stop_eligibility_trigger

BEFORE INSERT OR UPDATE OF
    machine_id,
    client_id,
    route_id,
    status

ON public.stops

FOR EACH ROW

EXECUTE FUNCTION
    public.machine_management_guard_stop_eligibility();


-- ============================================================
-- 3. Operational multi-machine stop eligibility
-- ============================================================

CREATE OR REPLACE FUNCTION
    public.machine_management_guard_stop_machine_eligibility()

RETURNS trigger

LANGUAGE plpgsql

SECURITY DEFINER

SET search_path = ''

AS $function$

DECLARE
    v_client_id uuid;

BEGIN

    IF TG_OP = 'UPDATE' THEN

        IF NEW.machine_id IS NOT DISTINCT FROM OLD.machine_id
           AND NEW.stop_id IS NOT DISTINCT FROM OLD.stop_id THEN

            RETURN NEW;

        END IF;

    END IF;

    SELECT s.client_id
    INTO v_client_id
    FROM public.stops s
    WHERE s.id = NEW.stop_id
    FOR SHARE;

    IF NOT FOUND THEN

        RAISE EXCEPTION
            'Service stop not found'
            USING ERRCODE = '23503';

    END IF;

    PERFORM public.machine_management_assert_route_eligible(
        NEW.machine_id,
        v_client_id
    );

    RETURN NEW;

END;

$function$;


CREATE TRIGGER machine_management_stop_machine_eligibility_trigger

BEFORE INSERT OR UPDATE OF
    machine_id,
    stop_id

ON public.stop_machines

FOR EACH ROW

EXECUTE FUNCTION
    public.machine_management_guard_stop_machine_eligibility();


-- ============================================================
-- 4. Recurring legacy template stop eligibility
-- ============================================================

CREATE OR REPLACE FUNCTION
    public.machine_management_guard_template_stop_eligibility()

RETURNS trigger

LANGUAGE plpgsql

SECURITY DEFINER

SET search_path = ''

AS $function$

DECLARE
    v_template_active boolean;
    v_machine_id uuid;

BEGIN

    IF TG_OP = 'UPDATE' THEN

        IF NEW.machine_id IS NOT DISTINCT FROM OLD.machine_id
           AND NEW.client_id IS NOT DISTINCT FROM OLD.client_id
           AND NEW.route_template_id
               IS NOT DISTINCT FROM OLD.route_template_id THEN

            RETURN NEW;

        END IF;

    END IF;

    -- Serialize assignment changes against template activation.

    SELECT t.is_active
    INTO v_template_active
    FROM public.route_templates t
    WHERE t.id = NEW.route_template_id
    FOR UPDATE;

    IF NOT FOUND THEN

        RAISE EXCEPTION
            'Route template not found'
            USING ERRCODE = '23503';

    END IF;

    PERFORM public.machine_management_assert_route_eligible(
        NEW.machine_id,
        NEW.client_id
    );

    IF TG_OP = 'UPDATE' THEN

        FOR v_machine_id IN

            SELECT sm.machine_id
            FROM public.route_template_stop_machines sm
            WHERE sm.route_template_stop_id = NEW.id
            ORDER BY sm.machine_id

        LOOP

            PERFORM public.machine_management_assert_route_eligible(
                v_machine_id,
                NEW.client_id
            );

        END LOOP;

    END IF;

    RETURN NEW;

END;

$function$;


CREATE TRIGGER machine_management_template_stop_eligibility_trigger

BEFORE INSERT OR UPDATE OF
    machine_id,
    client_id,
    route_template_id

ON public.route_template_stops

FOR EACH ROW

EXECUTE FUNCTION
    public.machine_management_guard_template_stop_eligibility();


-- ============================================================
-- 5. Recurring multi-machine template eligibility
-- ============================================================

CREATE OR REPLACE FUNCTION
    public.machine_management_guard_template_machine_eligibility()

RETURNS trigger

LANGUAGE plpgsql

SECURITY DEFINER

SET search_path = ''

AS $function$

DECLARE
    v_client_id uuid;
    v_template_id uuid;

BEGIN

    IF TG_OP = 'UPDATE' THEN

        IF NEW.machine_id IS NOT DISTINCT FROM OLD.machine_id
           AND NEW.route_template_stop_id
               IS NOT DISTINCT FROM OLD.route_template_stop_id THEN

            RETURN NEW;

        END IF;

    END IF;

    SELECT
        s.client_id,
        s.route_template_id

    INTO
        v_client_id,
        v_template_id

    FROM public.route_template_stops s

    WHERE s.id = NEW.route_template_stop_id

    FOR UPDATE;

    IF NOT FOUND THEN

        RAISE EXCEPTION
            'Route template stop not found'
            USING ERRCODE = '23503';

    END IF;

    PERFORM 1
    FROM public.route_templates t
    WHERE t.id = v_template_id
    FOR UPDATE;

    PERFORM public.machine_management_assert_route_eligible(
        NEW.machine_id,
        v_client_id
    );

    RETURN NEW;

END;

$function$;


CREATE TRIGGER machine_management_template_machine_eligibility_trigger

BEFORE INSERT OR UPDATE OF
    machine_id,
    route_template_stop_id

ON public.route_template_stop_machines

FOR EACH ROW

EXECUTE FUNCTION
    public.machine_management_guard_template_machine_eligibility();


-- ============================================================
-- 6. Legacy ADD exception eligibility
-- ============================================================

CREATE OR REPLACE FUNCTION
    public.machine_management_guard_exception_eligibility()

RETURNS trigger

LANGUAGE plpgsql

SECURITY DEFINER

SET search_path = ''

AS $function$

DECLARE
    v_machine_id uuid;

BEGIN

    IF lower(NEW.exception_type::text) <> 'add' THEN
        RETURN NEW;
    END IF;

    IF TG_OP = 'UPDATE' THEN

        IF NEW.machine_id IS NOT DISTINCT FROM OLD.machine_id
           AND NEW.client_id IS NOT DISTINCT FROM OLD.client_id
           AND NEW.exception_type
               IS NOT DISTINCT FROM OLD.exception_type
           AND NEW.exception_date
               IS NOT DISTINCT FROM OLD.exception_date
           AND NEW.route_template_id
               IS NOT DISTINCT FROM OLD.route_template_id THEN

            RETURN NEW;

        END IF;

    END IF;

    PERFORM 1
    FROM public.route_templates t
    WHERE t.id = NEW.route_template_id
    FOR UPDATE;

    PERFORM public.machine_management_assert_route_eligible(
        NEW.machine_id,
        NEW.client_id
    );

    IF TG_OP = 'UPDATE' THEN

        FOR v_machine_id IN

            SELECT em.machine_id
            FROM public.route_template_stop_exception_machines em
            WHERE em.route_template_stop_exception_id = NEW.id
            ORDER BY em.machine_id

        LOOP

            PERFORM public.machine_management_assert_route_eligible(
                v_machine_id,
                NEW.client_id
            );

        END LOOP;

    END IF;

    RETURN NEW;

END;

$function$;


CREATE TRIGGER machine_management_exception_eligibility_trigger

BEFORE INSERT OR UPDATE OF
    machine_id,
    client_id,
    exception_type,
    exception_date,
    route_template_id

ON public.route_template_stop_exceptions

FOR EACH ROW

EXECUTE FUNCTION
    public.machine_management_guard_exception_eligibility();


-- ============================================================
-- 7. Multi-machine ADD exception eligibility
-- ============================================================

CREATE OR REPLACE FUNCTION
    public.machine_management_guard_exception_machine_eligibility()

RETURNS trigger

LANGUAGE plpgsql

SECURITY DEFINER

SET search_path = ''

AS $function$

DECLARE
    v_client_id uuid;
    v_template_id uuid;
    v_exception_type text;

BEGIN

    IF TG_OP = 'UPDATE' THEN

        IF NEW.machine_id IS NOT DISTINCT FROM OLD.machine_id
           AND NEW.route_template_stop_exception_id
               IS NOT DISTINCT FROM
                   OLD.route_template_stop_exception_id THEN

            RETURN NEW;

        END IF;

    END IF;

    SELECT
        e.client_id,
        e.route_template_id,
        e.exception_type::text

    INTO
        v_client_id,
        v_template_id,
        v_exception_type

    FROM public.route_template_stop_exceptions e

    WHERE e.id = NEW.route_template_stop_exception_id

    FOR UPDATE;

    IF NOT FOUND THEN

        RAISE EXCEPTION
            'Route template exception not found'
            USING ERRCODE = '23503';

    END IF;

    IF lower(v_exception_type) <> 'add' THEN

        RAISE EXCEPTION
            'Machine assignments require an ADD exception'
            USING ERRCODE = '23514';

    END IF;

    PERFORM 1
    FROM public.route_templates t
    WHERE t.id = v_template_id
    FOR UPDATE;

    PERFORM public.machine_management_assert_route_eligible(
        NEW.machine_id,
        v_client_id
    );

    RETURN NEW;

END;

$function$;


CREATE TRIGGER machine_management_exception_machine_eligibility_trigger

BEFORE INSERT OR UPDATE OF
    machine_id,
    route_template_stop_exception_id

ON public.route_template_stop_exception_machines

FOR EACH ROW

EXECUTE FUNCTION
    public.machine_management_guard_exception_machine_eligibility();


-- ============================================================
-- 8. Validate recurring template activation
--
-- Inactive templates may retain historical assignments.
-- Reactivation requires all relevant machines to be eligible.
-- ============================================================

CREATE OR REPLACE FUNCTION
    public.machine_management_assert_template_eligible(
        p_template_id uuid
    )

RETURNS void

LANGUAGE plpgsql

SECURITY DEFINER

SET search_path = ''

AS $function$

DECLARE
    v_assignment record;

BEGIN

    FOR v_assignment IN

        SELECT DISTINCT
            assignments.machine_id,
            assignments.client_id

        FROM (

            -- Legacy recurring assignments.

            SELECT
                s.machine_id,
                s.client_id

            FROM public.route_template_stops s

            WHERE s.route_template_id = p_template_id
              AND s.machine_id IS NOT NULL

            UNION ALL

            -- Multi-machine recurring assignments.

            SELECT
                sm.machine_id,
                s.client_id

            FROM public.route_template_stops s

            JOIN public.route_template_stop_machines sm
                ON sm.route_template_stop_id = s.id

            WHERE s.route_template_id = p_template_id

            UNION ALL

            -- Current and future legacy ADD exceptions.

            SELECT
                e.machine_id,
                e.client_id

            FROM public.route_template_stop_exceptions e

            WHERE e.route_template_id = p_template_id
              AND lower(e.exception_type::text) = 'add'
              AND e.exception_date >= CURRENT_DATE
              AND e.machine_id IS NOT NULL

            UNION ALL

            -- Current and future multi-machine ADD exceptions.

            SELECT
                em.machine_id,
                e.client_id

            FROM public.route_template_stop_exceptions e

            JOIN public.route_template_stop_exception_machines em
                ON em.route_template_stop_exception_id = e.id

            WHERE e.route_template_id = p_template_id
              AND lower(e.exception_type::text) = 'add'
              AND e.exception_date >= CURRENT_DATE

        ) assignments

        ORDER BY
            assignments.machine_id,
            assignments.client_id

    LOOP

        PERFORM public.machine_management_assert_route_eligible(
            v_assignment.machine_id,
            v_assignment.client_id
        );

    END LOOP;

END;

$function$;


CREATE OR REPLACE FUNCTION
    public.machine_management_guard_template_activation()

RETURNS trigger

LANGUAGE plpgsql

SECURITY DEFINER

SET search_path = ''

AS $function$

BEGIN

    IF NEW.is_active IS TRUE
       AND OLD.is_active IS DISTINCT FROM TRUE THEN

        PERFORM public.machine_management_assert_template_eligible(
            NEW.id
        );

    END IF;

    RETURN NEW;

END;

$function$;


CREATE TRIGGER machine_management_template_activation_trigger

BEFORE UPDATE OF is_active

ON public.route_templates

FOR EACH ROW

EXECUTE FUNCTION
    public.machine_management_guard_template_activation();


-- ============================================================
-- 9. Protect destination regional ownership
--
-- Prevent client or warehouse region changes from silently
-- invalidating existing machine ownership.
-- ============================================================

CREATE OR REPLACE FUNCTION
    public.machine_management_guard_destination_region()

RETURNS trigger

LANGUAGE plpgsql

SECURITY DEFINER

SET search_path = ''

AS $function$

BEGIN

    IF NEW.region IS NOT DISTINCT FROM OLD.region THEN
        RETURN NEW;
    END IF;

    IF TG_TABLE_NAME = 'clients' THEN

        IF EXISTS (

            SELECT 1
            FROM public.machines m
            WHERE m.client_id = OLD.id

        ) THEN

            RAISE EXCEPTION
                'Cannot change client region while machines are assigned'
                USING ERRCODE = '23514';

        END IF;

    ELSIF TG_TABLE_NAME = 'warehouses' THEN

        IF EXISTS (

            SELECT 1
            FROM public.machines m
            WHERE m.warehouse_id = OLD.id

        ) THEN

            RAISE EXCEPTION
                'Cannot change warehouse region while machines are assigned'
                USING ERRCODE = '23514';

        END IF;

    END IF;

    RETURN NEW;

END;

$function$;


CREATE TRIGGER machine_management_client_region_trigger

BEFORE UPDATE OF region

ON public.clients

FOR EACH ROW

EXECUTE FUNCTION
    public.machine_management_guard_destination_region();


CREATE TRIGGER machine_management_warehouse_region_trigger

BEFORE UPDATE OF region

ON public.warehouses

FOR EACH ROW

EXECUTE FUNCTION
    public.machine_management_guard_destination_region();


-- ============================================================
-- 10. Validate existing active templates and operational stops
--
-- Abort migration if existing assignments are inconsistent.
-- Do not silently modify existing operational data.
-- ============================================================

DO $migration$

DECLARE
    v_template_id uuid;
    v_assignment record;

BEGIN

    FOR v_template_id IN

        SELECT t.id
        FROM public.route_templates t
        WHERE t.is_active IS TRUE
        ORDER BY t.id

    LOOP

        PERFORM public.machine_management_assert_template_eligible(
            v_template_id
        );

    END LOOP;


    FOR v_assignment IN

        SELECT DISTINCT
            assignments.machine_id,
            assignments.client_id

        FROM (

            SELECT
                s.machine_id,
                s.client_id

            FROM public.stops s

            JOIN public.routes r
                ON r.id = s.route_id

            WHERE s.machine_id IS NOT NULL
              AND s.status::text IN (
                  'pending',
                  'in_progress'
              )
              AND r.status::text <> 'cancelled'

            UNION ALL

            SELECT
                sm.machine_id,
                s.client_id

            FROM public.stop_machines sm

            JOIN public.stops s
                ON s.id = sm.stop_id

            JOIN public.routes r
                ON r.id = s.route_id

            WHERE s.status::text IN (
                'pending',
                'in_progress'
            )
              AND r.status::text <> 'cancelled'

        ) assignments

        ORDER BY
            assignments.machine_id,
            assignments.client_id

    LOOP

        PERFORM public.machine_management_assert_route_eligible(
            v_assignment.machine_id,
            v_assignment.client_id
        );

    END LOOP;

END;

$migration$;


-- ============================================================
-- 11. Restrict internal eligibility functions
-- ============================================================

REVOKE ALL ON FUNCTION
    public.machine_management_assert_route_eligible(uuid, uuid),
    public.machine_management_guard_stop_eligibility(),
    public.machine_management_guard_stop_machine_eligibility(),
    public.machine_management_guard_template_stop_eligibility(),
    public.machine_management_guard_template_machine_eligibility(),
    public.machine_management_guard_exception_eligibility(),
    public.machine_management_guard_exception_machine_eligibility(),
    public.machine_management_assert_template_eligible(uuid),
    public.machine_management_guard_template_activation(),
    public.machine_management_guard_destination_region()

FROM PUBLIC, anon, authenticated, service_role;


-- ============================================================
-- 12. Enable transactional machine management RPCs
--
-- Authorization remains enforced inside each RPC.
-- Direct table mutations remain prohibited.
-- ============================================================

GRANT EXECUTE ON FUNCTION
    public.machine_management_create(
        text,
        text,
        text,
        text,
        date,
        uuid,
        uuid
    ),

    public.machine_management_update(
        uuid,
        text,
        text,
        text,
        text,
        date
    ),

    public.machine_management_transfer(
        uuid,
        uuid,
        uuid,
        text
    ),

    public.machine_management_set_status(
        uuid,
        public.machine_status,
        text
    ),

    public.machine_management_archive(
        uuid,
        text
    ),

    public.machine_management_restore(
        uuid,
        public.machine_status,
        text
    ),

    public.machine_management_delete(uuid)

TO authenticated;


-- ============================================================
-- 13. Commit migration
-- ============================================================

COMMIT;