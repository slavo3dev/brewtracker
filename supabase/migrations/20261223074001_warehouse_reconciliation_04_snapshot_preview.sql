-- ============================================================
-- Warehouse Reconciliation 04
-- Reconciliation snapshot and preview
-- ============================================================

-- ============================================================
-- 1. Build reconciliation snapshot
-- ============================================================

CREATE FUNCTION public.warehouse_stock_reconciliation_snapshot(
    p_warehouse_id uuid
)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
    SELECT jsonb_build_object(
        'warehouse_id', p_warehouse_id,

        'initialization_id',
        (
            SELECT i.id
            FROM public.warehouse_stock_initializations i
            WHERE i.warehouse_id = p_warehouse_id
        ),

        'stock_snapshot',
        public.warehouse_stock_initialization_snapshot(
            p_warehouse_id
        ),

        'reconciliation_count',
        (
            SELECT count(*)
            FROM public.warehouse_stock_reconciliations r
            WHERE r.warehouse_id = p_warehouse_id
        )
    );
$$;

-- ============================================================
-- 2. Get reconciliation preview
-- ============================================================

CREATE FUNCTION public.warehouse_stock_get_reconciliation_preview(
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
    v_products jsonb;

    v_initialized_at timestamptz;
BEGIN
    -- ========================================================
    -- Validate input
    -- ========================================================

    IF p_warehouse_id IS NULL THEN
        RAISE EXCEPTION
            'Warehouse is required'
            USING ERRCODE = '22023';
    END IF;

    -- ========================================================
    -- Lock warehouse against concurrent stock writers
    -- ========================================================

    SELECT w.*
    INTO v_warehouse
    FROM public.warehouses w
    WHERE w.id = p_warehouse_id
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'Warehouse not found'
            USING ERRCODE = 'P0002';
    END IF;

    -- ========================================================
    -- Authorize current employee
    -- ========================================================

    PERFORM public.warehouse_management_authorize(
        v_warehouse.region
    );

    -- ========================================================
    -- Validate warehouse lifecycle
    -- ========================================================

    IF v_warehouse.status <> 'active' THEN
        RAISE EXCEPTION
            'Only active warehouses can be reconciled'
            USING ERRCODE = '23514';
    END IF;

    SELECT i.confirmed_at
    INTO v_initialized_at
    FROM public.warehouse_stock_initializations i
    WHERE i.warehouse_id = p_warehouse_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'Warehouse stock initialization is required before reconciliation'
            USING ERRCODE = '23514';
    END IF;

    -- ========================================================
    -- Capture expected stock snapshot
    -- ========================================================

    v_snapshot :=
        public.warehouse_stock_reconciliation_snapshot(
            p_warehouse_id
        );

    v_products :=
        v_snapshot->'stock_snapshot'->'products';

    IF jsonb_array_length(v_products) = 0 THEN
        RAISE EXCEPTION
            'Warehouse has no accountable products to reconcile'
            USING ERRCODE = '23514';
    END IF;

    -- ========================================================
    -- Reject invalid existing stock balances
    -- ========================================================

    IF EXISTS (
        SELECT 1
        FROM jsonb_array_elements(v_products) AS item(value)
        WHERE
            (item.value->>'ledger_balance')::numeric < 0
            OR
            (item.value->>'ledger_balance')::numeric
                >= 'Infinity'::numeric
    ) THEN
        RAISE EXCEPTION
            'Warehouse contains invalid stock balances. Resolve the inventory discrepancy before reconciliation.'
            USING ERRCODE = '23514';
    END IF;

    -- ========================================================
    -- Return preview
    -- ========================================================

    RETURN jsonb_build_object(
        'warehouse_id', p_warehouse_id,
        'warehouse_name', v_warehouse.name,
        'initialized_at', v_initialized_at,
        'snapshot_token', md5(v_snapshot::text),
        'products', v_products
    );
END;
$$;

-- ============================================================
-- 3. Restrict function permissions
-- ============================================================

REVOKE ALL ON FUNCTION
    public.warehouse_stock_reconciliation_snapshot(uuid)
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    public.warehouse_stock_get_reconciliation_preview(uuid)
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
    public.warehouse_stock_get_reconciliation_preview(uuid)
TO authenticated;