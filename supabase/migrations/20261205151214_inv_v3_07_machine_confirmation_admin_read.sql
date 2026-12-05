-- INV-V3-07
-- Allow managers and CEO to read machine service confirmations.
-- Preserve existing driver permissions.

CREATE POLICY "Managers and CEO read machine service confirmations"
ON public.machine_service_confirmations
FOR SELECT
TO authenticated
USING (
  (SELECT public.is_ceo())
  OR (
    (SELECT public.is_manager())
    AND EXISTS (
      SELECT 1
      FROM public.stops AS s
      JOIN public.clients AS c
        ON c.id = s.client_id
      WHERE s.id = machine_service_confirmations.stop_id
        AND c.region = (SELECT public.current_user_region())
    )
  )
);