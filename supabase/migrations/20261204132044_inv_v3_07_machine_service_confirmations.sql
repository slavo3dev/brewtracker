-- INV-V3-07-C
-- Machine service confirmations, independent of product inventory.
-- Stage 1: create the replacement table without switching existing RPCs.

CREATE TABLE public.machine_service_confirmations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

  source_visit_id text NOT NULL,
  client_id uuid NOT NULL
    REFERENCES public.clients(id) ON DELETE RESTRICT,
  stop_id uuid NOT NULL
    REFERENCES public.stops(id) ON DELETE RESTRICT,
  machine_id uuid NOT NULL
    REFERENCES public.machines(id) ON DELETE RESTRICT,
  confirmed_by uuid NOT NULL
    REFERENCES public.users(id) ON DELETE RESTRICT,

  confirmed_at timestamptz NOT NULL,
  outcome text NOT NULL,
  reason text,

  created_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT machine_service_confirmations_visit_not_blank
    CHECK (length(btrim(source_visit_id)) > 0),

  CONSTRAINT machine_service_confirmations_visit_machine_unique
    UNIQUE (source_visit_id, machine_id),

  CONSTRAINT machine_service_confirmations_outcome_check
    CHECK (
      outcome IN (
        'refilled',
        'not_needed',
        'unable_to_refill'
      )
    ),

  CONSTRAINT machine_service_confirmations_reason_check
    CHECK (
      (
        outcome = 'unable_to_refill'
        AND NULLIF(btrim(reason), '') IS NOT NULL
      )
      OR
      (
        outcome IN ('refilled', 'not_needed')
        AND reason IS NULL
      )
    )
);

CREATE INDEX machine_service_confirmations_driver_time_idx
  ON public.machine_service_confirmations
  (confirmed_by, confirmed_at DESC);

CREATE INDEX machine_service_confirmations_stop_idx
  ON public.machine_service_confirmations (stop_id);

CREATE INDEX machine_service_confirmations_machine_idx
  ON public.machine_service_confirmations (machine_id);

-- Read access for the driver who recorded the confirmation.
ALTER TABLE public.machine_service_confirmations
  ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Drivers can read own machine service confirmations"
  ON public.machine_service_confirmations
  FOR SELECT
  TO authenticated
  USING (confirmed_by = (SELECT auth.uid()));

-- Direct client writes are not permitted.
-- Future writes will go through the validated SECURITY DEFINER RPC.
REVOKE ALL ON public.machine_service_confirmations
  FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.machine_service_confirmations
  TO authenticated;

-- Make confirmation records immutable.
CREATE FUNCTION public.prevent_machine_service_confirmation_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  RAISE EXCEPTION
    'Machine service confirmations cannot be modified or deleted';
END;
$function$;

CREATE TRIGGER prevent_machine_service_confirmation_mutation
BEFORE UPDATE OR DELETE
ON public.machine_service_confirmations
FOR EACH ROW
EXECUTE FUNCTION
  public.prevent_machine_service_confirmation_mutation();

-- Preserve the existing visit-level lock convention.
CREATE TRIGGER lock_machine_service_confirmation_visit
BEFORE INSERT
ON public.machine_service_confirmations
FOR EACH ROW
EXECUTE FUNCTION public.lock_machine_service_visit();