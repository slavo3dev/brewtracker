-- Driver custody overview, independent of the selected warehouse.
-- Read-only: use the same checkpoint boundary as driver reconciliation.

BEGIN;

CREATE FUNCTION public.driver_inventory_get_stock_overview(p_driver_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor_role public.app_role;
    v_actor_region text;
    v_driver_region text;
    v_location_id uuid;
    v_as_of timestamptz := statement_timestamp();
    v_products jsonb;
BEGIN
    SELECT u.role, u.region
      INTO v_actor_role, v_actor_region
      FROM public.users u
     WHERE u.id = auth.uid() AND u.is_active = true;

    IF v_actor_role IS NULL OR v_actor_role NOT IN ('manager', 'ceo') THEN
        RAISE EXCEPTION 'Driver inventory access denied' USING ERRCODE = '42501';
    END IF;

    SELECT u.region
      INTO v_driver_region
      FROM public.users u
     WHERE u.id = p_driver_id AND u.role = 'driver' AND u.is_active = true;

    IF NOT FOUND OR (
        v_actor_role = 'manager' AND (
            v_actor_region IS NULL OR btrim(v_actor_region) = ''
            OR v_actor_region IS DISTINCT FROM v_driver_region
        )
    ) THEN
        RAISE EXCEPTION 'Driver inventory access denied' USING ERRCODE = '42501';
    END IF;

    SELECT il.id INTO v_location_id
      FROM public.inventory_locations il
     WHERE il.driver_id = p_driver_id AND il.location_type = 'driver';

    IF v_location_id IS NULL THEN
        RAISE EXCEPTION 'Driver inventory location is not configured'
            USING ERRCODE = 'P0002';
    END IF;

    WITH latest_counts AS (
        SELECT DISTINCT ON (i.product_id)
            i.product_id, i.physical_quantity, i.normalized_unit,
            r.counted_at
        FROM public.inventory_reconciliations r
        JOIN public.inventory_reconciliation_items i ON i.reconciliation_id = r.id
        WHERE r.inventory_location_id = v_location_id
          AND r.driver_id = p_driver_id
          AND r.status = 'confirmed'
          AND r.counted_at <= v_as_of
        ORDER BY i.product_id, r.counted_at DESC, r.id DESC
    ),
    -- Both branches use the existing location/time indexes.
    signed_movements AS (
        SELECT m.product_id, m.normalized_unit, m.occurred_at,
               m.normalized_quantity AS delta
        FROM public.inventory_movements m
        WHERE m.to_location_id = v_location_id AND m.occurred_at <= v_as_of
        UNION ALL
        SELECT m.product_id, m.normalized_unit, m.occurred_at,
               -m.normalized_quantity AS delta
        FROM public.inventory_movements m
        WHERE m.from_location_id = v_location_id AND m.occurred_at <= v_as_of
    ),
    movement_totals AS (
        SELECT m.product_id,
               SUM(m.delta) AS recorded_net,
               COALESCE(SUM(m.delta) FILTER (
                   WHERE m.occurred_at > c.counted_at
               ), 0) AS since_count,
               bool_or(m.normalized_unit IS DISTINCT FROM p.base_unit) AS net_unit_mismatch,
               bool_or(m.normalized_unit IS DISTINCT FROM p.base_unit) FILTER (
                   WHERE c.counted_at IS NULL OR m.occurred_at > c.counted_at
               ) AS unit_mismatch
        FROM signed_movements m
        JOIN public.inventory_products p ON p.id = m.product_id
        LEFT JOIN latest_counts c ON c.product_id = m.product_id
        GROUP BY m.product_id
    ),
    tracked AS (
        SELECT product_id FROM latest_counts
        UNION
        SELECT product_id FROM movement_totals
    ),
    balances AS (
        SELECT p.id AS product_id, p.sku, p.name AS product_name,
               p.base_unit, p.is_active,
               c.counted_at AS baseline_at,
               c.physical_quantity AS baseline_quantity,
               COALESCE(m.recorded_net, 0) AS recorded_net,
               COALESCE(m.since_count, 0) AS since_count,
               COALESCE(m.net_unit_mismatch, false) AS net_unit_mismatch,
               COALESCE(m.unit_mismatch, false) OR (
                   c.counted_at IS NOT NULL
                   AND c.normalized_unit IS DISTINCT FROM p.base_unit
               ) AS unit_mismatch
        FROM tracked t
        JOIN public.inventory_products p ON p.id = t.product_id
        LEFT JOIN latest_counts c ON c.product_id = p.id
        LEFT JOIN movement_totals m ON m.product_id = p.id
    )
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'productId', b.product_id,
        'sku', b.sku,
        'productName', b.product_name,
        'baseUnit', b.base_unit,
        'isActive', b.is_active,
        'baselineAt', b.baseline_at,
        'baselineQuantity', CASE WHEN b.unit_mismatch THEN NULL ELSE b.baseline_quantity END,
        'recordedNetQuantity', CASE WHEN b.net_unit_mismatch THEN NULL ELSE b.recorded_net END,
        'expectedQuantity', CASE
            WHEN b.unit_mismatch OR b.baseline_at IS NULL THEN NULL
            ELSE b.baseline_quantity + b.since_count
        END,
        'unitMismatch', b.unit_mismatch
    ) ORDER BY b.product_name, b.product_id), '[]'::jsonb)
    INTO v_products
    FROM balances b;

    RETURN jsonb_build_object(
        'driverId', p_driver_id,
        'asOf', v_as_of,
        'products', v_products
    );
END;
$$;

REVOKE ALL ON FUNCTION public.driver_inventory_get_stock_overview(uuid)
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.driver_inventory_get_stock_overview(uuid)
    TO authenticated;

COMMENT ON FUNCTION public.driver_inventory_get_stock_overview(uuid) IS
    'Read-only driver stock snapshot for managers in the driver region or CEO; expected stock requires confirmed physical baseline.';

COMMIT;
