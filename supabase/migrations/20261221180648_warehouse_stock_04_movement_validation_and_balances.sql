-- ============================================================
-- Warehouse Stock Control 04
-- Movement validation and stock balance calculations
-- ============================================================

-- ============================================================
-- 1. Validate warehouse movement paths
-- ============================================================

CREATE OR REPLACE FUNCTION
    public.validate_inventory_movement_path()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
DECLARE
    source_type public.inventory_location_type;
    destination_type public.inventory_location_type;
BEGIN
    -- Preserve existing restrictions.

    IF NEW.movement_type = 'adjustment' THEN
        RAISE EXCEPTION
            'Inventory adjustments must use the dedicated reconciliation workflow.';
    END IF;

    IF NEW.movement_type = 'machine_refill' THEN
        RAISE EXCEPTION
            'Machine refill inventory movements are no longer supported.';
    END IF;

    -- Resolve source location when present.

    IF NEW.from_location_id IS NOT NULL THEN
        SELECT location_type
        INTO source_type
        FROM public.inventory_locations
        WHERE id = NEW.from_location_id;

        IF source_type IS NULL THEN
            RAISE EXCEPTION
                'Inventory movement contains an invalid source location.';
        END IF;
    END IF;

    -- Resolve destination location when present.

    IF NEW.to_location_id IS NOT NULL THEN
        SELECT location_type
        INTO destination_type
        FROM public.inventory_locations
        WHERE id = NEW.to_location_id;

        IF destination_type IS NULL THEN
            RAISE EXCEPTION
                'Inventory movement contains an invalid destination location.';
        END IF;
    END IF;

    -- Supplier receipt:
    -- External supplier -> warehouse.

    IF NEW.movement_type = 'supplier_receipt' THEN

        IF NEW.from_location_id IS NOT NULL
           OR destination_type IS DISTINCT FROM
                'warehouse'::public.inventory_location_type
        THEN
            RAISE EXCEPTION
                'supplier_receipt must move inventory from an external source to a warehouse.';
        END IF;

    -- Opening stock adjustment:
    -- External -> warehouse, or warehouse -> external.

    ELSIF NEW.movement_type =
        'warehouse_opening_adjustment'
    THEN

        IF NOT (
            (
                NEW.from_location_id IS NULL
                AND destination_type IS NOT DISTINCT FROM
                    'warehouse'::public.inventory_location_type
            )
            OR
            (
                NEW.to_location_id IS NULL
                AND source_type IS NOT DISTINCT FROM
                    'warehouse'::public.inventory_location_type
            )
        ) THEN
            RAISE EXCEPTION
                'warehouse_opening_adjustment must have exactly one warehouse location.';
        END IF;

    -- Existing physical inventory movements.

    ELSE

        IF NEW.from_location_id IS NULL
           OR NEW.to_location_id IS NULL
        THEN
            RAISE EXCEPTION
                'Physical inventory movements require both source and destination locations.';
        END IF;

        IF NEW.movement_type = 'warehouse_issue' THEN

            IF source_type <> 'warehouse'
               OR destination_type <> 'driver'
            THEN
                RAISE EXCEPTION
                    'warehouse_issue must move inventory from warehouse to driver.';
            END IF;

        ELSIF NEW.movement_type = 'client_delivery' THEN

            IF source_type <> 'driver'
               OR destination_type <> 'client_reserve'
            THEN
                RAISE EXCEPTION
                    'client_delivery must move inventory from driver to client reserve.';
            END IF;

        ELSIF NEW.movement_type = 'warehouse_return' THEN

            IF source_type <> 'driver'
               OR destination_type <> 'warehouse'
            THEN
                RAISE EXCEPTION
                    'warehouse_return must move inventory from driver to warehouse.';
            END IF;

        ELSE

            RAISE EXCEPTION
                'Unsupported inventory movement type: %',
                NEW.movement_type;

        END IF;

    END IF;

    RETURN NEW;
END;
$function$;

-- ============================================================
-- 2. Temporary rollout guard
--
-- Keep new movement types disabled until the transactional
-- stock RPCs and permission cutover are complete.
-- ============================================================

CREATE FUNCTION
    public.warehouse_stock_guard_pending_rollout()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF NEW.movement_type IN (
        'supplier_receipt',
        'warehouse_opening_adjustment'
    ) THEN
        RAISE EXCEPTION
            'Warehouse stock operations are not enabled yet.'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER warehouse_stock_pending_rollout_guard
BEFORE INSERT
ON public.inventory_movements
FOR EACH ROW
EXECUTE FUNCTION
    public.warehouse_stock_guard_pending_rollout();

-- ============================================================
-- 3. Supporting ledger indexes
-- ============================================================

CREATE INDEX IF NOT EXISTS
    warehouse_stock_movements_from_product_idx
ON public.inventory_movements (
    from_location_id,
    product_id
)
WHERE from_location_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS
    warehouse_stock_movements_to_product_idx
ON public.inventory_movements (
    to_location_id,
    product_id
)
WHERE to_location_id IS NOT NULL;

-- ============================================================
-- 4. Resolve warehouse inventory location
-- ============================================================

CREATE FUNCTION
    public.warehouse_stock_get_location_id(
        p_warehouse_id uuid
    )
RETURNS uuid
LANGUAGE plpgsql
STABLE
SET search_path = ''
AS $$
DECLARE
    v_location_id uuid;
BEGIN
    SELECT id
    INTO v_location_id
    FROM public.inventory_locations
    WHERE warehouse_id = p_warehouse_id
      AND location_type = 'warehouse';

    IF v_location_id IS NULL THEN
        RAISE EXCEPTION
            'Warehouse inventory location is missing.'
            USING ERRCODE = '23503';
    END IF;

    RETURN v_location_id;
END;
$$;

-- ============================================================
-- 5. Determine whether warehouse stock is initialized
-- ============================================================

CREATE FUNCTION
    public.warehouse_stock_is_initialized(
        p_warehouse_id uuid
    )
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.warehouse_stock_initializations
        WHERE warehouse_id = p_warehouse_id
    );
$$;

-- ============================================================
-- 6. Calculate single-product warehouse ledger balance
-- ============================================================

CREATE FUNCTION
    public.warehouse_stock_get_product_balance(
        p_warehouse_id uuid,
        p_product_id uuid
    )
RETURNS numeric
LANGUAGE plpgsql
STABLE
SET search_path = ''
AS $$
DECLARE
    v_location_id uuid;
    v_incoming numeric;
    v_outgoing numeric;
BEGIN
    IF p_product_id IS NULL THEN
        RAISE EXCEPTION
            'A product is required.'
            USING ERRCODE = '22023';
    END IF;

    v_location_id :=
        public.warehouse_stock_get_location_id(
            p_warehouse_id
        );

    SELECT COALESCE(SUM(normalized_quantity), 0)
    INTO v_incoming
    FROM public.inventory_movements
    WHERE to_location_id = v_location_id
      AND product_id = p_product_id;

    SELECT COALESCE(SUM(normalized_quantity), 0)
    INTO v_outgoing
    FROM public.inventory_movements
    WHERE from_location_id = v_location_id
      AND product_id = p_product_id;

    RETURN v_incoming - v_outgoing;
END;
$$;

-- ============================================================
-- 7. Calculate balances for all accountable products
--
-- Include:
--   - active warehouse assignments
--   - inactive warehouse assignments
--   - products with historical warehouse movements
-- ============================================================

CREATE FUNCTION
    public.warehouse_stock_get_balances(
        p_warehouse_id uuid
    )
RETURNS TABLE (
    product_id uuid,
    ledger_balance numeric
)
LANGUAGE plpgsql
STABLE
SET search_path = ''
AS $$
DECLARE
    v_location_id uuid;
BEGIN
    v_location_id :=
        public.warehouse_stock_get_location_id(
            p_warehouse_id
        );

    RETURN QUERY

    WITH movement_totals AS (

        SELECT
            im.product_id,
            SUM(im.normalized_quantity) AS quantity
        FROM public.inventory_movements im
        WHERE im.to_location_id = v_location_id
        GROUP BY im.product_id

        UNION ALL

        SELECT
            im.product_id,
            -SUM(im.normalized_quantity) AS quantity
        FROM public.inventory_movements im
        WHERE im.from_location_id = v_location_id
        GROUP BY im.product_id

    ),

    balances AS (

        SELECT
            mt.product_id,
            SUM(mt.quantity) AS quantity
        FROM movement_totals mt
        GROUP BY mt.product_id

    ),

    accountable_products AS (

        SELECT wip.product_id
        FROM public.warehouse_inventory_products wip
        WHERE wip.warehouse_id = p_warehouse_id

        UNION

        SELECT b.product_id
        FROM balances b

    )

    SELECT
        ap.product_id,
        COALESCE(b.quantity, 0)::numeric
    FROM accountable_products ap
    LEFT JOIN balances b
        ON b.product_id = ap.product_id
    ORDER BY ap.product_id;

END;
$$;

-- ============================================================
-- 8. Restrict internal helper execution
-- ============================================================

REVOKE ALL ON FUNCTION
    public.warehouse_stock_guard_pending_rollout()
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    public.warehouse_stock_get_location_id(uuid)
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    public.warehouse_stock_is_initialized(uuid)
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    public.warehouse_stock_get_product_balance(uuid, uuid)
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    public.warehouse_stock_get_balances(uuid)
FROM PUBLIC, anon, authenticated, service_role;