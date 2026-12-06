
-- INV-V3-07: Allow authorized management users
-- to read service visit photos and signatures.
--
-- Storage path format:
-- driver_id/stop_id/...

CREATE POLICY "Managers and CEO read service visit photos"
ON storage.objects
FOR SELECT
TO authenticated
USING (
  bucket_id = 'service-visit-photos'
  AND (
    is_ceo()
    OR (
      is_manager()
      AND EXISTS (
        SELECT 1
        FROM public.stops AS s
        JOIN public.clients AS c
          ON c.id = s.client_id
        WHERE s.id::text = (storage.foldername(name))[2]
          AND c.region = current_user_region()
      )
    )
  )
);

CREATE POLICY "Managers and CEO read service visit signatures"
ON storage.objects
FOR SELECT
TO authenticated
USING (
  bucket_id = 'service-visit-signatures'
  AND (
    is_ceo()
    OR (
      is_manager()
      AND EXISTS (
        SELECT 1
        FROM public.stops AS s
        JOIN public.clients AS c
          ON c.id = s.client_id
        WHERE s.id::text = (storage.foldername(name))[2]
          AND c.region = current_user_region()
      )
    )
  )
);
