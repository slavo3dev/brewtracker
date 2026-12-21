BEGIN;

-- ============================================================
-- 1. Warehouse product configuration
-- ============================================================

CREATE TABLE public.warehouse_inventory_products (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    warehouse_id uuid NOT NULL
        REFERENCES public.warehouses(id)
        ON DELETE RESTRICT,

    product_id uuid NOT NULL
        REFERENCES public.inventory_products(id)
        ON DELETE RESTRICT,

    minimum_stock_level numeric NOT NULL DEFAULT 0,

    par_level numeric NOT NULL DEFAULT 0,

    display_order integer NOT NULL DEFAULT 0,

    is_active boolean NOT NULL DEFAULT true,

    created_at timestamptz NOT NULL DEFAULT now(),

    updated_at timestamptz NOT NULL DEFAULT now(),

    -- Prevent duplicate product assignments.

    CONSTRAINT warehouse_inventory_products_unique
        UNIQUE (warehouse_id, product_id),

    -- Minimum stock must be finite and nonnegative.

    CONSTRAINT warehouse_inventory_products_minimum_valid
        CHECK (
            minimum_stock_level >= 0
            AND minimum_stock_level < 'Infinity'::numeric
        ),

    -- Target stock must be finite and nonnegative.

    CONSTRAINT warehouse_inventory_products_par_valid
        CHECK (
            par_level >= 0
            AND par_level < 'Infinity'::numeric
        ),

    -- Target stock cannot be below minimum stock.

    CONSTRAINT warehouse_inventory_products_stock_levels_valid
        CHECK (
            par_level >= minimum_stock_level
        ),

    -- Display order must be nonnegative.

    CONSTRAINT warehouse_inventory_products_display_order_valid
        CHECK (
            display_order >= 0
        )
);

-- ============================================================
-- 2. Query indexes
-- ============================================================

CREATE INDEX warehouse_inventory_products_warehouse_idx
    ON public.warehouse_inventory_products (
        warehouse_id,
        is_active,
        display_order
    );

CREATE INDEX warehouse_inventory_products_product_idx
    ON public.warehouse_inventory_products (
        product_id
    );

-- ============================================================
-- 3. Enable Row Level Security
-- ============================================================

ALTER TABLE public.warehouse_inventory_products
    ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- 4. Restrict direct access
--
-- Explicit read policies and RPC permissions will be
-- introduced in the warehouse authorization migration.
-- ============================================================

REVOKE ALL PRIVILEGES
    ON TABLE public.warehouse_inventory_products
    FROM PUBLIC, anon, authenticated, service_role;

-- ============================================================
-- 5. Documentation
-- ============================================================

COMMENT ON TABLE public.warehouse_inventory_products IS
    'Warehouse-specific product configuration. Does not represent actual stock balances.';

COMMENT ON COLUMN
    public.warehouse_inventory_products.minimum_stock_level IS
    'Minimum desired stock quantity expressed in the product base unit.';

COMMENT ON COLUMN
    public.warehouse_inventory_products.par_level IS
    'Target stock quantity expressed in the product base unit.';

COMMIT;