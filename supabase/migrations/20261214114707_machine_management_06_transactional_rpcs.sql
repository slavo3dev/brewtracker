BEGIN;

-- ============================================================
-- MACHINE MANAGEMENT 06
-- Transactional machine management RPCs
-- ============================================================


-- ============================================================
-- 1. Authorize machine management operations
-- ============================================================

CREATE OR REPLACE FUNCTION
    public.machine_management_authorize(
        p_region text
    )
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_user public.users%ROWTYPE;
BEGIN

    IF auth.uid() IS NULL THEN

        RAISE EXCEPTION
            'Authentication is required'
            USING ERRCODE = '42501';

    END IF;

    SELECT u.*
    INTO v_user
    FROM public.users u
    WHERE u.id = auth.uid()
    FOR SHARE;

    IF NOT FOUND THEN

        RAISE EXCEPTION
            'Application user not found'
            USING ERRCODE = '42501';

    END IF;

    IF v_user.is_active IS NOT TRUE THEN

        RAISE EXCEPTION
            'User account is inactive'
            USING ERRCODE = '42501';

    END IF;

    IF v_user.role NOT IN ('ceo', 'manager') THEN

        RAISE EXCEPTION
            'Machine management permission is required'
            USING ERRCODE = '42501';

    END IF;

    IF v_user.role = 'manager' THEN

        IF v_user.region IS NULL
           OR pg_catalog.btrim(v_user.region) = ''
           OR p_region IS NULL
           OR v_user.region IS DISTINCT FROM p_region THEN

            RAISE EXCEPTION
                'Machine is outside your authorized region'
                USING ERRCODE = '42501';

        END IF;

    END IF;

    RETURN v_user.id;

END;
$function$;

-- ============================================================
-- 2. Resolve destination region
-- ============================================================

CREATE OR REPLACE FUNCTION
    public.machine_management_resolve_region(
        p_client_id uuid,
        p_warehouse_id uuid
    )
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_region text;
BEGIN

    IF pg_catalog.num_nonnulls(
        p_client_id,
        p_warehouse_id
    ) <> 1 THEN

        RAISE EXCEPTION
            'Exactly one machine destination is required'
            USING ERRCODE = '23514';

    END IF;


    IF p_client_id IS NOT NULL THEN

        SELECT c.region
        INTO v_region
        FROM public.clients c
        WHERE c.id = p_client_id
        FOR SHARE;

        IF NOT FOUND THEN

            RAISE EXCEPTION
                'Destination client not found'
                USING ERRCODE = '23503';

        END IF;

    ELSE

        SELECT w.region
        INTO v_region
        FROM public.warehouses w
        WHERE w.id = p_warehouse_id
        FOR SHARE;

        IF NOT FOUND THEN

            RAISE EXCEPTION
                'Destination warehouse not found'
                USING ERRCODE = '23503';

        END IF;

    END IF;


    IF v_region IS NULL
       OR pg_catalog.btrim(v_region) = '' THEN

        RAISE EXCEPTION
            'Destination must have a valid region'
            USING ERRCODE = '23514';

    END IF;

    RETURN v_region;

END;
$function$;

-- ============================================================
-- 3. Lock and authorize an existing machine
-- ============================================================

CREATE OR REPLACE FUNCTION
    public.machine_management_lock_machine(
        p_machine_id uuid
    )
RETURNS public.machines
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_machine public.machines%ROWTYPE;
BEGIN

    SELECT m.*
    INTO v_machine
    FROM public.machines m
    WHERE m.id = p_machine_id
    FOR UPDATE;

    IF NOT FOUND THEN

        RAISE EXCEPTION
            'Machine not found'
            USING ERRCODE = 'P0002';

    END IF;

    PERFORM public.machine_management_authorize(
        v_machine.region
    );

    RETURN v_machine;

END;
$function$;

-- ============================================================
-- 4. Synchronize machine assignment history
-- ============================================================

CREATE OR REPLACE FUNCTION
    public.machine_management_sync_assignment(
        p_machine_id uuid,
        p_actor_id uuid,
        p_notes text DEFAULT NULL
    )
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_machine public.machines%ROWTYPE;

    v_assignment
        public.machine_assignment_history%ROWTYPE;

    v_has_assignment boolean;

    v_changed_at timestamptz;
BEGIN

    -- Serialize history changes for this machine.

    SELECT m.*
    INTO v_machine
    FROM public.machines m
    WHERE m.id = p_machine_id
    FOR UPDATE;

    IF NOT FOUND THEN

        RAISE EXCEPTION
            'Machine not found during assignment synchronization'
            USING ERRCODE = 'P0002';

    END IF;


    -- Find the current open assignment.

    SELECT h.*
    INTO v_assignment
    FROM public.machine_assignment_history h
    WHERE h.machine_id = p_machine_id
      AND h.unassigned_at IS NULL
    FOR UPDATE;

    v_has_assignment := FOUND;


    -- Do not create duplicate history when location
    -- and regional ownership remain unchanged.

    IF v_has_assignment THEN

        IF v_assignment.client_id
               IS NOT DISTINCT FROM v_machine.client_id

           AND v_assignment.warehouse_id
               IS NOT DISTINCT FROM v_machine.warehouse_id

           AND v_assignment.region
               IS NOT DISTINCT FROM v_machine.region THEN

            RETURN;

        END IF;

    END IF;


    -- Use the actual execution time after acquiring locks.

    v_changed_at := pg_catalog.clock_timestamp();


    -- Close the previous assignment.

    IF v_has_assignment THEN

        UPDATE public.machine_assignment_history
        SET
            unassigned_at = v_changed_at,
            unassigned_by = p_actor_id
        WHERE id = v_assignment.id;

    END IF;


    -- An unassigned machine does not require
    -- a new physical assignment history record.

    IF v_machine.client_id IS NULL
       AND v_machine.warehouse_id IS NULL THEN

        RETURN;

    END IF;


    -- Register the new physical assignment.

    INSERT INTO public.machine_assignment_history (
        machine_id,
        client_id,
        warehouse_id,
        region,
        assigned_at,
        assigned_by,
        is_initial_snapshot,
        notes
    )
    VALUES (
        v_machine.id,
        v_machine.client_id,
        v_machine.warehouse_id,
        v_machine.region,
        v_changed_at,
        p_actor_id,
        false,
        NULLIF(pg_catalog.btrim(p_notes), '')
    );

END;
$function$;

-- ============================================================
-- 5. Restrict internal helper execution
-- ============================================================

REVOKE ALL ON FUNCTION
    public.machine_management_authorize(text)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
    public.machine_management_resolve_region(uuid, uuid)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
    public.machine_management_lock_machine(uuid)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
    public.machine_management_sync_assignment(uuid, uuid, text)
FROM PUBLIC, anon, authenticated;

-- ============================================================
-- 6. Machine lifecycle history
-- ============================================================

CREATE TABLE public.machine_lifecycle_history (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    machine_id uuid NOT NULL,

    previous_status public.machine_status,

    new_status public.machine_status NOT NULL,

    changed_by uuid,

    reason text NOT NULL,

    changed_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT machine_lifecycle_history_machine_id_fkey
        FOREIGN KEY (machine_id)
        REFERENCES public.machines(id)
        ON DELETE RESTRICT,

    CONSTRAINT machine_lifecycle_history_changed_by_fkey
        FOREIGN KEY (changed_by)
        REFERENCES public.users(id)
        ON DELETE SET NULL,

    CONSTRAINT machine_lifecycle_history_status_check
        CHECK (
            previous_status IS DISTINCT FROM new_status
        ),

    CONSTRAINT machine_lifecycle_history_reason_check
        CHECK (
            pg_catalog.btrim(reason) <> ''
        )
);


CREATE INDEX machine_lifecycle_history_machine_date_idx
ON public.machine_lifecycle_history (
    machine_id,
    changed_at DESC
);


CREATE INDEX machine_lifecycle_history_changed_by_idx
ON public.machine_lifecycle_history (
    changed_by
);


ALTER TABLE public.machine_lifecycle_history
ENABLE ROW LEVEL SECURITY;


REVOKE ALL ON TABLE
    public.machine_lifecycle_history
FROM PUBLIC, anon, authenticated;


COMMENT ON TABLE public.machine_lifecycle_history IS
    'Audit history of machine registration and lifecycle status changes.';
    

-- ============================================================
-- 7. Record machine lifecycle event
-- ============================================================

CREATE OR REPLACE FUNCTION
    public.machine_management_record_lifecycle(
        p_machine_id uuid,
        p_previous_status public.machine_status,
        p_new_status public.machine_status,
        p_actor_id uuid,
        p_reason text
    )
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN

    IF p_previous_status IS NOT DISTINCT FROM p_new_status THEN

        RETURN;

    END IF;


    IF p_reason IS NULL
       OR pg_catalog.btrim(p_reason) = '' THEN

        RAISE EXCEPTION
            'Machine lifecycle reason is required'
            USING ERRCODE = '23514';

    END IF;


    INSERT INTO public.machine_lifecycle_history (
        machine_id,
        previous_status,
        new_status,
        changed_by,
        reason,
        changed_at
    )
    VALUES (
        p_machine_id,
        p_previous_status,
        p_new_status,
        p_actor_id,
        pg_catalog.btrim(p_reason),
        pg_catalog.clock_timestamp()
    );

END;
$function$;


REVOKE ALL ON FUNCTION
    public.machine_management_record_lifecycle(
        uuid,
        public.machine_status,
        public.machine_status,
        uuid,
        text
    )
FROM PUBLIC, anon, authenticated;

-- ============================================================
-- 8. Register a new machine
-- ============================================================

CREATE OR REPLACE FUNCTION
    public.machine_management_create(
        p_name text,
        p_model text DEFAULT NULL,
        p_serial_number text DEFAULT NULL,
        p_qr_code text DEFAULT NULL,
        p_installed_at date DEFAULT NULL,
        p_client_id uuid DEFAULT NULL,
        p_warehouse_id uuid DEFAULT NULL
    )
RETURNS public.machines
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_machine_id uuid;
    v_actor_id uuid;
    v_region text;
    v_qr_code text;
    v_status public.machine_status;
    v_machine public.machines%ROWTYPE;
BEGIN

    -- Validate required machine name.

    IF p_name IS NULL
       OR pg_catalog.btrim(p_name) = '' THEN

        RAISE EXCEPTION
            'Machine name is required'
            USING ERRCODE = '23514';

    END IF;


    -- Resolve destination and regional ownership.

    v_region :=
        public.machine_management_resolve_region(
            p_client_id,
            p_warehouse_id
        );


    -- Authorize registration in the destination region.

    v_actor_id :=
        public.machine_management_authorize(
            v_region
        );


    -- Determine initial machine status.

    IF p_client_id IS NOT NULL THEN

        v_status := 'active';

    ELSE

        v_status := 'stored';

    END IF;


    -- Generate machine ID.

    v_machine_id := pg_catalog.gen_random_uuid();


    -- Use manual QR value or generate one automatically.

    v_qr_code := NULLIF(
        pg_catalog.btrim(p_qr_code),
        ''
    );

    IF v_qr_code IS NULL THEN

        v_qr_code := 'BT-' || v_machine_id::text;

    END IF;


    -- Register machine.

    INSERT INTO public.machines (
        id,
        name,
        model,
        serial_number,
        qr_code,
        installed_at,
        client_id,
        warehouse_id,
        region,
        status
    )
    VALUES (
        v_machine_id,
        pg_catalog.btrim(p_name),
        NULLIF(pg_catalog.btrim(p_model), ''),
        NULLIF(pg_catalog.btrim(p_serial_number), ''),
        v_qr_code,
        p_installed_at,
        p_client_id,
        p_warehouse_id,
        v_region,
        v_status
    )
    RETURNING *
    INTO v_machine;


    -- Create initial physical assignment.

    PERFORM public.machine_management_sync_assignment(
        v_machine.id,
        v_actor_id,
        'Initial machine registration'
    );


    -- Record initial lifecycle event.

    PERFORM public.machine_management_record_lifecycle(
        v_machine.id,
        NULL,
        v_machine.status,
        v_actor_id,
        'Machine registered'
    );


    RETURN v_machine;

END;
$function$;

-- ============================================================
-- 9. Update machine metadata
-- ============================================================

CREATE OR REPLACE FUNCTION
    public.machine_management_update(
        p_machine_id uuid,
        p_name text,
        p_model text,
        p_serial_number text,
        p_qr_code text,
        p_installed_at date
    )
RETURNS public.machines
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_machine public.machines%ROWTYPE;
BEGIN

    v_machine :=
        public.machine_management_lock_machine(
            p_machine_id
        );


    IF v_machine.status = 'retired' THEN

        RAISE EXCEPTION
            'Archived machines must be restored before editing'
            USING ERRCODE = '23514';

    END IF;


    IF p_name IS NULL
       OR pg_catalog.btrim(p_name) = '' THEN

        RAISE EXCEPTION
            'Machine name is required'
            USING ERRCODE = '23514';

    END IF;


    IF p_qr_code IS NULL
       OR pg_catalog.btrim(p_qr_code) = '' THEN

        RAISE EXCEPTION
            'Machine QR code is required'
            USING ERRCODE = '23514';

    END IF;


    UPDATE public.machines
    SET
        name = pg_catalog.btrim(p_name),

        model = NULLIF(
            pg_catalog.btrim(p_model),
            ''
        ),

        serial_number = NULLIF(
            pg_catalog.btrim(p_serial_number),
            ''
        ),

        qr_code = pg_catalog.btrim(p_qr_code),

        installed_at = p_installed_at,

        updated_at = pg_catalog.clock_timestamp()

    WHERE id = p_machine_id

    RETURNING *
    INTO v_machine;


    RETURN v_machine;

END;
$function$;

-- ============================================================
-- 10. Transfer machine to another physical location
-- ============================================================

CREATE OR REPLACE FUNCTION
    public.machine_management_transfer(
        p_machine_id uuid,
        p_client_id uuid,
        p_warehouse_id uuid,
        p_notes text
    )
RETURNS public.machines
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_machine public.machines%ROWTYPE;
    v_previous_status public.machine_status;
    v_new_status public.machine_status;
    v_destination_region text;
    v_actor_id uuid;
BEGIN

    -- Lock and authorize source machine.

    v_machine :=
        public.machine_management_lock_machine(
            p_machine_id
        );


    IF v_machine.status = 'retired' THEN

        RAISE EXCEPTION
            'Archived machines must be restored before transfer'
            USING ERRCODE = '23514';

    END IF;


    -- Require transfer reason.

    IF p_notes IS NULL
       OR pg_catalog.btrim(p_notes) = '' THEN

        RAISE EXCEPTION
            'Machine transfer reason is required'
            USING ERRCODE = '23514';

    END IF;


    -- Resolve destination region.

    v_destination_region :=
        public.machine_management_resolve_region(
            p_client_id,
            p_warehouse_id
        );


    -- Authorize destination region.
    -- Managers must have access to both source and destination.

    v_actor_id :=
        public.machine_management_authorize(
            v_destination_region
        );


    -- Reject transfers to the current location.

    IF v_machine.client_id
           IS NOT DISTINCT FROM p_client_id

       AND v_machine.warehouse_id
           IS NOT DISTINCT FROM p_warehouse_id THEN

        RAISE EXCEPTION
            'Machine is already assigned to this destination'
            USING ERRCODE = '23514';

    END IF;


    v_previous_status := v_machine.status;


    -- Preserve unavailable status during physical transfers.

    IF v_previous_status IN ('maintenance', 'inactive') THEN

        v_new_status := v_previous_status;

    ELSIF p_client_id IS NOT NULL THEN

        v_new_status := 'active';

    ELSE

        v_new_status := 'stored';

    END IF;


    -- Update machine.
    -- MACHINE-1.5 triggers validate route dependencies
    -- and destination consistency.

    UPDATE public.machines
    SET
        client_id = p_client_id,

        warehouse_id = p_warehouse_id,

        region = v_destination_region,

        status = v_new_status,

        updated_at = pg_catalog.clock_timestamp()

    WHERE id = p_machine_id

    RETURNING *
    INTO v_machine;


    -- Close previous assignment and register new location.

    PERFORM public.machine_management_sync_assignment(
        v_machine.id,
        v_actor_id,
        p_notes
    );


    -- Record status change when applicable.

    PERFORM public.machine_management_record_lifecycle(
        v_machine.id,
        v_previous_status,
        v_machine.status,
        v_actor_id,
        p_notes
    );


    RETURN v_machine;

END;
$function$;

-- ============================================================
-- 11. Change machine operational status
-- ============================================================

CREATE OR REPLACE FUNCTION
    public.machine_management_set_status(
        p_machine_id uuid,
        p_status public.machine_status,
        p_reason text
    )
RETURNS public.machines
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_machine public.machines%ROWTYPE;
    v_previous_status public.machine_status;
    v_actor_id uuid;
BEGIN

    v_machine :=
        public.machine_management_lock_machine(
            p_machine_id
        );


    v_actor_id :=
        public.machine_management_authorize(
            v_machine.region
        );


    IF p_status IS NULL THEN

        RAISE EXCEPTION
            'Machine status is required'
            USING ERRCODE = '23514';

    END IF;


    IF p_reason IS NULL
       OR pg_catalog.btrim(p_reason) = '' THEN

        RAISE EXCEPTION
            'Status change reason is required'
            USING ERRCODE = '23514';

    END IF;


    -- Archived machines require the dedicated restore RPC.

    IF v_machine.status = 'retired' THEN

        RAISE EXCEPTION
            'Use the machine restore operation'
            USING ERRCODE = '23514';

    END IF;


    -- Archiving requires the dedicated archive RPC.

    IF p_status = 'retired' THEN

        RAISE EXCEPTION
            'Use the machine archive operation'
            USING ERRCODE = '23514';

    END IF;


    -- Idempotent status update.

    IF v_machine.status = p_status THEN

        RETURN v_machine;

    END IF;


    v_previous_status := v_machine.status;


    -- Existing destination and dependency triggers
    -- validate the requested status.

    UPDATE public.machines
    SET
        status = p_status,
        updated_at = pg_catalog.clock_timestamp()

    WHERE id = p_machine_id

    RETURNING *
    INTO v_machine;


    PERFORM public.machine_management_record_lifecycle(
        v_machine.id,
        v_previous_status,
        v_machine.status,
        v_actor_id,
        p_reason
    );


    RETURN v_machine;

END;
$function$;

-- ============================================================
-- 12. Archive machine
-- ============================================================

CREATE OR REPLACE FUNCTION
    public.machine_management_archive(
        p_machine_id uuid,
        p_reason text
    )
RETURNS public.machines
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_machine public.machines%ROWTYPE;
    v_previous_status public.machine_status;
    v_actor_id uuid;
BEGIN

    v_machine :=
        public.machine_management_lock_machine(
            p_machine_id
        );


    v_actor_id :=
        public.machine_management_authorize(
            v_machine.region
        );


    IF p_reason IS NULL
       OR pg_catalog.btrim(p_reason) = '' THEN

        RAISE EXCEPTION
            'Archive reason is required'
            USING ERRCODE = '23514';

    END IF;


    -- Already archived.

    IF v_machine.status = 'retired' THEN

        RETURN v_machine;

    END IF;


    v_previous_status := v_machine.status;


    -- Preserve physical location and all historical records.

    UPDATE public.machines
    SET
        status = 'retired',
        updated_at = pg_catalog.clock_timestamp()

    WHERE id = p_machine_id

    RETURNING *
    INTO v_machine;


    PERFORM public.machine_management_record_lifecycle(
        v_machine.id,
        v_previous_status,
        v_machine.status,
        v_actor_id,
        p_reason
    );


    RETURN v_machine;

END;
$function$;

-- ============================================================
-- 13. Restore archived machine
-- ============================================================

CREATE OR REPLACE FUNCTION
    public.machine_management_restore(
        p_machine_id uuid,
        p_status public.machine_status,
        p_reason text
    )
RETURNS public.machines
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_machine public.machines%ROWTYPE;
    v_actor_id uuid;
BEGIN

    v_machine :=
        public.machine_management_lock_machine(
            p_machine_id
        );


    v_actor_id :=
        public.machine_management_authorize(
            v_machine.region
        );


    IF v_machine.status <> 'retired' THEN

        RAISE EXCEPTION
            'Only archived machines can be restored'
            USING ERRCODE = '23514';

    END IF;


    IF p_status IS NULL
       OR p_status = 'retired' THEN

        RAISE EXCEPTION
            'A valid restoration status is required'
            USING ERRCODE = '23514';

    END IF;


    IF p_reason IS NULL
       OR pg_catalog.btrim(p_reason) = '' THEN

        RAISE EXCEPTION
            'Restore reason is required'
            USING ERRCODE = '23514';

    END IF;


    UPDATE public.machines
    SET
        status = p_status,
        updated_at = pg_catalog.clock_timestamp()

    WHERE id = p_machine_id

    RETURNING *
    INTO v_machine;


    PERFORM public.machine_management_record_lifecycle(
        v_machine.id,
        'retired',
        v_machine.status,
        v_actor_id,
        p_reason
    );


    RETURN v_machine;

END;
$function$;

-- ============================================================
-- 14. Safely delete an unused machine
-- ============================================================

CREATE OR REPLACE FUNCTION
    public.machine_management_delete(
        p_machine_id uuid
    )
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_machine public.machines%ROWTYPE;

    v_assignment
        public.machine_assignment_history%ROWTYPE;

    v_lifecycle
        public.machine_lifecycle_history%ROWTYPE;

    v_assignment_count bigint;
    v_lifecycle_count bigint;

    v_constraint_name text;
BEGIN

    -- --------------------------------------------------------
    -- Lock and authorize machine
    -- --------------------------------------------------------

    v_machine :=
        public.machine_management_lock_machine(
            p_machine_id
        );


    -- --------------------------------------------------------
    -- Protect machines with recorded service history
    -- --------------------------------------------------------

    IF v_machine.last_service_at IS NOT NULL THEN

        RAISE EXCEPTION
            'Machine has service history. Archive it instead.'
            USING ERRCODE = '23514';

    END IF;


    -- --------------------------------------------------------
    -- Validate assignment history
    -- --------------------------------------------------------

    SELECT COUNT(*)
    INTO v_assignment_count
    FROM public.machine_assignment_history h
    WHERE h.machine_id = p_machine_id;


    IF v_assignment_count <> 1 THEN

        RAISE EXCEPTION
            'Machine has missing or multiple assignment records. Archive it instead.'
            USING ERRCODE = '23514';

    END IF;


    SELECT h.*
    INTO v_assignment
    FROM public.machine_assignment_history h
    WHERE h.machine_id = p_machine_id
    FOR UPDATE;


    -- Migrated machines cannot be safely classified
    -- as unused registrations.

    IF v_assignment.is_initial_snapshot THEN

        RAISE EXCEPTION
            'Migrated machines cannot be permanently deleted. Archive them instead.'
            USING ERRCODE = '23514';

    END IF;


    -- Reject previously closed assignments.

    IF v_assignment.unassigned_at IS NOT NULL THEN

        RAISE EXCEPTION
            'Machine has historical assignments. Archive it instead.'
            USING ERRCODE = '23514';

    END IF;


    -- Verify assignment consistency.

    IF v_assignment.client_id
           IS DISTINCT FROM v_machine.client_id

       OR v_assignment.warehouse_id
           IS DISTINCT FROM v_machine.warehouse_id

       OR v_assignment.region
           IS DISTINCT FROM v_machine.region THEN

        RAISE EXCEPTION
            'Machine assignment history is inconsistent'
            USING ERRCODE = '23514';

    END IF;


    -- --------------------------------------------------------
    -- Validate lifecycle history
    -- --------------------------------------------------------

    SELECT COUNT(*)
    INTO v_lifecycle_count
    FROM public.machine_lifecycle_history h
    WHERE h.machine_id = p_machine_id;


    IF v_lifecycle_count <> 1 THEN

        RAISE EXCEPTION
            'Machine has missing or multiple lifecycle records. Archive it instead.'
            USING ERRCODE = '23514';

    END IF;


    SELECT h.*
    INTO v_lifecycle
    FROM public.machine_lifecycle_history h
    WHERE h.machine_id = p_machine_id
    FOR UPDATE;


    -- Only the original registration event may be removed.

    IF v_lifecycle.previous_status IS NOT NULL

       OR v_lifecycle.new_status
           IS DISTINCT FROM v_machine.status THEN

        RAISE EXCEPTION
            'Machine has lifecycle history. Archive it instead.'
            USING ERRCODE = '23514';

    END IF;


    -- --------------------------------------------------------
    -- Delete original registration records and machine
    -- --------------------------------------------------------

    BEGIN

        DELETE FROM public.machine_lifecycle_history
        WHERE machine_id = p_machine_id;


        DELETE FROM public.machine_assignment_history
        WHERE machine_id = p_machine_id;


        DELETE FROM public.machines
        WHERE id = p_machine_id;


        IF NOT FOUND THEN

            RAISE EXCEPTION
                'Machine could not be deleted'
                USING ERRCODE = 'P0002';

        END IF;


    EXCEPTION

        WHEN foreign_key_violation THEN

            GET STACKED DIAGNOSTICS
                v_constraint_name = CONSTRAINT_NAME;

            RAISE EXCEPTION
                'Machine has protected dependencies. Archive it instead.'
                USING
                    ERRCODE = '23503',
                    DETAIL = v_constraint_name;

    END;


    RETURN p_machine_id;

END;
$function$;

-- ============================================================
-- 15. Restrict machine management RPC execution
-- ============================================================

REVOKE ALL ON FUNCTION
    public.machine_management_create(
        text,
        text,
        text,
        text,
        date,
        uuid,
        uuid
    )
FROM PUBLIC, anon, authenticated, service_role;


REVOKE ALL ON FUNCTION
    public.machine_management_update(
        uuid,
        text,
        text,
        text,
        text,
        date
    )
FROM PUBLIC, anon, authenticated, service_role;


REVOKE ALL ON FUNCTION
    public.machine_management_transfer(
        uuid,
        uuid,
        uuid,
        text
    )
FROM PUBLIC, anon, authenticated, service_role;


REVOKE ALL ON FUNCTION
    public.machine_management_set_status(
        uuid,
        public.machine_status,
        text
    )
FROM PUBLIC, anon, authenticated, service_role;


REVOKE ALL ON FUNCTION
    public.machine_management_archive(
        uuid,
        text
    )
FROM PUBLIC, anon, authenticated, service_role;


REVOKE ALL ON FUNCTION
    public.machine_management_restore(
        uuid,
        public.machine_status,
        text
    )
FROM PUBLIC, anon, authenticated, service_role;


REVOKE ALL ON FUNCTION
    public.machine_management_delete(uuid)
FROM PUBLIC, anon, authenticated, service_role;


-- Also restrict internal helpers from direct service-role calls.

REVOKE ALL ON FUNCTION
    public.machine_management_authorize(text)
FROM service_role;


REVOKE ALL ON FUNCTION
    public.machine_management_resolve_region(uuid, uuid)
FROM service_role;


REVOKE ALL ON FUNCTION
    public.machine_management_lock_machine(uuid)
FROM service_role;


REVOKE ALL ON FUNCTION
    public.machine_management_sync_assignment(
        uuid,
        uuid,
        text
    )
FROM service_role;


REVOKE ALL ON FUNCTION
    public.machine_management_record_lifecycle(
        uuid,
        public.machine_status,
        public.machine_status,
        uuid,
        text
    )
FROM service_role;

-- ============================================================
-- 16. Complete transactional RPC migration
-- ============================================================

COMMIT;