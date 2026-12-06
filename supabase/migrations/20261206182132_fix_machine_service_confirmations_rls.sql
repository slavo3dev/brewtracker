-- INV-V3-07: Restrict ownership-based confirmation access
-- to drivers and technicians only.
--
-- Prevent managers from bypassing regional RLS restrictions
-- through confirmations created under a previous role.

ALTER POLICY "Drivers can read own machine service confirmations"
ON public.machine_service_confirmations
USING (
  (SELECT public.is_field_staff())
  AND confirmed_by = (SELECT auth.uid())
);