-- ============================================================
-- Warehouse Stock Control 08
-- RLS, permissions and lifecycle integration
-- ============================================================

-- ============================================================
-- 1. Extend warehouse audit history event types
-- ============================================================

ALTER TABLE public.warehouse_audit_history
DROP CONSTRAINT warehouse_audit_history_event_type_valid;

ALTER TABLE public.warehouse_audit_history
ADD CONSTRAINT warehouse_audit_history_event_type_valid
CHECK (
    event_type IN (
        'warehouse_created',
        'warehouse_updated',
        'geofence_updated',
        'warehouse_archived',
        'warehouse_restored',
        'warehouse_deleted',
        'product_assigned',
        'product_updated',
        'product_activated',
        'product_deactivated',
        'product_removed',
        'stock_initialized',
        'supplier_receipt_recorded'
    )
);

-- ============================================================
-- 2. Record warehouse stock audit events
-- ============================================================

CREATE FUNCTION public.warehouse_stock_record_audit_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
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

    ELSE

        RAISE EXCEPTION
            'Unsupported warehouse stock audit event';

    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER warehouse_stock_initialization_audit
AFTER INSERT
ON public.warehouse_stock_initializations
FOR EACH ROW
EXECUTE FUNCTION
    public.warehouse_stock_record_audit_event();

CREATE TRIGGER warehouse_supplier_receipt_audit
AFTER INSERT
ON public.warehouse_supplier_receipts
FOR EACH ROW
EXECUTE FUNCTION
    public.warehouse_stock_record_audit_event();

REVOKE ALL ON FUNCTION
    public.warehouse_stock_record_audit_event()
FROM PUBLIC, anon, authenticated, service_role;

-- ============================================================
-- 3. Protect historical warehouse stock records
--
-- Prevent deletion of warehouses with confirmed stock history.
-- Prevent region changes after stock initialization.
-- ============================================================

CREATE FUNCTION public.warehouse_stock_protect_warehouse_history()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN

        IF EXISTS (
            SELECT 1
            FROM public.warehouse_stock_initializations i
            WHERE i.warehouse_id = OLD.id
        ) OR EXISTS (
            SELECT 1
            FROM public.warehouse_supplier_receipts r
            WHERE r.warehouse_id = OLD.id
        ) THEN
            RAISE EXCEPTION
                'Warehouses with confirmed stock history cannot be deleted'
                USING ERRCODE = '23514';
        END IF;

        RETURN OLD;

    END IF;

    IF OLD.region IS DISTINCT FROM NEW.region
       AND EXISTS (
           SELECT 1
           FROM public.warehouse_stock_initializations i
           WHERE i.warehouse_id = OLD.id
       )
    THEN
        RAISE EXCEPTION
            'The region of an initialized warehouse cannot be changed'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER warehouse_stock_protect_warehouse_history
BEFORE UPDATE OR DELETE
ON public.warehouses
FOR EACH ROW
EXECUTE FUNCTION
    public.warehouse_stock_protect_warehouse_history();

REVOKE ALL ON FUNCTION
    public.warehouse_stock_protect_warehouse_history()
FROM PUBLIC, anon, authenticated, service_role;

-- ============================================================
-- 4. Protect historical product quantities
--
-- Initialization items can exist without inventory movements
-- when the opening adjustment is zero.
--
-- Preserve base-unit semantics for those historical records.
-- ============================================================

CREATE FUNCTION public.warehouse_stock_protect_product_history()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF OLD.base_unit IS DISTINCT FROM NEW.base_unit
       AND EXISTS (
           SELECT 1
           FROM public.warehouse_stock_initialization_items i
           WHERE i.product_id = OLD.id
       )
    THEN
        RAISE EXCEPTION
            'Cannot change the base unit of a product with confirmed warehouse stock history'
            USING ERRCODE = '23514';
    END IF;

    IF OLD.allows_partial_base_unit
            IS DISTINCT FROM NEW.allows_partial_base_unit
       AND NEW.allows_partial_base_unit IS NOT TRUE
       AND EXISTS (
           SELECT 1
           FROM public.warehouse_stock_initialization_items i
           WHERE i.product_id = OLD.id
             AND (
                 i.counted_quantity <>
                     trunc(i.counted_quantity)
                 OR i.previous_balance <>
                     trunc(i.previous_balance)
             )
       )
    THEN
        RAISE EXCEPTION
            'Cannot disable partial base units for a product with fractional warehouse stock history'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER warehouse_stock_protect_product_history
BEFORE UPDATE
ON public.inventory_products
FOR EACH ROW
EXECUTE FUNCTION
    public.warehouse_stock_protect_product_history();

REVOKE ALL ON FUNCTION
    public.warehouse_stock_protect_product_history()
FROM PUBLIC, anon, authenticated, service_role;

-- ============================================================
-- 5. Warehouse stock read authorization
--
-- Active CEO:
--   Access to all warehouses.
--
-- Active manager:
--   Access only to warehouses in the manager's region.
--
-- Drivers, technicians and inactive users:
--   No access.
--
-- Archived warehouses remain readable by authorized users.
-- ============================================================

CREATE FUNCTION public.warehouse_stock_can_read(
    p_warehouse_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.warehouses w
        JOIN public.users u
            ON u.id = auth.uid()
        WHERE w.id = p_warehouse_id
          AND u.is_active = true
          AND (
              u.role = 'ceo'
              OR (
                  u.role = 'manager'
                  AND u.region IS NOT NULL
                  AND btrim(u.region) <> ''
                  AND u.region = w.region
              )
          )
    );
$$;

REVOKE ALL ON FUNCTION
    public.warehouse_stock_can_read(uuid)
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
    public.warehouse_stock_can_read(uuid)
TO authenticated;

-- ============================================================
-- 6. Row-level security
-- ============================================================

ALTER TABLE public.warehouse_stock_initializations
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.warehouse_stock_initialization_items
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.warehouse_supplier_receipts
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.warehouse_supplier_receipt_items
ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- 6.1. Initialization header SELECT policy
-- ============================================================

CREATE POLICY warehouse_stock_initializations_select
ON public.warehouse_stock_initializations
FOR SELECT
TO authenticated
USING (
    public.warehouse_stock_can_read(warehouse_id)
);

-- ============================================================
-- 6.2. Initialization items SELECT policy
-- ============================================================

CREATE POLICY warehouse_stock_initialization_items_select
ON public.warehouse_stock_initialization_items
FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.warehouse_stock_initializations i
        WHERE i.id = initialization_id
          AND public.warehouse_stock_can_read(
              i.warehouse_id
          )
    )
);

-- ============================================================
-- 6.3. Supplier receipt header SELECT policy
-- ============================================================

CREATE POLICY warehouse_supplier_receipts_select
ON public.warehouse_supplier_receipts
FOR SELECT
TO authenticated
USING (
    public.warehouse_stock_can_read(warehouse_id)
);

-- ============================================================
-- 6.4. Supplier receipt items SELECT policy
-- ============================================================

CREATE POLICY warehouse_supplier_receipt_items_select
ON public.warehouse_supplier_receipt_items
FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.warehouse_supplier_receipts r
        WHERE r.id = receipt_id
          AND public.warehouse_stock_can_read(
              r.warehouse_id
          )
    )
);

-- ============================================================
-- 7. Stock table permissions
--
-- Application roles cannot directly modify confirmed
-- initialization or supplier receipt records.
-- ============================================================

REVOKE ALL ON TABLE
    public.warehouse_stock_initializations,
    public.warehouse_stock_initialization_items,
    public.warehouse_supplier_receipts,
    public.warehouse_supplier_receipt_items
FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT ON TABLE
    public.warehouse_stock_initializations,
    public.warehouse_stock_initialization_items,
    public.warehouse_supplier_receipts,
    public.warehouse_supplier_receipt_items
TO authenticated;

-- ============================================================
-- 8. Authorized warehouse stock overview RPC
--
-- Primary data source for the warehouse Stock tab.
--
-- Includes:
--   - Initialization status
--   - Product packaging configuration
--   - Active and inactive warehouse assignments
--   - Historically unassigned products
--   - Raw ledger balances
--   - Confirmed on-hand quantities
--   - Minimum stock levels
--   - Target stock levels
--   - Suggested replenishment
--   - Stock status
-- ============================================================

CREATE FUNCTION public.warehouse_stock_get_overview(
    p_warehouse_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_warehouse public.warehouses%ROWTYPE;

    v_initialized_at timestamptz;
    v_initialized boolean;

    v_products jsonb;

BEGIN

    -- ========================================================
    -- 8.1. Authorize warehouse access
    -- ========================================================

    IF NOT public.warehouse_stock_can_read(
        p_warehouse_id
    ) THEN
        RAISE EXCEPTION
            'You are not authorized to access this warehouse'
            USING ERRCODE = '42501';
    END IF;

    -- ========================================================
    -- 8.2. Load warehouse
    -- ========================================================

    SELECT w.*
    INTO STRICT v_warehouse
    FROM public.warehouses w
    WHERE w.id = p_warehouse_id;

    -- ========================================================
    -- 8.3. Determine stock initialization status
    -- ========================================================

    SELECT i.confirmed_at
    INTO v_initialized_at
    FROM public.warehouse_stock_initializations i
    WHERE i.warehouse_id = p_warehouse_id;

    v_initialized := FOUND;

    -- ========================================================
    -- 8.4. Build warehouse product stock overview
    -- ========================================================

    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(

                -- Product identity

                'product_id', ip.id,
                'product_name', ip.name,
                'sku', ip.sku,
                'category', ip.category,

                -- Packaging configuration

                'base_unit', ip.base_unit,
                'issue_unit', ip.issue_unit,

                'units_per_issue_unit',
                    ip.units_per_issue_unit,

                'package_description',
                    ip.package_description,

                'allows_loose_units',
                    ip.allows_loose_units,

                'allows_partial_base_unit',
                    ip.allows_partial_base_unit,

                -- Product and assignment status

                'product_is_active',
                    ip.is_active,

                'assignment_id',
                    wip.id,

                'assignment_is_active',
                    COALESCE(wip.is_active, false),

                'display_order',
                    wip.display_order,

                -- Raw ledger balance

                'ledger_balance',
                    b.ledger_balance,

                -- Confirmed physical stock
                --
                -- Uninitialized warehouses return NULL,
                -- not zero.

                'on_hand_quantity',
                    CASE
                        WHEN v_initialized
                        THEN b.ledger_balance
                        ELSE NULL
                    END,

                -- Warehouse stock configuration

                'minimum_stock_level',
                    wip.minimum_stock_level,

                'par_level',
                    wip.par_level,

                -- Suggested replenishment
                --
                -- Only applicable to initialized warehouses
                -- and actively assigned catalog products.

                'suggested_replenishment',
                    CASE
                        WHEN v_initialized
                         AND wip.is_active = true
                         AND ip.is_active = true
                        THEN greatest(
                            wip.par_level - b.ledger_balance,
                            0
                        )
                        ELSE NULL
                    END,

                -- Stock status

                'stock_status',
                    CASE
                        WHEN NOT v_initialized
                            THEN 'not_initialized'

                        WHEN b.ledger_balance <= 0
                            THEN 'out_of_stock'

                        WHEN wip.minimum_stock_level
                             IS NOT NULL
                         AND b.ledger_balance <=
                             wip.minimum_stock_level
                            THEN 'low_stock'

                        ELSE 'in_stock'
                    END
            )

            ORDER BY
                wip.display_order NULLS LAST,
                ip.name,
                ip.id
        ),
        '[]'::jsonb
    )
    INTO v_products

    FROM public.warehouse_stock_get_balances(
        p_warehouse_id
    ) b

    JOIN public.inventory_products ip
        ON ip.id = b.product_id

    LEFT JOIN public.warehouse_inventory_products wip
        ON wip.warehouse_id = p_warehouse_id
       AND wip.product_id = ip.id;

    -- ========================================================
    -- 8.5. Return warehouse stock overview
    -- ========================================================

    RETURN jsonb_build_object(
        'warehouse_id', v_warehouse.id,
        'warehouse_name', v_warehouse.name,
        'warehouse_status', v_warehouse.status,
        'is_initialized', v_initialized,
        'initialized_at', v_initialized_at,
        'products', v_products
    );

END;
$$;

REVOKE ALL ON FUNCTION
    public.warehouse_stock_get_overview(uuid)
FROM PUBLIC, anon, authenticated, service_role;

-- ============================================================
-- 9. Final RPC permission cutover
--
-- Only authenticated users may execute public stock RPCs.
-- Each RPC performs its own role and region authorization.
--
-- Internal helper functions remain inaccessible.
-- ============================================================

-- Warehouse stock overview

GRANT EXECUTE ON FUNCTION
    public.warehouse_stock_get_overview(uuid)
TO authenticated;

-- Opening stock initialization preview

GRANT EXECUTE ON FUNCTION
    public.warehouse_stock_get_initialization_preview(uuid)
TO authenticated;

-- Confirm opening stock initialization

GRANT EXECUTE ON FUNCTION
    public.warehouse_stock_initialize(
        uuid,
        uuid,
        text,
        jsonb,
        text
    )
TO authenticated;

-- Record supplier receipt

GRANT EXECUTE ON FUNCTION
    public.warehouse_stock_record_supplier_receipt(
        uuid,
        uuid,
        text,
        timestamptz,
        jsonb,
        text,
        text
    )
TO authenticated;

-- ============================================================
-- 10. Remove temporary rollout protection
--
-- All stock-writing RPCs, permanent movement guards,
-- authorization rules and historical record protections
-- are now installed.
--
-- The permanent inventory movement guard remains enabled.
-- ============================================================

DROP TRIGGER warehouse_stock_pending_rollout_guard
ON public.inventory_movements;

DROP FUNCTION
    public.warehouse_stock_guard_pending_rollout();

-- ============================================================
-- End of Warehouse Stock Control 08
-- ============================================================