BEGIN;

CREATE VIEW public.machine_service_history
WITH (security_invoker = true)
AS

-- Legacy single-machine service visits.

SELECT
    s.id AS summary_id,
    s.machine_id,
    s.source_visit_id,
    s.stop_id,
    s.client_id,
    cl.name AS client_name,
    s.completed_by,
    u.full_name AS completed_by_name,
    s.completed_at,
    NULL::text AS outcome,
    NULL::text AS reason,
    'legacy'::text AS visit_type

FROM public.service_visit_summaries s

JOIN public.machines m
    ON m.id = s.machine_id

LEFT JOIN public.clients cl
    ON cl.id = s.client_id

LEFT JOIN public.users u
    ON u.id = s.completed_by

WHERE s.machine_id IS NOT NULL

  AND (
      public.machine_management_is_active_ceo()
      OR public.machine_management_is_regional_manager(m.region)
  )

UNION ALL

-- Multi-machine service visits.

SELECT
    s.id AS summary_id,
    c.machine_id,
    s.source_visit_id,
    s.stop_id,
    s.client_id,
    cl.name AS client_name,
    s.completed_by,
    u.full_name AS completed_by_name,
    s.completed_at,
    c.outcome::text AS outcome,
    c.reason,
    'multi_machine'::text AS visit_type

FROM public.service_visit_summaries s

JOIN public.machine_service_confirmations c
    ON c.source_visit_id = s.source_visit_id
   AND c.stop_id = s.stop_id
   AND c.client_id = s.client_id
   AND c.confirmed_by = s.completed_by

JOIN public.stop_machines sm
    ON sm.stop_id = s.stop_id
   AND sm.machine_id = c.machine_id

JOIN public.machines m
    ON m.id = c.machine_id

LEFT JOIN public.clients cl
    ON cl.id = s.client_id

LEFT JOIN public.users u
    ON u.id = s.completed_by

WHERE s.machine_id IS NULL

  AND c.confirmed_at <= s.completed_at

  AND c.outcome IN (
      'refilled',
      'not_needed',
      'unable_to_refill'
  )

  AND (
      public.machine_management_is_active_ceo()
      OR public.machine_management_is_regional_manager(m.region)
  );


-- Restrict access to the read-only view.

REVOKE ALL ON public.machine_service_history
FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT ON public.machine_service_history
TO authenticated;

COMMENT ON VIEW public.machine_service_history IS
'Read-only machine service history combining legacy and
multi-machine completed visits while preserving underlying RLS.';

COMMIT;