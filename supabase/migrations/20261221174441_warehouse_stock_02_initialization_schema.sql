-- ============================================================
-- Warehouse Stock Control 02
-- Warehouse stock initialization schema
-- ============================================================

-- ============================================================
-- 1. Initialization header
-- ============================================================

CREATE TABLE public.warehouse_stock_initializations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    warehouse_id uuid NOT NULL
        REFERENCES public.warehouses(id)
        ON DELETE RESTRICT,

    idempotency_key uuid NOT NULL,

    confirmed_by uuid NOT NULL
        REFERENCES public.users(id)
        ON DELETE RESTRICT,

    confirmed_at timestamptz NOT NULL DEFAULT now(),

    notes text,

    created_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT warehouse_stock_initializations_warehouse_unique
        UNIQUE (warehouse_id),

    CONSTRAINT warehouse_stock_initializations_idempotency_unique
        UNIQUE (idempotency_key),

    CONSTRAINT warehouse_stock_initializations_notes_valid
        CHECK (
            notes IS NULL
            OR (
                length(btrim(notes)) > 0
                AND length(notes) <= 2000
            )
        )
);

-- ============================================================
-- 2. Initialization items
-- ============================================================

CREATE TABLE public.warehouse_stock_initialization_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    initialization_id uuid NOT NULL
        REFERENCES public.warehouse_stock_initializations(id)
        ON DELETE RESTRICT,

    product_id uuid NOT NULL
        REFERENCES public.inventory_products(id)
        ON DELETE RESTRICT,

    previous_balance numeric NOT NULL,

    counted_quantity numeric NOT NULL,

    adjustment_quantity numeric
        GENERATED ALWAYS AS (
            counted_quantity - previous_balance
        ) STORED,

    base_unit_snapshot text NOT NULL,

    movement_id uuid
        REFERENCES public.inventory_movements(id)
        ON DELETE RESTRICT,

    created_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT warehouse_stock_initialization_items_product_unique
        UNIQUE (initialization_id, product_id),

    CONSTRAINT warehouse_stock_initialization_items_movement_unique
        UNIQUE (movement_id),

    CONSTRAINT warehouse_stock_initialization_items_balance_finite
        CHECK (
            previous_balance > '-Infinity'::numeric
            AND previous_balance < 'Infinity'::numeric
        ),

    CONSTRAINT warehouse_stock_initialization_items_count_valid
        CHECK (
            counted_quantity >= 0
            AND counted_quantity < 'Infinity'::numeric
        ),

    CONSTRAINT warehouse_stock_initialization_items_unit_valid
        CHECK (
            length(btrim(base_unit_snapshot)) > 0
        ),

    CONSTRAINT warehouse_stock_initialization_items_movement_valid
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
-- 3. Supporting indexes
-- ============================================================

CREATE INDEX warehouse_stock_initializations_confirmed_by_idx
    ON public.warehouse_stock_initializations(confirmed_by);

CREATE INDEX warehouse_stock_initialization_items_product_idx
    ON public.warehouse_stock_initialization_items(product_id);

-- ============================================================
-- 4. Protect confirmed records from mutation
-- ============================================================

CREATE FUNCTION
    public.warehouse_stock_prevent_initialization_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    RAISE EXCEPTION
        'Confirmed warehouse stock initialization records are immutable'
        USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER prevent_warehouse_stock_initialization_mutation
BEFORE UPDATE OR DELETE
ON public.warehouse_stock_initializations
FOR EACH ROW
EXECUTE FUNCTION
    public.warehouse_stock_prevent_initialization_mutation();

CREATE TRIGGER prevent_warehouse_stock_initialization_item_mutation
BEFORE UPDATE OR DELETE
ON public.warehouse_stock_initialization_items
FOR EACH ROW
EXECUTE FUNCTION
    public.warehouse_stock_prevent_initialization_mutation();

-- ============================================================
-- 5. Enable row-level security
-- ============================================================

ALTER TABLE public.warehouse_stock_initializations
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.warehouse_stock_initialization_items
    ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- 6. Restrict direct access
-- ============================================================

REVOKE ALL ON TABLE
    public.warehouse_stock_initializations,
    public.warehouse_stock_initialization_items
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    public.warehouse_stock_prevent_initialization_mutation()
FROM PUBLIC, anon, authenticated, service_role;