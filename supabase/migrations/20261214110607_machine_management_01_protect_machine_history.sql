-- MACHINE-1.1
-- Protect machine assets and historical service records
-- against cascading deletion.

BEGIN;

-- =========================================================
-- 1. Prevent client deletion from cascading to machines
-- =========================================================

ALTER TABLE public.machines
  DROP CONSTRAINT machines_client_id_fkey,
  ADD CONSTRAINT machines_client_id_fkey
    FOREIGN KEY (client_id)
    REFERENCES public.clients(id)
    ON DELETE RESTRICT;


-- =========================================================
-- 2. Preserve machine meter reading history
-- =========================================================

ALTER TABLE public.machine_meter_readings
  DROP CONSTRAINT machine_meter_readings_machine_id_fkey,
  ADD CONSTRAINT machine_meter_readings_machine_id_fkey
    FOREIGN KEY (machine_id)
    REFERENCES public.machines(id)
    ON DELETE RESTRICT;


-- =========================================================
-- 3. Preserve historical service visit photos
-- =========================================================

ALTER TABLE public.service_visit_photos
  DROP CONSTRAINT service_visit_photos_machine_id_fkey,
  ADD CONSTRAINT service_visit_photos_machine_id_fkey
    FOREIGN KEY (machine_id)
    REFERENCES public.machines(id)
    ON DELETE RESTRICT;


-- =========================================================
-- 4. Preserve historical service visit signatures
-- =========================================================

ALTER TABLE public.service_visit_signatures
  DROP CONSTRAINT service_visit_signatures_machine_id_fkey,
  ADD CONSTRAINT service_visit_signatures_machine_id_fkey
    FOREIGN KEY (machine_id)
    REFERENCES public.machines(id)
    ON DELETE RESTRICT;

COMMIT;