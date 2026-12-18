BEGIN;

-- ============================================================
-- 1. Warehouse audit history
-- ============================================================

CREATE TABLE public.warehouse_audit_history (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    warehouse_id uuid NOT NULL,

    warehouse_name text NOT NULL,

    warehouse_code text NOT NULL,

    region text,

    event_type text NOT NULL,

    product_id uuid,

    product_assignment_id uuid,

    performed_by uuid,

    previous_values jsonb,

    new_values jsonb,

    reason text,

    created_at timestamptz NOT NULL DEFAULT now(),

    -- Supported warehouse management events.

    CONSTRAINT warehouse_audit_history_event_type_valid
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
                'product_removed'
            )
        ),

    -- Product events must identify the related product
    -- and warehouse product assignment.

    CONSTRAINT warehouse_audit_history_product_context_valid
        CHECK (
            (
                event_type IN (
                    'product_assigned',
                    'product_updated',
                    'product_activated',
                    'product_deactivated',
                    'product_removed'
                )
                AND product_id IS NOT NULL
                AND product_assignment_id IS NOT NULL
            )
            OR
            (
                event_type NOT IN (
                    'product_assigned',
                    'product_updated',
                    'product_activated',
                    'product_deactivated',
                    'product_removed'
                )
                AND product_id IS NULL
                AND product_assignment_id IS NULL
            )
        ),

    -- Previous values must be a JSON object when provided.

    CONSTRAINT warehouse_audit_history_previous_values_valid
        CHECK (
            previous_values IS NULL
            OR jsonb_typeof(previous_values) = 'object'
        ),

    -- New values must be a JSON object when provided.

    CONSTRAINT warehouse_audit_history_new_values_valid
        CHECK (
            new_values IS NULL
            OR jsonb_typeof(new_values) = 'object'
        ),

    -- Lifecycle operations require a reason.

    CONSTRAINT warehouse_audit_history_reason_required
        CHECK (
            event_type NOT IN (
                'warehouse_archived',
                'warehouse_restored',
                'warehouse_deleted'
            )
            OR (
                reason IS NOT NULL
                AND BTRIM(reason) <> ''
            )
        )
);

-- ============================================================
-- 2. Audit history indexes
-- ============================================================

CREATE INDEX warehouse_audit_history_warehouse_date_idx
    ON public.warehouse_audit_history (
        warehouse_id,
        created_at DESC,
        id DESC
    );

CREATE INDEX warehouse_audit_history_region_date_idx
    ON public.warehouse_audit_history (
        region,
        created_at DESC
    );

CREATE INDEX warehouse_audit_history_product_idx
    ON public.warehouse_audit_history (
        product_id
    )
    WHERE product_id IS NOT NULL;

CREATE INDEX warehouse_audit_history_performed_by_idx
    ON public.warehouse_audit_history (
        performed_by
    )
    WHERE performed_by IS NOT NULL;

CREATE INDEX warehouse_audit_history_event_type_idx
    ON public.warehouse_audit_history (
        event_type
    );

-- ============================================================
-- 3. Enable Row Level Security
-- ============================================================

ALTER TABLE public.warehouse_audit_history
    ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- 4. Restrict direct access
--
-- Read access will be introduced in the warehouse
-- authorization migration.
--
-- Audit records will be written through controlled
-- database functions.
-- ============================================================

REVOKE ALL PRIVILEGES
    ON TABLE public.warehouse_audit_history
    FROM PUBLIC, anon, authenticated, service_role;

-- ============================================================
-- 5. Protect audit history against modification
-- ============================================================

CREATE FUNCTION public.warehouse_management_prevent_audit_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    RAISE EXCEPTION
        'Warehouse audit history cannot be modified or deleted.'
        USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER warehouse_audit_history_immutable_trigger
    BEFORE UPDATE OR DELETE
    ON public.warehouse_audit_history
    FOR EACH ROW
    EXECUTE FUNCTION
        public.warehouse_management_prevent_audit_mutation();

REVOKE ALL PRIVILEGES
    ON FUNCTION
        public.warehouse_management_prevent_audit_mutation()
    FROM PUBLIC, anon, authenticated, service_role;

-- ============================================================
-- 6. Documentation
-- ============================================================

COMMENT ON TABLE public.warehouse_audit_history IS
    'Immutable audit history of warehouse lifecycle, metadata and product configuration operations.';

COMMENT ON COLUMN public.warehouse_audit_history.warehouse_id IS
    'Original warehouse identifier retained after eligible warehouse deletion.';

COMMENT ON COLUMN public.warehouse_audit_history.region IS
    'Warehouse region at the time of the audited operation.';

COMMENT ON COLUMN public.warehouse_audit_history.previous_values IS
    'Snapshot of relevant values before the audited operation.';

COMMENT ON COLUMN public.warehouse_audit_history.new_values IS
    'Snapshot of relevant values after the audited operation.';

COMMENT ON COLUMN public.warehouse_audit_history.performed_by IS
    'Original responsible user identifier retained for historical traceability.';

COMMIT;