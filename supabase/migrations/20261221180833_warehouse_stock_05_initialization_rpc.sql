-- ============================================================
-- Warehouse Stock Control 05
-- Transactional warehouse stock initialization
-- ============================================================

-- ============================================================
-- 1. Build an initialization snapshot
--
-- Include product configuration, assignments and movement
-- history so that changes invalidate an outstanding count.
-- ============================================================

CREATE FUNCTION public.warehouse_stock_initialization_snapshot(
    p_warehouse_id uuid
)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
    SELECT jsonb_build_object(

        'products',

        COALESCE(
            (
                SELECT jsonb_agg(
                    jsonb_build_object(
                        'product_id', ip.id,
                        'product_name', ip.name,
                        'sku', ip.sku,
                        'base_unit', ip.base_unit,
                        'issue_unit', ip.issue_unit,
                        'units_per_issue_unit',
                            ip.units_per_issue_unit,
                        'package_description',
                            ip.package_description,
                        'allows_loose_units',
                            ip.allows_loose_units,
                        'allows_partial_base_unit',
                            ip.allows_partial_base_unit,
                        'product_is_active', ip.is_active,
                        'assignment_id', wip.id,
                        'assignment_is_active', wip.is_active,
                        'ledger_balance', b.ledger_balance
                    )
                    ORDER BY ip.id
                )
                FROM public.warehouse_stock_get_balances(
                    p_warehouse_id
                ) b
                JOIN public.inventory_products ip
                    ON ip.id = b.product_id
                LEFT JOIN public.warehouse_inventory_products wip
                    ON wip.warehouse_id = p_warehouse_id
                   AND wip.product_id = ip.id
            ),
            '[]'::jsonb
        ),

        'movement_count',

        (
            SELECT COUNT(*)
            FROM public.inventory_movements im
            WHERE im.from_location_id =
                public.warehouse_stock_get_location_id(
                    p_warehouse_id
                )
               OR im.to_location_id =
                public.warehouse_stock_get_location_id(
                    p_warehouse_id
                )
        )

    );
$$;

-- ============================================================
-- 2. Get initialization preview
-- ============================================================

CREATE FUNCTION public.warehouse_stock_get_initialization_preview(
    p_warehouse_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_warehouse public.warehouses%ROWTYPE;
    v_snapshot jsonb;
BEGIN
    SELECT w.*
    INTO v_warehouse
    FROM public.warehouses w
    WHERE w.id = p_warehouse_id
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Warehouse not found'
            USING ERRCODE = 'P0002';
    END IF;

    PERFORM public.warehouse_management_authorize(
        v_warehouse.region
    );

    IF v_warehouse.status <> 'active' THEN
        RAISE EXCEPTION
            'Only active warehouses can be initialized'
            USING ERRCODE = '23514';
    END IF;

    IF public.warehouse_stock_is_initialized(
        p_warehouse_id
    ) THEN
        RAISE EXCEPTION
            'Warehouse stock is already initialized'
            USING ERRCODE = '23514';
    END IF;

    v_snapshot :=
        public.warehouse_stock_initialization_snapshot(
            p_warehouse_id
        );

    RETURN jsonb_build_object(
        'warehouse_id', p_warehouse_id,
        'warehouse_name', v_warehouse.name,
        'snapshot_token', md5(v_snapshot::text),
        'products', v_snapshot->'products'
    );
END;
$$;

-- ============================================================
-- 3. Confirm warehouse stock initialization
-- ============================================================

CREATE FUNCTION public.warehouse_stock_initialize(
    p_warehouse_id uuid,
    p_idempotency_key uuid,
    p_snapshot_token text,
    p_items jsonb,
    p_notes text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_warehouse public.warehouses%ROWTYPE;

    v_existing
        public.warehouse_stock_initializations%ROWTYPE;

    v_product public.inventory_products%ROWTYPE;

    v_initialization_id uuid;
    v_actor_id uuid;
    v_location_id uuid;
    v_movement_id uuid;

    v_snapshot jsonb;
    v_item jsonb;

    v_product_id uuid;
    v_counted_quantity numeric;
    v_previous_balance numeric;
    v_adjustment numeric;

    v_notes text;
    v_confirmed_at timestamptz;

    v_expected_count integer;
    v_submitted_count integer;

    v_canonical_items jsonb;
    v_existing_items jsonb;
BEGIN
    -- ========================================================
    -- Required input validation
    -- ========================================================

    IF p_warehouse_id IS NULL
       OR p_idempotency_key IS NULL
       OR p_snapshot_token IS NULL
       OR btrim(p_snapshot_token) = ''
    THEN
        RAISE EXCEPTION
            'Warehouse, idempotency key and snapshot are required'
            USING ERRCODE = '22023';
    END IF;

    IF p_items IS NULL
       OR jsonb_typeof(p_items) <> 'array'
    THEN
        RAISE EXCEPTION
            'Initialization items must be an array'
            USING ERRCODE = '22023';
    END IF;

    v_submitted_count := jsonb_array_length(p_items);

    IF v_submitted_count = 0 THEN
        RAISE EXCEPTION
            'At least one accountable product is required'
            USING ERRCODE = '22023';
    END IF;

    v_notes := NULLIF(btrim(p_notes), '');

    IF length(v_notes) > 2000 THEN
        RAISE EXCEPTION
            'Notes cannot exceed 2000 characters'
            USING ERRCODE = '22023';
    END IF;

    -- ========================================================
    -- Lock warehouse and authorize current employee
    -- ========================================================

    v_warehouse :=
        public.warehouse_management_lock_warehouse(
            p_warehouse_id
        );

    v_actor_id := auth.uid();

    -- ========================================================
    -- Validate submitted item structure
    -- ========================================================

    FOR v_item IN
        SELECT value
        FROM jsonb_array_elements(p_items)
    LOOP
        IF jsonb_typeof(v_item) <> 'object'
           OR jsonb_typeof(v_item->'product_id')
                IS DISTINCT FROM 'string'
           OR jsonb_typeof(v_item->'counted_quantity')
                IS DISTINCT FROM 'number'
        THEN
            RAISE EXCEPTION
                'Every item requires a product and numeric physical count'
                USING ERRCODE = '22023';
        END IF;

        v_product_id :=
            (v_item->>'product_id')::uuid;

        v_counted_quantity :=
            (v_item->>'counted_quantity')::numeric;

        IF v_counted_quantity < 0 THEN
            RAISE EXCEPTION
                'Physical stock cannot be negative'
                USING ERRCODE = '23514';
        END IF;

        PERFORM public.assert_inventory_quantity_precision(
            v_counted_quantity,
            'Physical stock quantity'
        );
    END LOOP;

    IF EXISTS (
        SELECT 1
        FROM jsonb_array_elements(p_items) item
        GROUP BY (item->>'product_id')::uuid
        HAVING COUNT(*) > 1
    ) THEN
        RAISE EXCEPTION
            'Duplicate products are not allowed'
            USING ERRCODE = '22023';
    END IF;

    -- Normalize item ordering and numeric representation.

    SELECT jsonb_agg(
        jsonb_build_object(
            'product_id', (item->>'product_id')::uuid,
            'counted_quantity',
                (item->>'counted_quantity')::numeric
        )
        ORDER BY (item->>'product_id')::uuid
    )
    INTO v_canonical_items
    FROM jsonb_array_elements(p_items) item;

    -- ========================================================
    -- Idempotent retry
    -- ========================================================

    SELECT i.*
    INTO v_existing
    FROM public.warehouse_stock_initializations i
    WHERE i.idempotency_key = p_idempotency_key;

    IF FOUND THEN

        IF v_existing.warehouse_id <> p_warehouse_id
           OR v_existing.confirmed_by <> v_actor_id
           OR v_existing.notes IS DISTINCT FROM v_notes
        THEN
            RAISE EXCEPTION
                'Initialization request conflicts with an existing request'
                USING ERRCODE = '23505';
        END IF;

        SELECT jsonb_agg(
            jsonb_build_object(
                'product_id', i.product_id,
                'counted_quantity', i.counted_quantity
            )
            ORDER BY i.product_id
        )
        INTO v_existing_items
        FROM public.warehouse_stock_initialization_items i
        WHERE i.initialization_id = v_existing.id;

        IF v_existing_items IS DISTINCT FROM v_canonical_items THEN
            RAISE EXCEPTION
                'Initialization retry contains different quantities'
                USING ERRCODE = '23505';
        END IF;

        RETURN v_existing.id;
    END IF;

    -- ========================================================
    -- Validate warehouse lifecycle
    -- ========================================================

    IF v_warehouse.status <> 'active' THEN
        RAISE EXCEPTION
            'Only active warehouses can be initialized'
            USING ERRCODE = '23514';
    END IF;

    IF public.warehouse_stock_is_initialized(
        p_warehouse_id
    ) THEN
        RAISE EXCEPTION
            'Warehouse stock is already initialized'
            USING ERRCODE = '23514';
    END IF;

    v_location_id :=
        public.warehouse_stock_get_location_id(
            p_warehouse_id
        );

    -- ========================================================
    -- Lock accountable product packaging
    -- ========================================================

    PERFORM ip.id
    FROM public.inventory_products ip
    JOIN public.warehouse_stock_get_balances(
        p_warehouse_id
    ) b
        ON b.product_id = ip.id
    ORDER BY ip.id
    FOR SHARE OF ip;

    -- ========================================================
    -- Reject stale initialization previews
    -- ========================================================

    v_snapshot :=
        public.warehouse_stock_initialization_snapshot(
            p_warehouse_id
        );

    IF md5(v_snapshot::text)
        IS DISTINCT FROM p_snapshot_token
    THEN
        RAISE EXCEPTION
            'Warehouse stock or product configuration changed. Refresh the opening count.'
            USING ERRCODE = '40001';
    END IF;

    v_expected_count :=
        jsonb_array_length(v_snapshot->'products');

    IF v_submitted_count <> v_expected_count THEN
        RAISE EXCEPTION
            'Every accountable warehouse product must be counted'
            USING ERRCODE = '23514';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM jsonb_array_elements(p_items) item
        WHERE NOT EXISTS (
            SELECT 1
            FROM public.warehouse_stock_get_balances(
                p_warehouse_id
            ) b
            WHERE b.product_id =
                (item->>'product_id')::uuid
        )
    ) THEN
        RAISE EXCEPTION
            'Initialization contains an unexpected product'
            USING ERRCODE = '23514';
    END IF;

    -- ========================================================
    -- Create initialization header
    -- ========================================================

    v_confirmed_at := clock_timestamp();

    INSERT INTO public.warehouse_stock_initializations (
        warehouse_id,
        idempotency_key,
        confirmed_by,
        confirmed_at,
        notes
    )
    VALUES (
        p_warehouse_id,
        p_idempotency_key,
        v_actor_id,
        v_confirmed_at,
        v_notes
    )
    RETURNING id INTO v_initialization_id;

    -- ========================================================
    -- Process each physical count
    -- ========================================================

    FOR v_item IN
        SELECT value
        FROM jsonb_array_elements(p_items)
        ORDER BY (value->>'product_id')::uuid
    LOOP
        v_product_id :=
            (v_item->>'product_id')::uuid;

        v_counted_quantity :=
            (v_item->>'counted_quantity')::numeric;

        SELECT ip.*
        INTO STRICT v_product
        FROM public.inventory_products ip
        WHERE ip.id = v_product_id;

        -- Physical counts use base units, not issue packages.

        IF v_product.allows_partial_base_unit IS NOT TRUE
           AND trunc(v_counted_quantity) <> v_counted_quantity
        THEN
            RAISE EXCEPTION
                'Product % requires a whole-number physical count',
                v_product.name
                USING ERRCODE = '23514';
        END IF;

        v_previous_balance :=
            public.warehouse_stock_get_product_balance(
                p_warehouse_id,
                v_product_id
            );

        v_adjustment :=
            v_counted_quantity - v_previous_balance;

        v_movement_id := NULL;

        -- ====================================================
        -- Create opening adjustment when required
        -- ====================================================

        IF v_adjustment <> 0 THEN

            PERFORM public.assert_inventory_quantity_precision(
                abs(v_adjustment),
                'Opening adjustment quantity'
            );

            INSERT INTO public.inventory_movements (
                movement_type,
                product_id,
                from_location_id,
                to_location_id,
                entered_issue_quantity,
                entered_loose_quantity,
                normalized_quantity,
                normalized_unit,
                base_unit_snapshot,
                issue_unit_snapshot,
                units_per_issue_unit_snapshot,
                package_description_snapshot,
                recorded_by,
                occurred_at
            )
            VALUES (
                'warehouse_opening_adjustment',
                v_product_id,

                CASE
                    WHEN v_adjustment < 0
                    THEN v_location_id
                    ELSE NULL
                END,

                CASE
                    WHEN v_adjustment > 0
                    THEN v_location_id
                    ELSE NULL
                END,

                0,
                abs(v_adjustment),
                abs(v_adjustment),
                v_product.base_unit,
                v_product.base_unit,
                v_product.issue_unit,
                v_product.units_per_issue_unit,
                v_product.package_description,
                v_actor_id,
                v_confirmed_at
            )
            RETURNING id INTO v_movement_id;

        END IF;

        -- ====================================================
        -- Preserve the confirmed physical count
        -- ====================================================

        INSERT INTO
            public.warehouse_stock_initialization_items (
                initialization_id,
                product_id,
                previous_balance,
                counted_quantity,
                base_unit_snapshot,
                movement_id
            )
        VALUES (
            v_initialization_id,
            v_product_id,
            v_previous_balance,
            v_counted_quantity,
            v_product.base_unit,
            v_movement_id
        );

    END LOOP;

    RETURN v_initialization_id;
END;
$$;

-- ============================================================
-- 4. Restrict execution until final permission cutover
-- ============================================================

REVOKE ALL ON FUNCTION
    public.warehouse_stock_initialization_snapshot(uuid)
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    public.warehouse_stock_get_initialization_preview(uuid)
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    public.warehouse_stock_initialize(
        uuid,
        uuid,
        text,
        jsonb,
        text
    )
FROM PUBLIC, anon, authenticated, service_role;