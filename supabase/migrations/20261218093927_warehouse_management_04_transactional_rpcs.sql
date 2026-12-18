BEGIN;

-- ============================================================
-- 1. Warehouse management authorization
-- ============================================================

CREATE FUNCTION public.warehouse_management_authorize(
    p_region text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_user public.users%ROWTYPE;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authentication is required'
            USING ERRCODE = '42501';
    END IF;

    SELECT u.*
    INTO v_user
    FROM public.users u
    WHERE u.id = auth.uid()
    FOR SHARE;

    IF NOT FOUND OR v_user.is_active IS NOT TRUE THEN
        RAISE EXCEPTION 'Active application user is required'
            USING ERRCODE = '42501';
    END IF;

    IF v_user.role NOT IN ('ceo', 'manager') THEN
        RAISE EXCEPTION 'Warehouse management permission is required'
            USING ERRCODE = '42501';
    END IF;

    IF v_user.role = 'manager' THEN
        IF v_user.region IS NULL
           OR pg_catalog.btrim(v_user.region) = ''
           OR p_region IS NULL
           OR v_user.region IS DISTINCT FROM p_region THEN

            RAISE EXCEPTION
                'Warehouse is outside your authorized region'
                USING ERRCODE = '42501';

        END IF;
    END IF;

    RETURN v_user.id;
END;
$$;

-- ============================================================
-- 2. Lock warehouse for transactional management
-- ============================================================

CREATE FUNCTION public.warehouse_management_lock_warehouse(
    p_warehouse_id uuid
)
RETURNS public.warehouses
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_warehouse public.warehouses%ROWTYPE;
BEGIN
    SELECT w.*
    INTO v_warehouse
    FROM public.warehouses w
    WHERE w.id = p_warehouse_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Warehouse not found'
            USING ERRCODE = 'P0002';
    END IF;

    PERFORM public.warehouse_management_authorize(
        v_warehouse.region
    );

    RETURN v_warehouse;
END;
$$;

-- ============================================================
-- 3. Warehouse metadata validation
-- ============================================================

CREATE FUNCTION public.warehouse_management_validate_metadata(
    p_name text,
    p_code text,
    p_region text,
    p_latitude double precision,
    p_longitude double precision,
    p_geofence_radius_meters double precision
)
RETURNS void
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF p_name IS NULL
       OR pg_catalog.btrim(p_name) = ''
       OR pg_catalog.length(pg_catalog.btrim(p_name)) > 200 THEN

        RAISE EXCEPTION 'A valid warehouse name is required'
            USING ERRCODE = '23514';
    END IF;

    IF p_code IS NULL
       OR pg_catalog.btrim(p_code) = ''
       OR pg_catalog.length(pg_catalog.btrim(p_code)) > 100 THEN

        RAISE EXCEPTION 'A valid warehouse code is required'
            USING ERRCODE = '23514';
    END IF;

    IF p_region IS NULL
       OR pg_catalog.btrim(p_region) = ''
       OR pg_catalog.length(pg_catalog.btrim(p_region)) > 100 THEN

        RAISE EXCEPTION 'A valid warehouse region is required'
            USING ERRCODE = '23514';
    END IF;

    IF (p_latitude IS NULL) <> (p_longitude IS NULL) THEN
        RAISE EXCEPTION
            'Latitude and longitude must be provided together'
            USING ERRCODE = '23514';
    END IF;

    IF p_latitude IS NOT NULL
       AND NOT (p_latitude BETWEEN -90 AND 90) THEN

        RAISE EXCEPTION 'Invalid warehouse latitude'
            USING ERRCODE = '23514';
    END IF;

    IF p_longitude IS NOT NULL
       AND NOT (p_longitude BETWEEN -180 AND 180) THEN

        RAISE EXCEPTION 'Invalid warehouse longitude'
            USING ERRCODE = '23514';
    END IF;

    IF p_geofence_radius_meters IS NULL
       OR NOT (
           p_geofence_radius_meters > 0
           AND p_geofence_radius_meters <
               'Infinity'::double precision
       ) THEN

        RAISE EXCEPTION 'Invalid warehouse geofence radius'
            USING ERRCODE = '23514';
    END IF;
END;
$$;

-- ============================================================
-- 4. Centralized warehouse audit recording
-- ============================================================

CREATE FUNCTION public.warehouse_management_record_audit(
    p_warehouse public.warehouses,
    p_event_type text,
    p_previous_values jsonb DEFAULT NULL,
    p_new_values jsonb DEFAULT NULL,
    p_reason text DEFAULT NULL,
    p_product_id uuid DEFAULT NULL,
    p_product_assignment_id uuid DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor_id uuid;
BEGIN
    v_actor_id :=
        public.warehouse_management_authorize(
            p_warehouse.region
        );

    INSERT INTO public.warehouse_audit_history (
        warehouse_id,
        warehouse_name,
        warehouse_code,
        region,
        event_type,
        product_id,
        product_assignment_id,
        performed_by,
        previous_values,
        new_values,
        reason
    )
    VALUES (
        p_warehouse.id,
        p_warehouse.name,
        p_warehouse.code,
        p_warehouse.region,
        p_event_type,
        p_product_id,
        p_product_assignment_id,
        v_actor_id,
        p_previous_values,
        p_new_values,
        NULLIF(pg_catalog.btrim(p_reason), '')
    );
END;
$$;

-- ============================================================
-- 5. Warehouse archive dependency validation
-- ============================================================

CREATE FUNCTION public.warehouse_management_assert_can_archive(
    p_warehouse_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_location_id uuid;
BEGIN
    -- Resolve existing warehouse inventory location.

    SELECT il.id
    INTO v_location_id
    FROM public.inventory_locations il
    WHERE il.warehouse_id = p_warehouse_id
      AND il.location_type = 'warehouse';

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'Warehouse inventory location is missing'
            USING ERRCODE = '23514';
    END IF;

    -- Prevent archive while machines remain assigned.

    IF EXISTS (
        SELECT 1
        FROM public.machines m
        WHERE m.warehouse_id = p_warehouse_id
    ) THEN
        RAISE EXCEPTION
            'Cannot archive warehouse while machines are assigned'
            USING ERRCODE = '23514';
    END IF;

    -- Prevent archive while unresolved routes exist.

    IF EXISTS (
        SELECT 1
        FROM public.routes r
        WHERE r.warehouse_id = p_warehouse_id
          AND r.status::text IN ('pending', 'in_progress')
    ) THEN
        RAISE EXCEPTION
            'Cannot archive warehouse with unresolved routes'
            USING ERRCODE = '23514';
    END IF;

    -- Prevent archive while recurring templates remain active.

    IF EXISTS (
        SELECT 1
        FROM public.route_templates rt
        WHERE rt.warehouse_id = p_warehouse_id
          AND rt.is_active IS TRUE
    ) THEN
        RAISE EXCEPTION
            'Cannot archive warehouse with active route templates'
            USING ERRCODE = '23514';
    END IF;

    -- Prevent archive while employee shifts remain open.

    IF EXISTS (
        SELECT 1
        FROM public.time_entries te
        WHERE te.warehouse_id = p_warehouse_id
          AND te.clock_out_at IS NULL
    ) THEN
        RAISE EXCEPTION
            'Cannot archive warehouse with open employee shifts'
            USING ERRCODE = '23514';
    END IF;

    -- Check positive and negative ledger balances per product.

    IF EXISTS (
        SELECT movements.product_id
        FROM (
            SELECT
                im.product_id,
                im.normalized_quantity AS quantity
            FROM public.inventory_movements im
            WHERE im.to_location_id = v_location_id

            UNION ALL

            SELECT
                im.product_id,
                -im.normalized_quantity AS quantity
            FROM public.inventory_movements im
            WHERE im.from_location_id = v_location_id
        ) AS movements
        GROUP BY movements.product_id
        HAVING SUM(movements.quantity) <> 0
    ) THEN
        RAISE EXCEPTION
            'Cannot archive warehouse with nonzero inventory balances'
            USING ERRCODE = '23514';
    END IF;
END;
$$;

-- ============================================================
-- 6. Warehouse permanent deletion dependency validation
--
-- Also reused when changing warehouse region.
-- ============================================================

CREATE FUNCTION public.warehouse_management_assert_can_delete(
    p_warehouse_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_location_id uuid;
BEGIN
    PERFORM public.warehouse_management_assert_can_archive(
        p_warehouse_id
    );

    SELECT il.id
    INTO v_location_id
    FROM public.inventory_locations il
    WHERE il.warehouse_id = p_warehouse_id
      AND il.location_type = 'warehouse';

    -- Historical routes.

    IF EXISTS (
        SELECT 1
        FROM public.routes r
        WHERE r.warehouse_id = p_warehouse_id
    ) THEN
        RAISE EXCEPTION
            'Warehouse has protected route history'
            USING ERRCODE = '23514';
    END IF;

    -- Active or inactive recurring templates.

    IF EXISTS (
        SELECT 1
        FROM public.route_templates rt
        WHERE rt.warehouse_id = p_warehouse_id
    ) THEN
        RAISE EXCEPTION
            'Warehouse has protected route template dependencies'
            USING ERRCODE = '23514';
    END IF;

    -- Historical employee shifts.

    IF EXISTS (
        SELECT 1
        FROM public.time_entries te
        WHERE te.warehouse_id = p_warehouse_id
    ) THEN
        RAISE EXCEPTION
            'Warehouse has protected employee shift history'
            USING ERRCODE = '23514';
    END IF;

    -- Historical machine assignments.

    IF EXISTS (
        SELECT 1
        FROM public.machine_assignment_history mah
        WHERE mah.warehouse_id = p_warehouse_id
    ) THEN
        RAISE EXCEPTION
            'Warehouse has protected machine assignment history'
            USING ERRCODE = '23514';
    END IF;

    -- Inventory movements, even when net balance is zero.

    IF EXISTS (
        SELECT 1
        FROM public.inventory_movements im
        WHERE im.from_location_id = v_location_id
           OR im.to_location_id = v_location_id
    ) THEN
        RAISE EXCEPTION
            'Warehouse has protected inventory movement history'
            USING ERRCODE = '23514';
    END IF;

    -- Historical inventory reconciliations.

    IF EXISTS (
        SELECT 1
        FROM public.inventory_reconciliations ir
        WHERE ir.inventory_location_id = v_location_id
    ) THEN
        RAISE EXCEPTION
            'Warehouse has protected inventory reconciliation history'
            USING ERRCODE = '23514';
    END IF;
END;
$$;

-- ============================================================
-- 7. Create warehouse
-- ============================================================

CREATE FUNCTION public.warehouse_management_create(
    p_name text,
    p_code text,
    p_region text,
    p_address text DEFAULT NULL,
    p_city text DEFAULT NULL,
    p_contact_person text DEFAULT NULL,
    p_contact_phone text DEFAULT NULL,
    p_notes text DEFAULT NULL,
    p_latitude double precision DEFAULT NULL,
    p_longitude double precision DEFAULT NULL,
    p_geofence_radius_meters double precision DEFAULT 150
)
RETURNS public.warehouses
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_warehouse public.warehouses%ROWTYPE;
BEGIN
    PERFORM public.warehouse_management_authorize(
        pg_catalog.btrim(p_region)
    );

    PERFORM public.warehouse_management_validate_metadata(
        p_name,
        p_code,
        p_region,
        p_latitude,
        p_longitude,
        p_geofence_radius_meters
    );

    INSERT INTO public.warehouses (
        name,
        code,
        region,
        address,
        city,
        contact_person,
        contact_phone,
        notes,
        latitude,
        longitude,
        geofence_radius_meters,
        status
    )
    VALUES (
        pg_catalog.btrim(p_name),
        pg_catalog.upper(pg_catalog.btrim(p_code)),
        pg_catalog.btrim(p_region),
        NULLIF(pg_catalog.btrim(p_address), ''),
        NULLIF(pg_catalog.btrim(p_city), ''),
        NULLIF(pg_catalog.btrim(p_contact_person), ''),
        NULLIF(pg_catalog.btrim(p_contact_phone), ''),
        NULLIF(pg_catalog.btrim(p_notes), ''),
        p_latitude,
        p_longitude,
        p_geofence_radius_meters,
        'active'
    )
    RETURNING *
    INTO v_warehouse;

    -- Verify that the existing trigger created the location.

    IF NOT EXISTS (
        SELECT 1
        FROM public.inventory_locations il
        WHERE il.warehouse_id = v_warehouse.id
          AND il.location_type = 'warehouse'
    ) THEN
        RAISE EXCEPTION
            'Warehouse inventory location could not be created'
            USING ERRCODE = '23514';
    END IF;

    PERFORM public.warehouse_management_record_audit(
        v_warehouse,
        'warehouse_created',
        NULL,
        pg_catalog.to_jsonb(v_warehouse)
    );

    RETURN v_warehouse;
END;
$$;

-- ============================================================
-- 8. Update warehouse
-- ============================================================

CREATE FUNCTION public.warehouse_management_update(
    p_warehouse_id uuid,
    p_name text,
    p_code text,
    p_region text,
    p_address text,
    p_city text,
    p_contact_person text,
    p_contact_phone text,
    p_notes text,
    p_latitude double precision,
    p_longitude double precision,
    p_geofence_radius_meters double precision
)
RETURNS public.warehouses
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_previous public.warehouses%ROWTYPE;
    v_updated public.warehouses%ROWTYPE;

    v_previous_metadata jsonb;
    v_updated_metadata jsonb;

    v_previous_geofence jsonb;
    v_updated_geofence jsonb;
BEGIN
    v_previous :=
        public.warehouse_management_lock_warehouse(
            p_warehouse_id
        );

    IF v_previous.status = 'archived' THEN
        RAISE EXCEPTION
            'Restore the warehouse before editing its configuration'
            USING ERRCODE = '23514';
    END IF;

    PERFORM public.warehouse_management_validate_metadata(
        p_name,
        p_code,
        p_region,
        p_latitude,
        p_longitude,
        p_geofence_radius_meters
    );

    -- Validate destination region authorization.

    PERFORM public.warehouse_management_authorize(
        pg_catalog.btrim(p_region)
    );

    -- Only unused warehouses may change region.

    IF v_previous.region IS DISTINCT FROM
       pg_catalog.btrim(p_region) THEN

        PERFORM public.warehouse_management_assert_can_delete(
            p_warehouse_id
        );

    END IF;

    -- Do not remove GPS coordinates from a warehouse
    -- that is still required for operational workflows.

    IF p_latitude IS NULL
       AND (
           EXISTS (
               SELECT 1
               FROM public.routes r
               WHERE r.warehouse_id = p_warehouse_id
                 AND r.status::text IN (
                     'pending',
                     'in_progress'
                 )
           )
           OR EXISTS (
               SELECT 1
               FROM public.route_templates rt
               WHERE rt.warehouse_id = p_warehouse_id
                 AND rt.is_active IS TRUE
           )
           OR EXISTS (
               SELECT 1
               FROM public.time_entries te
               WHERE te.warehouse_id = p_warehouse_id
                 AND te.clock_out_at IS NULL
           )
       ) THEN

        RAISE EXCEPTION
            'GPS configuration is required by existing warehouse operations'
            USING ERRCODE = '23514';

    END IF;

    -- Prepare normalized values.

    v_updated := v_previous;

    v_updated.name := pg_catalog.btrim(p_name);

    v_updated.code :=
        pg_catalog.upper(pg_catalog.btrim(p_code));

    v_updated.region := pg_catalog.btrim(p_region);

    v_updated.address :=
        NULLIF(pg_catalog.btrim(p_address), '');

    v_updated.city :=
        NULLIF(pg_catalog.btrim(p_city), '');

    v_updated.contact_person :=
        NULLIF(pg_catalog.btrim(p_contact_person), '');

    v_updated.contact_phone :=
        NULLIF(pg_catalog.btrim(p_contact_phone), '');

    v_updated.notes :=
        NULLIF(pg_catalog.btrim(p_notes), '');

    v_updated.latitude := p_latitude;
    v_updated.longitude := p_longitude;

    v_updated.geofence_radius_meters :=
        p_geofence_radius_meters;

    -- Avoid unnecessary updates and audit events.

    IF pg_catalog.to_jsonb(v_previous) =
       pg_catalog.to_jsonb(v_updated) THEN

        RETURN v_previous;

    END IF;

    UPDATE public.warehouses
    SET
        name = v_updated.name,
        code = v_updated.code,
        region = v_updated.region,
        address = v_updated.address,
        city = v_updated.city,
        contact_person = v_updated.contact_person,
        contact_phone = v_updated.contact_phone,
        notes = v_updated.notes,
        latitude = v_updated.latitude,
        longitude = v_updated.longitude,
        geofence_radius_meters =
            v_updated.geofence_radius_meters,
        updated_at = pg_catalog.now()
    WHERE id = p_warehouse_id
    RETURNING *
    INTO v_updated;

    -- Separate metadata and geographical snapshots.

    v_previous_metadata :=
        pg_catalog.to_jsonb(v_previous)
        - ARRAY[
            'latitude',
            'longitude',
            'geofence_radius_meters',
            'updated_at'
        ];

    v_updated_metadata :=
        pg_catalog.to_jsonb(v_updated)
        - ARRAY[
            'latitude',
            'longitude',
            'geofence_radius_meters',
            'updated_at'
        ];

    v_previous_geofence :=
        pg_catalog.jsonb_build_object(
            'latitude', v_previous.latitude,
            'longitude', v_previous.longitude,
            'geofence_radius_meters',
                v_previous.geofence_radius_meters
        );

    v_updated_geofence :=
        pg_catalog.jsonb_build_object(
            'latitude', v_updated.latitude,
            'longitude', v_updated.longitude,
            'geofence_radius_meters',
                v_updated.geofence_radius_meters
        );

    IF v_previous_metadata IS DISTINCT FROM
       v_updated_metadata THEN

        PERFORM public.warehouse_management_record_audit(
            v_updated,
            'warehouse_updated',
            v_previous_metadata,
            v_updated_metadata
        );

    END IF;

    IF v_previous_geofence IS DISTINCT FROM
       v_updated_geofence THEN

        PERFORM public.warehouse_management_record_audit(
            v_updated,
            'geofence_updated',
            v_previous_geofence,
            v_updated_geofence
        );

    END IF;

    RETURN v_updated;
END;
$$;

-- ============================================================
-- 9. Archive warehouse
-- ============================================================

CREATE FUNCTION public.warehouse_management_archive(
    p_warehouse_id uuid,
    p_reason text,
    p_confirm_physical_stock_empty boolean
)
RETURNS public.warehouses
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_previous public.warehouses%ROWTYPE;
    v_updated public.warehouses%ROWTYPE;
BEGIN
    v_previous :=
        public.warehouse_management_lock_warehouse(
            p_warehouse_id
        );

    IF v_previous.status = 'archived' THEN
        RAISE EXCEPTION 'Warehouse is already archived'
            USING ERRCODE = '23514';
    END IF;

    IF p_reason IS NULL
       OR pg_catalog.btrim(p_reason) = ''
       OR pg_catalog.length(pg_catalog.btrim(p_reason)) > 500 THEN

        RAISE EXCEPTION 'A valid archive reason is required'
            USING ERRCODE = '23514';

    END IF;

    IF p_confirm_physical_stock_empty IS NOT TRUE THEN
        RAISE EXCEPTION
            'Confirm that the warehouse has no remaining physical stock'
            USING ERRCODE = '23514';
    END IF;

    PERFORM public.warehouse_management_assert_can_archive(
        p_warehouse_id
    );

    UPDATE public.warehouses
    SET
        status = 'archived',
        updated_at = pg_catalog.now()
    WHERE id = p_warehouse_id
    RETURNING *
    INTO v_updated;

    PERFORM public.warehouse_management_record_audit(
        v_updated,
        'warehouse_archived',
        pg_catalog.jsonb_build_object(
            'status', v_previous.status
        ),
        pg_catalog.jsonb_build_object(
            'status', v_updated.status,
            'physical_stock_empty_confirmed', true
        ),
        p_reason
    );

    RETURN v_updated;
END;
$$;

-- ============================================================
-- 10. Restore warehouse
-- ============================================================

CREATE FUNCTION public.warehouse_management_restore(
    p_warehouse_id uuid,
    p_reason text
)
RETURNS public.warehouses
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_previous public.warehouses%ROWTYPE;
    v_updated public.warehouses%ROWTYPE;
BEGIN
    v_previous :=
        public.warehouse_management_lock_warehouse(
            p_warehouse_id
        );

    IF v_previous.status <> 'archived' THEN
        RAISE EXCEPTION 'Only archived warehouses can be restored'
            USING ERRCODE = '23514';
    END IF;

    IF p_reason IS NULL
       OR pg_catalog.btrim(p_reason) = ''
       OR pg_catalog.length(pg_catalog.btrim(p_reason)) > 500 THEN

        RAISE EXCEPTION 'A valid restore reason is required'
            USING ERRCODE = '23514';

    END IF;

    PERFORM public.warehouse_management_validate_metadata(
        v_previous.name,
        v_previous.code,
        v_previous.region,
        v_previous.latitude,
        v_previous.longitude,
        v_previous.geofence_radius_meters
    );

    IF NOT EXISTS (
        SELECT 1
        FROM public.inventory_locations il
        WHERE il.warehouse_id = p_warehouse_id
          AND il.location_type = 'warehouse'
    ) THEN
        RAISE EXCEPTION
            'Warehouse inventory location is missing'
            USING ERRCODE = '23514';
    END IF;

    UPDATE public.warehouses
    SET
        status = 'active',
        updated_at = pg_catalog.now()
    WHERE id = p_warehouse_id
    RETURNING *
    INTO v_updated;

    PERFORM public.warehouse_management_record_audit(
        v_updated,
        'warehouse_restored',
        pg_catalog.jsonb_build_object(
            'status', v_previous.status
        ),
        pg_catalog.jsonb_build_object(
            'status', v_updated.status
        ),
        p_reason
    );

    RETURN v_updated;
END;
$$;

-- ============================================================
-- 11. Permanently delete unused warehouse
-- ============================================================

CREATE FUNCTION public.warehouse_management_delete(
    p_warehouse_id uuid,
    p_confirmation text,
    p_reason text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_warehouse public.warehouses%ROWTYPE;
    v_assignment public.warehouse_inventory_products%ROWTYPE;
BEGIN
    IF public.machine_management_is_active_ceo()
       IS NOT TRUE THEN

        RAISE EXCEPTION
            'Only the CEO may permanently delete warehouses'
            USING ERRCODE = '42501';

    END IF;

    v_warehouse :=
        public.warehouse_management_lock_warehouse(
            p_warehouse_id
        );

    IF v_warehouse.status <> 'archived' THEN
        RAISE EXCEPTION
            'Archive the warehouse before permanent deletion'
            USING ERRCODE = '23514';
    END IF;

    IF p_confirmation IS DISTINCT FROM 'DELETE' THEN
        RAISE EXCEPTION
            'Permanent deletion confirmation is required'
            USING ERRCODE = '23514';
    END IF;

    IF p_reason IS NULL
       OR pg_catalog.btrim(p_reason) = ''
       OR pg_catalog.length(pg_catalog.btrim(p_reason)) > 500 THEN

        RAISE EXCEPTION 'A valid deletion reason is required'
            USING ERRCODE = '23514';

    END IF;

    PERFORM public.warehouse_management_assert_can_delete(
        p_warehouse_id
    );

    -- Remove unused product configuration while
    -- preserving a separate audit event for each assignment.

    FOR v_assignment IN
        SELECT wip.*
        FROM public.warehouse_inventory_products wip
        WHERE wip.warehouse_id = p_warehouse_id
        ORDER BY wip.id
        FOR UPDATE
    LOOP
        PERFORM public.warehouse_management_record_audit(
            v_warehouse,
            'product_removed',
            pg_catalog.to_jsonb(v_assignment),
            NULL,
            p_reason,
            v_assignment.product_id,
            v_assignment.id
        );

        DELETE FROM public.warehouse_inventory_products
        WHERE id = v_assignment.id;
    END LOOP;

    -- Remove the unused inventory location.

    DELETE FROM public.inventory_locations
    WHERE warehouse_id = p_warehouse_id
      AND location_type = 'warehouse';

    -- Preserve final warehouse snapshot.

    PERFORM public.warehouse_management_record_audit(
        v_warehouse,
        'warehouse_deleted',
        pg_catalog.to_jsonb(v_warehouse),
        NULL,
        p_reason
    );

    DELETE FROM public.warehouses
    WHERE id = p_warehouse_id;

    RETURN p_warehouse_id;
END;
$$;

-- ============================================================
-- 12. Restrict internal helper execution
-- ============================================================

REVOKE ALL ON FUNCTION
    public.warehouse_management_authorize(text)
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    public.warehouse_management_lock_warehouse(uuid)
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    public.warehouse_management_validate_metadata(
        text, text, text,
        double precision,
        double precision,
        double precision
    )
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    public.warehouse_management_record_audit(
        public.warehouses,
        text,
        jsonb,
        jsonb,
        text,
        uuid,
        uuid
    )
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    public.warehouse_management_assert_can_archive(uuid)
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    public.warehouse_management_assert_can_delete(uuid)
FROM PUBLIC, anon, authenticated, service_role;

-- ============================================================
-- 13. Restrict public management RPCs temporarily
--
-- Execution grants will be introduced only after
-- authorization and operational guards are implemented.
-- ============================================================

REVOKE ALL ON FUNCTION
    public.warehouse_management_create(
        text, text, text, text, text,
        text, text, text,
        double precision,
        double precision,
        double precision
    )
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    public.warehouse_management_update(
        uuid,
        text, text, text, text, text,
        text, text, text,
        double precision,
        double precision,
        double precision
    )
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    public.warehouse_management_archive(
        uuid, text, boolean
    )
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    public.warehouse_management_restore(uuid, text)
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    public.warehouse_management_delete(uuid, text, text)
FROM PUBLIC, anon, authenticated, service_role;

COMMIT;