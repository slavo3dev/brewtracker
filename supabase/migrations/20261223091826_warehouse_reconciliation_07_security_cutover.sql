-- Warehouse reconciliation 07: security cutover
ALTER TABLE public.warehouse_audit_history DROP CONSTRAINT warehouse_audit_history_event_type_valid;
ALTER TABLE public.warehouse_audit_history ADD CONSTRAINT warehouse_audit_history_event_type_valid CHECK (event_type IN ('warehouse_created','warehouse_updated','geofence_updated','warehouse_archived','warehouse_restored','warehouse_deleted','product_assigned','product_updated','product_activated','product_deactivated','product_removed','stock_initialized','supplier_receipt_recorded','stock_reconciled','stock_positive_adjustment','stock_negative_adjustment','stock_written_off'));

CREATE OR REPLACE FUNCTION public.warehouse_stock_confirm_reconciliation(p_warehouse_id uuid, p_idempotency_key uuid, p_snapshot_token text, p_items jsonb, p_notes text DEFAULT NULL::text)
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
        WHERE i.reconciliation_id = v_existing.id;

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

-- No adjustment RPC has been enabled yet; preserve reviewed packaging for exact replay.
ALTER TABLE public.warehouse_stock_adjustments ADD COLUMN expected_packaging jsonb NOT NULL CHECK (jsonb_typeof(expected_packaging) = 'object');
DROP FUNCTION public.warehouse_stock_record_adjustment(uuid,uuid,uuid,text,numeric,numeric,text);

CREATE OR REPLACE FUNCTION public.warehouse_stock_record_adjustment(p_warehouse_id uuid, p_idempotency_key uuid, p_product_id uuid, p_adjustment_type text, p_quantity numeric, p_expected_balance numeric, p_reason text, p_expected_packaging jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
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

    IF jsonb_typeof(p_expected_packaging) IS DISTINCT FROM 'object' THEN
        RAISE EXCEPTION 'Expected packaging is required' USING ERRCODE = '22023';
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
           OR v_existing.expected_packaging IS DISTINCT FROM p_expected_packaging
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

    IF p_expected_packaging IS DISTINCT FROM jsonb_build_object(
        'base_unit', v_product.base_unit,
        'issue_unit', v_product.issue_unit,
        'units_per_issue_unit', v_product.units_per_issue_unit,
        'package_description', v_product.package_description,
        'allows_loose_units', v_product.allows_loose_units,
        'allows_partial_base_unit', v_product.allows_partial_base_unit
    ) THEN
        RAISE EXCEPTION 'Product packaging changed. Refresh and review the adjustment.' USING ERRCODE = '40001';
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
        movement_id, expected_packaging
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
        v_movement_id, p_expected_packaging
    )
    RETURNING id INTO v_adjustment_id;

    RETURN v_adjustment_id;

END;
$function$;

CREATE OR REPLACE FUNCTION public.warehouse_stock_protect_product_history()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
    IF OLD.base_unit IS DISTINCT FROM NEW.base_unit
       AND (EXISTS (
           SELECT 1
           FROM public.warehouse_stock_initialization_items i
           WHERE i.product_id = OLD.id
       ) OR EXISTS (SELECT 1 FROM public.warehouse_stock_reconciliation_items i WHERE i.product_id = OLD.id) OR EXISTS (SELECT 1 FROM public.warehouse_stock_adjustments a WHERE a.product_id = OLD.id))
    THEN
        RAISE EXCEPTION
            'Cannot change the base unit of a product with confirmed warehouse stock history'
            USING ERRCODE = '23514';
    END IF;

    IF OLD.allows_partial_base_unit
            IS DISTINCT FROM NEW.allows_partial_base_unit
       AND NEW.allows_partial_base_unit IS NOT TRUE
       AND (EXISTS (
           SELECT 1
           FROM public.warehouse_stock_initialization_items i
           WHERE i.product_id = OLD.id
             AND (
                 i.counted_quantity <>
                     trunc(i.counted_quantity)
                 OR i.previous_balance <>
                     trunc(i.previous_balance)
             )
       ) OR EXISTS (SELECT 1 FROM public.warehouse_stock_reconciliation_items i WHERE i.product_id = OLD.id AND (i.expected_quantity <> trunc(i.expected_quantity) OR i.counted_quantity <> trunc(i.counted_quantity))) OR EXISTS (SELECT 1 FROM public.warehouse_stock_adjustments a WHERE a.product_id = OLD.id AND (a.previous_balance <> trunc(a.previous_balance) OR a.adjustment_quantity <> trunc(a.adjustment_quantity))))
    THEN
        RAISE EXCEPTION
            'Cannot disable partial base units for a product with fractional warehouse stock history'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.warehouse_stock_record_audit_event()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_warehouse public.warehouses%ROWTYPE;
BEGIN
    SELECT w.*
    INTO STRICT v_warehouse
    FROM public.warehouses w
    WHERE w.id = NEW.warehouse_id;

    IF TG_TABLE_NAME = 'warehouse_stock_initializations' THEN

        PERFORM public.warehouse_management_record_audit(
            v_warehouse,
            'stock_initialized',
            NULL,
            jsonb_build_object(
                'initialization_id', NEW.id,
                'confirmed_at', NEW.confirmed_at,
                'confirmed_by', NEW.confirmed_by
            ),
            NEW.notes
        );

    ELSIF TG_TABLE_NAME = 'warehouse_supplier_receipts' THEN

        PERFORM public.warehouse_management_record_audit(
            v_warehouse,
            'supplier_receipt_recorded',
            NULL,
            jsonb_build_object(
                'receipt_id', NEW.id,
                'supplier_name', NEW.supplier_name,
                'delivery_reference', NEW.delivery_reference,
                'received_at', NEW.received_at,
                'recorded_by', NEW.recorded_by
            ),
            NEW.notes
        );

    ELSIF TG_TABLE_NAME = 'warehouse_stock_reconciliations' THEN
        PERFORM public.warehouse_management_record_audit(v_warehouse, 'stock_reconciled', NULL,
            jsonb_build_object('reconciliation_id', NEW.id, 'confirmed_at', NEW.confirmed_at, 'confirmed_by', NEW.confirmed_by), NEW.notes);
    ELSIF TG_TABLE_NAME = 'warehouse_stock_adjustments' THEN
        PERFORM public.warehouse_management_record_audit(v_warehouse,
            CASE NEW.adjustment_type WHEN 'positive_adjustment' THEN 'stock_positive_adjustment' WHEN 'negative_adjustment' THEN 'stock_negative_adjustment' ELSE 'stock_written_off' END,
            jsonb_build_object('balance', NEW.previous_balance),
            jsonb_build_object('adjustment_id', NEW.id, 'product_id', NEW.product_id, 'movement_id', NEW.movement_id, 'adjustment_quantity', NEW.adjustment_quantity, 'balance', NEW.resulting_balance, 'base_unit', NEW.base_unit_snapshot), NEW.reason);
    ELSE

        RAISE EXCEPTION
            'Unsupported warehouse stock audit event';

    END IF;

    RETURN NEW;
END;
$function$;

CREATE TRIGGER warehouse_stock_reconciliations_audit AFTER INSERT ON public.warehouse_stock_reconciliations FOR EACH ROW EXECUTE FUNCTION public.warehouse_stock_record_audit_event();

CREATE TRIGGER warehouse_stock_adjustments_audit AFTER INSERT ON public.warehouse_stock_adjustments FOR EACH ROW EXECUTE FUNCTION public.warehouse_stock_record_audit_event();

CREATE POLICY warehouse_reconciliation_read ON public.warehouse_stock_reconciliations FOR SELECT TO authenticated USING (public.warehouse_stock_can_read(warehouse_id));
GRANT SELECT ON public.warehouse_stock_reconciliations TO authenticated;

CREATE POLICY warehouse_reconciliation_read ON public.warehouse_stock_adjustments FOR SELECT TO authenticated USING (public.warehouse_stock_can_read(warehouse_id));
GRANT SELECT ON public.warehouse_stock_adjustments TO authenticated;

CREATE POLICY warehouse_reconciliation_read ON public.warehouse_stock_reconciliation_items FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.warehouse_stock_reconciliations r WHERE r.id = reconciliation_id AND public.warehouse_stock_can_read(r.warehouse_id)));
GRANT SELECT ON public.warehouse_stock_reconciliation_items TO authenticated;

REVOKE ALL ON FUNCTION public.warehouse_stock_confirm_reconciliation(uuid,uuid,text,jsonb,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.warehouse_stock_confirm_reconciliation(uuid,uuid,text,jsonb,text) TO authenticated;

REVOKE ALL ON FUNCTION public.warehouse_stock_record_adjustment(uuid,uuid,uuid,text,numeric,numeric,text,jsonb) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.warehouse_stock_record_adjustment(uuid,uuid,uuid,text,numeric,numeric,text,jsonb) TO authenticated;

DROP TRIGGER warehouse_reconciliation_pending_rollout_guard ON public.inventory_movements;
DROP FUNCTION public.warehouse_reconciliation_guard_pending_rollout();
