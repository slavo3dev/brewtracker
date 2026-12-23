CREATE FUNCTION public.warehouse_stock_confirm_reconciliation(p_warehouse_id uuid, p_idempotency_key uuid, p_snapshot_token text, p_items jsonb, p_notes text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_warehouse public.warehouses%ROWTYPE;

    v_existing
        public.warehouse_stock_reconciliations%ROWTYPE;

    v_product public.inventory_products%ROWTYPE;

    v_reconciliation_id uuid;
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
    v_reason text;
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
            'Reconciliation items must be an array'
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

    PERFORM public.warehouse_stock_lock_writer(p_warehouse_id);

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
           OR (v_item ? 'reason' AND jsonb_typeof(v_item->'reason') NOT IN ('string', 'null'))
        THEN
            RAISE EXCEPTION
                'Every item requires a product and numeric physical count'
                USING ERRCODE = '22023';
        END IF;

        v_product_id :=
            (v_item->>'product_id')::uuid;

        v_counted_quantity :=
            (v_item->>'counted_quantity')::numeric;

        IF v_counted_quantity < 0 OR v_counted_quantity >= 1000000000 THEN
            RAISE EXCEPTION
                'Physical stock cannot be negative'
                USING ERRCODE = '23514';
        END IF;

        IF length(btrim(v_item->>'reason')) > 2000 THEN
            RAISE EXCEPTION 'Reason cannot exceed 2000 characters' USING ERRCODE = '22023';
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
                (item->>'counted_quantity')::numeric,
            'reason', NULLIF(btrim(item->>'reason'), '')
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
    FROM public.warehouse_stock_reconciliations i
    WHERE i.idempotency_key = p_idempotency_key;

    IF FOUND THEN

        IF v_existing.warehouse_id <> p_warehouse_id
           OR v_existing.confirmed_by <> v_actor_id
           OR v_existing.notes IS DISTINCT FROM v_notes
        THEN
            RAISE EXCEPTION
                'Reconciliation request conflicts with an existing request'
                USING ERRCODE = '23505';
        END IF;

        SELECT jsonb_agg(
            jsonb_build_object(
                'product_id', i.product_id,
                'counted_quantity', i.counted_quantity,
                'reason', i.reason
            )
            ORDER BY i.product_id
        )
        INTO v_existing_items
        FROM public.warehouse_stock_reconciliation_items i
        WHERE i.initialization_id = v_existing.id;

        IF v_existing_items IS DISTINCT FROM v_canonical_items THEN
            RAISE EXCEPTION
                'Reconciliation retry contains different quantities'
                USING ERRCODE = '23505';
        END IF;

        RETURN v_existing.id;
    END IF;

    -- ========================================================
    -- Validate warehouse lifecycle
    -- ========================================================

    IF v_warehouse.status <> 'active' THEN
        RAISE EXCEPTION
            'Only active warehouses can be reconciled'
            USING ERRCODE = '23514';
    END IF;

    IF NOT public.warehouse_stock_is_initialized(
        p_warehouse_id
    ) THEN
        RAISE EXCEPTION
            'Warehouse stock initialization is required'
            USING ERRCODE = '23514';
    END IF;

    v_location_id :=
        public.warehouse_stock_get_location_id(
            p_warehouse_id
        );

    IF EXISTS (
        SELECT 1 FROM public.inventory_movements im
        WHERE (im.from_location_id = v_location_id OR im.to_location_id = v_location_id)
          AND (NOT isfinite(im.occurred_at) OR im.occurred_at > clock_timestamp())
    ) THEN
        RAISE EXCEPTION 'Future-dated movements must be resolved before reconciliation' USING ERRCODE = '23514';
    END IF;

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
    -- Reject stale reconciliation previews
    -- ========================================================

    v_snapshot :=
        public.warehouse_stock_reconciliation_snapshot(
            p_warehouse_id
        );

    IF md5(v_snapshot::text)
        IS DISTINCT FROM p_snapshot_token
    THEN
        RAISE EXCEPTION
            'Warehouse stock or product configuration changed. Refresh the reconciliation count.'
            USING ERRCODE = '40001';
    END IF;

    v_expected_count :=
        jsonb_array_length(v_snapshot->'stock_snapshot'->'products');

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
            'Reconciliation contains an unexpected product'
            USING ERRCODE = '23514';
    END IF;

    -- ========================================================
    -- Create reconciliation header
    -- ========================================================

    v_confirmed_at := clock_timestamp();

    INSERT INTO public.warehouse_stock_reconciliations (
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
    RETURNING id INTO v_reconciliation_id;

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

        v_reason := NULLIF(btrim(v_item->>'reason'), '');
        IF v_previous_balance < 0 OR v_previous_balance >= 'Infinity'::numeric THEN
            RAISE EXCEPTION 'Invalid expected stock balance' USING ERRCODE = '23514';
        END IF;
        IF v_adjustment <> 0 AND v_reason IS NULL THEN
            RAISE EXCEPTION 'A discrepancy reason is required for product %', v_product.name USING ERRCODE = '23514';
        END IF;
        v_movement_id := NULL;

        -- ====================================================
        -- Create reconciliation adjustment when required
        -- ====================================================

        IF v_adjustment <> 0 THEN

            PERFORM public.assert_inventory_quantity_precision(
                abs(v_adjustment),
                'Reconciliation adjustment quantity'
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
                'warehouse_reconciliation_adjustment',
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
            public.warehouse_stock_reconciliation_items (
                reconciliation_id,
                product_id,
                expected_quantity,
                counted_quantity,
                reason,
                base_unit_snapshot,
                movement_id
            )
        VALUES (
            v_reconciliation_id,
            v_product_id,
            v_previous_balance,
            v_counted_quantity,
            v_product.base_unit,
            v_movement_id
        );

    END LOOP;

    RETURN v_reconciliation_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.warehouse_stock_confirm_reconciliation(uuid, uuid, text, jsonb, text) FROM PUBLIC, anon, authenticated, service_role;
-- Grant authenticated execution only in migration 07 after rollout protection is removed.
