-- Warehouse stock 10: safe supplier receipt resolution.
CREATE TABLE public.warehouse_supplier_receipt_cancellations (
    idempotency_key uuid PRIMARY KEY,
    warehouse_id uuid NOT NULL REFERENCES public.warehouses(id) ON DELETE RESTRICT,
    cancelled_by uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
    cancelled_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

ALTER TABLE public.warehouse_supplier_receipt_cancellations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.warehouse_supplier_receipt_cancellations
FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.warehouse_stock_reject_cancellation_mutation()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
    RAISE EXCEPTION 'Receipt cancellations are immutable' USING ERRCODE = '23514';
END;
$$;
CREATE TRIGGER warehouse_supplier_receipt_cancellations_immutable
BEFORE UPDATE OR DELETE OR TRUNCATE ON public.warehouse_supplier_receipt_cancellations
FOR EACH STATEMENT EXECUTE FUNCTION public.warehouse_stock_reject_cancellation_mutation();
REVOKE ALL ON FUNCTION public.warehouse_stock_reject_cancellation_mutation()
FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.warehouse_stock_lock_receipt_key(p_key uuid)
RETURNS void LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
    IF p_key IS NULL THEN
        RAISE EXCEPTION 'Receipt key is required' USING ERRCODE = '22023';
    END IF;
    IF NOT pg_try_advisory_xact_lock(hashtextextended('warehouse_supplier_receipt:' || p_key::text, 0)) THEN
        RAISE EXCEPTION 'Receipt request is being processed. Retry shortly.' USING ERRCODE = '55P03';
    END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.warehouse_stock_lock_receipt_key(uuid)
FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.warehouse_stock_record_supplier_receipt(p_warehouse_id uuid, p_idempotency_key uuid, p_supplier_name text, p_received_at timestamp with time zone, p_items jsonb, p_delivery_reference text DEFAULT NULL::text, p_notes text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_warehouse public.warehouses%ROWTYPE;

    v_existing
        public.warehouse_supplier_receipts%ROWTYPE;

    v_product public.inventory_products%ROWTYPE;

    v_actor_id uuid;
    v_location_id uuid;
    v_receipt_id uuid;
    v_movement_id uuid;

    v_initialized_at timestamptz;

    v_supplier_name text;
    v_delivery_reference text;
    v_notes text;

    v_item jsonb;
    v_product_id uuid;

    v_issue_quantity numeric;
    v_loose_quantity numeric;
    v_normalized_quantity numeric;

    v_canonical_items jsonb;
    v_existing_items jsonb;

BEGIN

    -- ========================================================
    -- 1. Required input validation
    -- ========================================================

    IF p_warehouse_id IS NULL
       OR p_idempotency_key IS NULL
    THEN
        RAISE EXCEPTION
            'Warehouse and idempotency key are required'
            USING ERRCODE = '22023';
    END IF;

    v_supplier_name :=
        NULLIF(btrim(p_supplier_name), '');

    v_delivery_reference :=
        NULLIF(btrim(p_delivery_reference), '');

    v_notes :=
        NULLIF(btrim(p_notes), '');

    IF v_supplier_name IS NULL
       OR length(v_supplier_name) > 200
    THEN
        RAISE EXCEPTION
            'Supplier name is required and cannot exceed 200 characters'
            USING ERRCODE = '22023';
    END IF;

    IF length(v_delivery_reference) > 200 THEN
        RAISE EXCEPTION
            'Delivery reference cannot exceed 200 characters'
            USING ERRCODE = '22023';
    END IF;

    IF length(v_notes) > 2000 THEN
        RAISE EXCEPTION
            'Notes cannot exceed 2000 characters'
            USING ERRCODE = '22023';
    END IF;

    IF p_received_at IS NULL
       OR NOT isfinite(p_received_at)
       OR p_received_at > now()
    THEN
        RAISE EXCEPTION
            'Receipt timestamp must be valid and cannot be in the future'
            USING ERRCODE = '22023';
    END IF;

    IF p_items IS NULL
       OR jsonb_typeof(p_items) <> 'array'
    THEN
        RAISE EXCEPTION
            'Supplier receipt items must be an array'
            USING ERRCODE = '22023';
    END IF;

    IF jsonb_array_length(p_items) = 0
       OR jsonb_array_length(p_items) > 200
    THEN
        RAISE EXCEPTION
            'Supplier receipt must contain between 1 and 200 products'
            USING ERRCODE = '22023';
    END IF;

    -- ========================================================
    -- 2. Lock warehouse and authorize current employee
    -- ========================================================

    PERFORM public.warehouse_stock_lock_writer(p_warehouse_id);

    v_warehouse :=
        public.warehouse_management_lock_warehouse(
            p_warehouse_id
        );

    v_actor_id := auth.uid();

    -- Serialize all operations using this globally unique receipt key.
    PERFORM public.warehouse_stock_lock_receipt_key(p_idempotency_key);

    IF EXISTS (
        SELECT 1
        FROM public.warehouse_supplier_receipt_cancellations c
        WHERE c.idempotency_key = p_idempotency_key
    ) THEN
        RAISE EXCEPTION 'Supplier receipt request has been cancelled'
            USING ERRCODE = '23514';
    END IF;


    -- ========================================================
    -- 3. Validate submitted item structure
    -- ========================================================

    FOR v_item IN
        SELECT value
        FROM jsonb_array_elements(p_items)
    LOOP

        IF jsonb_typeof(v_item) <> 'object'
           OR jsonb_typeof(v_item->'product_id')
                IS DISTINCT FROM 'string'
           OR jsonb_typeof(v_item->'issue_quantity')
                IS DISTINCT FROM 'number'
           OR jsonb_typeof(v_item->'loose_quantity')
                IS DISTINCT FROM 'number'
        THEN
            RAISE EXCEPTION
                'Every receipt item requires a product, issue quantity and loose quantity'
                USING ERRCODE = '22023';
        END IF;

        v_product_id :=
            (v_item->>'product_id')::uuid;

        v_issue_quantity :=
            (v_item->>'issue_quantity')::numeric;

        v_loose_quantity :=
            (v_item->>'loose_quantity')::numeric;

        IF v_issue_quantity < 0
           OR v_loose_quantity < 0
        THEN
            RAISE EXCEPTION
                'Receipt quantities cannot be negative'
                USING ERRCODE = '23514';
        END IF;

        PERFORM public.assert_inventory_quantity_precision(
            v_issue_quantity,
            'Issue quantity'
        );

        PERFORM public.assert_inventory_quantity_precision(
            v_loose_quantity,
            'Loose quantity'
        );

        IF trunc(v_issue_quantity) <> v_issue_quantity THEN
            RAISE EXCEPTION
                'Issue quantity must be a whole number'
                USING ERRCODE = '23514';
        END IF;

        IF v_issue_quantity = 0
           AND v_loose_quantity = 0
        THEN
            RAISE EXCEPTION
                'Each receipt item must have a positive quantity'
                USING ERRCODE = '23514';
        END IF;

    END LOOP;

    -- Reject duplicate products.

    IF EXISTS (
        SELECT 1
        FROM jsonb_array_elements(p_items) item
        GROUP BY (item->>'product_id')::uuid
        HAVING COUNT(*) > 1
    ) THEN
        RAISE EXCEPTION
            'Duplicate products are not allowed in a supplier receipt'
            USING ERRCODE = '22023';
    END IF;

    -- Normalize item ordering for idempotent comparison.

    SELECT jsonb_agg(
        jsonb_build_object(
            'product_id',
                (item->>'product_id')::uuid,

            'issue_quantity',
                (item->>'issue_quantity')::numeric,

            'loose_quantity',
                (item->>'loose_quantity')::numeric
        )
        ORDER BY (item->>'product_id')::uuid
    )
    INTO v_canonical_items
    FROM jsonb_array_elements(p_items) item;

    -- ========================================================
    -- 4. Idempotent retry
    -- ========================================================

    SELECT r.*
    INTO v_existing
    FROM public.warehouse_supplier_receipts r
    WHERE r.idempotency_key = p_idempotency_key;

    IF FOUND THEN

        IF v_existing.warehouse_id <> p_warehouse_id
           OR v_existing.recorded_by <> v_actor_id
           OR v_existing.supplier_name
                IS DISTINCT FROM v_supplier_name
           OR v_existing.delivery_reference
                IS DISTINCT FROM v_delivery_reference
           OR v_existing.received_at
                IS DISTINCT FROM p_received_at
           OR v_existing.notes
                IS DISTINCT FROM v_notes
        THEN
            RAISE EXCEPTION
                'Supplier receipt request conflicts with an existing request'
                USING ERRCODE = '23505';
        END IF;

        SELECT jsonb_agg(
            jsonb_build_object(
                'product_id', i.product_id,

                'issue_quantity',
                    i.entered_issue_quantity,

                'loose_quantity',
                    i.entered_loose_quantity
            )
            ORDER BY i.product_id
        )
        INTO v_existing_items
        FROM public.warehouse_supplier_receipt_items i
        WHERE i.receipt_id = v_existing.id;

        IF v_existing_items
            IS DISTINCT FROM v_canonical_items
        THEN
            RAISE EXCEPTION
                'Supplier receipt retry contains different products or quantities'
                USING ERRCODE = '23505';
        END IF;

        RETURN v_existing.id;

    END IF;

    -- ========================================================
    -- 5. Warehouse lifecycle and initialization validation
    -- ========================================================

    IF v_warehouse.status <> 'active' THEN
        RAISE EXCEPTION
            'Supplier receipts require an active warehouse'
            USING ERRCODE = '23514';
    END IF;

    SELECT i.confirmed_at
    INTO v_initialized_at
    FROM public.warehouse_stock_initializations i
    WHERE i.warehouse_id = p_warehouse_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'Warehouse stock must be initialized before recording supplier receipts'
            USING ERRCODE = '23514';
    END IF;

    IF p_received_at < v_initialized_at THEN
        RAISE EXCEPTION
            'Supplier receipt cannot be dated before warehouse stock initialization'
            USING ERRCODE = '23514';
    END IF;

    v_location_id :=
        public.warehouse_stock_get_location_id(
            p_warehouse_id
        );

    -- ========================================================
    -- 6. Lock product packaging in deterministic order
    -- ========================================================

    PERFORM ip.id
    FROM public.inventory_products ip
    WHERE ip.id IN (
        SELECT (item->>'product_id')::uuid
        FROM jsonb_array_elements(p_items) item
    )
    ORDER BY ip.id
    FOR SHARE OF ip;

    -- ========================================================
    -- 7. Create supplier receipt header
    -- ========================================================

    INSERT INTO public.warehouse_supplier_receipts (
        warehouse_id,
        idempotency_key,
        supplier_name,
        delivery_reference,
        received_at,
        recorded_by,
        notes
    )
    VALUES (
        p_warehouse_id,
        p_idempotency_key,
        v_supplier_name,
        v_delivery_reference,
        p_received_at,
        v_actor_id,
        v_notes
    )
    RETURNING id INTO v_receipt_id;

    -- ========================================================
    -- 8. Process each received product
    -- ========================================================

    FOR v_item IN
        SELECT value
        FROM jsonb_array_elements(p_items)
        ORDER BY (value->>'product_id')::uuid
    LOOP

        v_product_id :=
            (v_item->>'product_id')::uuid;

        v_issue_quantity :=
            (v_item->>'issue_quantity')::numeric;

        v_loose_quantity :=
            (v_item->>'loose_quantity')::numeric;

        -- ====================================================
        -- Validate active catalog product
        -- ====================================================

        SELECT ip.*
        INTO v_product
        FROM public.inventory_products ip
        WHERE ip.id = v_product_id
          AND ip.is_active = true;

        IF NOT FOUND THEN
            RAISE EXCEPTION
                'Inventory product % does not exist or is inactive',
                v_product_id
                USING ERRCODE = '23514';
        END IF;

        -- ====================================================
        -- Validate active warehouse product assignment
        -- ====================================================

        IF NOT EXISTS (
            SELECT 1
            FROM public.warehouse_inventory_products wip
            WHERE wip.warehouse_id = p_warehouse_id
              AND wip.product_id = v_product_id
              AND wip.is_active = true
        ) THEN
            RAISE EXCEPTION
                'Product % is not actively assigned to this warehouse',
                v_product.name
                USING ERRCODE = '23514';
        END IF;

        -- ====================================================
        -- Validate product packaging
        -- ====================================================

        IF v_product.base_unit IS NULL
           OR btrim(v_product.base_unit) = ''
           OR v_product.issue_unit IS NULL
           OR btrim(v_product.issue_unit) = ''
           OR v_product.units_per_issue_unit IS NULL
           OR v_product.units_per_issue_unit <= 0
           OR v_product.units_per_issue_unit >=
                'Infinity'::numeric
        THEN
            RAISE EXCEPTION
                'Product % has invalid packaging configuration',
                v_product.name
                USING ERRCODE = '23514';
        END IF;

        IF v_product.allows_loose_units IS NOT TRUE
           AND v_loose_quantity <> 0
        THEN
            RAISE EXCEPTION
                'Loose quantities are not allowed for product %',
                v_product.name
                USING ERRCODE = '23514';
        END IF;

        IF v_product.allows_partial_base_unit IS NOT TRUE
           AND trunc(v_loose_quantity) <> v_loose_quantity
        THEN
            RAISE EXCEPTION
                'Partial base-unit quantities are not allowed for product %',
                v_product.name
                USING ERRCODE = '23514';
        END IF;

        -- ====================================================
        -- Normalize quantity
        -- ====================================================

        v_normalized_quantity :=
            v_issue_quantity
            * v_product.units_per_issue_unit
            + v_loose_quantity;

        PERFORM public.assert_inventory_quantity_precision(
            v_normalized_quantity,
            'Normalized receipt quantity'
        );

        IF v_normalized_quantity <= 0 THEN
            RAISE EXCEPTION
                'Received quantity must be greater than zero'
                USING ERRCODE = '23514';
        END IF;

        IF v_product.allows_partial_base_unit IS NOT TRUE
           AND trunc(v_normalized_quantity)
                <> v_normalized_quantity
        THEN
            RAISE EXCEPTION
                'Product % requires a whole-number base-unit quantity',
                v_product.name
                USING ERRCODE = '23514';
        END IF;

        -- ====================================================
        -- Create incoming inventory movement
        -- ====================================================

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
            'supplier_receipt',
            v_product_id,
            NULL,
            v_location_id,
            v_issue_quantity,
            v_loose_quantity,
            v_normalized_quantity,
            v_product.base_unit,
            v_product.base_unit,
            v_product.issue_unit,
            v_product.units_per_issue_unit,
            v_product.package_description,
            v_actor_id,
            p_received_at
        )
        RETURNING id INTO v_movement_id;

        -- ====================================================
        -- Create immutable supplier receipt item
        -- ====================================================

        INSERT INTO public.warehouse_supplier_receipt_items (
            receipt_id,
            product_id,
            entered_issue_quantity,
            entered_loose_quantity,
            units_per_issue_unit_snapshot,
            base_unit_snapshot,
            issue_unit_snapshot,
            package_description_snapshot,
            movement_id
        )
        VALUES (
            v_receipt_id,
            v_product_id,
            v_issue_quantity,
            v_loose_quantity,
            v_product.units_per_issue_unit,
            v_product.base_unit,
            v_product.issue_unit,
            v_product.package_description,
            v_movement_id
        );

    END LOOP;

    RETURN v_receipt_id;

END;
$function$;

CREATE FUNCTION public.warehouse_stock_resolve_supplier_receipt(
    p_warehouse_id uuid,
    p_idempotency_key uuid
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
    v_actor_id uuid;
    v_receipt public.warehouse_supplier_receipts%ROWTYPE;
    v_cancellation public.warehouse_supplier_receipt_cancellations%ROWTYPE;
BEGIN
    IF p_warehouse_id IS NULL OR p_idempotency_key IS NULL THEN
        RAISE EXCEPTION 'Warehouse and idempotency key are required' USING ERRCODE = '22023';
    END IF;

    PERFORM public.warehouse_stock_lock_writer(p_warehouse_id);
    PERFORM public.warehouse_management_lock_warehouse(p_warehouse_id);
    v_actor_id := auth.uid();
    PERFORM public.warehouse_stock_lock_receipt_key(p_idempotency_key);

    SELECT * INTO v_receipt FROM public.warehouse_supplier_receipts
    WHERE idempotency_key = p_idempotency_key;
    IF FOUND THEN
        IF v_receipt.warehouse_id IS DISTINCT FROM p_warehouse_id
           OR v_receipt.recorded_by IS DISTINCT FROM v_actor_id THEN
            RAISE EXCEPTION 'Receipt request conflicts with an existing request' USING ERRCODE = '23505';
        END IF;
        RETURN jsonb_build_object('status', 'recorded', 'receipt_id', v_receipt.id);
    END IF;

    SELECT * INTO v_cancellation FROM public.warehouse_supplier_receipt_cancellations
    WHERE idempotency_key = p_idempotency_key;
    IF FOUND THEN
        IF v_cancellation.warehouse_id IS DISTINCT FROM p_warehouse_id
           OR v_cancellation.cancelled_by IS DISTINCT FROM v_actor_id THEN
            RAISE EXCEPTION 'Receipt request conflicts with an existing request' USING ERRCODE = '23505';
        END IF;
        RETURN jsonb_build_object('status', 'cancelled', 'receipt_id', NULL);
    END IF;

    INSERT INTO public.warehouse_supplier_receipt_cancellations
        (idempotency_key, warehouse_id, cancelled_by)
    VALUES (p_idempotency_key, p_warehouse_id, v_actor_id);

    RETURN jsonb_build_object('status', 'cancelled', 'receipt_id', NULL);
END;
$$;
REVOKE ALL ON FUNCTION public.warehouse_stock_resolve_supplier_receipt(uuid, uuid)
FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.warehouse_stock_resolve_supplier_receipt(uuid, uuid) TO authenticated;
