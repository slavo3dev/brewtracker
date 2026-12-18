BEGIN;

-- ============================================================
-- 1. Warehouse authorization helpers
-- ============================================================

CREATE FUNCTION public.warehouse_management_is_active_ceo()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT public.machine_management_is_active_ceo();
$$;


CREATE FUNCTION public.warehouse_management_is_regional_manager(
    p_region text
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT public.machine_management_is_regional_manager(
        p_region
    );
$$;


-- ============================================================
-- 2. Restrict authorization helper execution
-- ============================================================

REVOKE ALL ON FUNCTION
    public.warehouse_management_is_active_ceo()
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION
    public.warehouse_management_is_regional_manager(text)
FROM PUBLIC, anon, authenticated, service_role;


GRANT EXECUTE ON FUNCTION
    public.warehouse_management_is_active_ceo()
TO authenticated;

GRANT EXECUTE ON FUNCTION
    public.warehouse_management_is_regional_manager(text)
TO authenticated;


-- ============================================================
-- 3. Warehouse product assignment read policies
-- ============================================================

CREATE POLICY "Active CEO can read warehouse product assignments"
ON public.warehouse_inventory_products
FOR SELECT
TO authenticated
USING (
    (
        SELECT public.warehouse_management_is_active_ceo()
    )
);


CREATE POLICY "Managers can read regional warehouse product assignments"
ON public.warehouse_inventory_products
FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.warehouses w
        WHERE w.id = warehouse_id
          AND public.warehouse_management_is_regional_manager(
              w.region
          )
    )
);


-- ============================================================
-- 4. Warehouse audit history read policies
-- ============================================================

CREATE POLICY "Active CEO can read warehouse audit history"
ON public.warehouse_audit_history
FOR SELECT
TO authenticated
USING (
    (
        SELECT public.warehouse_management_is_active_ceo()
    )
);


CREATE POLICY "Managers can read regional warehouse audit history"
ON public.warehouse_audit_history
FOR SELECT
TO authenticated
USING (
    public.warehouse_management_is_regional_manager(
        region
    )
);


-- ============================================================
-- 5. Explicit table permissions
-- ============================================================

REVOKE ALL PRIVILEGES
ON TABLE public.warehouse_inventory_products
FROM PUBLIC, anon, authenticated, service_role;


REVOKE ALL PRIVILEGES
ON TABLE public.warehouse_audit_history
FROM PUBLIC, anon, authenticated, service_role;


GRANT SELECT
ON TABLE public.warehouse_inventory_products
TO authenticated;


GRANT SELECT
ON TABLE public.warehouse_audit_history
TO authenticated;


-- ============================================================
-- 6. Ensure RLS remains enabled
-- ============================================================

ALTER TABLE public.warehouse_inventory_products
    ENABLE ROW LEVEL SECURITY;


ALTER TABLE public.warehouse_audit_history
    ENABLE ROW LEVEL SECURITY;


COMMIT;