-- ============================================================
-- Warehouse Management 10
-- Fix scheduled-stop clock-in geofence validation
-- ============================================================

CREATE OR REPLACE FUNCTION
    public.warehouse_management_guard_time_entry()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NEW.warehouse_id IS NULL THEN
        RETURN NEW;
    END IF;

    IF TG_OP = 'INSERT' THEN
        PERFORM public.warehouse_management_assert_operational(
            NEW.warehouse_id,
            NEW.stop_id IS NULL
                AND NOT NEW.is_geofence_override
        );

    ELSIF NEW.warehouse_id IS DISTINCT FROM OLD.warehouse_id
       OR (
           OLD.clock_out_at IS NOT NULL
           AND NEW.clock_out_at IS NULL
       )
    THEN
        PERFORM public.warehouse_management_assert_operational(
            NEW.warehouse_id,
            NEW.stop_id IS NULL
                AND NOT NEW.is_geofence_override
        );
    END IF;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION
    public.warehouse_management_guard_time_entry()
FROM PUBLIC, anon, authenticated, service_role;