-- INV-V3-05
-- Allow field staff to read machine history across driver assignments.
-- Keep INSERT authorization restricted to the submitted service stop.

DROP POLICY IF EXISTS
  "Field staff can read assigned machine meter readings"
ON public.machine_meter_readings;

CREATE POLICY
  "Field staff can read assigned machine meter readings"
ON public.machine_meter_readings
FOR SELECT
TO authenticated
USING (
  public.is_field_staff()
  AND EXISTS (
    SELECT 1
    FROM public.stops s
    JOIN public.routes r
      ON r.id = s.route_id
    WHERE r.driver_id = (SELECT auth.uid())
      AND (
        s.machine_id = machine_meter_readings.machine_id
        OR EXISTS (
          SELECT 1
          FROM public.stop_machines sm
          WHERE sm.stop_id = s.id
            AND sm.machine_id = machine_meter_readings.machine_id
        )
      )
  )
);

-- Ensure the validation trigger can inspect complete history,
-- independently of the current employee's RLS visibility.

ALTER FUNCTION public.validate_machine_meter_reading()
  SECURITY DEFINER;

ALTER FUNCTION public.validate_machine_meter_reading()
  SET search_path = '';

-- Trigger functions should not be directly executable by API roles.
REVOKE ALL ON FUNCTION public.validate_machine_meter_reading()
FROM PUBLIC, anon, authenticated;

-- Retain the trusted function owner.
ALTER FUNCTION public.validate_machine_meter_reading()
OWNER TO postgres;