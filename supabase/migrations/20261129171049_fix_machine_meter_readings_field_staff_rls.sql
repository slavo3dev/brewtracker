
-- INV-V3-05
-- Allow assigned drivers and technicians to read and insert
-- machine meter readings for their assigned service stops.

DROP POLICY IF EXISTS
  "Drivers can insert assigned machine meter readings"
ON public.machine_meter_readings;

DROP POLICY IF EXISTS
  "Drivers can read assigned machine meter readings"
ON public.machine_meter_readings;

CREATE POLICY
  "Field staff can insert assigned machine meter readings"
ON public.machine_meter_readings
FOR INSERT
TO authenticated
WITH CHECK (
  public.is_field_staff()
  AND recorded_by = auth.uid()
  AND EXISTS (
    SELECT 1
    FROM public.stops s
    JOIN public.routes r
      ON r.id = s.route_id
    WHERE s.id = machine_meter_readings.service_stop_id
      AND r.driver_id = auth.uid()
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
    WHERE s.id = machine_meter_readings.service_stop_id
      AND r.driver_id = auth.uid()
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
