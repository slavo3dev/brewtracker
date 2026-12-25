-- ============================================================
-- Warehouse Reconciliation 08
-- Movement and history read APIs
-- ============================================================

-- ============================================================
-- 1. Paginated warehouse inventory movements
-- ============================================================

CREATE FUNCTION public.warehouse_stock_get_movements(
    p_warehouse_id uuid,
    p_product_id uuid DEFAULT NULL,
    p_movement_type public.inventory_movement_type DEFAULT NULL,
    p_date_from timestamptz DEFAULT NULL,
    p_date_to timestamptz DEFAULT NULL,
    p_page integer DEFAULT 1,
    p_page_size integer DEFAULT 20
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_location_id uuid;
    v_total_count bigint;
    v_items jsonb;
    v_offset bigint;
BEGIN
    IF NOT public.warehouse_stock_can_read(
        p_warehouse_id
    ) THEN
        RAISE EXCEPTION
            'Warehouse access denied'
            USING ERRCODE = '42501';
    END IF;

    IF p_page IS NULL
       OR p_page < 1
       OR p_page_size IS NULL
       OR p_page_size NOT BETWEEN 1 AND 100
    THEN
        RAISE EXCEPTION
            'Invalid pagination parameters'
            USING ERRCODE = '22023';
    END IF;

    IF (
        p_date_from IS NOT NULL
        AND NOT isfinite(p_date_from)
    ) OR (
        p_date_to IS NOT NULL
        AND NOT isfinite(p_date_to)
    ) OR (
        p_date_from IS NOT NULL
        AND p_date_to IS NOT NULL
        AND p_date_from >= p_date_to
    ) THEN
        RAISE EXCEPTION
            'Invalid movement date range'
            USING ERRCODE = '22023';
    END IF;

    v_offset :=
        (p_page::bigint - 1) * p_page_size;

    v_location_id :=
        public.warehouse_stock_get_location_id(
            p_warehouse_id
        );

    SELECT count(*)
    INTO v_total_count
    FROM public.inventory_movements im
    WHERE (
        im.from_location_id = v_location_id
        OR im.to_location_id = v_location_id
    )
    AND (
        p_product_id IS NULL
        OR im.product_id = p_product_id
    )
    AND (
        p_movement_type IS NULL
        OR im.movement_type = p_movement_type
    )
    AND (
        p_date_from IS NULL
        OR im.occurred_at >= p_date_from
    )
    AND (
        p_date_to IS NULL
        OR im.occurred_at < p_date_to
    );

    SELECT COALESCE(
        jsonb_agg(
            result.item
            ORDER BY
                result.occurred_at DESC,
                result.id DESC
        ),
        '[]'::jsonb
    )
    INTO v_items
    FROM (
        SELECT
            im.id,
            im.occurred_at,

            jsonb_build_object(
                'id', im.id,
                'movement_type', im.movement_type,
                'product_id', im.product_id,
                'product_name', ip.name,
                'sku', ip.sku,

                'direction',
                CASE
                    WHEN im.to_location_id = v_location_id
                    THEN 'incoming'
                    ELSE 'outgoing'
                END,

                'signed_quantity',
                CASE
                    WHEN im.to_location_id = v_location_id
                    THEN im.normalized_quantity
                    ELSE -im.normalized_quantity
                END,

                'normalized_quantity',
                    im.normalized_quantity,

                'normalized_unit',
                    im.normalized_unit,

                'entered_issue_quantity',
                    im.entered_issue_quantity,

                'entered_loose_quantity',
                    im.entered_loose_quantity,

                'base_unit_snapshot',
                    im.base_unit_snapshot,

                'issue_unit_snapshot',
                    im.issue_unit_snapshot,

                'units_per_issue_unit_snapshot',
                    im.units_per_issue_unit_snapshot,

                'package_description_snapshot',
                    im.package_description_snapshot,

                'from_location_id',
                    im.from_location_id,

                'to_location_id',
                    im.to_location_id,

                'recorded_by',
                    im.recorded_by,

                'recorded_by_name',
                    actor.full_name,

                'occurred_at',
                    im.occurred_at,

                'reconciliation_id',
                    ri.reconciliation_id,

                'adjustment_id',
                    adj.id,

                'adjustment_type',
                    adj.adjustment_type,

                'receipt_id',
                    sri.receipt_id,

                'initialization_id',
                    ini.initialization_id,

                'supplier_name',
                    sr.supplier_name,

                'delivery_reference',
                    sr.delivery_reference,

                'reason',
                    COALESCE(ri.reason, adj.reason)

            ) AS item

        FROM public.inventory_movements im

        JOIN public.inventory_products ip
            ON ip.id = im.product_id

        LEFT JOIN public.users actor
            ON actor.id = im.recorded_by

        LEFT JOIN
            public.warehouse_stock_reconciliation_items ri
            ON ri.movement_id = im.id

        LEFT JOIN
            public.warehouse_stock_adjustments adj
            ON adj.movement_id = im.id

        LEFT JOIN
            public.warehouse_supplier_receipt_items sri
            ON sri.movement_id = im.id

        LEFT JOIN
            public.warehouse_supplier_receipts sr
            ON sr.id = sri.receipt_id

        LEFT JOIN
            public.warehouse_stock_initialization_items ini
            ON ini.movement_id = im.id

        WHERE (
            im.from_location_id = v_location_id
            OR im.to_location_id = v_location_id
        )
        AND (
            p_product_id IS NULL
            OR im.product_id = p_product_id
        )
        AND (
            p_movement_type IS NULL
            OR im.movement_type = p_movement_type
        )
        AND (
            p_date_from IS NULL
            OR im.occurred_at >= p_date_from
        )
        AND (
            p_date_to IS NULL
            OR im.occurred_at < p_date_to
        )

        ORDER BY
            im.occurred_at DESC,
            im.id DESC

        LIMIT p_page_size
        OFFSET v_offset

    ) result;

    RETURN jsonb_build_object(
        'warehouse_id', p_warehouse_id,
        'page', p_page,
        'page_size', p_page_size,
        'total_count', v_total_count,
        'items', v_items
    );
END;
$function$;

-- ============================================================
-- 2. Paginated warehouse audit history
-- ============================================================

CREATE FUNCTION public.warehouse_stock_get_history(
    p_warehouse_id uuid,
    p_event_type text DEFAULT NULL,
    p_page integer DEFAULT 1,
    p_page_size integer DEFAULT 20
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_total_count bigint;
    v_items jsonb;
    v_offset bigint;
BEGIN
    IF NOT public.warehouse_stock_can_read(
        p_warehouse_id
    ) THEN
        RAISE EXCEPTION
            'Warehouse access denied'
            USING ERRCODE = '42501';
    END IF;

    IF p_page IS NULL
       OR p_page < 1
       OR p_page_size IS NULL
       OR p_page_size NOT BETWEEN 1 AND 100
    THEN
        RAISE EXCEPTION
            'Invalid pagination parameters'
            USING ERRCODE = '22023';
    END IF;

    v_offset :=
        (p_page::bigint - 1) * p_page_size;

    SELECT count(*)
    INTO v_total_count
    FROM public.warehouse_audit_history h
    WHERE h.warehouse_id = p_warehouse_id
      AND (
          p_event_type IS NULL
          OR h.event_type = p_event_type
      );

    SELECT COALESCE(
        jsonb_agg(
            result.item
            ORDER BY
                result.created_at DESC,
                result.id DESC
        ),
        '[]'::jsonb
    )
    INTO v_items
    FROM (
        SELECT
            h.id,
            h.created_at,

            to_jsonb(h) || jsonb_build_object(
                'performed_by_name',
                actor.full_name
            ) AS item

        FROM public.warehouse_audit_history h

        LEFT JOIN public.users actor
            ON actor.id = h.performed_by

        WHERE h.warehouse_id = p_warehouse_id
          AND (
              p_event_type IS NULL
              OR h.event_type = p_event_type
          )

        ORDER BY
            h.created_at DESC,
            h.id DESC

        LIMIT p_page_size
        OFFSET v_offset

    ) result;

    RETURN jsonb_build_object(
        'warehouse_id', p_warehouse_id,
        'page', p_page,
        'page_size', p_page_size,
        'total_count', v_total_count,
        'items', v_items
    );
END;
$function$;

-- ============================================================
-- 3. Reconciliation details
-- ============================================================

CREATE FUNCTION
    public.warehouse_stock_get_reconciliation_details(
        p_warehouse_id uuid,
        p_reconciliation_id uuid
    )
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_reconciliation
        public.warehouse_stock_reconciliations%ROWTYPE;

    v_actor_name text;
    v_items jsonb;
BEGIN
    IF NOT public.warehouse_stock_can_read(
        p_warehouse_id
    ) THEN
        RAISE EXCEPTION
            'Warehouse access denied'
            USING ERRCODE = '42501';
    END IF;

    SELECT r.*
    INTO v_reconciliation
    FROM public.warehouse_stock_reconciliations r
    WHERE r.id = p_reconciliation_id
      AND r.warehouse_id = p_warehouse_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'Warehouse reconciliation not found'
            USING ERRCODE = 'P0002';
    END IF;

    SELECT u.full_name
    INTO v_actor_name
    FROM public.users u
    WHERE u.id = v_reconciliation.confirmed_by;

    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'id', i.id,
                'product_id', i.product_id,
                'product_name', ip.name,
                'sku', ip.sku,
                'expected_quantity',
                    i.expected_quantity,
                'counted_quantity',
                    i.counted_quantity,
                'adjustment_quantity',
                    i.adjustment_quantity,
                'reason', i.reason,
                'base_unit_snapshot',
                    i.base_unit_snapshot,
                'movement_id', i.movement_id
            )
            ORDER BY ip.name, ip.id
        ),
        '[]'::jsonb
    )
    INTO v_items

    FROM public.warehouse_stock_reconciliation_items i

    JOIN public.inventory_products ip
        ON ip.id = i.product_id

    WHERE i.reconciliation_id =
        p_reconciliation_id;

    RETURN jsonb_build_object(
        'id', v_reconciliation.id,
        'warehouse_id',
            v_reconciliation.warehouse_id,
        'confirmed_by',
            v_reconciliation.confirmed_by,
        'confirmed_by_name', v_actor_name,
        'confirmed_at',
            v_reconciliation.confirmed_at,
        'notes', v_reconciliation.notes,
        'items', v_items
    );
END;
$function$;

-- ============================================================
-- 4. Supporting movement indexes
-- ============================================================

CREATE INDEX warehouse_stock_movements_outgoing_history_idx
ON public.inventory_movements (
    from_location_id,
    occurred_at DESC,
    id DESC
)
WHERE from_location_id IS NOT NULL;

CREATE INDEX warehouse_stock_movements_incoming_history_idx
ON public.inventory_movements (
    to_location_id,
    occurred_at DESC,
    id DESC
)
WHERE to_location_id IS NOT NULL;

-- ============================================================
-- 5. Restrict RPC permissions
-- ============================================================

REVOKE ALL ON FUNCTION
    public.warehouse_stock_get_movements(
        uuid,
        uuid,
        public.inventory_movement_type,
        timestamptz,
        timestamptz,
        integer,
        integer
    )
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    public.warehouse_stock_get_history(
        uuid, text, integer, integer
    )
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    public.warehouse_stock_get_reconciliation_details(
        uuid, uuid
    )
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
    public.warehouse_stock_get_movements(
        uuid,
        uuid,
        public.inventory_movement_type,
        timestamptz,
        timestamptz,
        integer,
        integer
    )
TO authenticated;

GRANT EXECUTE ON FUNCTION
    public.warehouse_stock_get_history(
        uuid, text, integer, integer
    )
TO authenticated;

GRANT EXECUTE ON FUNCTION
    public.warehouse_stock_get_reconciliation_details(
        uuid, uuid
    )
TO authenticated;