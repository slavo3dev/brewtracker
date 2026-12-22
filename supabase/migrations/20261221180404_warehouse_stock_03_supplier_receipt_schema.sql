-- ============================================================
-- Warehouse Stock Control 03
-- Supplier receipt schema
-- ============================================================

-- ============================================================
-- 1. Supplier receipt header
-- ============================================================

CREATE TABLE public.warehouse_supplier_receipts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    warehouse_id uuid NOT NULL
        REFERENCES public.warehouses(id)
        ON DELETE RESTRICT,

    idempotency_key uuid NOT NULL,

    supplier_name text NOT NULL,

    delivery_reference text,

    received_at timestamptz NOT NULL,

    recorded_by uuid NOT NULL
        REFERENCES public.users(id)
        ON DELETE RESTRICT,

    notes text,

    created_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT warehouse_supplier_receipts_idempotency_unique
        UNIQUE (idempotency_key),

    CONSTRAINT warehouse_supplier_receipts_supplier_valid
        CHECK (
            length(btrim(supplier_name)) > 0
            AND length(supplier_name) <= 200
        ),

    CONSTRAINT warehouse_supplier_receipts_reference_valid
        CHECK (
            delivery_reference IS NULL
            OR (
                length(btrim(delivery_reference)) > 0
                AND length(delivery_reference) <= 200
            )
        ),

    CONSTRAINT warehouse_supplier_receipts_notes_valid
        CHECK (
            notes IS NULL
            OR (
                length(btrim(notes)) > 0
                AND length(notes) <= 2000
            )
        ),

    CONSTRAINT warehouse_supplier_receipts_received_at_valid
        CHECK (
            isfinite(received_at)
            AND received_at <= created_at
        )
);

-- ============================================================
-- 2. Supplier receipt items
-- ============================================================

CREATE TABLE public.warehouse_supplier_receipt_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    receipt_id uuid NOT NULL
        REFERENCES public.warehouse_supplier_receipts(id)
        ON DELETE RESTRICT,

    product_id uuid NOT NULL
        REFERENCES public.inventory_products(id)
        ON DELETE RESTRICT,

    entered_issue_quantity numeric NOT NULL DEFAULT 0,

    entered_loose_quantity numeric NOT NULL DEFAULT 0,

    units_per_issue_unit_snapshot numeric NOT NULL,

    base_unit_snapshot text NOT NULL,

    issue_unit_snapshot text NOT NULL,

    package_description_snapshot text,

    normalized_quantity numeric
        GENERATED ALWAYS AS (
            entered_issue_quantity
            * units_per_issue_unit_snapshot
            + entered_loose_quantity
        ) STORED,

    movement_id uuid NOT NULL
        REFERENCES public.inventory_movements(id)
        ON DELETE RESTRICT,

    created_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT warehouse_supplier_receipt_items_product_unique
        UNIQUE (receipt_id, product_id),

    CONSTRAINT warehouse_supplier_receipt_items_movement_unique
        UNIQUE (movement_id),

    CONSTRAINT warehouse_supplier_receipt_items_issue_valid
        CHECK (
            entered_issue_quantity >= 0
            AND entered_issue_quantity < 'Infinity'::numeric
        ),

    CONSTRAINT warehouse_supplier_receipt_items_loose_valid
        CHECK (
            entered_loose_quantity >= 0
            AND entered_loose_quantity < 'Infinity'::numeric
        ),

    CONSTRAINT warehouse_supplier_receipt_items_conversion_valid
        CHECK (
            units_per_issue_unit_snapshot > 0
            AND units_per_issue_unit_snapshot < 'Infinity'::numeric
        ),

    CONSTRAINT warehouse_supplier_receipt_items_quantity_valid
        CHECK (
            normalized_quantity > 0
            AND normalized_quantity < 'Infinity'::numeric
        ),

    CONSTRAINT warehouse_supplier_receipt_items_base_unit_valid
        CHECK (
            length(btrim(base_unit_snapshot)) > 0
        ),

    CONSTRAINT warehouse_supplier_receipt_items_issue_unit_valid
        CHECK (
            length(btrim(issue_unit_snapshot)) > 0
        ),

    CONSTRAINT warehouse_supplier_receipt_items_package_valid
        CHECK (
            package_description_snapshot IS NULL
            OR length(btrim(package_description_snapshot)) > 0
        )
);

-- ============================================================
-- 3. Supporting indexes
-- ============================================================

CREATE INDEX warehouse_supplier_receipts_warehouse_date_idx
    ON public.warehouse_supplier_receipts(
        warehouse_id,
        received_at DESC,
        id
    );

CREATE INDEX warehouse_supplier_receipts_recorded_by_idx
    ON public.warehouse_supplier_receipts(recorded_by);

CREATE INDEX warehouse_supplier_receipt_items_product_idx
    ON public.warehouse_supplier_receipt_items(product_id);

-- ============================================================
-- 4. Protect confirmed supplier receipts from mutation
-- ============================================================

CREATE FUNCTION
    public.warehouse_stock_prevent_supplier_receipt_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    RAISE EXCEPTION
        'Confirmed warehouse supplier receipts are immutable'
        USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER prevent_warehouse_supplier_receipt_mutation
BEFORE UPDATE OR DELETE
ON public.warehouse_supplier_receipts
FOR EACH ROW
EXECUTE FUNCTION
    public.warehouse_stock_prevent_supplier_receipt_mutation();

CREATE TRIGGER prevent_warehouse_supplier_receipt_item_mutation
BEFORE UPDATE OR DELETE
ON public.warehouse_supplier_receipt_items
FOR EACH ROW
EXECUTE FUNCTION
    public.warehouse_stock_prevent_supplier_receipt_mutation();

-- ============================================================
-- 5. Enable row-level security
-- ============================================================

ALTER TABLE public.warehouse_supplier_receipts
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.warehouse_supplier_receipt_items
    ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- 6. Restrict direct access
-- ============================================================

REVOKE ALL ON TABLE
    public.warehouse_supplier_receipts,
    public.warehouse_supplier_receipt_items
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    public.warehouse_stock_prevent_supplier_receipt_mutation()
FROM PUBLIC, anon, authenticated, service_role;