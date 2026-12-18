BEGIN;

-- ============================================================
-- 1. Shared warehouse operational validation
-- ============================================================

CREATE FUNCTION public.warehouse_management_assert_operational(
    p_warehouse_id uuid,
    p_require_geofence boolean DEFAULT false
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_warehouse public.warehouses%ROWTYPE;
BEGIN
    IF p_warehouse_id IS NULL THEN
        RETURN;
    END IF;

    BEGIN
        SELECT *
        INTO v_warehouse
        FROM public.warehouses
        WHERE id = p_warehouse_id
        FOR SHARE NOWAIT;

    EXCEPTION
        WHEN lock_not_available THEN
            RAISE EXCEPTION
                'Warehouse has a concurrent management operation. Please retry shortly.'
                USING ERRCODE = '55P03';
    END;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Warehouse does not exist.'
            USING ERRCODE = '23503';
    END IF;

    IF v_warehouse.status <> 'active' THEN
        RAISE EXCEPTION
            'Archived warehouses cannot be used for new operational activities.'
            USING ERRCODE = '23514';
    END IF;

    IF p_require_geofence THEN
        IF v_warehouse.latitude IS NULL
           OR v_warehouse.longitude IS NULL
           OR v_warehouse.latitude NOT BETWEEN -90 AND 90
           OR v_warehouse.longitude NOT BETWEEN -180 AND 180
           OR v_warehouse.geofence_radius_meters IS NULL
           OR v_warehouse.geofence_radius_meters <= 0
           OR v_warehouse.geofence_radius_meters >=
                'Infinity'::double precision
        THEN
            RAISE EXCEPTION
                'Warehouse geofence must be configured before clock-in.'
                USING ERRCODE = '23514';
        END IF;
    END IF;
END;
$$;


-- ============================================================
-- 2. Machine assignment guard
-- ============================================================

CREATE FUNCTION public.warehouse_management_guard_machine_assignment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NEW.warehouse_id IS NULL THEN
        RETURN NEW;
    END IF;

    IF TG_OP = 'INSERT' THEN
        PERFORM public.warehouse_management_assert_operational(
            NEW.warehouse_id
        );

    ELSIF NEW.warehouse_id IS DISTINCT FROM OLD.warehouse_id
       OR (
           OLD.status = 'retired'
           AND NEW.status <> 'retired'
       )
    THEN
        PERFORM public.warehouse_management_assert_operational(
            NEW.warehouse_id
        );
    END IF;

    RETURN NEW;
END;
$$;


CREATE TRIGGER aa_warehouse_management_machine_guard
BEFORE INSERT OR UPDATE OF warehouse_id, status
ON public.machines
FOR EACH ROW
EXECUTE FUNCTION
    public.warehouse_management_guard_machine_assignment();


-- ============================================================
-- 3. Daily route guard
-- ============================================================

CREATE FUNCTION public.warehouse_management_guard_route()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NEW.warehouse_id IS NULL THEN
        RETURN NEW;
    END IF;

    IF TG_OP = 'INSERT' THEN
        PERFORM public.warehouse_management_assert_operational(
            NEW.warehouse_id
        );

    ELSIF NEW.warehouse_id IS DISTINCT FROM OLD.warehouse_id
       OR (
           NEW.status IN ('draft', 'scheduled', 'in_progress')
           AND NEW.status IS DISTINCT FROM OLD.status
       )
       OR (
           NEW.status IN ('draft', 'scheduled', 'in_progress')
           AND NEW.route_date IS DISTINCT FROM OLD.route_date
       )
    THEN
        PERFORM public.warehouse_management_assert_operational(
            NEW.warehouse_id
        );
    END IF;

    RETURN NEW;
END;
$$;


CREATE TRIGGER aa_warehouse_management_route_guard
BEFORE INSERT OR UPDATE OF warehouse_id, status, route_date
ON public.routes
FOR EACH ROW
EXECUTE FUNCTION
    public.warehouse_management_guard_route();


-- ============================================================
-- 4. Route template guard
-- ============================================================

CREATE FUNCTION public.warehouse_management_guard_route_template()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        PERFORM public.warehouse_management_assert_operational(
            NEW.warehouse_id
        );

    ELSIF NEW.warehouse_id IS DISTINCT FROM OLD.warehouse_id
       OR (
           NEW.is_active = true
           AND OLD.is_active = false
       )
    THEN
        PERFORM public.warehouse_management_assert_operational(
            NEW.warehouse_id
        );
    END IF;

    RETURN NEW;
END;
$$;


CREATE TRIGGER aa_warehouse_management_template_guard
BEFORE INSERT OR UPDATE OF warehouse_id, is_active
ON public.route_templates
FOR EACH ROW
EXECUTE FUNCTION
    public.warehouse_management_guard_route_template();


-- ============================================================
-- 5. Time clock guard
-- ============================================================

CREATE FUNCTION public.warehouse_management_guard_time_entry()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NEW.warehouse_id IS NULL THEN
        RETURN NEW;
    END IF;

    IF TG_OP = 'INSERT' THEN
        PERFORM public.warehouse_management_assert_operational(
            NEW.warehouse_id,
            NOT NEW.is_geofence_override
        );

    ELSIF NEW.warehouse_id IS DISTINCT FROM OLD.warehouse_id
       OR (
           OLD.clock_out_at IS NOT NULL
           AND NEW.clock_out_at IS NULL
       )
    THEN
        PERFORM public.warehouse_management_assert_operational(
            NEW.warehouse_id,
            NOT NEW.is_geofence_override
        );
    END IF;

    RETURN NEW;
END;
$$;


CREATE TRIGGER aa_warehouse_management_time_entry_guard
BEFORE INSERT OR UPDATE OF warehouse_id, clock_out_at
ON public.time_entries
FOR EACH ROW
EXECUTE FUNCTION
    public.warehouse_management_guard_time_entry();


-- ============================================================
-- 6. Inventory movement guard
-- ============================================================

CREATE FUNCTION public.warehouse_management_guard_inventory_movement()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_warehouse_id uuid;
BEGIN
    FOR v_warehouse_id IN
        SELECT DISTINCT il.warehouse_id
        FROM public.inventory_locations il
        WHERE il.id IN (
            NEW.from_location_id,
            NEW.to_location_id
        )
          AND il.warehouse_id IS NOT NULL
        ORDER BY il.warehouse_id
    LOOP
        PERFORM public.warehouse_management_assert_operational(
            v_warehouse_id
        );
    END LOOP;

    RETURN NEW;
END;
$$;


CREATE TRIGGER aa_warehouse_management_inventory_movement_guard
BEFORE INSERT
ON public.inventory_movements
FOR EACH ROW
EXECUTE FUNCTION
    public.warehouse_management_guard_inventory_movement();


-- ============================================================
-- 7. Inventory reconciliation guard
-- ============================================================

CREATE FUNCTION public.warehouse_management_guard_reconciliation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_warehouse_id uuid;
BEGIN
    SELECT il.warehouse_id
    INTO v_warehouse_id
    FROM public.inventory_locations il
    WHERE il.id = NEW.inventory_location_id;

    IF v_warehouse_id IS NOT NULL THEN
        PERFORM public.warehouse_management_assert_operational(
            v_warehouse_id
        );
    END IF;

    RETURN NEW;
END;
$$;


CREATE TRIGGER aa_warehouse_management_reconciliation_guard
BEFORE INSERT OR UPDATE OF inventory_location_id, status
ON public.inventory_reconciliations
FOR EACH ROW
EXECUTE FUNCTION
    public.warehouse_management_guard_reconciliation();


-- ============================================================
-- 8. Restrict internal function execution
-- ============================================================

REVOKE ALL ON FUNCTION
    public.warehouse_management_assert_operational(uuid, boolean)
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    public.warehouse_management_guard_machine_assignment()
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    public.warehouse_management_guard_route()
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    public.warehouse_management_guard_route_template()
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    public.warehouse_management_guard_time_entry()
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    public.warehouse_management_guard_inventory_movement()
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    public.warehouse_management_guard_reconciliation()
FROM PUBLIC, anon, authenticated, service_role;


-- ============================================================
-- 9. Restrict direct warehouse mutations by ordinary users
-- ============================================================

DROP POLICY "CEO can manage warehouses"
ON public.warehouses;

DROP POLICY "Managers can manage regional warehouses"
ON public.warehouses;

DROP POLICY "CEO and managers can read warehouses"
ON public.warehouses;


CREATE POLICY "Active CEO and managers can read warehouses"
ON public.warehouses
FOR SELECT
TO authenticated
USING (
    (SELECT public.warehouse_management_is_active_ceo())
    OR public.warehouse_management_is_regional_manager(region)
);


REVOKE ALL PRIVILEGES
ON TABLE public.warehouses
FROM PUBLIC, anon, authenticated;


-- Remove any independently granted column-level writes.

DO $$
DECLARE
    v_columns text;
BEGIN
    SELECT string_agg(
        quote_ident(attname),
        ', ' ORDER BY attnum
    )
    INTO v_columns
    FROM pg_attribute
    WHERE attrelid = 'public.warehouses'::regclass
      AND attnum > 0
      AND NOT attisdropped;

    EXECUTE format(
        'REVOKE INSERT (%s), UPDATE (%s), REFERENCES (%s)
         ON TABLE public.warehouses
         FROM PUBLIC, anon, authenticated',
        v_columns,
        v_columns,
        v_columns
    );
END;
$$;


GRANT SELECT
ON TABLE public.warehouses
TO authenticated;


-- Existing service_role permissions are temporarily retained
-- for the legacy web geofence service.
--
-- Management RPC execution remains disabled until cutover.
-- Existing field staff SELECT policy remains unchanged.

COMMIT;