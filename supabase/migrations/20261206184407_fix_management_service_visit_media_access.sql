
-- Fix management access to service visit media.
-- Authorize using the exact metadata storage path
-- and the region of the serviced client.

ALTER POLICY "Managers and CEO read service visit photos"
ON storage.objects
USING (
  bucket_id = 'service-visit-photos'
  AND (
    (SELECT public.is_ceo())
    OR (
      (SELECT public.is_manager())
      AND EXISTS (
        SELECT 1
        FROM public.service_visit_photos AS p
        JOIN public.stops AS s
          ON s.id = p.stop_id
        JOIN public.clients AS c
          ON c.id = s.client_id
        WHERE p.storage_path = storage.objects.name
          AND c.region = (SELECT public.current_user_region())
      )
    )
  )
);

ALTER POLICY "Managers and CEO read service visit signatures"
ON storage.objects
USING (
  bucket_id = 'service-visit-signatures'
  AND (
    (SELECT public.is_ceo())
    OR (
      (SELECT public.is_manager())
      AND EXISTS (
        SELECT 1
        FROM public.service_visit_signatures AS sig
        JOIN public.stops AS s
          ON s.id = sig.stop_id
        JOIN public.clients AS c
          ON c.id = s.client_id
        WHERE sig.storage_path = storage.objects.name
          AND sig.client_id = s.client_id
          AND c.region = (SELECT public.current_user_region())
      )
    )
  )
);
