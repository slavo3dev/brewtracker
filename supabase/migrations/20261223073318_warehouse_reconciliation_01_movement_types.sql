-- ============================================================
-- Warehouse Reconciliation 01
-- Extend inventory movement types
-- ============================================================

ALTER TYPE public.inventory_movement_type
    ADD VALUE IF NOT EXISTS
        'warehouse_reconciliation_adjustment';

ALTER TYPE public.inventory_movement_type
    ADD VALUE IF NOT EXISTS
        'warehouse_manual_adjustment';

ALTER TYPE public.inventory_movement_type
    ADD VALUE IF NOT EXISTS
        'warehouse_write_off';