-- ============================================================
-- Warehouse Stock Control 01
-- Extend inventory movement types
-- ============================================================

ALTER TYPE public.inventory_movement_type
    ADD VALUE IF NOT EXISTS 'supplier_receipt';

ALTER TYPE public.inventory_movement_type
    ADD VALUE IF NOT EXISTS 'warehouse_opening_adjustment';