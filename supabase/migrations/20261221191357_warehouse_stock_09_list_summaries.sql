CREATE OR REPLACE FUNCTION public.warehouse_stock_get_summaries(
  p_warehouse_ids uuid[]
)
RETURNS TABLE (
  warehouse_id uuid,
  is_initialized boolean,
  active_product_count bigint,
  in_stock_count bigint,
  low_stock_count bigint,
  out_of_stock_count bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- Validate the requested collection.

  IF p_warehouse_ids IS NULL THEN
    RAISE EXCEPTION
      'Warehouse identifiers are required.'
      USING ERRCODE = '22023';
  END IF;

  IF cardinality(p_warehouse_ids) = 0 THEN
    RETURN;
  END IF;

  IF cardinality(p_warehouse_ids) > 100 THEN
    RAISE EXCEPTION
      'Too many warehouses requested.'
      USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM unnest(p_warehouse_ids) AS requested(id)
    WHERE requested.id IS NULL
  ) THEN
    RAISE EXCEPTION
      'Invalid warehouse identifier.'
      USING ERRCODE = '22023';
  END IF;

  -- Reject the entire request if any warehouse
  -- is outside the current user's permissions.

  IF EXISTS (
    SELECT 1
    FROM unnest(p_warehouse_ids) AS requested(id)
    WHERE NOT public.warehouse_stock_can_read(
      requested.id
    )
  ) THEN
    RAISE EXCEPTION
      'You do not have permission to access one or more warehouses.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  WITH requested_warehouses AS (
    SELECT DISTINCT requested.id
    FROM unnest(p_warehouse_ids) AS requested(id)
  ),

  warehouse_state AS (
    SELECT
      w.id,
      EXISTS (
        SELECT 1
        FROM public.warehouse_stock_initializations AS i
        WHERE i.warehouse_id = w.id
      ) AS initialized

    FROM public.warehouses AS w

    INNER JOIN requested_warehouses AS requested
      ON requested.id = w.id
  )

  SELECT
    ws.id AS warehouse_id,

    ws.initialized AS is_initialized,

    stats.active_count AS active_product_count,

    CASE
      WHEN ws.initialized
      THEN stats.in_count
      ELSE NULL::bigint
    END AS in_stock_count,

    CASE
      WHEN ws.initialized
      THEN stats.low_count
      ELSE NULL::bigint
    END AS low_stock_count,

    CASE
      WHEN ws.initialized
      THEN stats.out_count
      ELSE NULL::bigint
    END AS out_of_stock_count

  FROM warehouse_state AS ws

  CROSS JOIN LATERAL (
    SELECT
      count(*) AS active_count,

      count(*) FILTER (
        WHERE b.ledger_balance > 0
          AND b.ledger_balance >
            assignment.minimum_stock_level
      ) AS in_count,

      count(*) FILTER (
        WHERE b.ledger_balance > 0
          AND b.ledger_balance <=
            assignment.minimum_stock_level
      ) AS low_count,

      count(*) FILTER (
        WHERE b.ledger_balance <= 0
      ) AS out_count

    FROM public.warehouse_stock_get_balances(
      ws.id
    ) AS b

    INNER JOIN public.warehouse_inventory_products
      AS assignment
      ON assignment.warehouse_id = ws.id
      AND assignment.product_id = b.product_id
      AND assignment.is_active = true

    INNER JOIN public.inventory_products AS product
      ON product.id = b.product_id
      AND product.is_active = true

  ) AS stats

  ORDER BY ws.id;

END;
$$;


REVOKE ALL
ON FUNCTION public.warehouse_stock_get_summaries(uuid[])
FROM PUBLIC, anon, authenticated, service_role;


GRANT EXECUTE
ON FUNCTION public.warehouse_stock_get_summaries(uuid[])
TO authenticated;