-- ============================================================
-- Warehouse Reconciliation 06
-- Manual stock adjustments and write-offs
-- ============================================================

CREATE FUNCTION public.warehouse_stock_record_adjustment(
    p_warehouse_id uuid,
    p_idempotency_key uuid,
    p_product_id uuid,
    p_adjustment_type text,
    p_quantity numeric,
    p_expected_balance numeric,
    p_reason text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_warehouse public.warehouses%ROWTYPE;
    v_product public.inventory_products%ROWTYPE;
    v_existing public.warehouse_stock_adjustments%ROWTYPE;

    v_actor_id uuid;
    v_location_id uuid;
    v_movement_id uuid;
    v_adjustment_id uuid;

    v_previous_balance numeric;
    v_adjustment_quantity numeric;
    v_resulting_balance numeric;

    v_reason text;
    v_recorded_at timestamptz;

    v_movement_type public.inventory_movement_type;
BEGIN
    -- ========================================================
    -- 1. Validate required input
    -- ========================================================

    IF p_warehouse_id IS NULL
       OR p_idempotency_key IS NULL
       OR p_product_id IS NULL
    THEN
        RAISE EXCEPTION
            'Warehouse, product and idempotency key are required'
            USING ERRCODE = '22023';
    END IF;

    IF p_adjustment_type IS NULL
       OR p_adjustment_type NOT IN (
           'positive_adjustment',
           'negative_adjustment',
           'write_off'
       )
    THEN
        RAISE EXCEPTION
            'Invalid warehouse adjustment type'
            USING ERRCODE = '22023';
    END IF;

    IF p_quantity IS NULL
       OR p_quantity <= 0
       OR p_quantity >= 1000000000
    THEN
        RAISE EXCEPTION
            'Adjustment quantity must be positive and within the supported range'
            USING ERRCODE = '22023';
    END IF;

    PERFORM public.assert_inventory_quantity_precision(
        p_quantity,
        'Warehouse adjustment quantity'
    );

    IF p_expected_balance IS NULL
       OR p_expected_balance < 0
       OR p_expected_balance >= 'Infinity'::numeric
    THEN
        RAISE EXCEPTION
            'A valid expected stock balance is required'
            USING ERRCODE = '22023';
    END IF;

    v_reason := NULLIF(btrim(p_reason), '');

    IF v_reason IS NULL
       OR length(v_reason) > 2000
    THEN
        RAISE EXCEPTION
            'An adjustment reason between 1 and 2000 characters is required'
            USING ERRCODE = '22023';
    END IF;

    -- ========================================================
    -- 2. Determine adjustment direction and movement type
    -- ========================================================

    IF p_adjustment_type = 'positive_adjustment' THEN

        v_adjustment_quantity := p_quantity;

        v_movement_type :=
            'warehouse_manual_adjustment';

    ELSIF p_adjustment_type = 'negative_adjustment' THEN

        v_adjustment_quantity := -p_quantity;

        v_movement_type :=
            'warehouse_manual_adjustment';

    ELSE

        v_adjustment_quantity := -p_quantity;

        v_movement_type :=
            'warehouse_write_off';

    END IF;

    -- ========================================================
    -- 3. Lock warehouse and authorize current employee
    -- ========================================================

    PERFORM public.warehouse_stock_lock_writer(
        p_warehouse_id
    );

    v_warehouse :=
        public.warehouse_management_lock_warehouse(
            p_warehouse_id
        );

    v_actor_id := auth.uid();

    -- ========================================================
    -- 4. Handle idempotent retries
    -- ========================================================

    SELECT a.*
    INTO v_existing
    FROM public.warehouse_stock_adjustments a
    WHERE a.idempotency_key = p_idempotency_key;

    IF FOUND THEN

        IF v_existing.warehouse_id
                IS DISTINCT FROM p_warehouse_id
           OR v_existing.product_id
                IS DISTINCT FROM p_product_id
           OR v_existing.recorded_by
                IS DISTINCT FROM v_actor_id
           OR v_existing.adjustment_type
                IS DISTINCT FROM p_adjustment_type
           OR v_existing.adjustment_quantity
                IS DISTINCT FROM v_adjustment_quantity
           OR v_existing.previous_balance
                IS DISTINCT FROM p_expected_balance
           OR v_existing.reason
                IS DISTINCT FROM v_reason
        THEN
            RAISE EXCEPTION
                'Idempotency key already belongs to a different warehouse adjustment'
                USING ERRCODE = '23505';
        END IF;

        RETURN v_existing.id;

    END IF;

    -- ========================================================
    -- 5. Validate warehouse lifecycle
    -- ========================================================

    IF v_warehouse.status <> 'active' THEN
        RAISE EXCEPTION
            'Only active warehouses can record stock adjustments'
            USING ERRCODE = '23514';
    END IF;

    IF NOT public.warehouse_stock_is_initialized(
        p_warehouse_id
    ) THEN
        RAISE EXCEPTION
            'Warehouse stock initialization is required before adjustments'
            USING ERRCODE = '23514';
    END IF;

    v_location_id :=
        public.warehouse_stock_get_location_id(
            p_warehouse_id
        );

    -- ========================================================
    -- 6. Lock and validate product configuration
    -- ========================================================

    SELECT ip.*
    INTO v_product
    FROM public.inventory_products ip
    WHERE ip.id = p_product_id
    FOR SHARE OF ip;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'Inventory product not found'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_product.allows_partial_base_unit IS NOT TRUE
       AND trunc(p_quantity) <> p_quantity
    THEN
        RAISE EXCEPTION
            'Product % requires a whole-number adjustment quantity',
            v_product.name
            USING ERRCODE = '23514';
    END IF;

    -- ========================================================
    -- 7. Validate warehouse product eligibility
    -- ========================================================

    IF p_adjustment_type = 'positive_adjustment' THEN

        -- Positive adjustments may only increase stock for
        -- active products actively assigned to the warehouse.

        IF v_product.is_active IS NOT TRUE
           OR NOT EXISTS (
               SELECT 1
               FROM public.warehouse_inventory_products wip
               WHERE wip.warehouse_id = p_warehouse_id
                 AND wip.product_id = p_product_id
                 AND wip.is_active IS TRUE
           )
        THEN
            RAISE EXCEPTION
                'Positive adjustments require an active product assigned to the warehouse'
                USING ERRCODE = '23514';
        END IF;

    ELSE

        -- Negative adjustments and write-offs may remove
        -- remaining stock from any accountable product.

        IF NOT EXISTS (
            SELECT 1
            FROM public.warehouse_stock_get_balances(
                p_warehouse_id
            ) b
            WHERE b.product_id = p_product_id
        ) THEN
            RAISE EXCEPTION
                'Product is not accountable to this warehouse'
                USING ERRCODE = '23514';
        END IF;

    END IF;

    -- ========================================================
    -- 8. Read authoritative stock balance
    -- ========================================================

    v_previous_balance :=
        public.warehouse_stock_get_product_balance(
            p_warehouse_id,
            p_product_id
        );

    IF v_previous_balance IS NULL
       OR v_previous_balance < 0
       OR v_previous_balance >= 'Infinity'::numeric
    THEN
        RAISE EXCEPTION
            'Warehouse contains an invalid stock balance'
            USING ERRCODE = '23514';
    END IF;

    -- ========================================================
    -- 9. Reject stale expected balance
    -- ========================================================

    IF v_previous_balance
            IS DISTINCT FROM p_expected_balance
    THEN
        RAISE EXCEPTION
            'Warehouse stock has changed. Refresh the current balance and review the adjustment.'
            USING ERRCODE = '40001';
    END IF;

    -- ========================================================
    -- 10. Prevent negative resulting stock
    -- ========================================================

    v_resulting_balance :=
        v_previous_balance + v_adjustment_quantity;

    IF v_resulting_balance < 0
       OR v_resulting_balance >= 'Infinity'::numeric
    THEN
        RAISE EXCEPTION
            'Adjustment exceeds available warehouse stock or produces an invalid balance'
            USING ERRCODE = '23514';
    END IF;

    v_recorded_at := clock_timestamp();

    -- ========================================================
    -- 11. Create inventory movement
    -- ========================================================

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
        v_movement_type,
        p_product_id,

        CASE
            WHEN v_adjustment_quantity < 0
            THEN v_location_id
            ELSE NULL
        END,

        CASE
            WHEN v_adjustment_quantity > 0
            THEN v_location_id
            ELSE NULL
        END,

        0,
        abs(v_adjustment_quantity),
        abs(v_adjustment_quantity),

        v_product.base_unit,
        v_product.base_unit,
        v_product.issue_unit,
        v_product.units_per_issue_unit,
        v_product.package_description,

        v_actor_id,
        v_recorded_at
    )
    RETURNING id INTO v_movement_id;

    -- ========================================================
    -- 12. Create immutable adjustment record
    -- ========================================================

    INSERT INTO public.warehouse_stock_adjustments (
        warehouse_id,
        product_id,
        idempotency_key,
        adjustment_type,
        previous_balance,
        adjustment_quantity,
        reason,
        base_unit_snapshot,
        recorded_by,
        recorded_at,
        movement_id
    )
    VALUES (
        p_warehouse_id,
        p_product_id,
        p_idempotency_key,
        p_adjustment_type,
        v_previous_balance,
        v_adjustment_quantity,
        v_reason,
        v_product.base_unit,
        v_actor_id,
        v_recorded_at,
        v_movement_id
    )
    RETURNING id INTO v_adjustment_id;

    RETURN v_adjustment_id;

END;
$function$;

-- ============================================================
-- 13. Restrict execution until final integration
-- ============================================================

REVOKE ALL ON FUNCTION
    public.warehouse_stock_record_adjustment(
        uuid,
        uuid,
        uuid,
        text,
        numeric,
        numeric,
        text
    )
FROM PUBLIC, anon, authenticated, service_role;

-- Authenticated execution will be enabled in Migration 07.