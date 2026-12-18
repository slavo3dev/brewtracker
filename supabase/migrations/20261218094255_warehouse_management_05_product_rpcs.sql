BEGIN;

-- ============================================================
-- 1. Validate warehouse product configuration
-- ============================================================

CREATE FUNCTION public.warehouse_management_validate_product_config(
    p_product_id uuid,
    p_minimum_stock_level numeric,
    p_par_level numeric,
    p_display_order integer,
    p_require_active boolean DEFAULT true
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_product public.inventory_products%ROWTYPE;
BEGIN
    SELECT p.*
    INTO v_product
    FROM public.inventory_products p
    WHERE p.id = p_product_id
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Inventory product not found'
            USING ERRCODE = 'P0002';
    END IF;

    IF p_require_active IS TRUE
       AND v_product.is_active IS NOT TRUE THEN

        RAISE EXCEPTION 'Inventory product is inactive'
            USING ERRCODE = '23514';

    END IF;

    IF p_minimum_stock_level IS NULL
       OR NOT (
           p_minimum_stock_level >= 0
           AND p_minimum_stock_level < 'Infinity'::numeric
       ) THEN

        RAISE EXCEPTION
            'Minimum stock must be finite and nonnegative'
            USING ERRCODE = '23514';

    END IF;

    IF p_par_level IS NULL
       OR NOT (
           p_par_level >= 0
           AND p_par_level < 'Infinity'::numeric
       ) THEN

        RAISE EXCEPTION
            'Target stock must be finite and nonnegative'
            USING ERRCODE = '23514';

    END IF;

    IF p_par_level < p_minimum_stock_level THEN
        RAISE EXCEPTION
            'Target stock cannot be below minimum stock'
            USING ERRCODE = '23514';
    END IF;

    IF p_display_order IS NULL
       OR p_display_order < 0 THEN

        RAISE EXCEPTION
            'Display order must be nonnegative'
            USING ERRCODE = '23514';

    END IF;

    PERFORM public.assert_inventory_quantity_precision(
        p_minimum_stock_level,
        'Minimum stock'
    );

    PERFORM public.assert_inventory_quantity_precision(
        p_par_level,
        'Target stock'
    );

    IF v_product.allows_partial_base_unit IS NOT TRUE
       AND (
           pg_catalog.trunc(p_minimum_stock_level)
               <> p_minimum_stock_level
           OR pg_catalog.trunc(p_par_level)
               <> p_par_level
       ) THEN

        RAISE EXCEPTION
            'Partial base-unit quantities are not allowed for this product'
            USING ERRCODE = '23514';

    END IF;
END;
$$;

-- ============================================================
-- 2. Lock warehouse product assignment
-- ============================================================

CREATE FUNCTION public.warehouse_management_lock_product_assignment(
    p_warehouse_id uuid,
    p_assignment_id uuid
)
RETURNS public.warehouse_inventory_products
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_warehouse public.warehouses%ROWTYPE;
    v_assignment public.warehouse_inventory_products%ROWTYPE;
BEGIN
    v_warehouse :=
        public.warehouse_management_lock_warehouse(
            p_warehouse_id
        );

    IF v_warehouse.status <> 'active' THEN
        RAISE EXCEPTION
            'Archived warehouse configuration cannot be modified'
            USING ERRCODE = '23514';
    END IF;

    SELECT wip.*
    INTO v_assignment
    FROM public.warehouse_inventory_products wip
    WHERE wip.id = p_assignment_id
      AND wip.warehouse_id = p_warehouse_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'Warehouse product assignment not found'
            USING ERRCODE = 'P0002';
    END IF;

    RETURN v_assignment;
END;
$$;

-- ============================================================
-- 3. Protect existing warehouse product stock
-- ============================================================

CREATE FUNCTION public.warehouse_management_assert_product_has_no_stock(
    p_warehouse_id uuid,
    p_product_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_location_id uuid;
    v_balance numeric;
BEGIN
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

    SELECT COALESCE(SUM(m.quantity), 0)
    INTO v_balance
    FROM (
        SELECT im.normalized_quantity AS quantity
        FROM public.inventory_movements im
        WHERE im.to_location_id = v_location_id
          AND im.product_id = p_product_id

        UNION ALL

        SELECT -im.normalized_quantity AS quantity
        FROM public.inventory_movements im
        WHERE im.from_location_id = v_location_id
          AND im.product_id = p_product_id
    ) AS m;

    IF v_balance <> 0 THEN
        RAISE EXCEPTION
            'Product has a nonzero warehouse inventory balance'
            USING ERRCODE = '23514';
    END IF;
END;
$$;

-- ============================================================
-- 4. Assign individual product
-- ============================================================

CREATE FUNCTION public.warehouse_management_assign_product(
    p_warehouse_id uuid,
    p_product_id uuid,
    p_minimum_stock_level numeric DEFAULT 0,
    p_par_level numeric DEFAULT 0,
    p_display_order integer DEFAULT 0
)
RETURNS public.warehouse_inventory_products
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_warehouse public.warehouses%ROWTYPE;
    v_assignment public.warehouse_inventory_products%ROWTYPE;
BEGIN
    v_warehouse :=
        public.warehouse_management_lock_warehouse(
            p_warehouse_id
        );

    IF v_warehouse.status <> 'active' THEN
        RAISE EXCEPTION
            'Products cannot be assigned to an archived warehouse'
            USING ERRCODE = '23514';
    END IF;

    PERFORM public.warehouse_management_validate_product_config(
        p_product_id,
        p_minimum_stock_level,
        p_par_level,
        p_display_order,
        true
    );

    IF EXISTS (
        SELECT 1
        FROM public.warehouse_inventory_products wip
        WHERE wip.warehouse_id = p_warehouse_id
          AND wip.product_id = p_product_id
    ) THEN

        RAISE EXCEPTION
            'Product is already assigned to this warehouse'
            USING ERRCODE = '23505';

    END IF;

    INSERT INTO public.warehouse_inventory_products (
        warehouse_id,
        product_id,
        minimum_stock_level,
        par_level,
        display_order,
        is_active
    )
    VALUES (
        p_warehouse_id,
        p_product_id,
        p_minimum_stock_level,
        p_par_level,
        p_display_order,
        true
    )
    RETURNING *
    INTO v_assignment;

    PERFORM public.warehouse_management_record_audit(
        v_warehouse,
        'product_assigned',
        NULL,
        pg_catalog.to_jsonb(v_assignment),
        NULL,
        v_assignment.product_id,
        v_assignment.id
    );

    RETURN v_assignment;
END;
$$;

-- ============================================================
-- 5. Assign multiple products atomically
-- ============================================================

CREATE FUNCTION public.warehouse_management_assign_products_batch(
    p_warehouse_id uuid,
    p_product_ids uuid[],
    p_minimum_stock_level numeric DEFAULT 0,
    p_par_level numeric DEFAULT 0
)
RETURNS uuid[]
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_warehouse public.warehouses%ROWTYPE;
    v_assignment public.warehouse_inventory_products%ROWTYPE;

    v_product_id uuid;
    v_assignment_ids uuid[] := ARRAY[]::uuid[];
BEGIN
    v_warehouse :=
        public.warehouse_management_lock_warehouse(
            p_warehouse_id
        );

    IF v_warehouse.status <> 'active' THEN
        RAISE EXCEPTION
            'Products cannot be assigned to an archived warehouse'
            USING ERRCODE = '23514';
    END IF;

    IF p_product_ids IS NULL
       OR pg_catalog.cardinality(p_product_ids) = 0 THEN

        RAISE EXCEPTION
            'At least one product must be selected'
            USING ERRCODE = '23514';

    END IF;

    IF pg_catalog.array_ndims(p_product_ids) <> 1
       OR pg_catalog.cardinality(p_product_ids) > 200 THEN

        RAISE EXCEPTION
            'A batch must contain between 1 and 200 products'
            USING ERRCODE = '23514';

    END IF;

    IF EXISTS (
        SELECT 1
        FROM pg_catalog.unnest(p_product_ids) AS p(id)
        WHERE p.id IS NULL
    ) THEN

        RAISE EXCEPTION
            'Product identifiers cannot be null'
            USING ERRCODE = '23514';

    END IF;

    IF (
        SELECT COUNT(DISTINCT p.id)
        FROM pg_catalog.unnest(p_product_ids) AS p(id)
    ) <> pg_catalog.cardinality(p_product_ids) THEN

        RAISE EXCEPTION
            'Duplicate products are not allowed in a batch'
            USING ERRCODE = '23514';

    END IF;

    -- Process products in a deterministic order.

    FOR v_product_id IN
        SELECT p.id
        FROM pg_catalog.unnest(p_product_ids) AS p(id)
        ORDER BY p.id
    LOOP
        v_assignment :=
            public.warehouse_management_assign_product(
                p_warehouse_id,
                v_product_id,
                p_minimum_stock_level,
                p_par_level,
                0
            );

        v_assignment_ids :=
            pg_catalog.array_append(
                v_assignment_ids,
                v_assignment.id
            );
    END LOOP;

    RETURN v_assignment_ids;
END;
$$;

-- ============================================================
-- 6. Update warehouse product configuration
-- ============================================================

CREATE FUNCTION public.warehouse_management_update_product(
    p_warehouse_id uuid,
    p_assignment_id uuid,
    p_minimum_stock_level numeric,
    p_par_level numeric,
    p_display_order integer
)
RETURNS public.warehouse_inventory_products
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_warehouse public.warehouses%ROWTYPE;
    v_previous public.warehouse_inventory_products%ROWTYPE;
    v_updated public.warehouse_inventory_products%ROWTYPE;
BEGIN
    v_previous :=
        public.warehouse_management_lock_product_assignment(
            p_warehouse_id,
            p_assignment_id
        );

    SELECT w.*
    INTO v_warehouse
    FROM public.warehouses w
    WHERE w.id = p_warehouse_id;

    PERFORM public.warehouse_management_validate_product_config(
        v_previous.product_id,
        p_minimum_stock_level,
        p_par_level,
        p_display_order,
        false
    );

    -- Avoid unnecessary updates and audit events.

    IF v_previous.minimum_stock_level = p_minimum_stock_level
       AND v_previous.par_level = p_par_level
       AND v_previous.display_order = p_display_order THEN

        RETURN v_previous;

    END IF;

    UPDATE public.warehouse_inventory_products
    SET
        minimum_stock_level = p_minimum_stock_level,
        par_level = p_par_level,
        display_order = p_display_order,
        updated_at = pg_catalog.now()
    WHERE id = p_assignment_id
    RETURNING *
    INTO v_updated;

    PERFORM public.warehouse_management_record_audit(
        v_warehouse,
        'product_updated',
        pg_catalog.to_jsonb(v_previous),
        pg_catalog.to_jsonb(v_updated),
        NULL,
        v_updated.product_id,
        v_updated.id
    );

    RETURN v_updated;
END;
$$;

-- ============================================================
-- 7. Activate or deactivate product assignment
-- ============================================================

CREATE FUNCTION public.warehouse_management_set_product_active(
    p_warehouse_id uuid,
    p_assignment_id uuid,
    p_is_active boolean,
    p_reason text,
    p_confirm_physical_stock_empty boolean DEFAULT false
)
RETURNS public.warehouse_inventory_products
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_warehouse public.warehouses%ROWTYPE;
    v_previous public.warehouse_inventory_products%ROWTYPE;
    v_updated public.warehouse_inventory_products%ROWTYPE;

    v_event_type text;
BEGIN
    v_previous :=
        public.warehouse_management_lock_product_assignment(
            p_warehouse_id,
            p_assignment_id
        );

    SELECT w.*
    INTO v_warehouse
    FROM public.warehouses w
    WHERE w.id = p_warehouse_id;

    IF p_is_active IS NULL THEN
        RAISE EXCEPTION 'Product activation status is required'
            USING ERRCODE = '23514';
    END IF;

    IF v_previous.is_active = p_is_active THEN
        RETURN v_previous;
    END IF;

    IF p_reason IS NULL
       OR pg_catalog.btrim(p_reason) = ''
       OR pg_catalog.length(pg_catalog.btrim(p_reason)) > 500 THEN

        RAISE EXCEPTION 'A valid reason is required'
            USING ERRCODE = '23514';

    END IF;

    IF p_is_active IS TRUE THEN

        PERFORM public.warehouse_management_validate_product_config(
            v_previous.product_id,
            v_previous.minimum_stock_level,
            v_previous.par_level,
            v_previous.display_order,
            true
        );

        v_event_type := 'product_activated';

    ELSE

        IF p_confirm_physical_stock_empty IS NOT TRUE THEN
            RAISE EXCEPTION
                'Confirm that no physical stock remains for this product'
                USING ERRCODE = '23514';
        END IF;

        PERFORM public.warehouse_management_assert_product_has_no_stock(
            p_warehouse_id,
            v_previous.product_id
        );

        v_event_type := 'product_deactivated';

    END IF;

    UPDATE public.warehouse_inventory_products
    SET
        is_active = p_is_active,
        updated_at = pg_catalog.now()
    WHERE id = p_assignment_id
    RETURNING *
    INTO v_updated;

    PERFORM public.warehouse_management_record_audit(
        v_warehouse,
        v_event_type,
        pg_catalog.to_jsonb(v_previous),
        pg_catalog.to_jsonb(v_updated)
        || pg_catalog.jsonb_build_object(
            'physical_stock_empty_confirmed',
            CASE
                WHEN p_is_active IS FALSE THEN true
                ELSE NULL
            END
        ),
        p_reason,
        v_updated.product_id,
        v_updated.id
    );

    RETURN v_updated;
END;
$$;

-- ============================================================
-- 8. Remove unused warehouse product assignment
-- ============================================================

CREATE FUNCTION public.warehouse_management_remove_product(
    p_warehouse_id uuid,
    p_assignment_id uuid,
    p_reason text,
    p_confirm_physical_stock_empty boolean
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_warehouse public.warehouses%ROWTYPE;
    v_assignment public.warehouse_inventory_products%ROWTYPE;

    v_location_id uuid;
BEGIN
    v_assignment :=
        public.warehouse_management_lock_product_assignment(
            p_warehouse_id,
            p_assignment_id
        );

    SELECT w.*
    INTO v_warehouse
    FROM public.warehouses w
    WHERE w.id = p_warehouse_id;

    IF v_assignment.is_active IS TRUE THEN
        RAISE EXCEPTION
            'Deactivate the product assignment before removing it'
            USING ERRCODE = '23514';
    END IF;

    IF p_reason IS NULL
       OR pg_catalog.btrim(p_reason) = ''
       OR pg_catalog.length(pg_catalog.btrim(p_reason)) > 500 THEN

        RAISE EXCEPTION 'A valid removal reason is required'
            USING ERRCODE = '23514';

    END IF;

    IF p_confirm_physical_stock_empty IS NOT TRUE THEN
        RAISE EXCEPTION
            'Confirm that no physical stock remains for this product'
            USING ERRCODE = '23514';
    END IF;

    PERFORM public.warehouse_management_assert_product_has_no_stock(
        p_warehouse_id,
        v_assignment.product_id
    );

    SELECT il.id
    INTO v_location_id
    FROM public.inventory_locations il
    WHERE il.warehouse_id = p_warehouse_id
      AND il.location_type = 'warehouse';

    -- Protect historical inventory movements.

    IF EXISTS (
        SELECT 1
        FROM public.inventory_movements im
        WHERE im.product_id = v_assignment.product_id
          AND (
              im.from_location_id = v_location_id
              OR im.to_location_id = v_location_id
          )
    ) THEN

        RAISE EXCEPTION
            'Product has protected warehouse inventory history. Keep the assignment inactive instead.'
            USING ERRCODE = '23514';

    END IF;

    -- Conservative reconciliation history protection.
    -- Refine to product-level checks when implementing
    -- warehouse reconciliation.

    IF EXISTS (
        SELECT 1
        FROM public.inventory_reconciliations ir
        WHERE ir.inventory_location_id = v_location_id
    ) THEN

        RAISE EXCEPTION
            'Warehouse has protected reconciliation history. Keep the assignment inactive instead.'
            USING ERRCODE = '23514';

    END IF;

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
    WHERE id = p_assignment_id;

    RETURN p_assignment_id;
END;
$$;

-- ============================================================
-- 9. Restrict internal helper execution
-- ============================================================

REVOKE ALL ON FUNCTION
    public.warehouse_management_validate_product_config(
        uuid, numeric, numeric, integer, boolean
    )
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    public.warehouse_management_lock_product_assignment(
        uuid, uuid
    )
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    public.warehouse_management_assert_product_has_no_stock(
        uuid, uuid
    )
FROM PUBLIC, anon, authenticated, service_role;

-- ============================================================
-- 10. Restrict public product management RPCs temporarily
-- ============================================================

REVOKE ALL ON FUNCTION
    public.warehouse_management_assign_product(
        uuid, uuid, numeric, numeric, integer
    )
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    public.warehouse_management_assign_products_batch(
        uuid, uuid[], numeric, numeric
    )
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    public.warehouse_management_update_product(
        uuid, uuid, numeric, numeric, integer
    )
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    public.warehouse_management_set_product_active(
        uuid, uuid, boolean, text, boolean
    )
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    public.warehouse_management_remove_product(
        uuid, uuid, text, boolean
    )
FROM PUBLIC, anon, authenticated, service_role;

COMMIT;