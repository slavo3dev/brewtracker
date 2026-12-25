-- ============================================================
-- Warehouse Reconciliation 02
-- Physical reconciliation and manual adjustment schema
-- ============================================================

-- ============================================================
-- 1. Reconciliation header
-- ============================================================

CREATE TABLE public.warehouse_stock_reconciliations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    warehouse_id uuid NOT NULL
        REFERENCES public.warehouses(id)
        ON DELETE RESTRICT,

    idempotency_key uuid NOT NULL UNIQUE,

    confirmed_by uuid NOT NULL
        REFERENCES public.users(id)
        ON DELETE RESTRICT,

    confirmed_at timestamptz NOT NULL DEFAULT now(),

    notes text,

    created_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT warehouse_stock_reconciliations_notes_valid
        CHECK (
            notes IS NULL
            OR (
                length(btrim(notes)) > 0
                AND length(notes) <= 2000
            )
        ),

    CONSTRAINT warehouse_stock_reconciliations_time_valid
        CHECK (
            isfinite(confirmed_at)
            AND isfinite(created_at)
        )
);

-- ============================================================
-- 2. Reconciliation items
-- ============================================================

CREATE TABLE public.warehouse_stock_reconciliation_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    reconciliation_id uuid NOT NULL
        REFERENCES public.warehouse_stock_reconciliations(id)
        ON DELETE RESTRICT,

    product_id uuid NOT NULL
        REFERENCES public.inventory_products(id)
        ON DELETE RESTRICT,

    expected_quantity numeric NOT NULL,

    counted_quantity numeric NOT NULL,

    adjustment_quantity numeric
        GENERATED ALWAYS AS (
            counted_quantity - expected_quantity
        ) STORED,

    reason text,

    base_unit_snapshot text NOT NULL,

    movement_id uuid
        REFERENCES public.inventory_movements(id)
        ON DELETE RESTRICT,

    created_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT warehouse_reconciliation_items_product_unique
        UNIQUE (reconciliation_id, product_id),

    CONSTRAINT warehouse_reconciliation_items_movement_unique
        UNIQUE (movement_id),

    CONSTRAINT warehouse_reconciliation_items_expected_valid
        CHECK (
            expected_quantity >= 0
            AND expected_quantity < 'Infinity'::numeric
        ),

    CONSTRAINT warehouse_reconciliation_items_count_valid
        CHECK (
            counted_quantity >= 0
            AND counted_quantity < 1000000000
            AND counted_quantity = round(counted_quantity, 3)
        ),

    CONSTRAINT warehouse_reconciliation_items_unit_valid
        CHECK (
            length(btrim(base_unit_snapshot)) > 0
        ),

    CONSTRAINT warehouse_reconciliation_items_reason_valid
        CHECK (
            (
                adjustment_quantity = 0
                AND (
                    reason IS NULL
                    OR (
                        length(btrim(reason)) > 0
                        AND length(reason) <= 2000
                    )
                )
            )
            OR
            (
                adjustment_quantity <> 0
                AND reason IS NOT NULL
                AND length(btrim(reason)) > 0
                AND length(reason) <= 2000
            )
        ),

    CONSTRAINT warehouse_reconciliation_items_movement_valid
        CHECK (
            (
                adjustment_quantity = 0
                AND movement_id IS NULL
            )
            OR
            (
                adjustment_quantity <> 0
                AND movement_id IS NOT NULL
            )
        )
);

-- ============================================================
-- 3. Manual adjustments and write-offs
-- ============================================================

CREATE TABLE public.warehouse_stock_adjustments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    warehouse_id uuid NOT NULL
        REFERENCES public.warehouses(id)
        ON DELETE RESTRICT,

    product_id uuid NOT NULL
        REFERENCES public.inventory_products(id)
        ON DELETE RESTRICT,

    idempotency_key uuid NOT NULL UNIQUE,

    adjustment_type text NOT NULL,

    previous_balance numeric NOT NULL,

    adjustment_quantity numeric NOT NULL,

    resulting_balance numeric
        GENERATED ALWAYS AS (
            previous_balance + adjustment_quantity
        ) STORED,

    reason text NOT NULL,

    base_unit_snapshot text NOT NULL,

    recorded_by uuid NOT NULL
        REFERENCES public.users(id)
        ON DELETE RESTRICT,

    recorded_at timestamptz NOT NULL DEFAULT now(),

    movement_id uuid NOT NULL UNIQUE
        REFERENCES public.inventory_movements(id)
        ON DELETE RESTRICT,

    created_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT warehouse_stock_adjustments_type_valid
        CHECK (
            adjustment_type IN (
                'positive_adjustment',
                'negative_adjustment',
                'write_off'
            )
        ),

    CONSTRAINT warehouse_stock_adjustments_balance_valid
        CHECK (
            previous_balance >= 0
            AND previous_balance < 'Infinity'::numeric
        ),

    CONSTRAINT warehouse_stock_adjustments_quantity_valid
        CHECK (
            adjustment_quantity > -1000000000
            AND adjustment_quantity < 1000000000
            AND adjustment_quantity <> 0
            AND adjustment_quantity = round(adjustment_quantity, 3)
        ),

    CONSTRAINT warehouse_stock_adjustments_direction_valid
        CHECK (
            (
                adjustment_type = 'positive_adjustment'
                AND adjustment_quantity > 0
            )
            OR
            (
                adjustment_type IN (
                    'negative_adjustment',
                    'write_off'
                )
                AND adjustment_quantity < 0
            )
        ),

    CONSTRAINT warehouse_stock_adjustments_result_valid
        CHECK (
            resulting_balance >= 0
            AND resulting_balance < 'Infinity'::numeric
        ),

    CONSTRAINT warehouse_stock_adjustments_reason_valid
        CHECK (
            length(btrim(reason)) > 0
            AND length(reason) <= 2000
        ),

    CONSTRAINT warehouse_stock_adjustments_unit_valid
        CHECK (
            length(btrim(base_unit_snapshot)) > 0
        ),

    CONSTRAINT warehouse_stock_adjustments_time_valid
        CHECK (
            isfinite(recorded_at)
            AND isfinite(created_at)
        )
);

-- ============================================================
-- 4. Supporting indexes
-- ============================================================

CREATE INDEX warehouse_stock_reconciliations_history_idx
    ON public.warehouse_stock_reconciliations(
        warehouse_id,
        confirmed_at DESC,
        id DESC
    );

CREATE INDEX warehouse_stock_reconciliations_actor_idx
    ON public.warehouse_stock_reconciliations(
        confirmed_by
    );

CREATE INDEX warehouse_reconciliation_items_product_idx
    ON public.warehouse_stock_reconciliation_items(
        product_id
    );

CREATE INDEX warehouse_stock_adjustments_history_idx
    ON public.warehouse_stock_adjustments(
        warehouse_id,
        recorded_at DESC,
        id DESC
    );

CREATE INDEX warehouse_stock_adjustments_product_idx
    ON public.warehouse_stock_adjustments(
        product_id
    );

CREATE INDEX warehouse_stock_adjustments_actor_idx
    ON public.warehouse_stock_adjustments(
        recorded_by
    );

-- ============================================================
-- 5. Protect confirmed records from mutation
-- ============================================================

CREATE FUNCTION
    public.warehouse_stock_prevent_reconciliation_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    RAISE EXCEPTION
        'Confirmed warehouse reconciliation and adjustment records are immutable'
        USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER prevent_warehouse_reconciliation_mutation
BEFORE UPDATE OR DELETE
ON public.warehouse_stock_reconciliations
FOR EACH ROW
EXECUTE FUNCTION
    public.warehouse_stock_prevent_reconciliation_mutation();

CREATE TRIGGER prevent_warehouse_reconciliation_item_mutation
BEFORE UPDATE OR DELETE
ON public.warehouse_stock_reconciliation_items
FOR EACH ROW
EXECUTE FUNCTION
    public.warehouse_stock_prevent_reconciliation_mutation();

CREATE TRIGGER prevent_warehouse_stock_adjustment_mutation
BEFORE UPDATE OR DELETE
ON public.warehouse_stock_adjustments
FOR EACH ROW
EXECUTE FUNCTION
    public.warehouse_stock_prevent_reconciliation_mutation();

-- ============================================================
-- 6. Enable row-level security
-- ============================================================

ALTER TABLE public.warehouse_stock_reconciliations
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.warehouse_stock_reconciliation_items
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.warehouse_stock_adjustments
    ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- 7. Restrict direct access
-- ============================================================

REVOKE ALL ON TABLE
    public.warehouse_stock_reconciliations,
    public.warehouse_stock_reconciliation_items,
    public.warehouse_stock_adjustments
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    public.warehouse_stock_prevent_reconciliation_mutation()
FROM PUBLIC, anon, authenticated, service_role;